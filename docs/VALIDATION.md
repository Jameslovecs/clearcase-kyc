# Validation record

## Readiness release 0.5 · December 8, 2026

**92 automated tests pass**: 60 unit/state/SDK tests and 32 Miniflare D1/R2 integration tests. TypeScript validation passes and the runtime dependency audit reports zero known vulnerabilities. No schema migration or dependency was added.

New checks cover explicit video consent, fixed scenario outcomes, incomplete/failed attempts, assigned operators, safe interruption after reassignment, retained evidence and separate approval; safe access packages, independent correction, retention rechecks, partial redaction and atomic link revocation; owner exceptions and request-revision scoping; recovery corruption rejection, tenant isolation, absence of inherited credentials/memberships, source preservation, independent acceptance and unchanged historical policies; daily backup deduplication/capacity; and bounded SDK retries, cancellation, timeouts, pagination, redirect protection and trusted-origin handoff.

Actual in-app browser checks on the local application:

- Luxembourg video consent, an interrupted attempt followed by a clear retry, four-observation checklist, analyst completion and independent MLRO approval.
- Access request review, preparation and a real downloaded JSON response. The downloaded file was inspected for allowed fields and absence of internal findings. Correction is disabled for its requester; switching to another fictional authorized actor applies it and reopens review.
- Saved workspace daily-snapshot opt-in and processor freshness, a new private snapshot containing two customers/six evidence records/two decisions, restore verification, and restoration to a separate usable workspace. The new workspace shows the recovery hold and blocks self-acceptance.
- The original manual root case link still opens its two private files, retained nine-event history, existing applicant and distinct reviewer/approver assignments.

The browser used one local development account for saved-workspace checks. Separate real principals and unauthorized organizations are exercised through the actual server handler in isolated D1/R2 integration tests. No live multi-account OAuth/device acceptance, paid provider, real video capture, full erasure, legal correctness, regional residency, external delivery, independent penetration test or complete manual-store disaster recovery was verified. Partial redaction is tested with disposable automated fixtures, not by deleting user records in the browser.

The production build, public publication and GitHub CI succeeded. Live acceptance outcomes are recorded at the end of this document.

## Operational release 0.4 · December 8, 2026

**72 automated tests pass** (46 unit/state-machine tests and 26 Miniflare D1/R2 integration tests), along with TypeScript validation and the production build. The runtime dependency audit reports zero known vulnerabilities. Migration 0004 applied additively to the existing local database; earlier case data remains readable.

New tests cover:

- ownership multiplication and multiple-path aggregation, control-person requirements, invalid cycles/percentages, linked-person gates and scoped owner portals;
- separate policy proposal/approval, scheduled activation, retained historical snapshots and prevention of direct amendment bypass;
- pre-due refresh, deduplicated reminders, restrictive states, provider retry exhaustion/recovery, suppression and stale-message cancellation;
- actual HMAC verification, tampering, wrong keys, timestamp expiry, encrypted response round-trips, retry/dead-letter behavior and durable deduplicated receipts;
- concurrent idempotent API sessions, conflicting payloads, stale portal scopes, tenant isolation, monitoring event deduplication and cursor pagination;
- private snapshot authorization, SHA-256 corruption detection, isolated reconstruction, retention/legal-hold gates and cited assistant refusal behavior;
- scheduler credential enforcement and opt-in isolation from other workspaces and manual records.

The actual in-app browser verified the local product:

1. Merchant onboarding in French, correct 36%/40%/24% ownership, pending checks preventing approval, three separate owner journeys and final approval.
2. A failed delivery followed by a five-minute advance and successful signed mock receipt.
3. Proposal self-approval disabled, another demo actor approving, and a new active policy version.
4. Source-backed rule explanation and persisted evidence/rule-cited case memo.
5. Saved-team queue processing, private R2 snapshot creation and successful isolated restore verification.
6. Test API key and playground, repeated session creation with the same request ID, separate hosted customer tab, progress surviving reload, submission and API status changing to Active.
7. Existing manual workspace, old root case links, private evidence metadata, separate assignments and retained review audit history.

The local saved workspace uses one development identity. Distinct-user authorization is tested against the real handler in isolated storage; a live multi-account/device OAuth acceptance test remains outstanding. The hidden local tab remained at 1280 pixels during its attempted resize. The published user-facing tab was subsequently verified at 390 pixels: document width matched viewport width and the operations cards fit without page-level horizontal overflow. The normal viewport was restored.

Live publication, CI and scheduled-run outcomes are recorded below. No external provider, legal rule correctness, external delivery, residency guarantee, enterprise MFA or full-store disaster-recovery objective is certified by these tests.

## Lifecycle release · December 8, 2026

The Ellen-aligned lifecycle release passes **53 automated tests**, TypeScript validation and a production build. `npm audit --omit=dev --audit-level=high` reports zero known runtime dependency vulnerabilities.

