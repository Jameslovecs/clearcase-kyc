export default function Privacy() {
  return (
    <main className="privacy-page">
      <a className="brand" href="/">
        <img src="/favicon.svg" alt="" />
        Clearcase
      </a>
      <span className="eyebrow">
        LIFECYCLE DEMO & MANUAL PILOT · DECEMBER 8, 2026
      </span>
      <h1>Private casework. Clear responsibilities.</h1>
      <p>
        Clearcase is a shared workspace for collecting evidence and recording
        human KYC reviews. Your organization decides what information to
        collect, which policy to apply, and whether to accept an applicant.
      </p>
      <h2>The new lifecycle demonstration</h2>
      <p>
        The lifecycle experience uses predefined fictional identities, synthetic
        evidence and simulated provider results. Public demonstrations are saved
        in your browser. Saved team rehearsals use server-side organization
        access and retain policy versions, test decisions and audit history.
        Neither mode performs real identity checks or compliance determinations.
        No real documents or editable personal profiles are accepted by the
        lifecycle portal.
      </p>
      <p>
        Hosted test-customer links are bearer links, expire after 72 hours and
        allow one submission. Their tokens are stored hashed on the server and
        temporarily in the customer tab's session storage. Test API session
        responses replayed through an idempotency key are encrypted at rest for
        their 24-hour replay window. Workspace test API keys expire after 30
        days and can be revoked by administrators. They cannot access manual
        case documents. Keep these links and keys private even though their
        customer records are fictional.
      </p>
      <p>
        Policies are illustrative and have not been reviewed by Luxembourg or
        Singapore counsel. Risk scores and account restrictions are
        demonstrations. Administrators may enable hourly processing for saved
        fictional workspaces. It schedules test refreshes and retries deliveries
        to an internal mock receiver. No live screening, external emails, SMS,
        push notifications or external webhooks are sent. EU/Singapore data
        residency is not established. Proposal coverage lists what still needs
        external providers, counsel or operational validation.
      </p>
      <h2>What is stored</h2>
      <p>
        Signed-in account identifiers and email addresses; workspace membership;
        applicant details; uploaded documents; review notes; decisions; and an
        activity history. Workspace data is stored on the server. It is not
        stored in your browser's local storage. Invitation links are kept
        temporarily in the current tab until accepted or dismissed.
      </p>
      <h2>Who can access it</h2>
      <p>
        An applicant can access their own submission and evidence. Active
        teammates in the reviewing organization can read its cases. Case changes
        require the relevant role and assignment. Administrators manage
        invitations and access. A reviewer and a separate authorized approver
        handle the decision. Applicants cannot see internal review notes. An
        unrelated organization has no case access.
      </p>
      <h2>How evidence is handled</h2>
      <p>
        Documents are kept in private object storage. Downloads require sign-in
        and case access; there are no public file URLs. Uploads accept PDF, JPEG
        and PNG files up to 8 MB. File signatures and size are checked, and a
        SHA-256 fingerprint is retained. Files download as attachments.
        Automated malware scanning is not yet available; only upload files from
        trusted sources and use your organization's endpoint protection when
        opening downloads.
      </p>
      <h2>Sign-in and hosting</h2>
      <p>
        Sign-in is managed by ChatGPT Sites. Clearcase does not receive your
        password. The application uses Sites hosting with Cloudflare D1 for
        records and R2 for documents. The application does not call external
        identity or screening providers, and does not send uploaded evidence to
        an AI model.
      </p>
      <h2>Retention and requests</h2>
      <p>
        Case evidence, decisions and audit history are retained during this
        pilot. There is no automatic deletion schedule or self-service
        account/data deletion yet. Do not use the pilot for a workflow requiring
        an agreed deletion deadline or regulated retention configuration.
        Contact the administrator of the organization that invited you for
        access, correction, retention, deletion or other privacy requests. An
        administrator can revoke teammate access immediately; this does not
        erase historical records. The fictional lifecycle includes
        access-response preparation, independently executed fixed corrections,
        legal holds and retention gates. Its working-record minimization removes
        current fictional fields and revokes hosted links, but retains audit,
        historical decisions, snapshots and previous exports. It is explicitly
        partial, not completed erasure. Administrators may create private
        lifecycle snapshots or enable daily snapshots during processing. These
        can restore a separate workspace with an independent acceptance hold;
        they do not include the manual workspace’s uploaded files.
      </p>
      <h2>What the pilot can and cannot do</h2>
      <ul>
        <li>
          It supports private applicant submission, manual investigation,
          requests for information, separate approval, case reopening and shared
          history across devices.
        </li>
        <li>
          It does not independently establish identity, verify document
          authenticity, check watchlists, or certify compliance. Reviewers must
          perform and document the required checks using approved sources.
        </li>
        <li>
          It has not completed an independent penetration test, regulatory
          certification, malware-scanning integration, enterprise SSO/MFA
          enforcement, a full-store disaster-recovery exercise, or a formal
          data-processing agreement. Evaluate these requirements before using
          highly sensitive or regulated data.
        </li>
        <li>
          The pilot currently limits each account to three created workspaces,
          each workspace to 100 cases, 25 active teammates and 100 MB of
          evidence, and each case to 20 files. Limits prevent accidental
          overuse; no paid verification service is enabled.
        </li>
        <li>
          Administrators share invitation links themselves. Invitations are
          email-bound, expire after 72 hours, and can be revoked. Automated
          email notifications and periodic screening are not included.
        </li>
      </ul>
      <h2>The fictional demo</h2>
      <p>
        The separate demo uses fictional cases and browser-local storage. Its
        simulated results are not real identity or compliance checks. Demo data
        does not migrate into secure workspaces.
      </p>
      <a className="button primary" href="/">
        Back to Clearcase
      </a>
    </main>
  );
}
