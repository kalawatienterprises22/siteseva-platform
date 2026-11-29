import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";
import {CoreDashboardPanel} from "@/components/core-dashboard-panel";
export const dynamic="force-dynamic";
export default async function ContractorPage(){
 const user=await getCurrentUser();if(!user)redirect("/login");if(!user.roles.includes("CONTRACTOR"))redirect("/dashboard");
 const c=await getDb().connect();let organizationId="";
 try{
  await c.query("BEGIN");await c.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
  const r=await c.query("SELECT m.organization_id FROM app_org_memberships m JOIN app_user_roles ur ON ur.user_id=m.user_id AND ur.organization_id=m.organization_id JOIN app_roles role ON role.id=ur.role_id AND role.role_key='CONTRACTOR' JOIN app_organizations o ON o.id=m.organization_id AND o.status='ACTIVE' WHERE m.user_id=$1 AND m.membership_status='ACTIVE' ORDER BY m.created_at LIMIT 1",[user.id]);
  organizationId=r.rows[0]?.organization_id??"";await c.query("COMMIT");
 }catch{await c.query("ROLLBACK");}finally{c.release();}
 return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><CoreDashboardPanel view="contractor" displayName={user.displayName} organizationId={organizationId}/></div><SiteFooter/><MobileNavigation/></main>;
}
