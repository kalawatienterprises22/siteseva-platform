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
   SELECT a.id AS assignment_id,a.site_name,a.site_location,a.status,l.title AS machine_title,l.registration_number,l.fuel_efficiency_lph,
    f.opening_stock_litres,
    COALESCE(x.report_count,0) AS report_count,COALESCE(x.purchase_total,0) AS purchase_total,
    x.closing_stock,x.running_hours,COALESCE(x.incomplete_reports,0) AS incomplete_reports
   FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id
   LEFT JOIN machine_assignment_monthly_fuel f ON f.assignment_id=a.id AND f.month_start=$2::date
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
   const opening=r.opening_stock_litres===null?null:Number(r.opening_stock_litres);
   const purchase=Number(r.purchase_total||0),closing=r.closing_stock===null?null:Number(r.closing_stock),hours=Number(r.running_hours||0);
   const ready=opening!==null&&closing!==null&&Number(r.incomplete_reports||0)===0&&Number(r.report_count||0)>0;
   const actual=ready?opening+purchase-closing:null,rate=r.fuel_efficiency_lph===null?null:Number(r.fuel_efficiency_lph);
   const expected=rate!==null?rate*hours:null;
   return {...r,opening_stock_litres:opening,purchase_total:purchase,closing_stock:closing,running_hours:hours,actual_consumption:actual,actual_average_lph:actual!==null&&hours>0?actual/hours:null,expected_consumption:expected,variance_litres:expected!==null&&actual!==null?expected-actual:null,reconciliation_ready:ready};
  });
  return NextResponse.json({month,rows},{headers:{"Cache-Control":"private, no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Monthly Diesel हिसाब तैयार नहीं हो सका।"},{status:503});}finally{c.release();}
}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin"),host=req.headers.get("host");if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("MACHINE_OWNER"))return NextResponse.json({error:"केवल मशीन मालिक Opening Stock दर्ज कर सकता है।"},{status:403});
 const body=await req.json().catch(()=>null);const assignmentId=String(body?.assignmentId||""),month=String(body?.month||""),opening=Number(body?.openingStockLitres);
 if(!/^[0-9a-f-]{36}$/i.test(assignmentId)||!validMonth(month)||!Number.isFinite(opening)||opening<0||opening>1000000)return NextResponse.json({error:"Assignment, महीना और Opening Stock सही भरें।"},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const own=await c.query("SELECT id FROM machine_assignments WHERE id=$1 AND owner_user_id=$2 FOR UPDATE",[assignmentId,user.id]);
  if(!own.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"यह Assignment आपकी मशीन का नहीं है।"},{status:403});}
  await c.query(`INSERT INTO machine_assignment_monthly_fuel(assignment_id,month_start,opening_stock_litres,created_by)
   VALUES($1,$2::date,$3,$4)
   ON CONFLICT(assignment_id,month_start) DO UPDATE SET opening_stock_litres=EXCLUDED.opening_stock_litres,updated_at=now()`,[assignmentId,month+"-01",opening,user.id]);
  await c.query("COMMIT");return NextResponse.json({ok:true,message:"महीने की Opening Diesel Stock सेव हो गई।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Opening Stock सेव नहीं हुई।"},{status:503});}finally{c.release();}
}
