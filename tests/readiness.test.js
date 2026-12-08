import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialLifecycle,
  lifecycleCommand,
  PERSONAS,
  publicCustomer,
} from "../lib/lifecycle.mjs";
import { recoveryWorkspace } from "../lib/recovery.mjs";
import {
  createClearcaseClient,
  ClearcaseError,
} from "../examples/clearcase-client.mjs";
import { hostedHandoffUrl } from "../examples/hosted-handoff.mjs";
const at = "2026-12-08T12:00:00.000Z",
  reason =
    "Reviewed the fictional evidence and recorded the operating rationale.";
function fixture({ video = false, scenario = "clean" } = {}) {
  let state = initialLifecycle(at);
  const region = video ? "LU" : "SG";
  const run = (type, data = {}, role = "admin") =>
    (state = lifecycleCommand(
      state,
      { type, customerId: state.customers[0]?.id, ...data },
      PERSONAS[role],
    ));
  run("policy.publish", { region, reason });
  run("customer.create", {
    region,
    scenario,
    ...(video ? { identityMethod: "video" } : {}),
  });
  return {
    run,
    get s() {
      return state;
    },
    get c() {
      return state.customers[0];
    },
  };
}
const submit = (f) =>
  f.run("customer.submit", { consent: true, videoConsent: true }, "customer");
const assign = (f) =>
  f.run("case.assign", {
    reviewerId: PERSONAS.reviewer.id,
    approverId: PERSONAS.approver.id,
  });
