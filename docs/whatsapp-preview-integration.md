# SITE SEVA WhatsApp Assignment & Approval — Preview Integration

Status: DESIGN READY / PROVIDER SETUP PENDING  
Scope: `launch-foundation` Preview only. No Production changes and no messages are sent by this document.

## 1. Launch-critical journeys

1. Contractor requests a machine and the owner accepts it. The resulting active assignment identifies the contractor, owner, machine, project/site, and assigned supervisor.
2. Only the supervisor assigned to that project/site receives the assignment message.
3. The supervisor can open a signed, short-lived HTTPS link and review the full assignment in SITE SEVA. The WhatsApp message itself must not expose private machine, driver, or payment data.
4. The supervisor accepts or rejects the assignment. Rejection requires a reason. The in-app workflow remains the source of truth; WhatsApp replies are not trusted as identity proof.
5. For each submitted driver daily report, the assigned supervisor receives a report-approval notification and a secure review link.
6. The supervisor can Approve, Request Correction, or Reject. Correction/rejection requires a reason. The driver is notified and submits a new version; the original report and every decision remain immutable in the audit history.
7. After approval, send one confirmation/thank-you message and optional feedback prompt. Deduplicate by business event and template.

## 2. Provider boundary and fail-closed behaviour

Use Meta WhatsApp Business Platform Cloud API only. Do not use unofficial WhatsApp Web automation.

