import { env } from "../env";
export const REQUIRED_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_insights",
];
export class InstagramError extends Error {
  constructor(
    public code: number,
    public retryable = false,
  ) {
    super(
      `Instagram request failed (${code}); check connection or permissions`,
    );
  }
}
export async function metaRequest<T>(
  url: string | URL,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
  } catch {
    throw new InstagramError(0, true);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) {
    const code = Number(data?.error?.code) || response.status;
    throw new InstagramError(
      code,
      response.status === 429 ||
        response.status >= 500 ||
        [4, 17, 32, 613].includes(code),
    );
  }
  if (data === null) throw new InstagramError(502, true);
  return data as T;
}
export function graph<T>(
  path: string,
  token: string,
  params: Record<string, string> = {},
) {
  const url = new URL(
    `https://graph.instagram.com/${env().META_API_VERSION}/${path}`,
  );
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return metaRequest<T>(url, { headers: { Authorization: `Bearer ${token}` } });
}
export function authorizationUrl(state: string) {
  const e = env();
  if (!e.META_APP_ID || !e.META_APP_SECRET)
    throw new Error("Configure META_APP_ID and META_APP_SECRET first");
  const u = new URL("https://www.instagram.com/oauth/authorize");
  Object.entries({
    client_id: e.META_APP_ID,
    redirect_uri: `${e.APP_URL}/api/instagram/callback`,
    response_type: "code",
    scope: REQUIRED_SCOPES.join(","),
    state,
  }).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}
export type Token = { access_token: string; expires_in: number };
export async function exchangeCode(code: string) {
  const e = env();
  const short = await metaRequest<{
    access_token?: string;
    user_id?: string;
    permissions?: string;
    data?: { access_token: string; user_id: string; permissions?: string }[];
  }>("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: e.META_APP_ID,
      client_secret: e.META_APP_SECRET,
      grant_type: "authorization_code",
      redirect_uri: `${e.APP_URL}/api/instagram/callback`,
      code,
    }),
  });
  const item = short.data?.[0] ?? short;
  if (!item.access_token || !item.user_id) throw new InstagramError(400);
  const u = new URL("https://graph.instagram.com/access_token");
  u.search = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: e.META_APP_SECRET,
    access_token: item.access_token,
  }).toString();
  const long = await metaRequest<Token>(u);
  if (!long.access_token || !(long.expires_in > 0))
    throw new InstagramError(400);
  return {
    ...long,
    id: String(item.user_id),
    scopes: item.permissions?.split(",") ?? [],
  };
}
