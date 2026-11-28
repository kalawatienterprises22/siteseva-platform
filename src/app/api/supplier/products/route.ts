import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const schema=z.object({productName:z.string().trim().min(2).max(160),category:z.string().trim().min(2).max(80),description:z.string().max(5000).default(""),unit:z.string().trim().min(1).max(30).default("unit"),unitPrice:z.number().min(0).max(100000000).optional(),availability:z.enum(["AVAILABLE","LIMITED","OUT_OF_STOCK"]).default("AVAILABLE")});
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 if(!user.roles.includes("SUPPLIER"))return NextResponse.json({error:"Supplier भूमिका जरूरी है।"},{status:403});
 const c=await getDb().connect();
 try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);const org=await c.query("SELECT o.id,o.name,o.verification_status FROM app_org_memberships m JOIN app_organizations o ON o.id=m.organization_id WHERE m.user_id=$1 AND m.membership_status='ACTIVE' AND o.status='ACTIVE' ORDER BY m.created_at LIMIT 1",[user.id]);if(!org.rows[0]){await c.query("ROLLBACK");return NextResponse.json({error:"आपके खाते में सक्रिय Supplier संगठन नहीं है।"},{status:403});}const products=await c.query("SELECT id,product_name,category,description,unit,unit_price,availability,status,created_at FROM supplier_products WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 100",[org.rows[0].id]);await c.query("COMMIT");return NextResponse.json({organization:org.rows[0],products:products.rows},{headers:{"Cache-Control":"no-store"}});}catch{await c.query("ROLLBACK");return NextResponse.json({error:"Supplier डेटा उपलब्ध नहीं है।"},{status:503});}finally{c.release();}
}
export async function POST(request:NextRequest){
 const origin=request.headers.get("origin"),host=request.headers.get("host");if(origin&&host&&new URL(origin).host!==host)return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});if(!user.roles.includes("SUPPLIER"))return NextResponse.json({error:"Supplier भूमिका जरूरी है।"},{status:403});
 const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"उत्पाद की जानकारी जाँचें।"},{status:400});
 const c=await getDb().connect();try{await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);const org=await c.query("SELECT m.organization_id FROM app_org_memberships m JOIN app_organizations o ON o.id=m.organization_id AND o.status='ACTIVE' WHERE m.user_id=$1 AND m.membership_status='ACTIVE' ORDER BY m.created_at LIMIT 1",[user.id]);if(!org.rows[0]){await c.query("ROLLBACK");return NextResponse.json({error:"सक्रिय Supplier संगठन नहीं मिला।"},{status:403});}const d=parsed.data;const saved=await c.query("INSERT INTO supplier_products(organization_id,owner_user_id,product_name,category,description,unit,unit_price,availability) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,product_name,status,created_at",[org.rows[0].organization_id,user.id,d.productName,d.category,d.description,d.unit,d.unitPrice??null,d.availability]);await c.query("COMMIT");return NextResponse.json({ok:true,product:saved.rows[0],message:"उत्पाद Admin समीक्षा के लिए भेज दिया गया है।"},{status:201});}catch{await c.query("ROLLBACK");return NextResponse.json({error:"उत्पाद सेव नहीं हुआ।"},{status:403});}finally{c.release();}
}
