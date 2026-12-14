import {redirect} from "next/navigation";
import Link from "next/link";
import {getCurrentUser} from "@/lib/auth";
import {SiteFooter,SiteHeader} from "@/components/site-chrome";
import {FleetOperationsPanel} from "@/components/fleet-operations-panel";
export const dynamic="force-dynamic";
export default async function SuperAdminFleetPage(){
 const user=await getCurrentUser();if(!user)redirect("/super-admin/login");if(!user.roles.includes("SUPER_ADMIN"))redirect("/dashboard");
 return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><header className="dashboard-header"><div><div className="eyebrow">SITE SEVA · PLATFORM OPERATIONS</div><h1>Fleet Management Oversight</h1><p>Aggregate fleet activity from live Preview database records.</p></div><Link className="secondary" href="/super-admin">Back to Super Admin</Link></header><FleetOperationsPanel mode="admin"/></div><SiteFooter/></main>;
}