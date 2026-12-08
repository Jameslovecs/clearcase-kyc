import {
  initialLifecycle,
  lifecycleCommand,
  publicCustomer,
} from "./lifecycle.mjs";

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
  return row ? JSON.parse(row.state_json) : initialLifecycle();
}
async function commit(db, orgId, previous, next, token = null) {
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
  const result = await db.batch([update, ...records]);
  must(
    result[0].meta.changes === 1,
    409,
    "This workspace changed. Reload and try again.",
  );
}
async function issue(db, orgId, customerId, kind, label) {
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
  await sql(
    db,
    "INSERT INTO lifecycle_tokens (id,org_id,customer_id,kind,token_hash,label,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)",
    id,
    orgId,
    customerId,
    kind,
    await hash(token),
    label,
    now(),
    expires,
  ).run();
  return { id, token, expiresAt: expires, mode: "test" };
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
  if (!internal && !portal && !external) return null;
  try {
    must(env.DB, 503, "Workspace storage is unavailable.");
    const db = env.DB;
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
        if (method === "GET")
          return json({
            customer: publicCustomer(c, state.brand),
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
        const type = allowed[publicCustomer(c, state.brand).step];
        must(type, 409, "This customer has no outstanding request.");
        // The caller cannot submit profiles, checks, outcomes, roles or IDs.
        const next = command(
          state,
          {
            version: state.version,
            command: { type, customerId: c.id, consent: b.consent === true },
          },
          {
            id: "portal:" + token.id,
            role: "customer",
            label: "Fictional hosted customer",
          },
        );
        await commit(db, token.org_id, state, next, token);
        return json({
          customer: publicCustomer(
            next.customers.find((x) => x.id === c.id),
            next.brand,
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
        await commit(db, token.org_id, state, next);
        const c = next.customers[0];
        const access = await issue(
          db,
          token.org_id,
          c.id,
          "portal",
          "API-created hosted session",
        );
        return json(
          {
            mode: "test",
            id: c.id,
            status: "Pending",
            hosted_url: url.origin + "/onboarding#session=" + access.token,
            expires_at: access.expiresAt,
          },
          201,
        );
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
      if (p[1] === "events" && method === "GET")
        return json({
          mode: "test",
          delivery: "pull-only; no external webhook delivery",
          events: state.webhooks.map((w) => ({
            id: w.id,
            type: w.type,
            created_at: w.at,
            data: w.payload,
          })),
        });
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
        !b.command.type.startsWith("customer.") ||
          b.command.type === "customer.create",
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
      await commit(db, orgId, state, next);
      return json({ state: next });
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
        publicCustomer(c, state.brand).step !== "result",
        409,
        "There is no outstanding customer request.",
      );
      const access = await issue(
        db,
        orgId,
        c.id,
        "portal",
        "Fictional customer session",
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
