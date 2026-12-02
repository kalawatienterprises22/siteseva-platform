import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({listingId:z.string().uuid(),fuelEfficiencyLph:z.number().min(0.01).max(1000).nullable()});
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
  const updated=await c.query("UPDATE marketplace_listings SET fuel_efficiency_lph=$1,updated_at=now() WHERE id=$2 AND ($3::boolean OR owner_user_id=$4) RETURNING id,fuel_efficiency_lph",[d.fuelEfficiencyLph,d.listingId,user.roles.includes("SUPER_ADMIN"),user.id]);
  if(!updated.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"मशीन नहीं मिली या यह आपकी मशीन नहीं है।"},{status:404});}
  await c.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,$2,'MACHINE_FUEL_EFFICIENCY_UPDATED','MARKETPLACE_LISTING',$3,'SUCCESS',$4::jsonb)",[user.id,user.roles.includes("SUPER_ADMIN")?"SUPER_ADMIN":"MACHINE_OWNER",d.listingId,JSON.stringify({fuelEfficiencyLph:d.fuelEfficiencyLph})]);
  await c.query("COMMIT");
  return NextResponse.json({ok:true,item:updated.rows[0],message:d.fuelEfficiencyLph===null?"औसत Diesel खपत अभी सेट नहीं है।":"औसत Diesel खपत सेव हो गई।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Diesel सेटिंग सेव नहीं हुई।"},{status:503});}finally{c.release();}
}
