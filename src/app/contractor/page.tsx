import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";
import {CoreDashboardPanel} from "@/components/core-dashboard-panel";
export const dynamic="force-dynamic";
export default async function ContractorPage(){
 const user=await getCurrentUser();if(!user)redirect("/login");if(!user.roles.includes("CONTRACTOR"))redirect("/dashboard");
 const c=await getDb().connect();let organizationId="",verificationStatus="PENDING",organizationStatus="ACTIVE";
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  const r=await c.query("SELECT m.organization_id,o.verification_status,o.status AS organization_status FROM app_org_memberships m JOIN app_user_roles ur ON ur.user_id=m.user_id AND ur.organization_id=m.organization_id JOIN app_roles role ON role.id=ur.role_id AND role.role_key='CONTRACTOR' JOIN app_organizations o ON o.id=m.organization_id WHERE m.user_id=$1 AND m.membership_status='ACTIVE' ORDER BY m.created_at LIMIT 1",[user.id]);
  organizationId=r.rows[0]?.organization_id??"";verificationStatus=r.rows[0]?.verification_status??"PENDING";organizationStatus=r.rows[0]?.organization_status??"ACTIVE";await c.query("COMMIT");
 }catch{await c.query("ROLLBACK");}finally{c.release();}
 const gstLabel=verificationStatus==="VERIFIED"?"Verified":verificationStatus==="IN_REVIEW"?"जाँच जारी":verificationStatus==="REJECTED"?"अस्वीकृत":"जाँच लंबित";
 if(organizationStatus!=="ACTIVE")return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><section className="panel"><div className="eyebrow">CONTRACTOR ACCOUNT</div><h1>कंपनी अकाउंट निलंबित है</h1><p>आपकी कंपनी का संगठन स्टेटस {organizationStatus} है। कृपया Company Super Admin से संपर्क करें।</p></section></div><SiteFooter/><MobileNavigation/></main>;
 return <main className="market-page"><SiteHeader/><div className="dashboard-shell">{verificationStatus!=="VERIFIED"?<section className="panel"><div className="eyebrow">GSTIN VERIFICATION</div><h2>GSTIN स्थिति: {gstLabel}</h2><p>आपका GSTIN पंजीकरण में दर्ज है। Company Super Admin आधिकारिक विवरण की जाँच करके इस स्थिति को अपडेट करेगा। GST verification status बदलने पर यही पैनल अपडेट होगा।</p></section>:null}<CoreDashboardPanel view="contractor" displayName={user.displayName} organizationId={organizationId}/></div><SiteFooter/><MobileNavigation/></main>;
}
