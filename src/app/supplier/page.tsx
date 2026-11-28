import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";
import {SupplierDashboard} from "@/components/supplier-dashboard";
export const dynamic="force-dynamic";
export default async function SupplierPage(){const user=await getCurrentUser();if(!user)redirect("/login");if(!user.roles.includes("SUPPLIER"))redirect("/dashboard");return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><SupplierDashboard displayName={user.displayName}/></div><SiteFooter/><MobileNavigation/></main>}
