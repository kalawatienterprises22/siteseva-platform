import {SiteFooter,SiteHeader,MobileNavigation} from "@/components/site-chrome";
import {FleetManagementDemo} from "@/components/fleet-management-demo";

export const dynamic="force-dynamic";

export default function FleetDemoPage(){
 return <main className="market-page"><SiteHeader/><div className="dashboard-shell"><FleetManagementDemo/></div><SiteFooter/><MobileNavigation/></main>;
}
