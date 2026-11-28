import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({
 services:z.array(z.object({categoryId:z.string().uuid(),subcategoryId:z.string().uuid().nullable().optional(),serviceTypeId:z.string().uuid().nullable().optional()})).max(100),
 areas:z.array(z.object({areaType:z.enum(["RADIUS","DISTRICT","STATE","ALL_INDIA"]),stateCode:z.string().max(8).optional(),stateName:z.string().max(80).optional(),district:z.string().max(100).optional(),pincode:z.string().max(6).optional(),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional(),radiusKm:z.number().int().min(1).max(500).optional()})).max(50),
 preferences:z.array(z.object({categoryId:z.string().uuid().nullable().optional(),subcategoryId:z.string().uuid().nullable().optional(),notificationsEnabled:z.boolean().default(true),nearbyEnabled:z.boolean().default(true),allIndiaEnabled:z.boolean().default(false),pausedUntil:z.string().datetime().nullable().optional(),quietStart:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),quietEnd:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional()})).max(100)
});
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 const [s,a,p]=await Promise.all([
 c.query("SELECT category_id,subcategory_id,service_type_id,is_active FROM member_category_services WHERE user_id=$1",[user.id]),
 c.query("SELECT area_type,state_code,state_name,district,pincode,center_lat,center_lon,radius_km,is_active FROM member_service_areas WHERE user_id=$1",[user.id]),
 c.query("SELECT category_id,subcategory_id,notifications_enabled,nearby_enabled,all_india_enabled,paused_until,quiet_start,quiet_end FROM member_notification_preferences WHERE user_id=$1",[user.id])]);
 await c.query("COMMIT");return NextResponse.json({services:s.rows,areas:a.rows,preferences:p.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Preferences अभी उपलब्ध नहीं हैं।"},{status:503});}finally{c.release();}
}
export async function PUT(req:NextRequest){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const parsed=schema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"Category, Service Area या Preference की जानकारी जाँचें।"},{status:400});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 await c.query("DELETE FROM member_category_services WHERE user_id=$1",[user.id]);
 for(const s of parsed.data.services)await c.query("INSERT INTO member_category_services(user_id,category_id,subcategory_id,service_type_id) VALUES($1,$2,$3,$4)",[user.id,s.categoryId,s.subcategoryId??null,s.serviceTypeId??null]);
 await c.query("DELETE FROM member_service_areas WHERE user_id=$1",[user.id]);
 for(const a of parsed.data.areas){if(a.areaType==="RADIUS"&&(a.latitude===undefined||a.longitude===undefined))throw new Error("RADIUS service area requires coordinates");await c.query("INSERT INTO member_service_areas(user_id,area_type,state_code,state_name,district,pincode,center_lat,center_lon,radius_km) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[user.id,a.areaType,a.stateCode??null,a.stateName??null,a.district??null,a.pincode??null,a.latitude??null,a.longitude??null,a.radiusKm??null]);}
 await c.query("DELETE FROM member_notification_preferences WHERE user_id=$1",[user.id]);
 for(const p of parsed.data.preferences)await c.query("INSERT INTO member_notification_preferences(user_id,category_id,subcategory_id,notifications_enabled,nearby_enabled,all_india_enabled,paused_until,quiet_start,quiet_end) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[user.id,p.categoryId??null,p.subcategoryId??null,p.notificationsEnabled,p.nearbyEnabled,p.allIndiaEnabled,p.pausedUntil??null,p.quietStart??null,p.quietEnd??null]);
 await c.query("COMMIT");return NextResponse.json({ok:true,message:"आपकी Notification Preferences सेव हो गई हैं।"});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Preferences सेव नहीं हो सकीं। सभी Service Areas और Categories जाँचें।"},{status:400});}finally{c.release();}
}