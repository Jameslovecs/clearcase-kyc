"use client";
import { useEffect, useState } from "react";
import {
  ShieldCheck,
  FileCheck2,
  ListChecks,
  Radio,
  CheckCircle2,
  Users,
  LockKeyhole,
} from "lucide-react";
import Workspace from "./workspace";
import "./lifecycle/lifecycle.css";
export default function Home() {
  const [legacy, setLegacy] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setLegacy(
      q.has("case") ||
        q.has("workspace") ||
        location.hash.includes("invite=") ||
        !!sessionStorage.getItem("clearcase.pending-invitation"),
    );
  }, []);
  if (legacy) return <Workspace />;
  return (
    <main className="lc lc-home">
      <header className="lc-home-header">
        <a className="lc-wordmark" href="/">
          <img src="/favicon.svg" alt="" />
          Clearcase
        </a>
        <nav>
          <a href="/lifecycle">Explore the product</a>
          <a className="lc-btn secondary" href="/workspace">
            <LockKeyhole size={15} />
            Team sign in
          </a>
        </nav>
      </header>
      <section className="lc-home-hero">
        <div>
          <div className="lc-eyebrow">
            KYC LIFECYCLE MANAGEMENT FOR FINTECHS
          </div>
          <h1>
            Know your customer.
            <br />
            <em>
              Keep the whole
              <br />
              picture.
            </em>
          </h1>
          <p className="lc-home-lead">
            From the first identity check to the next review. Bring onboarding,
            risk decisions and ongoing monitoring into one clear workflow.
          </p>
          <div className="lc-actions">
            <a className="lc-btn" href="/lifecycle">
              Try the end-to-end demo
            </a>
            <a className="lc-btn secondary" href="/workspace">
              Open team workspace
            </a>
          </div>
          <p className="lc-home-note">
            No account needed for the demo. Fictional data, simulated
            verification, no charges.
          </p>
        </div>
        <div className="lc-home-preview">
          <div className="lc-section-head">
            <span className="lc-eyebrow">A CONTINUOUS CUSTOMER RECORD</span>
            <ShieldCheck size={22} />
          </div>
          <h2>One journey. Every decision.</h2>
          {[
            [
              FileCheck2,
              "Onboard",
              "A branded customer journey",
              "Evidence collected",
            ],
            [
              ListChecks,
              "Assess & decide",
              "Clear policy, human judgment",
              "Review when needed",
            ],
            [
              Radio,
              "Monitor & refresh",
              "Stay current as things change",
              "History preserved",
            ],
          ].map(([Icon, title, copy, status]) => (
            <div className="lc-check-row" key={title}>
              <div className="lc-check-icon">
                <Icon />
              </div>
              <div>
                <strong>{title}</strong>
                <p>{copy}</p>
              </div>
              <span className="lc-pill">{status}</span>
            </div>
          ))}
          <div className="lc-check-row">
            <CheckCircle2 size={20} />
            <div>
              <strong>Luxembourg + Singapore</strong>
              <p>Payment & e-money workflows · test mode</p>
            </div>
          </div>
        </div>
      </section>
      <section className="lc-home-benefits">
        {[
          [
            Users,
            "Give every role a clear next step",
            "Customers submit, analysts investigate, and separate approvers sign off on exceptions.",
          ],
          [
            ShieldCheck,
            "Explain every outcome",
            "Inspect source evidence, risk factors and the exact policy behind each demonstration decision.",
          ],
          [
            Radio,
            "Go beyond onboarding",
            "Rehearse a new screening hit, an expired document, customer refresh and overdue reminders.",
          ],
        ].map(([Icon, title, copy]) => (
          <div key={title}>
            <Icon size={23} />
            <h3>{title}</h3>
            <p>{copy}</p>
          </div>
        ))}
      </section>
      <section className="lc-home-scope">
        <strong>Ready to demonstrate. Clear about its limits.</strong>
        <p>
          The lifecycle demo uses fictional checks and illustrative policies.
          Saved team rehearsals, hosted customer links and a test API are
          available. The existing private manual-review workspace remains
          available. Real identity providers, screening feeds and legally
          reviewed rule packs are not connected.
        </p>
        <a href="/lifecycle">Explore workflows and launch readiness</a>
      </section>
      <footer>
        <span>Clearcase · A clearer path through customer compliance</span>
        <a href="/privacy">Privacy & scope</a>
        <a href="/demo/">Earlier sandbox</a>
      </footer>
    </main>
  );
}
