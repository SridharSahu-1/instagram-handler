import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import { connect, migrate, type Database } from "../lib/db";
const cookieJar = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => cookieJar }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
import { requireOwner, createSession } from "../lib/auth/session";
import { login } from "../lib/auth/actions";
import { POST as loginPost } from "../app/api/login/route";
import { finishOAuth, connectMock } from "../lib/instagram/accounts";
const secret = "testing-session-key-at-least-32-characters";
describe("owner and OAuth boundaries", () => {
  let db: Database;
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", secret);
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", secret);
    vi.stubEnv("OWNER_PASSWORD", "test-password-123");
    vi.stubEnv("PROVIDER_MODE", "mock");
    cookieJar.get.mockReset();
    cookieJar.set.mockReset();
    cookieJar.delete.mockReset();
    db = await connect("pglite:");
    await migrate(db);
    (globalThis as unknown as { instagramDb: Promise<Database> }).instagramDb =
      Promise.resolve(db);
  });
  afterEach(async () => {
    await db.close();
    delete (globalThis as unknown as { instagramDb?: Promise<Database> })
      .instagramDb;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("rejects missing sessions and accepts an owner session", async () => {
    await expect(requireOwner()).rejects.toThrow("REDIRECT:/login");
    cookieJar.get.mockReturnValue({ value: await createSession(secret) });
    await expect(requireOwner()).resolves.toBeUndefined();
  });
  it("does not mint sessions for wrong passwords and throttles repeated guesses", async () => {
    const form = new FormData();
    form.set("password", "wrong");
    for (let i = 0; i < 10; i++)
      await expect(login(form)).rejects.toThrow(
        "REDIRECT:/login?error=invalid",
      );
    await expect(login(form)).rejects.toThrow("REDIRECT:/login?error=limited");
    expect(cookieJar.set).not.toHaveBeenCalled();
  });
  it("creates an HttpOnly owner session after successful login", async () => {
    const form = new FormData();
    form.set("password", "test-password-123");
    await expect(login(form)).rejects.toThrow("REDIRECT:/");
    expect(cookieJar.set).toHaveBeenCalledWith(
      "ih_session",
      expect.any(String),
      expect.objectContaining({ httpOnly: true, sameSite: "lax" }),
    );
  });
  function loginRequest(password: string, origin = "https://studio.example") {
    return new Request("http://localhost/api/login", {
      method: "POST",
      headers: { host: "studio.example", "x-forwarded-proto": "https", origin },
      body: new URLSearchParams({ password }),
    });
  }
  it("accepts a native login POST without a deployment-specific action ID", async () => {
    const response = await loginPost(loginRequest("test-password-123"));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(cookieJar.set).toHaveBeenCalledWith(
      "ih_session",
      expect.any(String),
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
    );
  });
  it("rejects cross-origin and missing-origin login before recording attempts", async () => {
    for (const origin of ["https://other.example", "null", ""]) {
      expect(
        (await loginPost(loginRequest("test-password-123", origin))).status,
      ).toBe(403);
    }
    expect(cookieJar.set).not.toHaveBeenCalled();
    expect(await db.query("SELECT * FROM login_attempts")).toHaveLength(0);
  });
  it("preserves incorrect-password and lockout handling on the stable endpoint", async () => {
    for (let i = 0; i < 10; i++) {
      const response = await loginPost(loginRequest("wrong"));
      expect(response.status).toBe(303);
      expect(response.headers.get("Location")).toBe("/login?error=invalid");
    }
    const response = await loginPost(loginRequest("test-password-123"));
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/login?error=limited");
    expect(cookieJar.set).not.toHaveBeenCalled();
  });
  it("rejects unknown or expired OAuth states before making a remote call", async () => {
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    await expect(finishOAuth("unknown", "code")).rejects.toThrow(/state/);
    await db.query(
      "INSERT INTO oauth_states VALUES ($1,now()-interval '1 second')",
      [createHash("sha256").update("expired").digest("hex")],
    );
    await expect(finishOAuth("expired", "code")).rejects.toThrow(/state/);
    expect(remote).not.toHaveBeenCalled();
  });
  it("consumes a valid state only once even when the exchange fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("failure", { status: 400 })),
    );
    await db.query(
      "INSERT INTO oauth_states VALUES ($1,now()+interval '10 minutes')",
      [createHash("sha256").update("valid").digest("hex")],
    );
    await expect(finishOAuth("valid", "code")).rejects.toThrow();
    await expect(finishOAuth("valid", "code")).rejects.toThrow(/already used/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("marks mocked connections and refuses to create them in live mode", async () => {
    await connectMock();
    const [account] = await db.query<{ mode: string; token_encrypted: null }>(
      "SELECT * FROM accounts",
    );
    expect(account.mode).toBe("mock");
    expect(account.token_encrypted).toBeNull();
    vi.stubEnv("PROVIDER_MODE", "live");
    await expect(connectMock()).rejects.toThrow(/disabled/);
  });
  it("protects private visual uploads and source previews", async () => {
    const { uploadReviewedVisual } =
      await import("../app/ideas/visual-actions");
    const { GET } = await import("../app/api/visuals/[id]/route");
    await expect(uploadReviewedVisual({}, new FormData())).rejects.toThrow(
      "REDIRECT:/login",
    );
    await expect(
      GET(new Request("http://localhost/api/visuals/fixture"), {
        params: Promise.resolve({ id: "fixture" }),
      }),
    ).rejects.toThrow("REDIRECT:/login");
    cookieJar.get.mockReturnValue({ value: await createSession(secret) });
    const sharp = (await import("sharp")).default;
    const { uploadVisual } = await import("../lib/media/visual-upload");
    const assetId = await uploadVisual(db, {
      bytes: await sharp({
        create: { width: 600, height: 600, channels: 3, background: "#446688" },
      })
        .jpeg()
        .toBuffer(),
      mime: "image/jpeg",
      provenance: "generated",
      credit: "PRIVATE FIXTURE",
      sourceUrl: "",
    });
    const response = await GET(
      new Request(`http://localhost/api/visuals/${assetId}`, {
        headers: { range: "bytes=0-3" },
      }),
      { params: Promise.resolve({ id: assetId }) },
    );
    expect(response.status).toBe(206);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const { GET: publicMedia } = await import("../app/api/media/[id]/route");
    expect(
      (
        await publicMedia(
          new Request(`http://localhost/api/media/${assetId}`),
          { params: Promise.resolve({ id: assetId }) },
        )
      ).status,
    ).toBe(404);
  });
  it("requires an owner session before Buffer discovery, connection or reconciliation", async () => {
    const { discoverBufferChannels, selectBufferChannel } =
      await import("../app/settings/buffer-actions");
    const { reconcileBuffer } = await import("../app/operations/actions");
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    for (const action of [
      () => discoverBufferChannels(),
      () => selectBufferChannel(new FormData()),
      () => reconcileBuffer(new FormData()),
    ])
      await expect(action()).rejects.toThrow("REDIRECT:/login");
    expect(remote).not.toHaveBeenCalled();
  });
});
