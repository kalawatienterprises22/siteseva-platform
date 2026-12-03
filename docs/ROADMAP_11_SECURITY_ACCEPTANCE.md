# Roadmap 11 — Security, Roles and End-to-End Acceptance

## Implemented in Preview

- One account may hold multiple approved roles; dashboard routing reads current database roles, not a client-supplied role.
- Super Admin has a separate portal and requires TOTP MFA; common login cannot enter the Super Admin portal.
- Sessions use random opaque tokens; only token hashes are stored. Session lookups check expiry, revocation and active user status.
- Login throttling and account lockout use database-side counters and narrow SECURITY DEFINER helpers.
- CSP nonce, restrictive content policy, no-store responses and same-origin checks are applied to protected write workflows.
- Organization membership and role grants are read-only to their subject. Only Super Admin or approved SECURITY DEFINER workflows can create/change them.
- User account status and security fields cannot be modified by the user through direct runtime table access. Failed-login counters use guarded functions.
- Supervisor invitations are private, expire, and require the same sponsoring Owner/Contractor to approve or reject.
- Assignment, report revision, evidence and administrative actions have scoped RLS/audit controls.
- Private photos/evidence are not readable by unrelated users; approved marketplace media has a public read path.

## Database acceptance checks

Run against the isolated Preview database only:

1. app_users, app_org_memberships and app_user_roles have RLS and FORCE RLS enabled.
2. siteseva_app with no user context sees no private user, membership or role rows.
3. With a normal user's app.user_id, SELECT sees only that user's own profile, memberships and roles.
4. A normal user cannot INSERT, UPDATE or DELETE rows in app_org_memberships or app_user_roles.
5. A normal user cannot change app_users.status, password_hash, mfa_enabled or MFA secret fields.
6. app_record_auth_failure and app_reset_auth_failures reject a different user ID and work only for the current user (or Super Admin context).
7. Super Admin context can perform existing role, membership and user-status management workflows.
8. Registration and approved sponsorship functions can create their narrowly scoped account/role records.
9. Audit rows remain append-only; unrelated users cannot read audit history.
10. siteseva_app cannot directly read login-attempt fingerprints or bootstrap secrets.

## Role-by-role UI acceptance

- Visitor: public approved listings only; no private seller or account details.
- Machine Owner: own listings, rental decisions, assignments, evidence and reports only.
- Contractor: active organization scope only; GST state visible; no unrelated organization data.
- Supervisor: only accepted/approved assignments; own assigned-site work and report review.
- Driver/Operator: only active assigned machine; submit daily readings, fuel, work and evidence; cannot approve own report.
- Supplier: own product submissions; public sees approved products only.
- Transport Provider: own transport listings and photos only.
- Staff: delegated workspace only; no Super Admin access.
- Super Admin: separate MFA-protected entry, moderation, user/role controls and audited actions.

## E2E cases to run with real Preview accounts

- Login/logout, expired session, revoked session, inactive user and wrong portal.
- Login throttling, temporary lockout and successful reset after valid login.
- Cross-user and cross-organization read/write denial for every role.
- Role grant/revoke, multiple roles on one account, and dashboard routing after role changes.
- Supervisor invitation expiry, wrong recipient, duplicate accept, sponsor-only approve/reject.
- Rental request, owner decision, assignment creation, driver submission, supervisor correction/review.
- Evidence upload, private access denial and approved public photo display.
- CSV export formula safety, month filtering and Print/Save-as-PDF.
- Push notification preference and delivery behavior.

## Explicitly not claimed as complete

Authenticated browser E2E tests and backup/restore drills require real Preview user sessions and a controlled test dataset. External SMS OTP, WhatsApp Business, automated GST API, payment, GPS/telematics, maps, tender feeds and AI/OCR remain provider/credential-dependent. Do not enable them with placeholder credentials.
