import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialLifecycle,
  lifecycleCommand,
  PERSONAS,
  publicCustomer,
  activePolicy,
} from "../lib/lifecycle.mjs";
const reason =
  "Compared the synthetic evidence and documented this demonstration outcome.";
function fixture(scenario = "clean", region = "SG", signed = true) {
  let s = initialLifecycle("2026-12-08T12:00:00.000Z");
  const run = (type, extra = {}, role = "admin") =>
    (s = lifecycleCommand(s, { type, ...extra }, PERSONAS[role]));
  if (signed) run("policy.publish", { region, reason });
  run("customer.create", { scenario, region });
  const id = s.customers[0].id;
  return {
    run: (type, extra = {}, role = "admin") =>
      run(type, { customerId: id, ...extra }, role),
    get state() {
      return s;
    },
    get c() {
      return s.customers.find((c) => c.id === id);
    },
  };
}
function submit(f) {
  f.run("customer.submit", { consent: true }, "customer");
}
function assign(f) {
  f.run("case.assign", {
    reviewerId: PERSONAS.reviewer.id,
    approverId: PERSONAS.approver.id,
  });
}
function review(f, extra = {}) {
  f.run("review.complete", { reason, ...extra }, "reviewer");
}
function approve(f) {
  f.run("decision.approve", { reason }, "approver");
}
test("clean consumers in both regions get automatic approval with a complete versioned snapshot", () => {
  for (const region of ["SG", "LU"]) {
    const f = fixture("clean", region);
    submit(f);
    assert.equal(f.c.status, "Active");
    assert.equal(f.c.risk.score, 0.35);
    assert.equal(f.c.decisions.length, 1);
    assert.equal(f.c.decisions[0].snapshot.policy.status, "approved");
    assert.equal(f.c.decisions[0].snapshot.evidence.length, 3);
    assert.equal(f.state.webhooks[0].payload.decision, "approved");
    assert.ok(f.c.nextReview);
  }
});
test("draft policy never automatically approves", () => {
  const f = fixture("clean", "SG", false);
  submit(f);
  assert.equal(f.c.status, "Under review");
  assert.equal(f.c.decisions.length, 0);
});
test("consent required and submission cannot be repeated", () => {
  const f = fixture();
  assert.throws(() => f.run("customer.submit", {}, "customer"), /consent/);
  assert.throws(() => f.run("customer.submit", { consent: true }), /role/);
  submit(f);
  assert.throws(() => submit(f), /already submitted/);
});
test("screening exception needs resolution, analyst review and a separate assigned approver", () => {
  const f = fixture("match");
  submit(f);
  assign(f);
  assert.throws(() => review(f), /Resolve/);
  f.run("hit.resolve", { resolution: "false_positive", reason }, "reviewer");
  assert.equal(f.c.workflow, "analyst_review");
  review(f);
  assert.throws(
    () => f.run("decision.approve", { reason }, "reviewer"),
    /role/,
  );
  assert.throws(
    () => f.run("decision.approve", { reason }),
    /separate approver/,
  );
  approve(f);
  assert.equal(f.c.status, "Active");
  assert.equal(f.c.decisions[0].automatic, false);
  assert.equal(f.c.decisions[0].reviewer.id, PERSONAS.reviewer.id);
});
test("same-person assignments and unauthorized review are rejected", () => {
  const f = fixture("high");
  submit(f);
  assert.throws(
    () => f.run("case.assign", { reviewerId: "x", approverId: "x" }),
    /different/,
  );
  assign(f);
  assert.throws(
    () => f.run("review.complete", { reason, edd: true }),
    /another analyst/,
  );
});
test("high-risk PEP needs EDD and cannot auto approve", () => {
  const f = fixture("high");
  submit(f);
  assign(f);
  assert.equal(f.c.risk.tier, "High");
  assert.throws(() => review(f), /enhanced due diligence/);
  review(f, { edd: true });
  approve(f);
  assert.ok(f.c.decisions[0].snapshot.edd.completed);
});
test("missing evidence completes customer request and preserves both evidence versions", () => {
  const f = fixture("missing");
  submit(f);
  assign(f);
  assert.throws(() => review(f), /Resolve/);
  f.run("information.request", { reason }, "reviewer");
  assert.equal(publicCustomer(f.c, f.state.brand).step, "information");
  f.run("customer.supply", {}, "customer");
  assert.equal(f.c.gaps.length, 0);
  review(f);
  approve(f);
  assert.equal(f.c.evidence.length, 3);
  assert.ok(f.state.notifications[0].message.includes("demonstration"));
});
test("provider timeout is pending and can safely retry", () => {
  const f = fixture("outage");
  submit(f);
  assert.equal(f.c.workflow, "provider_pending");
  assert.equal(f.c.decisions.length, 0);
  f.run("provider.retry", {}, "reviewer");
  assert.equal(f.c.status, "Active");
  assert.throws(() => f.run("provider.retry", {}, "reviewer"), /not open/);
});
test("confirmed fictional match forces prohibited and rejection", () => {
  const f = fixture("match");
  submit(f);
  f.run("hit.resolve", { resolution: "confirmed", reason }, "reviewer");
  assert.equal(f.c.risk.tier, "Prohibited");
  assert.equal(f.c.status, "Closed");
  assert.equal(f.c.decisions[0].result, "rejected");
});
test("policy changes preserve historical decision snapshots and show new versions", () => {
  const f = fixture();
  submit(f);
  const before = structuredClone(f.c.decisions[0]);
  f.run("policy.propose", { region: "SG", reason, autoApprove: false });
  f.run(
    "rules.approve",
    { proposalId: f.state.proposals[0].id, reason },
    "approver",
  );
  assert.equal(activePolicy(f.state, "SG").version, 2);
  assert.equal(f.c.policy.version, 1);
  assert.deepEqual(f.c.decisions[0], before);
  f.run("monitor.trigger", { trigger: "policy" });
  assert.equal(f.c.policy.version, 2);
  assert.equal(f.c.workflow, "analyst_review");
  assert.deepEqual(f.c.decisions[0], before);
});
test("refresh timer creates deduplicated reminders, limits and freeze; customer refresh restores active", () => {
  const f = fixture();
  submit(f);
  f.run("monitor.trigger", { trigger: "profile" });
  assert.equal(f.c.workflow, "refresh_requested");
  assert.throws(() => review(f), /outstanding/);
  f.run("clock.advance", { days: 30 });
  assert.equal(f.c.status, "Limited");
  const count = f.state.notifications.length;
  f.run("clock.advance", { days: 1 });
  assert.equal(f.state.notifications.length, count);
  f.run("clock.advance", { days: 30 });
  assert.equal(f.c.status, "Frozen");
  f.run("customer.refresh", { consent: true }, "customer");
  assert.equal(f.c.status, "Active");
  assert.equal(f.c.refreshDue, null);
  assert.equal(f.c.decisions.length, 2);
});
test("monitoring screening hold cannot leak reasons or be automatically approved", () => {
  const f = fixture();
  submit(f);
  f.run("monitor.trigger", { trigger: "screening" });
  assert.equal(f.c.status, "Frozen");
  assert.equal(
    f.c.checks.find((c) => c.id === "screening").status,
    "needs_review",
  );
  const visible = publicCustomer(f.c, f.state.brand);
  for (const k of [
    "hit",
    "risk",
    "checks",
    "decisions",
    "suppressed",
    "scenario",
  ])
    assert.equal(visible[k], undefined);
  assert.equal(visible.customerStatus, "Under review");
  assert.equal(
    visible.evidence.some((e) => e.kind === "screening"),
    false,
  );
  assert.equal(f.state.webhooks.at(-1).payload.status, "Under review");
  assert.throws(
    () => f.run("information.request", { reason }, "reviewer"),
    /suppressed/,
  );
  assign(f);
  f.run("hit.resolve", { resolution: "false_positive", reason }, "reviewer");
  assert.equal(f.c.status, "Frozen");
  review(f);
  assert.throws(() => approve(f), /confidential/);
  f.run("confidential.clear", { reason }, "approver");
  approve(f);
  assert.equal(f.c.status, "Active");
});
test("no-change scheduled review retains old decision and adds a new one", () => {
  const f = fixture();
  submit(f);
  const id = f.c.decisions[0].id;
  f.run("monitor.trigger", { trigger: "scheduled" });
  assert.equal(f.c.status, "Active");
  assert.equal(f.c.decisions.length, 2);
  assert.equal(f.c.decisions[0].id, id);
});
test("return to analyst and rejection keep independent authorship", () => {
  const f = fixture("high");
  submit(f);
  assign(f);
  review(f, { edd: true });
  f.run("review.return", { reason }, "approver");
  assert.equal(f.c.reviewedBy, null);
  review(f, { edd: true });
  f.run("decision.reject", { reason }, "approver");
  assert.equal(f.c.status, "Closed");
});
test("webhook retries preserve event identity and never pretend delivery", () => {
  const f = fixture();
  submit(f);
  const id = f.state.webhooks[0].id;
  f.run("webhook.test", { webhookId: id, fail: true });
  assert.equal(f.state.webhooks[0].status, "retry_pending");
  f.run("webhook.test", { webhookId: id });
  assert.equal(f.state.webhooks[0].id, id);
  assert.equal(f.state.webhooks[0].attempts, 2);
  assert.equal(f.state.events.at(-1).detail.externalDelivery, false);
});
test("invalid policy values, unknown scenarios, and viewer writes fail", () => {
  const f = fixture();
  assert.throws(
    () => f.run("policy.publish", { region: "SG", reason, highThreshold: 0 }),
    /threshold/,
  );
  assert.throws(
    () => f.run("policy.publish", { region: "SG", reason, reviewDays: 0 }),
    /cadence/,
  );
  assert.throws(
    () => f.run("customer.create", { region: "SG", scenario: "evil" }),
    /scenario/,
  );
  assert.throws(
    () =>
      lifecycleCommand(
        f.state,
        { type: "clock.advance", days: 10 },
        { id: "v", role: "viewer" },
      ),
    /role/,
  );
});
test("merchant example computes and retains indirect beneficial ownership demonstration", () => {
  const f = fixture("merchant");
  submit(f);
  assert.equal(
    f.c.ownership.find((o) => o.owner === "Taylor Demo").indirectShare,
    36,
  );
  assert.ok(f.c.evidence.some((e) => e.kind === "ownership"));
  assert.equal(
    f.c.checks.find((c) => c.id === "ownership").status,
    "needs_review",
  );
  assign(f);
  assert.throws(() => review(f), /owner/);
  for (const ownerId of ["taylor", "riley", "casey"])
    f.run("owner.submit", { ownerId, consent: true }, "customer");
  assert.equal(f.c.checks.find((c) => c.id === "ownership").status, "clear");
  assert.equal(f.c.evidence.filter((e) => e.ownerId).length, 3);
});
test("commands do not mutate their input state", () => {
  const s = initialLifecycle();
  const before = JSON.stringify(s);
  lifecycleCommand(
    s,
    { type: "customer.create", scenario: "clean", region: "SG" },
    PERSONAS.admin,
  );
  assert.equal(JSON.stringify(s), before);
});

