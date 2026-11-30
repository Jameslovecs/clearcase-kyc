# Clearcase

A working, responsive KYC case-management sandbox. Built for exploring client onboarding and reviewer workflows with fictional data.

## Try it

https://clearcase-kyc-james.jamesbonds520.chatgpt.site

No account or API key required. Every visitor gets an independent browser-local workspace with six synthetic cases.

## Core workflow

1. Open **Client portal**, enter fictional details, and submit an application. Sample evidence is attached automatically.
2. Select **Review this application**, then **Start review**.
3. Preview the sample evidence and complete the four manual checks.
4. Approve the case, reject it with a reason, or request more information.
5. For an information request, open **Client portal → My demo applications**, respond, and resubmit. Previous checks reset and the case returns to Submitted.
6. Download per-case audit JSON, workspace JSON, or a CSV of all cases.

Search by name, email, company or case ID; filter by status or review tier. Settings offers an explicit reset confirmation. Changes survive page reloads through localStorage.

## Run locally

Requirements: Node.js 20+ for tests; Python 3 for the development server. No package installation, API key, paid tier, database, or build step required.

```sh
git clone https://github.com/Jameslovecs/clearcase-kyc.git
cd clearcase-kyc
npm test
npm run dev
```

Open http://localhost:4173. Serve over HTTP rather than opening index.html directly, because the app uses ES modules.

## Structure

- `dist/index.html` — document and metadata
- `dist/style.css` — responsive design
- `dist/app.js` — UI, browser persistence, downloads, interaction handlers
- `dist/model.js` — validation, case transitions, fixtures, CSV serialization
- `tests/model.test.js` — lifecycle, transition guard, validation and export tests
- `.openai/hosting.json` — static Sites deployment configuration

## Deployment

The `dist/` directory is directly deployable on any static HTTPS host. There is no server build. Current hosting uses Sites. To deploy to another provider, publish `dist/` as the root directory. No application secrets are needed.

## Scope and limitations

This is a functional workflow MVP, **not a production identity-verification service**. Do not enter real customer information or identity documents.

- There is no authentication or authorization; switching between applicant and reviewer is a demo interaction.
- Records live only in the current browser profile and origin, not a shared database. Clearing browser data deletes them. Private browsing may discard them.
- Documents are synthetic previews. Real file upload is intentionally absent.
- Checklist entries are manual simulation. No identity, biometric, sanctions, PEP, adverse-media, wallet-screening or chain-analytics API is integrated.
- Review tiers are illustrative: Business → Enhanced, Individual → Standard. They are not regulatory risk determinations.
- Audit history is editable browser storage, not tamper-evident evidence. No regulatory-compliance claim is made.
- No emails are sent. Information requests and applicant responses occur within the local demo.
- JSON/CSV export is supported; import and cross-device synchronization are not.
- Google Fonts may be requested for typography; system fonts provide a fallback. Application form data is not transmitted by this application.

## Production roadmap

Before accepting real clients: add tenant-isolated authentication, role-based server authorization, encrypted evidence storage, database-backed workflows, append-only audit events, retention/deletion controls, provider integrations, and jurisdiction-specific review policies. Provider integrations and hosting upgrades must be cost-reviewed before activation.

## Validation

`npm test` exercises onboarding → review → information request → resubmission → approval, rejects illegal transitions, tests required reasons and input validation, and checks CSV formula-injection protection. `node --check dist/app.js` validates the UI module syntax.

## Security

No API credentials are used. `.env*` files are ignored. User-entered strings are HTML-escaped before rendering, CSV output neutralizes leading formula characters, and application fields have length limits. These controls do not make localStorage suitable for sensitive production KYC records.
