# Validation record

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
