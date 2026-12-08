"use client";
import { useEffect, useState } from "react";
export default function Playground({ credential, saved, onChange }) {
  const [key, setKey] = useState(credential?.token || ""),
    [region, setRegion] = useState("SG"),
    [scenario, setScenario] = useState("clean"),
    [requestId, setRequestId] = useState(""),
    [session, setSession] = useState(null),
    [result, setResult] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setRequestId(crypto.randomUUID());
  }, []);
  useEffect(() => {
    if (credential?.token) setKey(credential.token);
  }, [credential?.token]);
  async function call(path, body, idem) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/" + path, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + key,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(idem ? { "Idempotency-Key": idem } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Test request failed.");
      setResult(data);
      if (data.hosted_url) setSession(data);
      await onChange?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="lc-card">
      <h2>API playground</h2>
      <p>
        Exercise the real test API in a saved workspace. Your test key stays in
        this page’s memory and is sent only to Clearcase.
      </p>
      {!saved ? (
        <p className="lc-muted">
          Open a saved team workspace to create a scoped test key and try this
          integration.
        </p>
      ) : (
        <>
          <label className="lc-field">
            Test API key
            <input
              type="password"
              value={key}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Create a key above or paste your test key"
            />
          </label>
          <div className="lc-form-grid">
            <label className="lc-field">
              Region
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              >
                <option value="SG">Singapore</option>
                <option value="LU">Luxembourg</option>
              </select>
            </label>
            <label className="lc-field">
              Scenario
              <select
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
              >
                {[
                  "clean",
                  "match",
                  "missing",
                  "high",
                  "outage",
                  "merchant",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="lc-field">
            Idempotency key
            <input
              value={requestId}
              maxLength={100}
              onChange={(e) => setRequestId(e.target.value)}
            />
          </label>
          <div className="lc-actions">
            <button
              className="lc-btn"
              disabled={busy || !key || !requestId}
              onClick={() =>
                call("sessions", { mode: "test", region, scenario }, requestId)
              }
            >
              Create / replay test session
            </button>
            <button
              className="lc-btn secondary"
              onClick={() => {
                setRequestId(crypto.randomUUID());
                setSession(null);
                setResult(null);
              }}
            >
              New request ID
            </button>
            <button
              className="lc-btn secondary"
              disabled={busy || !key}
              onClick={() => call("events?limit=20")}
            >
              Read events
            </button>
            {session && (
              <>
                <a
                  className="lc-btn secondary"
                  href={session.hosted_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open hosted journey
                </a>
                <button
                  className="lc-btn secondary"
                  disabled={busy}
                  onClick={() => call("sessions/" + session.id)}
                >
                  Check customer status
                </button>
              </>
            )}
          </div>
          {error && (
            <p className="lc-error" role="alert">
              {error}
            </p>
          )}
          {result && (
            <pre className="lc-code">
              {JSON.stringify(
                {
                  ...result,
                  ...(result.hosted_url
                    ? { hosted_url: "Private customer link available above" }
                    : {}),
                },
                null,
                2,
              )}
            </pre>
          )}
        </>
      )}
    </section>
  );
}
