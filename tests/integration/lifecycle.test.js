import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { Miniflare } from "miniflare";
import { handleApi } from "../../lib/kyc-api.mjs";
let mf, env;
before(async () => {
  mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("test")}}',
    compatibilityDate: "2026-05-15",
    d1Databases: ["DB"],
    r2Buckets: ["BUCKET"],
  });
  env = {
    DB: await mf.getD1Database("DB"),
    BUCKET: await mf.getR2Bucket("BUCKET"),
  };
  for (const file of (await readdir(new URL("../../drizzle/", import.meta.url)))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const sql = await readFile(
      new URL("../../drizzle/" + file, import.meta.url),
      "utf8",
    );
    await env.DB.batch(
      sql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => env.DB.prepare(s)),
    );
  }
});
after(async () => {
  await mf?.dispose();
});
const who = (name) => ({ id: "life-" + name, email: name + "@example.test" });
async function call(user, path, method = "GET", data, extra = {}) {
  const r = await handleApi(
    new Request("https://clearcase.test/api/" + path, {
      method,
      headers: {
        ...(user
          ? {
              "oai-authenticated-user-id": user.id,
              "oai-authenticated-user-email": user.email,
            }
          : {}),
        ...(method !== "GET"
          ? {
              Origin: "https://clearcase.test",
              "Content-Type": "application/json",
            }
          : {}),
        ...extra,
      },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    }),
    env,
  );
  return { status: r.status, body: await r.json() };
}
async function ok(...args) {
  const r = await call(...args);
  assert.ok(r.status < 300, JSON.stringify(r));
  return r.body;
}
const reason = "Reviewed all synthetic records and approved the test workflow.";
async function fixture(tag, scenario = "clean", options = {}) {
  const admin = who(tag + "-admin"),
    reviewer = who(tag + "-reviewer"),
    approver = who(tag + "-approver"),
    viewer = who(tag + "-viewer");
  const org = await ok(admin, "workspaces", "POST", {
    name: "Lifecycle " + tag,
  });
  for (const [u, role] of [
    [reviewer, "reviewer"],
    [approver, "approver"],
    [viewer, "viewer"],
  ]) {
    const inv = await ok(admin, `workspaces/${org.id}/invitations`, "POST", {
      email: u.email,
      role,
    });
    await ok(u, "invitations/accept", "POST", { token: inv.token });
  }
  const path = `workspaces/${org.id}/lifecycle`;
  const command = async (u, type, data = {}) => {
    const { state } = await ok(u, path);
    return (
      await ok(u, path, "POST", {
        version: state.version,
        command: { type, ...data },
      })
    ).state;
  };
  const region = options.region || "SG";
  await command(admin, "policy.publish", { region, reason });
  const s = await command(admin, "customer.create", {
    region,
    scenario,
    ...options,
  });
  const id = s.customers[0].id;
  const access = await ok(admin, path + "/portal", "POST", { customerId: id });
  return { admin, reviewer, approver, viewer, org, path, id, access, command };
}
async function submit(f) {
  return ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true },
    { "X-Clearcase-Portal": f.access.token },
  );
}
test("saved hosted customer submits once and another permitted teammate sees the complete state", async () => {
  const f = await fixture("hosted");
  const opened = await ok(null, "lifecycle/portal", "GET", undefined, {
    "X-Clearcase-Portal": f.access.token,
  });
  assert.equal(opened.customer.step, "onboarding");
  const done = await submit(f);
  assert.equal(done.customer.customerStatus, "Approved");
  assert.equal(
    (
      await call(
        null,
        "lifecycle/portal",
        "POST",
        { consent: true },
        { "X-Clearcase-Portal": f.access.token },
      )
    ).status,
    409,
  );
  const data = await ok(f.viewer, f.path);
  assert.equal(data.state.customers[0].status, "Active");
  assert.equal(data.state.customers[0].decisions.length, 1);
  assert.ok(data.state.events.length >= 4);
  assert.equal(JSON.stringify(done).includes("risk"), false);
});
test("cross-tenant, anonymous, viewer and forged-actor mutation attempts fail", async () => {
  const f = await fixture("isolation");
  assert.equal((await call(null, f.path)).status, 401);
  assert.equal((await call(who("outsider"), f.path)).status, 404);
  const s = (await ok(f.viewer, f.path)).state;
  assert.equal(
    (
      await call(f.viewer, f.path, "POST", {
        version: s.version,
        command: { type: "policy.publish", region: "SG", reason },
        actor: { role: "admin" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call(f.admin, f.path, "POST", {
        version: s.version,
        command: { type: "customer.submit", customerId: f.id, consent: true },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        f.admin,
        f.path,
        "POST",
        { version: s.version, command: { type: "clock.advance", days: 1 } },
        { Origin: "https://evil.test" },
      )
    ).status,
    403,
  );
});
test("saved match investigation enforces assigned reviewer and a separate authorized approver", async () => {
  const f = await fixture("review", "match");
  await submit(f);
  await f.command(f.admin, "case.assign", {
    customerId: f.id,
    reviewerId: f.reviewer.id,
    approverId: f.approver.id,
  });
  await f.command(f.reviewer, "hit.resolve", {
    customerId: f.id,
    resolution: "false_positive",
    reason,
  });
  await f.command(f.reviewer, "review.complete", { customerId: f.id, reason });
  let s = (await ok(f.admin, f.path)).state;
  const self = await call(f.reviewer, f.path, "POST", {
    version: s.version,
    command: { type: "decision.approve", customerId: f.id, reason },
  });
  assert.equal(self.status, 400);
  s = await f.command(f.approver, "decision.approve", {
    customerId: f.id,
    reason,
  });
  assert.equal(s.customers[0].status, "Active");
  assert.equal(s.customers[0].decisions[0].reviewer.id, f.reviewer.id);
  assert.equal(s.customers[0].decisions[0].actor.id, f.approver.id);
});
test("expired and revoked customer links fail; tokens are hashed at rest", async () => {
  const f = await fixture("tokens");
  const row = await env.DB.prepare("SELECT * FROM lifecycle_tokens WHERE id=?")
    .bind(f.access.id)
    .first();
  assert.notEqual(row.token_hash, f.access.token);
  assert.equal(row.token_hash.length, 64);
  await env.DB.prepare(
    "UPDATE lifecycle_tokens SET expires_at='2000-01-01T00:00:00.000Z' WHERE id=?",
  )
    .bind(f.access.id)
    .run();
  assert.equal(
    (
      await call(null, "lifecycle/portal", "GET", undefined, {
        "X-Clearcase-Portal": f.access.token,
      })
    ).status,
    401,
  );
  const fresh = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
  });
  await ok(f.admin, f.path + "/keys/" + fresh.id, "DELETE");
  assert.equal(
    (
      await call(null, "lifecycle/portal", "GET", undefined, {
        "X-Clearcase-Portal": fresh.token,
      })
    ).status,
    401,
  );
});
test("stale writes and racing portal submissions produce only one decision", async () => {
  const f = await fixture("race");
  const old = (await ok(f.admin, f.path)).state;
  await f.command(f.admin, "brand.update", {
    name: "Demo payments",
    color: "#654321",
  });
  assert.equal(
    (
      await call(f.admin, f.path, "POST", {
        version: old.version,
        command: { type: "clock.advance", days: 1 },
      })
    ).status,
    409,
  );
  const results = await Promise.all([
    call(
      null,
      "lifecycle/portal",
      "POST",
      { consent: true },
      { "X-Clearcase-Portal": f.access.token },
    ),
    call(
      null,
      "lifecycle/portal",
      "POST",
      { consent: true },
      { "X-Clearcase-Portal": f.access.token },
    ),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const s = (await ok(f.admin, f.path)).state;
  assert.equal(s.customers[0].decisions.length, 1);
  assert.equal(
    s.events.filter((e) => e.type === "customer_consented_and_submitted")
      .length,
    1,
  );
});
test("test API is tenant-scoped, rejects real profiles, supports hosted sessions and revocation", async () => {
  const a = await fixture("apiA"),
    b = await fixture("apiB");
  const key = await ok(a.admin, a.path + "/keys", "POST", {
    label: "Demo integration",
  });
  const auth = { Authorization: "Bearer " + key.token };
  assert.equal(
    (
      await call(
        null,
        "v1/sessions",
        "POST",
        { mode: "live", region: "SG", scenario: "clean" },
        auth,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        null,
        "v1/sessions",
        "POST",
        {
          mode: "test",
          region: "SG",
          scenario: "clean",
          name: "Personal data",
        },
        auth,
      )
    ).status,
    400,
  );
  const session = await ok(
    null,
    "v1/sessions",
    "POST",
    { mode: "test", region: "SG", scenario: "clean" },
    auth,
  );
  assert.ok(session.hosted_url.includes("/onboarding#session="));
  assert.equal(
    (await call(null, "v1/sessions/" + b.id, "GET", undefined, auth)).status,
    404,
  );
  const token = new URLSearchParams(
    new URL(session.hosted_url).hash.slice(1),
  ).get("session");
  await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true },
    { "X-Clearcase-Portal": token },
  );
  assert.equal(
    (await ok(null, "v1/sessions/" + session.id, "GET", undefined, auth))
      .status,
    "Active",
  );
  assert.ok(
    (await ok(null, "v1/events", "GET", undefined, auth)).events.length,
  );
  await ok(a.admin, a.path + "/keys/" + key.id, "DELETE");
  assert.equal(
    (await call(null, "v1/events", "GET", undefined, auth)).status,
    401,
  );
});
test("server audit survives exports and database triggers reject mutation", async () => {
  const f = await fixture("audit");
  await submit(f);
  const exported = await ok(f.viewer, f.path + "/export");
  assert.equal(exported.mode, "test");
  assert.equal(exported.serverAudit.length, exported.state.events.length);
  await assert.rejects(
    env.DB.prepare("DELETE FROM lifecycle_events WHERE org_id=?")
      .bind(f.org.id)
      .run(),
    /immutable/,
  );
  await assert.rejects(
    env.DB.prepare("UPDATE lifecycle_events SET type='changed' WHERE org_id=?")
      .bind(f.org.id)
      .run(),
    /immutable/,
  );
});
test("new portal link handles evidence resubmission while old token cannot be reused", async () => {
  const f = await fixture("evidence", "missing");
  await submit(f);
  await f.command(f.reviewer, "information.request", {
    customerId: f.id,
    reason,
  });
  const fresh = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
  });
  assert.equal(
    (
      await call(
        null,
        "lifecycle/portal",
        "POST",
        { consent: true },
        { "X-Clearcase-Portal": f.access.token },
      )
    ).status,
    409,
  );
  await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true },
    { "X-Clearcase-Portal": fresh.token },
  );
  const s = (await ok(f.reviewer, f.path)).state;
  assert.equal(s.customers[0].gaps.length, 0);
  assert.equal(s.customers[0].workflow, "analyst_review");
});

