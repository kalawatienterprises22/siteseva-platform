import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import type {PoolClient} from "pg";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const VERSION="SITE-SEVA-LOCATION-CONSENT-1";
const bodySchema=z.object({
 action:z.enum(["ENABLE","DISABLE","UPDATE"]),
 assignmentId:z.string().uuid(),
 latitude:z.number().min(-90).max(90).optional(),
 longitude:z.number().min(-180).max(180).optional(),
 accuracyM:z.number().min(0).max(10000).optional()
}).superRefine((v,c)=>{if(v.action==="UPDATE"&&(v.latitude===undefined||v.longitude===undefined||v.accuracyM===undefined))c.addIssue({code:"custom",message:"Location coordinates और accuracy जरूरी हैं।"});});
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");if(!o||!h)return false;try{return new URL(o).host===h;}catch{return false;}}
async function context(c:PoolClient,userId:string,isAdmin:boolean){await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)",[userId,isAdmin?"true":"false"]);}
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await context(c,user.id,user.roles.includes("SUPER_ADMIN"));
  const result=await c.query(`SELECT a.id AS assignment_id,a.site_name,a.site_location,a.status,a.driver_user_id,
    d.display_name AS driver_name,coalesce(mc.enabled,false) AS sharing_enabled,
    CASE WHEN ml.expires_at>now() THEN ml.latitude END AS latitude,
    CASE WHEN ml.expires_at>now() THEN ml.longitude END AS longitude,
    CASE WHEN ml.expires_at>now() THEN ml.accuracy_m END AS accuracy_m,
    CASE WHEN ml.expires_at>now() THEN ml.captured_at END AS captured_at
   FROM machine_assignments a
   LEFT JOIN app_users d ON d.id=a.driver_user_id
   LEFT JOIN machine_location_consents mc ON mc.assignment_id=a.id
   LEFT JOIN machine_live_locations ml ON ml.assignment_id=a.id
   WHERE a.status='ACTIVE' AND (
    a.driver_user_id=$1 OR a.owner_user_id=$1 OR a.supervisor_user_id=$1 OR
    a.contractor_organization_id IN (SELECT m.organization_id FROM app_org_memberships m WHERE m.user_id=$1 AND m.membership_status='ACTIVE')
   ) ORDER BY a.created_at DESC LIMIT 100`,[user.id]);
  await c.query("COMMIT");return NextResponse.json({assignments:result.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Location जानकारी अभी उपलब्ध नहीं है।"},{status:503});}finally{c.release();}
}
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return NextResponse.json({error:"अनुरोध की पुष्टि नहीं हो सकी।"},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 if(!user.roles.includes("DRIVER"))return NextResponse.json({error:"Location Sharing केवल संबंधित Driver नियंत्रित कर सकता है।"},{status:403});
 const parsed=bodySchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||"जानकारी गलत है।"},{status:400});
 const d=parsed.data,c=await getDb().connect();
 try{
  await c.query("BEGIN");await context(c,user.id,false);
  const assignment=await c.query("SELECT id,status FROM machine_assignments WHERE id=$1 AND driver_user_id=$2 FOR UPDATE",[d.assignmentId,user.id]);
  if(!assignment.rowCount||(d.action!=="DISABLE"&&assignment.rows[0].status!=="ACTIVE")){await c.query("ROLLBACK");return NextResponse.json({error:"यह मशीन अभी आपके नाम Active Assign नहीं है।"},{status:403});}
  if(d.action==="ENABLE"){
   await c.query(`INSERT INTO machine_location_consents(assignment_id,driver_user_id,enabled,consent_version,enabled_at,disabled_at,updated_at)
    VALUES($1,$2,true,$3,now(),null,now())
    ON CONFLICT(assignment_id) DO UPDATE SET enabled=true,consent_version=EXCLUDED.consent_version,enabled_at=now(),disabled_at=null,updated_at=now()
    WHERE machine_location_consents.driver_user_id=EXCLUDED.driver_user_id`,[d.assignmentId,user.id,VERSION]);
  }else if(d.action==="DISABLE"){
   await c.query("UPDATE machine_location_consents SET enabled=false,disabled_at=now(),updated_at=now() WHERE assignment_id=$1 AND driver_user_id=$2",[d.assignmentId,user.id]);
   await c.query("DELETE FROM machine_live_locations WHERE assignment_id=$1 AND driver_user_id=$2",[d.assignmentId,user.id]);
  }else{
   const consent=await c.query("SELECT 1 FROM machine_location_consents WHERE assignment_id=$1 AND driver_user_id=$2 AND enabled=true",[d.assignmentId,user.id]);
   if(!consent.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"पहले Location Sharing की अनुमति चालू करें।"},{status:403});}
   await c.query(`INSERT INTO machine_live_locations(assignment_id,driver_user_id,latitude,longitude,accuracy_m,captured_at,expires_at)
    VALUES($1,$2,$3,$4,$5,now(),now()+interval '5 minutes')
    ON CONFLICT(assignment_id) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,accuracy_m=EXCLUDED.accuracy_m,captured_at=now(),expires_at=now()+interval '5 minutes'
    WHERE machine_live_locations.driver_user_id=EXCLUDED.driver_user_id`,[d.assignmentId,user.id,d.latitude,d.longitude,d.accuracyM]);
  }
  await c.query("COMMIT");return NextResponse.json({ok:true,action:d.action,message:d.action==="ENABLE"?"Location Sharing चालू है। आप इसे कभी भी बंद कर सकते हैं।":d.action==="DISABLE"?"Location Sharing बंद कर दी गई है और पुरानी Live Location हटा दी गई है।":"Location अपडेट हो गई है।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Location Sharing अपडेट नहीं हो सकी।"},{status:503});}finally{c.release();}
}
