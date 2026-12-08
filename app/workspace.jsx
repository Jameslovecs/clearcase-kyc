"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileText,
  FolderOpen,
  History,
  Link2,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
  AlertCircle,
  LogOut,
  Building2,
  Upload,
  Eye,
} from "lucide-react";
const statusLabels = {
  draft: "Awaiting applicant",
  submitted: "Ready for review",
  needs_information: "Needs information",
  awaiting_approval: "Awaiting approval",
  approved: "Approved",
  rejected: "Rejected",
};
const checkLabels = {
  identity: "Identity & documents",
  ownership: "Ownership & control",
  screening: "Sanctions, PEP & adverse media",
  source_of_funds: "Source of funds",
};
const kindLabels = {
  identity: "Identity document",
  address: "Proof of address",
  ownership: "Ownership & control",
  source_of_funds: "Source of funds",
  supporting: "Supporting evidence",
};
const when = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const human = (value) => value.replaceAll("_", " ");
const shortId = (value) => value?.slice(0, 8).toUpperCase();
async function api(path, { method = "GET", data, headers = {} } = {}) {
  const response = await fetch("/api/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(data !== undefined && !(data instanceof File)
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    },
    ...(data !== undefined
      ? { body: data instanceof File ? data : JSON.stringify(data) }
      : {}),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}