test("idempotent API sessions replay the same encrypted response and reject conflicting requests", async () => {
  env.CLEARCASE_APP_SECRET = crypto.randomUUID() + crypto.randomUUID();
  const f = await fixture("idem"),
    key = await ok(f.admin, f.path + "/keys", "POST", {
      label: "Idempotency test",
    }),
    headers = {
      Authorization: "Bearer " + key.token,
      "Idempotency-Key": "onboarding-request-001",
    };
  const data = { mode: "test", region: "SG", scenario: "clean" };
  const [a, b] = await Promise.all([
    ok(null, "v1/sessions", "POST", data, headers),
    ok(null, "v1/sessions", "POST", data, headers),
  ]);
  assert.deepEqual(a, b);
  assert.equal(
    (
      await call(
        null,
        "v1/sessions",
        "POST",
        { ...data, scenario: "high" },
        headers,
      )
    ).status,
    409,
  );
  const row = await env.DB.prepare(
    "SELECT * FROM lifecycle_requests WHERE org_id=?",
  )
    .bind(f.org.id)
    .first();
  assert.ok(!row.response_sealed.includes("cc_portal_"));
  assert.ok(!row.response_sealed.includes(a.id));
  const s = (await ok(f.admin, f.path)).state;
  assert.equal(s.customers.length, 2);
});
test("unused portal links are scoped to request cycle and owner links cannot verify another person", async () => {
  const f = await fixture("scope", "missing");
  const stale = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
  });
  await submit(f);
  await f.command(f.reviewer, "information.request", {
    customerId: f.id,
    reason,
  });
  assert.equal(
    (
      await call(
        null,
        "lifecycle/portal",
        "POST",
        { consent: true },
        { "X-Clearcase-Portal": stale.token },
      )
    ).status,
    409,
  );
  const m = await fixture("owners", "merchant");
  await submit(m);
  const access = await ok(m.reviewer, m.path + "/portal", "POST", {
    customerId: m.id,
    ownerId: "taylor",
  });
  const result = await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true, ownerId: "riley" },
    { "X-Clearcase-Portal": access.token },
  );
  assert.equal(result.customer.name, "Taylor Demo");
  assert.equal(result.customer.customerStatus, "Approved");
  const s = (await ok(m.admin, m.path)).state;
  assert.equal(
    s.customers[0].ownershipGraph.parties.find((p) => p.id === "riley").status,
    "pending",
  );
  assert.equal(
    (
      await call(m.admin, m.path, "POST", {
        version: s.version,
        command: {
          type: "owner.submit",
          customerId: m.id,
          ownerId: "riley",
          consent: true,
        },
      })
    ).status,
    403,
  );
});
test("durable delivery receipts survive reload and are never duplicated by processor replay", async () => {
  const f = await fixture("delivery");
  await submit(f);
  let s = (await ok(f.admin, f.path)).state;
  let processed = await ok(f.admin, f.path + "/process", "POST", {
    version: s.version,
  });
  assert.equal(processed.state.mockInbox.length, 1);
  assert.equal(processed.state.mockInbox[0].signatureVerified, true);
  processed = await ok(f.admin, f.path + "/process", "POST", {
    version: processed.state.version,
  });
  assert.equal(processed.state.mockInbox.length, 1);
  const count = await env.DB.prepare(
    "SELECT count(*) n FROM lifecycle_receipts WHERE org_id=?",
  )
    .bind(f.org.id)
    .first();
  assert.equal(count.n, 1);
  assert.equal(
    (
      await call(f.viewer, f.path + "/process", "POST", {
        version: processed.state.version,
      })
    ).status,
    403,
  );
});
test("monitoring API deduplicates source events, detects mismatches and paginates neutral outbound events", async () => {
  const f = await fixture("feed");
  await submit(f);
  const key = await ok(f.admin, f.path + "/keys", "POST", {
      label: "Monitor events",
    }),
    headers = { Authorization: "Bearer " + key.token };
  const data = {
    mode: "test",
    customer_id: f.id,
    signal: "device_change",
    source_event_id: "source-event-001",
  };
  const a = await ok(null, "v1/events", "POST", data, headers),
    b = await ok(null, "v1/events", "POST", data, headers);
  assert.equal(a.id, b.id);
  assert.equal(b.duplicate, true);
  assert.equal(
    (
      await call(
        null,
        "v1/events",
        "POST",
        { ...data, signal: "screening" },
        headers,
      )
    ).status,
    409,
  );
  const first = await ok(null, "v1/events?limit=1", "GET", undefined, headers);
  assert.equal(first.events.length, 1);
  assert.ok(first.next_cursor);
  const second = await ok(
    null,
    "v1/events?after=" + first.next_cursor,
    "GET",
    undefined,
    headers,
  );
  assert.notEqual(second.events[0].id, first.events[0].id);
  assert.ok(!JSON.stringify(second).includes("device_change"));
});
test("private snapshot checks integrity, validates an isolated restore and rejects cross-organization access", async () => {
  const f = await fixture("backup");
  await submit(f);
  const created = await ok(f.admin, f.path + "/backups", "POST", {});
  assert.equal(created.summary.customers, 1);
  const checked = await ok(
    f.admin,
    f.path + "/backups/" + created.id + "/verify",
    "POST",
    {},
  );
  assert.equal(checked.summary.verified, true);
  assert.equal(
    (await call(who("backup-outsider"), f.path + "/backups/" + created.id))
      .status,
    404,
  );
  assert.equal(
    (await call(f.viewer, f.path + "/backups/" + created.id)).status,
    403,
  );
  const row = await env.DB.prepare("SELECT * FROM lifecycle_backups WHERE id=?")
    .bind(created.id)
    .first();
  assert.ok(row.verified_at);
  assert.ok(row.object_key.startsWith(f.org.id + "/"));
  await env.BUCKET.put(row.object_key, '{"tampered":true}');
  assert.equal(
    (
      await call(
        f.admin,
        f.path + "/backups/" + created.id + "/verify",
        "POST",
        {},
      )
    ).status,
    422,
  );
  const current = (await ok(f.admin, f.path)).state;
  assert.equal(current.customers[0].status, "Active");
});
test("background processor requires its own secret and skips workspaces without opt-in", async () => {
  env.CLEARCASE_SCHEDULER_SECRET = crypto.randomUUID() + crypto.randomUUID();
  const a = await fixture("cron-on"),
    b = await fixture("cron-off");
  await submit(a);
  await submit(b);
  await a.command(a.admin, "operations.configure", { automatic: true });
  assert.equal((await call(null, "internal/tick", "POST", {})).status, 401);
  const tick = await ok(
    null,
    "internal/tick",
    "POST",
    {},
    {
      Authorization: "Bearer " + env.CLEARCASE_SCHEDULER_SECRET,
      Origin: "https://scheduler.test",
    },
  );
  assert.equal(tick.processed, 1);
  assert.equal(tick.failed, 0);
  const stateA = (await ok(a.admin, a.path)).state,
    stateB = (await ok(b.admin, b.path)).state;
  assert.equal(stateA.mockInbox.length, 1);
  assert.equal(stateB.mockInbox.length, 0);
  assert.ok(stateA.operations.lastProcessedAt);
  assert.ok(
    (await ok(a.admin, a.path + "/operations")).scheduler.lastHeartbeat,
  );
});

