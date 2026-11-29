import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const decisionSchema = z.object({entryId:z.string().uuid(),decision:z.enum(["APPROVE","REJECT","REQUEST_CORRECTION"]),note:z.string().trim().max(500).default("")}).refine(v=>v.decision==="APPROVE"||v.note.length>=3,{message:"Reject या Correction के लिए कारण कम से कम 3 अक्षर का होना चाहिए।"});
export async function GET(request:NextRequest){
 const user=await getCurrentUser();if(!user||!user.roles.includes("SITE_SUPERVISOR"))return NextResponse.json({error:"केवल नियुक्त Supervisor यह रिपोर्ट देख सकता है।"},{status:403});
 const client=await getDb().connect();
 try{
  await client.query("BEGIN");await client.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await client.query("SELECT set_config('app.is_super_admin','false',true)");
  if(request.nextUrl.searchParams.get("history")==="1"){
   const history=await client.query(`SELECT e.id,e.assignment_id,
     a.site_name,a.site_location,a.status AS assignment_status,l.title AS machine_title,
     u.display_name AS driver_name,
     COALESCE(r.status,e.approval_status) AS approval_status,
     COALESCE(r.review_note,e.review_note) AS review_note,
     COALESCE(r.reviewed_at,e.reviewed_at) AS reviewed_at,
     COALESCE(r.revision_no,1) AS revision_no,
     COALESCE(r.entry_type,e.entry_type) AS entry_type,
     COALESCE(r.entry_at,e.entry_at) AS entry_at,
     COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,
     COALESCE(r.notes,e.notes) AS notes,
     COALESCE((SELECT json_agg(json_build_object('id',ev.id,'mime_type',ev.mime_type) ORDER BY ev.created_at) FROM driver_report_evidence ev WHERE ev.entry_id=e.id),'[]'::json) AS evidence,
     COALESCE((SELECT json_agg(json_build_object(
       'revision_no',rr.revision_no,'entry_type',rr.entry_type,'entry_at',rr.entry_at,
       'numeric_value',rr.numeric_value,'notes',rr.notes,'status',rr.status,
       'review_note',rr.review_note,'reviewed_at',rr.reviewed_at,'created_at',rr.created_at
     ) ORDER BY rr.revision_no) FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id),'[]'::json) AS revisions
     FROM driver_activity_entries e
     JOIN machine_assignments a ON a.id=e.assignment_id
     JOIN marketplace_listings l ON l.id=a.machine_listing_id
     JOIN app_users u ON u.id=e.driver_user_id
     LEFT JOIN LATERAL (SELECT rr.* FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) r ON true
     WHERE a.supervisor_user_id=$1
     ORDER BY COALESCE(r.reviewed_at,e.reviewed_at,e.entry_at) DESC LIMIT 200`,[user.id]);
   await client.query("COMMIT");
   return NextResponse.json({entries:history.rows},{headers:{"Cache-Control":"no-store"}});
  }
  const result=await client.query(`SELECT e.id,e.assignment_id,
    COALESCE(r.entry_type,e.entry_type) AS entry_type,COALESCE(r.entry_at,e.entry_at) AS entry_at,
    COALESCE(r.numeric_value,e.numeric_value) AS numeric_value,COALESCE(r.notes,e.notes) AS notes,
    COALESCE((SELECT json_agg(json_build_object('id',ev.id,'mime_type',ev.mime_type) ORDER BY ev.created_at) FROM driver_report_evidence ev WHERE ev.entry_id=e.id),'[]'::json) AS evidence,
    e.approval_status,COALESCE(r.review_note,e.review_note) AS review_note,COALESCE(r.revision_no,1) AS revision_no,
    a.site_name,a.site_location,l.title AS machine_title,u.display_name AS driver_name
    FROM driver_activity_entries e JOIN machine_assignments a ON a.id=e.assignment_id
    JOIN marketplace_listings l ON l.id=a.machine_listing_id JOIN app_users u ON u.id=e.driver_user_id
    LEFT JOIN LATERAL (SELECT rr.* FROM driver_activity_entry_revisions rr WHERE rr.entry_id=e.id ORDER BY rr.revision_no DESC LIMIT 1) r ON true
    WHERE a.supervisor_user_id=$1 AND a.status='ACTIVE' AND e.approval_status='PENDING'
      AND COALESCE(r.status,e.approval_status)='PENDING'
    ORDER BY COALESCE(r.entry_at,e.entry_at) ASC LIMIT 100`,[user.id]);
  await client.query("COMMIT");return NextResponse.json({entries:result.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await client.query("ROLLBACK");return NextResponse.json({error:"Driver Reports अभी उपलब्ध नहीं हैं।"},{status:503});}finally{client.release();}
}
export async function POST(request:NextRequest){
 const origin=request.headers.get("origin"),host=request.headers.get("host");if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Invalid request origin."},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("SITE_SUPERVISOR"))return NextResponse.json({error:"केवल नियुक्त Supervisor निर्णय दे सकता है।"},{status:403});
 const parsed=decisionSchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||"जानकारी जाँचें।"},{status:400});
 const {entryId,decision,note}=parsed.data;const status=decision==="APPROVE"?"APPROVED":decision==="REJECT"?"REJECTED":"CORRECTION_REQUESTED";const client=await getDb().connect();
 try{
  await client.query("BEGIN");await client.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await client.query("SELECT set_config('app.is_super_admin','false',true)");
  const revision=await client.query(`UPDATE driver_activity_entry_revisions r SET status=$1,reviewed_by=$2,reviewed_at=now(),review_note=$3
    FROM driver_activity_entries e JOIN machine_assignments a ON a.id=e.assignment_id
    WHERE r.entry_id=e.id AND r.id=(SELECT latest.id FROM driver_activity_entry_revisions latest WHERE latest.entry_id=e.id ORDER BY latest.revision_no DESC LIMIT 1)
      AND e.id=$4 AND e.approval_status='PENDING' AND r.status='PENDING'
      AND a.supervisor_user_id=$2 AND a.status='ACTIVE' RETURNING r.id,r.revision_no,r.status,r.reviewed_at`,[status,user.id,note||null,entryId]);
  if(!revision.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"यह रिपोर्ट आपकी Active नियुक्त साइट की नहीं है या पहले ही देखी जा चुकी है।"},{status:409});}
  await client.query("UPDATE driver_activity_entries SET approval_status=$1,reviewed_by=$2,reviewed_at=now(),review_note=$3 WHERE id=$4",[status,user.id,note||null,entryId]);
  await client.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'SITE_SUPERVISOR',$2,'DRIVER_ACTIVITY',$3,'SUCCESS',$4::jsonb)",[user.id,`DRIVER_ENTRY_${status}`,entryId,JSON.stringify({note,revision:revision.rows[0].revision_no})]);
  const notificationType=status==="APPROVED"?"SUPERVISOR_APPROVED":status==="REJECTED"?"SUPERVISOR_REJECTED":"SUPERVISOR_CORRECTION_REQUESTED";
  const notificationTitle=status==="APPROVED"?"आपकी Daily Report मंजूर हुई":status==="REJECTED"?"आपकी Daily Report अस्वीकार हुई":"आपकी Daily Report में सुधार चाहिए";
  const notificationBody=status==="APPROVED"?"Supervisor ने रिपोर्ट मंजूर कर दी है।":status==="REJECTED"?`Supervisor ने रिपोर्ट अस्वीकार की। कारण: ${note}`:`Supervisor ने रिपोर्ट में सुधार माँगा है। कारण: ${note}`;
  await client.query(`INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,recipient_user_id,actor_user_id,notification_type,title,body)
    SELECT a.id,e.id,$1,targets.recipient_user_id,$2,$3,$4,$5
    FROM machine_assignments a JOIN driver_activity_entries e ON e.assignment_id=a.id
    CROSS JOIN LATERAL (VALUES(a.driver_user_id),(a.owner_user_id)) AS targets(recipient_user_id)
    WHERE e.id=$6 AND a.supervisor_user_id=$2 AND a.status='ACTIVE'
    ON CONFLICT(entry_id,revision_no,recipient_user_id,notification_type) DO NOTHING`,
    [revision.rows[0].revision_no,user.id,notificationType,notificationTitle,notificationBody,entryId]);
  await client.query("COMMIT");return NextResponse.json({ok:true,revision:revision.rows[0]});
 }catch{await client.query("ROLLBACK");return NextResponse.json({error:"रिपोर्ट पर निर्णय सेव नहीं हो सका।"},{status:503});}finally{client.release();}
}
