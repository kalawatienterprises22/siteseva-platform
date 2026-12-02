import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({listingId:z.string().uuid(),fuelEfficiencyLph:z.number().min(0.01).max(1000).nullable(),reason:z.string().trim().min(3).max(1000)});
export async function PATCH(req:NextRequest){
 const origin=req.headers.get("origin"),host=req.headers.get("host");
 if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();
 if(!user||(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("SUPER_ADMIN")))return NextResponse.json({error:"केवल मशीन मालिक या Super Admin यह सेटिंग बदल सकता है।"},{status:403});
 const parsed=schema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"औसत Diesel खपत 0.01 से 1000 लीटर/घंटा के बीच दें या खाली रखें।"},{status:400});
 const d=parsed.data,c=await getDb().connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  await c.query("SELECT set_config('app.is_super_admin',$1,true)",[user.roles.includes("SUPER_ADMIN")?"true":"false"]);
  const before=await c.query("SELECT id,fuel_efficiency_lph FROM marketplace_listings WHERE id=$1 AND ($2::boolean OR owner_user_id=$3) FOR UPDATE",[d.listingId,user.roles.includes("SUPER_ADMIN"),user.id]);
  if(!before.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"मशीन नहीं मिली या यह आपकी मशीन नहीं है।"},{status:404});}
  const updated=await c.query("UPDATE marketplace_listings SET fuel_efficiency_lph=$1,updated_at=now() WHERE id=$2 RETURNING id,fuel_efficiency_lph",[d.fuelEfficiencyLph,d.listingId]);
  const assignments=await c.query("SELECT id,supervisor_user_id FROM machine_assignments WHERE machine_listing_id=$1 AND status IN ('ACTIVE','PLANNED') FOR UPDATE",[d.listingId]);
  let notified=0;
  for(const assignment of assignments.rows){
   const audit=await c.query("INSERT INTO machine_assignment_change_audits(assignment_id,field_label,old_value,new_value,reason,changed_by,changed_by_role,supervisor_user_id) VALUES($1,'Owner Fuel Efficiency (L/h)',$2::jsonb,$3::jsonb,$4,$5,$6,$7) RETURNING id",[assignment.id,JSON.stringify(before.rows[0].fuel_efficiency_lph),JSON.stringify(d.fuelEfficiencyLph),d.reason,user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",assignment.supervisor_user_id]);
   if(assignment.supervisor_user_id){await c.query("INSERT INTO activity_notifications(assignment_id,entry_id,revision_no,actor_user_id,recipient_user_id,notification_type,title,body,status) VALUES($1,NULL,NULL,$2,$3,'ASSIGNMENT_CHANGE',$4,$5,'UNREAD')",[assignment.id,user.id,assignment.supervisor_user_id,"मशीन की Diesel सेटिंग बदली गई","Owner ने Diesel औसत बदला है। कारण: "+d.reason+" · Audit ID: "+audit.rows[0].id]);notified++;}
  }
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,$2,'MACHINE_FUEL_EFFICIENCY_UPDATED','MARKETPLACE_LISTING',$3,'SUCCESS',$4::jsonb)",[user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",d.listingId,JSON.stringify({oldFuelEfficiencyLph:before.rows[0].fuel_efficiency_lph,fuelEfficiencyLph:d.fuelEfficiencyLph,reason:d.reason,assignmentCount:assignments.rowCount,supervisorsNotified:notified})]);
  await c.query("COMMIT");
  return NextResponse.json({ok:true,item:updated.rows[0],supervisorsNotified:notified,message:(d.fuelEfficiencyLph===null?"औसत Diesel खपत हटाई गई।":"औसत Diesel खपत सेव हो गई।")+" Audit History दर्ज हुई। "+notified+" Supervisor को सूचना भेजी गई।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Diesel सेटिंग सेव नहीं हुई।"},{status:503});}finally{c.release();}
}
