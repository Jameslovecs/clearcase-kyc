# Security model

## Authentication boundary

Production identity comes from **Sites dispatch**, which authenticates the visitor and supplies `oai-authenticated-user-id` and `oai-authenticated-user-email`. The application does not implement a parallel login/session mechanism. A stable user ID is the authorization principal; normalized email binds invitations.

The Worker is intended to be reached only through Sites dispatch. **Do not deploy this API behind an arbitrary proxy that forwards user-supplied identity headers.** A different host must strip those headers and supply independently verified identity before this handler runs. `npm start` is a local Worker preview, not a standalone production authentication solution.

The development mock in the maintained Vite plugin is loopback-only and strips inbound identity headers. There is no test identity parameter, identity-switching endpoint, or production bypass in the application. Integration tests call the same handler against isolated D1/R2 with simulated platform identities; these are not live login tests.

## Tenant and role enforcement

Every protected endpoint checks sign-in and active membership, or ownership of the applicant case. Access to an unknown or unrelated organization's case returns 404, including file and export routes. R2 object keys come only from authorized database records, never directly from a browser-supplied path.

| Actor | Read | Change |
| --- | --- | --- |
| Applicant | Own profile/evidence and public application activity | Own draft or requested-information submission |
| Viewer | All cases/evidence/history in their organization | None |
| Reviewer | All organization cases | Investigate/request information on assigned cases; reopen closed cases |
| Approver | All organization cases | Decide assigned completed reviews; reopen closed cases |
| Administrator | All organization cases, team access | Invite/deactivate members, create/assign cases; review or approve if assigned, subject to separation |

Team members cannot become applicants in their own organization. The assigned reviewer and approver must be distinct. The final decision also checks the actual completed-review actor. Reassignment invalidates the current review. Approval with an unresolved concern is rejected on the server. Reopening keeps prior decision snapshots and starts a new investigation.

Applicants do not receive internal checks, review notes, internal audit events or decision rationale. The reviewing organization must communicate appropriate outcomes to them.

## Invitations and access revocation

Invitations use 256-bit random tokens, stored only as SHA-256 hashes, bound to an email and role/case, expiring after 72 hours. Acceptance is atomic, single-use and protected against concurrent redemption. Invitation links use a URL fragment; the client removes it and temporarily retains it in sessionStorage across sign-in. Raw tokens are not stored in audit records. Administrators share links themselves.

A deactivated teammate immediately fails subsequent access checks, and their outstanding invitations are revoked in the same transaction. Historical authorship is retained. In-flight requests already authorized before revocation may finish. Reinviting a deactivated teammate is an explicit administrator action.

## Evidence handling

- Maximum 8 MB per upload; the request stream is bounded even without Content-Length.
- PDF/JPEG/PNG MIME allowlist plus file signature checks. Signature checks are **not** authenticity checks, full file validation or malware detection.
- Evidence is stored in private R2 objects with random object identifiers. Only an authorized application endpoint can retrieve it.
- Downloads are attachments with `application/octet-stream`, `nosniff`, a restrictive sandbox CSP, and private/no-store cache headers.
- SHA-256, size, uploader, category and timestamp are stored. Historical files remain available; uploading a new document does not overwrite the old one.
- A losing concurrent upload removes its new object. A process interruption between R2 upload and database commit can still leave an unreferenced object; operational reconciliation is needed at scale.
- TLS is supplied by the hosting platform. Platform-managed storage protection is not application-level envelope encryption or a customer-managed key arrangement.

## Records and consistency

Case updates use an optimistic version check. State change, related evidence/decision metadata and audit event are written in one D1 batch. Stale writes return 409. Final decisions store an immutable snapshot of applicant details, checks, risk, review rationale and evidence fingerprints at that version. Review drafts also persist server-side.

Database triggers deny UPDATE/DELETE on audit, decision and evidence metadata tables. This protects records through ordinary application/database operations. It is **not** a WORM archive, cryptographic transparency log or protection against a privileged database operator who can change schema. Application users have no record-deletion endpoint.

All API responses are private/no-store. Mutations require a matching Origin and reject cross-site fetch metadata. JSON bodies are bounded. Prepared statements are used for query values. React escapes rendered content. No upload content or request body is logged. Reads/downloads are recorded separately from versioned case edits.

## Remaining production work

Before relying on this for regulated or highly sensitive customer data, the operator must address these gaps:

1. Establish approved processing purposes, legal notices, retention/deletion policy, data subject request procedures, subprocessors/data residency and contractual arrangements. Current pilot records are retained; there is no self-service deletion or automatic purge.
2. Add malware scanning/quarantine and document authenticity/identity checks as required. Use endpoint protection when opening downloaded pilot files.
3. Integrate approved screening providers if required, with provider evidence, freshness, false-positive disposition and policy-specific handling. Current checks are human-entered findings only.
4. Arrange independent security testing, incident response ownership, dependency patching, monitoring and an audited restore exercise for both D1 and R2. Case JSON exports are not a complete backup because they exclude document binaries.
5. Assess managed sign-in against required SSO/MFA, account recovery, session lifetime and access-review controls. The app does not independently enforce MFA or enterprise SSO.
6. Replace the fictional lifecycle’s illustrative policies and adapters with reviewed jurisdiction/product-specific rules and approved providers. Connect real manual evidence to that process only through an explicitly reviewed design.
7. Scale quotas, invitation abuse controls, audit retention, pagination and orphan-object reconciliation as usage grows. Current capacity checks are conservative pilot guardrails, not distributed billing limits.

