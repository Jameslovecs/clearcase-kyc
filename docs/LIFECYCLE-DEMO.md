# Ellen-aligned lifecycle demonstration

The public entry is unchanged: https://clearcase-kyc-james.jamesbonds520.chatgpt.site/.
Open `/lifecycle` for the new product experience, `/workspace` for existing manual casework, or `/demo/` for the earlier sandbox. Existing `/?case=...`, `/?workspace=...` and invitation links remain supported.

## Five-minute presentation

1. Open **Policies & rules**. Keep Singapore selected, enter a fictional approval rationale and **Sign test policy v1**. This authorizes test automation only. Luxembourg has its own separate policy.
2. Select **New journey → A straightforward customer → Create fictional session**. The public demo switches to the fictional Customer role. Continue through details, synthetic identity/evidence, and consent. Submit. The result is **Approved** under the signed policy.
3. Open **Checks & evidence** to show provider receipts, screening evidence, the six weighted factors and the policy version. **Audit history** retains the complete decision snapshot.
4. Create **A name that needs a closer look**. Submit its customer journey. Select **Return as Analyst**. Save the different analyst/approver assignments. Compare the fictional screening evidence, enter a rationale, record the false-positive resolution, and complete the review. The analyst cannot approve it. Switch to **MLRO**, enter an independent rationale and approve.
5. Return as Analyst, open an active customer's **Investigation & decision**, and trigger **Profile change**. Open the customer refresh journey, or inspect **Monitoring** and advance the demo clock as Administrator. At the example due date the account becomes Limited; 30 days later it becomes Frozen. These are fictional account states. Complete the customer refresh to restore Active status and retain both decisions.

Identity method selection supports a simulated non-Singpass document/liveness fallback in Singapore and a simulated eIDAS alternative in Luxembourg. Policy settings include all six factor weights (must total 100%), risk threshold and review cadence. Analysts can save investigation drafts without advancing the case.

## Additional scenarios

- **One document short:** Request sample evidence with an internal reason, open the customer request, submit the synthetic supplemental record, then complete analyst review and separate sign-off.
- **Enhanced due diligence:** Review the fictional PEP/funds evidence, record the EDD acknowledgement and rationale, and route to a separate MLRO. The high-risk hard rule prevents automatic approval.
- **Provider unavailable:** The identity timeout stays pending; retry the simulated provider to continue.
- **Merchant:** A fictional company with linked director/owner journeys, 36% and 24% indirect interests, a 40% direct owner and control-person checks. Registry data and identity results are simulated. Complex trusts and circular structures are not modeled.
- **Monitoring screening match:** An active customer enters a confidential review. Customer-facing data excludes hit details and internal notes. Resolve the match, complete investigation, clear the confidential hold as approver, then sign off. No automatic approval can clear a confidential hold.
- **Policy update:** Sign a new version, inspect the impact list, and trigger a policy review on an existing customer. Earlier decisions keep their original policy and evidence snapshots.
- **Webhook rehearsal:** Inspect a neutral status payload, simulate failure, then test the receiver. Event IDs stay stable across retries. No outbound HTTP delivery occurs.

## Browser demo versus saved team rehearsal

The public demo stores only fictional data in `clearcase.lifecycle.v1` in the current browser. Role switching is explicitly a simulation, not authentication. Export before clearing browser data. It does not use the old demo storage keys or alter real manual cases.

Choose **Open saved workspace** to use real account permissions and server storage. Saved rehearsals start separately: browser-demo events are not imported as authenticated team actions. Create/manage organizations and invite reviewers, approvers and viewers in `/workspace`. Save policy and create sessions in `/lifecycle?workspace=YOUR_ORG_ID`.

