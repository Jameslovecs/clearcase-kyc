"use client";
import { useEffect, useState } from "react";
import { identityLabel } from "../../lib/lifecycle.mjs";
import { PORTAL_COPY, PORTAL_LANGUAGES } from "../../lib/portal-i18n.mjs";
import {
  ShieldCheck,
  CheckCircle2,
  FileText,
  LockKeyhole,
  Clock3,
} from "lucide-react";
export default function CustomerPortal({
  customer: c,
  onSubmit,
  busy,
  error,
  readOnly = false,
  readOnlyMessage = "Switch to the fictional Customer role to submit this journey.",
}) {
  const [consent, setConsent] = useState(false),
    [videoConsent, setVideoConsent] = useState(false),
    [step, setStep] = useState(0),
    [locale, setLocale] = useState(c.locale || c.brand.locale || "en"),
    [ready, setReady] = useState(false);
  const key = `clearcase.portal-progress:${c.id}:${c.ownerId || "customer"} g${c.requestVersion || 0}:${c.step}`;
  useEffect(() => {
    setConsent(false);
    setVideoConsent(false);
    setStep(0);
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "null");
      if (saved) {
        setStep(Math.min(2, Math.max(0, saved.step || 0)));
        if (PORTAL_COPY[saved.locale]) setLocale(saved.locale);
      }
    } catch {}
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (ready)
      try {
        sessionStorage.setItem(key, JSON.stringify({ step, locale }));
      } catch {}
  }, [step, locale, ready, key]);
  const t = PORTAL_COPY[locale] || PORTAL_COPY.en,
    isResult = c.step === "result";
  return (
    <div
      className="lc-portal"
      lang={locale}
      style={{ "--brand": c.brand.color }}
    >
      <div className="lc-portal-brand">
        <span className="lc-brand-mark">
          <ShieldCheck size={23} />
        </span>
        <strong>{c.brand.name}</strong>
        <span className="lc-pill">{t.test}</span>
      </div>
      <label className="lc-field">
        {t.language}
        <select
          aria-label="Portal language"
          value={locale}
          onChange={(e) => setLocale(e.target.value)}
        >
          {Object.entries(PORTAL_LANGUAGES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="lc-callout">{t.notice}</div>
      {c.video && (
        <div className="lc-callout" lang="en">
          {c.video.notice}{" "}
          {isResult && c.video.status === "waiting_for_operator"
            ? "The assigned operator will complete this step. You can return to this link to check progress."
            : "After submission, an assigned operator reviews the scripted session."}
        </div>
      )}
      {isResult ? (
        <div className="lc-portal-result">
          {c.customerStatus === "Approved" ? (
            <CheckCircle2 size={44} />
          ) : (
            <Clock3 size={44} />
          )}
          <h2>{c.customerStatus === "Approved" ? t.approved : t.review}</h2>
          <p>{c.customerStatus === "Approved" ? t.complete : t.received}</p>
          <small>{t.result}</small>
        </div>
      ) : (
        <>
          <div className="lc-steps" aria-label="Onboarding progress">
            {[t.details, t.evidence, t.confirm].map((name, i) => (
              <span
                key={i}
                className={step === i ? "current" : step > i ? "done" : ""}
              >
                {step > i ? <CheckCircle2 size={16} /> : <b>{i + 1}</b>}
                {name}
              </span>
            ))}
          </div>
          <h2>
            {c.step === "refresh"
              ? t.refresh
              : c.step === "information"
                ? t.information
                : `${t.welcome}, ${c.name.split(" ")[0]}`}
          </h2>
          <p className="lc-muted">
            {locale === "en" && c.request ? c.request : t.intro}
          </p>
          {step === 0 && (
            <div className="lc-portal-fields">
              {[
                [t.name, c.name],
                [t.country, c.profile.residence],
                [t.purpose, c.profile.purpose],
                [t.volume, c.profile.volume],
              ].map(([label, value]) => (
                <label key={label}>
                  {label}
                  <input value={value} readOnly />
                </label>
              ))}
              <small>{t.fixed}</small>
            </div>
          )}
          {step === 1 && (
            <div className="lc-stack">
              <div className="lc-evidence-card">
                <ShieldCheck />
                <div>
                  <strong>
                    {identityLabel(c)} · {t.simulated}
                  </strong>
                  <p>
                    {c.identityMethod === "video"
                      ? "An assigned operator inspects scripted observations after you submit. No identity result is created until that inspection is complete."
                      : t.provider}
                  </p>
                </div>
                <span className="lc-pill">{t.specimen}</span>
              </div>
              <div className="lc-evidence-card">
                <FileText />
                <div>
                  <strong>{t.support}</strong>
                  <p>{t.sample}</p>
                </div>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="lc-stack">
              <div className="lc-evidence-card">
                <LockKeyhole />
                <div>
                  <strong>{t.confirm}</strong>
                  <p>{t.sample}</p>
                </div>
              </div>
              <label className="lc-check">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                {t.consent}
              </label>
              <a href="/privacy" target="_blank" rel="noreferrer">
                {t.privacy}
              </a>
              {c.identityMethod === "video" && c.step === "onboarding" && (
                <label className="lc-check" lang="en">
                  <input
                    type="checkbox"
                    checked={videoConsent}
                    onChange={(e) => setVideoConsent(e.target.checked)}
                  />
                  I consent to the fictional video rehearsal. No camera,
                  microphone or recording is used.
                </label>
              )}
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
                {t.back}
              </button>
            )}
            {step < 2 ? (
              <button className="lc-btn" onClick={() => setStep(step + 1)}>
                {t.next}
              </button>
            ) : (
              <button
                className="lc-btn"
                disabled={
                  !consent ||
                  busy ||
                  readOnly ||
                  (c.identityMethod === "video" &&
                    c.step === "onboarding" &&
                    !videoConsent)
                }
                onClick={() => onSubmit({ consent, locale, videoConsent })}
              >
                {busy ? t.submitting : t.submit}
              </button>
            )}
          </div>
          {readOnly ? (
            <p className="lc-muted">{readOnlyMessage}</p>
          ) : (
            <small className="lc-block">{t.resume}</small>
          )}
        </>
      )}
      <div className="lc-portal-footer">
        <LockKeyhole size={14} />
        Powered by Clearcase · Test mode
      </div>
    </div>
  );
}
