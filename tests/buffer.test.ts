import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
import { connect, migrate, type Database } from "../lib/db";
import {
  approveAndSchedule,
  createDraft,
  editCaption,
  setPaused,
  type Draft,
} from "../lib/content/drafts";
import { publishScheduled } from "../lib/instagram/publish";
import { runOne, repairScheduledJobs } from "../lib/jobs/runner";
import { ensureMetricJobs } from "../lib/instagram/insights";
import { retryFailedJob } from "../lib/operations/recovery";
import { bufferPostInput, reconcileBufferPost } from "../lib/buffer/publish";
import {
  BufferError,
  bufferRequest,
  createBufferPost,
  listBufferChannels,
} from "../lib/buffer/client";
import { connectBufferAccount } from "../lib/buffer/accounts";
import { GET as mediaGet } from "../app/api/media/[id]/route";
let db: Database;
const channel = {
  id: "channel-1",
  name: "the_why_club1",
  service: "instagram",
  organizationId: "org-1",
  isDisconnected: false,
  isLocked: false,
  isQueuePaused: false,
};
const remote = (status = "sending") => ({
  id: "buffer-post-1",
  channelId: channel.id,
  text: "A reviewed caption",
  status,
  sentAt: status === "sent" ? new Date().toISOString() : null,
  externalLink: status === "sent" ? "https://www.instagram.com/p/test/" : null,
});
const json = (data: unknown) =>
  new Response(JSON.stringify({ data }), {
    headers: { "content-type": "application/json" },
  });
