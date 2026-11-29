import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const decisionSchema = z.object({
  entryId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT", "REQUEST_CORRECTION"]),
  note: z.string().trim().max(500).default(""),
}).refine((value) => value.decision === "APPROVE" || value.note.length >= 3, {
  message: "Reject या Correction के लिए कारण कम से कम 3 अक्षर का होना चाहिए।",
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !user.roles.includes("SITE_SUPERVISOR")) {
    return NextResponse.json({ error: "केवल नियुक्त Supervisor यह रिपोर्ट देख सकता है।" }, { status: 403 });
  }
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await client.query("SELECT set_config('app.is_super_admin','false',true)");
    const result = await client.query(
      `SELECT e.id,e.assignment_id,e.entry_type,e.entry_at,e.numeric_value,e.notes,
              e.approval_status,e.review_note,a.site_name,a.site_location,
              l.title AS machine_title,u.display_name AS driver_name
         FROM driver_activity_entries e
         JOIN machine_assignments a ON a.id=e.assignment_id
         JOIN marketplace_listings l ON l.id=a.machine_listing_id
         JOIN app_users u ON u.id=e.driver_user_id
        WHERE a.supervisor_user_id=$1
          AND a.status='ACTIVE'
          AND e.approval_status='PENDING'
        ORDER BY e.entry_at ASC
        LIMIT 100`,
      [user.id],
    );
    await client.query("COMMIT");
    return NextResponse.json({ entries: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Driver Reports अभी उपलब्ध नहीं हैं।" }, { status: 503 });
  } finally {
    client.release();
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user || !user.roles.includes("SITE_SUPERVISOR")) {
    return NextResponse.json({ error: "केवल नियुक्त Supervisor निर्णय दे सकता है।" }, { status: 403 });
  }
  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "जानकारी जाँचें।" }, { status: 400 });
  }

  const { entryId, decision, note } = parsed.data;
  const status = decision === "APPROVE" ? "APPROVED" : decision === "REJECT" ? "REJECTED" : "CORRECTION_REQUESTED";
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await client.query("SELECT set_config('app.is_super_admin','false',true)");
    const updated = await client.query(
      `UPDATE driver_activity_entries e
          SET approval_status=$1,reviewed_by=$2,reviewed_at=now(),review_note=$3
         FROM machine_assignments a
        WHERE e.id=$4
          AND a.id=e.assignment_id
          AND a.supervisor_user_id=$2
          AND a.status='ACTIVE'
          AND e.approval_status='PENDING'
        RETURNING e.id,e.approval_status,e.reviewed_at`,
      [status, user.id, note || null, entryId],
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "यह रिपोर्ट आपकी Active नियुक्त साइट की नहीं है या पहले ही देखी जा चुकी है।" }, { status: 409 });
    }
    await client.query(
      `INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
       VALUES($1,'SITE_SUPERVISOR',$2,'DRIVER_ACTIVITY',$3,'SUCCESS',$4::jsonb)`,
      [user.id, `DRIVER_ENTRY_${status}`, entryId, JSON.stringify({ note })],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, entry: updated.rows[0] });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "रिपोर्ट पर निर्णय सेव नहीं हो सका।" }, { status: 503 });
  } finally {
    client.release();
  }
}
