"use client";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  ListChecks,
  SlidersHorizontal,
  Radio,
  Code2,
  ShieldCheck,
  Plus,
  Search,
  ChevronLeft,
  Download,
  FileText,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  X,
  LockKeyhole,
  ArrowRightLeft,
  ClipboardList,
} from "lucide-react";
import {
  initialLifecycle,
  lifecycleCommand,
  activePolicy,
  SCENARIOS,
  FACTORS,
  REGIONS,
  PERSONAS,
  publicCustomer,
  DEMO_NOTICE,
} from "../../lib/lifecycle.mjs";
import { prepareOperations } from "../../lib/lifecycle-operations.mjs";
import { processDeliveries } from "../../lib/delivery.mjs";
import { randomSecret } from "../../lib/secure-transport.mjs";
import { ownerPortal } from "../../lib/ownership.mjs";
import {
  Operations,
  RuleChanges,
  Assistant,
  ReportsPrivacy,
  FeedSimulator,
} from "./operations";
import Ownership from "./ownership";
import Coverage from "./coverage";
import Playground from "./playground";
import CustomerPortal from "./portal";
import VideoReview from "./video";
import { videoReady } from "../../lib/video-review.mjs";
import "./lifecycle.css";

const STORAGE = "clearcase.lifecycle.v1";
const human = (s) => String(s || "—").replaceAll("_", " ");
const date = (s) =>
  s
    ? new Date(s).toLocaleDateString("en", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not scheduled";
const stamp = (s) =>
  s
    ? new Date(s).toLocaleString("en", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const isOpen = (c) => !["completed", "awaiting_customer"].includes(c.workflow);
async function api(path, data, method) {
  const r = await fetch("/api/" + path, {
    method: method || (data ? "POST" : "GET"),
    cache: "no-store",
    headers: data ? { "Content-Type": "application/json" } : {},
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "Request failed.");
  return d;
}
function download(data, name) {
  const u = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function Pill({ value }) {
  const good = [
      "Active",
      "Low",
      "clear",
      "approved",
      "test_received",
      "completed",
    ].includes(value),
    bad = ["Frozen", "Prohibited", "confirmed_match", "Closed"].includes(value);
  return (
    <span className={`lc-pill ${good ? "good" : bad ? "bad" : ""}`}>
      {human(value)}
    </span>
  );
}
function Empty({ title, children }) {
  return (
    <div className="lc-empty">
      <ClipboardList size={32} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
function Drawer({ title, children, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const old = document.activeElement;
    ref.current?.focus();
    const f = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const nodes = ref.current.querySelectorAll(
          "button:not(:disabled),input,select,textarea,a[href]",
        );
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", f);
    return () => {
      document.removeEventListener("keydown", f);
      old?.focus?.();
    };
  }, []);
  return (
    <div className="lc-overlay">
      <section
        className="lc-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <header>
          <h2>{title}</h2>
          <button
            aria-label="Close dialog"
            className="lc-icon"
            onClick={onClose}
          >
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export default function Lifecycle() {
  const [state, setState] = useState(null),
    ref = useRef(null),
    [orgId, setOrgId] = useState(""),
    [actor, setActor] = useState(PERSONAS.admin),
    [team, setTeam] = useState([]),
    [tab, setTab] = useState("overview"),
    [selected, setSelected] = useState(null),
    [detailTab, setDetailTab] = useState("checks"),
    [modal, setModal] = useState(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [scenario, setScenario] = useState("clean"),
    [identityMethod, setIdentityMethod] = useState("default"),
    [region, setRegion] = useState("SG"),
    [organizations, setOrganizations] = useState([]),
    [share, setShare] = useState(null),
    [keys, setKeys] = useState([]),
    [credential, setCredential] = useState(null),
    [ownerId, setOwnerId] = useState(null),
    [loaded, setLoaded] = useState(false);
  const put = (s) => {
    prepareOperations(s);
    ref.current = s;
    setState(s);
  };
  useEffect(() => {
    const org = new URLSearchParams(location.search).get("workspace");
    setOrgId(org || "");
    (async () => {
      try {
        if (org) {
          const d = await api(`workspaces/${org}/lifecycle`);
          put(d.state);
          setActor(d.actor);
          setTeam(d.team);
        } else {
          let cached;
          try {
            cached = JSON.parse(localStorage.getItem(STORAGE) || "null");
          } catch {}
          put(
            cached?.schemaVersion === 1 && cached.mode === "test"
              ? cached
              : initialLifecycle(),
          );
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setLoaded(true);
      }
    })();
    const sync = (e) => {
      if (!org && e.key === STORAGE) {
        try {
          const s = JSON.parse(e.newValue);
          if (s?.schemaVersion === 1) {
            put(s);
            setMessage("Demo updated from another browser tab.");
          }
        } catch {}
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  async function dispatch(command, explicitActor) {
    if (busy) return null;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let next;
      if (orgId) {
        next = (
          await api(`workspaces/${orgId}/lifecycle`, {
            version: ref.current.version,
            command,
          })
        ).state;
      } else {
        const stored = JSON.parse(localStorage.getItem(STORAGE) || "null");
        if (stored && stored.version !== ref.current.version)
          throw new Error("Another tab changed this demo. Reload to continue.");
        next = lifecycleCommand(ref.current, command, explicitActor || actor);
        try {
          localStorage.setItem(STORAGE, JSON.stringify(next));
        } catch {
          throw new Error(
            "Browser storage is full or disabled. Export your record and use a saved team workspace.",
          );
        }
      }
      put(next);
      return next;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    setBusy(true);
    try {
      if (orgId) {
        const d = await api(`workspaces/${orgId}/lifecycle`);
        put(d.state);
        setActor(d.actor);
        setTeam(d.team);
      } else {
        const d = JSON.parse(localStorage.getItem(STORAGE) || "null");
        if (d) put(d);
      }
      setError("");
      setMessage("Latest saved state loaded.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function showWorkspaces() {
    setError("");
    try {
      const d = await api("workspaces");
      setOrganizations(d.organizations);
      setModal("workspaces");
    } catch {
      setModal("signin");
    }
  }
  async function portal(c, personId) {
    setError("");
    if (!orgId) {
      if (personId) {
        setOwnerId(personId);
        setModal("owner");
        setActor(PERSONAS.customer);
        return;
      }
      setDetailTab("customer");
      setActor(PERSONAS.customer);
      return;
    }
    try {
      const d = await api(`workspaces/${orgId}/lifecycle/portal`, {
        customerId: c.id,
        ownerId: personId,
      });
      setShare(d);
      setModal("share");
    } catch (e) {
      setError(e.message);
    }
  }
  async function loadKeys() {
    if (!orgId) return;
    try {
      setKeys((await api(`workspaces/${orgId}/lifecycle/keys`)).keys);
    } catch (e) {
      setError(e.message);
    }
  }
  async function createKey() {
    setBusy(true);
    try {
      const d = await api(`workspaces/${orgId}/lifecycle/keys`, {
        label: "Fintech test integration",
      });
      setCredential(d);
      await loadKeys();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const operationRequest = (path, data, method) =>
    api(`workspaces/${orgId}/lifecycle/${path}`, data, method);
  async function process(minutes = 0) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const until = new Date(
        Math.max(Date.parse(ref.current.clock), Date.now()) + minutes * 60000,
      ).toISOString();
      let next;
      if (orgId) {
        next = (
          await operationRequest("process", {
            version: ref.current.version,
            until,
          })
        ).state;
      } else {
        const stored = JSON.parse(localStorage.getItem(STORAGE) || "null");
        if (stored && stored.version !== ref.current.version)
          throw new Error("Another tab changed this demo. Reload first.");
        const key = randomSecret();
        const tick = lifecycleCommand(
          ref.current,
          { type: "operations.tick", until },
          actor,
        );
        next = (await processDeliveries(tick, { key, actor })).state;
        localStorage.setItem(STORAGE, JSON.stringify(next));
      }
      put(next);
      setMessage(
        "Processor completed. Inspect the delivery queue and verified inbox below.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const nav = (next) => {
    setTab(next);
    setSelected(null);
    setError("");
    setMessage("");
    if (next === "integrations" && orgId && actor.role === "admin") loadKeys();
  };
  const open = (c) => {
    setSelected(c.id);
    setDetailTab("checks");
    setError("");
  };
  const c = state?.customers.find((c) => c.id === selected);
  const canCreate = ["admin", "reviewer"].includes(actor.role),
    canSign = ["admin", "approver"].includes(actor.role);
  const runCreate = async () => {
    const next = await dispatch({
      type: "customer.create",
      scenario,
      region,
      identityMethod: identityMethod === "default" ? undefined : identityMethod,
    });
    if (next) {
      setModal(null);
      setSelected(next.customers[0].id);
      setDetailTab("customer");
      if (!orgId) setActor(PERSONAS.customer);
    }
  };
  const start = () => {
    if (!orgId) setActor(PERSONAS.admin);
    setModal("create");
  };
  const exportRecord = () => {
    if (orgId)
      window.location.href = `/api/workspaces/${orgId}/lifecycle/export`;
    else
      download(
        {
          format: "clearcase-lifecycle-test-v1",
          exportedAt: new Date().toISOString(),
          state,
        },
        "clearcase-demo-record.json",
      );
  };
  const tabs = [
    ["overview", "Overview", LayoutDashboard],
    ["customers", "Customers", Users],
    ["queue", "Review queue", ListChecks],
    ["policies", "Policies & rules", SlidersHorizontal],
    ["monitoring", "Monitoring", Radio],
    ["integrations", "Integrations", Code2],
    ["operations", "Operations & recovery", RefreshCw],
    ["changes", "Rule changes", SlidersHorizontal],
    ["assistant", "Case assistant", FileText],
    ["reports", "Reports & privacy", ClipboardList],
    ["readiness", "Proposal coverage", ShieldCheck],
  ];
  if (!loaded)
    return (
      <main className="lc lc-loading">
        <ShieldCheck />
        <h1>Opening Clearcase…</h1>
      </main>
    );
  if (!state)
    return (
      <main className="lc lc-hosted">
        <div className="lc-card">
          <h1>Workspace unavailable</h1>
          <p role="alert">{error}</p>
          <a
            className="lc-btn"
            href="/signin-with-chatgpt?return_to=%2Flifecycle"
          >
            Sign in
          </a>
          <a href="/lifecycle">Open the public demo</a>
        </div>
      </main>
    );
  const active = state.customers.filter((c) => c.status === "Active").length,
    queue = state.customers.filter(isOpen),
    automatic = state.customers
      .flatMap((c) => c.decisions)
      .filter((d) => d.automatic && d.result === "approved").length;
  return (
    <div className="lc lc-shell">
      <aside className="lc-sidebar">
        <a className="lc-wordmark" href="/">
          <img src="/favicon.svg" alt="" />
          Clearcase<span>FOR FINTECHS</span>
        </a>
        <div className="lc-tenant">
          <div className="lc-avatar">{state.brand.name[0]}</div>
          <div>
            <strong>{state.brand.name}</strong>
            <small>
              {orgId ? "Saved team rehearsal" : "Interactive product demo"}
            </small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {tabs.map(([id, label, Icon]) => (
            <button
              className={tab === id && !selected ? "active" : ""}
              key={id}
              onClick={() => nav(id)}
            >
              <Icon size={19} />
              {label}
              {id === "queue" && queue.length > 0 && <b>{queue.length}</b>}
            </button>
          ))}
        </nav>
        <div className="lc-sidebar-bottom">
          <a href={orgId ? `/workspace?workspace=${orgId}` : "/workspace"}>
            <LockKeyhole size={17} />
            Manual case workspace
          </a>
          <a href="/demo/">
            <ExternalLink size={17} />
            Earlier demo
          </a>
          <button onClick={showWorkspaces}>
            <Users size={17} />
            {orgId ? "Switch workspace" : "Open saved workspace"}
          </button>
          <div className="lc-footnote">
            Payment & e-money workflows
            <br />
            Luxembourg · Singapore
          </div>
        </div>
      </aside>
      <div className="lc-main">
        <header className="lc-topbar">
          <div>
            <span className="lc-mode">TEST MODE</span>
            <span className="lc-topbar-note">
              {orgId
                ? "Saved to your team workspace"
                : "Saved in this browser only"}
            </span>
          </div>
          <div className="lc-actions">
            {orgId ? (
              <span className="lc-actor">
                {actor.label} · {human(actor.role)}
              </span>
            ) : (
              <label className="lc-persona">
                <span>Acting as</span>
                <select
                  aria-label="Demo role"
                  value={actor.role}
                  onChange={(e) => {
                    setActor(PERSONAS[e.target.value]);
                    setError("");
                  }}
                >
                  {Object.entries(PERSONAS).map(([key, p]) => (
                    <option key={key} value={key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="lc-icon"
              aria-label="Reload saved state"
              onClick={reload}
              disabled={busy}
            >
              <RefreshCw size={18} />
            </button>
          </div>
        </header>
        <div className="lc-mobile-links">
          <button onClick={showWorkspaces}>
            {orgId ? "Switch workspace" : "Open saved workspace"}
          </button>
          <a href={orgId ? `/workspace?workspace=${orgId}` : "/workspace"}>
            Manual case workspace
          </a>
        </div>
        <div className="lc-banner">
          <ShieldCheck size={16} />
          {DEMO_NOTICE}
        </div>
        <main className="lc-content">
          {state.recovery?.approvalHold && (
            <div className="lc-callout">
              Recovered workspace · automatic approvals and scheduled processing
              are held for independent acceptance in Operations & recovery.
            </div>
          )}
          {error && (
            <div className="lc-error" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}
          {message && (
            <div className="lc-success" role="status">
              {message}
            </div>
          )}
          {c ? (
            <>
              <button className="lc-back" onClick={() => setSelected(null)}>
                <ChevronLeft size={17} />
                Back to {tab === "queue" ? "review queue" : "customers"}
              </button>
              <div className="lc-page-head">
                <div>
                  <div className="lc-eyebrow">
                    {REGIONS[c.region]} ·{" "}
                    {c.kind === "business" ? "KYB PREVIEW" : "CONSUMER KYC"} ·
                    FICTIONAL CASE
                  </div>
                  <h1>{c.name}</h1>
                  <p>
                    {human(c.workflow)} <span className="lc-separator">/</span>{" "}
                    {c.id.slice(0, 8).toUpperCase()}
                  </p>
                </div>
                <div className="lc-actions">
                  <Pill value={c.status} />
                  <button className="lc-btn secondary" onClick={exportRecord}>
                    <Download size={16} />
                    Export record
                  </button>
                </div>
              </div>
              <div className="lc-case-summary">
                <div>
                  <small>Risk tier</small>
                  <strong>
                    {c.risk?.tier || "Not assessed"}
                    {c.risk && <span>{c.risk.score.toFixed(2)} / 3</span>}
                  </strong>
                </div>
                <div>
                  <small>Policy at assessment</small>
                  <strong>
                    {c.policy.id}
                    <span>
                      {c.policy.status === "approved"
                        ? "Signed test policy"
                        : "Draft · human review required"}
                    </span>
                  </strong>
                </div>
                <div>
                  <small>Next periodic review</small>
                  <strong>
                    {date(c.nextReview)}
                    <span>{c.limits}</span>
                  </strong>
                </div>
              </div>
              <div
                className="lc-tabs"
                role="tablist"
                aria-label="Case sections"
              >
                {[
                  ["checks", "Checks & evidence"],
                  ["customer", "Customer journey"],
                  ["review", "Investigation & decision"],
                  ["history", "Audit history"],
                  ...(c.kind === "business"
                    ? [["ownership", "Ownership & people"]]
                    : []),
                ].map(([id, label]) => (
                  <button
                    role="tab"
                    aria-selected={detailTab === id}
                    key={id}
                    onClick={() => setDetailTab(id)}
                    className={detailTab === id ? "active" : ""}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {detailTab === "customer" &&
                (orgId ? (
                  <div className="lc-card">
                    <h2>Hosted customer journey</h2>
                    <p>
                      The single-use customer link can be opened on another
                      device. It shows only this fictional customer’s details
                      and outstanding request.
                    </p>
                    <div className="lc-actions">
                      <button
                        className="lc-btn"
                        onClick={() => portal(c)}
                        disabled={
                          !canCreate ||
                          publicCustomer(c, state.brand).step === "result"
                        }
                      >
                        Create customer link
                      </button>
                      <button className="lc-btn secondary" onClick={reload}>
                        Refresh after submission
                      </button>
                    </div>
                    <CustomerPortal
                      key={c.id + "-" + c.workflow}
                      customer={publicCustomer(c, state.brand)}
                      onSubmit={() => {}}
                      readOnly
                      readOnlyMessage="This is a staff preview. Open the single-use customer link above to submit."
                    />
                  </div>
                ) : (
                  <div>
                    <div className="lc-inline-notice">
                      Customer view is separate from the staff case.{" "}
                      {actor.role !== "customer" && (
                        <button onClick={() => setActor(PERSONAS.customer)}>
                          Switch to Customer
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setActor(PERSONAS.reviewer);
                          setDetailTab("review");
                        }}
                      >
                        Return as Analyst
                      </button>
                    </div>
                    <CustomerPortal
                      key={c.id + "-" + c.workflow}
                      customer={publicCustomer(c, state.brand)}
                      busy={busy}
                      readOnly={actor.role !== "customer"}
                      onSubmit={async (data) => {
                        const step = publicCustomer(c, state.brand).step;
                        await dispatch({
                          type:
                            step === "information"
                              ? "customer.supply"
                              : step === "refresh"
                                ? "customer.refresh"
                                : "customer.submit",
                          customerId: c.id,
                          ...data,
                        });
                      }}
                    />
                  </div>
                ))}
              {detailTab === "ownership" && (
                <Ownership
                  customer={c}
                  actor={actor}
                  busy={busy}
                  dispatch={dispatch}
                  onOwner={(id) => portal(c, id)}
                />
              )}
              {detailTab === "checks" && (
                <div className="lc-two-col">
                  <div className="lc-stack">
                    <section className="lc-card">
                      <div className="lc-section-head">
                        <h2>Verification results</h2>
                        <span className="lc-pill">Simulated providers</span>
                      </div>
                      {!c.checks.length ? (
                        <Empty title="Waiting for the customer">
                          Complete the customer journey to generate synthetic
                          verification evidence.
                          <button
                            className="lc-btn secondary"
                            onClick={() => setDetailTab("customer")}
                          >
                            Open customer journey
                          </button>
                        </Empty>
                      ) : (
                        c.checks.map((check) => (
                          <div className="lc-check-row" key={check.id}>
                            <div className="lc-check-icon">
                              {check.status === "clear" ? (
                                <CheckCircle2 />
                              ) : (
                                <AlertTriangle />
                              )}
                            </div>
                            <div>
                              <strong>{check.title}</strong>
                              <p>{check.source}</p>
                              <small>
                                {check.rule} · {stamp(check.checkedAt)}
                              </small>
                            </div>
                            <Pill value={check.status} />
                          </div>
                        ))
                      )}
                    </section>
                    <section className="lc-card">
                      <h2>Evidence library</h2>
                      <p className="lc-muted">
                        Synthetic records retained with each decision. Expand a
                        record to inspect its source.
                      </p>
                      {c.evidence.map((e) => (
                        <details className="lc-evidence" key={e.id}>
                          <summary>
                            <FileText size={18} />
                            <strong>{e.title}</strong>
                            <span>Demo</span>
                          </summary>
                          <p>{e.content}</p>
                          <dl>
                            <dt>Source</dt>
                            <dd>{e.source}</dd>
                            <dt>Received</dt>
                            <dd>{stamp(e.receivedAt)}</dd>
                            <dt>Evidence ID</dt>
                            <dd className="lc-mono">{e.id}</dd>
                            <dt>Visibility</dt>
                            <dd>
                              {e.customerVisible
                                ? "Customer and team"
                                : "Internal team only"}
                            </dd>
                          </dl>
                        </details>
                      ))}
                      {!c.evidence.length && (
                        <p className="lc-muted">
                          Evidence appears after submission.
                        </p>
                      )}
                    </section>
                    {c.kind === "business" && (
                      <section className="lc-card">
                        <h2>Ownership & control</h2>
                        <p>
                          Required owners, directors and control persons have
                          separate verification journeys.
                        </p>
                        <button
                          className="lc-btn secondary"
                          onClick={() => setDetailTab("ownership")}
                        >
                          Open ownership & people
                        </button>
                      </section>
                    )}
                  </div>
                  <div className="lc-stack">
                    <section className="lc-card">
                      <h2>Explainable risk assessment</h2>
                      {c.risk ? (
                        <>
                          <div className="lc-score">
                            <strong>{c.risk.score.toFixed(2)}</strong>
                            <span>
                              / 3<Pill value={c.risk.tier} />
                            </span>
                          </div>
                          {c.risk.factors.map((f) => (
                            <div className="lc-factor" key={f.key}>
                              <div>
                                <span>{f.label}</span>
                                <strong>
                                  {f.score} × {f.weight}%
                                </strong>
                              </div>
                              <div className="lc-bar">
                                <i
                                  style={{ width: `${(f.score / 3) * 100}%` }}
                                />
                              </div>
                            </div>
                          ))}
                          {c.risk.hardRules.map((r) => (
                            <p className="lc-callout" key={r}>
                              {r}
                            </p>
                          ))}
                          <p className="lc-muted">
                            Deterministic scoring. No AI model makes this
                            decision. Consumer business-profile factor is zero;
                            weights are not renormalized.
                          </p>
                        </>
                      ) : (
                        <p>Available after the customer submits.</p>
                      )}
                    </section>
                    <section className="lc-card">
                      <h2>What happens next</h2>
                      <p>
                        {c.workflow === "completed"
                          ? "Explore a monitoring event to see how an existing customer enters a new review."
                          : c.workflow === "awaiting_customer"
                            ? "Complete the fictional customer journey."
                            : c.workflow === "awaiting_approval"
                              ? "The assigned approver must review the evidence and sign off."
                              : "Investigate outstanding checks, record your findings, then route the case to a separate approver."}
                      </p>
                      <button
                        className="lc-btn secondary"
                        onClick={() =>
                          setDetailTab(
                            c.workflow === "awaiting_customer"
                              ? "customer"
                              : "review",
                          )
                        }
                      >
                        Open next step
                      </button>
                    </section>
                  </div>
                </div>
              )}
              {detailTab === "review" && (
                <ReviewPanel
                  key={c.id}
                  c={c}
                  actor={actor}
                  team={team}
                  saved={!!orgId}
                  busy={busy}
                  dispatch={dispatch}
                  portal={portal}
                  setActor={setActor}
                />
              )}
              {detailTab === "history" && (
                <div className="lc-two-col">
                  <section className="lc-card">
                    <h2>Complete event history</h2>
                    <p className="lc-muted">
                      {orgId
                        ? "Server audit records are append-only through the application."
                        : "Browser-local rehearsal history; export before resetting."}
                    </p>
                    <Timeline
                      events={state.events.filter((e) => e.customerId === c.id)}
                    />
                  </section>
                  <section className="lc-card">
                    <h2>Decision snapshots</h2>
                    {c.decisions.length ? (
                      c.decisions.map((d) => (
                        <details className="lc-evidence" key={d.id}>
                          <summary>
                            <Pill value={d.result} />
                            <strong>
                              {d.automatic ? "Policy engine" : d.actor.label}
                            </strong>
                          </summary>
                          <p>{d.reason}</p>
                          <p>
                            {stamp(d.at)} · {d.snapshot.policy.id} ·{" "}
                            {d.snapshot.risk.tier}
                          </p>
                          <p>
                            {d.snapshot.evidence.length} evidence records
                            retained in this snapshot.
                          </p>
                          <button
                            className="lc-btn secondary"
                            onClick={() => download(d, `decision-${d.id}.json`)}
                          >
                            Download decision snapshot
                          </button>
                        </details>
                      ))
                    ) : (
                      <Empty title="No decision yet">
                        An automatic or signed decision will be retained here.
                      </Empty>
                    )}
                  </section>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="lc-page-head">
                <div>
                  <div className="lc-eyebrow">
                    CUSTOMER LIFECYCLE MANAGEMENT
                  </div>
                  <h1>{tabs.find((t) => t[0] === tab)?.[1]}</h1>
                  <p>
                    {
                      {
                        overview: "From first check to ongoing confidence.",
                        customers:
                          "Every customer, every review, one continuous record.",
                        queue:
                          "Focus your team on the decisions that need judgment.",
                        policies:
                          "Explicit rules. Versioned policies. Accountable decisions.",
                        monitoring:
                          "Keep customer information current after onboarding.",
                        integrations:
                          "Connect the customer journey to your product.",
                        operations:
                          "Run the workflow, exercise failures and verify recovery.",
                        changes:
                          "Review proposed changes before they become active policy.",
                        assistant:
                          "Trace every explanation to explicit rules and evidence.",
                        reports:
                          "Understand your queue and rehearse privacy operations.",
                        readiness:
                          "A clear view of what works and what comes next.",
                      }[tab]
                    }
                  </p>
                </div>
                <div className="lc-actions">
                  <button className="lc-btn secondary" onClick={exportRecord}>
                    <Download size={16} />
                    Export
                  </button>
                  <button
                    className="lc-btn"
                    onClick={start}
                    disabled={!!orgId && !canCreate}
                  >
                    <Plus size={17} />
                    New journey
                  </button>
                </div>
              </div>
              {tab === "overview" && (
                <>
                  <div className="lc-stats">
                    {[
                      [
                        "Customers",
                        state.customers.length,
                        "Across both jurisdictions",
                      ],
                      ["Active", active, "Approved demonstration accounts"],
                      [
                        "Needs attention",
                        queue.length,
                        "Open reviews and evidence gaps",
                      ],
                      [
                        "Automatic approvals",
                        automatic,
                        "Under a signed test policy",
                      ],
                    ].map(([label, value, sub]) => (
                      <div className="lc-stat" key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                        <small>{sub}</small>
                      </div>
                    ))}
                  </div>
                  <section className="lc-start-card">
                    <div>
                      <span className="lc-eyebrow">
                        YOUR END-TO-END WALKTHROUGH
                      </span>
                      <h2>A customer journey you can actually run.</h2>
                      <p>
                        Set a policy, onboard a fictional customer, resolve an
                        exception, then bring them back for a refresh.
                      </p>
                      <div className="lc-actions">
                        <button className="lc-btn" onClick={start}>
                          Start a journey
                        </button>
                        <button
                          className="lc-btn secondary"
                          onClick={() => nav("policies")}
                        >
                          Configure test policy
                        </button>
                      </div>
                    </div>
                    <div className="lc-journey-map">
                      {[
                        ["Policy", "Sign the rules"],
                        ["Onboard", "Collect & check"],
                        ["Decide", "Approve or investigate"],
                        ["Monitor", "Review changes"],
                      ].map(([name, desc], i) => (
                        <div key={name}>
                          <span>{i + 1}</span>
                          <div>
                            <strong>{name}</strong>
                            <small>{desc}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="lc-card">
                    <h2>Explore the advanced workflows</h2>
                    <p>
                      Run an attended-video rehearsal, investigate an owner
                      exception, or practice recovery and privacy operations.
                      Every check uses fixed fictional evidence.
                    </p>
                    <div className="lc-actions">
                      <button
                        className="lc-btn secondary"
                        disabled={!!orgId && !canCreate}
                        onClick={() => {
                          if (!orgId) setActor(PERSONAS.admin);
                          setRegion("LU");
                          setIdentityMethod("video");
                          setScenario("clean");
                          setModal("create");
                        }}
                      >
                        Try video review
                      </button>
                      <button
                        className="lc-btn secondary"
                        disabled={!!orgId && !canCreate}
                        onClick={() => {
                          if (!orgId) setActor(PERSONAS.admin);
                          setRegion("SG");
                          setIdentityMethod("default");
                          setScenario("merchant");
                          setModal("create");
                        }}
                      >
                        Try owner verification
                      </button>
                      <button
                        className="lc-text-button"
                        onClick={() => nav("operations")}
                      >
                        Open recovery tools
                      </button>
                    </div>
                  </section>
                  <div className="lc-two-col">
                    <section className="lc-card">
                      <div className="lc-section-head">
                        <h2>Recent customers</h2>
                        <button
                          className="lc-text-button"
                          onClick={() => nav("customers")}
                        >
                          View all
                        </button>
                      </div>
                      <CustomerList
                        customers={state.customers.slice(0, 5)}
                        open={open}
                      />
                    </section>
                    <section className="lc-card">
                      <h2>Workspace activity</h2>
                      {state.events.length ? (
                        <Timeline events={state.events.slice(-5)} compact />
                      ) : (
                        <Empty title="Your story starts here">
                          A complete history builds as you move through the
                          journey.
                        </Empty>
                      )}
                    </section>
                  </div>
                </>
              )}
              {["customers", "queue"].includes(tab) && (
                <section className="lc-card">
                  <div className="lc-list-tools">
                    <label className="lc-search">
                      <Search size={18} />
                      <input
                        aria-label="Search customers"
                        placeholder="Search by name or case ID…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Filter jurisdiction"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="all">All jurisdictions</option>
                      <option value="SG">Singapore</option>
                      <option value="LU">Luxembourg</option>
                    </select>
                  </div>
                  <CustomerList
                    customers={(tab === "queue"
                      ? queue
                      : state.customers
                    ).filter(
                      (c) =>
                        (filter === "all" || c.region === filter) &&
                        `${c.name} ${c.id}`
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                    )}
                    open={open}
                  />
                </section>
              )}
              {tab === "policies" && (
                <Policies
                  state={state}
                  actor={actor}
                  busy={busy}
                  dispatch={dispatch}
                  saved={!!orgId}
                  setActor={setActor}
                  open={open}
                />
              )}
              {tab === "monitoring" && (
                <Monitoring
                  state={state}
                  actor={actor}
                  busy={busy}
                  dispatch={dispatch}
                  open={open}
                />
              )}
              {tab === "integrations" && (
                <Integrations
                  state={state}
                  saved={!!orgId}
                  actor={actor}
                  orgId={orgId}
                  credential={credential}
                  keys={keys}
                  createKey={createKey}
                  loadKeys={loadKeys}
                  setError={setError}
                  dispatch={dispatch}
                  showWorkspaces={showWorkspaces}
                  reload={reload}
                />
              )}
              {tab === "operations" && (
                <Operations
                  state={state}
                  actor={actor}
                  dispatch={dispatch}
                  busy={busy}
                  process={process}
                  orgId={orgId}
                  request={operationRequest}
                  onState={put}
                />
              )}
              {tab === "changes" && (
                <RuleChanges
                  state={state}
                  actor={actor}
                  dispatch={dispatch}
                  busy={busy}
                  open={open}
                  setActor={setActor}
                  saved={!!orgId}
                  personas={PERSONAS}
                />
              )}
              {tab === "assistant" && (
                <Assistant
                  state={state}
                  actor={actor}
                  dispatch={dispatch}
                  busy={busy}
                />
              )}
              {tab === "reports" && (
                <ReportsPrivacy
                  state={state}
                  actor={actor}
                  dispatch={dispatch}
                  busy={busy}
                  open={open}
                />
              )}
              {tab === "readiness" && <Coverage />}
            </>
          )}
          <footer className="lc-content-footer">
            <span>Clearcase · Built for payment & e-money workflows</span>
            <a href="/privacy">Privacy & scope</a>
            <span>Demo clock: {date(state.clock)}</span>
          </footer>
        </main>
      </div>
      {modal === "owner" && c && ownerId && (
        <Drawer
          title="Fictional owner verification"
          onClose={() => setModal(null)}
        >
          <CustomerPortal
            key={ownerId}
            customer={ownerPortal(c, ownerId, state.brand)}
            busy={busy}
            error={error}
            onSubmit={async (data) => {
              await dispatch(
                { type: "owner.submit", customerId: c.id, ownerId, ...data },
                PERSONAS.customer,
              );
            }}
          />
          <button
            className="lc-btn secondary"
            onClick={() => {
              setModal(null);
              setActor(PERSONAS.reviewer);
            }}
          >
            Return to ownership review
          </button>
        </Drawer>
      )}
      {modal === "create" && (
        <Drawer title="Start a customer journey" onClose={() => setModal(null)}>
          <p className="lc-muted">
            Choose a fictional scenario. Every result and evidence record is
            simulated.
          </p>
          <label className="lc-field">
            Jurisdiction
            <select
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                setIdentityMethod("default");
              }}
            >
              <option value="SG">Singapore · payments</option>
              <option value="LU">Luxembourg · payments & e-money</option>
            </select>
          </label>
          <label className="lc-field">
            Simulated identity method
            <select
              value={identityMethod}
              onChange={(e) => setIdentityMethod(e.target.value)}
            >
              <option value="default">
                {region === "SG"
                  ? "Myinfo · default"
                  : "Document & liveness · default"}
              </option>
              {region === "SG" ? (
                <option value="document_liveness">
                  Document & liveness · non-Singpass fallback
                </option>
              ) : (
                <option value="eidas">
                  eIDAS digital identity · alternative
                </option>
              )}
              {region === "LU" && (
                <option value="video">
                  Attended video · scripted operator review
                </option>
              )}
            </select>
          </label>
          <div className="lc-scenarios">
            {SCENARIOS.map((s) => (
              <button
                className={scenario === s.id ? "selected" : ""}
                key={s.id}
                onClick={() => setScenario(s.id)}
              >
                <span className="lc-scenario-radio" />
                <div>
                  <strong>{s.name}</strong>
                  <p>{s.description}</p>
                  <span>{s.expected}</span>
                </div>
              </button>
            ))}
          </div>
          {identityMethod === "video" && (
            <p className="lc-callout">
              Video journeys always require an assigned operator and separate
              approval, including the straightforward scenario. A scripted
              result replaces live video.
            </p>
          )}
          {activePolicy(state, region).status !== "approved" && (
            <div className="lc-callout">
              This jurisdiction’s policy is still a draft. Automatic approval is
              disabled until you sign it in Policies & rules.
            </div>
          )}
          <button
            className="lc-btn wide"
            disabled={busy || !canCreate}
            onClick={runCreate}
          >
            Create fictional session
          </button>
          {!canCreate && (
            <p>Switch to Administrator or Analyst to create a journey.</p>
          )}
        </Drawer>
      )}
      {modal === "workspaces" && (
        <Drawer
          title="Open a saved team workspace"
          onClose={() => setModal(null)}
        >
          <p>
            Saved rehearsals are separate from this browser’s demo. Team
            permissions and separate approvals are enforced on the server.
          </p>
          {organizations.map((o) => (
            <a
              className="lc-workspace-link"
              key={o.id}
              href={`/lifecycle?workspace=${o.id}`}
            >
              <strong>{o.name}</strong>
              <span>
                {o.role}
                <ExternalLink size={16} />
              </span>
            </a>
          ))}
          {!organizations.length && <p>You don’t have a team workspace yet.</p>}
          <a className="lc-btn" href="/workspace">
            Create or manage workspaces
          </a>
        </Drawer>
      )}
      {modal === "signin" && (
        <Drawer title="Save and collaborate" onClose={() => setModal(null)}>
          <p>
            Sign in to create a team workspace. Your team can reopen saved
            fictional cases on another device and use hosted customer links and
            the test API.
          </p>
          <a
            className="lc-btn"
            href="/signin-with-chatgpt?return_to=%2Fworkspace"
            target="_top"
          >
            Sign in with ChatGPT
          </a>
          <p className="lc-muted">
            The public demonstration remains available without an account.
          </p>
        </Drawer>
      )}
      {modal === "share" && (
        <Drawer title="Customer link ready" onClose={() => setModal(null)}>
          <div className="lc-callout">
            Fictional session only. This link expires {stamp(share.expiresAt)}{" "}
            and allows one submission.
          </div>
          <label className="lc-field">
            Private demonstration link
            <textarea readOnly value={share.url} />
          </label>
          <div className="lc-actions">
            <a
              className="lc-btn"
              target="_blank"
              rel="noreferrer"
              href={share.url}
            >
              Open customer portal
            </a>
            <button
              className="lc-btn secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(share.url);
                  setMessage("Customer link copied.");
                  setModal(null);
                } catch {
                  setError(
                    "Copy is unavailable. Select and copy the link manually.",
                  );
                }
              }}
            >
              Copy link
            </button>
          </div>
          <p>
            No email is sent. Share the link yourself, then reload the staff
            workspace after submission.
          </p>
        </Drawer>
      )}
    </div>
  );
}

function CustomerList({ customers, open }) {
  return customers.length ? (
    <div className="lc-table-wrap">
      <table className="lc-table">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Jurisdiction</th>
            <th>Status</th>
            <th>Risk</th>
            <th>Next step</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((c) => (
            <tr key={c.id}>
              <td>
                <button className="lc-name" onClick={() => open(c)}>
                  {c.name}
                  <small>
                    {c.kind === "business"
                      ? "Business · preview"
                      : "Individual"}{" "}
                    · {c.id.slice(0, 8)}
                  </small>
                </button>
              </td>
              <td>{REGIONS[c.region]}</td>
              <td>
                <Pill value={c.status} />
              </td>
              <td>{c.risk?.tier || "—"}</td>
              <td>
                <button className="lc-text-button" onClick={() => open(c)}>
                  {human(c.workflow)}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty title="No customers here yet">
      Create a journey to start, or adjust your search.
    </Empty>
  );
}
function Timeline({ events, compact = false }) {
  return (
    <ol className="lc-timeline">
      {[...events].reverse().map((e) => (
        <li key={e.id}>
          <span className="lc-event-mark" />
          <div>
            <strong>{human(e.type)}</strong>
            <p>
              {e.actor.label} · {stamp(e.at)}
            </p>
            {!compact && Object.keys(e.detail).length > 0 && (
              <details>
                <summary>View evidence & context</summary>
                <pre>{JSON.stringify(e.detail, null, 2)}</pre>
              </details>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function ReviewPanel({
  c,
  actor,
  team,
  saved,
  busy,
  dispatch,
  portal,
  setActor,
}) {
  const [reason, setReason] = useState(
      c.draft?.actor.id === actor.id ? c.draft.reason : "",
    ),
    [edd, setEdd] = useState(c.draft?.edd || false),
    [resolution, setResolution] = useState("false_positive"),
    [reviewer, setReviewer] = useState(
      c.reviewerId || (!saved ? PERSONAS.reviewer.id : ""),
    ),
    [approver, setApprover] = useState(
      c.approverId || (!saved ? PERSONAS.approver.id : ""),
    ),
    [trigger, setTrigger] = useState("profile");
  // The approver writes an independent rationale; a demo role handoff must not
  // silently carry the analyst's unsaved text into the approval signature.
  useEffect(() => {
    setReason(c.draft?.actor.id === actor.id ? c.draft.reason : "");
  }, [actor.id]);
  const members = saved
    ? team
    : Object.values(PERSONAS)
        .filter((p) => p.role !== "customer")
        .map((p) => ({ user_id: p.id, email: p.label, role: p.role }));
  const act = (type, extra = {}) =>
    dispatch({ type, customerId: c.id, reason, ...extra });
  const canReview = ["admin", "reviewer"].includes(actor.role),
    canApprove = ["admin", "approver"].includes(actor.role);
  return (
    <div className="lc-two-col">
      <div className="lc-stack">
        {!saved && (
          <div className="lc-inline-notice">
            <span>Practice the handoff between two people.</span>
            <button onClick={() => setActor(PERSONAS.reviewer)}>
              Act as Analyst
            </button>
            <button onClick={() => setActor(PERSONAS.approver)}>
              Act as MLRO
            </button>
          </div>
        )}
        <section className="lc-card">
          <h2>Case ownership</h2>
          <div className="lc-form-grid">
            <label className="lc-field">
              Assigned analyst
              <select
                value={reviewer}
                onChange={(e) => setReviewer(e.target.value)}
              >
                <option value="">Choose analyst</option>
                {members
                  .filter((m) => ["admin", "reviewer"].includes(m.role))
                  .map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.email}
                    </option>
                  ))}
              </select>
            </label>
            <label className="lc-field">
              Separate approver
              <select
                value={approver}
                onChange={(e) => setApprover(e.target.value)}
              >
                <option value="">Choose approver</option>
                {members
                  .filter((m) => ["admin", "approver"].includes(m.role))
                  .map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.email}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <button
            className="lc-btn secondary"
            disabled={busy || !canReview || c.workflow === "awaiting_approval"}
            onClick={() =>
              act("case.assign", { reviewerId: reviewer, approverId: approver })
            }
          >
            Save assignments
          </button>
          {saved && (
            <p className="lc-muted">
              Invite teammates and manage roles in the{" "}
              <a href="/workspace">manual workspace</a>.
            </p>
          )}
        </section>
        {c.identityMethod === "video" && (
          <VideoReview
            customer={c}
            actor={actor}
            busy={busy}
            dispatch={dispatch}
          />
        )}
        {c.workflow !== "completed" && c.workflow !== "awaiting_customer" && (
          <section className="lc-card">
            <h2>Investigation</h2>
            {c.suppressed && (
              <div className="lc-callout danger">
                Confidential review. Customer messages are suppressed; the
                customer sees a neutral status.
              </div>
            )}
            {c.hit === "open" && (
              <div className="lc-stack">
                <h3>Resolve the fictional screening match</h3>
                <p>
                  Open the screening evidence and compare the date of birth and
                  country. Record why you cleared or confirmed it.
                </p>
                <select
                  aria-label="Screening resolution"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                >
                  <option value="false_positive">
                    False positive · different person
                  </option>
                  <option value="confirmed">
                    Confirmed fictional match · prohibit
                  </option>
                </select>
              </div>
            )}
            {c.gaps.length > 0 && (
              <p className="lc-callout">Missing: {c.gaps.join(", ")}</p>
            )}
            {c.providerDown && (
              <div className="lc-callout">
                The simulated identity provider is unavailable. Approval is
                blocked until a successful retry.
              </div>
            )}
            <label className="lc-field">
              Investigation or decision rationale
              <textarea
                value={reason}
                maxLength={1500}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Record what you checked, the evidence and why this outcome is appropriate…"
                rows={4}
                aria-describedby="decision-rationale-help"
              />
              <small id="decision-rationale-help">
                Use your own words; no special phrase is required. Explain the
                evidence you checked and why you recommend this outcome. At least
                10 characters, excluding leading and trailing spaces.
                Do not enter real personal data. Your rationale resets when you switch roles;
                the approver must write an independent explanation.
              </small>
              <small role="status">
                {reason.trim().length}/10 minimum characters.
                {reason.trim().length < 10
                  ? " Add a short explanation to enable decisions and exceptions."
                  : " Rationale length requirement met; the case and role requirements still apply."}
              </small>
            </label>
            {c.risk?.tier === "High" && (
              <label className="lc-check">
                <input
                  type="checkbox"
                  checked={edd}
                  onChange={(e) => setEdd(e.target.checked)}
                />
                I reviewed the synthetic source-of-funds, PEP and supporting
                evidence for enhanced due diligence.
              </label>
            )}
            {c.draft && (
              <p className="lc-muted">
                Draft saved by {c.draft.actor.label} · {stamp(c.draft.at)}
              </p>
            )}
            <div className="lc-actions wrap">
              {c.workflow !== "awaiting_approval" && (
                <button
                  className="lc-btn secondary"
                  disabled={busy || !canReview || reason.trim().length < 10}
                  onClick={() => act("review.draft", { edd })}
                >
                  Save investigation draft
                </button>
              )}
              {c.hit === "open" && (
                <button
                  className="lc-btn"
                  disabled={busy || !canReview || reason.trim().length < 10}
                  onClick={() => act("hit.resolve", { resolution })}
                >
                  Record screening resolution
                </button>
              )}
              {c.providerDown && (
                <button
                  className="lc-btn"
                  disabled={busy || !canReview}
                  onClick={() => act("provider.retry")}
                >
                  Retry simulated provider
                </button>
              )}
              {c.workflow !== "awaiting_approval" && (
                <>
                  <button
                    className="lc-btn secondary"
                    disabled={
                      busy ||
                      !canReview ||
                      c.suppressed ||
                      reason.trim().length < 10
                    }
                    onClick={() => act("information.request")}
                  >
                    Request sample evidence
                  </button>
                  <button
                    className="lc-btn"
                    disabled={
                      busy ||
                      !canReview ||
                      reason.trim().length < 10 ||
                      c.providerDown ||
                      c.hit === "open" ||
                      c.gaps.length > 0
                    }
                    onClick={() => act("review.complete", { edd })}
                  >
                    Complete analyst review
                  </button>
                </>
              )}
              {c.suppressed && c.hit !== "open" && (
                <button
                  className="lc-btn secondary"
                  disabled={busy || !canApprove || reason.trim().length < 10}
                  onClick={() => act("confidential.clear")}
                >
                  Clear confidential review
                </button>
              )}
            </div>
            {c.workflow === "needs_information" && (
              <button
                className="lc-btn secondary"
                onClick={() => portal(c)}
                disabled={busy}
              >
                Open customer’s evidence request
              </button>
            )}
            {c.workflow === "awaiting_approval" && (
              <div className="lc-signoff">
                <h3>Separate approval required</h3>
                <p className="lc-callout" role="status">
                  {busy
                    ? "Saving. Please wait."
                    : !canApprove || actor.id !== c.approverId
                      ? "To sign off: switch to the assigned separate approver. In this browser demo, use Acting as at the top; in a saved workspace, that teammate must sign in."
                      : reason.trim().length < 10
                        ? "To sign off: enter your own independent rationale in Investigation or decision rationale above (at least 10 characters). No specific wording is required."
                        : c.suppressed
                          ? "Approval is blocked by a confidential review hold. Resolve the review and use Clear confidential review before approving."
                          : "Ready for your decision. Approve, reject, or return the case based on the evidence."}
                </p>
                <p>
                  Reviewed by {c.reviewedBy?.label}. {c.reviewNote}
                </p>
                <div className="lc-actions wrap">
                  <button
                    className="lc-btn"
                    disabled={
                      busy ||
                      !canApprove ||
                      actor.id !== c.approverId ||
                      reason.trim().length < 10 ||
                      c.suppressed
                    }
                    onClick={() => act("decision.approve")}
                  >
                    Approve test customer
                  </button>
                  <button
                    className="lc-btn danger"
                    disabled={
                      busy ||
                      !canApprove ||
                      actor.id !== c.approverId ||
                      reason.trim().length < 10
                    }
                    onClick={() => act("decision.reject")}
                  >
                    Reject test customer
                  </button>
                  <button
                    className="lc-btn secondary"
                    disabled={
                      busy ||
                      !canApprove ||
                      actor.id !== c.approverId ||
                      reason.trim().length < 10
                    }
                    onClick={() => act("review.return")}
                  >
                    Return to analyst
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
        {c.workflow === "awaiting_customer" && (
          <section className="lc-card">
            <h2>Waiting for the customer</h2>
            <p>Complete the hosted journey before investigating this case.</p>
            <button className="lc-btn" onClick={() => portal(c)}>
              Open customer journey
            </button>
          </section>
        )}
        {c.workflow === "refresh_requested" && (
          <section className="lc-card">
            <h2>Customer refresh requested</h2>
            <p>
              Due {date(c.refreshDue)}. Existing evidence and decisions remain
              in history.
            </p>
            <button className="lc-btn" onClick={() => portal(c)}>
              Open customer refresh
            </button>
          </section>
        )}
        {c.workflow === "completed" && (
          <section className="lc-card">
            <h2>
              {c.status === "Active"
                ? "Approved and ready to monitor"
                : "Decision recorded"}
            </h2>
            <p>{c.decisions.at(-1)?.reason}</p>
            {c.status === "Active" && (
              <>
                <label className="lc-field">
                  Simulate a monitoring event
                  <select
                    value={trigger}
                    onChange={(e) => setTrigger(e.target.value)}
                  >
                    <option value="profile">
                      Profile change · request customer refresh
                    </option>
                    <option value="screening">
                      New screening match · confidential review
                    </option>
                    <option value="expiry">
                      Document expired · restrict and refresh
                    </option>
                    <option value="scheduled">
                      Scheduled recheck · no material changes
                    </option>
                    <option value="policy">
                      Apply latest policy · analyst review
                    </option>
                  </select>
                </label>
                <button
                  className="lc-btn"
                  disabled={busy || !canReview}
                  onClick={() => act("monitor.trigger", { trigger })}
                >
                  Trigger test review
                </button>
                <p className="lc-muted">
                  Events and account restrictions are simulated. No real
                  financial account is affected.
                </p>
              </>
            )}
          </section>
        )}
      </div>
      <section className="lc-card lc-fit">
        <h2>Decision requirements</h2>
        <ul className="lc-requirements">
          {[
            [
              !c.providerDown && videoReady(c) && c.checks.length > 0,
              "Identity inspection completed",
            ],
            [
              c.hit !== "open" && c.checks.length > 0,
              "Screening match resolved",
            ],
            [
              !c.gaps.length && c.evidence.length > 0,
              "Required evidence present",
            ],
            [
              !!c.reviewerId && !!c.approverId && c.reviewerId !== c.approverId,
              "Separate analyst and approver assigned",
            ],
            ...(c.ownershipGraph
              ? [
                  [
                    !!c.ownershipAssessment?.valid &&
                      !c.ownershipAssessment?.pending?.length,
                    "Required owner and control-person checks completed",
                  ],
                ]
              : []),
            [!!c.reviewedBy, "Analyst review completed"],
            [!c.suppressed, "Confidential hold cleared before approval"],
          ].map(([ok, label]) => (
            <li key={label}>
              {ok ? <CheckCircle2 size={18} /> : <Clock3 size={18} />}
              <span>{label}</span>
            </li>
          ))}
        </ul>
        <p className="lc-muted">
          High-risk cases additionally require EDD. A policy-based automatic
          decision is available only for clean low/medium-risk fictional cases
          under a signed test policy.
        </p>
      </section>
    </div>
  );
}

function Policies({ state, actor, busy, dispatch, saved, setActor, open }) {
  const [region, setRegion] = useState("SG"),
    [auto, setAuto] = useState(true),
    [threshold, setThreshold] = useState("1.8"),
    [cadence, setCadence] = useState("365"),
    [reason, setReason] = useState(""),
    [brand, setBrand] = useState(state.brand.name),
    [color, setColor] = useState(state.brand.color),
    [locale, setLocale] = useState(state.brand.locale || "en");
  const [weights, setWeights] = useState(
    Object.fromEntries(FACTORS.map(([key, , weight]) => [key, weight])),
  );
  const current = activePolicy(state, region),
    impacted = state.customers.filter(
      (c) =>
        c.region === region &&
        c.policy.version !== current.version &&
        c.status !== "Closed",
    );
  useEffect(() => {
    setWeights(current.weights);
    setAuto(current.autoApprove);
    setThreshold(String(current.highThreshold));
    setCadence(String(current.reviewDays.Low));
  }, [region, current.id, current.status]);
  return (
    <div className="lc-stack">
      <div className="lc-callout">
        These are illustrative product policies, not counsel-reviewed legal rule
        packs. Signing authorizes fictional test decisions only. No claim of
        CSSF or MAS compliance is made.
      </div>
      <div className="lc-two-col">
        <section className="lc-card">
          <h2>Policy sign-off</h2>
          <label className="lc-field">
            Jurisdiction
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="SG">Singapore · payments</option>
              <option value="LU">Luxembourg · payment & e-money</option>
            </select>
          </label>
          <div className="lc-section-head">
            <strong>{current.id}</strong>
            <Pill value={current.status} />
          </div>
          <label className="lc-check">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => setAuto(e.target.checked)}
            />
            Automatically approve clear low / medium-risk test customers
          </label>
          <div className="lc-form-grid">
            <label className="lc-field">
              High-risk score above
              <input
                type="number"
                step="0.1"
                min="1"
                max="3"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </label>
            <label className="lc-field">
              Default review cadence
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value)}
              >
                <option value="30">30 days · accelerated demo</option>
                <option value="365">1 year</option>
                <option value="730">2 years</option>
                <option value="1825">5 years</option>
              </select>
            </label>
          </div>
          <details className="lc-evidence">
            <summary>
              <strong>Risk factor weights</strong>
              <span>
                {Object.values(weights).reduce((sum, n) => sum + Number(n), 0)}%
                total
              </span>
            </summary>
            <div className="lc-form-grid">
              {FACTORS.map(([key, label]) => (
                <label key={key} className="lc-field">
                  {label} (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={weights[key]}
                    onChange={(e) =>
                      setWeights({ ...weights, [key]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
            </div>
            <small>
              All six weights must total 100%. Hard rules apply regardless of
              score.
            </small>
          </details>
          <label className="lc-field">
            Approval rationale
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why this demonstration policy is appropriate for your trial…"
            />
          </label>
          <button
            className="lc-btn"
            disabled={
              busy ||
              !["admin", "approver"].includes(actor.role) ||
              reason.trim().length < 10
            }
            onClick={() =>
              dispatch({
                type:
                  current.status === "approved"
                    ? "policy.propose"
                    : "policy.publish",
                region,
                autoApprove: auto,
                highThreshold: Number(threshold),
                reviewDays: Number(cadence),
                weights,
                reason,
              })
            }
          >
            {current.status === "approved"
              ? `Propose policy v${current.version + 1}`
              : "Sign initial test policy v1"}
          </button>
          {current.status === "approved" && (
            <p className="lc-muted">
              Amendments appear under Rule changes and require a different
              authorized approver.
            </p>
          )}
          {!saved && !["admin", "approver"].includes(actor.role) && (
            <button
              className="lc-text-button"
              onClick={() => setActor(PERSONAS.approver)}
            >
              Switch to MLRO to sign
            </button>
          )}
          <p className="lc-muted">
            A new version applies to new sessions and new monitoring reviews.
            Past decisions retain their original policy and evidence.
          </p>
        </section>
        <section className="lc-card">
          <h2>Rule pack</h2>
          {current.rules.map((rule) => (
            <details className="lc-evidence" key={rule.id} open>
              <summary>
                <strong>{rule.title}</strong>
                <span>{rule.id}</span>
              </summary>
              <p>{rule.description}</p>
              <small>{rule.source}</small>
            </details>
          ))}
          <p className="lc-muted">
            Identity methods: Singapore Myinfo with fallback; Luxembourg
            document/liveness or eIDAS. All adapters in this release are
            simulated.
          </p>
          <h3>Primary references for legal review</h3>
          <p className="lc-muted">
            These source documents are references, not validation of the example
            rules above. Effective dates and applicability require qualified
            review.
          </p>
          <a
            href={
              region === "SG"
                ? "https://www.mas.gov.sg/regulation/notices/psn01-aml-cft-notice---specified-payment-services"
                : "https://www.cssf.lu/en/Document/faq-on-aml-ctf-and-it-requirements-for-specific-customer-onboarding-kyc-methods-for-the-identification-verification-through-video-chat/"
            }
            target="_blank"
            rel="noreferrer"
          >
            {region === "SG"
              ? "MAS Notice PSN01"
              : "CSSF remote identification FAQ"}
          </a>
        </section>
      </div>
      <div className="lc-two-col">
        <section className="lc-card">
          <h2>Version history & impact</h2>
          {[...state.policies[region]].reverse().map((p) => (
            <div className="lc-check-row" key={p.id}>
              <div>
                <strong>{p.id}</strong>
                <p>
                  {p.signedBy
                    ? `${p.signedBy.label} · ${stamp(p.signedAt)}`
                    : "Awaiting sign-off"}
                </p>
                <small>{p.reason || p.disclaimer}</small>
              </div>
              <Pill value={p.status} />
            </div>
          ))}
          <h3>{impacted.length} customers on earlier policies</h3>
          {impacted.map((c) => (
            <button
              className="lc-workspace-link"
              key={c.id}
              onClick={() => open(c)}
            >
              <strong>{c.name}</strong>
              <span>{c.policy.id}</span>
            </button>
          ))}
          <p className="lc-muted">
            Open a customer and trigger “Apply latest policy” to reassess.
            Existing decisions are not silently rewritten.
          </p>
        </section>
        <section className="lc-card">
          <h2>Hosted portal branding</h2>
          <label className="lc-field">
            Fintech display name
            <input
              value={brand}
              maxLength={60}
              onChange={(e) => setBrand(e.target.value)}
            />
          </label>
          <label className="lc-field">
            Brand color
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </label>
          <label className="lc-field">
            Default portal language
            <select value={locale} onChange={(e) => setLocale(e.target.value)}>
              {[
                ["en", "English"],
                ["zh", "Chinese"],
                ["ms", "Malay"],
                ["ta", "Tamil"],
                ["fr", "French"],
                ["de", "German"],
              ].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="lc-btn secondary"
            disabled={busy || actor.role !== "admin"}
            onClick={() =>
              dispatch({ type: "brand.update", name: brand, color, locale })
            }
          >
            Save portal branding
          </button>
          <p className="lc-muted">
            Branding applies to the hosted demonstration. Custom domains and
            translated legal notices are not configured.
          </p>
        </section>
      </div>
    </div>
  );
}

function Monitoring({ state, actor, busy, dispatch, open }) {
  const [days, setDays] = useState("14");
  return (
    <div className="lc-stack">
      <FeedSimulator
        state={state}
        actor={actor}
        dispatch={dispatch}
        busy={busy}
      />
      <section className="lc-card">
        <div className="lc-section-head">
          <div>
            <h2>Demo time controls</h2>
            <p>
              Current demo date: <strong>{date(state.clock)}</strong>. Rehearse
              reminders and overdue restrictions without waiting.
            </p>
          </div>
          <div className="lc-actions">
            <select
              aria-label="Days to advance"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            >
              <option value="7">7 days</option>
              <option value="14">14 days</option>
              <option value="30">30 days</option>
              <option value="60">60 days</option>
            </select>
            <button
              className="lc-btn"
              disabled={busy || actor.role !== "admin"}
              onClick={() =>
                dispatch({ type: "clock.advance", days: Number(days) })
              }
            >
              Advance demo clock
            </button>
          </div>
        </div>
        <p className="lc-muted">
          Use Operations & recovery to run the processor or enable scheduled
          work in a saved workspace. All provider feeds and message destinations
          are simulated.
        </p>
      </section>
      <div className="lc-two-col">
        <section className="lc-card">
          <h2>Customer review schedule</h2>
          {state.customers.filter((c) => c.nextReview).length ? (
            state.customers
              .filter((c) => c.nextReview)
              .map((c) => (
                <button
                  className="lc-workspace-link"
                  key={c.id}
                  onClick={() => open(c)}
                >
                  <div>
                    <strong>{c.name}</strong>
                    <p>
                      {c.refreshDue ? "Refresh due" : "Next periodic review"}:{" "}
                      {date(c.refreshDue || c.nextReview)}
                    </p>
                  </div>
                  <Pill value={c.status} />
                </button>
              ))
          ) : (
            <Empty title="No reviews scheduled">
              Approve a customer to establish their next review date.
            </Empty>
          )}
        </section>
        <section className="lc-card">
          <h2>Notification outbox</h2>
          <p className="lc-muted">
            Preview only. Nothing is emailed, texted or pushed.
          </p>
          {state.notifications.length ? (
            [...state.notifications].reverse().map((n) => (
              <div className="lc-notification" key={n.id}>
                <div className="lc-section-head">
                  <strong>{n.channel}</strong>
                  <Pill value={n.status} />
                </div>
                <p>{n.message}</p>
                <small>
                  Due {stamp(n.dueAt)} · {n.key}
                </small>
                {n.status !== "suppressed" && (
                  <button
                    className="lc-text-button"
                    disabled={
                      busy ||
                      n.delivered ||
                      !["admin", "reviewer"].includes(actor.role)
                    }
                    onClick={() =>
                      dispatch({
                        type: "notification.preview",
                        notificationId: n.id,
                      })
                    }
                  >
                    Mark previewed
                  </button>
                )}
              </div>
            ))
          ) : (
            <Empty title="No notifications queued">
              Request evidence or trigger a customer refresh.
            </Empty>
          )}
        </section>
      </div>
    </div>
  );
}

function Integrations({
  state,
  saved,
  actor,
  orgId,
  credential,
  keys,
  createKey,
  loadKeys,
  setError,
  dispatch,
  showWorkspaces,
  reload,
}) {
  const [webhook, setWebhook] = useState(null);
  const example = `curl -X POST 'https://clearcase-kyc-james.jamesbonds520.chatgpt.site/api/v1/sessions' \\\n  -H 'Authorization: Bearer YOUR_TEST_KEY' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"mode":"test","region":"SG","scenario":"clean"}'`;
  return (
    <div className="lc-stack">
      <div className="lc-two-col">
        <Playground credential={credential} saved={saved} onChange={reload} />
        <section className="lc-card">
          <h2>Test API</h2>
          <p>
            Create a fictional customer session, open its hosted URL, and
            retrieve its status. Credentials are scoped to one organization and
            expire after 30 days.
          </p>
          {saved && actor.role === "admin" ? (
            <>
              <button className="lc-btn" onClick={createKey}>
                Create test API key
              </button>
              {credential && (
                <div className="lc-callout">
                  <strong>Copy now—shown only once</strong>
                  <code className="lc-secret">{credential.token}</code>
                  <small>Store securely. Never commit a key to GitHub.</small>
                </div>
              )}
              {keys.map((k) => (
                <div className="lc-check-row" key={k.id}>
                  <div>
                    <strong>{k.label}</strong>
                    <p>
                      {k.kind === "api"
                        ? "Test API key"
                        : "Customer portal link"}{" "}
                      · {k.used_at ? "Submitted · " : ""}Expires{" "}
                      {date(k.expires_at)}
                    </p>
                  </div>
                  {k.revoked_at ? (
                    <Pill value="revoked" />
                  ) : (
                    <button
                      className="lc-text-button"
                      onClick={async () => {
                        try {
                          await api(
                            `workspaces/${orgId}/lifecycle/keys/${k.id}`,
                            undefined,
                            "DELETE",
                          );
                          await loadKeys();
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </>
          ) : (
            <div className="lc-callout">
              {saved ? (
                "Only workspace administrators manage API keys."
              ) : (
                <>
                  Use a saved team workspace for actual test API calls and
                  shareable customer links.
                  <button className="lc-text-button" onClick={showWorkspaces}>
                    Open saved workspace
                  </button>
                </>
              )}
            </div>
          )}
          <pre>{example}</pre>
          <p className="lc-muted">
            Supported scenarios: clean, match, missing, high, outage, merchant.
            Requests containing personal-data fields are rejected. No live mode
            exists.
          </p>
        </section>
        <section className="lc-card">
          <h2>Integration contract</h2>
          <dl className="lc-api-list">
            <dt>POST /api/v1/sessions</dt>
            <dd>
              Create a test session; returns a single-use hosted customer URL.
              Idempotency-Key prevents duplicate sessions for 24 hours.
            </dd>
            <dt>GET /api/v1/sessions/:id</dt>
            <dd>Read a tenant-scoped neutral customer status.</dd>
            <dt>POST /api/v1/events</dt>
            <dd>Ingest a fixed test signal with a unique source_event_id.</dd>
            <dt>GET /api/v1/events</dt>
            <dd>
              Pull test status events. Deduplicate using the stable event ID.
            </dd>
          </dl>
          <p className="lc-muted">
            API keys authenticate server-to-server calls. Never put them in a
            customer’s browser or app bundle.
          </p>
          <p>
            <a href="/openapi.json" target="_blank" rel="noreferrer">
              Download OpenAPI contract
            </a>{" "}
            ·{" "}
            <a
              href="https://github.com/Jameslovecs/clearcase-kyc/tree/main/examples"
              target="_blank"
              rel="noreferrer"
            >
              SDK and receiver examples
            </a>
          </p>
          <h3>Provider adapters</h3>
          {[
            ["Identity & liveness", "Simulated"],
            ["Myinfo / Singpass", "Simulated"],
            ["Sanctions, PEP, adverse media", "Fictional dataset"],
            ["Company registries", "Phase 2 simulation"],
            ["Signed webhook delivery", "Internal mock receiver"],
          ].map(([label, status]) => (
            <div className="lc-check-row" key={label}>
              <strong>{label}</strong>
              <span className="lc-pill">{status}</span>
            </div>
          ))}
        </section>
      </div>
      <section className="lc-card">
        <div className="lc-section-head">
          <div>
            <h2>Webhook outbox & receiver rehearsal</h2>
            <p>
              Inspect neutral payloads here. Use Operations & recovery for
              signed mock deliveries, persistent retries and receipts.
            </p>
          </div>
          <span className="lc-pill">Test receiver only</span>
        </div>
        {state.webhooks.length ? (
          state.webhooks
            .slice()
            .reverse()
            .map((w) => (
              <div className="lc-webhook" key={w.id}>
                <div>
                  <strong>{w.type}</strong>
                  <small>
                    {w.id} · {w.attempts} attempts
                  </small>
                </div>
                <Pill value={w.status} />
                <div className="lc-actions">
                  <button
                    className="lc-text-button"
                    onClick={() => setWebhook(webhook === w.id ? null : w.id)}
                  >
                    Payload
                  </button>
                </div>
                {webhook === w.id && (
                  <pre>
                    {JSON.stringify(
                      { id: w.id, type: w.type, data: w.payload },
                      null,
                      2,
                    )}
                  </pre>
                )}
              </div>
            ))
        ) : (
          <Empty title="No events yet">
            Complete onboarding to generate a decision event.
          </Empty>
        )}
        <p className="lc-muted">
          Signed internal mock delivery is available in Operations & recovery.
          Real external delivery still needs approved endpoints, provider
          credentials and receiver acceptance testing.
        </p>
      </section>
    </div>
  );
}
