import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SiteFooter, SiteHeader, MobileNavigation } from "@/components/site-chrome";
import { SupervisorAssignmentPanel } from "@/components/supervisor-assignment-panel";
import { SupervisorDriverApprovalPanel } from "@/components/supervisor-driver-approval-panel";
import { AssignmentChangeAuditPanel } from "@/components/assignment-change-audit-panel";
import { SupervisorInvitationPanel } from "@/components/supervisor-invitation-panel";

export const dynamic = "force-dynamic";

export default async function SupervisorPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.roles.includes("SITE_SUPERVISOR")) redirect("/dashboard");
  return <main className="market-page">
    <SiteHeader />
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div><div className="eyebrow">SITE SEVA · SITE SUPERVISOR</div><h1>Supervisor Dashboard</h1><p>नमस्ते, {user.displayName} — आपकी नियुक्तियाँ और साइट अनुरोध।</p></div>
        <form action="/api/auth/logout" method="post"><button className="secondary" type="submit">लॉगआउट</button></form>
      </header>
      <SupervisorInvitationPanel />
      <SupervisorAssignmentPanel mode="supervisor" />
      <AssignmentChangeAuditPanel mode="supervisor" />
      <SupervisorDriverApprovalPanel />
    </div>
    <SiteFooter />
    <MobileNavigation />
  </main>;
}
