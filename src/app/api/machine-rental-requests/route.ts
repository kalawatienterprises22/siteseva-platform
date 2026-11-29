import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const requestSchema=z.object({action:z.literal("REQUEST"),listingId:z.string().uuid(),organizationId:z.string().uuid(),projectId:z.string().uuid(),siteName:z.string().trim().min(2).max(160),siteLocation:z.string().trim().min(2).max(240),startDate:z.string().date().optional(),endDate:z.string().date().optional(),message:z.string().max(1000).default("")}).refine(d=>!d.startDate||!d.endDate||d.endDate>=d.startDate,{message:"End date पहले की नहीं हो सकती।"});
const decisionSchema=z.object({action:z.enum(["ACCEPT","REJECT"]),requestId:z.string().uuid(),note:z.string().max(500).default("")}).refine(d=>d.action!=="REJECT"||d.note.trim().length>=3,{message:"Reject करने का कारण लिखें।"});
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const db=getDb(),c=await db.connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await c.query("SELECT set_config('app.is_super_admin','false',true)");
  let items:object[]=[];
  if(user.roles.includes("MACHINE_OWNER")){
   const r=await c.query("SELECT q.id,q.status,q.site_name,q.site_location,q.start_date,q.end_date,q.message,q.created_at,l.title AS machine_title,l.category,l.location_text AS machine_location,u.display_name AS contractor_name,o.name AS contractor_company FROM machine_rental_requests q JOIN marketplace_listings l ON l.id=q.listing_id JOIN app_users u ON u.id=q.contractor_user_id JOIN app_organizations o ON o.id=q.contractor_organization_id WHERE q.owner_user_id=$1 ORDER BY q.created_at DESC LIMIT 50",[user.id]);items=r.rows;
  }
  if(user.roles.includes("CONTRACTOR")){
   const [listings,requests,projects]=await Promise.all([
    c.query("SELECT id,title,category,make,model,location_text,daily_rate,hourly_rate FROM marketplace_listings WHERE status='APPROVED' AND listing_type='RENT' AND availability_status='AVAILABLE' AND owner_user_id<>$1 ORDER BY created_at DESC LIMIT 100",[user.id]),
    c.query("SELECT q.id,q.status,q.site_name,q.site_location,q.created_at,l.title AS machine_title,q.decision_note FROM machine_rental_requests q JOIN marketplace_listings l ON l.id=q.listing_id WHERE q.contractor_user_id=$1 ORDER BY q.created_at DESC LIMIT 50",[user.id]),
    c.query("SELECT app_list_contractor_projects() AS items")
   ]);
   return NextResponse.json({listings:listings.rows,items:requests.rows,projects:projects.rows[0]?.items??[]},{headers:{"Cache-Control":"no-store"}});
  }
  return NextResponse.json({items},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Machine request data उपलब्ध नहीं है।"},{status:503});}finally{await c.query("ROLLBACK").catch(()=>{});c.release();}
}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin"),host=req.headers.get("host");if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Invalid request origin."},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const raw=await req.json().catch(()=>null);const c=getDb().connect();
 const isDecision=raw&&["ACCEPT","REJECT"].includes(raw.action);
 const parsed=isDecision?decisionSchema.safeParse(raw):requestSchema.safeParse(raw);
 if(!parsed.success)return NextResponse.json({error:"जानकारी जाँचें।",details:parsed.error.flatten()},{status:400});
 const db=await c;
 try{
  await db.query("BEGIN");await db.query("SELECT set_config('app.user_id',$1,true)",[user.id]);await db.query("SELECT set_config('app.is_super_admin','false',true)");
  if(isDecision){
   if(!user.roles.includes("MACHINE_OWNER"))throw new Error("केवल मशीन मालिक निर्णय ले सकता है।");
   const d=parsed.data as z.infer<typeof decisionSchema>;
   const q=await db.query("SELECT * FROM machine_rental_requests WHERE id=$1 AND owner_user_id=$2 AND status='PENDING' FOR UPDATE",[d.requestId,user.id]);
   if(!q.rowCount)throw new Error("Request नहीं मिली या पहले निर्णय हो चुका है।");
   let assignmentId=null;
   if(d.action==="ACCEPT"){
    const l=await db.query("SELECT id,owner_user_id,availability_status,status FROM marketplace_listings WHERE id=$1 FOR UPDATE",[q.rows[0].listing_id]);
    if(!l.rowCount||l.rows[0].owner_user_id!==user.id||l.rows[0].status!=="APPROVED"||l.rows[0].availability_status!=="AVAILABLE")throw new Error("मशीन अब उपलब्ध नहीं है।");
    const active=await db.query("SELECT 1 FROM machine_assignments WHERE machine_listing_id=$1 AND status IN ('ACTIVE','PLANNED') LIMIT 1",[q.rows[0].listing_id]);
    if(active.rowCount)throw new Error("इस मशीन का पहले से Active/Planned Assignment है।");
    const a=await db.query("INSERT INTO machine_assignments(machine_listing_id,owner_user_id,contractor_organization_id,project_id,site_name,site_location,starts_at,ends_at,status) VALUES($1,$2,$3,$4,$5,$6,COALESCE($7::date,now()::date)::timestamptz,$8::date::timestamptz,'ACTIVE') RETURNING id",[q.rows[0].listing_id,user.id,q.rows[0].contractor_organization_id,q.rows[0].project_id,q.rows[0].site_name,q.rows[0].site_location,q.rows[0].start_date,q.rows[0].end_date]);
    assignmentId=a.rows[0].id;
    await db.query("UPDATE marketplace_listings SET availability_status='ON_RENT',updated_at=now() WHERE id=$1",[q.rows[0].listing_id]);
   }
   await db.query("UPDATE machine_rental_requests SET status=$1,decision_note=$2,assignment_id=$3,responded_at=now() WHERE id=$4",[d.action==="ACCEPT"?"ACCEPTED":"REJECTED",d.note||null,assignmentId,d.requestId]);
   await db.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'MACHINE_OWNER',$2,'MACHINE_RENTAL_REQUEST',$3,'SUCCESS',$4::jsonb)",[user.id,d.action==="ACCEPT"?"MACHINE_RENTAL_REQUEST_ACCEPTED":"MACHINE_RENTAL_REQUEST_REJECTED",d.requestId,JSON.stringify({assignmentId,note:d.note})]);
   await db.query("COMMIT");return NextResponse.json({ok:true,assignmentId});
  }
  if(!user.roles.includes("CONTRACTOR"))throw new Error("केवल Contractor request भेज सकता है।");
  const d=parsed.data as z.infer<typeof requestSchema>;
  const org=await db.query("SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id JOIN app_org_memberships m ON m.user_id=ur.user_id AND m.organization_id=ur.organization_id JOIN app_organizations o ON o.id=m.organization_id WHERE ur.user_id=$1 AND ur.organization_id=$2 AND r.role_key='CONTRACTOR' AND m.membership_status='ACTIVE' AND o.status='ACTIVE'",[user.id,d.organizationId]);
  if(!org.rowCount)throw new Error("Active Contractor Organization नहीं मिली।");
  const projects=await db.query("SELECT app_list_contractor_projects() AS items");
  const projectList=projects.rows[0]?.items as Array<{id:string}> | undefined;
  if(!Array.isArray(projectList)||!projectList.some(p=>p.id===d.projectId))throw new Error("यह Project आपकी कंपनी का नहीं है।");
  const listing=await db.query("SELECT id,owner_user_id FROM marketplace_listings WHERE id=$1 AND status='APPROVED' AND listing_type='RENT' AND availability_status='AVAILABLE' AND owner_user_id<>$2 FOR UPDATE",[d.listingId,user.id]);
  if(!listing.rowCount)throw new Error("यह मशीन किराये के लिए उपलब्ध नहीं है।");
  const ins=await db.query("INSERT INTO machine_rental_requests(listing_id,owner_user_id,contractor_user_id,contractor_organization_id,project_id,site_name,site_location,start_date,end_date,message) VALUES($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10) RETURNING id,status",[d.listingId,listing.rows[0].owner_user_id,user.id,d.organizationId,d.projectId,d.siteName,d.siteLocation,d.startDate??null,d.endDate??null,d.message]);
  await db.query("INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,'CONTRACTOR','MACHINE_RENTAL_REQUEST_CREATED','MACHINE_RENTAL_REQUEST',$2,'SUCCESS',$3::jsonb)",[user.id,ins.rows[0].id,JSON.stringify({listingId:d.listingId,projectId:d.projectId})]);
  await db.query("COMMIT");return NextResponse.json({ok:true,item:ins.rows[0],message:"Request मशीन मालिक को भेज दी गई है।"},{status:201});
 }catch(e){await db.query("ROLLBACK");return NextResponse.json({error:e instanceof Error?e.message:"Request पूरी नहीं हुई।"},{status:409});}finally{db.release();}
}