New coverage adds 20 deterministic lifecycle tests and 8 real Miniflare D1/R2 integration tests to the 25 existing tests. It covers both jurisdictions, identity alternatives, policy weights and versions, automatic versus human approval, EDD, source-of-funds requests, saved investigation drafts, provider outages, confidential holds, customer-safe projections, refresh restrictions, stable event IDs, hosted token expiry/replay/revocation, real role authorization, tenant isolation, stale writes, simultaneous submissions, test API scoping, and append-only server audit records.

The actual in-app browser was used to verify:

- Public test-policy sign-off, clean onboarding and automatic approval, including evidence and risk explanation.
- A screening exception through assignment, false-positive resolution, analyst completion, separate MLRO sign-off and retained history.
- A profile-change event, 30-day demo-clock advance, Limited status, reminder outbox and customer refresh back to Active.
- The non-Singpass identity fallback, saved investigation draft, missing-evidence request, synthetic customer resubmission and separate approval.
- A saved team workspace policy, persisted customer session, single-use hosted customer link, successful hosted submission, then reopening the staff view with the approved record intact.
- The existing manual workspace still opens its earlier cases and links to the new lifecycle.
- Desktop (1280px) and mobile (390px) overview widths were checked without page-level horizontal overflow. Mobile navigation includes saved workspaces and manual casework.

Local saved-workspace browser testing uses the platform’s development identity. Distinct same-case reviewer/approver identities are covered by integration tests, not by signing into multiple live external accounts. Public demo role switches are explicitly fictional. A real hosted multi-account OAuth journey, physical-device persistence, real verification data, regulatory correctness, third-party deliveries and regional residency remain unverified. Publication and live public smoke-check outcomes are reported in the release conversation.

The local database already contained migrations 0000–0002 without a migration ledger. Existing tables, append-only triggers and invitation nonce were inspected before recording those applied migration names. Only the new additive 0003 schema was then applied; existing case data was retained. Hosted migrations use Sites’ separate migration mechanism.

## Earlier manual-workspace release

Release: secure shared-workspace pilot, December 2, 2026.

## Automated checks

`npm run check` runs 25 tests plus TypeScript validation:

- 5 original application model tests: lifecycle, illegal transitions, input validation, immutable transitions, CSV formula protection.
- 8 standalone Verification demo tests: clear/manual-review/missing-evidence fixtures, explicit decisions, evidence inspection, persistence and compatibility.
- 12 backend integration tests using real local Miniflare D1 and R2 bindings: full separate-actor lifecycle; cross-tenant read/list/file/export/write denial; invitation email/expiry/revocation/replay; information requests and applicant privacy; role/CSRF/content/stale-write guards; append-only triggers; simultaneous invitation acceptance; simultaneous uploads and object cleanup; reassignment invalidation; applicant/staff separation; saved investigation drafts; and revocation of outstanding invitations when a member is deactivated.

Backend identities are simulated **at the platform identity boundary**. No test bypass is exposed by the production app. Tests use fictional people/documents only.

Fresh local migrations were applied to a disposable state directory and rerun successfully, confirming the local setup helper's ledger works. The production build passed, and `npm audit --omit=dev` reported zero known vulnerabilities after updating the starter dependencies and removing unused UI packages.

## Browser validation

The actual ChatGPT in-app browser was used against the local application:

- Managed local sign-in; organization creation; applicant case and email-bound invitation creation.
- Applicant details, consent, actual file-picker upload of a harmless test PNG in identity/address categories, and successful submission.
- Assigned reviewer form completion and handoff to a separate approver.
- Separate-approver decision form, decision snapshot, reopening, and retained audit history.
- Fresh page loads retain server records. Desktop (1280px) and mobile (390px) layouts were inspected; the mobile applicant page had no page-level horizontal overflow.
- The original demo and standalone Verification page load at their new `/demo/index.html` path; simulated checks still run.

The local browser's maintained development sign-in has one identity. Fictional test cases grant it different roles across cases; the automated tests cover the full lifecycle with distinct identities on the **same** case. This is not proof of a real external multi-account OAuth journey.

## Hosted checks