Do not describe this pilot as independently verified identity, automated sanctions screening, a qualified digital signature, or regulatory certification.


## Lifecycle test-mode boundary (December 2026)

The new lifecycle schema (`lifecycle_states`, `lifecycle_events`, `lifecycle_tokens`) is separate from manual cases and real uploaded evidence. `lib/lifecycle-api.mjs` enforces organization membership, role and assignment, same-origin writes, bounded JSON, rate limits, version CAS and atomic event persistence. The shared deterministic engine never accepts caller-provided check results, customer profiles or decision snapshots. Saved-role identity comes only from trusted Sites headers. Public browser role switching is confined to local fictional rehearsal data.

Anonymous hosted test-customer access is restricted to an unexpired/unrevoked token and a predefined fictional session. Submission consumes its token atomically with the workspace transition. Tokens are 256-bit random secrets, hashed at rest. A link allows one submission and remains readable until expiration/revocation. Token hashes/IDs are not sent through customer projections. Customer-facing responses and status events exclude internal screening, risk, rationale and confidential-review fields. This bearer-link design is not real-customer identity authentication.

Test API keys expire after 30 days, can be revoked, and only access their own organization's fictional lifecycle sessions/events. They cannot use manual case/evidence APIs. Portal/API credentials are shown to authorized administrators once, must not be committed, and are capped at 200 active credentials per organization. The API does not accept real profiles or live mode. Session creation supports 24-hour idempotency keys. Bearer responses are AES-GCM encrypted using the application secret. Racing requests use the same version-CAS transaction for state, token creation and idempotency records.

The public demo is browser-local and mutable by the browser owner. Saved rehearsal event rows have append-only SQL triggers, but state is a bounded aggregate and privileged database operators are not prevented from tampering. Do not characterize it as immutable regulatory archival storage. An opt-in background job processes fictional refreshes and durable retries. HMAC signatures, timestamp checks and unique receipts are real; all receivers and email/SMS/push destinations are internal mocks. No external delivery or real account restriction occurs. Actor timestamps use the displayed demo clock; server audit rows also retain actual commit timestamps.

No tenant regional placement guarantee is made. Production requires a reviewed architecture, verified regional storage, counsel-reviewed packs, provider contracts, stronger customer authentication, reviewed policy governance, real retention/deletion, external authenticated delivery and independent security/recovery validation. The demo implements proposals, legal-hold gates, scheduler controls and isolated fictional restore checks; those do not certify live operations.

## Release 0.5 operational controls

- Video simulation never calls media devices, uploads recordings or creates a real biometric verdict. Only the assigned analyst can finish their session; failed/incomplete scenes block identity completion. Evidence and decision snapshots retain all attempts.
- Owner portals are scoped to the person, parent cycle and owner request revision. Internal screening evidence is excluded. Exceptions require staff dispositions or a fresh supplemental submission.
- Privacy corrections and partial redaction require a different authorized actor from the requester. Redaction rechecks retention/holds at execution and revokes customer credentials in the same D1 transaction. Immutable audit, historical decisions and backups are deliberately retained. It is not complete erasure.
- Restore validates the private snapshot hash and structure, then creates a separate tenant and audit atomically with source version checking. No source record is overwritten and no credentials or teammate memberships are copied. Historical policy values are preserved. Automatic approval and scheduling remain held until a different authorized teammate accepts recovery.
- Opt-in daily snapshots use actual wall-clock time and pause at ten snapshots rather than deleting retained copies. They cover fictional lifecycle state only. The existing scheduler runs on opted-in workspaces; recovery does not opt in by itself.
- The sample server SDK blocks redirects, supports cancellation and bounded retries, and keeps a stable idempotency/event ID across attempts. The browser handoff validates origin/path/fragment and receives no API key. This is not a certified mobile or embedded camera SDK.

### Operator procedure

Before a demonstration, run the test suite and inspect the scheduler heartbeat and queue. Investigate repeated retry/dead-letter failures before requeueing. For a suspect credential, revoke that key/link in Integrations and inspect the affected workspace's immutable events. For a suspect teammate, use Team & access to deactivate access; historical actions remain attributable.

Before a recovery drill, create and verify a private snapshot and note its hash. Restore to a new workspace, compare evidence/decision/event counts, invite the intended recovery reviewer, and record independent acceptance before enabling automation. Do not delete the source workspace or treat this exercise as proof of full manual-store recovery. The application signing/encryption secret protects existing idempotency responses: do not replace it casually; planned rotation needs a key-version migration and recovery rehearsal.

This procedure supports a pilot operator. It does not replace organization-approved incident response, access certification, an independent security assessment, regional hosting or live-provider acceptance.