test("saved video portal needs explicit consent and records independent operator and approver history", async () => {
  const f = await fixture("video", "clean", {
    region: "LU",
    identityMethod: "video",
  });
  const portalHeaders = { "X-Clearcase-Portal": f.access.token };
  assert.equal(
    (
      await call(
        null,
        "lifecycle/portal",
        "POST",
        { consent: true },
        portalHeaders,
      )
    ).status,
    400,
  );
  const done = await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true, videoConsent: true, outcome: "passed" },
    portalHeaders,
  );
  assert.equal(done.customer.video.status, "waiting_for_operator");
  await f.command(f.admin, "case.assign", {
    customerId: f.id,
    reviewerId: f.reviewer.id,
    approverId: f.approver.id,
  });
  await f.command(f.reviewer, "video.start", {
    customerId: f.id,
    scene: "clear",
    reason,
  });
  await f.command(f.reviewer, "video.finish", {
    customerId: f.id,
    inspected: [true, true, true, true],
    reason,
  });
  await f.command(f.reviewer, "review.complete", { customerId: f.id, reason });
  const final = await f.command(f.approver, "decision.approve", {
    customerId: f.id,
    reason,
  });
  assert.equal(final.customers[0].status, "Active");
  assert.equal(
    final.customers[0].decisions[0].snapshot.video[0].operator.id,
    f.reviewer.id,
  );
  const projection = await ok(
    null,
    "lifecycle/portal",
    "GET",
    undefined,
    portalHeaders,
  );
  assert.equal(projection.customer.video.status, "complete");
  assert.equal(projection.customer.videoSessions, undefined);
  const exportData = await ok(f.viewer, f.path + "/export");
  assert.ok(
    exportData.serverAudit.some((e) => e.type === "video_session_completed"),
  );
});

