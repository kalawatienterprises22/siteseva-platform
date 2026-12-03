# SITE SEVA — Core Dashboards and Marketplace Scope

Scope for the Preview foundation:
- Mobile/password accounts with role-based workspaces and one account supporting multiple roles.
- Owner, Contractor, Driver, Supervisor, Supplier, Transport Provider and Company Super Admin panels.
- Machine/vehicle listing with BUY/SELL/RENT, daily/hourly rental rates, moderation and up to five photos in private Neon Object Storage.
- Approved seller photos are displayed in public category/detail pages through a same-origin media route. Unapproved listing media remains owner/admin-only.
- Owner/Contractor sponsor private Supervisor invitations; the same sponsor who owns the assignment approves or rejects the accepted invitation.
- Driver activity entries, revisions, evidence, supervisor/owner review and audit history.
- Machinery, Transport, Tenders/Work, Labour, Contractor, Materials, Tools, Spare Parts, Concrete/RMC and Engineering marketplace categories.
- Supplier product catalogue powers Materials, Tools, Spare Parts and Concrete/RMC pages; Engineering discovery uses verified worker profiles.
- Machine rental requests, assignments, work logs, monthly diesel reconciliation, payment ledger and monthly statement exports.
- In-app and Web Push notification foundation.

Security:
- Keep tenant and role scope in PostgreSQL RLS policies and enforce server-side role checks.
- Do not expose private listing photos, registration data, organization records or audit history to unrelated users.
- Keep Super Admin actions audited.
- Keep WhatsApp, SMS OTP, payment, GPS/telematics, map, AI and official tender-provider integrations disabled until their providers and credentials are approved.

Release policy:
- Preview only. Do not deploy Production without explicit user approval.
- Complete role-by-role UI tests and backup/restore verification before production release.
