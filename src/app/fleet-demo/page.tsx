import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/auth";
export const dynamic="force-dynamic";
export default async function FleetDemoPage(){
 const user=await getCurrentUser();if(!user)redirect("/login");
 if(user.roles.includes("TRANSPORT_PROVIDER"))redirect("/transport");
 if(user.roles.includes("MACHINE_OWNER"))redirect("/owner");
 if(user.roles.includes("CONTRACTOR"))redirect("/contractor");
 if(user.roles.includes("SUPER_ADMIN"))redirect("/super-admin/fleet");
 redirect("/dashboard");
}