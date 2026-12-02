import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const requestSchema=z.object({action:z.literal("REQUEST"),listingId:z.string().uuid(),driverUserId:z.string().uuid(),siteName:z.string().trim().min(2).max(160),siteLocation:z.string().trim().min(2).max(240),startsAt:z.string().datetime({offset:true}).optional(),endsAt:z.string().datetime({offset:true}).optional()}).refine(v=>!v.endsAt||!v.startsAt||new Date(v.endsAt)>=new Date(v.startsAt),{message:"End Date, Start Date से पहले नहीं हो सकती।"});
const decisionSchema=z.object({action:z.enum(["ACCEPT","REJECT","CANCEL"]),requestId:z.string().uuid(),note:z.string().max(1000).optional()}).superRefine((v,c)=>{if(v.action==="REJECT"&&(!v.note||v.note.trim().length<3))c.addIssue({code:"custom",path:["note"],message:"Reject करने का कारण कम-से-कम 3 अक्षर लिखें।"});});
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");if(!o||!h)return false;try{return new URL(o).host===h;}catch{return false;}}
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const owner=user.roles.includes("MACHINE_OWNER"),driver=user.roles.includes("DRIVER");
 if(!owner&&!driver)return NextResponse.json({error:"इस सुविधा की अनुमति नहीं है।"},{status:403});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
  const requests=await c.query("SELECT * FROM app_list_machine_driver_requests()");
  let listings: {id:string;title:string;category:string;make:string|null;model:string|null;location_text:string}[]=[];
  let drivers: {driver_user_id:string;display_name:string;full_name:string|null;worker_type:string|null;experience_years:number|null;skills:string[]|null;service_area:string|null;verification_status:string|null}[]=[];
  if(owner){
   const l=await c.query("SELECT id,title,category,make,model,location_text FROM marketplace_listings WHERE owner_user_id=$1 AND status='APPROVED' AND listing_type='RENT' AND availability_status='AVAILABLE' ORDER BY created_at DESC LIMIT 100",[user.id]);
   const d=await c.query("SELECT * FROM app_list_assignable_drivers()");
   listings=l.rows;drivers=d.rows;
  }
  await c.query("COMMIT");return NextResponse.json({requests:requests.rows,listings,drivers},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Assignment डेटा अभी उपलब्ध नहीं है।"},{status:503});}finally{c.release();}
}
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return NextResponse.json({error:"अनुरोध की पुष्टि नहीं हो सकी।"},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const body: unknown = await request.json().catch(()=>null);
 const action = typeof body === "object" && body !== null && "action" in body && typeof body.action === "string" ? body.action : "";
 const parsed=action==="REQUEST"?requestSchema.safeParse(body):decisionSchema.safeParse(body);
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||"जानकारी जाँचें।"},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
  if(action === "REQUEST"){
   if(!user.roles.includes("MACHINE_OWNER")){await c.query("ROLLBACK");return NextResponse.json({error:"केवल मशीन मालिक Driver Request भेज सकता है।"},{status:403});}
   const d=parsed.data as z.infer<typeof requestSchema>;
   const result=await c.query("SELECT app_create_machine_driver_request($1,$2,$3,$4,$5,$6) AS request_id",[d.listingId,d.driverUserId,d.siteName,d.siteLocation,d.startsAt?new Date(d.startsAt):new Date(),d.endsAt?new Date(d.endsAt):null]);
   await c.query("COMMIT");return NextResponse.json({ok:true,requestId:result.rows[0].request_id,message:"Driver को Assignment Request भेज दी गई है। उसकी स्वीकृति के बाद ही ड्यूटी शुरू होगी।"},{status:201});
  }
  const d=parsed.data as z.infer<typeof decisionSchema>;
  if(d.action==="ACCEPT"||d.action==="REJECT"){if(!user.roles.includes("DRIVER")){await c.query("ROLLBACK");return NextResponse.json({error:"केवल संबंधित Driver निर्णय दे सकता है।"},{status:403});}}
  if(d.action==="CANCEL"&&!user.roles.includes("MACHINE_OWNER")){await c.query("ROLLBACK");return NextResponse.json({error:"केवल मशीन मालिक Request रद्द कर सकता है।"},{status:403});}
  const result=await c.query("SELECT app_decide_machine_driver_request($1,$2,$3) AS assignment_id",[d.requestId,d.action,d.note||null]);
  await c.query("COMMIT");return NextResponse.json({ok:true,assignmentId:result.rows[0].assignment_id,message:d.action==="ACCEPT"?"आपने ड्यूटी स्वीकार कर ली है।":d.action==="REJECT"?"आपने Request अस्वीकार कर दी है।":"Request रद्द कर दी गई है।"});
 }catch(e){await c.query("ROLLBACK");const msg=e instanceof Error?e.message:"";const conflict=msg.includes("PENDING")||msg.includes("ALREADY_ASSIGNED")||msg.includes("NOT_PENDING");const forbidden=msg.includes("NOT_AUTHORIZED")||msg.includes("NOT_ACTIVE");return NextResponse.json({error:forbidden?"इस कार्रवाई की अनुमति नहीं है।":conflict?"मशीन या Request की स्थिति बदल चुकी है। पेज Refresh करें।":"Assignment Request सेव नहीं हो सकी।"},{status:forbidden?403:conflict?409:503});}finally{c.release();}
}
