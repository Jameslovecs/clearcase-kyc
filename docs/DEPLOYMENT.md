# Deployment and operations

## Existing deployment

- Public entry: https://clearcase-kyc-james.jamesbonds520.chatgpt.site/
- Public source: https://github.com/Jameslovecs/clearcase-kyc
- Sites identity: preserve `.openai/hosting.json` and its existing `project_id`.
- Bindings: `DB` (D1), `BUCKET` (private R2).
- Build: `npm run build` emits the Worker and client assets under `dist/`.
- Application secrets: `CLEARCASE_APP_SECRET` (encryption/HMAC root) and `CLEARCASE_SCHEDULER_SECRET` (scoped processor authorization). Production sign-in and storage remain supplied by Sites. Configure secrets with native Sites environment tools, never in source or browser code.

Publishing the source does not publish database records or uploaded files. `.env*`, `.dev.vars*`, `.wrangler/`, `.sites-runtime/`, dependencies and build outputs are ignored. Never commit session cookies, invitation links, source write tokens, customer documents, or database exports.

## Publish through Sites

Use the Sites plugin's supported source workflow for the existing project:

1. Read the existing project's current audience; keep it public so the homepage and fictional demo are accessible. API authorization remains separate and mandatory.
2. Open/synchronize its source with a short-lived write credential, passed through stdin only. Preserve local edits and reconcile any remote source changes.
3. Run `npm run check`, `npm run build`, and the dependency audit. Inspect new SQL and Drizzle metadata. Migrations are schema-only; do not seed hosted customer workspaces.
4. Package and push the exact checked source using the Sites source helper. The archive, pushed commit and saved version must agree.
5. Save the version and deploy it. Sites provisions the logical storage bindings and applies pending schema migrations before uploading the Worker.
6. Check terminal deployment status, then verify the actual HTTPS URL in a browser. Test public access, sign-in, organization creation, persistence and protected API denial. Push the same source commit to the public GitHub repository.