- Actual workspace membership determines role; there is no role-switch control in saved mode.
- An analyst and approver must be different active accounts with appropriate roles.
- Generate a **customer link** from the case's Customer journey. The link works on another device without a ChatGPT account and accepts only a predefined fictional submission.
- Link tokens expire in 72 hours and allow one submission. They are random, stored hashed, and conveyed in a URL fragment that the portal removes into tab session storage. They are bearer access to a fictional session, not proof of a real customer's identity. Never reuse this mechanism for real data without stronger customer authentication and recovery design.
- Generate a fresh link for each information request or refresh. Reload the staff view after the customer submits.
- Another authorized teammate can reopen the workspace and inspect the same evidence, decisions and history. Outsiders receive 404; anonymous team access receives 401. Viewers are read-only.
- Workspace updates use a compare-and-swap version and a D1 transaction. A stale tab must reload. Server lifecycle event rows reject update/delete through database triggers; privileged operators remain outside that guarantee.

## Test API

In a saved workspace, an administrator can create/revoke a test key in **Integrations**. Keys are shown once, hashed at rest, scoped to one organization and expire in 30 days. They cannot access the manual case/evidence API.

```sh
curl -X POST 'https://clearcase-kyc-james.jamesbonds520.chatgpt.site/api/v1/sessions' \
  -H 'Authorization: Bearer YOUR_TEST_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"mode":"test","region":"SG","scenario":"clean"}'
```

Response includes `id`, `hosted_url`, `expires_at` and `mode: test`.

- `GET /api/v1/sessions/:id` returns the neutral, tenant-scoped status.
- `GET /api/v1/events` returns test events with stable IDs; consumers must deduplicate by ID.
- Session creation accepts only `mode`, `region`, `scenario` and optional `identity_method` (`myinfo` or `document_liveness` for SG; `document_liveness`, `eidas`, or scripted `video` for LU). Extra personal-data fields or live mode are rejected.
- API requests authenticate with `Authorization: Bearer ...`. Do not embed keys in browser bundles or commit them.
- Supply a stable `Idempotency-Key` to safely retry session creation for 24 hours. The SDK creates one automatically if omitted; supply your own stable business request ID for recovery across process restarts.
- Events support a paginated pull API and a signed internal mock receiver. No external webhook endpoint is contacted.

## Scope against Ellen's proposal

Working now: staff interface; branded fictional customer onboarding/refresh; saved test sessions and hosted links; test REST API; draft/signed versioned policies; deterministic scoring; clean-case automatic test decisions; exception/EDD review; distinct approval; immutable decision snapshots; monitoring triggers; accelerated refresh timers; notification/outbox previews; tenant isolation; test credential expiration/revocation; audit export. Existing private manual evidence handling remains available separately.

Not connected or certified: real providers, counsel-reviewed legal rules, regional residency, enterprise SSO/MFA, malware scanning, external delivery, full erasure, live video services and independent production security/recovery validation. See the current [item-by-item comparison](PROPOSAL-ALIGNMENT.md).

These boundaries are also visible in **Proposal coverage**, the public homepage and the privacy notice. No paid services are enabled and no real documents can be submitted to the lifecycle demo.

## Release 0.4 additions

Use [Proposal alignment](PROPOSAL-ALIGNMENT.md) for the current complete scope and remaining dependencies. New screens:

- **Operations & recovery:** provider availability, delivery faults, process now/advance time, retry/dead-letter queues, verified mock inbox, opt-in hourly processing, private snapshots and restore validation.
- **Ownership & people** on business cases: computed multi-level ownership and required person journeys. Each hosted owner link is scoped to that person and review cycle.
- **Rule changes:** synthetic bulletins and policy amendments, independent approval, effective dates, version activation and customer impact. Initial test policy bootstrap may be signed by one admin/approver; amendments require two people.
- **Case assistant:** bounded explanations and auditable evidence/rule-cited memos. Unsupported topics are refused; no AI service is called.
- **Reports & privacy:** CSV status report, internal data access review export, offboarding, legal holds and simulated request handling. No actual erasure.
- **Customer portal:** English, Chinese, Malay, Tamil, French and German core copy, selectable language, branded appearance and device-local progress. Translations/legal notices are not certified.
- **Integrations:** real API playground, idempotent sessions, paginated events, inbound fixed monitoring signals, OpenAPI and SDK examples.

