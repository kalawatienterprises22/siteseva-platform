import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RIGHTS = new Set(["MANUFACTURER_AUTHORIZED","LICENSED_IMAGE","DEALER_SUBMITTED","USER_SUBMITTED","ORIGINAL_ARTWORK"]);
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
function admin(user: Awaited<ReturnType<typeof getCurrentUser>>) {
  return Boolean(user && user.roles.includes("SUPER_ADMIN"));
}
async function beginAdmin(userId: string) {
  const client = await getDb().connect();
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.user_id',$1,true)", [userId]);
  await client.query("SELECT set_config('app.is_super_admin','true',true)");
  return client;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!admin(user)) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const client = await beginAdmin(user!.id);
  try {
    const result = await client.query(
      `SELECT id,make,model,part_number,part_name,description,serial_numbers,serial_range_note,
              image_url,diagram_url,diagram_part_label,source_name,source_reference,rights_basis,
              rights_reference,verification_reference,verification_status,status,created_at
         FROM spare_parts_catalog
        ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'PAUSED' THEN 1 WHEN 'APPROVED' THEN 2 ELSE 3 END,
                 created_at DESC
        LIMIT 250`,
    );
    await client.query("COMMIT");
    return NextResponse.json({ items: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Parts queue could not be loaded." }, { status: 503 });
  } finally { client.release(); }
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!admin(user)) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const records = Array.isArray(body?.items) ? body.items : body && typeof body === "object" ? [body] : [];
  if (!records.length || records.length > 100) {
    return NextResponse.json({ error: "एक बार में 1 से 100 records भेजें।" }, { status: 400 });
  }
  const normalized = [];
  for (let i=0;i<records.length;i++) {
    const r=records[i] || {};
    const make=clean(r.make,80), model=clean(r.model,100), part_number=clean(r.part_number,100);
    const part_name=clean(r.part_name,180), source_name=clean(r.source_name,160);
    const rights_basis=clean(r.rights_basis,40), rights_reference=clean(r.rights_reference,500);
    if (make.length<2 || model.length<2 || !part_number || part_name.length<2 || !source_name || !RIGHTS.has(rights_basis) || !rights_reference || /REPLACE|DEMO|SAMPLE|PLACEHOLDER|TBD|N\\/A/i.test(rights_reference)) {
      return NextResponse.json({ error: `Record ${i+1}: make, model, part number, part name, source, valid rights basis और rights reference जरूरी हैं।` }, { status: 400 });
    }
    const serials=Array.isArray(r.serial_numbers) ? r.serial_numbers.slice(0,100).map((v:unknown)=>clean(v,100)).filter(Boolean) : clean(r.serial_numbers,5000).split(/[;,]/).map(v=>v.trim()).filter(Boolean).slice(0,100);
    normalized.push({make,model,part_number,part_name,description:clean(r.description,3000),serials,
      serial_range_note:clean(r.serial_range_note,500)||null,image_url:clean(r.image_url,1000)||null,
      diagram_url:clean(r.diagram_url,1000)||null,diagram_part_label:clean(r.diagram_part_label,180)||null,
      source_name,source_reference:clean(r.source_reference,500)||null,rights_basis,rights_reference});
  }
  const client=await beginAdmin(user!.id);
  try {
    const ids:string[]=[];
    for (const r of normalized) {
      const result=await client.query<{id:string}>(
        `INSERT INTO spare_parts_catalog
          (make,model,part_number,part_name,description,serial_numbers,serial_range_note,image_url,
           diagram_url,diagram_part_label,source_name,source_reference,rights_basis,rights_reference,
           verification_status,status,created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PENDING','PENDING',$15)
         RETURNING id`,
        [r.make,r.model,r.part_number,r.part_name,r.description,r.serials,r.serial_range_note,r.image_url,
         r.diagram_url,r.diagram_part_label,r.source_name,r.source_reference,r.rights_basis,r.rights_reference,user!.id],
      );
      ids.push(result.rows[0].id);
    }
    await client.query(
      `INSERT INTO app_audit_logs (request_id,actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
       VALUES ($1,$2,'SUPER_ADMIN','PARTS_BULK_SUBMIT','SPARE_PARTS_CATALOG',$3,'SUCCESS',$4::jsonb)`,
      [randomUUID(),user!.id,ids.join(","),JSON.stringify({count:ids.length,rights_checked:true})],
    );
    await client.query("COMMIT");
    return NextResponse.json({ created: ids.length, ids }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const message=error instanceof Error && error.message.includes("spare_parts_catalog") ? "Duplicate या invalid record मिला। डेटा जाँचें।" : "Records save नहीं हो पाए।";
    return NextResponse.json({ error: message }, { status: 400 });
  } finally { client.release(); }
}

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!admin(user)) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body=await request.json().catch(()=>null);
  const id=clean(body?.id,64), status=clean(body?.status,16), verification=clean(body?.verification_status,16), verificationReference=clean(body?.verification_reference,1000);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["APPROVED","REJECTED","PAUSED","PENDING"].includes(status) ||
      !["PENDING","VERIFIED","UNVERIFIED"].includes(verification) || (verification === "VERIFIED" && verificationReference.length < 5)) {
    return NextResponse.json({ error: "Invalid review update." }, { status: 400 });
  }
  const client=await beginAdmin(user!.id);
  try {
    const result=await client.query(
      `UPDATE spare_parts_catalog SET status=$1,verification_status=$2,verification_reference=$3,updated_at=now()
        WHERE id=$4 RETURNING id`,
      [status,verification,verification === "VERIFIED" ? verificationReference : null,id],
    );
    if (!result.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({error:"Part record not found."},{status:404}); }
    await client.query(
      `INSERT INTO app_audit_logs (request_id,actor_user_id,actor_role_key,action,target_type,target_id,outcome,details)
       VALUES ($1,$2,'SUPER_ADMIN','PARTS_REVIEW','SPARE_PARTS_CATALOG',$3,'SUCCESS',$4::jsonb)`,
      [randomUUID(),user!.id,id,JSON.stringify({status,verification_status:verification,verification_reference:verification === "VERIFIED" ? verificationReference : null})],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok:true });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({error:"Review update failed."},{status:400});
  } finally { client.release(); }
}