test("video requires explicit consent, remains pending and cannot bypass identity with provider retry", () => {
  const f = fixture({ video: true });
  assert.throws(
    () => f.run("customer.submit", { consent: true }, "customer"),
    /video.*consent/,
  );
  submit(f);
  assert.equal(f.c.workflow, "video_pending");
  assert.equal(
    f.c.evidence.some((e) => e.kind === "identity"),
    false,
  );
  assert.equal(f.c.checks[0].status, "needs_review");
  assign(f);
  assert.throws(
    () => f.run("video.start", { scene: "clear", reason }),
    /assigned analyst/,
  );
  assert.throws(
    () => f.run("review.complete", { reason }, "reviewer"),
    /outstanding/,
  );
  const external = publicCustomer(f.c, f.s.brand);
  assert.equal(external.video.status, "waiting_for_operator");
  assert.equal(external.videoSessions, undefined);
});
test("video interrupted and discrepancy attempts remain evidence; only inspected clear scene allows separate approval", () => {
  const f = fixture({ video: true });
  submit(f);
  assign(f);
  for (const scene of ["interrupted", "mismatch", "clear"]) {
    f.run("video.start", { scene, reason }, "reviewer");
    assert.throws(
      () => f.run("video.finish", { reason, inspected: [true] }, "reviewer"),
      /four/,
    );
    f.run(
      "video.finish",
      { reason, inspected: [true, true, true, true], outcome: "passed" },
      "reviewer",
    );
    assert.equal(
      f.c.workflow,
      scene === "clear" ? "analyst_review" : "video_pending",
    );
  }
  assert.equal(f.c.videoSessions.length, 3);
  assert.equal(f.c.videoSessions[1].status, "needs_review");
  assert.equal(f.c.evidence.filter((e) => e.kind === "video").length, 3);
  assert.equal(f.c.decisions.length, 0);
  f.run("review.complete", { reason }, "reviewer");
  assert.throws(
    () => f.run("decision.approve", { reason }),
    /assigned separate/,
  );
  f.run("decision.approve", { reason }, "approver");
  assert.equal(f.c.status, "Active");
  assert.equal(f.c.decisions[0].snapshot.video.length, 3);
  assert.equal(
    publicCustomer(f.c, f.s.brand).evidence.some((e) => e.kind === "video"),
    false,
  );
});
test("access response excludes internal findings, assignments and third-party evidence", () => {
  const f = fixture({ scenario: "high" });
  submit(f);
  f.run("privacy.request", { kind: "access", reason });
  const requestId = f.s.privacyRequests[0].id;
  f.run("privacy.review", { requestId, reason });
  f.run("privacy.fulfill", { requestId, reason });
  const r = f.s.privacyRequests[0];
  assert.equal(r.status, "response_prepared");
  assert.equal(r.package.customer.risk, undefined);
  assert.equal(r.package.events, undefined);
  assert.equal(
    r.package.evidence.some((e) => e.id.startsWith("screen-")),
    false,
  );
  assert.match(r.package.notice, /No response has been sent/);
});
test("correction requires another authorized actor and reopens review while preserving historical snapshots", () => {
  const f = fixture();
  submit(f);
  const snapshot = structuredClone(f.c.decisions[0]);
  f.run("privacy.request", { kind: "correction", reason });
  const requestId = f.s.privacyRequests[0].id;
  f.run("privacy.review", { requestId, reason });
  assert.throws(
    () =>
      f.run("privacy.fulfill", { requestId, reason, correction: "occupation" }),
    /different/,
  );
  assert.throws(
    () =>
      f.run(
        "privacy.fulfill",
        { requestId, reason, correction: "freeform" },
        "approver",
      ),
    /fixed/,
  );
  f.run(
    "privacy.fulfill",
    { requestId, reason, correction: "occupation" },
    "approver",
  );
  assert.equal(f.c.status, "Under review");
  assert.equal(f.c.workflow, "analyst_review");
  assert.match(f.c.profile.occupation, /Self-employed/);
  assert.deepEqual(f.c.decisions[0], snapshot);
  assert.throws(
    () =>
      f.run(
        "privacy.fulfill",
        { requestId, reason, correction: "volume" },
        "approver",
      ),
    /approve/,
  );
});
test("redaction rechecks retention at execution and accurately preserves residual audit and historical evidence", () => {
  const f = fixture();
  submit(f);
  f.run("case.close", { reason });
  f.run("privacy.request", { kind: "erasure", reason });
  const requestId = f.s.privacyRequests[0].id;
  f.run("privacy.review", { requestId, reason });
  assert.equal(f.s.privacyRequests[0].status, "blocked_retention");
  f.run("operations.tick", { until: f.c.retention.dueAt });
  f.run("privacy.reopen", { requestId, reason });
  f.run("privacy.review", { requestId, reason });
  f.run("privacy.hold", { hold: true, reason });
  assert.throws(
    () =>
      f.run(
        "privacy.fulfill",
        { requestId, reason, acknowledgeRetained: true },
        "approver",
      ),
    /Retention/,
  );
  f.run("privacy.hold", { hold: false, reason });
  assert.throws(
    () => f.run("privacy.fulfill", { requestId, reason }, "approver"),
    /Acknowledge/,
  );
  const count = f.s.events.length;
  f.run(
    "privacy.fulfill",
    { requestId, reason, acknowledgeRetained: true },
    "approver",
  );
  assert.equal(f.c.evidence.length, 0);
  assert.ok(f.c.decisions[0].snapshot.evidence.length > 0);
  assert.equal(f.s.events.length, count + 1);
  assert.equal(f.s.privacyRequests[0].status, "partially_fulfilled");
  assert.match(f.s.privacyRequests[0].result, /NOT complete/);
  assert.throws(
    () => f.run("customer.channel", { channel: "sms" }),
    /read-only/,
  );
});
test("recovery preserves historical evidence but clears access, live work and automatic actions in an isolated copy", () => {
  const f = fixture({ scenario: "match" });
  submit(f);
  assign(f);
  f.run("hit.resolve", { resolution: "false_positive", reason }, "reviewer");
  f.run("review.complete", { reason }, "reviewer");
  f.run("operations.configure", { automatic: true });
  const original = JSON.stringify(f.s);
  const recovered = recoveryWorkspace(
    { format: "clearcase-lifecycle-test-v1", state: f.s },
    {
      actor: PERSONAS.admin,
      sourceWorkspace: "original",
      backupId: "backup",
      sha256: "hash",
      reason,
      at,
    },
  );
  assert.equal(JSON.stringify(f.s), original);
  assert.equal(recovered.operations.automatic, false);
  assert.equal(recovered.recovery.approvalHold, true);
  assert.deepEqual(recovered.policies, f.s.policies);
  assert.equal(recovered.customers[0].reviewerId, null);
  assert.equal(recovered.customers[0].workflow, "analyst_review");
  assert.deepEqual(recovered.customers[0].evidence, f.c.evidence);
  assert.ok(
    recovered.events.every((e) => !f.s.events.some((old) => old.id === e.id)),
  );
  assert.equal(
    recovered.events[0].detail.recoveryOriginEventId,
    f.s.events[0].id,
  );
  assert.ok(recovered.webhooks.every((w) => w.status === "cancelled"));
});
const sdk = (options) =>
  createClearcaseClient({
    apiKey: "cc_test_unit_fixture",
    sleep: async () => {},
    ...options,
  });
