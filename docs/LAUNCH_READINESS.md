# SITE SEVA — Preview Launch Readiness

## Verified by implementation / database inspection

- Preview target is the isolated `siteseva-platform` project on `launch-foundation`.
- Preview database is `icy-term-73456502 / br-winter-poetry-biewph30 / siteseva_db`.
- Current Next.js Preview builds have compiled, passed type checking and reached Vercel READY. ESLint currently reports non-blocking hook-dependency and image-element warnings.
- Machine photo flow was user-tested earlier: upload, thumbnail, full-size view, persistence after refresh and up to five photos.
- Database RLS/privilege checks were run for Supervisor invitations/sponsorship, assignment audit history, monthly fuel rows, bootstrap secrets, login-attempt data, organization records and reference catalogues.
- Supplier product public-read policy was checked under the application runtime role.
- CSV/PDF ledger query was validated with EXPLAIN; real Owner/Contractor ledger tests remain pending.

## Role-by-role test pass still required

1. Public visitor: browse approved machinery, transport, tenders, labour, supplier products and engineering profiles.
2. Owner: create/edit machine listing, upload up to five photos, approve/reject rental requests, sponsor Supervisor, view reports and ledger.
3. Contractor: GST status, marketplace search, request a machine, accept assignment flow, sponsor Supervisor, monthly statement and ledger.
4. Supervisor: self-registration, invitation acceptance, sponsor approval, assigned site dashboard, driver report review and correction decisions.
5. Driver: assigned machine only, daily meter/fuel/work entry, evidence photos, offline draft and sync.
6. Supplier: submit product, Super Admin moderation, approved Materials/Tools/Spares/Concrete listing visibility.
7. Transport Provider: create vehicle listing, upload photos and view own transport listings.
8. Super Admin: registration review, GST verification status, listing/product moderation, user/role management, assignment review and audit history.
9. Security: cross-user access denial, expired invitation, duplicate submission, session revocation, CSRF/origin checks and role boundaries.
10. Exports: CSV encoding, spreadsheet formula safety, month filtering, Confirm/Dispute totals and Print/Save-as-PDF.

## External launch blockers

- SMS OTP provider and automated GSTIN verification API.
- Meta WhatsApp Business account, approved utility templates, recipient consent and Preview-only credentials.
- Payment gateway and legal settlement/refund flow.
- GPS/telematics/fuel hardware, maps/routing, official tender feeds and AI/OCR provider.
- Privacy Policy operator legal name, registered address and monitored privacy email/contact.
- Backup/restore drill and retention review.

## Release boundary

This checklist is for Preview only. Production is not deployed or modified. Do not promote Production without explicit approval after the role-by-role tests and external launch gates are complete.


## Roadmap 11 — Security and role hardening

- Security acceptance specification: docs/ROADMAP_11_SECURITY_ACCEPTANCE.md.
- Preview database role and organization mutation policies are hardened: normal users can read only their own role/membership rows and cannot mutate them; account security fields are Super Admin-only.
- Failed-login counter changes are routed through guarded SECURITY DEFINER functions.
- Database-level checks are complete after migration 049; authenticated browser E2E and backup/restore drill remain explicit test gates.