test("jurisdiction-specific identity alternatives and drafts are retained", () => {
  let s = initialLifecycle();
  const run = (command, actor = PERSONAS.admin) =>
    (s = lifecycleCommand(s, command, actor));
  run({
    type: "customer.create",
    scenario: "high",
    region: "SG",
    identityMethod: "document_liveness",
  });
  const id = s.customers[0].id;
  run(
    { type: "customer.submit", customerId: id, consent: true },
    PERSONAS.customer,
  );
  assert.equal(s.customers[0].checks[0].title, "ID document & liveness");
  run(
    { type: "review.draft", customerId: id, reason, edd: true },
    PERSONAS.reviewer,
  );
  assert.equal(s.customers[0].draft.reason, reason);
  assert.equal(s.customers[0].reviewedBy, undefined);
  assert.equal(s.customers[0].decisions.length, 0);
  run({
    type: "customer.create",
    scenario: "clean",
    region: "LU",
    identityMethod: "eidas",
  });
  run(
    { type: "customer.submit", customerId: s.customers[0].id, consent: true },
    PERSONAS.customer,
  );
  assert.equal(s.customers[0].checks[0].title, "eIDAS digital identity");
  assert.throws(
    () =>
      run({
        type: "customer.create",
        scenario: "clean",
        region: "SG",
        identityMethod: "eidas",
      }),
    /identity method/,
  );
});
test("policy weights are versioned and must total 100; hard rules still take priority", () => {
  const f = fixture("high");
  const weights = {
    geography: 0,
    product: 0,
    identity: 100,
    screening: 0,
    business: 0,
    activity: 0,
  };
  f.run("policy.propose", { region: "SG", reason, weights });
  f.run(
    "rules.approve",
    { proposalId: f.state.proposals[0].id, reason },
    "approver",
  );
  assert.deepEqual(activePolicy(f.state, "SG").weights, weights);
  assert.throws(
    () =>
      f.run("policy.publish", {
        region: "SG",
        reason,
        weights: { ...weights, activity: 20 },
      }),
    /100%/,
  );
  submit(f);
  // Existing session retains its earlier policy; changes apply at new assessment cycles.
  assert.equal(f.c.policy.version, 1);
  assert.equal(f.c.risk.tier, "High");
});