test("recovery restores a real isolated workspace with no inherited teammate access or credentials", async () => {
  const f = await fixture("restore");
  await submit(f);
  const snapshot = await ok(f.admin, f.path + "/backups", "POST", {});
  const current = await ok(f.admin, f.path);
  const payload = {
    version: current.state.version,
    name: "Isolated recovery",
    reason,
  };
  assert.equal(
    (
      await call(
        f.viewer,
        f.path + `/backups/${snapshot.id}/restore`,
        "POST",
        payload,
      )
    ).status,
    403,
  );
  const outsider = who("restore-outsider");
  assert.equal(
    (
      await call(
        outsider,
        f.path + `/backups/${snapshot.id}/restore`,
        "POST",
        payload,
      )
    ).status,
    404,
  );
  const restored = await ok(
    f.admin,
    f.path + `/backups/${snapshot.id}/restore`,
    "POST",
    payload,
  );
  const target = `workspaces/${restored.workspaceId}/lifecycle`;
  const opened = await ok(f.admin, target);
  assert.equal(opened.team.length, 1);
  assert.equal(opened.actor.role, "admin");
  assert.deepEqual(
    opened.state.customers[0].evidence,
    current.state.customers[0].evidence,
  );
  assert.equal(opened.state.operations.automatic, false);
  assert.equal(opened.state.recovery.approvalHold, true);
  assert.deepEqual(opened.state.policies, current.state.policies);
  assert.equal(opened.state.customers[0].reviewerId, null);
  assert.equal((await call(f.reviewer, target)).status, 404);
  assert.equal((await call(outsider, target)).status, 404);
  assert.equal((await ok(f.admin, target + "/keys")).keys.length, 0);
  const audit = await ok(f.admin, target + "/export");
  assert.equal(audit.serverAudit.length, opened.state.events.length);
  assert.ok(audit.serverAudit.some((e) => e.type === "workspace_restored"));
  const selfAccept = await call(f.admin, target, "POST", {
    version: opened.state.version,
    command: { type: "recovery.activate", reason },
  });
  assert.equal(selfAccept.status, 400);
  const invitation = await ok(
    f.admin,
    `workspaces/${restored.workspaceId}/invitations`,
    "POST",
    { email: f.approver.email, role: "approver" },
  );
  await ok(f.approver, "invitations/accept", "POST", {
    token: invitation.token,
  });
  const accepted = await ok(f.approver, target, "POST", {
    version: opened.state.version,
    command: { type: "recovery.activate", reason },
  });
  assert.equal(accepted.state.recovery.approvalHold, false);
  assert.equal(accepted.state.operations.automatic, false);
  const source = await ok(f.admin, f.path);
  assert.equal(source.state.customers[0].status, "Active");
  assert.equal(source.state.customers[0].decisions.length, 1);
  assert.equal(
    (
      await call(
        f.admin,
        f.path + `/backups/${snapshot.id}/restore`,
        "POST",
        payload,
      )
    ).status,
    409,
  );
  const orgs = await ok(f.admin, "workspaces");
  assert.equal(orgs.organizations.length, 2);
});