Sending remains OFF until all of these are configured and verified in the Preview environment:
- `WHATSAPP_ENABLED=true` (explicit feature switch; default false)
- `WHATSAPP_ACCESS_TOKEN` (encrypted/sensitive)
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_BUSINESS_ACCOUNT_ID`
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (encrypted/sensitive)
- `WHATSAPP_APP_SECRET` (encrypted/sensitive; used for webhook signature verification)
- `WHATSAPP_GRAPH_API_VERSION` (pin a currently supported Graph API version)
- Approved Meta message templates and matching language/locale names
- Recorded opt-in/consent for each recipient and verified E.164 phone number

Never paste tokens or secrets into chat, GitHub, logs, client-side code, or screenshots. Add secrets directly to the Vercel Preview environment only. Do not add any WhatsApp variables to Production.

When the switch is absent/false or configuration is incomplete, the dispatcher must not call Meta. Keep the notification in a visible provider-pending/disabled state and retain the in-app notification.

## 3. Message template drafts for Meta approval

Use approved UTILITY templates for operational updates. Final names and wording must match the templates approved in the Meta Business Manager.

### supervisor_assignment_request (Hindi)
SITE SEVA: नमस्ते {{1}}, आपको {{2}} साइट पर {{3}} मशीन की जिम्मेदारी के लिए असाइनमेंट अनुरोध मिला है। विवरण और निर्णय के लिए सुरक्षित लिंक खोलें: {{4}}। यदि यह संदेश गलती से आया है, तो इसे अनदेखा करें।

### supervisor_assignment_request (English)
SITE SEVA: Hello {{1}}, you have an assignment request for machine {{3}} at {{2}}. Review the details and respond securely here: {{4}}. If this was sent in error, please ignore it.

### daily_report_approval (Hindi)
SITE SEVA: {{1}} साइट की {{2}} तारीख की मशीन डेली रिपोर्ट समीक्षा के लिए तैयार है। घंटे: {{3}}। विवरण देखकर Approve या Correction Request करने के लिए सुरक्षित लिंक खोलें: {{4}}।

### daily_report_approval (English)
SITE SEVA: The machine daily report for {{1}} on {{2}} is ready for review. Recorded hours: {{3}}. Open the secure link to review and approve or request a correction: {{4}}.

### report_decision_driver (Hindi)
SITE SEVA: आपकी {{1}} तारीख की डेली रिपोर्ट पर अपडेट है: {{2}}। यदि सुधार मांगा गया है, तो कारण और सुरक्षित संशोधन लिंक यहां देखें: {{3}}।

### report_approved_confirmation (Hindi)
SITE SEVA: {{1}} तारीख की आपकी डेली रिपोर्ट Supervisor द्वारा मंजूर कर दी गई है। धन्यवाद। अपनी रिपोर्ट और स्थिति SITE SEVA में देखें: {{2}}।

Do not include phone numbers, identity documents, exact GPS coordinates, private contract terms, or full report contents in template parameters. Put detailed information behind authenticated/short-lived links.

## 4. Required durable data model before live sending

Create a separate WhatsApp delivery ledger rather than overloading the current Web Push outbox:
- `whatsapp_message_outbox`: event_key (unique), recipient_user_id, destination_phone_e164, template_name, locale, template_parameters JSONB, related_entity_type/id, status (PENDING/PROCESSING/SENT/DELIVERED/READ/FAILED/SKIPPED), attempts, next_attempt_at, provider_message_id, last_error_code, timestamps.
- `whatsapp_delivery_events`: provider_message_id, event_type, event_timestamp, sanitized_payload, received_at; unique provider event key for webhook idempotency.
- `whatsapp_consents`: user_id, phone_e164, consent_status, purpose, source, consented_at, revoked_at, policy_version; append-only history.
- `whatsapp_template_registry`: template_name, locale, meta_status, category, approved_at, provider_template_id, active flag.

All tables require RLS enabled and forced, least-privilege grants, server-only access, retention rules, and audit events. Never store access tokens in these tables.

## 5. Delivery and webhook rules

- Create an outbox row in the same DB transaction as the business event; unique event_key prevents duplicate sends.
- A worker claims rows with `FOR UPDATE SKIP LOCKED`, uses bounded batches, and applies exponential backoff with jitter.
- Persist Meta's `wamid` response as provider_message_id. A successful API response means accepted by Meta, not delivered.
- Verify every webhook POST using HMAC-SHA256 over the raw request body and `WHATSAPP_APP_SECRET`; reject invalid signatures.
- Verify GET webhook challenge using the configured verify token.
- Process delivery/read/failure status events idempotently; never trust a WhatsApp inbound text reply as an approval.
- Do not retry permanent recipient/template/permission errors indefinitely. Surface them to the Super Admin health view.
- Respect opt-out and consent revocation immediately. Provide a clear STOP/opt-out path and do not message opted-out users.
- Redact phone numbers and message parameters from application logs.

## 6. Acceptance tests before enabling the provider

1. Missing config or `WHATSAPP_ENABLED` false => zero outbound HTTP requests to Meta.
2. No consent / revoked consent => message skipped.
3. Duplicate business event => one outbox row and at most one send attempt per event key.
4. Wrong recipient/role/site assignment => no message enqueue.
5. Supervisor sees only requests for assignments explicitly assigned to them.
6. Expired/invalid review link => no action; user must authenticate.
7. Driver cannot approve their own report; supervisor cannot edit the driver's original submission.
8. Correction request requires a reason and creates a new report version; prior versions remain.
9. Invalid webhook signature => 401/403 and no DB state change.
10. Duplicate webhook delivery event => no duplicate status transition.
11. Provider 429/5xx => bounded retry; permanent 4xx => terminal failure with alert.
12. Test messages only to a company-controlled test number after explicit consent and approval.

## 7. Setup still needed from the account owner

- Confirm access to a Meta Business Portfolio and a WhatsApp Business Account.
- Add/verify the business phone number and display name in Meta.
- Complete Meta business verification if requested.
- Create and submit the utility templates above for approval.
- Configure the webhook callback URL and subscribe to `messages` webhook events.
- Add the Preview-only credentials securely in Vercel. Never send secrets in chat.
- Confirm the company-controlled test number and consent before the first test message.

## 8. Current integration boundary

The current SITE SEVA notification dispatcher supports IN_APP and WEB_PUSH. It does not send WhatsApp messages. This design intentionally does not alter that dispatcher or enable external messaging. WhatsApp is a separate provider channel and must be implemented behind the fail-closed switch after the Meta account, approved templates, consent, schema, webhook, and tests are ready.
