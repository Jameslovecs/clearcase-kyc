# Validation record

Release: secure shared-workspace pilot, December 2, 2026.

## Automated checks

`npm run check` runs 25 tests plus TypeScript validation:

- 5 original application model tests: lifecycle, illegal transitions, input validation, immutable transitions, CSV formula protection.
- 8 standalone Verification demo tests: clear/manual-review/missing-evidence fixtures, explicit decisions, evidence inspection, persistence and compatibility.
- 12 backend integration tests using real local Miniflare D1 and R2 bindings: full separate-actor lifecycle; cross-tenant read/list/file/export/write denial; invitation email/expiry/revocation/replay; information requests and applicant privacy; role/CSRF/content/stale-write guards; append-only triggers; simultaneous invitation acceptance; simultaneous uploads and object cleanup; reassignment invalidation; applicant/staff separation; saved investigation drafts; and revocation of outstanding invitations when a member is deactivated.

Backend identities are simulated **at the platform identity boundary**. No test bypass is exposed by the production app. Tests use fictional people/documents only.

Fresh local migrations were applied to a disposable state directory and rerun successfully, confirming the local setup helper's ledger works. Production builds and dependency audit results are checked again before publishing.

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

Final hosted results are recorded after publication. Do not infer successful hosted storage/authentication or real second-device behavior from local tests alone.

## Not verified by this release

Independent penetration testing, a real applicant's identity, live sanctions/PEP screening, malware scanning, regulatory policy correctness, actual concurrent employees on separate physical devices, disaster recovery, and production load/capacity. No claim of regulatory certification or tamper-proof infrastructure is made.
