# Clearcase

KYC lifecycle management for payment and e-money teams, aligned with Ellen’s Luxembourg + Singapore workflow proposal. Includes an end-to-end fictional lifecycle demonstration and the existing private manual case-management pilot.

**Live:** [Open Clearcase](https://clearcase-kyc-james.jamesbonds520.chatgpt.site/)

**New end-to-end demo:** [Try the lifecycle](https://clearcase-kyc-james.jamesbonds520.chatgpt.site/lifecycle)

**Demo script and test API:** [Lifecycle walkthrough](docs/LIFECYCLE-DEMO.md) · **Completed / simulated / remaining:** [Proposal alignment](docs/PROPOSAL-ALIGNMENT.md)

**Manual workspace:** [Open private casework](https://clearcase-kyc-james.jamesbonds520.chatgpt.site/workspace) · **Earlier demo:** [/demo/](https://clearcase-kyc-james.jamesbonds520.chatgpt.site/demo/)

The secure workspace uses ChatGPT-managed sign-in, a server-side database and private file storage. The public fictional demo is browser-local; saved team rehearsals persist on the backend. No identity/screening provider or paid verification API is enabled.

## Demonstrate Ellen’s core flow

Open **Policies & rules**, sign a test policy, then start a customer journey. Try clean automatic approval, a screening exception with separate sign-off, missing-evidence requests, enhanced due diligence and provider recovery. Trigger a profile or screening change after approval to rehearse refresh, restrictions and retained history. All provider results, rules, identities and decisions in this experience are explicitly fictional.

For cross-device testing, sign in, create a team workspace, then open its **Lifecycle rehearsal**. Saved team roles are enforced on the server; customer links and scoped test API keys work against that workspace. See the [complete presentation script and scope](docs/LIFECYCLE-DEMO.md).

Release **0.5** adds attended-video rehearsal with failed/retried sessions, merchant-owner exceptions, prepared access responses, independent profile corrections, partial working-record redaction, daily private snapshots and recovery into a new isolated workspace. The server SDK now includes bounded retries, timeouts, cancellation, pagination and decision polling, with a trusted-origin browser handoff. Start from **Try video review** or **Try owner verification** on the overview. No paid service, camera, microphone or real verification provider is used.

## Start using the manual case workspace

Use three distinct sign-in accounts for a full trial: an administrator/reviewer, an approver, and an applicant. Start with fictional documents until your organization has assessed the [pilot limitations](docs/SECURITY.md#remaining-production-work).

1. **Administrator:** Sign in, create your organization, open **Team & access**, and invite an approver. You can act as reviewer, or invite a separate reviewer. Share each invitation link privately; no email is sent automatically.
2. **Teammate:** Open the link, sign in with the exact invited email, and accept. Invitations expire in 72 hours and work once.
3. **Administrator:** Create a case with the applicant's email. Share the applicant link. In **Case & evidence → Manage assignments**, select different people as reviewer and approver.
4. **Applicant:** Accept the invitation, save applicant details, upload identity/address evidence (plus ownership evidence for a company or fund), and select **Submit for review**.
5. **Reviewer:** Open **Review & decision**. Investigate using your organization's approved sources. Record the source, date, evidence and rationale for all four checks. Save a draft to continue later, request missing information, or complete the review.
6. **Approver:** Read the evidence and review. Approve, reject with a reason, or return it to the reviewer. Unresolved concerns block approval. The reviewer cannot approve the same case.
7. **Team:** Open the case link on another device and sign in. Evidence, decisions and history load from the server. An administrator, reviewer or approver can reopen a closed case with a reason; earlier decisions and their evidence snapshots remain available. Viewers have read-only access.

Files download as attachments through an authenticated endpoint. **Export record** downloads a JSON record including profile, evidence fingerprints, review/decision snapshots and history. It does not bundle the document binaries; download those separately.

## Run locally

Requires Node.js **22.13+**, npm and a platform supported by Cloudflare workerd. No external provider accounts are needed. The setup helper creates ignored local signing/encryption keys for the operations processor and idempotent API.

```sh
git clone https://github.com/Jameslovecs/clearcase-kyc.git
cd clearcase-kyc
npm run install:ci
npm run setup:local
npm run build
npm run db:migrate:local
npm run dev -- --port 4173
```

Open **http://127.0.0.1:4173/**. Local sign-in uses the starter's development-only `seedy@sites.test` identity. The maintained Vite plugin strips incoming identity headers before applying that loopback-only identity. It is absent from production builds. Do not expose a development server to the internet.

For fictional browser fixtures, stop the development server, run `npm run seed:local`, then start it again. The script prints applicant/reviewer/approver test case paths. It writes **only local Miniflare storage**, has no remote mode, and is not imported by the app. The single local sign-in identity has different roles on different fixture cases; automated integration tests use separate simulated identities for the full same-case lifecycle.

Local state lives in `.wrangler/` and is ignored by Git. `db:migrate:local` tracks applied migrations and is safe to rerun. To validate migrations in disposable storage:

```sh
CLEARCASE_LOCAL_STATE=.wrangler/migration-check npm run db:migrate:local
```

Do not apply the initial migration over an existing database created manually without the local ledger. Use a new disposable state directory, or inspect and reconcile its already-applied migration names first.

## Verify

```sh
npm run check
npm run build
npm audit --omit=dev
```

`check` runs the original demo tests, verification-demo tests, integration tests against actual local D1/R2 emulation, and TypeScript checks. See [validation coverage and limits](docs/VALIDATION.md).

## Project map

- `app/lifecycle/`, `app/onboarding/` — new lifecycle interface and hosted fictional customer flow
- `lib/lifecycle.mjs`, `lib/lifecycle-api.mjs` — shared deterministic test engine, tenant-scoped persistence, customer links and test API
- `app/` — public entry, retained manual workspace, sign-in links, privacy/pilot notice and API routing
- `lib/kyc-api.mjs` — server authorization, workflow, bounded uploads, private downloads, invitations and audit records
- `db/schema.ts`, `drizzle/` — schema, versioned SQL migrations, immutable-record triggers
- `public/demo/` — original sandbox and independent fictional Verification tab
- `tests/` — demo tests, backend integration tests and a harmless image fixture
- `scripts/migrate-local.mjs`, `scripts/seed-local-pilot.mjs` — local setup helpers
- `.openai/hosting.json` — existing Sites project and logical D1/R2 bindings
- [Deployment and operations](docs/DEPLOYMENT.md) · [Security and remaining work](docs/SECURITY.md)

## Cost and capacity

No paid service was enabled for this release. Hosting uses the existing Sites project; no external screening service is called. Test lifecycle limits: 100 fictional customers and 4,000 events per workspace; 200 unexpired/unrevoked portal/API credentials; 60 writes/minute per user or test credential. Current manual pilot capacity guards: three created workspaces per account; 100 cases, 25 active teammates and 100 MB of evidence per workspace; 20 files per case; 8 MB per file; 60 authenticated write requests per minute per user. These are application guardrails, not a promise of unlimited hosting or a billing cap. Review platform quotas before expanding usage; enabling paid services requires owner approval.

## Scope

The new lifecycle is a functional **test-mode product rehearsal**, not live automated KYC. It includes versioned illustrative policies, deterministic risk, simulated adapters, saved test cases, hosted fictional customer links, an idempotent test API, linked owner journeys, policy-change governance, cited memos, privacy workflows, private recovery checks and opt-in scheduled processing of fictional workspaces. No live verification, external notifications, regional legal certification or real monitoring feeds are claimed.

The retained secure casework is a functional **manual-review pilot**, not an automated identity-verification service or a certification of regulatory compliance. Real automated screening, malware scanning, actual retention/deletion, external notifications and independently verified full-store recovery/security remain future work. The new lifecycle rehearses policy, review, retention and scheduling independently of the manual data model. The in-app [privacy and pilot notice](https://clearcase-kyc-james.jamesbonds520.chatgpt.site/privacy) explains the current data handling.

## Existing demo compatibility

The original application sandbox and Verification sessions retain their storage keys (`clearcase.demo.v1`, `clearcase.verification.v1`) and data models. They are now at `/demo/index.html` on the same origin, so existing browser-local records remain available. They do not enter the secure workspace. Verification offers clear, name-match/manual-review, and missing-evidence scenarios; all data, checks and conclusions are fictional.