`POST /api/v1/sessions` accepts `Idempotency-Key` (8–100 letters/digits/_.:-). The same key and payload returns the same session for 24 hours; a changed payload returns 409. The replay response is encrypted at rest because it includes a bearer URL. Revocation still invalidates that URL. Expiry is evaluated by wall-clock time, independently of the demo clock.

`POST /api/v1/events` accepts only `{mode:"test",customer_id,signal,source_event_id}`. Signals: `device_change`, `transaction_spike`, `ownership_change`, `screening`, `profile_change`. IDs are unique per workspace and repeated payloads are deduplicated. `GET /api/v1/events?limit=50&after=<event-id>` returns `next_cursor` until exhausted. See [OpenAPI](../public/openapi.json) and [examples](../examples/README.md).

## Release 0.5: video, owner exceptions, privacy and recovery

### Attended video

From Overview select **Try video review** (Luxembourg). Complete the fictional customer journey and both consent boxes. In **Investigation & decision**, act as Analyst, save different analyst/approver assignments, choose **Connection interrupted**, enter an operator rationale and start. Inspect all four observations and record the scripted result. Approval stays blocked. Start a **Clear fictional session**, inspect its observations and record the result. Complete the analyst review, switch to MLRO and independently approve. Both attempts are retained in evidence and the decision snapshot. No camera, microphone or recording is requested. Scenario selection cannot override the scripted outcome.

### Owner exceptions

Select **Try owner verification**, submit the company, then open **Ownership & people**. Before an owner submits, choose **Screening exception** or **Missing specimen**. Each result is fixed fictional data. A screening exception needs the assigned analyst to inspect internal evidence and clear or confirm it; the owner sees only a neutral status. A missing specimen needs a fresh supplemental owner link. Old unused links become stale when an owner request changes. Incomplete required people block the company. Confirming a fictional owner match prohibits the fictional parent company.

### Privacy fulfillment

In **Reports & privacy**, select a customer and open an Access request. Review it, prepare the response and download the safe fictional package. It excludes internal investigation and screening notes, staff assignments and third-party owner records. No external delivery occurs.

For a Correction request, a different Administrator/MLRO must execute a fixed fictional correction. It reopens review and preserves prior decision snapshots. For Erasure, close the relationship first. Holds and the illustrative five-year retention block execution. An Administrator can explicitly advance the **entire fictional workspace clock** to the selected retention deadline; this may also advance other simulated reviews. Reconsider and review the request, then use a different authorized actor to acknowledge retained data and minimize the working record. Current profile/evidence are removed and saved hosted links revoked, while audit, decision snapshots and backups remain. The result is **Partially fulfilled**, never full erasure.

### Recovery

In a saved team's **Operations & recovery**, enable daily snapshots if desired. Snapshots run before processing, at most once per actual 24-hour period; enable hourly processing for unattended runs. At ten snapshots, creation pauses until an administrator exports/removes one. No automatic backup deletion occurs.

Create a private snapshot, verify it, then **Restore to new workspace** with a name and reason. A distinct workspace is created atomically, with only the restoring administrator as a member. Historical evidence and policies are retained, while credentials and memberships are not copied. Pending deliveries are cancelled, assignments cleared, scheduled proposals cancelled and automatic approval/processing held. Invite a different Administrator or Approver through the manual workspace to accept the recovery, then reassign open cases and explicitly opt in to scheduling. Recovery workspaces count toward the three-workspace pilot limit. Source case history is preserved; a recovery audit event links to the new workspace.

This restores fictional lifecycle data, not the separate manual database/evidence files or an infrastructure outage. Do not claim a production RPO/RTO from this drill.