test("corrupt recovery snapshot cannot create a workspace or modify audit", async () => {
  const f = await fixture("corrupt-restore");
  await submit(f);
  const snapshot = await ok(f.admin, f.path + "/backups", "POST", {});
  const row = await env.DB.prepare(
    "SELECT object_key FROM lifecycle_backups WHERE id=?",
  )
    .bind(snapshot.id)
    .first();
  await env.BUCKET.put(row.object_key, '{"tampered":true}');
  const current = await ok(f.admin, f.path);
  const result = await call(
    f.admin,
    f.path + `/backups/${snapshot.id}/restore`,
    "POST",
    { version: current.state.version, name: "Should not exist", reason },
  );
  assert.equal(result.status, 422);
  assert.match(result.body.error, /checksum/);
  assert.equal((await ok(f.admin, "workspaces")).organizations.length, 1);
  assert.equal(
    (await ok(f.admin, f.path)).state.version,
    current.state.version,
  );
});

test("saved privacy minimization revokes hosted links atomically, retains audit and denies cross-tenant access", async () => {
  const f = await fixture("privacy-fulfill");
  await submit(f);
  await f.command(f.admin, "case.close", { customerId: f.id, reason });
  let state = await f.command(f.admin, "privacy.request", {
    customerId: f.id,
    kind: "erasure",
    reason,
  });
  const requestId = state.privacyRequests[0].id;
  await f.command(f.admin, "operations.tick", {
    until: state.customers[0].retention.dueAt,
  });
  state = await f.command(f.admin, "privacy.review", { requestId, reason });
  const denied = await call(f.admin, f.path, "POST", {
    version: state.version,
    command: {
      type: "privacy.fulfill",
      requestId,
      reason,
      acknowledgeRetained: true,
    },
  });
  assert.equal(denied.status, 400);
  state = await f.command(f.approver, "privacy.fulfill", {
    requestId,
    reason,
    acknowledgeRetained: true,
  });
  assert.equal(state.customers[0].evidence.length, 0);
  assert.ok(state.customers[0].decisions[0].snapshot.evidence.length > 0);
  assert.equal(
    (
      await call(null, "lifecycle/portal", "GET", undefined, {
        "X-Clearcase-Portal": f.access.token,
      })
    ).status,
    401,
  );
  const data = await ok(f.viewer, f.path + "/export");
  assert.ok(
    data.serverAudit.some((e) => e.type === "privacy_request_fulfilled"),
  );
  assert.equal((await call(who("privacy-outsider"), f.path)).status, 404);
});

