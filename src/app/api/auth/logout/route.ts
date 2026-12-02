import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, revokeCurrentSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let isSuperAdmin = false;
  try {
    const user = await getCurrentUser();
    isSuperAdmin = Boolean(user?.roles.includes("SUPER_ADMIN"));
    await revokeCurrentSession();
    const destination = isSuperAdmin ? "/super-admin/login?loggedOut=1" : "/login?loggedOut=1";
    return NextResponse.redirect(new URL(destination, request.url), {
      status: 303,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    const destination = isSuperAdmin ? "/super-admin/login?logoutError=1" : "/login?logoutError=1";
    return NextResponse.redirect(new URL(destination, request.url), {
      status: 303,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
