import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({entryId:z.string().uuid(),dailyReport:z.object({workDate:z.string().date(),meterStart:z.number().min(0).max(10000000),meterEnd:z.number().min(0).max(10000000),dieselLitres:z.number().min(0).max(10000),breakdownHours:z.number().min(0).max(24),remarks:z.string().max(1000).default("")}),reason:z.string().trim().min(3).max(1000)}).superRefine((v,ctx)=>{if(v.dailyReport.meterEnd<v.dailyReport.meterStart)ctx.addIssue({code:"custom",message:"Meter की अंतिम Reading शुरुआती Reading से कम नहीं हो सकती।"});if(v.dailyReport.meterEnd-v.dailyReport.meterStart>24)ctx.addIssue({code:"custom",message:"एक दिन में Running Hours 24 से अधिक नहीं हो सकते।"});if(v.dailyReport.breakdownHours>v.dailyReport.meterEnd-v.dailyReport.meterStart)ctx.addIssue({code:"custom",message:"Breakdown Hours Running Hours से अधिक नहीं हो सकते।"});});
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");try{return Boolean(o&&h&&new URL(o).host===h)}catch{return false}}
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("SUPER_ADMIN")))return NextResponse.json({error:"केवल मशीन मालिक यह रिपोर्ट सुधार सकता है।"},{status:403});
 const parsed=schema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||"सुधार की जानकारी जाँचें।"},{status:400});
 const d=parsed.data,c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)",[user.id,user.roles.includes("SUPER_ADMIN")?"true":"false"]);
  const current=await c.query(`SELECT e.id,e.assignment_id,COALESCE(latest.entry_type,e.entry_type) AS entry_type,e.entry_at,COALESCE(latest.numeric_value,e.numeric_value) AS numeric_value,COALESCE(latest.notes,e.notes) AS notes,e.approval_status,COALESCE(latest.status,e.approval_status) AS latest_status,a.supervisor_user_id,a.owner_user_id
   FROM driver_activity_entries e JOIN machine_assignments a ON a.id=e.assignment_id
   LEFT JOIN LATERAL (SELECT rr.entry_type,rr.numeric_value,rr.notes,rr.status FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) latest ON true
   WHERE e.id=$1 AND COALESCE(latest.entry_type,e.entry_type)='DAILY_REPORT' AND ($2::boolean OR a.owner_user_id=$3) FOR UPDATE OF e`,[d.entryId,user.roles.includes("SUPER_ADMIN"),user.id]);
  if(!current.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"रिपोर्ट नहीं मिली या यह आपकी मशीन नहीं है।"},{status:404});}
  if(!current.rows[0].supervisor_user_id){await c.query("ROLLBACK");return NextResponse.json({error:"पहले इस Assignment पर Active Supervisor नियुक्त करें।"} ,{status:409});}const old=JSON.parse(current.rows[0].notes||"{}");if(old.reportType!=="DAILY_REPORT"||old.workDate!==d.dailyReport.workDate){await c.query("ROLLBACK");return NextResponse.json({error:"मूल Daily Report तारीख बदली नहीं जा सकती।"},{status:400});}
  const latest=await c.query("SELECT status FROM driver_activity_entry_revisions WHERE entry_id=$1 ORDER BY revision_no DESC LIMIT 1",[d.entryId]);
  if(["PENDING","CORRECTION_REQUESTED"].includes(current.rows[0].latest_status)){await c.query("ROLLBACK");return NextResponse.json({error:"पहले से Pending रिपोर्ट का निर्णय आने दें।"},{status:409});}
  const revision=await c.query("SELECT COALESCE(MAX(revision_no),0)+1 AS n FROM driver_activity_entry_revisions WHERE entry_id=$1",[d.entryId]);
  const report={reportType:"DAILY_REPORT",...d.dailyReport,runningHours:Number((d.dailyReport.meterEnd-d.dailyReport.meterStart).toFixed(1))};
  const notes=JSON.stringify(report),revisionNo=Number(revision.rows[0].n);
  await c.query("INSERT INTO driver_activity_entry_revisions(entry_id,revision_no,entry_type,entry_at,numeric_value,notes,submitted_by,status) VALUES($1,$2,'DAILY_REPORT',$3,$4,$5,$6,'PENDING')",[d.entryId,revisionNo,current.rows[0].entry_at,report.runningHours,notes,user.id]);
  await c.query("UPDATE driver_activity_entries SET approval_status='PENDING',reviewed_by=NULL,reviewed_at=NULL,review_note=NULL WHERE id=$1",[d.entryId]);
  const audit=await c.query("INSERT INTO machine_assignment_change_audits(assignment_id,entry_id,field_label,old_value,new_value,reason,changed_by,changed_by_role,supervisor_user_id) VALUES($1,$2,'Owner Daily Report Edit',$3::jsonb,$4::jsonb,$5,$6,$7,$8) RETURNING id",[current.rows[0].assignment_id,d.entryId,JSON.stringify(old),JSON.stringify(report),d.reason,user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",current.rows[0].supervisor_user_id]);
  if(current.rows[0].supervisor_user_id)await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,$2,$3,$4,$5,'OWNER_REPORT_CORRECTION','Owner ने Daily Report में बदलाव किया है',$6,'UNREAD')",[current.rows[0].assignment_id,d.entryId,revisionNo,user.id,current.rows[0].supervisor_user_id,"कृपया बदलाव Verify करें। कारण: "+d.reason+" · Audit ID: "+audit.rows[0].id]);
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,$2,'OWNER_DRIVER_REPORT_CORRECTION','DRIVER_ACTIVITY',$3,'SUCCESS',$4::jsonb)",[user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",d.entryId,JSON.stringify({revisionNo,reason:d.reason,auditId:audit.rows[0].id})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,revisionNo,supervisorNotified:Boolean(current.rows[0].supervisor_user_id),message:"Owner का बदलाव दर्ज हुआ। Supervisor Verification के लिए भेज दिया गया है।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Owner का बदलाव सेव नहीं हो सका।"},{status:503});}finally{c.release();}
}