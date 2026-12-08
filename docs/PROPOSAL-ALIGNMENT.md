# Luxembourg + Singapore proposal: implementation and remaining work

Release 0.4 · December 8, 2026

The product is ready for an end-to-end **fictional operational rehearsal**. It is not approved for live regulated onboarding. Functional server controls are distinguished from simulated external results below.

The original manual workspace remains available at `/workspace`, with authenticated applicants, private uploads, separate reviewer/approver assignments and retained audit history. The new `/lifecycle` experience follows the fintech proposal and accepts fictional scenarios only. These data models remain separate: real manual evidence is not silently fed into the automated simulation.

| Phase | Proposal requirement | Status | Delivered / remaining reason |
| --- | --- | --- | --- |
| MVP | Staff workflow & collaboration | Implemented | Saved organization workspaces, role checks, assigned analyst, independent approver, evidence, decision snapshots and immutable audit. Local integration tests cover cross-user and cross-tenant access; live multi-account acceptance remains outstanding. |
| MVP | Hosted customer journey | Implemented + simulated inputs | Branded, resumable, single-use scoped links. Consent, evidence requests and refresh. Six selectable languages for the core portal; translations and legal notices require review. Fictional evidence only in this lifecycle. |
| MVP | LU / SG identity providers | Simulated | Myinfo/Singpass, document/liveness and eIDAS paths produce explicit synthetic receipts. Live onboarding requires provider accounts, contracts and technical certification. |
| MVP | Screening & fraud signals | Simulated | Sanctions/PEP/adverse-media scenarios, case dispositions, provider faults and fixed monitoring signals. No live lists, device collection or transaction feed. |
| MVP | Risk, EDD & policy packs | Implemented + illustrative rules | Versioned weighted risk, hard stops, scoped evidence, controlled auto-approval, EDD, separate sign-off and policy impact. Actual laws, licence conditions and thresholds await counsel approval. |
| MVP | API & integration reliability | Implemented in test mode | Tenant API keys, encrypted idempotent session responses, single-use portals, cursor events, deduplicated inbound signals, OpenAPI and sample SDK. No live customer-data API. |
| MVP | Webhook / customer messaging | Real protocol, mock destinations | HMAC-SHA256, timestamps, unique receipts, durable retries, bounce/dead-letter handling and neutral localized email/SMS/push previews. External receivers and messaging providers remain disconnected. |
| MVP | Ongoing review & scheduling | Implemented for fictional workspaces | Opt-in background processing, pre-due refresh, reminders, provider retries, restrictive states and suppressed confidential messages. Public browser mode runs on demand; live change feeds are simulated. |
| MVP | AI assistance | Deterministic substitute | Cited rule explanations and saved case memos with bounded evidence references; unsupported questions are declined. No LLM/retrieval service or automated judgment. |
| MVP | Privacy & retention | Workflow rehearsal | Access/correction/erasure review, legal holds, illustrative retention gates, offboarding and internal exports. No real erasure, regulator-approved retention schedule or customer DSAR delivery. |
| MVP | Security & recovery | Implemented foundation; validation remains | Platform identity, RBAC, tenant isolation, private evidence, hashing, rate limits, CAS writes, private snapshots and isolated restore checks. SSO/MFA, independent penetration test, full-store disaster recovery and formal incident response remain. |
| MVP | Regional data & governance | Not implemented | EU/SG regional hosting segregation, residency guarantees, subprocessors/DPAs, consent/legal review and operating permissions require infrastructure and organizational decisions; mock records carry region labels only. |
| Phase 2 | Merchant KYB | Implemented simulation | Multi-level ownership calculations, directors/control, required linked person journeys, evidence and approval gates. Real registry refresh, complex trusts and circular structures need specialist providers/rules. |
| Phase 2 | SDK & embedded flow | Starter implemented | Dependency-free server SDK and hosted handoff sample. No production mobile SDK, embedded identity camera or certified authentication. |
| Phase 2 | Regulatory watcher | Implemented simulation | Synthetic bulletins → proposal → different expert → effective date → versioned policy → affected-customer view. Actual legal ingestion and counsel review remain external. |
| Phase 2 | Video onboarding | Not implemented | No live video/recording service, trained operator workflow or applicable legal validation. The remote document path remains available as simulation. |
| Phase 3 | AMLR / AMLA / passporting / crypto | Not activated | No future-law rules or permissions are asserted. Requires validated effective legislation, licence scope, provider coverage and regulatory counsel. |

## What to demonstrate

1. Sign an initial illustrative policy; start a clean Singapore consumer and complete the hosted journey. Inspect the automatic decision and policy/evidence snapshot.
2. Start a screening-match or high-risk case. Resolve the match or record EDD, assign different analyst and approver, complete review, and sign off. Same-person sign-off is blocked.
3. Start a merchant. Submit the company, inspect the ownership graph, and complete Taylor (36%), Riley (40%) and Casey (24% plus control) separately. Incomplete required people or unexplained percentages block approval.
4. Inject a device or transaction event; inspect the evidence and reopened review. Trigger a refresh, choose email/SMS/push preview, advance time and process. Screening holds suppress customer messages.
5. Set delivery to “Fail first attempt”, process, advance five minutes and process again. Inspect HMAC-verified receipts. “Always fail” reaches dead letter; resolve and requeue.
6. Propose a synthetic regulatory bulletin or edit an existing policy. A different authorized approver reviews it. Inspect the new version, effective date, affected customers and unchanged historical decisions.
7. Generate a cited case memo; try an unsupported question and observe the refusal to invent an answer.
8. Close a relationship, place a legal hold and review an erasure request. Retention blocks the request; no records are erased.
9. In a saved workspace, create a private recovery snapshot and verify its checksum and isolated reconstruction. A different authorized teammate can reload the same state. An unrelated organization is denied.

## Remaining launch dependencies and reasons

- **Live provider evidence:** Myinfo/Singpass, identity/liveness, eIDAS, screening, registries and fraud feeds need approved accounts, contracts, credentials, acceptance tests and sometimes certification. None is connected or purchased.
- **Policy/legal authority:** Counsel must approve applicable licence/product scope, rule provenance, thresholds, EDD, sanctions handling, reporting, restrictions and retention. Example packs and synthetic bulletins deliberately do not claim legal authority. Approval in this demo is not a qualified signature or legal opinion.
- **Hosting/privacy:** EU/SG regional separation, residency guarantees, processor terms, lawful notices and a real erasure mechanism need a reviewed architecture and policy. A `region` field is not residency. Privacy “approval” is a workflow simulation, not fulfilled erasure or a delivered DSAR response.
- **Enterprise security:** SSO/MFA enforcement, malware quarantine, live multi-account/device acceptance, independent security testing, full D1 + manual R2 disaster recovery, incident response and access reviews remain. An isolated fictional snapshot check does not prove infrastructure recovery objectives.
- **External delivery:** Real messaging/webhook endpoints require verified destinations, receiver authentication, provider accounts, rotation, suppression acceptance testing and operational ownership. Internal mock receipts exercise the protocol without sending customer messages.
- **Full KYB/video/SDK:** Trusts and circular ownership, live registry refresh, attended video and production mobile/embedded SDKs are beyond this bounded simulation. A dependency-free server SDK and hosted handoff are included.
- **Future regulatory scope:** Crypto, AMLR/AMLA and passporting are not activated; those require confirmed effective rules and licence scope. No date or authorization in an illustrative document is treated as automatically valid law.

No paid service is enabled. The deployment uses the existing Sites project and a standard GitHub Actions runner for opted-in fictional workspace processing. Free services still have quotas; this release does not promise unlimited capacity.
