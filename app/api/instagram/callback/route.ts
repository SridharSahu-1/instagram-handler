import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireOwner } from "@/lib/auth/session";
import { equalSecret } from "@/lib/crypto";
import { finishOAuth } from "@/lib/instagram/accounts";
import { env } from "@/lib/env";
export async function GET(request: NextRequest) {
  await requireOwner();
  const jar = await cookies();
  const expected = jar.get("ih_oauth")?.value;
  jar.delete("ih_oauth");
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  if (!state || !expected || !equalSecret(state, expected) || !code)
    return NextResponse.json(
      { error: "Authorization canceled or state invalid; start again" },
      { status: 400 },
    );
  try {
    await finishOAuth(state, code);
  } catch {
    return NextResponse.json(
      { error: "Instagram connection failed. Check app setup and try again." },
      { status: 400 },
    );
  }
  return NextResponse.redirect(new URL("/settings?connected=1", env().APP_URL));
}
