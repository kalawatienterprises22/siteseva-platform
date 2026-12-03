import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const dailySchema=z.object({workDate:z.string().date(),meterStart:z.number().min(0).max(10000000),meterEnd:z.number().min(0).max(10000000),runningHours:z.number().min(0).max(24),dieselLitres:z.number().min(0).max(10000).optional(),dieselPurchaseLitres:z.number().min(0).max(10000).optional(),closingTankLitres:z.number().min(0).max(1000000).optional(),breakdownHours:z.number().min(0).max(24),remarks:z.string().max(1000).default("")}).refine(v=>v.meterEnd>=v.meterStart,{message:"अंतिम मीटर रीडिंग शुरुआती रीडिंग से कम नहीं हो सकती।"}).refine(v=>v.meterEnd-v.meterStart<=24,{message:"एक दिन की Meter Reading का अंतर 24 घंटे से अधिक नहीं हो सकता।"}).refine(v=>v.breakdownHours<=v.meterEnd-v.meterStart,{message:"Breakdown Hours, Meter से निकले Running Hours से अधिक नहीं हो सकते।"});
const schema=z.object({assignmentId:z.string().uuid(),submissionId:z.string().uuid().optional(),entryType:z.enum(["WORK_START","WORK_STOP","DIESEL","HOUR_METER","TRIP","BREAKDOWN","REPAIR","DAILY_REPORT"]),numericValue:z.number().min(0).max(1000000).optional(),notes:z.string().max(1000).default(""),evidenceIds:z.array(z.string().uuid()).max(5).default([]),dailyReport:dailySchema.optional()}).superRefine((v,ctx)=>{if(v.entryType==="DAILY_REPORT"&&!v.dailyReport)ctx.addIssue({code:"custom",message:"Daily Report के सभी विवरण जरूरी हैं।",path:["dailyReport"]});});
const correctionSchema=z.object({entryId:z.string().uuid(),entryType:z.enum(["WORK_START","WORK_STOP","DIESEL","HOUR_METER","TRIP","BREAKDOWN","REPAIR","DAILY_REPORT"]),numericValue:z.number().min(0).max(1000000).optional(),notes:z.string().max(2000).default(""),reason:z.string().trim().min(3).max(1000),dailyReport:dailySchema.optional()}).superRefine((v,ctx)=>{if(v.entryType==="DAILY_REPORT"&&!v.dailyReport)ctx.addIssue({code:"custom",message:"Daily Report के सभी विवरण जरूरी हैं।",path:["dailyReport"]});});
function originAllowed(request:NextRequest){const origin=request.headers.get("origin"),host=request.headers.get("host");return Boolean(origin&&host&&new URL(origin).host===host);}
export async function POST(request:NextRequest){
 if(!originAllowed(request))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("DRIVER"))return NextResponse.json({error:"केवल अधिकृत Driver Entry कर सकता है।"},{status:403});
 const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"जानकारी जाँचें।"},{status:400});
 const d=parsed.data,c=await getDb().connect();
 try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 let numericValue=d.numericValue??null;
 let entryNotes=d.notes;
 if(d.entryType==="DAILY_REPORT"&&d.dailyReport){
  const report={...d.dailyReport,runningHours:Number((d.dailyReport.meterEnd-d.dailyReport.meterStart).toFixed(1))};
  if(d.submissionId){
   const prior=await c.query("SELECT id,entry_type,entry_at,approval_status FROM driver_activity_entries WHERE driver_user_id=$1 AND client_submission_id=$2 LIMIT 1",[user.id,d.submissionId]);
   if(prior.rowCount){await c.query("COMMIT");return NextResponse.json({ok:true,duplicate:true,entry:prior.rows[0]},{status:200});}
  }
  await c.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[d.assignmentId,report.workDate]);
  const duplicate=await c.query("SELECT id FROM driver_activity_entries WHERE assignment_id=$1 AND entry_type='DAILY_REPORT' AND (entry_at AT TIME ZONE 'Asia/Kolkata')::date=$2 AND approval_status<>'REJECTED' LIMIT 1",[d.assignmentId,report.workDate]);
  if(duplicate.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"इस मशीन की इस तारीख की Daily Report पहले जमा हो चुकी है। जरूरत हो तो उसी रिपोर्ट में सुधार करें।"},{status:409});}
  numericValue=report.runningHours;
  entryNotes=JSON.stringify({reportType:"DAILY_REPORT",workDate:report.workDate,meterStart:report.meterStart,meterEnd:report.meterEnd,runningHours:report.runningHours,dieselPurchaseLitres:report.dieselPurchaseLitres??report.dieselLitres??0,closingTankLitres:report.closingTankLitres??null,dieselLitres:report.dieselPurchaseLitres??report.dieselLitres??0,breakdownHours:report.breakdownHours,remarks:report.remarks});
 }
 const r=await c.query("INSERT INTO driver_activity_entries(assignment_id,driver_user_id,entry_type,numeric_value,notes,entry_at,client_submission_id) SELECT a.id,$2,$3,$4,$5,CASE WHEN $6::date IS NULL THEN now() ELSE (($6::date + time '12:00') AT TIME ZONE 'Asia/Kolkata') END,$7 FROM machine_assignments a WHERE a.id=$1 AND a.driver_user_id=$2 AND a.status='ACTIVE' RETURNING id,entry_type,entry_at,approval_status",[d.assignmentId,user.id,d.entryType,numericValue,entryNotes,d.dailyReport?.workDate??null,d.dailyReport?(d.submissionId??null):null]);
 if(!r.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"यह मशीन अभी आपके नाम Assign नहीं है।"},{status:403});}
 if(d.evidenceIds.length){
  const attached=await c.query("UPDATE driver_report_evidence SET entry_id=$1 WHERE id=ANY($2::uuid[]) AND assignment_id=$3 AND driver_user_id=$4 AND work_date=$5 AND entry_id IS NULL",[r.rows[0].id,d.evidenceIds,d.assignmentId,user.id,d.dailyReport?.workDate??null]);
  if(attached.rowCount!==d.evidenceIds.length){await c.query("ROLLBACK");return NextResponse.json({error:"फोटो इस रिपोर्ट से मेल नहीं खातीं। दोबारा अपलोड करें।"},{status:409});}
 }
 await c.query("INSERT INTO driver_activity_entry_revisions(entry_id,revision_no,entry_type,entry_at,numeric_value,notes,submitted_by,status) VALUES($1,1,$2,$3,$4,$5,$6,'PENDING')",[r.rows[0].id,d.entryType,r.rows[0].entry_at,numericValue,entryNotes,user.id]);
 await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'DRIVER','DRIVER_ENTRY_SUBMITTED','DRIVER_ACTIVITY',$2,'SUCCESS',$3::jsonb)",[user.id,r.rows[0].id,JSON.stringify({entryType:d.entryType,revision:1,dailyReport:d.entryType==="DAILY_REPORT",photoCount:d.evidenceIds.length})]);
 await c.query("COMMIT");return NextResponse.json({ok:true,entry:r.rows[0]},{status:201});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Entry सेव नहीं हुई।"},{status:403});}finally{c.release();}
}
export async function PATCH(request:NextRequest){
 if(!originAllowed(request))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("DRIVER"))return NextResponse.json({error:"केवल Driver अपनी रिपोर्ट सुधार सकता है।"},{status:403});
 const parsed=correctionSchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"सुधार की जानकारी जाँचें।"},{status:400});
 const d=parsed.data,c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
  const parent=await c.query(`SELECT e.id,e.entry_at,COALESCE(latest.entry_type,e.entry_type) AS entry_type,COALESCE(latest.numeric_value,e.numeric_value) AS numeric_value,COALESCE(latest.notes,e.notes) AS notes,(e.entry_at AT TIME ZONE 'Asia/Kolkata')::date::text AS work_date,e.approval_status,a.id AS assignment_id,a.supervisor_user_id,a.owner_user_id,
    COALESCE(latest.status,e.approval_status) AS latest_status
    FROM driver_activity_entries e JOIN machine_assignments a ON a.id=e.assignment_id
    LEFT JOIN LATERAL (SELECT rr.entry_type,rr.numeric_value,rr.notes,rr.status FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) latest ON true
    WHERE e.id=$1 AND e.driver_user_id=$2 AND a.driver_user_id=$2 AND a.status='ACTIVE'
    FOR UPDATE OF e`,[d.entryId,user.id]);
  if(!parent.rowCount||d.entryType!==parent.rows[0].entry_type||!["CORRECTION_REQUESTED","REJECTED"].includes(parent.rows[0].latest_status)){await c.query("ROLLBACK");return NextResponse.json({error:"यह रिपोर्ट सुधार के लिए उपलब्ध नहीं है या Assignment सक्रिय नहीं है।"},{status:409});}
  if(d.entryType==="DAILY_REPORT"&&d.dailyReport&&d.dailyReport.workDate!==parent.rows[0].work_date){await c.query("ROLLBACK");return NextResponse.json({error:"Daily Report की मूल तारीख नहीं बदली जा सकती।"},{status:400});}
  let numericValue=d.numericValue??null;let entryNotes=d.notes;if(d.entryType==="DAILY_REPORT"&&d.dailyReport){const report={...d.dailyReport,runningHours:Number((d.dailyReport.meterEnd-d.dailyReport.meterStart).toFixed(1))};numericValue=report.runningHours;entryNotes=JSON.stringify({reportType:"DAILY_REPORT",workDate:report.workDate,meterStart:report.meterStart,meterEnd:report.meterEnd,runningHours:report.runningHours,dieselPurchaseLitres:report.dieselPurchaseLitres??report.dieselLitres??0,closingTankLitres:report.closingTankLitres??null,dieselLitres:report.dieselPurchaseLitres??report.dieselLitres??0,breakdownHours:report.breakdownHours,remarks:report.remarks});}
  const next=await c.query("SELECT COALESCE(MAX(revision_no),0)+1 AS revision_no FROM driver_activity_entry_revisions WHERE entry_id=$1",[d.entryId]);
  const revisionNo=Number(next.rows[0].revision_no);
  const inserted=await c.query("INSERT INTO driver_activity_entry_revisions(entry_id,revision_no,entry_type,entry_at,numeric_value,notes,submitted_by,status) VALUES($1,$2,$3,$4,$5,$6,$7,'PENDING') RETURNING id,revision_no,status",[d.entryId,revisionNo,d.entryType,parent.rows[0].entry_at,numericValue,entryNotes,user.id]);
  await c.query("UPDATE driver_activity_entries SET approval_status='PENDING',reviewed_by=NULL,reviewed_at=NULL,review_note=NULL WHERE id=$1",[d.entryId]);
  const audit=await c.query("INSERT INTO machine_assignment_change_audits(assignment_id,entry_id,field_label,old_value,new_value,reason,changed_by,changed_by_role,supervisor_user_id) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,'DRIVER',$8) RETURNING id",[parent.rows[0].assignment_id,d.entryId,"Driver Report Correction",JSON.stringify({entryType:parent.rows[0].entry_type,notes:parent.rows[0].notes,numericValue:parent.rows[0].numeric_value}),JSON.stringify({entryType:d.entryType,notes:entryNotes,numericValue}),d.reason,user.id,parent.rows[0].supervisor_user_id]);
  if(parent.rows[0].supervisor_user_id)await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,$2,$3,$4,$5,'DRIVER_CORRECTION_REQUEST','Driver ने रिपोर्ट में सुधार माँगा है',$6,'UNREAD')",[parent.rows[0].assignment_id,d.entryId,revisionNo,user.id,parent.rows[0].supervisor_user_id,"कारण: "+d.reason+" · Audit ID: "+audit.rows[0].id]);if(parent.rows[0].owner_user_id&&parent.rows[0].owner_user_id!==user.id)await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,$2,$3,$4,$5,'DRIVER_CORRECTION_REQUEST','Driver ने रिपोर्ट में सुधार माँगा है',$6,'UNREAD')",[parent.rows[0].assignment_id,d.entryId,revisionNo,user.id,parent.rows[0].owner_user_id,"Driver ने सुधार का अनुरोध किया है। कारण: "+d.reason+" · Audit ID: "+audit.rows[0].id]);
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'DRIVER','DRIVER_ENTRY_CORRECTION_RESUBMITTED','DRIVER_ACTIVITY',$2,'SUCCESS',$3::jsonb)",[user.id,d.entryId,JSON.stringify({revision:revisionNo,dailyReport:d.entryType==="DAILY_REPORT",reason:d.reason,auditId:audit.rows[0].id})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,revision:inserted.rows[0],supervisorNotified:Boolean(parent.rows[0].supervisor_user_id)},{status:201});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"सुधार सेव नहीं हो सका।"},{status:503});}finally{c.release();}
}
