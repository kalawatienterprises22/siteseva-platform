import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({assignmentId:z.string().uuid(),entryType:z.enum(["WORK_START","WORK_STOP","DIESEL","HOUR_METER","TRIP","BREAKDOWN","REPAIR"]),numericValue:z.number().min(0).max(1000000).optional(),notes:z.string().max(1000).default("")});
const correctionSchema=z.object({entryId:z.string().uuid(),entryType:z.enum(["WORK_START","WORK_STOP","DIESEL","HOUR_METER","TRIP","BREAKDOWN","REPAIR"]),numericValue:z.number().min(0).max(1000000).optional(),notes:z.string().max(1000).default("")});
function originAllowed(request:NextRequest){const origin=request.headers.get("origin"),host=request.headers.get("host");return Boolean(origin&&host&&new URL(origin).host===host);}
export async function POST(request:NextRequest){
 if(!originAllowed(request))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("DRIVER"))return NextResponse.json({error:"केवल अधिकृत Driver Entry कर सकता है।"},{status:403});
 const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"जानकारी जाँचें।"},{status:400});
 const d=parsed.data,c=await getDb().connect();
 try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 const r=await c.query("INSERT INTO driver_activity_entries(assignment_id,driver_user_id,entry_type,numeric_value,notes) SELECT a.id,$2,$3,$4,$5 FROM machine_assignments a WHERE a.id=$1 AND a.driver_user_id=$2 AND a.status='ACTIVE' RETURNING id,entry_type,entry_at,approval_status",[d.assignmentId,user.id,d.entryType,d.numericValue??null,d.notes]);
 if(!r.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"यह मशीन अभी आपके नाम Assign नहीं है।"},{status:403});}
 await c.query("INSERT INTO driver_activity_entry_revisions(entry_id,revision_no,entry_type,entry_at,numeric_value,notes,submitted_by,status) VALUES($1,1,$2,$3,$4,$5,$6,'PENDING')",[r.rows[0].id,d.entryType,r.rows[0].entry_at,d.numericValue??null,d.notes,user.id]);
 await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'DRIVER','DRIVER_ENTRY_SUBMITTED','DRIVER_ACTIVITY',$2,'SUCCESS',$3::jsonb)",[user.id,r.rows[0].id,JSON.stringify({entryType:d.entryType,revision:1})]);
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
  const parent=await c.query(`SELECT e.id,e.entry_at,e.approval_status,a.id AS assignment_id,
    COALESCE((SELECT r.status FROM driver_activity_entry_revisions r WHERE r.entry_id=e.id ORDER BY r.revision_no DESC LIMIT 1),e.approval_status) AS latest_status
    FROM driver_activity_entries e JOIN machine_assignments a ON a.id=e.assignment_id
    WHERE e.id=$1 AND e.driver_user_id=$2 AND a.driver_user_id=$2 AND a.status='ACTIVE'
    FOR UPDATE OF e`,[d.entryId,user.id]);
  if(!parent.rowCount||!["CORRECTION_REQUESTED","REJECTED"].includes(parent.rows[0].latest_status)){await c.query("ROLLBACK");return NextResponse.json({error:"यह रिपोर्ट सुधार के लिए उपलब्ध नहीं है या Assignment सक्रिय नहीं है।"},{status:409});}
  const next=await c.query("SELECT COALESCE(MAX(revision_no),0)+1 AS revision_no FROM driver_activity_entry_revisions WHERE entry_id=$1",[d.entryId]);
  const revisionNo=Number(next.rows[0].revision_no);
  const inserted=await c.query("INSERT INTO driver_activity_entry_revisions(entry_id,revision_no,entry_type,entry_at,numeric_value,notes,submitted_by,status) VALUES($1,$2,$3,$4,$5,$6,$7,'PENDING') RETURNING id,revision_no,status",[d.entryId,revisionNo,d.entryType,parent.rows[0].entry_at,d.numericValue??null,d.notes,user.id]);
  await c.query("UPDATE driver_activity_entries SET approval_status='PENDING',reviewed_by=NULL,reviewed_at=NULL,review_note=NULL WHERE id=$1",[d.entryId]);
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'DRIVER','DRIVER_ENTRY_CORRECTION_RESUBMITTED','DRIVER_ACTIVITY',$2,'SUCCESS',$3::jsonb)",[user.id,d.entryId,JSON.stringify({revision:revisionNo})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,revision:inserted.rows[0]},{status:201});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"सुधार सेव नहीं हो सका।"},{status:503});}finally{c.release();}
}
