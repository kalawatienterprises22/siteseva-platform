import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";
import {FleetOperationsPanel} from "@/components/fleet-operations-panel";
export const dynamic="force-dynamic";
export default async function TransportPage(){
 const user=await getCurrentUser();if(!user)redirect("/login");if(!user.roles.includes("TRANSPORT_PROVIDER"))redirect("/dashboard");
 return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><header className="dashboard-header"><div><div className="eyebrow">SITE SEVA · TRANSPORT WORKSPACE</div><h1>Transport Service Provider Dashboard</h1><p>Manage your approved vehicles, trips, drivers and operating expenses.</p></div><form action="/api/auth/logout" method="post"><button className="secondary" type="submit">Log out</button></form></header><FleetOperationsPanel mode="transport"/></div><SiteFooter/><MobileNavigation/></main>;
}