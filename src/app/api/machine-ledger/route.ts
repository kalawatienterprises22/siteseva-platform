import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const createSchema=z.object({
 assignmentId:z.string().uuid(),
 entryType:z.enum(["RENT_CHARGE","DIESEL_CHARGE","DRIVER_WAGE","OTHER_CHARGE","PAYMENT"]),
 payerSide:z.enum(["OWNER","CONTRACTOR"]),
 amount:z.number().positive().max(100000000),
 entryDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 description:z.string().trim().max(500).default("")
});
const decisionSchema=z.object({entryId:z.string().uuid(),decision:z.enum(["CONFIRMED","DISPUTED"]),note:z.string().trim().max(500).default("")}).superRefine((v,ctx)=>{if(v.decision==="DISPUTED"&&v.note.length<3)ctx.addIssue({code:"custom",message:"विवाद का कारण कम से कम 3 अक्षर लिखें।",path:["note"]});});
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 if(!user.roles.some(r=>["MACHINE_OWNER","CONTRACTOR"].includes(r)))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  const q=await c.query(`SELECT e.id,e.assignment_id,e.entry_type,e.payer_side,e.amount,e.currency,e.entry_date,e.description,e.status,e.response_note,e.created_at,e.responded_at,e.created_by,
    a.site_name,a.site_location,l.title AS machine_title,
    CASE WHEN e.created_by=$1 THEN true ELSE false END AS created_by_me
    FROM machine_ledger_entries e JOIN machine_assignments a ON a.id=e.assignment_id
    JOIN marketplace_listings l ON l.id=a.machine_listing_id
    WHERE a.owner_user_id=$1 OR a.contractor_organization_id IN
     (SELECT organization_id FROM app_org_memberships WHERE user_id=$1 AND membership_status='ACTIVE')
    ORDER BY e.entry_date DESC,e.created_at DESC LIMIT 500`,[user.id]);
  await c.query("COMMIT");return NextResponse.json({items:q.rows},{headers:{"Cache-Control":"private,no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Ledger लोड नहीं हो सका।"},{status:503});}finally{c.release();}
}
export async function POST(request:NextRequest){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const origin=request.headers.get("origin"),host=request.headers.get("host");
 if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Invalid origin."},{status:403});
 if(!user.roles.some(r=>["MACHINE_OWNER","CONTRACTOR"].includes(r)))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const body=await request.json().catch(()=>null);
 const decision=decisionSchema.safeParse(body);
 const create=createSchema.safeParse(body);
 if(!decision.success&&!create.success)return NextResponse.json({error:"Ledger विवरण सही नहीं है।"},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[user.id]);
  if(decision.success){
   const q=await c.query(`UPDATE machine_ledger_entries SET status=$2,response_note=$3,responded_by=$4,responded_at=now()
    WHERE id=$1 AND status='PENDING' AND created_by<>$4
    RETURNING id`,[decision.data.entryId,decision.data.decision,decision.data.note,user.id]);
   if(!q.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"यह Entry आपकी पुष्टि के लिए नहीं है या पहले ही तय हो चुकी है।"},{status:409});}
   await c.query("COMMIT");return NextResponse.json({ok:true});
  }
  if(!create.success){await c.query("ROLLBACK");return NextResponse.json({error:"Ledger विवरण सही नहीं है।"},{status:400});}
  const x=create.data;
  const allowed=await c.query(`SELECT 1 FROM machine_assignments a WHERE a.id=$1 AND
   (a.owner_user_id=$2 OR a.contractor_organization_id IN (SELECT organization_id FROM app_org_memberships WHERE user_id=$2 AND membership_status='ACTIVE'))`,[x.assignmentId,user.id]);
  if(!allowed.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"इस Assignment में यह हिसाब दर्ज करने की अनुमति नहीं है।"},{status:403});}
  const q=await c.query(`INSERT INTO machine_ledger_entries(assignment_id,created_by,entry_type,payer_side,amount,entry_date,description)
   VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[x.assignmentId,user.id,x.entryType,x.payerSide,x.amount,x.entryDate,x.description]);
  await c.query("COMMIT");return NextResponse.json({ok:true,id:q.rows[0].id},{status:201});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"Ledger Entry सेव नहीं हुई।"},{status:503});}finally{c.release();}
}
