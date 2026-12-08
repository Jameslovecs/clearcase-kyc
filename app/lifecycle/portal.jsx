"use client";
import { useState } from "react";
import { identityLabel } from "../../lib/lifecycle.mjs";
import {
  ShieldCheck,
  CheckCircle2,
  FileText,
  LockKeyhole,
  Clock3,
} from "lucide-react";
export default function CustomerPortal({
  customer,
  onSubmit,
  busy,
  error,
  readOnly = false,
  readOnlyMessage = "Switch to the fictional Customer role to submit this journey.",
}) {
  const [consent, setConsent] = useState(false),
    [step, setStep] = useState(0);
  const c = customer;
  const isResult = c.step === "result";
  return (
    <div className="lc-portal" style={{ "--brand": c.brand.color }}>
      <div className="lc-portal-brand">
        <span className="lc-brand-mark">
          <ShieldCheck size={23} />
        </span>
        <strong>{c.brand.name}</strong>
        <span className="lc-pill">Test customer portal</span>
      </div>
      <div className="lc-callout">
        Fictional example only. No real documents, biometrics or personal
        details are collected here.
      </div>
      {isResult ? (
        <div className="lc-portal-result">
          {c.customerStatus === "Approved" ? (
            <CheckCircle2 size={44} />
          ) : (
            <Clock3 size={44} />
          )}
          <h2>{c.customerStatus}</h2>
          <p>
            {c.customerStatus === "Approved"
              ? "Your demonstration onboarding is complete. You can return to the compliance workspace to explore monitoring and refresh."
              : "Thank you. Your information is with the review team. We’ll be in touch if anything else is needed."}
          </p>
          <small>
            This is a simulated result, not an account-opening or identity
            decision.
          </small>
        </div>
      ) : (
        <>
          <div className="lc-steps" aria-label="Onboarding progress">
            {["Your details", "Identity & evidence", "Confirm"].map(
              (name, i) => (
                <span
                  key={name}
                  className={step === i ? "current" : step > i ? "done" : ""}
                >
                  {step > i ? <CheckCircle2 size={16} /> : <b>{i + 1}</b>}
                  {name}
                </span>
              ),
            )}
          </div>
          <h2>
            {c.step === "refresh"
              ? "Let’s keep your details up to date"
              : c.step === "information"
                ? "A little more information"
                : `Welcome, ${c.name.split(" ")[0]}`}
          </h2>
          <p className="lc-muted">
            {c.request ||
              "Complete this short demonstration to see the onboarding experience."}
          </p>
          {step === 0 && (
            <div className="lc-portal-fields">
              <label>
                Full name
                <input value={c.name} readOnly />
              </label>
              <label>
                Country
                <input value={c.profile.residence} readOnly />
              </label>
              <label>
                Purpose of account
                <input value={c.profile.purpose} readOnly />
              </label>
              <label>
                Expected monthly activity
                <input value={c.profile.volume} readOnly />
              </label>
              <small>
                These are fixed fictional details, not editable personal-data
                fields.
              </small>
            </div>
          )}
          {step === 1 && (
            <div className="lc-stack">
              <div className="lc-evidence-card">
                <ShieldCheck />
                <div>
                  <strong>{identityLabel(c)} · simulated</strong>
                  <p>
                    {(c.identityMethod ||
                      (c.region === "SG" ? "myinfo" : "document_liveness")) ===
                    "myinfo"
                      ? "A fictional Myinfo response demonstrates the consent-based path. No Singpass connection is made."
                      : c.identityMethod === "eidas"
                        ? "A fictional digital identity assertion demonstrates this alternative. No eIDAS provider is contacted."
                        : "A synthetic document and liveness receipt demonstrate the remote identity path, including the non-Singpass fallback. No camera is used."}
                  </p>
                </div>
                <span className="lc-pill">Specimen</span>
              </div>
              <div className="lc-evidence-card">
                <FileText />
                <div>
                  <strong>
                    {c.step === "information"
                      ? "Supplemental funds statement"
                      : "Supporting evidence"}
                  </strong>
                  <p>
                    A synthetic evidence record will be attached. No file upload
                    is needed.
                  </p>
                </div>
              </div>
              {c.kind === "business" && (
                <p>
                  Includes a fictional company extract, directors and beneficial
                  owners.
                </p>
              )}
            </div>
          )}
          {step === 2 && (
            <div className="lc-stack">
              <div className="lc-evidence-card">
                <LockKeyhole />
                <div>
                  <strong>Your demonstration submission</strong>
                  <p>
                    The review team will receive only the fictional scenario and
                    synthetic evidence shown here.
                  </p>
                </div>
              </div>
              <label className="lc-check">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                I understand this is a fictional demonstration and agree to
                submit this example.
              </label>
              <a href="/privacy" target="_blank" rel="noreferrer">
                Privacy & demonstration scope
              </a>
            </div>
          )}
          {error && (
            <div className="lc-error" role="alert">
              {error}
            </div>
          )}
          <div className="lc-actions">
            {step > 0 && (
              <button
                className="lc-btn secondary"
                onClick={() => setStep(step - 1)}
                disabled={busy}
              >
                Back
              </button>
            )}
            {step < 2 ? (
              <button className="lc-btn" onClick={() => setStep(step + 1)}>
                Continue
              </button>
            ) : (
              <button
                className="lc-btn"
                disabled={!consent || busy || readOnly}
                onClick={() => onSubmit({ consent })}
              >
                {busy
                  ? "Submitting…"
                  : c.step === "information"
                    ? "Submit sample evidence"
                    : c.step === "refresh"
                      ? "Confirm updated details"
                      : "Submit demonstration"}
              </button>
            )}
          </div>
          {readOnly && <p className="lc-muted">{readOnlyMessage}</p>}
        </>
      )}
      <div className="lc-portal-footer">
        <LockKeyhole size={14} /> Powered by Clearcase · Test mode
      </div>
    </div>
  );
}
