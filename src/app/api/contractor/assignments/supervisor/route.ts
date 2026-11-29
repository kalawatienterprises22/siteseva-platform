import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("REQUEST"), assignmentId: z.string().uuid(), supervisorUserId: z.string().uuid() }),
  z.object({ action: z.literal("ACCEPT"), requestId: z.string().uuid() }),
  z.object({ action: z.literal("REJECT"), requestId: z.string().uuid(), note: z.string().trim().min(3).max(500) }),
]);

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "लॉगिन जरूरी है।" }, { status: 401 });
  if (!user.roles.includes("CONTRACTOR") && !user.roles.includes("SITE_SUPERVISOR")) {
    return NextResponse.json({ error: "यह जानकारी केवल Contractor और Supervisor के लिए है।" }, { status: 403 });
  }
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await client.query("SELECT set_config('app.is_super_admin','false',true)");
    const result = await client.query<{ data: Record<string, unknown> }>(
      "SELECT app_list_supervisor_assignments() AS data",
    );
    await client.query("COMMIT");
    return NextResponse.json(result.rows[0]?.data ?? { assignments: [], supervisors: [], requests: [] }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Supervisor कार्यक्षेत्र का डेटा उपलब्ध नहीं है।" }, { status: 503 });
  } finally {
    client.release();
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "लॉगिन जरूरी है।" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "अनुरोध की जानकारी सही नहीं है।" }, { status: 400 });
  const data = parsed.data;

  if (data.action === "REQUEST" && !user.roles.includes("CONTRACTOR")) {
    return NextResponse.json({ error: "केवल Contractor Supervisor नियुक्त कर सकता है।" }, { status: 403 });
  }
  if (data.action !== "REQUEST" && !user.roles.includes("SITE_SUPERVISOR")) {
    return NextResponse.json({ error: "यह कार्रवाई केवल Supervisor कर सकता है।" }, { status: 403 });
  }

  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await client.query("SELECT set_config('app.is_super_admin','false',true)");
    const result = await client.query<{ request_id: string; request_status: string }>(
      "SELECT * FROM app_manage_supervisor_assignment($1,$2,$3,$4)",
      [
        data.action,
        data.action === "REQUEST" ? data.assignmentId : data.requestId,
        data.action === "REQUEST" ? data.supervisorUserId : null,
        data.action === "REJECT" ? data.note : null,
      ],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, ...result.rows[0] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await client.query("ROLLBACK");
    const message = error instanceof Error ? error.message : "";
    if (/not allowed|not assigned|not active/i.test(message)) {
      return NextResponse.json({ error: "इस Supervisor या Assignment के लिए अनुमति नहीं है।" }, { status: 403 });
    }
    if (/already|not found|pending/i.test(message)) {
      return NextResponse.json({ error: "यह अनुरोध उपलब्ध नहीं है या पहले ही संसाधित हो चुका है।" }, { status: 409 });
    }
    return NextResponse.json({ error: "Supervisor कार्रवाई पूरी नहीं हो सकी।" }, { status: 503 });
  } finally {
    client.release();
  }
}
