import { z } from "zod";

// Deliberately fixed: never send the server credential to a user-supplied host.
const endpoint = "https://api.buffer.com";
export class BufferError extends Error {
  constructor(public uncertain = false) {
    super(
      uncertain
        ? "Buffer response uncertain. Inspect Buffer and reconcile before retrying."
        : "Buffer request failed. Check API permissions, channel connection and posting limits in Buffer.",
    );
  }
}
export async function bufferRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
  mutation = false,
): Promise<T> {
  const key = process.env.BUFFER_API_KEY?.trim();
  if (!key)
    throw new Error(
      "Configure BUFFER_API_KEY privately on the web app and worker",
    );
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
      redirect: "error",
    });
    if (!response.ok)
      throw new BufferError(
        mutation &&
          response.status !== 401 &&
          response.status !== 403 &&
          response.status !== 429,
      );
    const result = await response.json();
    // Partial GraphQL data/errors can follow a successful side effect. Do not retry a mutation.
    if (result.errors?.length || !result.data) throw new BufferError(mutation);
    return result.data as T;
  } catch (error) {
    if (error instanceof BufferError) throw error;
    // Never include raw provider errors, headers, response bodies or URLs in logs/UI.
    throw new BufferError(mutation);
  }
}
const channelSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string(),
  service: z.string(),
  organizationId: z.string(),
  isDisconnected: z.boolean(),
  isLocked: z.boolean(),
  isQueuePaused: z.boolean(),
});
export type BufferChannel = z.infer<typeof channelSchema>;
const fields =
  "id name service organizationId isDisconnected isLocked isQueuePaused";
export async function listBufferChannels(): Promise<BufferChannel[]> {
  const result = await bufferRequest<{
    account: { organizations: { id: string }[] };
  }>("query StudioOrganizations { account { organizations { id } } }");
  const organizations = z
    .array(z.object({ id: z.string() }))
    .max(50)
    .parse(result.account.organizations);
  const channels: BufferChannel[] = [];
  // Bounded sequential discovery avoids bursting Buffer's rate limit.
  for (const org of organizations) {
    const data = await bufferRequest<{ channels: unknown }>(
      `query StudioChannels($input: ChannelsInput!) { channels(input: $input) { ${fields} } }`,
      { input: { organizationId: org.id } },
    );
    channels.push(
      ...z
        .array(channelSchema)
        .parse(data.channels)
        .filter((c) => c.service === "instagram"),
    );
  }
  return channels;
}
export async function getBufferChannel(id: string) {
  const data = await bufferRequest<{ channel: unknown }>(
    `query StudioChannel($input: ChannelInput!) { channel(input: $input) { ${fields} } }`,
    { input: { id } },
  );
  const channel = channelSchema.parse(data.channel);
  if (
    channel.id !== id ||
    channel.service !== "instagram" ||
    channel.isDisconnected ||
    channel.isLocked
  )
    throw new Error(
      "Connect an active Instagram Creator or Business channel in Buffer first",
    );
  return channel;
}
export const postSchema = z.object({
  id: z.string().min(1),
  channelId: z.string(),
  text: z.string(),
  status: z.enum([
    "draft",
    "needs_approval",
    "scheduled",
    "sending",
    "sent",
    "error",
  ]),
  sentAt: z.string().nullable(),
  externalLink: z.string().nullable(),
});
export type BufferPost = z.infer<typeof postSchema>;
const postFields = "id channelId text status sentAt externalLink";
export async function getBufferPost(id: string) {
  const data = await bufferRequest<{ post: unknown }>(
    `query StudioPost($input: PostInput!) { post(input: $input) { ${postFields} } }`,
    { input: { id } },
  );
  const post = postSchema.parse(data.post);
  if (post.id !== id) throw new BufferError();
  return post;
}
export async function createBufferPost(input: Record<string, unknown>) {
  const data = await bufferRequest<{
    createPost: { __typename: string; post?: unknown };
  }>(
    `mutation StudioPublish($input: CreatePostInput!) { createPost(input: $input) {
      __typename ... on PostActionSuccess { post { ${postFields} } }
      ... on MutationError { message }
    } }`,
    { input },
    true,
  );
  if (data.createPost?.__typename !== "PostActionSuccess") {
    if (data.createPost?.__typename) throw new BufferError(false);
    throw new BufferError(true);
  }
  const parsed = postSchema.safeParse(data.createPost.post);
  if (!parsed.success) throw new BufferError(true);
  return parsed.data;
}
