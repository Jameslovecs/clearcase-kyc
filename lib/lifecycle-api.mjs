import {
  initialLifecycle,
  lifecycleCommand,
  publicCustomer,
} from "./lifecycle.mjs";

import { ownerPortal, analyzeOwnership } from "./ownership.mjs";
import { prepareOperations } from "./lifecycle-operations.mjs";
import { digest, hmac, verifyHmac, seal, unseal } from "./secure-transport.mjs";
import { processDeliveries } from "./delivery.mjs";
import { inspectRecovery, recoveryWorkspace } from "./recovery.mjs";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  Vary: "Cookie, Authorization",
};
const json = (data, status = 200) => Response.json(data, { status, headers });
const must = (condition, status, message) => {
  if (!condition) {
    const e = new Error(message);
    e.status = status;
    throw e;
  }
};
const sql = (db, query, ...args) => db.prepare(query).bind(...args);
const first = (db, query, ...args) => sql(db, query, ...args).first();
const now = () => new Date().toISOString();
const secret = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
const hash = async (value) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
async function body(req) {
  must(
    req.headers.get("content-type")?.startsWith("application/json"),
    415,
    "Expected JSON.",
  );
  const reader = req.body?.getReader();
  let size = 0,
    chunks = [];
  if (reader)
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 12000) {
        await reader.cancel();
        must(false, 413, "Request too large.");
      }
      chunks.push(value);
    }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    must(false, 400, "Invalid JSON.");
  }
  must(
    data && typeof data === "object" && !Array.isArray(data),
    400,
    "Expected an object.",
  );
  return data;
}
async function limit(db, key) {
  const minute = Math.floor(Date.now() / 60000);
  const row = await sql(
    db,
    "INSERT INTO rate_limits (id,hits,window_start) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN window_start=excluded.window_start THEN hits+1 ELSE 1 END,window_start=excluded.window_start RETURNING hits",
    "lifecycle:" + key,
    minute,
  ).first();
  must(row.hits <= 60, 429, "Too many requests. Try again in one minute.");
}
async function read(db, orgId) {
  const row = await first(
    db,
    "SELECT * FROM lifecycle_states WHERE org_id=?",
    orgId,
  );
  return prepareOperations(
    row ? JSON.parse(row.state_json) : initialLifecycle(),
  );
}
async function commit(db, orgId, previous, next, token = null, extra = []) {
  const mutation = crypto.randomUUID(),
    at = now();
  must(
    new TextEncoder().encode(JSON.stringify(next)).byteLength <= 1_000_000,
    413,
    "This test workspace reached its storage limit. Export it and start another workspace.",
  );
  // One atomic D1 transaction. Version CAS also guards token consumption and event inserts.
  const update =
    previous.version === 0
      ? sql(
          db,
          "INSERT OR IGNORE INTO lifecycle_states (org_id,state_json,version,last_mutation,updated_at) VALUES (?,?,?,?,?)",
          orgId,
          JSON.stringify(next),
          next.version,
          mutation,
          at,
        )
      : sql(
          db,
          `UPDATE lifecycle_states SET state_json=?,version=?,last_mutation=?,updated_at=? WHERE org_id=? AND version=?${token ? " AND EXISTS (SELECT 1 FROM lifecycle_tokens WHERE id=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?)" : ""}`,
          JSON.stringify(next),
          next.version,
          mutation,
          at,
          orgId,
          previous.version,
          ...(token ? [token.id, at] : []),
        );
  const records = next.events
    .slice(previous.events.length)
    .map((e) =>
      sql(
        db,
        "INSERT INTO lifecycle_events (id,org_id,customer_id,actor_id,type,event_json,version,created_at) SELECT ?,org_id,?,?,?,?,?,? FROM lifecycle_states WHERE org_id=? AND last_mutation=?",
        e.id,
        e.customerId,
        e.actor.id,
        e.type,
        JSON.stringify(e),
        next.version,
        at,
        orgId,
        mutation,
      ),
    );
  if (token)
    records.push(
      sql(
        db,
        "UPDATE lifecycle_tokens SET used_at=? WHERE id=? AND EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)",
        at,
        token.id,
        orgId,
        mutation,
      ),
    );
  const result = await db.batch([
    update,
    ...records,
    ...extra.map((f) => f(mutation)),
  ]);
  must(
    result[0].meta.changes === 1,
    409,
    "This workspace changed. Reload and try again.",
  );
}
async function prepareIssue(db, orgId, customerId, kind, label, scope = null) {
  const count = await first(
    db,
    "SELECT count(*) n FROM lifecycle_tokens WHERE org_id=? AND revoked_at IS NULL AND expires_at>?",
    orgId,
    now(),
  );
  must(count.n < 200, 429, "Revoke unused credentials before creating more.");
  const token = (kind === "api" ? "cc_test_" : "cc_portal_") + secret(),
    id = crypto.randomUUID(),
    expires = new Date(
      Date.now() + (kind === "api" ? 30 : 3) * 86400000,
    ).toISOString();
  const args = [
    id,
    orgId,
    customerId,
    kind,
    await hash(token),
    label,
    now(),
    expires,
    scope ? JSON.stringify(scope) : null,
  ];
  const statement = (mutation) =>
    sql(
      db,
      "INSERT INTO lifecycle_tokens (id,org_id,customer_id,kind,token_hash,label,created_at,expires_at,scope_json) SELECT ?,?,?,?,?,?,?,?,?" +
        (mutation
          ? " WHERE EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)"
          : ""),
      ...args,
      ...(mutation ? [orgId, mutation] : []),
    );
  return { access: { id, token, expiresAt: expires, mode: "test" }, statement };
}
async function issue(...args) {
  const prepared = await prepareIssue(...args);
  await prepared.statement().run();
  return prepared.access;
}
const scopeFor = (c, ownerId) => ({
  step: ownerId ? "owner" : publicCustomer(c, {}).step,
  cycle: c.cycle,
  ownerId: ownerId || null,
  ...(ownerId
    ? {
        ownerRevision:
          c.ownershipGraph?.parties.find((p) => p.id === ownerId)?.revision ||
          0,
      }
    : {}),
});
function projection(c, brand, scope) {
  return scope?.ownerId
    ? ownerPortal(c, scope.ownerId, brand)
    : publicCustomer(c, brand);
}
async function createSnapshot(env, orgId, state, actor) {
  const db = env.DB;
  must(env.BUCKET, 503, "Private backup storage is unavailable.");
  const count = await first(
    db,
    "SELECT count(*) n FROM lifecycle_backups WHERE org_id=?",
    orgId,
  );
  must(
    count.n < 10,
    429,
    "This workspace has ten recovery snapshots. Export and remove an older snapshot first.",
  );
  const snapshot = {
      format: "clearcase-lifecycle-test-v1",
      mode: "test",
      exportedAt: now(),
      state,
    },
    serialized = JSON.stringify(snapshot),
    summary = await inspectRecovery(serialized);
  const id = crypto.randomUUID(),
    objectKey = `${orgId}/lifecycle-backups/${id}.json`;
  await env.BUCKET.put(objectKey, serialized, {
    httpMetadata: { contentType: "application/json" },
  });
  const next = lifecycleCommand(
    state,
    {
      type: "recovery.record",
      backupId: id,
      hash: summary.sha256,
      action: "created",
    },
    actor,
  );
  try {
    await commit(db, orgId, state, next, null, [
      (mutation) =>
        sql(
          db,
          "INSERT INTO lifecycle_backups (id,org_id,object_key,sha256,summary_json,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)",
          id,
          orgId,
          objectKey,
          summary.sha256,
          JSON.stringify(summary),
          now(),
          orgId,
          mutation,
        ),
    ]);
  } catch (e) {
    await env.BUCKET.delete(objectKey);
    throw e;
  }
  return { id, summary, state: next };
}
async function processWorkspace(env, orgId, state, actor, until) {
  must(
    env.CLEARCASE_APP_SECRET?.length >= 32,
    503,
    "The application signing secret is not configured.",
  );
  let snapshotStatus = null;
  if (state.operations.automaticSnapshots) {
    const existing = await first(
      env.DB,
      "SELECT count(*) n,max(created_at) last_at FROM lifecycle_backups WHERE org_id=?",
      orgId,
    );
    if (
      existing.last_at &&
      Date.now() - Date.parse(existing.last_at) < 86400000
    )
      snapshotStatus = { status: "recent", at: existing.last_at };
    else if (existing.n >= 10)
      snapshotStatus = { status: "capacity", at: now() };
    else {
      const saved = await createSnapshot(env, orgId, state, actor);
      state = saved.state;
      snapshotStatus = { status: "created", backupId: saved.id, at: now() };
    }
  }
  let next = lifecycleCommand(state, { type: "operations.tick", until }, actor);
  if (snapshotStatus) next.operations.snapshotStatus = snapshotStatus;
  const key = await hmac(env.CLEARCASE_APP_SECRET, "mock-receiver:" + orgId);
  const result = await processDeliveries(next, {
    key,
    at: next.clock,
    actor,
    receive: async (receipt) => {
      await sql(
        env.DB,
        "INSERT OR IGNORE INTO lifecycle_receipts (id,org_id,event_id,kind,payload_hash,receipt_json,created_at) VALUES (?,?,?,?,?,?,?)",
        receipt.id,
        orgId,
        receipt.eventId,
        receipt.kind,
        receipt.payloadHash,
        JSON.stringify(receipt),
        now(),
      ).run();
      const row = await first(
        env.DB,
        "SELECT receipt_json FROM lifecycle_receipts WHERE org_id=? AND event_id=? AND kind=?",
        orgId,
        receipt.eventId,
        receipt.kind,
      );
      return JSON.parse(row.receipt_json);
    },
  });
  result.state.operations.lastProcessedAt = now();
  await commit(env.DB, orgId, state, result.state);
  return {
    ...result,
    changes: result.state.events.length - state.events.length,
  };
}
async function tickScheduler(req, env) {
  must(
    env.CLEARCASE_SCHEDULER_SECRET?.length >= 32,
    503,
    "Background processor is not configured.",
  );
  const raw = req.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  must(
    raw.length >= 32 &&
      raw.length <= 150 &&
      (await verifyHmac(
        env.CLEARCASE_SCHEDULER_SECRET,
        "clearcase-scheduler",
        await hmac(raw, "clearcase-scheduler"),
      )),
    401,
    "Invalid processor credential.",
  );
  await limit(env.DB, "scheduler");
  const rows = (
    await sql(
      env.DB,
      "SELECT org_id,state_json FROM lifecycle_states WHERE json_extract(state_json,'$.operations.automatic')=1 ORDER BY COALESCE(json_extract(state_json,'$.operations.lastProcessedAt'),'') LIMIT 20",
    ).all()
  ).results;
  let processed = 0,
    changed = 0,
    failed = 0;
  for (const row of rows) {
    try {
      const result = await processWorkspace(
        env,
        row.org_id,
        prepareOperations(JSON.parse(row.state_json)),
        {
          id: "background-processor",
          role: "system",
          label: "Scheduled demo processor",
        },
        now(),
      );
      processed++;
      changed += result.changes;
    } catch {
      failed++;
    }
  }
  const detail = {
    mode: "fictional-workspaces-only",
    processed,
    changed,
    failed,
    at: now(),
  };
  await sql(
    env.DB,
    "INSERT INTO lifecycle_health (id,updated_at,detail_json) VALUES ('scheduler',?,?) ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at,detail_json=excluded.detail_json",
    detail.at,
    JSON.stringify(detail),
  ).run();
  return json(detail, failed ? 207 : 200);
}

