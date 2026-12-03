import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({action:z.enum(["LOOKUP","APPROVE","REJECT"]),assignmentId:z.string().uuid(),mobile:z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/),reason:z.string().trim().max(1000).optional()});
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");try{return Boolean(o&&h&&new URL(o).host===h)}catch{return false}}
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("CONTRACTOR")))return NextResponse.json({error:"केवल Owner या Contractor यह कार्रवाई कर सकता है।"},{status:403});
 const p=schema.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:"मोबाइल नंबर और Assignment सही भरें।"},{status:400});
 if(p.data.action!=="LOOKUP"&&(p.data.reason||"").trim().length<3)return NextResponse.json({error:"कारण लिखना अनिवार्य है।"},{status:400});
 const c=await getDb().connect();try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const r=await c.query("SELECT app_sponsor_site_supervisor($1,$2,$3,$4) AS data",[p.data.action,p.data.assignmentId,p.data.mobile,p.data.reason||null]);
  await c.query("COMMIT");return NextResponse.json(r.rows[0]?.data||{ok:true},{headers:{"Cache-Control":"no-store"}});
 }catch(e){await c.query("ROLLBACK");const m=e instanceof Error?e.message:"";if(/not allowed|assignment not found/i.test(m))return NextResponse.json({error:"यह Assignment आपके अधिकार क्षेत्र में नहीं है।"},{status:403});if(/request not found|already registered/i.test(m))return NextResponse.json({error:"इस नंबर का Pending Supervisor अनुरोध नहीं मिला या पहले ही इस्तेमाल हो चुका है।"},{status:409});return NextResponse.json({error:"Supervisor प्रक्रिया पूरी नहीं हो सकी।"},{status:503});}finally{c.release();}
}