function mockApi(
  options: {
    channel?: Partial<typeof channel>;
    status?: string;
    failure?: string;
  } = {},
) {
  const fetcher = vi.fn(
    async (_url: string | URL | Request, init?: RequestInit) => {
      const { query } = JSON.parse(String(init?.body));
      if (query.includes("StudioOrganizations"))
        return json({ account: { organizations: [{ id: "org-1" }] } });
      if (query.includes("StudioChannels"))
        return json({
          channels: [
            { ...channel, ...options.channel },
            { ...channel, id: "other-platform", service: "twitter" },
          ],
        });
      if (query.includes("StudioChannel"))
        return json({ channel: { ...channel, ...options.channel } });
      if (query.includes("StudioPublish")) {
        if (options.failure === "timeout")
          throw new Error("secret-provider-token must not leak");
        if (options.failure === "rejected")
          return json({
            createPost: {
              __typename: "InvalidInputError",
              message: "secret-provider-token",
            },
          });
        return json({
          createPost: {
            __typename: "PostActionSuccess",
            post: remote(options.status),
          },
        });
      }
      if (query.includes("StudioPost"))
        return json({ post: remote(options.status) });
      throw new Error("Unexpected request");
    },
  );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
async function scheduled(
  format: Draft["format"] = "image",
  at = new Date(Date.now() - 1000),
) {
  await db.query(
    "INSERT INTO accounts(id,username,mode,provider) VALUES('buffer:channel-1','the_why_club1','live','buffer') ON CONFLICT DO NOTHING",
  );
  const assets: string[] = [];
  for (let i = 0; i < (format === "carousel" ? 3 : 1); i++) {
    const id = randomUUID();
    assets.push(id);
    await db.query(
      "INSERT INTO assets(id,object_key,mime,bytes,checksum) VALUES($1,$2,$3,4,'test')",
      [id, randomUUID(), format === "reel" ? "video/mp4" : "image/jpeg"],
    );
  }
  const id = await createDraft(db, {
    topic: "A reviewed explainer",
    caption: "A reviewed caption",
    format,
    accountId: "buffer:channel-1",
    assets,
  });
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    id,
  ]);
  const scheduleId = await approveAndSchedule(
    db,
    id,
    draft.revision,
    draft.revision_hash,
    at,
  );
  return { draft, scheduleId };
}
async function state(id: string) {
  return (
    await db.query<{ status: string }>(
      "SELECT status FROM scheduled_posts WHERE id=$1",
      [id],
    )
  )[0].status;
}
describe("Buffer publishing and recovery", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    for (const key of ["SESSION_SECRET", "TOKEN_ENCRYPTION_KEY"])
      vi.stubEnv(key, "buffer-testing-secret-at-least-32-characters");
    vi.stubEnv("OWNER_PASSWORD", "buffer-testing-owner-password");
    vi.stubEnv("BUFFER_API_KEY", "test-buffer-key");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("DRY_RUN", "0");
    vi.stubEnv("APP_URL", "https://studio.example.com");
    (globalThis as unknown as { instagramDb: Promise<Database> }).instagramDb =
      Promise.resolve(db);
    await db.exec(
      "TRUNCATE jobs,accounts,assets,settings,drafts,content_revisions,approvals,scheduled_posts,publish_attempts,published_media CASCADE",
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    delete (globalThis as unknown as { instagramDb?: Promise<Database> })
      .instagramDb;
    await db.close();
  });
  it("discovers Instagram channels and connects only a server-verified channel without storing a key", async () => {
    const fetcher = mockApi();
    expect(await listBufferChannels()).toEqual([channel]);
    expect(await connectBufferAccount(db, channel.id)).toBe("buffer:channel-1");
    const [account] = await db.query<{
      provider: string;
      token_encrypted: null;
      capabilities: object;
    }>("SELECT * FROM accounts");
    expect(account.provider).toBe("buffer");
    expect(account.token_encrypted).toBeNull();
    expect(JSON.stringify(account)).not.toContain("test-buffer-key");
    expect(
      fetcher.mock.calls.every(([url]) => url === "https://api.buffer.com"),
    ).toBe(true);
    expect(
      (fetcher.mock.calls[0][1]!.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer test-buffer-key");
  });
  it.each([
    { service: "twitter" },
    { isDisconnected: true },
    { isLocked: true },
    { id: "wrong-id" },
  ])("rejects ineligible/tampered channels %j", async (invalid) => {
    mockApi({ channel: invalid });
    await expect(connectBufferAccount(db, channel.id)).rejects.toThrow(
      /active Instagram/,
    );
    expect(await db.query("SELECT * FROM accounts")).toHaveLength(0);
  });
  it.each(["image", "carousel", "reel"] as const)(
    "builds ordered %s media with original audio and AI disclosure",
    async (format) => {
      const { draft } = await scheduled(format);
      draft.brief.generatedMedia = true;
      const input = bufferPostInput(draft, channel.id);
      expect(input.mode).toBe("shareNow");
      expect(input.schedulingType).toBe("automatic");
      expect(input.metadata.instagram.isAiGenerated).toBe(true);
      expect(input.metadata.instagram.type).toBe(
        format === "reel" ? "reel" : "post",
      );
      expect(
        input.assets.map((a) => ("video" in a ? a.video!.url : a.image!.url)),
      ).toEqual(
        draft.manifest.map(
          (id) => `https://studio.example.com/api/media/${id}`,
        ),
      );
    },
  );
  it("dry-run records an explicit simulation and never contacts Buffer", async () => {
    vi.stubEnv("DRY_RUN", "1");
    const fetcher = mockApi();
    const { scheduleId } = await scheduled();
    await runOne(db);
    expect(await state(scheduleId)).toBe("simulated");
    expect(fetcher).not.toHaveBeenCalled();
    const [m] = await db.query<{ simulated: boolean; provider: string }>(
      "SELECT * FROM published_media",
    );
    expect(m).toMatchObject({ simulated: true, provider: "buffer" });
  });
  it("does not publish stale approvals, while paused, or before the approved time", async () => {
    const fetcher = mockApi();
    const { draft, scheduleId } = await scheduled(
      "image",
      new Date(Date.now() + 60000),
    );
    await expect(
      publishScheduled(db, scheduleId, async () => {}),
    ).rejects.toThrow(/approved Buffer publishing time/);
    await setPaused(db, true);
    expect(await runOne(db)).toBe(false);
    await setPaused(db, false);
    await editCaption(db, draft.id, 1, "Edited caption");
    await publishScheduled(db, scheduleId, async () => {});
    expect(await state(scheduleId)).toBe("canceled");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("tracks Buffer acceptance separately, then polls once for real publication with no Meta insight jobs", async () => {
    let fetcher = mockApi();
    const { draft, scheduleId } = await scheduled();
    await runOne(db);
    expect(await state(scheduleId)).toBe("buffer_pending");
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(1);
    await expect(editCaption(db, draft.id, 1, "stale edit")).rejects.toThrow(
      /already started/,
    );
    // Delivery may take longer than the local lateness window; accepted posts are never resubmitted or marked missed.
    await db.query(
      "UPDATE scheduled_posts SET scheduled_at=now()-interval '2 hours' WHERE id=$1",
      [scheduleId],
    );
    await db.exec("UPDATE jobs SET due_at=now() WHERE status='queued'");
    fetcher = mockApi({ status: "sent" });
    await runOne(db);
    await ensureMetricJobs(db);
    expect(await state(scheduleId)).toBe("published");
    const [media] = await db.query<{
      provider: string;
      remote_id: string;
      permalink: string;
    }>("SELECT * FROM published_media");
    expect(media).toMatchObject({
      provider: "buffer",
      remote_id: "buffer-post-1",
      permalink: "https://www.instagram.com/p/test/",
    });
    expect(
      await db.query("SELECT * FROM jobs WHERE type='metrics'"),
    ).toHaveLength(0);
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(0);
  });
  it("blocks fixture/private-original media before a create mutation", async () => {
    const fetcher = mockApi();
    const { draft, scheduleId } = await scheduled();
    await db.query(
      "UPDATE drafts SET brief='{" + '"fixture":true' + "}' WHERE id=$1",
      [draft.id],
    );
    await expect(
      publishScheduled(db, scheduleId, async () => {}),
    ).rejects.toThrow(/Fixture content/);
    await db.query("UPDATE drafts SET brief='{}' WHERE id=$1", [draft.id]);
    await db.query(
      "UPDATE assets SET metadata='{" +
        '"privateOriginal":true' +
        "}' WHERE id=$1",
      [draft.manifest[0]],
    );
    await expect(
      publishScheduled(db, scheduleId, async () => {}),
    ).rejects.toThrow(/final, compatible/);
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(0);
  });
  it("honours a pause immediately before handoff", async () => {
    const fetcher = mockApi();
    const { scheduleId } = await scheduled();
    await expect(
      publishScheduled(db, scheduleId, async () => {
        await setPaused(db, true);
      }),
    ).rejects.toThrow(/paused/);
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(0);
  });
  it("never duplicates an ambiguous create and permits owner reconciliation against the correct channel/caption", async () => {
    let fetcher = mockApi({ failure: "timeout" });
    const { scheduleId } = await scheduled();
    await runOne(db);
    expect(await state(scheduleId)).toBe("needs_reconciliation");
    const [job] = await db.query<{ id: string; error: string }>(
      "SELECT * FROM jobs WHERE type='publish'",
    );
    expect(job.error).not.toContain("secret-provider-token");
    await expect(retryFailedJob(db, job.id)).rejects.toThrow(/reconcile/);
    await publishScheduled(db, scheduleId, async () => {});
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(1);
    fetcher = mockApi({ status: "sent" });
    await reconcileBufferPost(db, scheduleId, "buffer-post-1");
    await runOne(db);
    expect(await state(scheduleId)).toBe("published");
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(0);
  });
  it("rejects a mutation definitively without exposing provider text or automatically recreating it", async () => {
    const fetcher = mockApi({ failure: "rejected" });
    const { scheduleId } = await scheduled();
    await runOne(db);
    expect(await state(scheduleId)).toBe("failed");
    const [job] = await db.query<{ id: string; error: string }>(
      "SELECT * FROM jobs WHERE type='publish'",
    );
    expect(job.error).not.toContain("secret-provider-token");
    await expect(retryFailedJob(db, job.id)).rejects.toThrow(/blind retries/);
    expect(
      fetcher.mock.calls.filter(([, init]) =>
        String(init?.body).includes("StudioPublish"),
      ),
    ).toHaveLength(1);
  });
  it("recovers a process crash after durable intent without issuing any remote create", async () => {
    const { draft, scheduleId } = await scheduled();
    await db.query(
      "INSERT INTO buffer_submissions(scheduled_id,channel_id,state,revision_hash) VALUES($1,$2,'submitting',$3)",
      [scheduleId, channel.id, draft.revision_hash],
    );
    const fetcher = mockApi();
    await repairScheduledJobs(db);
    await runOne(db);
    expect(await state(scheduleId)).toBe("needs_reconciliation");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("treats partial GraphQL mutation errors and malformed success as ambiguous", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({
              data: { createPost: null },
              errors: [{ message: "secret" }],
            }),
          ),
        ),
    );
    await expect(createBufferPost({})).rejects.toMatchObject({
      uncertain: true,
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          json({
            createPost: {
              __typename: "PostActionSuccess",
              post: { id: "maybe-created" },
            },
          }),
        ),
    );
    await expect(createBufferPost({})).rejects.toMatchObject({
      uncertain: true,
    });
  });
  it("fails with a credential-safe error if the API key is missing or a read is unauthorized", async () => {
    vi.stubEnv("BUFFER_API_KEY", "");
    await expect(bufferRequest("query {}")).rejects.toThrow(
      /Configure BUFFER_API_KEY/,
    );
    vi.stubEnv("BUFFER_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("secret", { status: 401 })),
    );
    await expect(bufferRequest("query {}")).rejects.toBeInstanceOf(BufferError);
  });
  it("streams R2 video ranges without buffering and hides narration originals", async () => {
    const { draft } = await scheduled("reel");
    const id = draft.manifest[0];
    await db.query(
      "UPDATE assets SET metadata='{" + '"storage":"s3"' + "}' WHERE id=$1",
      [id],
    );
    vi.stubEnv("S3_ENDPOINT", "https://bucket.example.com");
    vi.stubEnv("S3_BUCKET", "media");
    vi.stubEnv("S3_ACCESS_KEY", "access");
    vi.stubEnv("S3_SECRET_KEY", "secret");
    const response = new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array([1, 2, 3]));
          c.close();
        },
      }),
      {
        status: 206,
        headers: {
          "content-length": "3",
          "content-range": "bytes 0-2/100000000",
        },
      },
    );
    const read = vi.spyOn(response, "arrayBuffer");
    const fetcher = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetcher);
    const result = await mediaGet(
      new Request(`https://studio.example.com/api/media/${id}`, {
        headers: { Range: "bytes=0-2" },
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(result.status).toBe(206);
    expect(result.headers.get("content-range")).toBe("bytes 0-2/100000000");
    expect(Array.from(new Uint8Array(await result.arrayBuffer()))).toEqual([
      1, 2, 3,
    ]);
    expect(read).not.toHaveBeenCalled();
    expect(result.headers.get("authorization")).toBeNull();
    await db.query(
      "UPDATE assets SET metadata=metadata||'{" +
        '"privateOriginal":true' +
        "}'::jsonb WHERE id=$1",
      [id],
    );
    expect(
      (
        await mediaGet(
          new Request(`https://studio.example.com/api/media/${id}`),
          { params: Promise.resolve({ id }) },
        )
      ).status,
    ).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
