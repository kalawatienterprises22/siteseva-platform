import { NextRequest, NextResponse } from "next/server";
import { revokeCurrentSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isCrossOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export async function POST(request: NextRequest) {
  if (isCrossOrigin(request)) {
    return NextResponse.json({ error: "अनुमति नहीं है।" }, { status: 403 });
  }

  const wantsPage = request.headers.get("accept")?.includes("text/html") ?? false;
  const loginPath = request.headers.get("referer")?.includes("/super-admin")
    ? "/super-admin/login"
    : "/login";

  try {
    await revokeCurrentSession();
  } catch {
    return NextResponse.json({ error: "सत्र बंद नहीं हो सका।" }, { status: 500 });
  }

  if (wantsPage) {
    // 303 makes the browser follow the native form POST with a GET to the login page.
    return NextResponse.redirect(new URL(loginPath, request.url), {
      status: 303,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
