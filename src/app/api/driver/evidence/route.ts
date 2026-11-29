import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
import {neonObjectRequest} from "@/lib/neon-object-storage";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const MAX_BYTES=8*1024*1024;
const TYPES:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
function originAllowed(request:NextRequest){const origin=request.headers.get("origin"),host=request.headers.get("host");return Boolean(origin&&host&&new URL(origin).host===host);}
export async function POST(request:NextRequest){
 if(!originAllowed(request))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user||!user.roles.includes("DRIVER"))return NextResponse.json({error:"केवल Driver फोटो अपलोड कर सकता है।"},{status:403});
 const form=await request.formData().catch(()=>null);if(!form)return NextResponse.json({error:"फोटो डेटा नहीं मिला।"},{status:400});
 const assignmentId=String(form.get("assignmentId")||""),workDate=String(form.get("workDate")||""),file=form.get("photo");
 if(!/^[0-9a-f-]{36}$/i.test(assignmentId)||!/^\d{4}-\d{2}-\d{2}$/.test(workDate)||!(file instanceof File))return NextResponse.json({error:"मशीन, तारीख और फोटो जरूरी हैं।"},{status:400});
 const ext=TYPES[file.type];if(!ext||file.size<1||file.size>MAX_BYTES)return NextResponse.json({error:"केवल JPG, PNG या WEBP फोटो (अधिकतम 8 MB) अपलोड करें।"},{status:400});
 const client=await getDb().connect();let objectKey="";
 try{
  await client.query("BEGIN");await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const a=await client.query("SELECT id FROM machine_assignments WHERE id=$1 AND driver_user_id=$2 AND status='ACTIVE' FOR SHARE",[assignmentId,user.id]);
  if(!a.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"यह मशीन अभी आपके नाम Active Assign नहीं है।"},{status:403});}
  objectKey=`daily-reports/${assignmentId}/${workDate}/${user.id}/${randomUUID()}.${ext}`;
  const bytes=Buffer.from(await file.arrayBuffer());
  const uploaded=await neonObjectRequest("PUT",objectKey,bytes,file.type);
  if(!uploaded.ok){await client.query("ROLLBACK");return NextResponse.json({error:"फोटो सुरक्षित नहीं हो सकी। दोबारा कोशिश करें।"},{status:503});}
  const saved=await client.query("INSERT INTO driver_report_evidence(assignment_id,driver_user_id,work_date,object_key,mime_type,size_bytes) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,created_at,mime_type,size_bytes",[assignmentId,user.id,workDate,objectKey,file.type,file.size]);
  await client.query("COMMIT");return NextResponse.json({ok:true,evidence:saved.rows[0]},{status:201});
 }catch{
  await client.query("ROLLBACK").catch(()=>undefined);
  if(objectKey)await neonObjectRequest("DELETE",objectKey).catch(()=>undefined);
  return NextResponse.json({error:"फोटो अपलोड नहीं हो सकी।"},{status:503});
 }finally{client.release();}
}
export async function GET(request:NextRequest){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const id=request.nextUrl.searchParams.get("id");if(!id||!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"फोटो ID गलत है।"},{status:400});
 const client=await getDb().connect();
 try{
  await client.query("BEGIN");await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)",[user.id,user.roles.includes("SUPER_ADMIN")?"true":"false"]);
  const row=await client.query("SELECT object_key,mime_type FROM driver_report_evidence WHERE id=$1",[id]);
  if(!row.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"फोटो नहीं मिली या देखने की अनुमति नहीं है।"},{status:404});}
  await client.query("COMMIT");
  const file=await neonObjectRequest("GET",row.rows[0].object_key);
  if(!file.ok)return NextResponse.json({error:"फोटो अभी उपलब्ध नहीं है।"},{status:503});
  return new NextResponse(await file.arrayBuffer(),{headers:{"Content-Type":row.rows[0].mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"inline"}});
 }catch{await client.query("ROLLBACK").catch(()=>undefined);return NextResponse.json({error:"फोटो नहीं खुल सकी।"},{status:503});}
 finally{client.release();}
}
