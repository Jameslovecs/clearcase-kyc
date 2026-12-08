"use client";
import { useState } from "react";
import { analyzeOwnership } from "../../lib/ownership.mjs";
export default function Ownership({
  customer: c,
  actor,
  busy,
  dispatch,
  onOwner,
}) {
  const [edgeId, setEdgeId] = useState(c.ownershipGraph?.edges[0]?.id || ""),
    [percent, setPercent] = useState("60"),
    [reason, setReason] = useState(
      "Reviewed the synthetic company extract and ownership calculation.",
    );
  if (!c.ownershipGraph)
    return (
      <section className="lc-card">
        <h2>Ownership record</h2>
        <p>
          This earlier case keeps its original ownership snapshot. Create a new
          Merchant example to use linked owner journeys.
        </p>
      </section>
    );
  const graph = c.ownershipGraph,
    analysis = analyzeOwnership(graph),
    canEdit = ["admin", "reviewer"].includes(actor.role);
  return (
    <div className="lc-stack">
      <section className="lc-card">
        <div className="lc-section-head">
          <div>
            <h2>Company, ownership & control</h2>
            <p>
              Multiply each path and add indirect interests. The 25% threshold
              is illustrative; directors and control persons are included
              independently.
            </p>
          </div>
          <span className="lc-pill">
            {analysis.pending.length} people awaiting checks
          </span>
        </div>
        <div className="lc-ownership-graph">
          <div className="lc-graph-root">
            {graph.parties.find((p) => p.id === graph.root)?.name}
            <small>Fictional applicant company</small>
          </div>
          {graph.edges.map((e) => (
            <div className="lc-graph-edge" key={e.id}>
              <span>{graph.parties.find((p) => p.id === e.entity)?.name}</span>
              <strong>→ {e.percent}% →</strong>
              <span>{graph.parties.find((p) => p.id === e.owner)?.name}</span>
            </div>
          ))}
        </div>
        {analysis.gaps.map((g) => (
          <p className="lc-error" key={g}>
            {g} Approval is blocked.
          </p>
        ))}
        <div className="lc-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Person</th>
                <th>Effective interest</th>
                <th>Why checked</th>
                <th>Verification</th>
                <th>Journey</th>
              </tr>
            </thead>
            <tbody>
              {analysis.owners.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                    {p.paths.map((path, i) => (
                      <small className="lc-block" key={i}>
                        {path.calculation}
                      </small>
                    ))}
                  </td>
                  <td>{p.share.toFixed(2)}%</td>
                  <td>
                    {p.reasons.join(" · ") || "Below illustrative threshold"}
                  </td>
                  <td>
                    <span className="lc-pill">{p.status}</span>
                    {p.status === "pending" && (
                      <label className="lc-field">
                        <span>Fictional result</span>
                        <select
                          aria-label={`Fictional result for ${p.name}`}
                          value={p.scenario || "clear"}
                          disabled={
                            busy ||
                            !canEdit ||
                            ["completed", "awaiting_approval"].includes(
                              c.workflow,
                            )
                          }
                          onChange={(e) =>
                            dispatch({
                              type: "owner.configure",
                              customerId: c.id,
                              ownerId: p.id,
                              scenario: e.target.value,
                              reason,
                            })
                          }
                        >
                          <option value="clear">Clear specimen</option>
                          <option value="match">Screening exception</option>
                          <option value="missing">Missing specimen</option>
                        </select>
                      </label>
                    )}
                  </td>
                  <td>
                    {p.required &&
                      ["pending", "needs_information"].includes(p.status) && (
                        <button
                          className="lc-btn secondary"
                          disabled={
                            busy ||
                            !canEdit ||
                            c.workflow === "awaiting_customer" ||
                            c.suppressed ||
                            c.status === "Closed"
                          }
                          onClick={() => onOwner(p.id)}
                        >
                          {p.status === "needs_information"
                            ? "Supplement"
                            : "Verify"}{" "}
                          {p.name.split(" ")[0]}
                        </button>
                      )}
                    {p.status === "needs_review" && (
                      <div className="lc-stack">
                        <p>
                          Inspect the internal owner screening evidence in
                          Checks & evidence.
                        </p>
                        <button
                          className="lc-btn secondary"
                          disabled={
                            busy || !canEdit || c.reviewerId !== actor.id
                          }
                          onClick={() =>
                            dispatch({
                              type: "owner.resolve",
                              customerId: c.id,
                              ownerId: p.id,
                              resolution: "false_positive",
                              reason,
                            })
                          }
                        >
                          Clear fictional match
                        </button>
                        <button
                          className="lc-text-button"
                          disabled={
                            busy || !canEdit || c.reviewerId !== actor.id
                          }
                          onClick={() =>
                            dispatch({
                              type: "owner.resolve",
                              customerId: c.id,
                              ownerId: p.id,
                              resolution: "confirmed",
                              reason,
                            })
                          }
                        >
                          Confirm fictional match
                        </button>
                      </div>
                    )}
                    {p.resolution && (
                      <small>
                        {p.resolution.result.replaceAll("_", " ")} ·{" "}
                        {p.resolution.actor.label}
                      </small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="lc-muted">
          Submit the company first, then complete each person’s separate
          synthetic identity and screening journey. Choose a fixed missing-data
          or screening exception before a person submits. Unresolved people
          block the company; screening dispositions need the assigned analyst.
          No registry lookup or real identity verification occurs.
        </p>
      </section>
      <section className="lc-card">
        <h2>Investigate ownership changes</h2>
        <p>
          Missing percentages, cycles and incomplete required-person checks
          prevent approval. Historical decisions retain their earlier evidence.
        </p>
        <div className="lc-form-grid">
          <label className="lc-field">
            Ownership edge
            <select
              value={edgeId}
              onChange={(e) => {
                setEdgeId(e.target.value);
                setPercent(
                  String(
                    graph.edges.find((x) => x.id === e.target.value).percent,
                  ),
                );
              }}
            >
              {graph.edges.map((e) => (
                <option key={e.id} value={e.id}>
                  {graph.parties.find((p) => p.id === e.owner)?.name}
                </option>
              ))}
            </select>
          </label>
          <label className="lc-field">
            Direct ownership %
            <input
              type="number"
              min="0.01"
              max="100"
              step="0.01"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
            />
          </label>
        </div>
        <label className="lc-field">
          Evidence rationale
          <textarea
            value={reason}
            maxLength={2000}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button
          className="lc-btn secondary"
          disabled={
            busy ||
            !canEdit ||
            ["awaiting_customer", "completed"].includes(c.workflow)
          }
          onClick={() =>
            dispatch({
              type: "ownership.update",
              customerId: c.id,
              edgeId,
              percent: Number(percent),
              reason,
            })
          }
        >
          Recalculate and record change
        </button>
      </section>
    </div>
  );
}
