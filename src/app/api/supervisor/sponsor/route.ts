import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { PoolClient } from "pg";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.discriminatedUnion("action", [
 z.object({action:z.literal("INVITE"),assignmentId:z.string().uuid(),mobile:z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/)}),
 z.object({action:z.literal("ACCEPT"),invitationId:z.string().uuid()}),
 z.object({action:z.literal("APPROVE"),invitationId:z.string().uuid(),reason:z.string().trim().min(3).max(1000)}),
 z.object({action:z.literal("REJECT"),invitationId:z.string().uuid(),reason:z.string().trim().min(3).max(1000)}),
]);
function sameOrigin(r:NextRequest){const o=r.headers.get("origin"),h=r.headers.get("host");try{return Boolean(o&&h&&new URL(o).host===h)}catch{return false}}
function mobileFingerprint(mobile:string){const secret=process.env.SESSION_SECRET;if(!secret||secret.length<64)throw new Error("SESSION_SECRET is not configured");return createHmac("sha256",secret).update(mobile).digest("hex")}
async function setContext(c:PoolClient,id:string){await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",[id])}
export async function GET(){
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 try{
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await setContext(c,user.id);
  const profile=await c.query<{mobile_e164:string}>("SELECT mobile_e164 FROM app_users WHERE id=$1 AND status='ACTIVE'",[user.id]);
  if(!profile.rows[0]){await c.query("COMMIT");return NextResponse.json({invitations:[],approvals:[]},{headers:{"Cache-Control":"no-store"}});}
  const fp=mobileFingerprint(profile.rows[0].mobile_e164);
  await c.query("SELECT set_config('app.mobile_fingerprint',$1,true)",[fp]);
  const [invitations,approvals]=await Promise.all([
   c.query(`SELECT i.id,i.status,i.expires_at,i.created_at,a.site_name,a.site_location,l.title AS machine_title,i.sponsor_role_key
    FROM site_supervisor_invitations i JOIN machine_assignments a ON a.id=i.assignment_id JOIN marketplace_listings l ON l.id=a.machine_listing_id
    WHERE i.mobile_fingerprint=$1 AND i.status='PENDING' AND i.expires_at>now() ORDER BY i.created_at DESC LIMIT 30`,[fp]),
   c.query(`SELECT i.id,i.status,i.expires_at,i.created_at,a.site_name,a.site_location,l.title AS machine_title
    FROM site_supervisor_invitations i JOIN machine_assignments a ON a.id=i.assignment_id JOIN marketplace_listings l ON l.id=a.machine_listing_id
    WHERE i.sponsor_user_id=$1 AND i.status='ACCEPTED' ORDER BY i.created_at DESC LIMIT 50`,[user.id])
  ]);
  await c.query("COMMIT");
  return NextResponse.json({invitations:invitations.rows,approvals:approvals.rows},{headers:{"Cache-Control":"no-store"}});
 }catch{await c.query("ROLLBACK");return NextResponse.json({error:"निजी Supervisor आमंत्रण अभी उपलब्ध नहीं हैं।"},{status:503});}finally{c.release();}
}
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return NextResponse.json({error:"अनुमति नहीं है।"},{status:403});
 const user=await getCurrentUser();if(!user)return NextResponse.json({error:"लॉगिन जरूरी है।"},{status:401});
 const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"आमंत्रण का विवरण सही नहीं है।"},{status:400});
 const c=await getDb().connect();
 try{
  await c.query("BEGIN");await setContext(c,user.id);const p=parsed.data;
  if(p.action==="INVITE"){
   if(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("CONTRACTOR"))throw new Error("SCOPE");
   const ar=await c.query("SELECT id,owner_user_id,contractor_organization_id,status FROM machine_assignments WHERE id=$1 AND status IN ('ACTIVE','PLANNED') FOR UPDATE",[p.assignmentId]);
   const a=ar.rows[0];if(!a)throw new Error("SCOPE");
   let role:"MACHINE_OWNER"|"CONTRACTOR",org:string|null=null;
   if(a.owner_user_id===user.id&&user.roles.includes("MACHINE_OWNER")){
    role="MACHINE_OWNER";
    const r=await c.query("SELECT organization_id FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.role_key='MACHINE_OWNER' ORDER BY ur.granted_at LIMIT 1",[user.id]);org=r.rows[0]?.organization_id??null;
   }else if(a.contractor_organization_id&&user.roles.includes("CONTRACTOR")){
    role="CONTRACTOR";org=a.contractor_organization_id;
    const m=await c.query("SELECT 1 FROM app_org_memberships WHERE user_id=$1 AND organization_id=$2 AND membership_status='ACTIVE'",[user.id,org]);if(!m.rowCount)throw new Error("SCOPE");
   }else throw new Error("SCOPE");
   if(!org)throw new Error("ORG");
   const result=await c.query(`INSERT INTO site_supervisor_invitations(assignment_id,mobile_fingerprint,organization_id,sponsor_user_id,sponsor_role_key,status,expires_at)
    VALUES($1,$2,$3,$4,$5,'PENDING',now()+interval '7 days') RETURNING id,expires_at`,[a.id,mobileFingerprint(p.mobile),org,user.id,role]);
   await c.query("COMMIT");
   return NextResponse.json({ok:true,invitation:result.rows[0],message:"निजी आमंत्रण भेज दिया गया है। इस नंबर का अकाउंट मौजूद है या नहीं, यह जानकारी किसी को नहीं दिखाई जाएगी।"},{status:201,headers:{"Cache-Control":"no-store"}});
  }
  if(p.action==="ACCEPT"){
   const profile=await c.query<{mobile_e164:string}>("SELECT mobile_e164 FROM app_users WHERE id=$1 AND status='ACTIVE'",[user.id]);if(!profile.rows[0])throw new Error("INVITE");
   const fp=mobileFingerprint(profile.rows[0].mobile_e164);await c.query("SELECT set_config('app.mobile_fingerprint',$1,true)",[fp]);
   const accepted=await c.query("UPDATE site_supervisor_invitations SET supervisor_user_id=$1,status='ACCEPTED',accepted_at=now() WHERE id=$2 AND mobile_fingerprint=$3 AND status='PENDING' AND expires_at>now() RETURNING id",[user.id,p.invitationId,fp]);
   if(!accepted.rowCount)throw new Error("INVITE");await c.query("COMMIT");
   return NextResponse.json({ok:true,message:"आमंत्रण स्वीकार हो गया। अब आमंत्रित करने वाले Owner/Contractor की अंतिम मंजूरी बाकी है।"},{headers:{"Cache-Control":"no-store"}});
  }
  if(!user.roles.includes("MACHINE_OWNER")&&!user.roles.includes("CONTRACTOR"))throw new Error("SCOPE");
  const ir=await c.query(`SELECT i.*,a.owner_user_id,a.contractor_organization_id,a.status AS assignment_status
   FROM site_supervisor_invitations i JOIN machine_assignments a ON a.id=i.assignment_id
   WHERE i.id=$1 AND i.sponsor_user_id=$2 AND i.status='ACCEPTED' AND i.expires_at>now() FOR UPDATE OF i,a`,[p.invitationId,user.id]);
  const i=ir.rows[0];if(!i)throw new Error("INVITE");
  const authorized=i.sponsor_role_key==="MACHINE_OWNER"?i.owner_user_id===user.id&&user.roles.includes("MACHINE_OWNER"):i.contractor_organization_id===i.organization_id&&user.roles.includes("CONTRACTOR");
  if(!authorized||!["ACTIVE","PLANNED"].includes(i.assignment_status))throw new Error("SCOPE");
  if(p.action==="REJECT"){
   await c.query("UPDATE site_supervisor_invitations SET status='REJECTED',decision_reason=$2,decided_at=now() WHERE id=$1",[i.id,p.reason]);
   await c.query(`INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,$2,'SITE_SUPERVISOR_INVITATION_REJECTED','SUPERVISOR_INVITATION',$3,'SUCCESS',$4::jsonb)`,[user.id,i.sponsor_role_key,i.id,JSON.stringify({assignment_id:i.assignment_id,reason:p.reason})]);
   await c.query("COMMIT");return NextResponse.json({ok:true,message:"Supervisor आमंत्रण अस्वीकार कर दिया गया।"});
  }
  const sid=i.supervisor_user_id as string;
  const active=await c.query("SELECT organization_id,sponsor_user_id FROM site_supervisor_sponsorships WHERE supervisor_user_id=$1 AND status='ACTIVE'",[sid]);
  if(active.rowCount && (active.rows[0].organization_id!==i.organization_id || active.rows[0].sponsor_user_id!==user.id))throw new Error("ALREADY_SPONSORED");
  await c.query("INSERT INTO app_org_memberships(organization_id,user_id,membership_status) VALUES($1,$2,'ACTIVE') ON CONFLICT(organization_id,user_id) DO UPDATE SET membership_status='ACTIVE'",[i.organization_id,sid]);
  await c.query(`INSERT INTO app_user_roles(user_id,role_id,organization_id,granted_by) SELECT $1,id,$2,$3 FROM app_roles WHERE role_key='SITE_SUPERVISOR' ON CONFLICT(user_id,role_id,organization_id) DO NOTHING`,[sid,i.organization_id,user.id]);
  if(!active.rowCount)await c.query("INSERT INTO site_supervisor_sponsorships(supervisor_user_id,organization_id,sponsor_user_id,sponsor_role_key,status) VALUES($1,$2,$3,$4,'ACTIVE')",[sid,i.organization_id,user.id,i.sponsor_role_key]);
  const old=await c.query("SELECT supervisor_user_id FROM machine_assignments WHERE id=$1",[i.assignment_id]);
  await c.query("UPDATE machine_assignments SET supervisor_user_id=$2,updated_at=now() WHERE id=$1",[i.assignment_id,sid]);
  await c.query("UPDATE site_supervisor_invitations SET status='APPROVED',decision_reason=$2,decided_at=now() WHERE id=$1",[i.id,p.reason]);
  await c.query(`INSERT INTO app_audit_logs(actor_user_id,actor_role_key,action,target_type,target_id,outcome,details) VALUES($1,$2,'SITE_SUPERVISOR_INVITED_APPROVED_AND_ASSIGNED','MACHINE_ASSIGNMENT',$3,'SUCCESS',$4::jsonb)`,[user.id,i.sponsor_role_key,i.assignment_id,JSON.stringify({supervisor_user_id:sid,organization_id:i.organization_id,invitation_id:i.id,previous_supervisor_user_id:old.rows[0]?.supervisor_user_id??null,reason:p.reason})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,message:"Supervisor की भूमिका उसी अकाउंट में जोड़कर Assignment दे दिया गया है।"});
 }catch(e){
  await c.query("ROLLBACK");const code=e instanceof Error?e.message:"";
  if(code==="SCOPE")return NextResponse.json({error:"यह कार्रवाई आपके अधिकार क्षेत्र में नहीं है।"},{status:403});
  if(code==="INVITE")return NextResponse.json({error:"यह निजी आमंत्रण उपलब्ध नहीं है या इसकी अवधि समाप्त हो गई है।"},{status:404});
  if(code==="ALREADY_SPONSORED")return NextResponse.json({error:"यह Supervisor पहले से किसी सक्रिय संस्था से जुड़ा है। पहले वर्तमान Sponsor से औपचारिक बदलाव कराएँ।"},{status:409});
  if(code==="ORG")return NextResponse.json({error:"आपकी संस्था का रिकॉर्ड उपलब्ध नहीं है।"},{status:409});
  return NextResponse.json({error:"Supervisor आमंत्रण प्रक्रिया पूरी नहीं हो सकी।"},{status:503});
 }finally{c.release()}
}
