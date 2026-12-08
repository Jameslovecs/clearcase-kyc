"use client";
import { useEffect, useState } from "react";
import {
  CHANGE_FIXTURES,
  operationsImpact,
} from "../../lib/lifecycle-operations.mjs";
import { answerQuestion } from "../../lib/case-assistant.mjs";
import { inspectRecovery } from "../../lib/recovery.mjs";
import PrivacyFulfillment from "./privacy";
const human = (v) => String(v || "—").replaceAll("_", " ");
const when = (v) => (v ? new Date(v).toLocaleString("en") : "Not yet");
const reason =
  "Reviewed the fictional evidence, impact and operating procedure.";
const status = (v) => <span className="lc-pill">{human(v)}</span>;
const save = (value, name, type = "application/json") => {
  const u = URL.createObjectURL(
    new Blob(
      [typeof value === "string" ? value : JSON.stringify(value, null, 2)],
      { type },
    ),
  );
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
};
export function Operations({
  state,
  actor,
  dispatch,
  busy,
  process,
  orgId,
  request,
  onState,
}) {
  const [health, setHealth] = useState(null),
    [error, setError] = useState(""),
    [result, setResult] = useState(null),
    [restoreUrl, setRestoreUrl] = useState(""),
    [restoreName, setRestoreName] = useState("Recovery rehearsal"),
    [restoreReason, setRestoreReason] = useState(
      "Validating recovery into an isolated fictional workspace.",
    ),
    [working, setWorking] = useState(false);
  const admin = actor.role === "admin",
    ops = state.operations;
  async function load() {
    if (orgId)
      try {
        setHealth(await request("operations"));
      } catch (e) {
        setError(e.message);
      }
  }
  useEffect(() => {
    load();
  }, [orgId, state.version]);
  async function backup(path = "backups", method = "POST", data = {}) {
    setWorking(true);
    setError("");
    try {
      const d = await request(
        path,
        { version: state.version, ...data },
        method,
      );
      if (d.state) onState(d.state);
      setResult(d.summary || { deleted: true });
      if (d.url) setRestoreUrl(d.url);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  }
  const queue = [
    ...state.webhooks.map((w) => ({ ...w, kind: "webhook" })),
    ...state.notifications.map((n) => ({ ...n, kind: "notification" })),
  ];
  return (
    <div className="lc-stack">
      {state.recovery && (
        <section className="lc-card">
          <h2>Restored workspace</h2>
          <p>{state.recovery.scope}</p>
          <p>
            {state.recovery.approvalHold
              ? "Automatic approvals and scheduled processing are held until a different authorized teammate accepts the recovery. Historical policies and decisions retain their original values."
              : "Recovery accepted by a separate teammate. Scheduled processing still requires an administrator to opt in."}
          </p>
          {state.recovery.approvalHold && (
            <button
              className="lc-btn secondary"
              disabled={
                busy ||
                !["admin", "approver"].includes(actor.role) ||
                state.recovery.restoredBy.id === actor.id
              }
              onClick={() =>
                dispatch({ type: "recovery.activate", reason: restoreReason })
              }
            >
              Accept recovered workspace
            </button>
          )}
          <p className="lc-muted">
            Reassign open cases and invite only the teammates who need access
            from the manual workspace.
          </p>
        </section>
      )}
      <section className="lc-card">
        <div className="lc-section-head">
          <div>
            <h2>Background processor</h2>
            <p>
              Durable retries, refresh scheduling and signed deliveries to an
              internal mock inbox.
            </p>
          </div>
          <button
            className="lc-btn"
            disabled={!admin || busy}
            onClick={() => process()}
          >
            Run processor now
          </button>
        </div>
        <div className="lc-metrics-row">
          <div>
            <small>Last workspace run</small>
            <strong>{when(ops.lastTick)}</strong>
          </div>
          <div>
            <small>Scheduler heartbeat</small>
            <strong>
              {orgId
                ? when(health?.scheduler.lastHeartbeat)
                : "Browser demo · manual runs"}
            </strong>
          </div>
          <div>
            <small>Waiting / failed</small>
            <strong>
              {
                queue.filter((q) =>
                  [
                    "pending",
                    "queued",
                    "retry_pending",
                    "dead_letter",
                    "bounced",
                  ].includes(q.status),
                ).length
              }
            </strong>
          </div>
        </div>
        {orgId ? (
          <label className="lc-check">
            <input
              type="checkbox"
              checked={ops.automatic}
              disabled={!admin || busy || !!state.recovery?.approvalHold}
              onChange={(e) =>
                dispatch({
                  type: "operations.configure",
                  automatic: e.target.checked,
                })
              }
            />
            Enable hourly background processing for this fictional workspace
          </label>
        ) : (
          <p className="lc-muted">
            Open a saved team workspace to opt in to hourly processing. This
            browser demo runs on demand.
          </p>
        )}
        <p className="lc-muted">
          No messages leave Clearcase. The scheduler processes opted-in
          fictional workspaces only. Runs may be delayed by the free hosting
          scheduler.
        </p>
        <div className="lc-actions">
          <button
            className="lc-btn secondary"
            disabled={!admin || busy}
            onClick={() => process(5)}
          >
            Advance 5 minutes & process
          </button>
          <button
            className="lc-btn secondary"
            disabled={!admin || busy}
            onClick={() => process(1440)}
          >
            Advance 1 day & process
          </button>
        </div>
      </section>
      <div className="lc-two-col">
        <section className="lc-card">
          <h2>Provider fault controls</h2>
          <p className="lc-muted">
            Rehearse outages without spending money or contacting a real
            provider.
          </p>
          {Object.entries(ops.providers).map(([provider, value]) => (
            <label key={provider} className="lc-field">
              {human(provider)} adapter
              <select
                value={value}
                disabled={!admin || busy}
                onChange={(e) =>
                  dispatch({
                    type: "operations.configure",
                    provider,
                    health: e.target.value,
                  })
                }
              >
                <option value="healthy">Healthy mock</option>
                <option value="unavailable">Simulated outage</option>
              </select>
            </label>
          ))}
          {state.customers
            .filter((c) => c.workflow === "provider_pending")
            .map((c) => (
              <div className="lc-notification" key={c.id}>
                <strong>{c.name}</strong>
                <p>
                  {c.providerAttempts?.length || 0} attempts ·{" "}
                  {c.providerDeadLetter
                    ? "Manual intervention required"
                    : "Next retry: " + when(c.providerRetryAt)}
                </p>
                <button
                  className="lc-btn secondary"
                  disabled={!admin || busy}
                  onClick={() =>
                    dispatch({
                      type: "provider.requeue",
                      customerId: c.id,
                      reason,
                    })
                  }
                >
                  Requeue provider check
                </button>
              </div>
            ))}
        </section>
        <section className="lc-card">
          <h2>Delivery fault controls</h2>
          <label className="lc-field">
            Mock receiver behavior
            <select
              disabled={!admin || busy}
              value={ops.deliveryFault}
              onChange={(e) =>
                dispatch({
                  type: "operations.configure",
                  deliveryFault: e.target.value,
                })
              }
            >
              <option value="none">Accept deliveries</option>
              <option value="once">Fail first attempt, then recover</option>
              <option value="always">Always fail → dead letter</option>
              <option value="bounce">Bounce customer messages</option>
            </select>
          </label>
          <p>
            Exponential retry delays: 1, 2, 4 and 8 minutes. Five failures move
            a delivery to the dead-letter queue. Requeue after resolving the
            fault.
          </p>
          <p className="lc-muted">
            HMAC-SHA256 signatures and five-minute timestamp checks are real.
            Delivery destinations and customer messages are simulated. Receiver
            IDs prevent duplicate processing.
          </p>
        </section>
      </div>
      <section className="lc-card">
        <h2>Delivery queue</h2>
        <div className="lc-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Delivery</th>
                <th>Status</th>
                <th>Attempts</th>
                <th>Next attempt</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {[...queue]
                .reverse()
                .slice(0, 60)
                .map((q) => (
                  <tr key={q.id}>
                    <td>
                      <strong>
                        {q.kind === "webhook"
                          ? q.type
                          : q.channel + " · " + (q.locale || "en")}
                      </strong>
                      <small className="lc-block">{q.id.slice(0, 12)}</small>
                    </td>
                    <td>{status(q.status)}</td>
                    <td>{q.attempts || 0}</td>
                    <td>{when(q.retryAt)}</td>
                    <td>
                      {["dead_letter", "bounced", "retry_pending"].includes(
                        q.status,
                      ) && (
                        <button
                          className="lc-text-button"
                          disabled={!admin || busy}
                          onClick={() =>
                            dispatch({
                              type: "delivery.requeue",
                              kind: q.kind,
                              itemId: q.id,
                              reason,
                            })
                          }
                        >
                          Requeue
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!queue.length && <p>Submit a customer to create the first event.</p>}
      </section>
      <section className="lc-card">
        <h2>Verified mock inbox</h2>
        <p className="lc-muted">
          These receipts show what the internal receiver accepted. No external
          email, SMS, push or webhook was sent.
        </p>
        {[...(state.mockInbox || [])]
          .reverse()
          .slice(0, 20)
          .map((r) => (
            <details className="lc-evidence" key={r.id}>
              <summary>
                <strong>
                  {r.kind} · {r.payload.type}
                </strong>
                <span>Signature verified</span>
              </summary>
              <dl>
                <dt>Received</dt>
                <dd>{when(r.receivedAt)}</dd>
                <dt>Deduplication ID</dt>
                <dd className="lc-mono">{r.eventId}</dd>
                <dt>SHA-256</dt>
                <dd className="lc-mono">{r.payloadHash}</dd>
                <dt>Verification</dt>
                <dd>HMAC + timestamp + unique event receipt</dd>
              </dl>
              <pre className="lc-code">
                {JSON.stringify(r.payload, null, 2)}
              </pre>
            </details>
          ))}
        {!state.mockInbox.length && (
          <p>Run the processor to inspect signed receipts.</p>
        )}
      </section>
      <section className="lc-card">
        <div className="lc-section-head">
          <div>
            <h2>Recovery rehearsal</h2>
            <p>
              Verify a private snapshot, then restore a usable copy into a new
              workspace. The source workspace and audit are preserved.
            </p>
          </div>
          {orgId ? (
            <button
              className="lc-btn secondary"
              disabled={!admin || working}
              onClick={() => backup()}
            >
              Create private snapshot
            </button>
          ) : (
            <button
              className="lc-btn secondary"
              onClick={() =>
                save(
                  { format: "clearcase-lifecycle-test-v1", state },
                  "clearcase-recovery.json",
                )
              }
            >
              Download snapshot
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="lc-error">
            {error}
          </p>
        )}
        {orgId ? (
          <>
            <label className="lc-check">
              <input
                type="checkbox"
                checked={!!ops.automaticSnapshots}
                disabled={!admin || busy}
                onChange={(e) =>
                  dispatch({
                    type: "operations.configure",
                    automaticSnapshots: e.target.checked,
                  })
                }
              />
              Create a daily snapshot before processing this saved fictional
              workspace
            </label>
            <p className="lc-muted">
              Runs when the processor runs, at most once per 24 hours. Enable
              hourly processing above for unattended snapshots. Ten snapshots
              are retained; creation pauses at capacity, with no automatic
              deletion.
            </p>
            {ops.snapshotStatus && (
              <p
                className={
                  ops.snapshotStatus.status === "capacity"
                    ? "lc-callout"
                    : "lc-muted"
                }
              >
                Last backup check: {human(ops.snapshotStatus.status)} ·{" "}
                {when(ops.snapshotStatus.at)}
                {ops.snapshotStatus.status === "capacity"
                  ? ". Export and remove an older snapshot to resume."
                  : ""}
              </p>
            )}
            <div className="lc-form-grid">
              <label className="lc-field">
                Recovery workspace name
                <input
                  value={restoreName}
                  maxLength={80}
                  onChange={(e) => setRestoreName(e.target.value)}
                />
              </label>
              <label className="lc-field">
                Recovery reason
                <input
                  value={restoreReason}
                  maxLength={1500}
                  onChange={(e) => setRestoreReason(e.target.value)}
                />
              </label>
            </div>
            {health?.backups.map((b) => (
              <div className="lc-notification" key={b.id}>
                <div className="lc-section-head">
                  <div>
                    <strong>{when(b.created_at)}</strong>
                    <p>
                      {b.summary.customers} customers · {b.summary.events} audit
                      events ·{" "}
                      {b.verified_at ? "Restore check passed" : "Not verified"}
                    </p>
                  </div>
                  <div className="lc-actions">
                    <button
                      className="lc-btn secondary"
                      disabled={!admin || working}
                      onClick={() => backup(`backups/${b.id}/verify`)}
                    >
                      Verify restore
                    </button>
                    <button
                      className="lc-btn secondary"
                      disabled={
                        !admin ||
                        working ||
                        restoreName.trim().length < 2 ||
                        restoreReason.trim().length < 10
                      }
                      onClick={() =>
                        backup(`backups/${b.id}/restore`, "POST", {
                          name: restoreName,
                          reason: restoreReason,
                        })
                      }
                    >
                      Restore to new workspace
                    </button>
                    <a
                      className="lc-text-button"
                      href={`/api/workspaces/${orgId}/lifecycle/backups/${b.id}`}
                    >
                      Download
                    </a>
                    <button
                      className="lc-text-button"
                      disabled={!admin || working}
                      onClick={() => backup(`backups/${b.id}`, "DELETE")}
                    >
                      Remove snapshot
                    </button>
                  </div>
                </div>
              </div>
            ))}
            <p className="lc-muted">
              Private R2 objects, workspace authorization and SHA-256 round-trip
              checks. These snapshots cover the fictional lifecycle state; they
              do not back up the separate manual evidence store. Recovery copies
              no credentials or team access. Assignments are cleared; automatic
              processing and approvals are disabled. Pending deliveries are
              cancelled. Recovery workspaces count toward the three-workspace
              pilot limit.
            </p>
            {restoreUrl && (
              <a className="lc-btn" href={restoreUrl}>
                Open restored workspace
              </a>
            )}
          </>
        ) : (
          <label className="lc-field">
            Validate a downloaded snapshot
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                setError("");
                try {
                  const f = e.target.files[0];
                  if (f?.size > 2000000)
                    throw new Error("Maximum snapshot size is 2 MB.");
                  if (f) setResult(await inspectRecovery(await f.text()));
                } catch (err) {
                  setError(err.message);
                }
              }}
            />
          </label>
        )}
        {result && (
          <pre className="lc-code">{JSON.stringify(result, null, 2)}</pre>
        )}
      </section>
    </div>
  );
}
export function RuleChanges({
  state,
  actor,
  dispatch,
  busy,
  open,
  setActor,
  saved,
  personas,
}) {
  const [region, setRegion] = useState("SG"),
    [fixture, setFixture] = useState("refresh30"),
    [note, setNote] = useState(reason),
    [delay, setDelay] = useState("0");
  return (
    <div className="lc-stack">
      <section className="lc-card">
        <h2>Regulatory-change rehearsal</h2>
        <p>
          Choose a fictional bulletin, inspect its impact and route it to
          another authorized expert. No live legal feed is connected and these
          changes are not law.
        </p>
        <div className="lc-form-grid">
          <label className="lc-field">
            Jurisdiction
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="SG">Singapore</option>
              <option value="LU">Luxembourg</option>
            </select>
          </label>
          <label className="lc-field">
            Effective date
            <select value={delay} onChange={(e) => setDelay(e.target.value)}>
              <option value="0">After approval</option>
              <option value="1">Tomorrow in demo time</option>
              <option value="30">In 30 demo days</option>
            </select>
          </label>
        </div>
        <label className="lc-field">
          Synthetic bulletin
          <select value={fixture} onChange={(e) => setFixture(e.target.value)}>
            {CHANGE_FIXTURES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
          </select>
        </label>
        <label className="lc-field">
          Proposal / review rationale
          <textarea
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button
          className="lc-btn"
          disabled={busy || !["admin", "reviewer"].includes(actor.role)}
          onClick={() =>
            dispatch({
              type: "rules.propose",
              region,
              fixture,
              reason: note,
              effectiveAt: new Date(
                Date.parse(state.clock) + Number(delay) * 86400000,
              ).toISOString(),
            })
          }
        >
          Propose change for review
        </button>
      </section>
      {state.proposals.map((p) => (
        <section className="lc-card" key={p.id}>
          <div className="lc-section-head">
            <div>
              <h2>{p.title}</h2>
              <p>
                {p.region} · Proposed by {p.proposedBy.label} · Effective{" "}
                {when(p.effectiveAt)}
              </p>
            </div>
            {status(p.status)}
          </div>
          <p>{p.description}</p>
          <details className="lc-evidence">
            <summary>
              <strong>
                Affected customers · {operationsImpact(state, p).length}
              </strong>
            </summary>
            {operationsImpact(state, p).map((i) => (
              <button
                className="lc-workspace-link"
                key={i.id}
                onClick={() => open(state.customers.find((c) => c.id === i.id))}
              >
                <span>
                  {i.name} · {i.previousPolicy}
                </span>
                <span>
                  {i.previousTier} → {i.nextTier}
                </span>
              </button>
            ))}
            <p>
              Activation changes the policy for future assessments. Existing
              decision snapshots remain intact. Use a policy-change review from
              the customer’s investigation tab to apply the new pack.
            </p>
          </details>
          {p.status === "awaiting_expert" && (
            <div className="lc-actions">
              {!saved &&
                !(
                  ["admin", "approver"].includes(actor.role) &&
                  actor.id !== p.proposedBy.id
                ) && (
                  <button
                    className="lc-btn secondary"
                    onClick={() => setActor(personas.approver)}
                  >
                    Switch to independent approver
                  </button>
                )}
              <button
                className="lc-btn"
                disabled={
                  busy ||
                  !["admin", "approver"].includes(actor.role) ||
                  p.proposedBy.id === actor.id
                }
                onClick={() =>
                  dispatch({
                    type: "rules.approve",
                    proposalId: p.id,
                    reason: note,
                  })
                }
              >
                Approve rule change
              </button>
              <button
                className="lc-btn secondary"
                disabled={
                  busy ||
                  !["admin", "approver"].includes(actor.role) ||
                  p.proposedBy.id === actor.id
                }
                onClick={() =>
                  dispatch({
                    type: "rules.reject",
                    proposalId: p.id,
                    reason: note,
                  })
                }
              >
                Reject change
              </button>
            </div>
          )}
          {p.approvedBy && (
            <p className="lc-muted">
              Reviewed by {p.approvedBy.label} · {p.reviewReason}{" "}
              {p.policyId && ` · Activated as ${p.policyId}`}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
export function Assistant({ state, actor, dispatch, busy, selected }) {
  const [question, setQuestion] = useState(
      "Why does a high-risk customer need enhanced review?",
    ),
    [answer, setAnswer] = useState(null),
    [customerId, setCustomerId] = useState(
      selected || state.customers[0]?.id || "",
    );
  const c = state.customers.find((c) => c.id === customerId);
  return (
    <div className="lc-stack">
      <section className="lc-card">
        <h2>Evidence-bound assistant</h2>
        <p>
          A free deterministic assistant explains the illustrative rule packs
          and drafts case memos. It makes no decisions, invents no sources and
          does not call an AI service.
        </p>
        <label className="lc-field">
          Case context
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          >
            <option value="">General question</option>
            {state.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.id.slice(0, 6)}
              </option>
            ))}
          </select>
        </label>
        <label className="lc-field">
          Question
          <textarea
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <div className="lc-actions">
          <button
            className="lc-btn"
            onClick={() => setAnswer(answerQuestion(question, c))}
          >
            Explain with sources
          </button>
          <button
            className="lc-btn secondary"
            disabled={
              busy ||
              !c?.checks.length ||
              !["admin", "reviewer", "approver"].includes(actor.role)
            }
            onClick={() =>
              dispatch({ type: "memo.generate", customerId: c.id })
            }
          >
            Draft auditable case memo
          </button>
        </div>
        {answer && (
          <div className="lc-answer">
            <p>{answer.answer}</p>
            {answer.citations?.map((x) => (
              <div key={x.id}>
                <strong>{x.id}</strong> · {x.title || x.text}{" "}
                {x.source && (
                  <a href={x.source} target="_blank" rel="noreferrer">
                    Primary background source
                  </a>
                )}
              </div>
            ))}
            <small>{answer.citations?.[0]?.provenance || answer.mode}</small>
          </div>
        )}
      </section>
      {[...(c?.memos || [])].reverse().map((m) => (
        <section className="lc-card" key={m.id}>
          <h2>Case memo · {when(m.createdAt)}</h2>
          <p>{m.text}</p>
          <pre className="lc-code">{JSON.stringify(m, null, 2)}</pre>
          <button
            className="lc-btn secondary"
            onClick={() => save(m, `clearcase-memo-${c.id.slice(0, 8)}.json`)}
          >
            Download cited memo
          </button>
        </section>
      ))}
    </div>
  );
}
export function ReportsPrivacy({ state, actor, dispatch, busy, open }) {
  const [customerId, setCustomerId] = useState(state.customers[0]?.id || ""),
    [kind, setKind] = useState("access"),
    [note, setNote] = useState(reason);
  const c = state.customers.find((c) => c.id === customerId),
    canSign = ["admin", "approver"].includes(actor.role);
  const decisions = state.customers.flatMap((c) => c.decisions),
    automatic = decisions.filter((d) => d.automatic).length;
  const csv = () => {
    const rows = [
      [
        "Customer",
        "Jurisdiction",
        "Status",
        "Risk",
        "Policy",
        "Next review",
        "Open workflow",
      ],
      ...state.customers.map((c) => [
        c.name,
        c.region,
        c.status,
        c.risk?.tier || "Unassessed",
        c.policy.id,
        c.nextReview || "",
        c.workflow,
      ]),
    ];
    save(
      rows
        .map((r) =>
          r
            .map(
              (v) =>
                '"' +
                String(v)
                  .replace(/^[=+@-]/, "'$&")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n"),
      "clearcase-operations.csv",
      "text/csv",
    );
  };
  return (
    <div className="lc-stack">
      <section className="lc-card">
        <div className="lc-section-head">
          <h2>Operational report</h2>
          <button className="lc-btn secondary" onClick={csv}>
            Download CSV report
          </button>
        </div>
        <div className="lc-metrics-row">
          <div>
            <small>Customers</small>
            <strong>{state.customers.length}</strong>
          </div>
          <div>
            <small>Automatic decisions</small>
            <strong>
              {automatic} / {decisions.length}
            </strong>
          </div>
          <div>
            <small>High / prohibited</small>
            <strong>
              {
                state.customers.filter((c) =>
                  ["High", "Prohibited"].includes(c.risk?.tier),
                ).length
              }
            </strong>
          </div>
          <div>
            <small>Overdue refreshes</small>
            <strong>
              {
                state.customers.filter(
                  (c) =>
                    c.workflow === "refresh_requested" &&
                    c.refreshDue < state.clock,
                ).length
              }
            </strong>
          </div>
        </div>
      </section>
      <section className="lc-card">
        <h2>Privacy & offboarding</h2>
        <p>
          Rehearse data requests, legal holds and retention gates. The five-year
          duration is illustrative and needs counsel review. Prepare a safe
          access response, apply fixed fictional corrections, or minimize a
          retained working record. Audit, past decisions and backups remain
          retained.
        </p>
        <label className="lc-field">
          Customer
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          >
            <option value="">Choose a customer</option>
            {state.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.status}
              </option>
            ))}
          </select>
        </label>
        {c && (
          <>
            <div className="lc-metrics-row">
              <div>
                <small>Legal hold</small>
                <strong>{c.retention?.hold ? "Enabled" : "None"}</strong>
              </div>
              <div>
                <small>Retention deadline</small>
                <strong>{when(c.retention?.dueAt)}</strong>
              </div>
            </div>
            <label className="lc-field">
              Rationale
              <textarea
                value={note}
                maxLength={2000}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <div className="lc-actions">
              <button
                className="lc-btn secondary"
                disabled={busy || !canSign}
                onClick={() =>
                  dispatch({
                    type: "privacy.hold",
                    customerId: c.id,
                    hold: !c.retention?.hold,
                    reason: note,
                  })
                }
              >
                {c.retention?.hold ? "Release legal hold" : "Place legal hold"}
              </button>
              <button
                className="lc-btn secondary"
                disabled={
                  busy ||
                  !canSign ||
                  c.workflow !== "completed" ||
                  c.status === "Closed"
                }
                onClick={() =>
                  dispatch({
                    type: "case.close",
                    customerId: c.id,
                    reason: note,
                  })
                }
              >
                Close relationship
              </button>
              {c.status === "Closed" && c.retention?.dueAt > state.clock && (
                <button
                  className="lc-btn secondary"
                  disabled={busy || actor.role !== "admin"}
                  onClick={() =>
                    dispatch({
                      type: "operations.tick",
                      until: c.retention.dueAt,
                    })
                  }
                >
                  Advance fictional workspace to retention deadline
                </button>
              )}
              <button
                className="lc-btn secondary"
                onClick={() =>
                  save(
                    {
                      mode: "test",
                      customer: c,
                      events: state.events.filter((e) => e.customerId === c.id),
                    },
                    "clearcase-internal-access-review.json",
                  )
                }
              >
                Export internal access review
              </button>
            </div>
            <p className="lc-muted">
              Internal export includes review notes. Assess exemptions and
              redact confidential material before responding to a real data
              subject.
            </p>
            <label className="lc-field">
              Request type
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="access">Access</option>
                <option value="correction">Correction</option>
                <option value="erasure">Erasure</option>
              </select>
            </label>
            <button
              className="lc-btn"
              disabled={
                busy || !["admin", "reviewer", "approver"].includes(actor.role)
              }
              onClick={() =>
                dispatch({
                  type: "privacy.request",
                  customerId: c.id,
                  kind,
                  reason: note,
                })
              }
            >
              Open privacy request
            </button>
          </>
        )}
      </section>
      {state.privacyRequests.map((r) => (
        <section className="lc-card" key={r.id}>
          <div className="lc-section-head">
            <h2>{human(r.kind)} request</h2>
            {status(r.status)}
          </div>
          <button
            className="lc-text-button"
            onClick={() =>
              open(state.customers.find((c) => c.id === r.customerId))
            }
          >
            Open customer record
          </button>
          <p>{r.reason}</p>
          {r.result && <p>{r.result}</p>}
          {r.status === "pending" && (
            <button
              className="lc-btn secondary"
              disabled={busy || !canSign}
              onClick={() =>
                dispatch({
                  type: "privacy.review",
                  requestId: r.id,
                  reason: note,
                })
              }
            >
              Review retention and record outcome
            </button>
          )}
          <PrivacyFulfillment
            request={r}
            customer={state.customers.find((c) => c.id === r.customerId)}
            actor={actor}
            dispatch={dispatch}
            busy={busy}
            reason={note}
            save={save}
          />
        </section>
      ))}
    </div>
  );
}

export function FeedSimulator({ state, actor, dispatch, busy }) {
  const [customerId, setCustomerId] = useState(""),
    [signal, setSignal] = useState("device_change");
  const c = state.customers.find((c) => c.id === customerId),
    allowed = ["admin", "reviewer"].includes(actor.role);
  return (
    <section className="lc-card">
      <h2>Monitoring feed simulator</h2>
      <p>
        Inject a fixed fictional signal. Every event preserves its source ID and
        evidence; screening holds suppress customer messages.
      </p>
      <div className="lc-form-grid">
        <label className="lc-field">
          Customer
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          >
            <option value="">Choose an onboarded customer</option>
            {state.customers
              .filter((c) => !["Pending", "Closed"].includes(c.status))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.id.slice(0, 6)}
                </option>
              ))}
          </select>
        </label>
        <label className="lc-field">
          Simulated signal
          <select value={signal} onChange={(e) => setSignal(e.target.value)}>
            {[
              "device_change",
              "transaction_spike",
              "ownership_change",
              "screening",
              "profile_change",
            ].map((x) => (
              <option key={x} value={x}>
                {human(x)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="lc-actions">
        <button
          className="lc-btn"
          disabled={busy || !allowed || !c}
          onClick={() =>
            dispatch({
              type: "feed.ingest",
              customerId,
              signal,
              eventId: "demo-" + crypto.randomUUID(),
            })
          }
        >
          Inject test signal
        </button>
        {c && (
          <label className="lc-field">
            Customer notification channel
            <select
              value={c.notificationChannel || "email"}
              disabled={busy || !allowed}
              onChange={(e) =>
                dispatch({
                  type: "customer.channel",
                  customerId: c.id,
                  channel: e.target.value,
                })
              }
            >
              {["email", "sms", "push"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {state.monitoringFeed.slice(0, 8).map((e) => (
        <div className="lc-notification" key={e.id}>
          <strong>{human(e.type)}</strong>
          <p>
            {e.externalId} · {when(e.at)} · mock feed
          </p>
        </div>
      ))}
    </section>
  );
}
