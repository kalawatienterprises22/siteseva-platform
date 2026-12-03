import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({assignmentId:z.string().uuid(),supervisorUserId:z.string().uuid(),reason:z.string().trim().min(3).max(1000)});
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");try{return Boolean(o&&h&&new URL(o).host===h)}catch{return false}}
export async function GET(){
 const user=await getCurrentUser();if(!user||(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("SUPER_ADMIN")))return NextResponse.json({error:"केवल मशीन मालिक यह सूची देख सकता है।"},{status:403});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)",[user.id,user.roles.includes("SUPER_ADMIN")?"true":"false"]);
 const [assignments,supervisors]=await Promise.all([
  c.query("SELECT a.id,a.site_name,a.status,a.supervisor_user_id,l.title AS machine_title,old.display_name AS supervisor_name FROM machine_assignments a JOIN marketplace_listings l ON l.id=a.machine_listing_id LEFT JOIN app_users old ON old.id=a.supervisor_user_id WHERE a.owner_user_id=$1 AND a.status IN ('ACTIVE','PLANNED') ORDER BY a.starts_at DESC LIMIT 100",[user.id]),
  c.query("SELECT DISTINCT u.id,u.display_name FROM app_users u JOIN app_user_roles ur ON ur.user_id=u.id JOIN app_roles r ON r.id=ur.role_id AND r.role_key='SITE_SUPERVISOR' WHERE u.status='ACTIVE' AND EXISTS (SELECT 1 FROM app_user_roles owner_role JOIN app_roles owner_key ON owner_key.id=owner_role.role_id AND owner_key.role_key='MACHINE_OWNER' JOIN app_org_memberships owner_membership ON owner_membership.organization_id=owner_role.organization_id AND owner_membership.user_id=owner_role.user_id AND owner_membership.membership_status='ACTIVE' JOIN app_org_memberships supervisor_membership ON supervisor_membership.organization_id=owner_role.organization_id AND supervisor_membership.user_id=u.id AND supervisor_membership.membership_status='ACTIVE' WHERE owner_role.user_id=$1) ORDER BY u.display_name",[user.id])
 ]);
 await c.query("COMMIT");return NextResponse.json({assignments:assignments.rows,supervisors:supervisors.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Supervisor सूची उपलब्ध नहीं है।"},{status:503})}finally{c.release()}
}
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("SUPER_ADMIN")))return NextResponse.json({error:"केवल मशीन मालिक Supervisor नियुक्त कर सकता है।"},{status:403});
 const parsed=schema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"Supervisor, Assignment और बदलाव का कारण भरें।"},{status:400});
 const d=parsed.data,c=await getDb().connect();try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)",[user.id,user.roles.includes("SUPER_ADMIN")?"true":"false"]);
  const a=await c.query("SELECT id,supervisor_user_id FROM machine_assignments WHERE id=$1 AND ($2::boolean OR owner_user_id=$3) AND status IN ('ACTIVE','PLANNED') FOR UPDATE",[d.assignmentId,user.roles.includes("SUPER_ADMIN"),user.id]);
  if(!a.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"Assignment नहीं मिला या अनुमति नहीं है।"},{status:404})}
  const s=await c.query("SELECT u.id,u.display_name FROM app_users u JOIN app_user_roles ur ON ur.user_id=u.id JOIN app_roles r ON r.id=ur.role_id AND r.role_key='SITE_SUPERVISOR' WHERE u.id=$1 AND u.status='ACTIVE' AND EXISTS (SELECT 1 FROM app_user_roles owner_role JOIN app_roles owner_key ON owner_key.id=owner_role.role_id AND owner_key.role_key='MACHINE_OWNER' JOIN app_org_memberships owner_membership ON owner_membership.organization_id=owner_role.organization_id AND owner_membership.user_id=owner_role.user_id AND owner_membership.membership_status='ACTIVE' JOIN app_org_memberships supervisor_membership ON supervisor_membership.organization_id=owner_role.organization_id AND supervisor_membership.user_id=u.id AND supervisor_membership.membership_status='ACTIVE' WHERE owner_role.user_id=$2) LIMIT 1",[d.supervisorUserId,user.id]);
  if(!s.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"यह सक्रिय SITE_SUPERVISOR अकाउंट नहीं है।"},{status:400})}
  const oldId=a.rows[0].supervisor_user_id;
  await c.query("UPDATE machine_assignments SET supervisor_user_id=$1,updated_at=now() WHERE id=$2",[d.supervisorUserId,d.assignmentId]);
  const audit=await c.query("INSERT INTO machine_assignment_change_audits(assignment_id,field_label,old_value,new_value,reason,changed_by,changed_by_role,supervisor_user_id,verification_status) VALUES($1,'Assignment Supervisor',$2::jsonb,$3::jsonb,$4,$5,$6,$7,'VERIFIED') RETURNING id",[d.assignmentId,JSON.stringify(oldId),JSON.stringify({id:d.supervisorUserId,name:s.rows[0].display_name}),d.reason,user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",d.supervisorUserId]);
  await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,NULL,NULL,$2,$3,'SUPERVISOR_ASSIGNED',$4,$5,'UNREAD')",[d.assignmentId,user.id,d.supervisorUserId,"आपको इस Assignment पर Supervisor नियुक्त किया गया। कारण: "+d.reason+" · Audit ID: "+audit.rows[0].id]);
  if(oldId&&oldId!==d.supervisorUserId)await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,NULL,NULL,$2,$3,'SUPERVISOR_REPLACED',$4,$5,'UNREAD')",[d.assignmentId,user.id,oldId,"इस Assignment पर Supervisor नियुक्ति बदल दी गई है। कारण: "+d.reason]);
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,$2,'OWNER_ASSIGNED_SUPERVISOR','MACHINE_ASSIGNMENT',$3,'SUCCESS',$4::jsonb)",[user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",d.assignmentId,JSON.stringify({supervisorUserId:d.supervisorUserId,oldSupervisorUserId:oldId,reason:d.reason})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,message:"Supervisor नियुक्त हो गया। उसे सूचना भेज दी गई है।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Supervisor नियुक्त नहीं हो सका।"},{status:503})}finally{c.release()}
}