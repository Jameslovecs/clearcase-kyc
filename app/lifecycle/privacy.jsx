"use client";
import { useState } from "react";
import { CORRECTIONS, redactionPlan } from "../../lib/privacy.mjs";
export default function PrivacyFulfillment({
  request: r,
  customer: c,
  actor,
  dispatch,
  busy,
  reason,
  save,
}) {
  const [correction, setCorrection] = useState("occupation"),
    [acknowledge, setAcknowledge] = useState(false);
  const canSign = ["admin", "approver"].includes(actor.role),
    independent = actor.id !== r.requestedBy.id;
  if (!c) return null;
  const plan = redactionPlan(c);
  return (
    <div className="lc-stack">
      {r.kind === "erasure" && (
        <details className="lc-evidence">
          <summary>
            <strong>Working-record redaction plan</strong>
            <span>Partial only</span>
          </summary>
          <h3>Current data to minimize</h3>
          <ul>
            {plan.removable.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <h3>Data still retained</h3>
          <ul>
            {plan.retained.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p>{plan.scope}</p>
        </details>
      )}
      {r.status === "blocked_retention" && (
        <button
          className="lc-btn secondary"
          disabled={busy || !canSign}
          onClick={() =>
            dispatch({ type: "privacy.reopen", requestId: r.id, reason })
          }
        >
          Reconsider after retention or hold changes
        </button>
      )}
      {r.status === "approved_for_simulation" && (
        <>
          {r.kind === "correction" && (
            <label className="lc-field">
              Fixed fictional correction
              <select
                value={correction}
                onChange={(e) => setCorrection(e.target.value)}
              >
                {Object.entries(CORRECTIONS).map(([id, c]) => (
                  <option key={id} value={id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {r.kind === "erasure" && (
            <label className="lc-check">
              <input
                type="checkbox"
                checked={acknowledge}
                onChange={(e) => setAcknowledge(e.target.checked)}
              />
              I understand that audit, historical decisions and backups remain
              retained. This is not full erasure.
            </label>
          )}
          {!independent && r.kind !== "access" && (
            <p className="lc-callout">
              A different authorized teammate must perform this action. In the
              public demo, switch to MLRO if the Administrator opened the
              request.
            </p>
          )}
          <button
            className="lc-btn secondary"
            disabled={
              busy ||
              !canSign ||
              (r.kind !== "access" && !independent) ||
              (r.kind === "erasure" && !acknowledge)
            }
            onClick={() =>
              dispatch({
                type: "privacy.fulfill",
                requestId: r.id,
                reason,
                correction,
                acknowledgeRetained: acknowledge,
              })
            }
          >
            {r.kind === "access"
              ? "Prepare fictional access response"
              : r.kind === "correction"
                ? "Apply correction and reopen review"
                : "Minimize working fictional record"}
          </button>
        </>
      )}
      {r.package && (
        <button
          className="lc-btn secondary"
          onClick={() =>
            save(r.package, "clearcase-fictional-access-response.json")
          }
        >
          Download prepared access response
        </button>
      )}
      {r.fulfilledAt && (
        <p className="lc-muted">
          Performed by {r.fulfilledBy.label} ·{" "}
          {new Date(r.fulfilledAt).toLocaleString("en")}. No external response
          was sent.
        </p>
      )}
    </div>
  );
}