test("owner revisions invalidate old links and supplemental links cannot resolve screening or another person", async () => {
  const f = await fixture("owner-exception", "merchant");
  await submit(f);
  const old = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
    ownerId: "riley",
  });
  await f.command(f.admin, "owner.configure", {
    customerId: f.id,
    ownerId: "riley",
    scenario: "missing",
    reason,
  });
  assert.equal(
    (
      await call(
        null,
        "lifecycle/portal",
        "POST",
        { consent: true },
        { "X-Clearcase-Portal": old.token },
      )
    ).status,
    409,
  );
  const first = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
    ownerId: "riley",
  });
  const pending = await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true, ownerId: "taylor" },
    { "X-Clearcase-Portal": first.token },
  );
  assert.equal(pending.customer.step, "information");
  const second = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
    ownerId: "riley",
  });
  const finished = await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true },
    { "X-Clearcase-Portal": second.token },
  );
  assert.equal(finished.customer.step, "result");
  await f.command(f.admin, "owner.configure", {
    customerId: f.id,
    ownerId: "taylor",
    scenario: "match",
    reason,
  });
  const match = await ok(f.admin, f.path + "/portal", "POST", {
    customerId: f.id,
    ownerId: "taylor",
  });
  const result = await ok(
    null,
    "lifecycle/portal",
    "POST",
    { consent: true, resolution: "false_positive" },
    { "X-Clearcase-Portal": match.token },
  );
  assert.equal(result.customer.customerStatus, "Under review");
  assert.equal(
    result.customer.evidence.some((e) => e.kind === "screening"),
    false,
  );
  assert.equal(
    (
      await call(f.admin, f.path + "/portal", "POST", {
        customerId: f.id,
        ownerId: "taylor",
      })
    ).status,
    409,
  );
});

