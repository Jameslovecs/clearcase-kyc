import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialLifecycle,
  lifecycleCommand,
  PERSONAS,
  publicCustomer,
} from "../lib/lifecycle.mjs";
import {
  analyzeOwnership,
  exampleOwnership,
  ownerPortal,
} from "../lib/ownership.mjs";
import {
  signEnvelope,
  verifyEnvelope,
  seal,
  unseal,
  randomSecret,
  digest,
} from "../lib/secure-transport.mjs";
import { processDeliveries } from "../lib/delivery.mjs";
import { inspectRecovery } from "../lib/recovery.mjs";
import { answerQuestion } from "../lib/case-assistant.mjs";
const at = "2026-12-08T12:00:00.000Z",
  reason = "Reviewed synthetic evidence and documented the operating decision.";
function fixture(scenario = "clean") {
  let s = initialLifecycle(at);
  const run = (type, extra = {}, role = "admin") =>
    (s = lifecycleCommand(s, { type, ...extra }, PERSONAS[role]));
  run("policy.publish", { region: "SG", reason });
  run("customer.create", { region: "SG", scenario });
  const id = s.customers[0].id;
  run("customer.submit", { customerId: id, consent: true }, "customer");
  return {
    run: (type, extra = {}, role = "admin") =>
      run(type, { customerId: id, ...extra }, role),
    get s() {
      return s;
    },
    get c() {
      return s.customers[0];
    },
  };
}
test("ownership sums multiple paths, includes control persons and rejects cycles and over-allocation", () => {
  const graph = exampleOwnership();
  let analysis = analyzeOwnership(graph);
  assert.equal(analysis.owners.find((p) => p.id === "taylor").share, 36);
  assert.equal(analysis.owners.find((p) => p.id === "casey").share, 24);
  assert.equal(analysis.pending.length, 3);
  graph.edges.find((e) => e.id === "edge-riley").percent = 30;
  analysis = analyzeOwnership(graph);
  assert.equal(analysis.valid, false);
  graph.edges.push({
    id: "extra",
    entity: "merchant",
    owner: "taylor",
    percent: 10,
  });
  assert.equal(
    analyzeOwnership(graph).owners.find((p) => p.id === "taylor").share,
    46,
  );
  graph.edges[0].percent = 80;
  assert.throws(() => analyzeOwnership(graph), /100%/);
  const loop = exampleOwnership();
  loop.edges.find((e) => e.id === "edge-taylor").owner = "merchant";
  assert.throws(() => analyzeOwnership(loop), /Circular/);
});
test("linked owner projection is scoped and a gap still blocks review after all people verify", () => {
  const f = fixture("merchant");
  const owner = ownerPortal(f.c, "taylor", f.s.brand);
  assert.equal(owner.name, "Taylor Demo");
  assert.equal(owner.risk, undefined);
  assert.equal(owner.evidence.length, 0);
  f.run("ownership.update", { edgeId: "edge-riley", percent: 30, reason });
  for (const ownerId of ["taylor", "riley", "casey"])
    f.run("owner.submit", { ownerId, consent: true }, "customer");
  assert.notEqual(f.c.status, "Active");
  assert.equal(f.c.ownershipAssessment.valid, false);
  assert.throws(
    () =>
      f.run("owner.submit", { ownerId: "taylor", consent: true }, "customer"),
    /already verified/,
  );
});
test("proposal requires independent expert and activates exactly once at its effective date", () => {
  const f = fixture();
  f.run("rules.propose", {
    region: "SG",
    fixture: "refresh30",
    effectiveAt: "2026-12-09T12:00:00.000Z",
    reason,
  });
  const id = f.s.proposals[0].id;
  assert.throws(
    () => f.run("rules.approve", { proposalId: id, reason }),
    /different/,
  );
  f.run("rules.approve", { proposalId: id, reason }, "approver");
  assert.equal(f.s.proposals[0].status, "scheduled");
  f.run("operations.tick", { until: "2026-12-09T12:00:00.000Z" });
  assert.equal(f.s.proposals[0].status, "active");
  assert.equal(f.s.policies.SG.at(-1).reviewDays.Low, 30);
  assert.equal(f.s.policies.SG.at(-1).signedBy.id, PERSONAS.approver.id);
  assert.equal(f.c.decisions[0].snapshot.policy.version, 1);
  f.run("operations.tick");
  assert.equal(
    f.s.events.filter((e) => e.type === "rule_pack_activated").length,
    1,
  );
});
test("processor starts pre-due review, deduplicates reminders and freezes an overdue case", () => {
  const f = fixture();
  const due = f.c.nextReview;
  f.run("operations.tick", {
    until: new Date(Date.parse(due) - 30 * 86400000).toISOString(),
  });
  assert.equal(f.c.workflow, "refresh_requested");
  const count = f.s.notifications.length;
  f.run("operations.tick");
  assert.equal(f.s.notifications.length, count);
  f.run("operations.tick", {
    until: new Date(Date.parse(due) + 31 * 86400000).toISOString(),
  });
  assert.equal(f.c.status, "Frozen");
  assert.ok(f.s.notifications.some((n) => n.key.endsWith("refresh-day--30")));
  assert.equal(f.s.events.at(-1).at, f.s.clock);
});
test("provider retry reaches dead letter, can recover, and ignores irrelevant registry outage", () => {
  const f = fixture("outage");
  f.run("operations.configure", {
    provider: "identity",
    health: "unavailable",
  });
  f.run("operations.tick", { until: "2026-12-08T12:10:00.000Z" });
  f.run("operations.tick", { until: "2026-12-08T12:30:00.000Z" });
  assert.equal(f.c.providerDeadLetter, true);
  f.run("operations.configure", { provider: "identity", health: "healthy" });
  f.run("operations.configure", {
    provider: "registry",
    health: "unavailable",
  });
  f.run("provider.requeue", { reason });
  f.run("operations.tick");
  assert.equal(f.c.providerDown, false);
  assert.notEqual(f.c.workflow, "provider_pending");
});
test("HMAC verification rejects tamper, expired timestamps and invalid signatures; encrypted responses round-trip", async () => {
  const key = randomSecret(),
    payload = { id: "evt-test", mode: "test", data: { status: "Active" } },
    ts = Math.floor(Date.now() / 1000),
    signed = await signEnvelope(key, payload, ts);
  assert.equal(
    (await verifyEnvelope(key, signed.body, signed.signature, ts)).ok,
    true,
  );
  assert.equal(
    (
      await verifyEnvelope(
        key,
        signed.body.replace("Active", "Frozen"),
        signed.signature,
        ts,
      )
    ).ok,
    false,
  );
  assert.equal(
    (await verifyEnvelope(key, signed.body, signed.signature, ts + 301)).ok,
    false,
  );
  assert.equal(
    (await verifyEnvelope(randomSecret(), signed.body, signed.signature, ts))
      .ok,
    false,
  );
  const ciphertext = await seal(key, payload);
  assert.ok(!ciphertext.includes("Active"));
  assert.deepEqual(await unseal(key, ciphertext), payload);
  await assert.rejects(unseal(randomSecret(), ciphertext));
});
test("signed queue survives failures, deduplicates receipts and dead letters after five attempts", async () => {
  const f = fixture();
  f.run("operations.configure", { deliveryFault: "once" });
  const key = randomSecret();
  let { state: s } = await processDeliveries(f.s, { key });
  assert.equal(s.webhooks[0].status, "retry_pending");
  assert.equal(s.mockInbox.length, 0);
  ({ state: s } = await processDeliveries(s, {
    key,
    at: "2026-12-08T12:02:00.000Z",
  }));
  assert.equal(s.webhooks[0].status, "test_received");
  assert.equal(s.mockInbox[0].signatureVerified, true);
  ({ state: s } = await processDeliveries(s, {
    key,
    at: "2026-12-08T12:03:00.000Z",
  }));
  assert.equal(s.mockInbox.length, 1);
  const failing = fixture();
  failing.run("operations.configure", { deliveryFault: "always" });
  s = failing.s;
  for (let i = 0; i < 5; i++)
    ({ state: s } = await processDeliveries(s, {
      key,
      at: new Date(Date.parse(at) + i * 3600000).toISOString(),
    }));
  assert.equal(s.webhooks[0].status, "dead_letter");
  assert.equal(s.webhooks[0].attempts, 5);
});
test("confidential review suppresses notifications and neutralizes API projections", async () => {
  const f = fixture();
  f.run("monitor.trigger", { trigger: "profile", reason });
  f.run("feed.ingest", { signal: "screening", eventId: "screening-001" });
  const { state } = await processDeliveries(f.s, { key: randomSecret() });
  assert.equal(
    state.mockInbox.filter((r) => r.kind === "notification").length,
    0,
  );
  assert.ok(state.notifications.every((n) => n.status === "suppressed"));
  assert.equal(publicCustomer(f.c, f.s.brand).request, null);
});
test("privacy hold and retention block erasure; offboarding preserves evidence", () => {
  const f = fixture();
  f.run("privacy.hold", { hold: true, reason });
  f.run("case.close", { reason });
  f.run("privacy.request", { kind: "erasure", reason });
  f.run(
    "privacy.review",
    { requestId: f.s.privacyRequests[0].id, reason },
    "approver",
  );
  assert.equal(f.s.privacyRequests[0].status, "blocked_retention");
  assert.equal(f.c.evidence.length, 3);
  assert.ok(f.c.retention.dueAt);
  assert.equal(f.c.status, "Closed");
});
test("recovery detects corruption and reconstructs compatible state without mutation", async () => {
  const f = fixture(),
    text = JSON.stringify({
      format: "clearcase-lifecycle-test-v1",
      state: f.s,
    }),
    before = JSON.stringify(f.s);
  const result = await inspectRecovery(text, await digest(text));
  assert.equal(result.verified, true);
  assert.equal(result.customers, 1);
  assert.equal(JSON.stringify(f.s), before);
  await assert.rejects(
    inspectRecovery(text + " ", await digest(text)),
    /checksum/,
  );
  await assert.rejects(inspectRecovery('{"state":{}}'), /Unsupported/);
});
test("assistant refuses unsupported topics and case memo cites existing evidence only", () => {
  const f = fixture("high");
  assert.equal(
    answerQuestion("What is the price of bitcoin?").supported,
    false,
  );
  assert.ok(
    answerQuestion("Explain high risk EDD", f.c).citations.some(
      (x) => x.id === "DEMO-EDD-01",
    ),
  );
  f.run("memo.generate");
  const m = f.c.memos[0];
  assert.equal(m.policy, f.c.policy.id);
  assert.deepEqual(
    m.citations.filter((x) => x.type === "evidence").map((x) => x.id),
    f.c.evidence.map((e) => e.id),
  );
  assert.equal(f.c.decisions.length, 0);
});

test("completed customer requests cancel stale notifications instead of delivering reminders", async () => {
  const f = fixture("missing");
  f.run("information.request", { reason });
  f.run("customer.supply", { consent: true }, "customer");
  const { state } = await processDeliveries(f.s, { key: randomSecret() });
  assert.ok(state.notifications.length);
  assert.ok(state.notifications.every((n) => n.status === "cancelled"));
  assert.equal(
    state.mockInbox.filter((r) => r.kind === "notification").length,
    0,
  );
});
test("signed policy amendments cannot bypass independent proposal review", () => {
  const f = fixture();
  assert.throws(
    () => f.run("policy.publish", { region: "SG", reason, autoApprove: false }),
    /independent/,
  );
  f.run("policy.propose", { region: "SG", reason, autoApprove: false });
  assert.equal(f.s.policies.SG.at(-1).autoApprove, true);
  assert.throws(
    () => f.run("rules.approve", { proposalId: f.s.proposals[0].id, reason }),
    /different/,
  );
});
