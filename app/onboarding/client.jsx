"use client";
import { useEffect, useState } from "react";
import CustomerPortal from "../lifecycle/portal";
import "../lifecycle/lifecycle.css";
export default function Onboarding() {
  const [token, setToken] = useState(""),
    [customer, setCustomer] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function request(value, data) {
    const r = await fetch("/api/lifecycle/portal", {
      method: data ? "POST" : "GET",
      cache: "no-store",
      headers: {
        "X-Clearcase-Portal": value,
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "Could not load this session.");
    return result;
  }
  useEffect(() => {
    const raw = new URLSearchParams(location.hash.slice(1)).get("session");
    if (raw) {
      sessionStorage.setItem("clearcase.portal-session", raw);
      history.replaceState(null, "", "/onboarding");
    }
    const value = raw || sessionStorage.getItem("clearcase.portal-session");
    if (!value) {
      setError(
        "This portal needs a customer link. Create one in a saved Clearcase lifecycle workspace.",
      );
      return;
    }
    setToken(value);
    request(value)
      .then((d) => setCustomer(d.customer))
      .catch((e) => setError(e.message));
  }, []);
  async function submit(data) {
    setBusy(true);
    setError("");
    try {
      setCustomer((await request(token, data)).customer);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="lc lc-hosted">
      <a className="lc-wordmark" href="/">
        Clearcase
      </a>
      {customer ? (
        <CustomerPortal
          customer={customer}
          onSubmit={submit}
          busy={busy}
          error={error}
        />
      ) : (
        <div className="lc-card">
          <h1>
            {error
              ? "Customer link unavailable"
              : "Opening your secure session…"}
          </h1>
          <p role={error ? "alert" : undefined}>{error}</p>
          <a href="/lifecycle">Try the public demonstration</a>
        </div>
      )}
    </main>
  );
}
