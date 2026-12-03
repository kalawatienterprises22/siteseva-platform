import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import bcrypt from "bcryptjs";
import {z} from "zod";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({fullName:z.string().trim().min(2).max(120),mobile:z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/),role:z.enum(["CONTRACTOR","LABOUR_CONTRACTOR","MACHINE_OWNER","DRIVER","OPERATOR","PUBLIC_USER","SUPPLIER","TRANSPORT_PROVIDER","SITE_SUPERVISOR"]),organizationName:z.string().trim().max(160).optional().or(z.literal("")),gstNumber:z.string().trim().toUpperCase().optional().or(z.literal("")),password:z.string().min(12).max(128)}).superRefine((v,c)=>{
 if(["SUPPLIER","TRANSPORT_PROVIDER"].includes(v.role)&&(!v.organizationName||v.organizationName.length<2))c.addIssue({code:"custom",path:["organizationName"],message:"फर्म/कंपनी का नाम जरूरी है।"});
 if(["CONTRACTOR","LABOUR_CONTRACTOR"].includes(v.role)){if(!v.organizationName||v.organizationName.length<2)c.addIssue({code:"custom",path:["organizationName"],message:"कंपनी/फर्म का नाम जरूरी है।"});if(!v.gstNumber||!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.gstNumber))c.addIssue({code:"custom",path:["gstNumber"],message:"मान्य GSTIN दर्ज करें।"});}
});
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");if(!o||!h)return false;try{return new URL(o).host===h}catch{return false}}
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return NextResponse.json({error:"अनुरोध की पुष्टि नहीं हो सकी।"},{status:403});
 const p=schema.safeParse(await request.json().catch(()=>null));if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message??"कृपया सभी विवरण सही भरें।"},{status:400});
 const forwarded=request.headers.get("x-vercel-forwarded-for")??request.headers.get("x-forwarded-for")??"unknown",ip=createHash("sha256").update(forwarded.split(",")[0].trim()).digest("hex"),passwordHash=await bcrypt.hash(p.data.password,12),c=await getDb().connect();
 try{await c.query("BEGIN");await c.query("SELECT set_config('app.registration_ip_fingerprint',$1,true)",[ip]);const rate=await c.query("SELECT count(*)::int AS count FROM app_registration_requests WHERE ip_fingerprint=$1 AND created_at>now()-interval '1 hour'",[ip]);if(Number(rate.rows[0]?.count??0)>=5){await c.query("ROLLBACK");return NextResponse.json({error:"इस नेटवर्क से बहुत अधिक अनुरोध हुए हैं। कृपया एक घंटे बाद प्रयास करें।"},{status:429});}
 if(p.data.role==="SITE_SUPERVISOR"){
  const created=await c.query("SELECT * FROM app_register_site_supervisor($1,$2,$3,$4)",[p.data.fullName,p.data.mobile,passwordHash,ip]);
  await c.query("COMMIT");
  return NextResponse.json({ok:true,status:"ACTIVE_PENDING_SPONSOR",userId:created.rows[0].created_user_id,message:"Supervisor अकाउंट बन गया है। अब मोबाइल नंबर और पासवर्ड से लॉगिन करें। आपकी SITE_SUPERVISOR भूमिका Owner/Contractor के निजी आमंत्रण को approve करने के बाद सक्रिय होगी।"},{status:201,headers:{"Cache-Control":"no-store"}});
 }
 if(p.data.role==="CONTRACTOR"){const created=await c.query("SELECT * FROM app_register_contractor($1,$2,$3,$4,$5,$6)",[p.data.fullName,p.data.mobile,passwordHash,p.data.organizationName,p.data.gstNumber,ip]);await c.query("COMMIT");return NextResponse.json({ok:true,status:"ACTIVE",userId:created.rows[0].created_user_id,message:"Contractor अकाउंट बन गया है। अब मोबाइल नंबर और पासवर्ड से लॉगिन कर सकते हैं। GST विवरण की औपचारिक जाँच लंबित रह सकती है।"},{status:201,headers:{"Cache-Control":"no-store"}});}
 const inserted=await c.query("INSERT INTO app_registration_requests(full_name,mobile_e164,requested_role,organization_name,gst_number,password_hash,ip_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(mobile_e164) DO NOTHING RETURNING id",[p.data.fullName,p.data.mobile,p.data.role,p.data.role==="SITE_SUPERVISOR"?null:(p.data.organizationName||null),p.data.gstNumber||null,passwordHash,ip]);
 if(!inserted.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"इस मोबाइल नंबर से पहले ही पंजीकरण अनुरोध मौजूद है।"},{status:409});}
 await c.query("COMMIT");const supervisor=p.data.role==="SITE_SUPERVISOR";return NextResponse.json({ok:true,status:"PENDING",message:supervisor?"आपका Supervisor पंजीकरण निजी रूप से सुरक्षित है। जिस Owner या Contractor के साथ काम करना है, वह आपके मोबाइल नंबर से आपको Approve और Assign कर सकेगा।":"आपका अनुरोध प्राप्त हुआ। Company Super Admin द्वारा जाँच के बाद ही यह अकाउंट सक्रिय होगा।"},{status:202,headers:{"Cache-Control":"no-store"}});
 }catch(error){await c.query("ROLLBACK");const m=error instanceof Error?error.message:"";if(/already exists|duplicate key|unique constraint|GSTIN_ALREADY_USED|MOBILE_ALREADY_USED/i.test(m))return NextResponse.json({error:"यह मोबाइल नंबर या GSTIN पहले से पंजीकृत है।"},{status:409});return NextResponse.json({error:"अभी पंजीकरण पूरा नहीं हो सका। कृपया बाद में प्रयास करें।"},{status:503});}finally{c.release();}
}
