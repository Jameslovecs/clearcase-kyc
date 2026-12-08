"use client";
import { COVERAGE } from "../../lib/coverage.mjs";
export default function Coverage() {
  return (
    <div className="lc-stack">
      <section className="lc-readiness-hero">
        <div>
          <h2>Operational rehearsal, with honest boundaries.</h2>
          <p>
            The core lifecycle is usable with fictional customers today. Real
            identity verification, approved legal rules and regulated production
            onboarding require the external work listed below.
          </p>
        </div>
      </section>
      <section className="lc-card">
        <h2>Proposal coverage</h2>
        <p>
          Mapped to the Luxembourg + Singapore fintech workflow proposal.
          “Implemented” describes functioning application controls; “simulated”
          means no real external provider or identity decision.
        </p>
        <div className="lc-table-wrap">
          <table className="lc-coverage">
            <thead>
              <tr>
                <th>Phase / requirement</th>
                <th>Delivery</th>
                <th>What works and what remains</th>
              </tr>
            </thead>
            <tbody>
              {COVERAGE.map(([phase, area, status, detail]) => (
                <tr key={area}>
                  <td>
                    <small>{phase}</small>
                    <strong className="lc-block">{area}</strong>
                  </td>
                  <td>
                    <span className="lc-pill">{status}</span>
                  </td>
                  <td>{detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
