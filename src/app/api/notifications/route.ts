export const preferredRegion = "bom1";

import {NextRequest,NextResponse} from "next/server";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";

async function runSequential<T>(tasks:Array<()=>Promise<T>>):Promise<T[]>{const results:T[]=[];for(const task of tasks)results.push(await task());return results;}

export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 const [requirements,activity,unreadRequirements,unreadActivity]=await runSequential([async () => c.query(`SELECT 'REQUIREMENT:'||n.id::text AS id,n.title,n.body,n.status,n.created_at,n.read_at,p.id AS requirement_id,p.location_text,p.geo_scope,p.visibility_tier,'REQUIREMENT' AS source
   FROM notifications n JOIN requirement_posts p ON p.id=n.requirement_post_id WHERE n.recipient_user_id=$1 ORDER BY n.created_at DESC LIMIT 100`,[user.id]),
async () => c.query(`SELECT 'ACTIVITY:'||n.id::text AS id,n.title,n.body,n.status,n.created_at,n.read_at,NULL::uuid AS requirement_id,NULL::text AS location_text,NULL::text AS geo_scope,NULL::text AS visibility_tier,'ACTIVITY' AS source
   FROM activity_notifications n WHERE n.recipient_user_id=$1 ORDER BY n.created_at DESC LIMIT 100`,[user.id]),
async () => c.query("SELECT count(*)::int AS count FROM notifications WHERE recipient_user_id=$1 AND status<>'READ'",[user.id]),
async () => c.query("SELECT count(*)::int AS count FROM activity_notifications WHERE recipient_user_id=$1 AND status='UNREAD'",[user.id])]);
 const items=[...requirements.rows,...activity.rows].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).slice(0,100);
 const unreadCount=Number(unreadRequirements.rows[0]?.count||0)+Number(unreadActivity.rows[0]?.count||0);
 await c.query("COMMIT");return NextResponse.json({items,unreadCount},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Notifications अभी उपलब्ध नहीं हैं।"},{status:503});}finally{c.release();}
}
export async function PATCH(req:NextRequest){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const origin=req.headers.get("origin"),host=req.headers.get("host");if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Invalid request origin."},{status:403});
 const body=await req.json().catch(()=>null);const ids=Array.isArray(body?.ids)?body.ids.filter((x:unknown)=>typeof x==="string").slice(0,100):[];
 if(!ids.length)return NextResponse.json({error:"Notification चुनें।"},{status:400});
 const activityIds=ids.filter((x:string)=>x.startsWith("ACTIVITY:")).map((x:string)=>x.slice(9)).filter((x:string)=>/^[0-9a-f-]{36}$/i.test(x));
 const requirementIds=ids.filter((x:string)=>x.startsWith("REQUIREMENT:")).map((x:string)=>x.slice(12)).filter((x:string)=>/^[0-9a-f-]{36}$/i.test(x));
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
 let updated=0;
 if(requirementIds.length){const r=await c.query("UPDATE notifications SET status='READ',read_at=now() WHERE recipient_user_id=$1 AND id=ANY($2::uuid[]) RETURNING id",[user.id,requirementIds]);updated+=r.rowCount??0;}
 if(activityIds.length){const r=await c.query("UPDATE activity_notifications SET status='READ',read_at=now() WHERE recipient_user_id=$1 AND id=ANY($2::uuid[]) RETURNING id",[user.id,activityIds]);updated+=r.rowCount??0;}
 await c.query("COMMIT");return NextResponse.json({ok:true,updated});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Update नहीं हो सका।"},{status:503});}finally{c.release();}
}