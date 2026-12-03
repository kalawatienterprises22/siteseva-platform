import { redirect } from "next/navigation";
import Link from "next/link";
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
  const isActiveSupervisor = user.roles.includes("SITE_SUPERVISOR");
  if (!isActiveSupervisor) {
    const c = await (await import("@/lib/db")).getDb().connect();
    let registered = false;
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
      const result = await c.query<{ ok: boolean }>(`SELECT EXISTS (
        SELECT 1 FROM app_registration_requests rr
        JOIN app_users u ON u.mobile_e164 = rr.mobile_e164
        WHERE u.id = $1 AND rr.requested_role = 'SITE_SUPERVISOR' AND rr.status IN ('APPROVED','PENDING')
      ) AS ok`, [user.id]);
      registered = result.rows[0]?.ok === true;
      await c.query("COMMIT");
    } catch { await c.query("ROLLBACK"); } finally { c.release(); }
    if (!registered) redirect("/dashboard");
  }
  return <main className="market-page">
    <SiteHeader />
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div><div className="eyebrow">SITE SEVA · SITE SUPERVISOR</div><h1>Supervisor Dashboard</h1><p>नमस्ते, {user.displayName} — आपका Supervisor कार्यक्षेत्र और Construction Marketplace।</p><nav className="hero-actions">{user.roles.includes("MACHINE_OWNER")?<Link className="secondary" href="/owner">Owner Dashboard</Link>:null}{user.roles.includes("CONTRACTOR")?<Link className="secondary" href="/contractor">Contractor Dashboard</Link>:null}{user.roles.includes("DRIVER")||user.roles.includes("OPERATOR")?<Link className="secondary" href="/driver">Driver Dashboard</Link>:null}{user.roles.includes("PUBLIC_USER")?<Link className="secondary" href="/dashboard">Marketplace</Link>:null}</nav></div>
        <form action="/api/auth/logout" method="post"><button className="secondary" type="submit">लॉगआउट</button></form>
      </header>
      <section className="panel">
        <div className="eyebrow">SITE SEVA · SUPERVISOR MARKETPLACE</div>
        <h2>आपका Construction Marketplace</h2>
        <p>यहाँ से मशीनरी, काम, सामग्री और साइट सेवाएँ खोजें। मशीनरी अपलोड/लिस्टिंग केवल Machine Owner और Contractor के लिए है।</p>
        <nav className="hero-actions">
          <Link className="secondary" href="/categories/machinery">मशीनरी खोजें</Link>
          <Link className="secondary" href="/categories/tenders-work">काम और Tenders देखें</Link>
          <Link className="secondary" href="/categories/materials">Construction Materials</Link>
          <Link className="secondary" href="/categories/labour">Labour & Manpower</Link>
          <Link className="secondary" href="/categories/tools">Site Services</Link>
        </nav>
      </section>
      <SupervisorInvitationPanel />
      {isActiveSupervisor ? <>
        <SupervisorAssignmentPanel mode="supervisor" />
        <AssignmentChangeAuditPanel mode="supervisor" />
        <SupervisorDriverApprovalPanel />
      </> : <section className="panel">
        <div className="eyebrow">SUPERVISOR ACCOUNT</div>
        <h2>आपका अकाउंट तैयार है</h2>
        <p>आप लॉगिन कर सकते हैं और Marketplace देख सकते हैं। Supervisor की नियुक्तियाँ, साइट रिपोर्ट और Driver approval के अधिकार Owner/Contractor के निजी आमंत्रण को स्वीकार करने और उसी Sponsor की अंतिम मंज़ूरी के बाद सक्रिय होंगे।</p>
      </section>}
    </div>
    <SiteFooter />
    <MobileNavigation />
  </main>;
}