test("SDK retries transient failures with the SAME idempotency key and prevents credential redirects", async () => {
  const calls = [],
    sleeps = [];
  const client = sdk({
    sleep: async (ms) => sleeps.push(ms),
    fetchImpl: async (url, options) => {
      calls.push(options);
      return calls.length < 3
        ? Response.json(
            { error: "Unavailable" },
            { status: 503, headers: { "Retry-After": "2" } },
          )
        : Response.json({ id: "session" });
    },
  });
  assert.equal(
    (
      await client.createSession(
        { region: "SG", scenario: "clean" },
        "stable-key-001",
      )
    ).id,
    "session",
  );
  assert.equal(calls.length, 3);
  assert.ok(
    calls.every(
      (c) =>
        c.headers["Idempotency-Key"] === "stable-key-001" &&
        c.redirect === "error" &&
        c.credentials === "omit",
    ),
  );
  assert.deepEqual(sleeps, [2000, 2000]);
});
test("SDK refuses payload conflicts without retry and bounds network retries", async () => {
  let count = 0;
  const client = sdk({
    fetchImpl: async () => {
      count++;
      return Response.json(
        { error: "Idempotency key was used for different data." },
        { status: 409 },
      );
    },
  });
  await assert.rejects(
    client.createSession({}, "conflict-key"),
    (e) => e instanceof ClearcaseError && e.status === 409 && e.attempts === 1,
  );
  assert.equal(count, 1);
  const offline = sdk({
    fetchImpl: async () => {
      throw new Error("network");
    },
  });
  await assert.rejects(
    offline.getSession("test"),
    (e) => e.attempts === 3 && e.retryable,
  );
});
test("SDK cancellation stops polling and cursor iteration stops repeated pages", async () => {
  const controller = new AbortController();
  controller.abort(new Error("cancelled by user"));
  let calls = 0;
  const client = sdk({
    fetchImpl: async () => {
      calls++;
      return Response.json({ events: [{ id: "event" }], next_cursor: "same" });
    },
  });
  await assert.rejects(
    client.getSession("test", { signal: controller.signal }),
    /cancelled/,
  );
  assert.equal(calls, 0);
  await assert.rejects(async () => {
    for await (const event of client.events()) assert.equal(event.id, "event");
  }, /Repeated/);
  assert.equal(calls, 2);
});
test("SDK timeout is bounded and handoff accepts only the exact trusted origin and fragment format", async () => {
  const client = sdk({
    timeoutMs: 5,
    maxRetries: 0,
    fetchImpl: (_, options) =>
      new Promise((resolve, reject) =>
        options.signal.addEventListener("abort", () =>
          reject(new Error("abort")),
        ),
      ),
  });
  await assert.rejects(client.getSession("test"), /timed out/);
  const valid =
    "https://clearcase-kyc-james.jamesbonds520.chatgpt.site/onboarding#session=cc_portal_" +
    "a".repeat(64);
  assert.equal(hostedHandoffUrl(valid), valid);
  for (const bad of [
    valid.replace(".site/", ".site.evil.test/"),
    valid.replace("/onboarding", "/other"),
    "javascript:alert(1)",
  ])
    assert.throws(() => hostedHandoffUrl(bad));
  assert.throws(() => sdk({ baseUrl: "http://example.com" }), /HTTPS/);
});