function Badge({ status }) {
  return (
    <span className={"badge " + status}>
      <i />
      {statusLabels[status] || human(status)}
    </span>
  );
}
function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function Empty({ icon: Icon = FolderOpen, title, children }) {
  return (
    <div className="empty">
      <Icon size={30} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
function Modal({ title, onClose, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const root = dialog.current;
    const focusable = () =>
      Array.from(
        root?.querySelectorAll(
          "button:not([disabled]),input,select,textarea,a[href]",
        ) || [],
      );
    (
      focusable().find((el) => el.hasAttribute("autofocus")) || focusable()[0]
    )?.focus();
    const key = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
      if (e.key === "Tab") {
        const items = focusable();
        const first = items[0],
          last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = old;
      previous?.focus?.();
    };
  }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        ref={dialog}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-head">
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export default function Workspace() {
  const [user, setUser] = useState(undefined),
    [workspaces, setWorkspaces] = useState([]),
    [applications, setApplications] = useState([]),
    [orgId, setOrgId] = useState(""),
    [cases, setCases] = useState([]),
    [team, setTeam] = useState(null),
    [detail, setDetail] = useState(null),
    [view, setView] = useState("cases"),
    [modal, setModal] = useState(null),
    [invite, setInvite] = useState(""),
    [share, setShare] = useState(null),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [filter, setFilter] = useState(""),
    [statusFilter, setStatusFilter] = useState("all"),
    [caseTab, setCaseTab] = useState("overview");
  const org = workspaces.find((o) => o.id === orgId);
  useEffect(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get("invite");
    if (token) {
      sessionStorage.setItem("clearcase.pending-invitation", token);
      history.replaceState(null, "", location.pathname + location.search);
    }
    setInvite(sessionStorage.getItem("clearcase.pending-invitation") || "");
    (async () => {
      try {
        const session = await api("session");
        setUser(session.user);
        if (!session.user) return;
        const ws = await api("workspaces");
        setWorkspaces(ws.organizations);
        setApplications(ws.applications);
        const query = new URLSearchParams(location.search);
        const caseId = query.get("case");
        const selected =
          ws.organizations.find((o) => o.id === query.get("workspace")) ||
          ws.organizations[0];
        if (selected) {
          setOrgId(selected.id);
          setCases((await api(`workspaces/${selected.id}/cases`)).cases);
        }
        if (caseId) {
          const d = await api("cases/" + caseId);
          setDetail(d);
          if (d.permissions.staff) {
            setOrgId(d.organization.id);
            setCases(
              (await api(`workspaces/${d.organization.id}/cases`)).cases,
            );
          } else setView("applications");
        } else if (!ws.organizations.length && ws.applications.length)
          setView("applications");
      } catch (e) {
        setError(e.message);
      }
    })();
  }, []);
  async function refreshWorkspace(selected = orgId) {
    const ws = await api("workspaces");
    setWorkspaces(ws.organizations);
    setApplications(ws.applications);
    if (selected) {
      setCases((await api(`workspaces/${selected}/cases`)).cases);
      if (view === "team") setTeam(await api(`workspaces/${selected}/team`));
    }
  }
  async function act(fn) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function chooseOrg(value) {
    await act(async () => {
      setOrgId(value);
      setDetail(null);
      setView("cases");
      setCases((await api(`workspaces/${value}/cases`)).cases);
      history.replaceState(null, "", "/?workspace=" + value);
    });
  }
  async function openCase(caseId) {
    await act(async () => {
      const d = await api("cases/" + caseId);
      setDetail(d);
      setCaseTab("overview");
      if (d.permissions.staff) {
        setOrgId(d.organization.id);
        setCases((await api(`workspaces/${d.organization.id}/cases`)).cases);
      }
      history.replaceState(null, "", "/?case=" + caseId);
    });
  }
  async function changeCase(action, data) {
    await act(async () => {
      const d = await api(`cases/${detail.case.id}/${action}`, {
        method: "POST",
        data: { ...data, version: detail.case.version },
      });
      setDetail(d);
      setSuccess(
        action === "review-draft"
          ? "Review draft saved. You can continue on another device."
          : "Saved to the shared case record.",
      );
      await refreshWorkspace(d.permissions.staff ? d.organization.id : "");
    });
  }
  function showLink(data, title) {
    setShare({
      url: location.origin + "/#invite=" + data.token,
      expires: data.expires_at,
      title,
    });
    setModal(null);
  }
  async function acceptInvite() {
    await act(async () => {
      const result = await api("invitations/accept", {
        method: "POST",
        data: { token: invite },
      });
      sessionStorage.removeItem("clearcase.pending-invitation");
      setInvite("");
      await refreshWorkspace(result.role === "applicant" ? "" : result.org_id);
      setSuccess("Invitation accepted. Your access is ready.");
      if (result.case_id) {
        setView("applications");
        await openCase(result.case_id);
      } else {
        setOrgId(result.org_id);
        setView("cases");
      }
    });
  }
  async function navigate(next) {
    setDetail(null);
    setView(next);
    setError("");
    history.replaceState(null, "", "/");
    if (next === "team" && orgId)
      await act(async () => setTeam(await api(`workspaces/${orgId}/team`)));
  }
  const back = () => {
    setDetail(null);
    history.replaceState(null, "", "/");
    refreshWorkspace().catch((e) => setError(e.message));
  };
  const notices = (
    <>
      {error && (
        <div className="notice error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss error">
            <X size={16} />
          </button>
        </div>
      )}
      {success && (
        <div className="notice success" role="status">
          <CheckCircle2 size={18} />
          <span>{success}</span>
          <button
            onClick={() => setSuccess("")}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
  if (user === undefined)
    return (
      <main className="loading">
        <div className="brand">
          <img src="/favicon.svg" alt="" />
          Clearcase
        </div>
        <p>Opening your workspace…</p>
        {notices}
      </main>
    );
  if (!user)
    return (
      <div className="landing">
        <header className="landing-header">
          <a className="brand" href="/">
            <img src="/favicon.svg" alt="" />
            Clearcase
          </a>
          <a href="/lifecycle" className="text-link">
            Explore the lifecycle demo
          </a>
        </header>
        <main className="landing-grid">
          <section>
            <span className="eyebrow">A clearer path through KYC</span>
            <h1>
              One case.
              <br />
              Every piece
              <br />
              of the picture.
            </h1>
            <p className="lead">
              Collect evidence privately, investigate together, and make
              decisions with a history your team can trust.
            </p>
            <a
              className="button primary large"
              href={
                "/signin-with-chatgpt?return_to=" +
                encodeURIComponent(location.pathname + location.search)
              }
              target="_top"
            >
              <LockKeyhole size={18} />
              Sign in with ChatGPT
              <ArrowUpRight size={18} />
            </a>
            <p className="fine">
              {invite
                ? "You have an invitation. Sign in with the email address it was sent to."
                : "Create a workspace or sign in to accept an invitation."}
            </p>
            <div className="trust-row">
              <span>
                <LockKeyhole size={16} />
                Private evidence
              </span>
              <span>
                <Users size={16} />
                Separate approvals
              </span>
              <span>
                <History size={16} />
                Shared history
              </span>
            </div>
          </section>
          <section className="landing-preview">
            <div className="preview-top">
              <span className="eyebrow">The complete case journey</span>
              <ShieldCheck size={24} />
            </div>
            <h2>
              From first document
              <br />
              to final decision.
            </h2>
            {[
              [
                "01",
                "Applicant submits",
                "A private, invited space for details and evidence.",
              ],
              [
                "02",
                "Reviewer investigates",
                "Named ownership, documented checks, clear follow-ups.",
              ],
              [
                "03",
                "Approver signs off",
                "A separate person makes the final decision.",
              ],
              [
                "04",
                "Team stays informed",
                "Reopen a case and pick up exactly where you left off.",
              ],
            ].map(([n, title, copy]) => (
              <div className="journey" key={n}>
                <span>{n}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </div>
              </div>
            ))}
            <div className="preview-foot">
              <span className="dot" />
              Manual review workspace · Pilot release
            </div>
          </section>
        </main>
        <footer className="landing-footer">
          <span>
            Clearcase helps teams organize KYC work. Decisions remain with your
            organization.
          </span>
          <a href="/privacy">Privacy & pilot scope</a>
        </footer>
        {notices}
      </div>
    );
  const filtered = cases.filter(
    (c) =>
      (statusFilter === "all" || c.status === statusFilter) &&
      `${c.title} ${c.applicant_email}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/favicon.svg" alt="" />
          Clearcase<span className="pilot-tag">PILOT</span>
        </a>
        <div className="workspace-picker">
          <label htmlFor="workspace-select">WORKSPACE</label>
          {workspaces.length ? (
            <select
              id="workspace-select"
              disabled={busy}
              value={orgId}
              onChange={(e) => chooseOrg(e.target.value)}
            >
              {workspaces.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : (
            <p>No workspace yet</p>
          )}
          <button
            className="text-link small"
            onClick={() => setModal("workspace")}
          >
            <Plus size={14} />
            New workspace
          </button>
        </div>
        <nav>
          <a className="button secondary" href={orgId ? `/lifecycle?workspace=${orgId}` : "/lifecycle"}>
            <RefreshCw size={18} /> Lifecycle rehearsal
          </a>
          <button
            className={view === "cases" ? "active" : ""}
            onClick={() => navigate("cases")}
          >
            <FolderOpen size={19} />
            Cases{cases.length > 0 && <span>{cases.length}</span>}
          </button>
          <button
            className={view === "applications" ? "active" : ""}
            onClick={() => navigate("applications")}
          >
            <ClipboardCheck size={19} />
            My applications
            {applications.length > 0 && <span>{applications.length}</span>}
          </button>
          {org && (
            <button
              className={view === "team" ? "active" : ""}
              onClick={() => navigate("team")}
            >
              <Users size={19} />
              Team & access
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <a href="/demo/index.html">
            <Eye size={18} />
            Fictional demo
            <ArrowUpRight size={14} />
          </a>
          <a href="/privacy">
            <ShieldCheck size={18} />
            Privacy & pilot scope
          </a>
          <div className="account">
            <div className="avatar">{user.email[0].toUpperCase()}</div>
            <div>
              <strong title={user.email}>{user.email}</strong>
              <small>{org ? human(org.role) : "Applicant account"}</small>
            </div>
            <a
              href="/signout-with-chatgpt?return_to=%2F"
              target="_top"
              aria-label="Sign out"
            >
              <LogOut size={17} />
            </a>
          </div>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <span>
            <span className="muted">Workspace / </span>
            {detail
              ? detail.case.title
              : view === "team"
                ? "Team & access"
                : view === "applications"
                  ? "My applications"
                  : "Cases"}
          </span>
          <span className="secure-label">
            <LockKeyhole size={13} />
            Private workspace
          </span>
        </header>
        <main className="workspace-main" aria-busy={busy}>
          {notices}
          {invite && (
            <div className="invite-banner">
              <div>
                <strong>You have a Clearcase invitation</strong>
                <p>
                  Accept using your invited email address. You are signed in as{" "}
                  {user.email}.
                </p>
              </div>
              <button
                className="button primary"
                disabled={busy}
                onClick={acceptInvite}
              >
                Accept invitation
              </button>
              <button
                className="icon-button"
                aria-label="Dismiss invitation"
                onClick={() => {
                  setInvite("");
                  sessionStorage.removeItem("clearcase.pending-invitation");
                }}
              >
                <X size={18} />
              </button>
            </div>
          )}
          {detail ? (
            <CaseDetail
              key={detail.case.id}
              detail={detail}
              tab={caseTab}
              setTab={setCaseTab}
              busy={busy}
              onBack={back}
              onRefresh={() =>
                act(async () => setDetail(await api("cases/" + detail.case.id)))
              }
              onChange={changeCase}
              onUpload={(file, kind) =>
                act(async () => {
                  if (!file) throw new Error("Choose a file first.");
                  if (file.size > 8 * 1024 * 1024)
                    throw new Error("Choose a file smaller than 8 MB.");
                  const params = new URLSearchParams({
                    name: file.name,
                    kind,
                    version: String(detail.case.version),
                  });
                  const d = await api(
                    `cases/${detail.case.id}/evidence?${params}`,
                    {
                      method: "POST",
                      data: file,
                      headers: { "Content-Type": file.type },
                    },
                  );
                  setDetail(d);
                  setSuccess("Evidence uploaded to private storage.");
                })
              }
              onReinvite={() =>
                act(async () =>
                  showLink(
                    await api(`cases/${detail.case.id}/invite`, {
                      method: "POST",
                      data: {},
                    }),
                    "Applicant invitation",
                  ),
                )
              }
            />
          ) : view === "team" && org ? (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">{org.name}</span>
                  <h1>Team & access</h1>
                  <p>Give each teammate the access they need.</p>
                </div>
                {org.role === "admin" && (
                  <button
                    className="button primary"
                    onClick={() => setModal("teammate")}
                  >
                    <Plus size={17} />
                    Invite teammate
                  </button>
                )}
              </div>
              <div className="role-grid">
                {[
                  [
                    "admin",
                    "Manage access and assignments. Can review or approve, with separate people on each case.",
                  ],
                  [
                    "reviewer",
                    "Investigate assigned cases and request information.",
                  ],
                  [
                    "approver",
                    "Decide assigned cases after a separate reviewer finishes.",
                  ],
                  [
                    "viewer",
                    "Read cases, evidence, and history. No case changes.",
                  ],
                ].map(([role, text]) => (
                  <div className="role-card" key={role}>
                    <strong>{human(role)}</strong>
                    <p>{text}</p>
                  </div>
                ))}
              </div>
              <section className="panel">
                <div className="section-head">
                  <h2>Workspace members</h2>
                  <span className="muted">
                    {team?.members.filter((m) => m.active).length || 0} active
                  </span>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Person</th>
                        <th>Role</th>
                        <th>Access</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {team?.members.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <strong>{m.email}</strong>
                            {m.user_id === user.id && (
                              <span className="you">You</span>
                            )}
                          </td>
                          <td>{human(m.role)}</td>
                          <td>{m.active ? "Active" : "Deactivated"}</td>
                          <td>
                            {org.role === "admin" &&
                              m.active &&
                              m.user_id !== user.id && (
                                <button
                                  className="text-link danger"
                                  disabled={busy}
                                  onClick={() =>
                                    setModal({ type: "deactivate", member: m })
                                  }
                                >
                                  Deactivate
                                </button>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {org.role === "admin" && (
                <section className="panel">
                  <div className="section-head">
                    <h2>Invitations</h2>
                    <span className="muted">Expire after 72 hours</span>
                  </div>
                  {team?.invitations.length ? (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Email</th>
                            <th>Access</th>
                            <th>Status</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {team.invitations.map((i) => (
                            <tr key={i.id}>
                              <td>{i.email}</td>
                              <td>{human(i.role)}</td>
                              <td>
                                {i.accepted_at
                                  ? "Accepted"
                                  : i.revoked_at
                                    ? "Revoked"
                                    : new Date(i.expires_at) < new Date()
                                      ? "Expired"
                                      : "Pending"}
                              </td>
                              <td>
                                {!i.accepted_at &&
                                  !i.revoked_at &&
                                  new Date(i.expires_at) > new Date() && (
                                    <button
                                      className="text-link"
                                      disabled={busy}
                                      onClick={() =>
                                        act(async () => {
                                          await api(
                                            `workspaces/${orgId}/invitations/${i.id}`,
                                            { method: "DELETE" },
                                          );
                                          setTeam(
                                            await api(
                                              `workspaces/${orgId}/team`,
                                            ),
                                          );
                                        })
                                      }
                                    >
                                      Revoke
                                    </button>
                                  )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty icon={Link2} title="No invitations yet">
                      Invite a reviewer and approver to get your first case
                      moving.
                    </Empty>
                  )}
                </section>
              )}
            </>
          ) : view === "applications" ? (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">YOUR SECURE SUBMISSIONS</span>
                  <h1>My applications</h1>
                  <p>
                    Share evidence and respond to requests from your reviewing
                    organization.
                  </p>
                </div>
              </div>
              {applications.length ? (
                <div className="application-grid">
                  {applications.map((c) => (
                    <button
                      className="application-card"
                      key={c.id}
                      onClick={() => openCase(c.id)}
                    >
                      <div className="section-head">
                        <FileText size={23} />
                        <Badge status={c.status} />
                      </div>
                      <h2>{c.title}</h2>
                      <p>{c.organization_name}</p>
                      <div className="card-footer">
                        Open application
                        <ChevronRight size={18} />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <section className="panel">
                  <Empty title="Your applications will appear here">
                    Open the invitation link shared by your reviewing
                    organization and sign in with the invited email address.
                  </Empty>
                </section>
              )}
            </>
          ) : org ? (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">{org.name}</span>
                  <h1>Clarity at every step.</h1>
                  <p>
                    Your team's shared view of evidence, reviews, and decisions.
                  </p>
                </div>
                {org.role === "admin" && (
                  <button
                    className="button primary"
                    onClick={() => setModal("case")}
                  >
                    <Plus size={18} />
                    New case
                  </button>
                )}
              </div>
              <div className="stats-grid">
                {[
                  [
                    "Open cases",
                    cases.filter(
                      (c) => !["approved", "rejected"].includes(c.status),
                    ).length,
                    FolderOpen,
                  ],
                  [
                    "Ready for review",
                    cases.filter((c) => c.status === "submitted").length,
                    Search,
                  ],
                  [
                    "Awaiting approval",
                    cases.filter((c) => c.status === "awaiting_approval")
                      .length,
                    ClipboardCheck,
                  ],
                  [
                    "Approved",
                    cases.filter((c) => c.status === "approved").length,
                    CheckCircle2,
                  ],
                ].map(([label, count, Icon]) => (
                  <div className="stat" key={label}>
                    <span>
                      {label}
                      <Icon size={18} />
                    </span>
                    <strong>{count}</strong>
                  </div>
                ))}
              </div>
              <section className="panel">
                <div className="section-head">
                  <h2>
                    Case register <span className="count">{cases.length}</span>
                  </h2>
                  <button
                    className="icon-button"
                    aria-label="Refresh cases"
                    disabled={busy}
                    onClick={() => act(() => refreshWorkspace())}
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
                <div className="filters">
                  <label className="search">
                    <Search size={17} />
                    <input
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      placeholder="Search cases or applicant emails"
                      aria-label="Search cases"
                    />
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter by status"
                  >
                    <option value="all">All statuses</option>
                    {Object.entries(statusLabels).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                {filtered.length ? (
                  <div className="table-scroll">
                    <table className="case-table">
                      <thead>
                        <tr>
                          <th>Applicant / case</th>
                          <th>Status</th>
                          <th>Risk</th>
                          <th>Updated</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((c) => (
                          <tr key={c.id}>
                            <td>
                              <button
                                className="case-name"
                                onClick={() => openCase(c.id)}
                              >
                                {c.title}
                              </button>
                              <small>{c.applicant_email}</small>
                            </td>
                            <td>
                              <Badge status={c.status} />
                            </td>
                            <td>
                              <span className={"risk " + c.risk}>
                                {human(c.risk)}
                              </span>
                            </td>
                            <td className="muted">{when(c.updated_at)}</td>
                            <td>
                              <button
                                className="icon-button"
                                aria-label={"Open " + c.title}
                                onClick={() => openCase(c.id)}
                              >
                                <ChevronRight size={19} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    title={
                      cases.length
                        ? "No matching cases"
                        : "Your first case starts here"
                    }
                  >
                    {cases.length
                      ? "Try another search or status filter."
                      : "Invite an applicant, assign a reviewer and approver, and keep the whole process in one place."}
                  </Empty>
                )}
              </section>
              <div className="workspace-note">
                <ShieldCheck size={18} />
                <p>
                  Every case action is checked against your workspace role.
                  Uploaded evidence and case history are stored on the server,
                  so authorized teammates can continue on another device.
                </p>
              </div>
            </>
          ) : (
            <section className="welcome panel">
              <div className="welcome-icon">
                <Building2 size={30} />
              </div>
              <span className="eyebrow">WELCOME TO CLEARCASE</span>
              <h1>A home for your team's KYC work.</h1>
              <p>
                Create a workspace to invite your team and applicants. If you
                were invited to submit evidence, use your invitation link.
              </p>
              <button
                className="button primary"
                onClick={() => setModal("workspace")}
              >
                <Plus size={17} />
                Create a workspace
              </button>
              <a className="text-link" href="/demo/index.html">
                Try the fictional demo first
                <ArrowUpRight size={16} />
              </a>
            </section>
          )}
          <footer className="workspace-footer">
            <span>Clearcase · Manual KYC review workspace</span>
            <a href="/privacy">Privacy & pilot scope</a>
          </footer>
        </main>
      </div>
      {modal === "workspace" && (
        <Modal title="Create a workspace" onClose={() => setModal(null)}>
          <p className="muted">
            This creates a private organization. You will be its administrator.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(async () => {
                const o = await api("workspaces", {
                  method: "POST",
                  data: { name: f.get("name") },
                });
                setModal(null);
                setOrgId(o.id);
                setDetail(null);
                setView("cases");
                await refreshWorkspace(o.id);
                setSuccess(
                  "Workspace created. Invite your reviewer and approver from Team & access.",
                );
              });
            }}
          >
            <Field label="Organization name">
              <input
                name="name"
                required
                minLength={2}
                maxLength={100}
                autoFocus
                placeholder="e.g. Acorn Capital"
              />
            </Field>
            <p className="fine">
              Use your organization's policy for collecting and retaining
              evidence. Review the <a href="/privacy">pilot scope</a> before
              using sensitive information.
            </p>
            <button className="button primary" disabled={busy}>
              Create workspace
            </button>
          </form>
        </Modal>
      )}
      {modal === "case" && (
        <Modal title="Invite an applicant" onClose={() => setModal(null)}>
          <p className="muted">
            The applicant gets access only to their own case. Share the
            invitation link after creating it.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(async () => {
                const c = await api(`workspaces/${orgId}/cases`, {
                  method: "POST",
                  data: { title: f.get("title"), email: f.get("email") },
                });
                showLink(c.invite, "Applicant invitation");
                await refreshWorkspace();
                await openCase(c.id);
              });
            }}
          >
            <Field label="Case name">
              <input
                name="title"
                required
                minLength={2}
                maxLength={140}
                placeholder="Applicant or legal entity name"
                autoFocus
              />
            </Field>
            <Field
              label="Applicant's sign-in email"
              hint="They must sign in with this email to accept the invitation."
            >
              <input
                type="email"
                name="email"
                required
                placeholder="applicant@example.com"
              />
            </Field>
            <button className="button primary" disabled={busy}>
              Create case & invitation
            </button>
          </form>
        </Modal>
      )}
      {modal === "teammate" && (
        <Modal title="Invite a teammate" onClose={() => setModal(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(async () => {
                const inv = await api(`workspaces/${orgId}/invitations`, {
                  method: "POST",
                  data: { email: f.get("email"), role: f.get("role") },
                });
                showLink(inv, "Teammate invitation");
                setTeam(await api(`workspaces/${orgId}/team`));
              });
            }}
          >
            <Field label="Teammate's sign-in email">
              <input
                name="email"
                type="email"
                required
                autoFocus
                placeholder="teammate@example.com"
              />
            </Field>
            <Field label="Workspace role">
              <select name="role" defaultValue="reviewer">
                <option value="reviewer">Reviewer</option>
                <option value="approver">Approver</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Administrator</option>
              </select>
            </Field>
            <p className="fine">
              Team members can see all cases in this organization. Only assigned
              reviewers and approvers can perform those actions.
            </p>
            <button className="button primary" disabled={busy}>
              Create invitation
            </button>
          </form>
        </Modal>
      )}
      {modal?.type === "deactivate" && (
        <Modal title="Deactivate teammate?" onClose={() => setModal(null)}>
          <p>
            {modal.member.email} will immediately lose access to this workspace.
            Their previous actions remain in the case history.
          </p>
          <button
            className="button danger-button"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api(`workspaces/${orgId}/members/${modal.member.id}`, {
                  method: "DELETE",
                });
                setModal(null);
                setTeam(await api(`workspaces/${orgId}/team`));
                setSuccess(
                  "Teammate access deactivated. Reassign their open cases.",
                );
              })
            }
          >
            Deactivate access
          </button>
        </Modal>
      )}
      {share && (
        <Modal title={share.title} onClose={() => setShare(null)}>
          <div className="notice info">
            <LockKeyhole size={19} />
            <span>
              This single-use link is bound to the invited email. It expires{" "}
              {when(share.expires)}.
            </span>
          </div>
          <Field label="Share this link privately">
            <textarea
              readOnly
              value={share.url}
              rows={4}
              onFocus={(e) => e.target.select()}
            />
          </Field>
          <button
            className="button primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share.url);
                setSuccess("Invitation link copied.");
              } catch {
                setError("Select and copy the invitation link above.");
              }
            }}
          >
            <Link2 size={17} />
            Copy invitation link
          </button>
          <p className="fine">
            Save the link now. It is not shown again. Applicant links can be
            reissued from their case; teammate links can be revoked and
            replaced.
          </p>
        </Modal>
      )}
      {error && (modal || share) && (
        <div className="floating-error" role="alert">
          <AlertCircle size={17} />
          {error}
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {busy && (
        <div className="saving-indicator" role="status">
          Saving / loading…
        </div>
      )}
    </div>
  );
}
function CaseDetail({
  detail: d,
  tab,
  setTab,
  busy,
  onBack,
  onRefresh,
  onChange,
  onUpload,
  onReinvite,
}) {
  const c = d.case,
    can = d.permissions,
    p = c.profile;
  const [file, setFile] = useState(null),
    [kind, setKind] = useState("identity");
  const person = (id) =>
    d.team.find((m) => m.user_id === id)?.email || "Unassigned / inactive";
  const stage = ["draft", "needs_information"].includes(c.status)
    ? 0
    : c.status === "submitted"
      ? 1
      : c.status === "awaiting_approval"
        ? 2
        : 3;
  return (
    <>
      <button className="text-link back" onClick={onBack}>
        <ArrowLeft size={15} />
        Back to {can.staff ? "cases" : "applications"}
      </button>
      <div className="page-heading case-heading">
        <div>
          <span className="eyebrow">
            CASE {shortId(c.id)} · {d.organization.name}
          </span>
          <h1>{c.title}</h1>
          <p>{c.applicant_email}</p>
        </div>
        <div className="heading-actions">
          <Badge status={c.status} />
          <button
            className="icon-button"
            onClick={onRefresh}
            disabled={busy}
            aria-label="Refresh case"
          >
            <RefreshCw size={18} />
          </button>
          {can.staff && (
            <a className="button secondary" href={`/api/cases/${c.id}/export`}>
              <Download size={16} />
              Export record
            </a>
          )}
        </div>
      </div>
      <div className="case-progress">
        {[
          "Applicant evidence",
          "Reviewer investigation",
          "Separate approval",
          "Decision recorded",
        ].map((label, i) => (
          <div
            key={label}
            className={i < stage ? "done" : i === stage ? "current" : ""}
          >
            <span>{i < stage ? <Check size={14} /> : i + 1}</span>
            {label}
          </div>
        ))}
      </div>
      {c.request_note && (
        <div className="notice info">
          <AlertCircle size={18} />
          <div>
            <strong>Information requested</strong>
            <p>{c.request_note}</p>
          </div>
        </div>
      )}
      <div className="case-tabs">
        <button
          className={tab === "overview" ? "active" : ""}
          onClick={() => setTab("overview")}
        >
          <FileText size={16} />
          {can.applicant ? "Application & evidence" : "Case & evidence"}
        </button>
        {can.staff && (
          <button
            className={tab === "review" ? "active" : ""}
            onClick={() => setTab("review")}
          >
            <ClipboardCheck size={16} />
            Review & decision
          </button>
        )}
        <button
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
        >
          <History size={16} />
          History<span>{d.history.length}</span>
        </button>
      </div>
      {tab === "overview" && (
        <div className="case-columns">
          <div>
            <section className="panel">
              <div className="section-head">
                <h2>Applicant details</h2>
                <span className="muted">
                  {can.edit
                    ? "Complete before submitting"
                    : "Saved application"}
                </span>
              </div>
              {can.edit ? (
                <form
                  key={c.version}
                  className="padded"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    onChange("profile", {
                      ...Object.fromEntries(f),
                      consent: f.get("consent") === "on",
                    });
                  }}
                >
                  <div className="form-grid">
                    <Field label="Legal name">
                      <input
                        name="legal_name"
                        required
                        minLength={2}
                        maxLength={140}
                        defaultValue={p.legal_name || ""}
                      />
                    </Field>
                    <Field label="Applicant type">
                      <select
                        name="entity_type"
                        defaultValue={p.entity_type || "individual"}
                      >
                        <option value="individual">Individual</option>
                        <option value="company">Company</option>
                        <option value="fund">Fund</option>
                      </select>
                    </Field>
                    <Field label="Country / jurisdiction">
                      <input
                        name="country"
                        required
                        minLength={2}
                        maxLength={80}
                        defaultValue={p.country || ""}
                      />
                    </Field>
                    <Field label="Registration number (entities)">
                      <input
                        name="registration_number"
                        maxLength={100}
                        defaultValue={p.registration_number || ""}
                      />
                    </Field>
                  </div>
                  <Field label="Residential or registered address">
                    <textarea
                      name="address"
                      required
                      minLength={5}
                      maxLength={500}
                      defaultValue={p.address || ""}
                    />
                  </Field>
                  <Field
                    label="Ownership & control (companies and funds)"
                    hint="List beneficial owners, ownership percentages and controlling persons."
                  >
                    <textarea
                      name="owners"
                      maxLength={3000}
                      defaultValue={p.owners || ""}
                    />
                  </Field>
                  <Field label="Purpose of the relationship">
                    <textarea
                      name="purpose"
                      required
                      minLength={5}
                      maxLength={1500}
                      defaultValue={p.purpose || ""}
                    />
                  </Field>
                  <label className="checkbox">
                    <input
                      name="consent"
                      type="checkbox"
                      defaultChecked={p.consent || false}
                    />
                    <span>
                      I am authorized to share these details and documents with{" "}
                      {d.organization.name} for this review. I have read the{" "}
                      <a href="/privacy">privacy notice</a>.
                    </span>
                  </label>
                  <button className="button secondary" disabled={busy}>
                    Save applicant details
                  </button>
                </form>
              ) : p.legal_name ? (
                <div className="detail-grid padded">
                  {[
                    ["Legal name", p.legal_name],
                    ["Applicant type", p.entity_type],
                    ["Country", p.country],
                    ["Registration number", p.registration_number],
                    ["Address", p.address],
                    ["Relationship purpose", p.purpose],
                    ["Ownership & control", p.owners],
                  ]
                    .filter(([, v]) => v)
                    .map(([label, value]) => (
                      <div key={label}>
                        <span>{label}</span>
                        <p>{value}</p>
                      </div>
                    ))}
                </div>
              ) : (
                <Empty icon={FileText} title="Waiting for the applicant">
                  Applicant details will appear once they save their submission.
                </Empty>
              )}
            </section>
            <section className="panel">
              <div className="section-head">
                <h2>
                  Evidence <span className="count">{d.evidence.length}</span>
                </h2>
                <span className="secure-label">
                  <LockKeyhole size={12} />
                  Private files
                </span>
              </div>
              {can.edit && (
                <form
                  className="upload-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpload(file, kind);
                  }}
                >
                  <p>
                    Upload identity and address evidence. Companies and funds
                    also need ownership evidence.
                  </p>
                  <div className="form-grid">
                    <Field label="Evidence category">
                      <select
                        value={kind}
                        onChange={(e) => setKind(e.target.value)}
                      >
                        {Object.entries(kindLabels).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field
                      label="Choose a document"
                      hint="PDF, JPEG or PNG · up to 8 MB"
                    >
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png"
                        required
                        onChange={(e) => setFile(e.target.files?.[0])}
                      />
                    </Field>
                  </div>
                  <button className="button secondary" disabled={busy || !file}>
                    <Upload size={16} />
                    Upload evidence
                  </button>
                </form>
              )}
              {d.evidence.length ? (
                <div className="evidence-list">
                  {d.evidence.map((f) => (
                    <div className="evidence-item" key={f.id}>
                      <div className="file-icon">
                        <FileText size={22} />
                      </div>
                      <div>
                        <strong>{f.name}</strong>
                        <p>
                          {kindLabels[f.kind]} · {(f.size / 1024).toFixed(1)} KB
                          · {when(f.created_at)}
                        </p>
                        <details>
                          <summary>File integrity</summary>
                          <code>SHA-256: {f.sha256}</code>
                          <small>
                            Uploaded at case version {f.case_version}. Earlier
                            files are retained when new evidence is added.
                          </small>
                        </details>
                      </div>
                      <a
                        className="icon-button"
                        href={`/api/cases/${c.id}/evidence/${f.id}`}
                        aria-label={"Download " + f.name}
                      >
                        <Download size={19} />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty icon={Upload} title="No evidence uploaded">
                  Files are stored privately and become visible to the reviewing
                  team here.
                </Empty>
              )}
              <div className="panel-foot">
                Downloads require sign-in and case access. Files are not public
                links.
              </div>
            </section>
          </div>
          <aside className="case-side">
            {can.applicant ? (
              <section className="panel padded">
                <span className="eyebrow">YOUR NEXT STEP</span>
                <h2>
                  {can.edit
                    ? "Prepare your submission"
                    : "Your application is with the team"}
                </h2>
                <p className="muted">
                  {can.edit
                    ? "Save your details, upload the required evidence, then submit for review."
                    : "You can read your submitted details, download your evidence, and check progress here."}
                </p>
                {can.edit && (
                  <button
                    className="button primary full"
                    disabled={busy}
                    onClick={() => onChange("submit", {})}
                  >
                    <ArrowUpRight size={17} />
                    Submit for review
                  </button>
                )}
                <p className="fine">
                  Need to correct a submitted document? Ask your reviewing
                  organization to request more information.
                </p>
              </section>
            ) : (
              <section className="panel padded">
                <span className="eyebrow">CASE OWNERSHIP</span>
                <h2>People & timing</h2>
                <dl className="ownership">
                  <dt>Assigned reviewer</dt>
                  <dd>{person(c.reviewer_id)}</dd>
                  <dt>Assigned approver</dt>
                  <dd>{person(c.approver_id)}</dd>
                  <dt>Due date</dt>
                  <dd>{c.due_at || "No due date set"}</dd>
                  <dt>Last updated</dt>
                  <dd>{when(c.updated_at)}</dd>
                </dl>
                {can.admin && !["approved", "rejected"].includes(c.status) && (
                  <details className="assignment">
                    <summary>Manage assignments</summary>
                    <form
                      key={c.version}
                      onSubmit={(e) => {
                        e.preventDefault();
                        onChange(
                          "assign",
                          Object.fromEntries(new FormData(e.currentTarget)),
                        );
                      }}
                    >
                      <Field label="Reviewer">
                        <select
                          name="reviewer_id"
                          required
                          defaultValue={c.reviewer_id || ""}
                        >
                          <option value="">Choose reviewer</option>
                          {d.team
                            .filter((m) =>
                              ["admin", "reviewer"].includes(m.role),
                            )
                            .map((m) => (
                              <option key={m.user_id} value={m.user_id}>
                                {m.email}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Field label="Approver">
                        <select
                          name="approver_id"
                          required
                          defaultValue={c.approver_id || ""}
                        >
                          <option value="">Choose approver</option>
                          {d.team
                            .filter((m) =>
                              ["admin", "approver"].includes(m.role),
                            )
                            .map((m) => (
                              <option key={m.user_id} value={m.user_id}>
                                {m.email}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Field label="Due date">
                        <input
                          type="date"
                          name="due_at"
                          defaultValue={c.due_at || ""}
                        />
                      </Field>
                      <p className="fine">
                        Changing assignments resets the current review. The
                        reviewer and approver must be different people.
                      </p>
                      <button className="button secondary full" disabled={busy}>
                        Save assignments
                      </button>
                    </form>
                  </details>
                )}
                {can.admin &&
                  c.status === "draft" &&
                  !c.applicant_connected && (
                    <button
                      className="text-link"
                      disabled={busy}
                      onClick={onReinvite}
                    >
                      <Link2 size={15} />
                      Reissue applicant invitation
                    </button>
                  )}
              </section>
            )}
            <div className="side-note">
              <ShieldCheck size={22} />
              <strong>Evidence, with context.</strong>
              <p>
                Files, review rationale and decisions stay attached to this
                case. Each change records who acted and when.
              </p>
            </div>
            {can.staff && (
              <button
                className="button secondary full"
                onClick={() => setTab("review")}
              >
                Open review & decision
                <ChevronRight size={17} />
              </button>
            )}
          </aside>
        </div>
      )}
      {tab === "review" && can.staff && (
        <div className="case-columns">
          <div>
            <section className="panel">
              <div className="section-head">
                <h2>Reviewer investigation</h2>
                <Badge status={c.risk} />
              </div>
              <div className="padded">
                <div className="notice info">
                  <Search size={18} />
                  <span>
                    These are your team's manual checks. Clearcase does not run
                    identity, sanctions, PEP, or adverse-media verification.
                    Record the source, date, evidence and rationale for each
                    result.
                  </span>
                </div>
                {can.review && c.status === "submitted" ? (
                  <form
                    key={c.version}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      const checks = Object.fromEntries(
                        Object.keys(checkLabels).map((k) => [
                          k,
                          {
                            result: f.get(k + "_result"),
                            note: f.get(k + "_note"),
                          },
                        ]),
                      );
                      onChange(
                        e.nativeEvent.submitter?.value === "draft"
                          ? "review-draft"
                          : "review",
                        { checks, risk: f.get("risk"), note: f.get("note") },
                      );
                    }}
                  >
                    {Object.entries(checkLabels).map(([k, label]) => (
                      <div className="review-check" key={k}>
                        <Field label={label}>
                          <select
                            name={k + "_result"}
                            required
                            defaultValue={c.checks?.[k]?.result || ""}
                          >
                            <option value="">Select a result</option>
                            <option value="clear">
                              Clear — evidence supports the check
                            </option>
                            <option value="concern">
                              Concern — requires resolution or rejection
                            </option>
                            {!["identity", "screening"].includes(k) && (
                              <option value="not_applicable">
                                Not applicable — explain why
                              </option>
                            )}
                          </select>
                        </Field>
                        <Field label="Evidence, source, date & rationale">
                          <textarea
                            name={k + "_note"}
                            required
                            minLength={10}
                            maxLength={2000}
                            defaultValue={c.checks?.[k]?.note || ""}
                            placeholder="Reference the document or check source, when it was checked, and your finding."
                          />
                        </Field>
                      </div>
                    ))}
                    <Field label="Overall risk">
                      <select
                        name="risk"
                        required
                        defaultValue={c.risk === "unassessed" ? "" : c.risk}
                      >
                        <option value="">Choose risk</option>
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </Field>
                    <Field label="Review conclusion">
                      <textarea
                        name="note"
                        required
                        minLength={20}
                        maxLength={4000}
                        defaultValue={c.review_note || ""}
                        placeholder="Summarize the investigation and explain the recommended outcome."
                      />
                    </Field>
                    <div className="form-actions">
                      <button
                        className="button secondary"
                        type="submit"
                        value="draft"
                        formNoValidate
                        disabled={busy}
                      >
                        Save review draft
                      </button>
                      <button
                        className="button primary"
                        type="submit"
                        value="complete"
                        disabled={busy}
                      >
                        Complete review & send for approval
                        <ArrowUpRight size={17} />
                      </button>
                    </div>
                  </form>
                ) : Object.keys(c.checks || {}).length ? (
                  <>
                    {Object.entries(checkLabels).map(([k, label]) => (
                      <div className="saved-check" key={k}>
                        <div>
                          <strong>{label}</strong>
                          <Badge status={c.checks[k]?.result || "pending"} />
                        </div>
                        <p>{c.checks[k]?.note || "Not reviewed"}</p>
                      </div>
                    ))}
                    <h3>Review conclusion</h3>
                    <p className="pre-wrap">{c.review_note}</p>
                    <p className="fine">
                      Completed by {person(c.reviewed_by)} ·{" "}
                      {when(c.reviewed_at)}
                    </p>
                  </>
                ) : (
                  <Empty
                    icon={Search}
                    title={
                      c.status === "draft"
                        ? "Waiting for a submission"
                        : "Review has not been completed"
                    }
                  >
                    {can.review
                      ? "The review form becomes available after the applicant submits."
                      : "The assigned reviewer will document their investigation here."}
                  </Empty>
                )}
              </div>
            </section>
            <section className="panel">
              <div className="section-head">
                <h2>
                  Decision record{" "}
                  <span className="count">{d.decisions.length}</span>
                </h2>
              </div>
              {d.decisions.length ? (
                <div className="padded">
                  {d.decisions.map((dec) => (
                    <article className="decision" key={dec.id}>
                      <div className="section-head">
                        <Badge status={dec.result} />
                        <small>{when(dec.created_at)}</small>
                      </div>
                      <p>{dec.reason}</p>
                      <small>
                        Signed off by {dec.actor_email} · Case version{" "}
                        {dec.case_version}
                      </small>
                      <details>
                        <summary>
                          View the evidence and review at decision time
                        </summary>
                        <p>
                          Risk: {dec.snapshot.risk}. Reviewer:{" "}
                          {person(dec.reviewer_id)}
                        </p>
                        <p className="pre-wrap">{dec.snapshot.review_note}</p>
                        <ul>
                          {dec.snapshot.evidence.map((f) => (
                            <li key={f.id}>
                              {f.name} · {kindLabels[f.kind]}
                              <code>{f.sha256}</code>
                            </li>
                          ))}
                        </ul>
                        <p className="fine">
                          The full applicant and review snapshot is included in
                          the case export.
                        </p>
                      </details>
                    </article>
                  ))}
                </div>
              ) : (
                <Empty icon={ClipboardCheck} title="No final decision yet">
                  A separate assigned approver can sign off once the reviewer
                  completes their checks.
                </Empty>
              )}
            </section>
          </div>
          <aside className="case-side">
            <section className="panel padded">
              <span className="eyebrow">NEXT ACTION</span>
              <h2>
                {can.approve && c.status === "awaiting_approval"
                  ? "Make a decision"
                  : can.review &&
                      ["submitted", "awaiting_approval"].includes(c.status)
                    ? "Need more information?"
                    : can.reopen
                      ? "Revisit this case"
                      : "Waiting for the next step"}
              </h2>
              {can.approve && c.status === "awaiting_approval" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = Object.fromEntries(new FormData(e.currentTarget));
                    onChange("decision", f);
                  }}
                >
                  <p className="muted">
                    Review all evidence and the investigation before signing
                    off. Approval is blocked while a check has an unresolved
                    concern.
                  </p>
                  <Field label="Decision">
                    <select name="result" required>
                      <option value="">Choose a decision</option>
                      <option value="approved">Approve</option>
                      <option value="rejected">Reject</option>
                      <option value="return_to_review">
                        Return to reviewer
                      </option>
                    </select>
                  </Field>
                  <Field label="Decision rationale">
                    <textarea
                      name="reason"
                      required
                      minLength={20}
                      maxLength={4000}
                      placeholder="Explain the basis for this decision."
                    />
                  </Field>
                  <label className="checkbox">
                    <input type="checkbox" required />
                    <span>
                      I have reviewed this case and am authorized to record this
                      decision.
                    </span>
                  </label>
                  <button className="button primary full" disabled={busy}>
                    Record decision
                  </button>
                </form>
              )}
              {can.review &&
                ["submitted", "awaiting_approval"].includes(c.status) && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onChange("request-information", {
                        note: new FormData(e.currentTarget).get("note"),
                      });
                    }}
                  >
                    <p className="muted">
                      Send a clear request to the applicant. This reopens their
                      submission and resets the review.
                    </p>
                    <Field label="Request visible to the applicant">
                      <textarea
                        name="note"
                        required
                        minLength={10}
                        maxLength={2000}
                        placeholder="Explain exactly which document or detail is needed."
                      />
                    </Field>
                    <button className="button secondary full" disabled={busy}>
                      Request information
                    </button>
                  </form>
                )}
              {can.reopen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onChange("reopen", {
                      reason: new FormData(e.currentTarget).get("reason"),
                    });
                  }}
                >
                  <p className="muted">
                    Start a fresh review while preserving the previous decision
                    and its evidence snapshot.
                  </p>
                  <Field label="Reason for reopening">
                    <textarea
                      name="reason"
                      required
                      minLength={20}
                      maxLength={2000}
                    />
                  </Field>
                  <button className="button secondary full" disabled={busy}>
                    <RefreshCw size={16} />
                    Reopen for review
                  </button>
                </form>
              )}
              {!(can.approve && c.status === "awaiting_approval") &&
                !(
                  can.review &&
                  ["submitted", "awaiting_approval"].includes(c.status)
                ) &&
                !can.reopen && (
                  <p className="muted">
                    Actions appear when the case reaches your assigned step.
                    View the case history for the latest activity.
                  </p>
                )}
            </section>
            <div className="side-note">
              <Users size={22} />
              <strong>Two people. One accountable decision.</strong>
              <p>
                The assigned reviewer investigates. A different authorized
                approver signs off. The server enforces this separation.
              </p>
            </div>
          </aside>
        </div>
      )}
      {tab === "history" && (
        <section className="panel">
          <div className="section-head">
            <h2>Case history</h2>
            <span className="muted">
              {can.staff ? "Complete shared record" : "Application activity"}
            </span>
          </div>
          <div className="timeline">
            {[...d.history].reverse().map((e) => (
              <article key={e.id}>
                <div className="timeline-dot">
                  <History size={14} />
                </div>
                <div>
                  <div className="timeline-title">
                    <h3>{human(e.action)}</h3>
                    <time>{when(e.created_at)}</time>
                  </div>
                  <p>
                    {e.actor_email}
                    {e.case_version ? " · Version " + e.case_version : ""}
                  </p>
                  {(e.detail.note || e.detail.reason) && (
                    <blockquote>{e.detail.note || e.detail.reason}</blockquote>
                  )}
                  {e.detail.name && <p>{e.detail.name}</p>}
                  <details>
                    <summary>Event details</summary>
                    <pre>{JSON.stringify(e.detail, null, 2)}</pre>
                  </details>
                </div>
              </article>
            ))}
          </div>
          <div className="panel-foot">
            History and decisions cannot be edited through the application.
            Times are shown in your device's timezone.
          </div>
        </section>
      )}
    </>
  );
}