const actorFor = (user, role) => ({ id: user.id, role, label: user.email });
function command(state, b, actor) {
  must(
    Number.isInteger(b.version) && b.version === state.version,
    409,
    "This workspace changed. Reload and try again.",
  );
  must(
    state.events.length < 4000,
    429,
    "This rehearsal reached its event limit. Use a new workspace.",
  );
  try {
    return lifecycleCommand(state, b.command, actor);
  } catch (e) {
    must(false, 400, e.message);
  }
}

export async function handleLifecycleApi(req, env) {
  const url = new URL(req.url),
    p = url.pathname.split("/").filter(Boolean).slice(1),
    method = req.method;
  const internal = p[0] === "workspaces" && p[2] === "lifecycle";
  const portal = p[0] === "lifecycle" && p[1] === "portal";
  const external = p[0] === "v1";
  const scheduler = p[0] === "internal" && p[1] === "tick" && p.length === 2;
  if (!internal && !portal && !external && !scheduler) return null;
  try {
    must(env.DB, 503, "Workspace storage is unavailable.");
    const db = env.DB;
    if (scheduler) {
      must(method === "POST", 405, "Use POST.");
      return await tickScheduler(req, env);
    }
    if (method !== "GET" && !external)
      must(
        req.headers.get("origin") === url.origin &&
          (!req.headers.get("sec-fetch-site") ||
            ["same-origin", "none"].includes(
              req.headers.get("sec-fetch-site"),
            )),
        403,
        "Use the Clearcase website for this request.",
      );
    if (portal || external) {
      // Portal tokens use a header, never a URL path/query (so they are absent from referrers/logs).
      const raw = portal
        ? req.headers.get("x-clearcase-portal")
        : req.headers.get("authorization")?.replace(/^Bearer /, "");
      must(
        raw && raw.length < 150,
        401,
        "A valid test credential is required.",
      );
      const token = await first(
        db,
        "SELECT * FROM lifecycle_tokens WHERE token_hash=? AND kind=? AND revoked_at IS NULL AND expires_at>?",
        await hash(raw),
        portal ? "portal" : "api",
        now(),
      );
      must(token, 401, "This link or API key has expired or was revoked.");
      if (method !== "GET") await limit(db, token.id);
      const state = await read(db, token.org_id);
      if (portal) {
        const c = state.customers.find((c) => c.id === token.customer_id);
        must(c, 404, "Session not found.");
        const scope = token.scope_json ? JSON.parse(token.scope_json) : null;
        if (method === "GET")
          return json({
            customer: projection(c, state.brand, scope),
            used: !!token.used_at,
            expiresAt: token.expires_at,
          });
        must(method === "POST", 405, "Method not supported.");
        must(
          !token.used_at,
          409,
          "This single-use link has already been submitted. Ask your team for a new link if needed.",
        );
        const b = await body(req);
        const allowed = {
          onboarding: "customer.submit",
          information: "customer.supply",
          refresh: "customer.refresh",
        };
        const current = scopeFor(c, scope?.ownerId);
        must(
          !scope ||
            (scope.cycle === current.cycle &&
              scope.step === current.step &&
              (scope.ownerRevision || 0) === (current.ownerRevision || 0)),
          409,
          "This request has changed. Ask for a fresh customer link.",
        );
        const type = scope?.ownerId
          ? "owner.submit"
          : allowed[publicCustomer(c, state.brand).step];
        must(type, 409, "This customer has no outstanding request.");
        // The caller cannot submit profiles, checks, outcomes, roles or IDs.
        const next = command(
          state,
          {
            version: state.version,
            command: {
              type,
              customerId: c.id,
              ownerId: scope?.ownerId,
              locale: b.locale,
              consent: b.consent === true,
              videoConsent: b.videoConsent === true,
            },
          },
          {
            id: "portal:" + token.id,
            role: "customer",
            label: "Fictional hosted customer",
          },
        );
        await commit(db, token.org_id, state, next, token);
        return json({
          customer: projection(
            next.customers.find((x) => x.id === c.id),
            next.brand,
            scope,
          ),
          used: true,
        });
      }
      if (p[1] === "sessions" && p.length === 2 && method === "POST") {
        const b = await body(req);
        must(
          b.mode === "test",
          400,
          "Only mode=test is available. Never send real customer data.",
        );
        must(
          Object.keys(b).every((k) =>
            ["mode", "scenario", "region", "identity_method"].includes(k),
          ),
          400,
          "Only fictional scenario, region and identity method are accepted; personal data is not accepted.",
        );
        const idem = req.headers.get("idempotency-key");
        must(
          !idem || /^[A-Za-z0-9_.:-]{8,100}$/.test(idem),
          400,
          "Idempotency-Key must contain 8–100 letters, digits, dots, colons, underscores or hyphens.",
        );
        const requestHash = await digest(
          JSON.stringify([
            b.mode,
            b.scenario,
            b.region,
            b.identity_method || null,
          ]),
        );
        const requestId = idem ? await digest(token.id + ":" + idem) : null;
        const replay = async () => {
          const row = await first(
            db,
            "SELECT * FROM lifecycle_requests WHERE id=? AND org_id=? AND expires_at>?",
            requestId,
            token.org_id,
            now(),
          );
          if (!row) return null;
          must(
            row.request_hash === requestHash,
            409,
            "This idempotency key was already used with a different request.",
          );
          return json(
            await unseal(env.CLEARCASE_APP_SECRET, row.response_sealed),
            201,
          );
        };
        if (requestId) {
          must(
            env.CLEARCASE_APP_SECRET?.length >= 32,
            503,
            "Idempotent sessions require the application encryption secret.",
          );
          const old = await replay();
          if (old) return old;
          await sql(
            db,
            "DELETE FROM lifecycle_requests WHERE id=? AND org_id=? AND expires_at<=?",
            requestId,
            token.org_id,
            now(),
          ).run();
        }
        const next = command(
          state,
          {
            version: state.version,
            command: {
              type: "customer.create",
              scenario: b.scenario,
              region: b.region,
              identityMethod: b.identity_method,
            },
          },
          { id: "api:" + token.id, role: "api", label: "Test API" },
        );
        const c = next.customers[0],
          prepared = await prepareIssue(
            db,
            token.org_id,
            c.id,
            "portal",
            "API-created hosted session",
            scopeFor(c),
          );
        const response = {
          mode: "test",
          id: c.id,
          status: "Pending",
          hosted_url:
            url.origin + "/onboarding#session=" + prepared.access.token,
          expires_at: prepared.access.expiresAt,
        };
        const extra = [prepared.statement];
        if (requestId) {
          const encrypted = await seal(env.CLEARCASE_APP_SECRET, response);
          extra.push((mutation) =>
            sql(
              db,
              "INSERT INTO lifecycle_requests (id,org_id,request_hash,response_sealed,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)",
              requestId,
              token.org_id,
              requestHash,
              encrypted,
              now(),
              new Date(Date.now() + 86400000).toISOString(),
              token.org_id,
              mutation,
            ),
          );
        }
        try {
          await commit(db, token.org_id, state, next, null, extra);
        } catch (e) {
          if (requestId) {
            const old = await replay();
            if (old) return old;
          }
          throw e;
        }
        return json(response, 201);
      }

      if (p[1] === "sessions" && p[2] && method === "GET") {
        const c = state.customers.find((c) => c.id === p[2]);
        must(c, 404, "Session not found.");
        return json({
          mode: "test",
          id: c.id,
          status: c.suppressed ? "Under review" : c.status,
          customer: publicCustomer(c, state.brand),
        });
      }
      if (p[1] === "events" && p.length === 2 && method === "POST") {
        const b = await body(req);
        must(
          b.mode === "test" &&
            Object.keys(b).every((k) =>
              ["mode", "customer_id", "signal", "source_event_id"].includes(k),
            ) &&
            typeof b.source_event_id === "string" &&
            b.source_event_id.length >= 8,
          400,
          "Provide a test customer_id, fixed signal and source_event_id; personal data is not accepted.",
        );
        const duplicate = state.monitoringFeed.find(
          (e) => e.externalId === b.source_event_id,
        );
        if (duplicate) {
          must(
            duplicate.customerId === b.customer_id &&
              duplicate.type === b.signal,
            409,
            "Source event ID was already used for another event.",
          );
          return json({ accepted: true, duplicate: true, id: duplicate.id });
        }
        const next = command(
          state,
          {
            version: state.version,
            command: {
              type: "feed.ingest",
              customerId: b.customer_id,
              signal: b.signal,
              eventId: b.source_event_id,
            },
          },
          {
            id: "api:" + token.id,
            role: "api",
            label: "Test monitoring integration",
          },
        );
        await commit(db, token.org_id, state, next);
        return json(
          { accepted: true, duplicate: false, id: next.monitoringFeed[0].id },
          202,
        );
      }
      if (p[1] === "events" && p.length === 2 && method === "GET") {
        const cursor = url.searchParams.get("after"),
          start = cursor
            ? state.webhooks.findIndex((e) => e.id === cursor) + 1
            : 0;
        must(!cursor || start > 0, 400, "Unknown event cursor.");
        const size = Math.max(
            1,
            Math.min(100, Number(url.searchParams.get("limit")) || 50),
          ),
          page = state.webhooks.slice(start, start + size);
        return json({
          mode: "test",
          delivery:
            "Pull API and signed internal mock receiver; no external delivery",
          events: page.map((w) => ({
            id: w.id,
            type: w.type,
            created_at: w.at,
            data: w.payload,
          })),
          next_cursor:
            start + page.length < state.webhooks.length
              ? page.at(-1)?.id
              : null,
        });
      }
      must(false, 404, "Test API endpoint not found.");
    }
    const uid = req.headers.get("oai-authenticated-user-id"),
      email = req.headers.get("oai-authenticated-user-email");
    must(uid && email, 401, "Sign in to open a saved workspace.");
    const orgId = p[1],
      m = await first(
        db,
        "SELECT role FROM memberships WHERE org_id=? AND user_id=? AND active=1",
        orgId,
        uid,
      );
    must(m, 404, "Workspace not found.");
    if (method !== "GET") await limit(db, uid);
    const user = { id: uid, email },
      actor = actorFor(user, m.role),
      state = await read(db, orgId);
    if (!p[3] && method === "GET") {
      const team = (
        await sql(
          db,
          "SELECT user_id,email,role FROM memberships WHERE org_id=? AND active=1",
          orgId,
        ).all()
      ).results;
      return json({ state, actor, team });
    }
    if (!p[3] && method === "POST") {
      const b = await body(req);
      must(m.role !== "viewer", 403, "Viewers have read-only access.");
      must(
        b.command && typeof b.command.type === "string",
        400,
        "A lifecycle command is required.",
      );
      must(
        (!b.command.type.startsWith("customer.") ||
          ["customer.create", "customer.channel"].includes(b.command.type)) &&
          !["owner.submit", "recovery.record"].includes(b.command.type),
        403,
        "Use the single-use customer portal for customer actions.",
      );
      if (b.command?.type === "case.assign") {
        for (const [key, roles] of [
          ["reviewerId", ["admin", "reviewer"]],
          ["approverId", ["admin", "approver"]],
        ]) {
          const member = await first(
            db,
            "SELECT role FROM memberships WHERE org_id=? AND user_id=? AND active=1",
            orgId,
            b.command[key] || "",
          );
          must(
            member && roles.includes(member.role),
            400,
            "Assignments require active teammates with the appropriate roles.",
          );
        }
      }
      const next = command(state, b, actor);
      const minimized = next.customers.filter(
        (c) =>
          c.redactedAt &&
          !state.customers.find((old) => old.id === c.id)?.redactedAt,
      );
      await commit(
        db,
        orgId,
        state,
        next,
        null,
        minimized.map(
          (c) => (mutation) =>
            sql(
              db,
              "UPDATE lifecycle_tokens SET revoked_at=? WHERE org_id=? AND customer_id=? AND EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)",
              now(),
              orgId,
              c.id,
              orgId,
              mutation,
            ),
        ),
      );
      return json({ state: next });
    }
    if (p[3] === "process" && method === "POST") {
      must(m.role === "admin", 403, "Only administrators run the processor.");
      const b = await body(req);
      must(
        b.version === state.version,
        409,
        "This workspace changed. Reload and try again.",
      );
      const result = await processWorkspace(
        env,
        orgId,
        state,
        actor,
        b.until || now(),
      );
      return json({ state: result.state, processed: result.processed });
    }
    if (p[3] === "operations" && method === "GET") {
      const health = await first(
        db,
        "SELECT updated_at FROM lifecycle_health WHERE id='scheduler'",
      );
      const backups = (
        await sql(
          db,
          "SELECT id,sha256,summary_json,created_at,verified_at FROM lifecycle_backups WHERE org_id=? ORDER BY created_at DESC",
          orgId,
        ).all()
      ).results.map((b) => ({
        ...b,
        summary: JSON.parse(b.summary_json),
        summary_json: undefined,
      }));
      return json({
        scheduler: {
          configured: !!env.CLEARCASE_SCHEDULER_SECRET,
          lastHeartbeat: health?.updated_at || null,
        },
        signingConfigured: !!env.CLEARCASE_APP_SECRET,
        backups,
      });
    }
    if (p[3] === "backups") {
      must(
        m.role === "admin",
        403,
        "Only administrators manage recovery snapshots.",
      );
      must(env.BUCKET, 503, "Private backup storage is unavailable.");
      if (method === "POST" && !p[4]) {
        return json(await createSnapshot(env, orgId, state, actor), 201);
      }
      const backup = await first(
        db,
        "SELECT * FROM lifecycle_backups WHERE id=? AND org_id=?",
        p[4] || "",
        orgId,
      );
      must(backup, 404, "Backup not found.");
      if (method === "DELETE") {
        const next = lifecycleCommand(
          state,
          {
            type: "recovery.record",
            backupId: backup.id,
            action: "deleted",
            hash: backup.sha256,
          },
          actor,
        );
        await commit(db, orgId, state, next, null, [
          (mutation) =>
            sql(
              db,
              "DELETE FROM lifecycle_backups WHERE id=? AND org_id=? AND EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)",
              backup.id,
              orgId,
              orgId,
              mutation,
            ),
        ]);
        await env.BUCKET.delete(backup.object_key);
        return json({ deleted: true, state: next });
      }
      const object = await env.BUCKET.get(backup.object_key);
      must(object, 404, "Backup object is unavailable.");
      const serialized = await object.text();
      let summary;
      try {
        summary = await inspectRecovery(serialized, backup.sha256);
      } catch (e) {
        must(false, 422, e.message);
      }
      if (method === "GET")
        return new Response(serialized, {
          headers: {
            ...headers,
            "Content-Type": "application/json",
            "Content-Disposition":
              "attachment; filename=clearcase-recovery.json",
          },
        });
      if (method === "POST" && p[5] === "verify") {
        const next = lifecycleCommand(
          state,
          {
            type: "recovery.record",
            backupId: backup.id,
            hash: backup.sha256,
            action: "verified",
          },
          actor,
        );
        await commit(db, orgId, state, next, null, [
          (mutation) =>
            sql(
              db,
              "UPDATE lifecycle_backups SET verified_at=? WHERE id=? AND org_id=? AND EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)",
              now(),
              backup.id,
              orgId,
              orgId,
              mutation,
            ),
        ]);
        return json({ summary, state: next });
      }
      if (method === "POST" && p[5] === "restore") {
        const b = await body(req);
        must(
          b.version === state.version,
          409,
          "This workspace changed. Reload before restoring.",
        );
        must(
          typeof b.reason === "string" &&
            b.reason.trim().length >= 10 &&
            b.reason.length <= 1500,
          400,
          "Record a recovery reason of 10–1500 characters.",
        );
        must(
          typeof b.name === "string" &&
            b.name.trim().length >= 2 &&
            b.name.length <= 80,
          400,
          "Use a recovery workspace name of 2–80 characters.",
        );
        const count = await first(
          db,
          "SELECT count(*) n FROM organizations WHERE created_by=?",
          uid,
        );
        must(
          count.n < 3,
          429,
          "The pilot supports three workspaces per account, including recovery workspaces.",
        );
        const target = crypto.randomUUID(),
          timestamp = now(),
          mutationId = crypto.randomUUID();
        let restored;
        try {
          restored = recoveryWorkspace(JSON.parse(serialized), {
            actor,
            sourceWorkspace: orgId,
            backupId: backup.id,
            sha256: backup.sha256,
            reason: b.reason.trim(),
            at: timestamp,
          });
        } catch (e) {
          must(false, 422, e.message);
        }
        must(
          new TextEncoder().encode(JSON.stringify(restored)).byteLength <=
            1_000_000,
          413,
          "Recovered workspace exceeds its storage limit.",
        );
        const next = lifecycleCommand(
          state,
          {
            type: "recovery.record",
            action: "restored",
            backupId: backup.id,
            hash: backup.sha256,
            targetWorkspace: target,
          },
          actor,
        );
        const guard =
          " WHERE EXISTS (SELECT 1 FROM lifecycle_states WHERE org_id=? AND last_mutation=?)";
        await commit(db, orgId, state, next, null, [
          (m) =>
            sql(
              db,
              "INSERT INTO organizations (id,name,created_by,created_at) SELECT ?,?,?,?" +
                guard,
              target,
              b.name.trim(),
              uid,
              timestamp,
              orgId,
              m,
            ),
          (m) =>
            sql(
              db,
              "INSERT INTO memberships (id,org_id,user_id,email,role,active,created_at) SELECT ?,?,?,?,'admin',1,?" +
                guard,
              crypto.randomUUID(),
              target,
              uid,
              email,
              timestamp,
              orgId,
              m,
            ),
          (m) =>
            sql(
              db,
              "INSERT INTO lifecycle_states (org_id,state_json,version,last_mutation,updated_at) SELECT ?,?,1,?,?" +
                guard,
              target,
              JSON.stringify(restored),
              mutationId,
              timestamp,
              orgId,
              m,
            ),
          (m) =>
            sql(
              db,
              "INSERT INTO lifecycle_events (id,org_id,customer_id,actor_id,type,event_json,version,created_at) SELECT json_extract(value,'$.id'),?,json_extract(value,'$.customerId'),json_extract(value,'$.actor.id'),json_extract(value,'$.type'),value,1,? FROM json_each(?)" +
                guard,
              target,
              timestamp,
              JSON.stringify(restored.events),
              orgId,
              m,
            ),
        ]);
        return json(
          {
            state: next,
            workspaceId: target,
            url: `/lifecycle?workspace=${target}`,
            summary: {
              ...summary,
              scope: restored.recovery.scope,
              restored: true,
            },
          },
          201,
        );
      }
    }
    if (p[3] === "portal" && method === "POST") {
      must(
        ["admin", "reviewer"].includes(m.role),
        403,
        "Only administrators and analysts may create customer links.",
      );
      const b = await body(req),
        c = state.customers.find((c) => c.id === b.customerId);
      must(c, 404, "Customer not found.");
      must(
        b.ownerId
          ? analyzeOwnership(c.ownershipGraph).pending?.some(
              (p) =>
                p.id === b.ownerId &&
                ["pending", "needs_information"].includes(p.status),
            ) &&
              c.workflow !== "awaiting_customer" &&
              !c.suppressed &&
              c.status !== "Closed"
          : publicCustomer(c, state.brand).step !== "result",
        409,
        "There is no outstanding customer request.",
      );
      const access = await issue(
        db,
        orgId,
        c.id,
        "portal",
        "Fictional customer session",
        scopeFor(c, b.ownerId),
      );
      return json(
        { ...access, url: url.origin + "/onboarding#session=" + access.token },
        201,
      );
    }
    if (p[3] === "keys") {
      must(
        m.role === "admin",
        403,
        "Only administrators manage test credentials.",
      );
      if (method === "GET")
        return json({
          keys: (
            await sql(
              db,
              "SELECT id,kind,label,created_at,expires_at,used_at,revoked_at FROM lifecycle_tokens WHERE org_id=? ORDER BY created_at DESC",
              orgId,
            ).all()
          ).results,
        });
      if (method === "POST" && !p[4]) {
        const b = await body(req);
        const label =
          typeof b.label === "string" ? b.label.trim() : "Test integration";
        must(
          label.length >= 2 && label.length <= 60,
          400,
          "Use a label of 2–60 characters.",
        );
        return json(await issue(db, orgId, null, "api", label), 201);
      }
      if (method === "DELETE" && p[4]) {
        const r = await sql(
          db,
          "UPDATE lifecycle_tokens SET revoked_at=? WHERE id=? AND org_id=?",
          now(),
          p[4],
          orgId,
        ).run();
        must(r.meta.changes === 1, 404, "Credential not found.");
        return json({ revoked: true });
      }
    }
    if (p[3] === "export" && method === "GET") {
      const events = (
        await sql(
          db,
          "SELECT event_json FROM lifecycle_events WHERE org_id=? ORDER BY version,created_at,id",
          orgId,
        ).all()
      ).results.map((r) => JSON.parse(r.event_json));
      return new Response(
        JSON.stringify(
          {
            format: "clearcase-lifecycle-test-v1",
            mode: "test",
            exportedAt: now(),
            state,
            serverAudit: events,
          },
          null,
          2,
        ),
        {
          headers: {
            ...headers,
            "Content-Type": "application/json",
            "Content-Disposition":
              "attachment; filename=clearcase-lifecycle-test.json",
          },
        },
      );
    }
    must(false, 404, "Endpoint not found.");
  } catch (e) {
    if (e.status) return json({ error: e.message }, e.status);
    return json(
      {
        error:
          "The lifecycle workspace could not complete this request. Reload and try again.",
      },
      500,
    );
  }
}