The server-backed release was published successfully at the existing public HTTPS URL. The public GitHub repository contains the source and setup documentation. [GitHub CI run 46980778830](https://github.com/Jameslovecs/clearcase-kyc/actions/runs/46980778830) passed all tests, TypeScript checks, production build and the runtime dependency audit for application commit `91ee7df5c675b4baee3fcfa3bd162c41407a6d37`.

- The live homepage and fictional Verification demo were opened successfully in the actual in-app browser without sign-in.
- `/api/session` returns `user: null` for an anonymous visitor. Supplying forged `oai-authenticated-user-*` headers still returns `user: null`; the protected `/api/workspaces` endpoint returns 401. Private/no-store and nosniff response headers were confirmed.
- The live Sites D1 overview confirms all eight application tables exist: organizations, memberships, cases, invitations, evidence, audit, decisions and rate_limits.
- Hosted sign-in reaches the normal OpenAI authentication page. The testing browser has no authenticated OpenAI/Google session. The post-login hosted write/upload/download journey and real external-account/cross-device journey remain **unverified until an operator signs in**. Local tests are not represented as that evidence.
- The first automated HTTP probe using Python's default user agent was blocked by the hosting edge (403/1010). Ordinary curl and the actual browser reached the application successfully; that edge response was not an application authorization test.

## Not verified by this release

Independent penetration testing, a real applicant's identity, live sanctions/PEP screening, malware scanning, regulatory policy correctness, actual concurrent employees on separate physical devices, disaster recovery, and production load/capacity. No claim of regulatory certification or tamper-proof infrastructure is made.

## Published lifecycle smoke check

Application commit `5790ac2d49c3e05f3ac17bcb113c2d9664d40a40` was published as Sites version 4 on December 8, 2026 at the unchanged HTTPS origin. [GitHub CI run 48133679221](https://github.com/Jameslovecs/clearcase-kyc/actions/runs/48133679221) completed successfully, including all 53 tests, TypeScript, the production build and runtime dependency audit.

The actual browser opened the new live homepage and completed a no-login Singapore test-policy → fictional customer → synthetic evidence/consent → automatic approval → audit snapshot journey. The live endpoint checks returned anonymous `user: null`; a saved workspace, customer portal and test-events API returned 401 without their required credentials. Supplying forged platform identity headers still produced `user: null`. Private/no-store response headers were present.

This confirms the published public flow and access boundary, not a live authenticated multi-account workflow. Saved hosted sessions were exercised locally against D1; a full real-account hosted sign-in/teammate/customer-link acceptance test remains outstanding. No live provider, regional residence, regulator interpretation, external delivery or real identity was verified.


## Published operational release 0.4

Published Sites version **5** from application commit `db6299b45ef73222085319102453b03bab0e6d16`. Deployment completed successfully with secret environment revision 1; the existing public HTTPS origin is unchanged. All 15 expected application tables are present, including migration 0004 additions.

- [Application CI passed](https://github.com/Jameslovecs/clearcase-kyc/actions/runs/48142395234): 72 tests, typecheck, production build and runtime dependency audit.
- [Scheduled processor acceptance run passed](https://github.com/Jameslovecs/clearcase-kyc/actions/runs/48142513702). GitHub obtained the repository secret and called the deployed endpoint independently of the authoring session. The live D1 heartbeat recorded zero failures and zero opted-in workspaces; existing workspaces were not automatically enrolled. Processing of enrolled fictional cases is verified in integration tests and local saved-workspace browser checks, not claimed as a completed live customer-job run.
- The actual live browser completed a new fictional Singapore onboarding to Active and processed its signed internal mock receipt. Proposal coverage is visible in the published navigation.
- The published small-screen layout was inspected at 390 × 844 CSS pixels with no page-level horizontal overflow on Operations & recovery. This is browser emulation, not a physical-device acceptance test.
- The public entry and OpenAPI contract return 200. Anonymous session identity is null, including when forged identity headers are supplied. Workspace, portal, events and scheduler requests without their required credentials are rejected. Protected API responses retain private/no-store cache headers.

Still unverified: live authenticated multi-account/device workflows, real providers and external delivery, legal correctness, regional residence, enterprise authentication controls, independent penetration testing and full-store disaster recovery. These are explicitly listed in the proposal comparison and product coverage screen.


## Release 0.5 publication and live acceptance · December 8, 2026

- Published Site version **6** from application commit `29089479eed6c5663e97a5fafcefd7bee123173d` at **12:13 PM America/Los_Angeles**. The existing public URL remains https://clearcase-kyc-james.jamesbonds520.chatgpt.site/.
- Native deployment `appgdep_6b1864d067dc8191bde93f0d5081e57a` succeeded using the existing environment revision 1. No secrets were changed and no paid service was enabled.
- [GitHub CI](https://github.com/Jameslovecs/clearcase-kyc/actions/runs/48151124855) passed dependency installation, all 92 tests, TypeScript validation, production build and runtime dependency audit. Source and packaged deployment scans found no configured local secret values or credential patterns.
- The actual published browser flow completed a merchant case end to end: company submission; a Taylor screening exception with internal evidence inspection and analyst disposition; Riley missing specimen plus supplemental submission; Casey control-person verification; analyst review; separate MLRO approval; and retained audit/decision history. The final company status was Active.
- The live audit view at **390 × 844 CSS pixels** had a 390-pixel document width and 358-pixel cards, with no page-level horizontal overflow. The temporary viewport override was reset. This is browser emulation, not a physical-device test.
- Live root and OpenAPI returned HTTP 200 with API version 0.5.0. Anonymous and forged identity-header session requests remained unauthenticated. Anonymous saved-workspace access returned HTTP 401.
- [Scheduled processor dispatch](https://github.com/Jameslovecs/clearcase-kyc/actions/runs/48151879957) passed against the updated live worker. Daily snapshots and their capacity behavior are verified in local D1/R2 integration tests; a live authenticated opt-in backup/restore drill is not claimed.

The final published browser tab is left on Overview. Local test records were preserved, including the new isolated recovery workspace. The owned local development server was stopped. The production site remains live.