test("owner exception evidence stays internal and a second specimen submission resolves only missing information", async () => {
  const { ownerPortal } = await import("../lib/ownership.mjs");
  const f = fixture({ scenario: "merchant" });
  submit(f);
  assign(f);
  f.run(
    "owner.configure",
    { ownerId: "taylor", scenario: "match", reason },
    "reviewer",
  );
  f.run(
    "owner.configure",
    { ownerId: "riley", scenario: "missing", reason },
    "reviewer",
  );
  f.run("owner.submit", { ownerId: "taylor", consent: true }, "customer");
  f.run("owner.submit", { ownerId: "riley", consent: true }, "customer");
  let p = ownerPortal(f.c, "taylor", f.s.brand);
  assert.equal(p.step, "result");
  assert.equal(p.customerStatus, "Under review");
  assert.equal(
    p.evidence.some((e) => e.kind === "screening"),
    false,
  );
  assert.throws(
    () =>
      f.run("owner.submit", { ownerId: "taylor", consent: true }, "customer"),
    /already verified|not required/,
  );
  assert.throws(
    () =>
      f.run("owner.resolve", {
        ownerId: "taylor",
        resolution: "false_positive",
        reason,
      }),
    /assigned analyst/,
  );
  assert.equal(ownerPortal(f.c, "riley", f.s.brand).step, "information");
  f.run("owner.submit", { ownerId: "riley", consent: true }, "customer");
  f.run("owner.submit", { ownerId: "casey", consent: true }, "customer");
  assert.equal(f.c.status, "Under review");
  f.run(
    "owner.resolve",
    { ownerId: "taylor", resolution: "false_positive", reason },
    "reviewer",
  );
  assert.equal(f.c.ownershipAssessment.pending.length, 0);
  assert.equal(f.c.status, "Under review");
  f.run("review.complete", { reason }, "reviewer");
  f.run("decision.approve", { reason }, "approver");
  assert.equal(f.c.status, "Active");
});
test("a confirmed fictional owner match prohibits the parent merchant", () => {
  const f = fixture({ scenario: "merchant" });
  submit(f);
  assign(f);
  f.run(
    "owner.configure",
    { ownerId: "taylor", scenario: "match", reason },
    "reviewer",
  );
  f.run("owner.submit", { ownerId: "taylor", consent: true }, "customer");
  f.run(
    "owner.resolve",
    { ownerId: "taylor", resolution: "confirmed", reason },
    "reviewer",
  );
  assert.equal(f.c.status, "Closed");
  assert.equal(f.c.risk.tier, "Prohibited");
});

test("recovery acceptance needs a different approver and cannot silently enable background processing", () => {
  const f = fixture();
  submit(f);
  let state = recoveryWorkspace(
    { format: "clearcase-lifecycle-test-v1", state: f.s },
    {
      actor: PERSONAS.admin,
      sourceWorkspace: "source",
      backupId: "backup",
      sha256: "hash",
      reason,
      at,
    },
  );
  assert.throws(
    () =>
      lifecycleCommand(
        state,
        { type: "operations.configure", automatic: true },
        PERSONAS.admin,
      ),
    /different/,
  );
  assert.throws(
    () =>
      lifecycleCommand(
        state,
        { type: "recovery.activate", reason },
        PERSONAS.admin,
      ),
    /different/,
  );
  state = lifecycleCommand(
    state,
    { type: "customer.create", region: "SG", scenario: "clean" },
    PERSONAS.admin,
  );
  state = lifecycleCommand(
    state,
    {
      type: "customer.submit",
      customerId: state.customers[0].id,
      consent: true,
    },
    PERSONAS.customer,
  );
  assert.equal(state.customers[0].status, "Under review");
  state = lifecycleCommand(
    state,
    { type: "recovery.activate", reason },
    PERSONAS.approver,
  );
  assert.equal(state.recovery.approvalHold, false);
  assert.equal(state.operations.automatic, false);
});

test("a reassigned analyst can end an abandoned video attempt and restart without bypassing inspection", () => {
  const f = fixture({ video: true });
  submit(f);
  assign(f);
  f.run("video.start", { scene: "clear", reason }, "reviewer");
  f.run("case.assign", {
    reviewerId: PERSONAS.admin.id,
    approverId: PERSONAS.approver.id,
  });
  assert.throws(
    () =>
      f.run("video.finish", { inspected: [true, true, true, true], reason }),
    /starting operator/,
  );
  f.run("video.cancel", { reason });
  assert.equal(f.c.videoSessions[0].status, "inconclusive");
  assert.equal(f.c.workflow, "video_pending");
  f.run("video.start", { scene: "clear", reason });
  assert.equal(f.c.videoSessions.length, 2);
  assert.equal(f.c.status, "Under review");
});
