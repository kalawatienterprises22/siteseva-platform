/* eslint-disable @typescript-eslint/no-explicit-any */
import {NextRequest,NextResponse} from "next/server";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const validMonth=(v:string|null)=>Boolean(v&&/^\d{4}-\d{2}$/.test(v)&&Number(v.slice(5,7))>=1&&Number(v.slice(5,7))<=12);
export async function GET(req:NextRequest){
 const user=await getCurrentUser();if(!user||!user.roles.includes("MACHINE_OWNER"))return NextResponse.json({error:"केवल मशीन मालिक यह हिसाब देख सकता है।"},{status:403});
 const month=req.nextUrl.searchParams.get("month");if(!validMonth(month))return NextResponse.json({error:"सही महीना चुनें।"},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const result=await c.query(`
   SELECT a.id AS assignment_id,a.site_name,a.site_location,a.status,l.title AS machine_title,l.registration_number,COALESCE(f.benchmark_lph,l.fuel_efficiency_lph) AS benchmark_lph,
    f.opening_stock_litres,opening_audit.verification_status AS opening_verification_status,
    COALESCE(x.report_count,0) AS report_count,COALESCE(x.purchase_total,0) AS purchase_total,
    x.closing_stock,x.running_hours,COALESCE(x.incomplete_reports,0) AS incomplete_reports
   FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id
   LEFT JOIN machine_assignment_monthly_fuel f ON f.assignment_id=a.id AND f.month_start=$2::date
   LEFT JOIN LATERAL (SELECT verification_status FROM machine_assignment_change_audits WHERE assignment_id=a.id AND field_label='Monthly Opening Diesel Stock (' || to_char($2::date,'YYYY-MM') || ')' ORDER BY created_at DESC LIMIT 1) opening_audit ON true
   LEFT JOIN LATERAL (
    WITH effective AS (
     SELECT e.entry_at,COALESCE(r.entry_type,e.entry_type) AS entry_type,COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,
      COALESCE(r.notes,e.notes)::jsonb AS report,COALESCE(r.status,e.approval_status) AS approval_status
     FROM driver_activity_entries e
     LEFT JOIN LATERAL (SELECT rr.entry_type,rr.numeric_value,rr.notes,rr.status FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) r ON true
     WHERE e.assignment_id=a.id
    ), daily AS (
     SELECT * FROM effective WHERE entry_type='DAILY_REPORT' AND approval_status='APPROVED'
      AND (report->>'workDate')::date >= $2::date AND (report->>'workDate')::date < ($2::date + interval '1 month')
    )
    SELECT COUNT(*) AS report_count,
     SUM(CASE WHEN report ? 'dieselPurchaseLitres' THEN NULLIF(report->>'dieselPurchaseLitres','')::numeric ELSE NULL END) AS purchase_total,
     (SELECT NULLIF(d2.report->>'closingTankLitres','')::numeric FROM daily d2 WHERE d2.report ? 'closingTankLitres' ORDER BY (d2.report->>'workDate')::date DESC,d2.entry_at DESC LIMIT 1) AS closing_stock,
     SUM(COALESCE(numeric_value,0)) AS running_hours,
     COUNT(*) FILTER (WHERE NOT (report ? 'dieselPurchaseLitres') OR NOT (report ? 'closingTankLitres') OR NULLIF(report->>'closingTankLitres','') IS NULL) AS incomplete_reports
    FROM daily
   ) x ON true
   WHERE a.owner_user_id=$1 AND a.status IN ('ACTIVE','COMPLETED','PLANNED')
   ORDER BY a.starts_at DESC LIMIT 100
  `,[user.id,month+"-01"]);
  await c.query("COMMIT");
  const rows=result.rows.map((r:any)=>{
   const opening=r.opening_verification_status==="VERIFIED"&&r.opening_stock_litres!==null?Number(r.opening_stock_litres):null;
   const purchase=Number(r.purchase_total||0),closing=r.closing_stock===null?null:Number(r.closing_stock),hours=Number(r.running_hours||0);
   const ready=opening!==null&&closing!==null&&Number(r.incomplete_reports||0)===0&&Number(r.report_count||0)>0;
   const actual=ready?opening+purchase-closing:null,rate=r.benchmark_lph===null?null:Number(r.benchmark_lph);
   const expected=rate!==null?rate*hours:null;
   return {...r,opening_stock_litres:opening,opening_verification_status:r.opening_verification_status||"NOT_SUBMITTED",purchase_total:purchase,closing_stock:closing,running_hours:hours,actual_consumption:actual,actual_average_lph:actual!==null&&hours>0?actual/hours:null,expected_consumption:expected,variance_litres:expected!==null&&actual!==null?expected-actual:null,reconciliation_ready:ready};
  });
  if(req.nextUrl.searchParams.get("format")==="print"){
   const esc=(v:unknown)=>String(v??"—").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));
   const body=rows.map((r:any)=>`<tr><td>${esc(r.machine_title)}<br>${esc(r.site_name)}<br>${esc(r.registration_number)}</td><td>${esc(r.opening_stock_litres)}</td><td>${esc(r.purchase_total)}</td><td>${esc(r.closing_stock)}</td><td>${esc(r.running_hours)}</td><td>${esc(r.actual_consumption)}</td><td>${esc(r.actual_average_lph)}</td><td>${esc(r.expected_consumption)}</td><td>${esc(r.variance_litres)}</td><td>${r.reconciliation_ready?"Ready":"Incomplete"}</td></tr>`).join("");
   const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SITE SEVA Diesel Reconciliation ${esc(month)}</title><style>body{font:12px Arial,sans-serif;margin:24px;color:#171717}h1{font-size:20px}p{color:#555}table{width:100%;border-collapse:collapse}th,td{border:1px solid #aaa;padding:7px;text-align:left;vertical-align:top}th{background:#eee}button{padding:9px 14px;margin-bottom:16px}@media print{body{margin:8mm}button{display:none}tr{break-inside:avoid}}</style></head><body><h1>SITE SEVA · Monthly Diesel Reconciliation</h1><p>Month: ${esc(month)} · Generated: ${esc(new Date().toLocaleString("en-IN"))}</p><p>Actual = Opening Stock + Approved Diesel Purchases − Final Approved Closing Stock. Expected = Owner benchmark (L/hour) × Approved Running Hours. Positive Difference means actual consumption was below expected.</p><button onclick="window.print()">Print / Save as PDF</button><table><thead><tr><th>Machine / Site</th><th>Opening (L)</th><th>Purchases (L)</th><th>Closing (L)</th><th>Hours</th><th>Actual Used (L)</th><th>Actual Avg (L/h)</th><th>Expected (L)</th><th>Expected − Actual (L)</th><th>Status</th></tr></thead><tbody>${body||'<tr><td colspan="10">No assignments found.</td></tr>'}</tbody></table></body></html>`;
   return new NextResponse(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  return NextResponse.json({month,rows},{headers:{"Cache-Control":"private, no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Monthly Diesel हिसाब तैयार नहीं हो सका।"},{status:503});}finally{c.release();}
}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin"),host=req.headers.get("host");if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("MACHINE_OWNER"))return NextResponse.json({error:"केवल मशीन मालिक Opening Stock दर्ज कर सकता है।"},{status:403});
 const body=await req.json().catch(()=>null);const assignmentId=String(body?.assignmentId||""),month=String(body?.month||""),opening=Number(body?.openingStockLitres),reason=String(body?.reason||"").trim();
 if(!/^[0-9a-f-]{36}$/i.test(assignmentId)||!validMonth(month)||!Number.isFinite(opening)||opening<0||opening>1000000||reason.length<3||reason.length>1000)return NextResponse.json({error:"Assignment, महीना और Opening Stock सही भरें।"},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const own=await c.query("SELECT id FROM machine_assignments WHERE id=$1 AND owner_user_id=$2 FOR UPDATE",[assignmentId,user.id]);
  if(!own.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"यह Assignment आपकी मशीन का नहीं है।"},{status:403});}
  const previous=await c.query("SELECT opening_stock_litres FROM machine_assignment_monthly_fuel WHERE assignment_id=$1 AND month_start=$2::date FOR UPDATE",[assignmentId,month+"-01"]);
  await c.query(`INSERT INTO machine_assignment_monthly_fuel(assignment_id,month_start,opening_stock_litres,benchmark_lph,created_by)
   SELECT a.id,$2::date,$3,l.fuel_efficiency_lph,$4 FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id WHERE a.id=$1
   ON CONFLICT(assignment_id,month_start) DO UPDATE SET opening_stock_litres=EXCLUDED.opening_stock_litres,benchmark_lph=COALESCE(machine_assignment_monthly_fuel.benchmark_lph,EXCLUDED.benchmark_lph),updated_at=now()`,[assignmentId,month+"-01",opening,user.id]);
  const fieldLabel="Monthly Opening Diesel Stock ("+month+")";
  const audit=await c.query("INSERT INTO machine_assignment_change_audits(assignment_id,field_label,old_value,new_value,reason,changed_by,changed_by_role,supervisor_user_id) SELECT a.id,$2,$3::jsonb,$4::jsonb,$5,$6,'MACHINE_OWNER',a.supervisor_user_id FROM machine_assignments a WHERE a.id=$1 RETURNING id,supervisor_user_id",[assignmentId,fieldLabel,previous.rowCount?JSON.stringify(Number(previous.rows[0].opening_stock_litres)):null,JSON.stringify({month,openingStockLitres:opening}),reason,user.id]);
  if(audit.rows[0]?.supervisor_user_id)await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,NULL,NULL,$2,$3,'ASSIGNMENT_CHANGE','मासिक Opening Diesel Stock Verification',$4,'UNREAD')",[assignmentId,user.id,audit.rows[0].supervisor_user_id,"Owner ने "+month+" की Opening Stock "+opening+" L दर्ज/बदली है। कारण: "+reason+" · Verification आवश्यक है।"]);
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'MACHINE_OWNER','MONTHLY_FUEL_OPENING_SUBMITTED','MACHINE_ASSIGNMENT',$2,'SUCCESS',$3::jsonb)",[user.id,assignmentId,JSON.stringify({month,openingStockLitres:opening,reason,auditId:audit.rows[0].id,supervisorNotified:Boolean(audit.rows[0]?.supervisor_user_id)})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,message:audit.rows[0]?.supervisor_user_id?"Opening Stock Supervisor Verification के लिए भेजी गई।":"Opening Stock सेव हुई; Assignment पर Supervisor नियुक्त होने के बाद Verification होगी।",verificationPending:true});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Opening Stock सेव नहीं हुई।"},{status:503});}finally{c.release();}
}