Do not use a development tunnel as the public product link. Do not deploy the Worker directly on another host until its verified-identity boundary is implemented; see [Security](SECURITY.md#authentication-boundary).

## Lifecycle release operations

The homepage now introduces the fintech lifecycle. `/lifecycle` is the public browser-local rehearsal; `/lifecycle?workspace=...` is the authenticated saved rehearsal; `/onboarding` consumes a fictional customer link from its URL fragment. `/workspace` retains manual casework and existing root query/invitation links remain compatible.

Migration `0003` adds lifecycle state, append-only events and hashed test credentials without changing prior tables. These are test-mode records, separate from uploaded manual evidence. Migration `0004` adds token scope, encrypted idempotency records, durable mock receipts, private backup metadata and processor health. No paid vendor or external notification service is needed. Credential expiry uses actual server time; lifecycle reminder simulations use their explicit demo clock.

A saved rehearsal is capped at 1 MB serialized state, 100 fictional customers and 4,000 events. Export and create another workspace at the limit. Export does not contain credential plaintext. Revoke test credentials in Integrations when no longer needed. Administrators may retain up to ten private fictional lifecycle snapshots and verify isolated reconstruction. This does not restore the live workspace, back up manual document binaries or establish regional residency.

See [the demonstration and API guide](LIFECYCLE-DEMO.md) for presentation steps and remaining live-provider work.

## Migrations

`db/schema.ts` is the declarative schema. Use `npm run db:generate`, inspect generated SQL, and commit SQL, journal and snapshots together. Applied migrations must remain immutable, including migrations applied during a failed deployment. Add a new migration for later changes. Custom append-only triggers are recorded in migration `0001`.

Local migration state is separate from production. Run `npm run build` first, then `npm run db:migrate:local`. The helper always passes `--local` and keeps a local ledger; it does not touch hosted resources. No schema creation occurs inside normal application requests.

## Launch checklist for an organization

- Choose an administrator, reviewer and separate approver; decide who may receive read access to all organization cases.
- Start with fictional information. Share invitation links to the intended people and ensure they use the invited sign-in email.
- Complete one applicant → review → separate decision → reopen cycle with your own actual accounts/devices.
- Confirm an unrelated account cannot open the case URL or file download URL.
- Approve the organization's document-handling and review policy before collecting sensitive information; review the limitations in the in-app privacy notice.
- Export a test record and download its documents. Establish a retention and recovery process; exports alone are not a full backup.

## Routine operation

- Deactivate departing teammates from **Team & access**, revoke unused invitations, and reassign open cases. Deactivation retains historical authorship.
- Review manual case due dates in the ownership panel. Fictional lifecycle workspaces may opt in to scheduled processing under Operations & recovery; manual cases are not processed by that job.
- Keep the dependency audit current. CI runs tests/builds on pushes/PRs and does not deploy. A separate scoped scheduler workflow uses a repository secret to process opted-in fictional workspaces.
- Inspect Sites Worker error logs when diagnosing failures. The API deliberately avoids logging customer content. Correlate failures with route/time and reproduce with fictional fixtures.
- Capacity limits are visible in the README and privacy notice. Do not turn on paid infrastructure or external verification vendors without owner approval.

## Recovery and rollback

Redeploying a prior compatible Site version can roll back application code, **not** database migrations or documents. Preserve migrations and investigate schema compatibility before rollback. The current record model is append-only for evidence/decisions/audit, so routine application edits do not overwrite historical documents or decisions.

A tested disaster-recovery program is not included in this pilot. Before sensitive production use, configure and verify the platform's database/object backup capabilities, establish recovery objectives, and perform a restore drill in a separate environment. An audit export is useful for portability and inspection but does not replace those backups.

## Scheduled fictional processing

1. Generate two independent random secrets (at least 32 characters). Configure `CLEARCASE_APP_SECRET` and `CLEARCASE_SCHEDULER_SECRET` as secret environment variables through Sites. They take effect on the next deployment.
2. Store the same scheduler secret in the GitHub repository secret `CLEARCASE_SCHEDULER_SECRET`. Do not put either value in workflow YAML, Git, logs, command-line arguments or client bundles.
3. Deploy the application and push `.github/workflows/lifecycle-scheduler.yml`. The standard public-repository runner calls `/api/internal/tick` at minute 17 each hour. `workflow_dispatch` supports acceptance checks. The scoped credential cannot read/export cases or process manual evidence.
4. Only administrators can opt in each saved fictional workspace. No automatic opt-in occurs on migration. The public browser demo processes on demand only. Inspect the heartbeat and run history in Operations & recovery.
5. Runs process at most 20 opted-in workspaces, ordered by last actual processing time. Each processes at most 80 queued mock deliveries. GitHub schedules are best-effort and may be delayed or disabled by repository inactivity; establish a production scheduler/SLA before real use.
6. Provider checks retry up to three attempts. Deliveries retry up to five attempts with exponential delays, then require requeue. Stale request notifications are cancelled; confidential holds suppress messages. Receipts deduplicate by organization + event + kind.

GitHub Actions standard runners in public repositories are documented as free: https://docs.github.com/en/actions/concepts/billing-and-usage . Hosting quotas still apply. No paid service has been enabled.

Rotation: changing the scheduler key requires updating both Sites and GitHub and redeploying. Changing the application key invalidates encrypted idempotency replay records and receiver key derivations; use a planned overlap/key-version migration for real integrations. This prototype has no real external receiver keys to rotate.

Recovery snapshots contain fictional lifecycle state (including staff audit authorship), so keep exports private. R2 objects are accessible only through administrator-scoped routes. SHA-256 verifies object integrity before JSON reconstruction. Verification never overwrites current data. Snapshots are not automatic full database/object backups; organization metadata, memberships, credentials and manual document binaries need a separate disaster-recovery design.

## Release 0.5 upgrade

No new database migration, dependency, paid service or secret is required. Existing migration 0004 and the same D1/R2 bindings are retained. New video/privacy/recovery fields are backward-compatible additions to the fictional lifecycle aggregate. Existing manual cases and earlier browser storage keys are unchanged.

The hourly workflow also supports opt-in daily private snapshots; no extra scheduler secret or workflow is needed. Snapshot frequency uses wall-clock time, not the accelerated demo clock. Capacity is ten snapshots per workspace; snapshots pause at capacity. Restored workspaces begin with scheduling disabled and an independent acceptance hold. Full manual D1/R2 disaster recovery and complete erasure are not part of this upgrade.
