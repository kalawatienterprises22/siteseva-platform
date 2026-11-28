import {NextRequest,NextResponse} from "next/server";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 const r=await c.query(`SELECT n.id,n.title,n.body,n.status,n.created_at,n.read_at,p.id AS requirement_id,p.location_text,p.geo_scope,p.visibility_tier
 FROM notifications n JOIN requirement_posts p ON p.id=n.requirement_post_id WHERE n.recipient_user_id=$1 ORDER BY n.created_at DESC LIMIT 100`,[user.id]);
 await c.query("COMMIT");return NextResponse.json({items:r.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Notifications अभी उपलब्ध नहीं हैं।"},{status:503});}finally{c.release();}
}
export async function PATCH(req:NextRequest){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const body=await req.json().catch(()=>null);const ids=Array.isArray(body?.ids)?body.ids.filter((x:unknown)=>typeof x==="string").slice(0,100):[];
 if(!ids.length)return NextResponse.json({error:"Notification चुनें।"},{status:400});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 const r=await c.query("UPDATE notifications SET status='READ',read_at=now() WHERE recipient_user_id=$1 AND id=ANY($2::uuid[]) RETURNING id",[user.id,ids]);
 await c.query("COMMIT");return NextResponse.json({ok:true,updated:r.rowCount});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Update नहीं हो सका।"},{status:503});}finally{c.release();}
}