test("daily snapshots are opt-in, deduplicated by wall-clock day and pause at capacity without deletion", async () => {
  const f = await fixture("daily-snapshot");
  await submit(f);
  let state = await f.command(f.admin, "operations.configure", {
    automaticSnapshots: true,
  });
  const processed = await ok(f.admin, f.path + "/process", "POST", {
    version: state.version,
  });
  assert.equal(processed.state.operations.snapshotStatus.status, "created");
  let health = await ok(f.admin, f.path + "/operations");
  assert.equal(health.backups.length, 1);
  const second = await ok(f.admin, f.path + "/process", "POST", {
    version: processed.state.version,
  });
  assert.equal(second.state.operations.snapshotStatus.status, "recent");
  health = await ok(f.admin, f.path + "/operations");
  assert.equal(health.backups.length, 1);
  const backup = health.backups[0];
  await env.DB.prepare(
    "UPDATE lifecycle_backups SET created_at='2020-01-01T00:00:00.000Z' WHERE org_id=?",
  )
    .bind(f.org.id)
    .run();
  for (let i = 0; i < 9; i++)
    await env.DB.prepare(
      "INSERT INTO lifecycle_backups (id,org_id,object_key,sha256,summary_json,created_at) VALUES (?,?,?,?,?,'2020-01-01T00:00:00.000Z')",
    )
      .bind(
        crypto.randomUUID(),
        f.org.id,
        "capacity-fixture-" + i,
        backup.sha256,
        JSON.stringify(backup.summary),
      )
      .run();
  const full = await ok(f.admin, f.path + "/process", "POST", {
    version: second.state.version,
  });
  assert.equal(full.state.operations.snapshotStatus.status, "capacity");
  assert.equal((await ok(f.admin, f.path + "/operations")).backups.length, 10);
  assert.ok(full.state.operations.lastTick);
});
