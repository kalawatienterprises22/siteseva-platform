# SiteSeva Platform

Independent construction marketplace and site-operations platform.

## Preview environment in use

- GitHub branch: `launch-foundation`
- Vercel project: `siteseva-platform` (`prj_CbDcfQQfb7uvmQGUg1uc3jSjIERO`)
- Neon Preview project: `icy-term-73456502`
- Neon Preview branch: `br-winter-poetry-biewph30`
- Database: `siteseva_db`
- Runtime role: `siteseva_app`

The Preview environment is isolated from SuperPay/Paykassma, ParixBet, and the previous SiteSeva backup. Production has not been changed or promoted.

## Implemented in Preview

### Accounts and role workspaces
- Mobile/password sign-in, revocable sessions, logout, role checks, login throttling and Super Admin TOTP MFA.
- One account can hold multiple roles.
- Dedicated Owner, Contractor, Driver, Supervisor, Supplier, Transport Provider and Super Admin workspaces.
- Supervisor can self-register a base account. The SITE_SUPERVISOR role is activated only after the Owner/Contractor sponsor's private invitation is accepted and approved.
- Contractor registration requires a valid GSTIN format. GST verification status is manually reviewed by Super Admin.

### Marketplace
- Machinery and transport listings with BUY/SELL/RENT flows, listing moderation and up to five private-storage photos per listing.
- Approved listing photos are shown on public marketplace and detail pages; pending listing photos remain private.
- Rental rates are hourly or daily only.
- Tenders/work opportunities, verified labour/contractor profiles, supplier product catalogues for Materials, Tools, Spare Parts and Concrete/RMC, and Engineering profiles.
- Owner, Contractor and Transport Provider can access the relevant listing and marketplace workflows.

### Site operations and finance
- Machine assignments, owner/contractor supervisor sponsorship, driver daily activity, revisions, evidence and approval history.
- Machine meter and fuel reporting, monthly diesel reconciliation and operational summaries.
- Owner/Contractor machine payment ledger with Confirm/Dispute workflow, monthly statements, CSV export and browser Print/Save-as-PDF.
- In-app and Web Push notification foundations.

### Security foundations
- PostgreSQL RLS and least-privilege grants for core user, assignment, audit, invitation, monthly fuel, bootstrap and login-attempt data.
- Private Supervisor invitation/sponsorship records are scoped to the recipient and sponsoring Owner/Contractor.
- Approved marketplace product/listing reads are public; pending/private records remain scoped.
- Role and reference catalogues are read-only to the runtime role.

## External integrations not activated

These require account-owner setup, provider credentials, approved templates, compatible hardware, or legal/provider decisions:
- SMS OTP delivery and automated GST portal/GSP verification. Contractor GSTIN format validation and manual Super Admin review are available.
- WhatsApp Business Cloud API. Sending remains OFF; Meta account, verified number, templates, consent and Preview credentials are still required.
- Marketplace payments, split settlement, refunds and reconciliation.
- GPS/telematics, live machine tracking, calibrated fuel sensors and CAN data.
- Maps geocoding, road-distance and ETA services.
- Official tender-provider feeds, AI/OCR Smart Parts Finder and voice/TTS services.
- Legal operator name, registered postal address and monitored privacy contact for the Privacy Policy.

## Remaining launch gates

- Complete end-to-end UI testing for every role and workflow.
- Test Owner–Contractor rental requests, supervisor approval, driver report correction/approval, photo visibility, ledger CSV/PDF and monthly fuel calculations with real Preview accounts.
- Complete backup/restore verification and review retention/privacy requirements.
- Complete provider sandbox tests after the external integrations above are configured.
- Do not promote to Production or onboard real users until the launch gates are passed and the user explicitly approves Production release.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set independent SiteSeva environment values.
3. Run `npm install`, then `npm run dev`.

Never commit real secrets. Production secrets belong only in the SiteSeva Vercel project's encrypted environment variables.
