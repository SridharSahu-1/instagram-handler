import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireOwner, cookieOptions } from "@/lib/auth/session";
import { beginOAuth } from "@/lib/instagram/accounts";
export async function GET() {
  await requireOwner();
  try {
    const flow = await beginOAuth();
    (await cookies()).set("ih_oauth", flow.state, {
      ...cookieOptions(),
      maxAge: 600,
    });
    return NextResponse.redirect(flow.url);
  } catch {
    return NextResponse.json(
      { error: "Configure the Meta app before connecting" },
      { status: 400 },
    );
  }
}
