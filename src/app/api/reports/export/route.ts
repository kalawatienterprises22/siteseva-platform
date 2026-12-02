import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AuditRow = {created_at:string;machine_title:string;site_name:string;field_label:string;old_value:string|null;new_value:string;reason:string;changed_by_name:string;changed_by_role:string;verification_status:string;review_reason:string|null;reviewed_by_name:string|null};
type ReportRow = {
  entry_at: string;
  machine_title: string;
  site_name: string;
  site_location: string;
  driver_name: string;
  entry_type: string;
  numeric_value: string | number | null;
  notes: string | null;
  approval_status: string;
  review_note: string | null;
  reviewed_at: string | null;
  revision_no: number;
};

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^\s*[=+@\-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function html(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  } as Record<string, string>)[char] || char);
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "लॉगिन जरूरी है।" }, { status: 401 });
  const view = request.nextUrl.searchParams.get("view");
  const format = request.nextUrl.searchParams.get("format") || "csv";
  if (view !== "owner" && view !== "contractor") return NextResponse.json({ error: "Invalid report view." }, { status: 400 });
  const role = view === "owner" ? "MACHINE_OWNER" : "CONTRACTOR";
  if (!user.roles.includes(role)) return NextResponse.json({ error: "इस रिपोर्ट की अनुमति नहीं है।" }, { status: 403 });
  if (format !== "csv" && format !== "print") return NextResponse.json({ error: "Unsupported export format." }, { status: 400 });

  const scope = view === "owner"
    ? "a.owner_user_id=$1"
    : "a.contractor_organization_id IN (SELECT m.organization_id FROM app_org_memberships m WHERE m.user_id=$1 AND m.membership_status='ACTIVE')";
  const client = await getDb().connect();
  let rows: ReportRow[] = [];
  let audits: AuditRow[] = [];
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)", [user.id]);
    const result = await client.query(`
      SELECT COALESCE(r.entry_at,e.entry_at) AS entry_at,l.title AS machine_title,
        a.site_name,a.site_location,u.display_name AS driver_name,
        COALESCE(r.entry_type,e.entry_type) AS entry_type,
        COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,
        COALESCE(r.notes,e.notes) AS notes,
        COALESCE(r.status,e.approval_status) AS approval_status,
        COALESCE(r.review_note,e.review_note) AS review_note,
        COALESCE(r.reviewed_at,e.reviewed_at) AS reviewed_at,
        COALESCE(r.revision_no,1) AS revision_no
      FROM driver_activity_entries e
      JOIN machine_assignments a ON a.id=e.assignment_id
      JOIN marketplace_listings l ON l.id=a.machine_listing_id
      LEFT JOIN app_users u ON u.id=e.driver_user_id
      LEFT JOIN LATERAL (
        SELECT rr.* FROM driver_activity_entry_revisions rr
        WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1
      ) r ON true
      WHERE ${scope}
      ORDER BY COALESCE(r.entry_at,e.entry_at) DESC
      LIMIT 5000
    `, [user.id]);
    rows = result.rows as ReportRow[];
    const auditResult=await client.query(`
      SELECT x.created_at,l.title AS machine_title,a.site_name,x.field_label,
        x.old_value::text AS old_value,x.new_value::text AS new_value,x.reason,
        actor.display_name AS changed_by_name,x.changed_by_role,x.verification_status,
        x.review_reason,reviewer.display_name AS reviewed_by_name
      FROM machine_assignment_change_audits x
      JOIN machine_assignments a ON a.id=x.assignment_id
      JOIN marketplace_listings l ON l.id=a.machine_listing_id
      LEFT JOIN app_users actor ON actor.id=x.changed_by
      LEFT JOIN app_users reviewer ON reviewer.id=x.reviewed_by
      WHERE ${scope}
      ORDER BY x.created_at DESC LIMIT 5000
    `,[user.id]);
    audits=auditResult.rows as AuditRow[];
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "रिपोर्ट तैयार नहीं हो सकी।" }, { status: 503 });
  } finally {
    client.release();
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const headers = ["Entry Time", "Machine", "Site", "Site Location", "Driver", "Entry Type", "Value", "Driver Notes", "Approval Status", "Supervisor Note", "Reviewed At", "Revision"];
  const values = rows.map((row) => [
    row.entry_at, row.machine_title, row.site_name, row.site_location, row.driver_name,
    row.entry_type, row.numeric_value, row.notes, row.approval_status, row.review_note,
    row.reviewed_at, row.revision_no
  ]);
  if (format === "csv") {
    const csv = "\uFEFF" + [headers, ...values].map((line) => line.map(csvCell).join(",")).join("\r\n");
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="siteseva-${view}-reports-${stamp}.csv"`,
        "Cache-Control": "private, no-store"
      }
    });
  }

  const body = rows.map((row) => `<tr>
    <td>${html(new Date(row.entry_at).toLocaleString("en-IN"))}</td><td>${html(row.machine_title)}</td>
    <td>${html(row.site_name)}<br>${html(row.site_location)}</td><td>${html(row.driver_name)}</td>
    <td>${html(row.entry_type)}</td><td>${html(row.numeric_value)}</td><td>${html(row.notes)}</td>
    <td>${html(row.approval_status)}</td><td>${html(row.review_note)}</td>
    <td>${html(row.reviewed_at ? new Date(row.reviewed_at).toLocaleString("en-IN") : "")}</td>
    <td>${html(row.revision_no)}</td></tr>`).join("");
  const title = view === "owner" ? "Machine Owner Daily Reports" : "Contractor Daily Reports";
  const auditBody=audits.map((row)=>`<tr><td>${html(new Date(row.created_at).toLocaleString("en-IN"))}</td><td>${html(row.machine_title)} · ${html(row.site_name)}</td><td>${html(row.field_label)}</td><td>${html(row.old_value)}</td><td>${html(row.new_value)}</td><td>${html(row.reason)}</td><td><strong>${html(row.changed_by_role)} · ${html(row.changed_by_name)}</strong></td><td><strong>${html(row.verification_status)}</strong></td><td>${html(row.review_reason||"")}${row.reviewed_by_name?" · "+html(row.reviewed_by_name):""}</td></tr>`).join("");
  const document = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
    <style>
      body{font:12px Arial,sans-serif;color:#171717;margin:24px}header{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:18px}
      h1{font-size:20px;margin:0 0 6px}p{color:#555;margin:4px 0}button{padding:9px 14px;border:0;border-radius:6px;background:#111;color:#fff;font-weight:600}
      table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eee}
      @media print{body{margin:8mm}button{display:none}tr{break-inside:avoid}thead{display:table-header-group}}
    </style></head><body><header><div><h1>SITE SEVA · ${title}</h1><p>Generated: ${html(new Date().toLocaleString("en-IN"))} · Records: ${rows.length}</p><p>Report includes the latest submitted revision and its approval status.</p></div><button onclick="window.print()">Print / Save as PDF</button></header>
    <table><thead><tr>${headers.map((head) => `<th>${html(head)}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="12">No report records found.</td></tr>`}</tbody></table>
    <h2>EDIT / CHANGE HISTORY · ${audits.length} Records</h2><p>Every edit includes the reason, editor identity and Supervisor verification decision.</p>
    <table><thead><tr><th>Date & Time</th><th>Machine / Site</th><th>Field</th><th>Old Value</th><th>New Value</th><th>Reason</th><th>Edited By</th><th>Status</th><th>Supervisor Note</th></tr></thead><tbody>${auditBody || `<tr><td colspan="9">No edit history found.</td></tr>`}</tbody></table>
    <script>document.title=${JSON.stringify("SITE SEVA " + title + " " + stamp)};</script></body></html>`;
  return new NextResponse(document, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
  });
}
