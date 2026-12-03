# SITE SEVA — Master API Integration Register

Core Preview dashboards use the Neon/PostgreSQL backend. The following register distinguishes integrations already active from external providers that still require account-owner setup.

| Module | API / Provider category | Purpose | Status |
|---|---|---|---|
| Authentication | Mobile/password + TOTP MFA | Account sign-in, Super Admin MFA, sessions and login throttling | Active in Preview |
| Authentication | SMS OTP provider | Mobile OTP delivery and verification | Pending provider selection and credentials |
| Dealer / business verification | GSTIN format validation + Super Admin review | Contractor GST registration checks | Format validation and manual review available; automated GST portal/GSP API pending |
| File and photo storage | Neon S3-compatible Object Storage | Machine photos and report evidence | Integrated in Preview; private storage and signed server-side access |
| Maps and delivery location | Geocoding API | PIN-code, address and public landmark lookup | Pending |
| Maps and delivery location | Routing / distance matrix API | Road distance and ETA, distinct from straight-line distance | Pending |
| Smart Parts Finder | Vision-capable AI API | Image understanding and candidate part matching | Pending |
| Smart Parts Finder | OCR / image embeddings | Read stamped part numbers and similar-part search | Pending; requires authorised catalogue |
| Payments | Marketplace payment gateway | KYC, collection, split settlement, refund and reconciliation | Pending provider and legal flow |
| Notifications | In-app + Web Push | Operational and account notifications | Foundation active in Preview |
| Notifications | WhatsApp Business Platform | Dealer, contractor, supervisor and order alerts | Disabled; Meta account, approved templates, consent and Preview credentials required |
| Notifications | FCM / native push provider | Android push notifications | Pending |
| Tender Intelligence | Official tender portal feeds / permitted APIs | Tender notices, results and documents | Pending portal-by-portal terms and licences |
| Smart Fleet | GPS tracker / telematics vendor API | Live machine coordinates, ignition and device status | Pending compatible hardware/vendor |
| Smart Fleet | Fuel sensor / CAN telematics API | Calibrated fuel and engine-hour readings | Pending compatible hardware and installation |
| Driver assistance | Text-to-speech / speech API | Hindi and regional voice instructions | Pending |
| Offline Driver App | Local browser/WebView storage and sync | Save work drafts offline and sync when online | Local draft/sync foundation present; device-level tests pending |

## Integration rules

1. Keep external integrations disabled until provider, plan, credentials, permissions and pricing are confirmed.
2. Add secrets only to the SiteSeva Vercel Preview environment; never put credentials in chat, GitHub, logs or client-side code.
3. Use provider sandbox tests before enabling live traffic.
4. Never infer GST validity, payment status, road distance, machine compatibility or live fuel level without the relevant provider/device response.
5. Keep Production credentials and deployment untouched until explicit Production approval.
