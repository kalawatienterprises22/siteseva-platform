import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";
import {RequirementComposer} from "@/components/requirement-composer";
export const dynamic="force-dynamic";
export default async function NewRequirementPage(){const user=await getCurrentUser();if(!user)redirect("/login");return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><RequirementComposer/></div><SiteFooter/><MobileNavigation/></main>;}