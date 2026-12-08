/** Server-only KYC workspace. Authentication is supplied by Sites dispatch.
 * No client-supplied organization, user ID, role, or file path grants access.
 */
import { handleLifecycleApi } from "./lifecycle-api.mjs";
const MAX_FILE = 8 * 1024 * 1024;
const MAX_ORG_BYTES = 100 * 1024 * 1024;
const CHECKS = ["identity", "ownership", "screening", "source_of_funds"];
const ROLES = ["admin", "reviewer", "approver", "viewer"];
const KINDS = [
  "identity",
  "address",
  "ownership",
  "source_of_funds",
  "supporting",
];
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new ApiError(status, message);
};
const requireThat = (condition, status, message) => {
  if (!condition) fail(status, message);
};
const str = (value, label, min = 1, max = 200) => {
  requireThat(typeof value === "string", 400, `${label} is required.`);
  const s = value.trim();
  requireThat(
    s.length >= min &&
      s.length <= max &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s),
    400,
    `${label} must contain ${min}–${max} characters.`,
  );
  return s;
};
const email = (value) => {
  const s = str(value, "Email", 3, 254).toLowerCase();
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),
    400,
    "Enter a valid email address.",
  );
  return s;
};
const parse = (s, fallback = {}) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};
const sha = async (data) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof data === "string" ? new TextEncoder().encode(data) : data,
      ),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);
const first = (db, sql, ...args) => stmt(db, sql, ...args).first();
const all = async (db, sql, ...args) =>
  (await stmt(db, sql, ...args).all()).results;
function identity(request) {
  const userId = request.headers.get("oai-authenticated-user-id");
  const userEmail = request.headers.get("oai-authenticated-user-email");
  return userId && userEmail
    ? { id: userId, email: userEmail.toLowerCase().trim() }
    : null;
}
const baseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};
function json(data, status = 200) {
  return Response.json(data, { status, headers: baseHeaders });
}
async function boundedBody(request, limit) {
  const declared = Number(request.headers.get("content-length"));
  requireThat(!declared || declared <= limit, 413, "The upload is too large.");
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  let length = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      fail(413, "The upload is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
async function body(request) {
  requireThat(
    request.headers.get("content-type")?.startsWith("application/json"),
    415,
    "Expected JSON.",
  );
  try {
    const b = JSON.parse(
      new TextDecoder().decode(await boundedBody(request, 48_000)),
    );
    requireThat(
      b && typeof b === "object" && !Array.isArray(b),
      400,
      "Expected an object.",
    );
    return b;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    fail(400, "Invalid JSON.");
  }
}
function auditStmt(
  db,
  orgId,
  caseId,
  user,
  action,
  detail,
  visibility = "internal",
  version = null,
  timestamp = now(),
) {
  return stmt(
    db,
    "INSERT INTO audit (id,org_id,case_id,actor_id,actor_email,action,detail_json,visibility,case_version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    id(),
    orgId,
    caseId,
    user.id,
    user.email,
    action,
    JSON.stringify(detail),
    visibility,
    version,
    timestamp,
  );
}
async function member(db, orgId, user, roles = null) {
  const m = await first(
    db,
    "SELECT * FROM memberships WHERE org_id=? AND user_id=? AND active=1",
    orgId,
    user.id,
  );
  requireThat(m, 404, "Workspace not found.");
  requireThat(
    !roles || roles.includes(m.role),
    403,
    "Your workspace role does not permit this action.",
  );
  return m;
}
async function accessCase(db, caseId, user) {
  const c = await first(db, "SELECT * FROM cases WHERE id=?", caseId);
  requireThat(c, 404, "Case not found.");
  const m = await first(
    db,
    "SELECT * FROM memberships WHERE org_id=? AND user_id=? AND active=1",
    c.org_id,
    user.id,
  );
  const applicant = c.applicant_id === user.id;
  requireThat(m || applicant, 404, "Case not found.");
  // An applicant cannot use staff privileges on their own case.
  return { c, m: applicant ? null : m, applicant };
}
function permissions(c, m, applicant, user) {
  const isAdmin = m?.role === "admin";
  const review =
    !!m && ["admin", "reviewer"].includes(m.role) && c.reviewer_id === user.id;
  const approve =
    !!m &&
    ["admin", "approver"].includes(m.role) &&
    c.approver_id === user.id &&
    c.reviewer_id !== user.id &&
    c.reviewed_by !== user.id;
  return {
    applicant,
    staff: !!m,
    admin: isAdmin,
    review,
    approve,
    edit: applicant && ["draft", "needs_information"].includes(c.status),
    reopen:
      !!m &&
      ["admin", "reviewer", "approver"].includes(m.role) &&
      ["approved", "rejected"].includes(c.status),
  };
}
async function detail(db, caseId, user) {
  const { c, m, applicant } = await accessCase(db, caseId, user);
  const files = await all(
    db,
    "SELECT id,name,kind,mime,size,sha256,uploaded_by,created_at,case_version FROM evidence WHERE case_id=? ORDER BY created_at,id",
    c.id,
  );
  const events = await all(
    db,
    `SELECT id,actor_email,action,detail_json,visibility,created_at,case_version FROM audit WHERE case_id=? ${m ? "" : "AND visibility='applicant'"} ORDER BY created_at,id`,
    c.id,
  );
  const decisions = m
    ? await all(
        db,
        "SELECT * FROM decisions WHERE case_id=? ORDER BY created_at,id",
        c.id,
      )
    : [];
  const org = await first(
    db,
    "SELECT id,name FROM organizations WHERE id=?",
    c.org_id,
  );
  const team = m
    ? await all(
        db,
        "SELECT user_id,email,role FROM memberships WHERE org_id=? AND active=1 ORDER BY email",
        c.org_id,
      )
    : [];
  return {
    case: {
      id: c.id,
      org_id: c.org_id,
      title: c.title,
      applicant_email: c.applicant_email,
      applicant_connected: !!c.applicant_id,
      status: c.status,
      version: c.version,
      profile: parse(c.profile_json),
      request_note: c.request_note,
      due_at: c.due_at,
      created_at: c.created_at,
      updated_at: c.updated_at,
      submitted_at: c.submitted_at,
      ...(m
        ? {
            reviewer_id: c.reviewer_id,
            approver_id: c.approver_id,
            checks: parse(c.checks_json),
            risk: c.risk,
            review_note: c.review_note,
            reviewed_by: c.reviewed_by,
            reviewed_at: c.reviewed_at,
          }
        : {}),
    },
    organization: org,
    permissions: permissions(c, m, applicant, user),
    evidence: files,
    history: events.map(({ detail_json, ...e }) => ({
      ...e,
      detail: parse(detail_json),
    })),
    decisions: decisions.map(({ snapshot_json, ...d }) => ({
      ...d,
      snapshot: parse(snapshot_json),
    })),
    team,
  };
}
async function mutate(
  db,
  c,
  user,
  version,
  fields,
  action,
  detailValue,
  visibility = "internal",
  extra = [],
) {
  requireThat(
    Number.isInteger(version) && version === c.version,
    409,
    "This case changed. Refresh and try again.",
  );
  const mutation = id();
  const timestamp = now();
  const assignments = Object.keys(fields)
    .map((k) => `${k}=?`)
    .join(",");
  const update = stmt(
    db,
    `UPDATE cases SET ${assignments ? assignments + "," : ""} version=version+1,updated_at=?,last_mutation=? WHERE id=? AND org_id=? AND version=?`,
    ...Object.values(fields),
    timestamp,
    mutation,
    c.id,
    c.org_id,
    version,
  );
  const audit = stmt(
    db,
    "INSERT INTO audit (id,org_id,case_id,actor_id,actor_email,action,detail_json,visibility,created_at,case_version) SELECT ?,org_id,id,?,?,?,?,?,?,version FROM cases WHERE id=? AND last_mutation=?",
    id(),
    user.id,
    user.email,
    action,
    JSON.stringify(detailValue),
    visibility,
    timestamp,
    c.id,
    mutation,
  );
  const result = await db.batch([
    update,
    ...extra.map((fn) => fn(mutation, timestamp, version + 1)),
    audit,
  ]);
  requireThat(
    result[0].meta.changes === 1,
    409,
    "This case changed. Refresh and try again.",
  );
}
async function invitation(db, orgId, caseId, user, address, role) {
  const token = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const inviteId = id();
  const timestamp = now();
  const expires = new Date(Date.now() + 72 * 3600_000).toISOString();
  const count = await first(
    db,
    "SELECT count(*) n FROM invitations WHERE org_id=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?",
    orgId,
    timestamp,
  );
  requireThat(
    count.n < 100,
    429,
    "This workspace has too many pending invitations. Revoke unused invitations first.",
  );
  const insert = stmt(
    db,
    "INSERT INTO invitations (id,org_id,case_id,email,role,token_hash,expires_at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    inviteId,
    orgId,
    caseId,
    address,
    role,
    await sha(token),
    expires,
    user.id,
    timestamp,
  );
  return { token, id: inviteId, expires_at: expires, insert };
}
async function rateLimit(db, user) {
  const windowStart = Math.floor(Date.now() / 60_000);
  const key = `${user.id}:write`;
  const row = await stmt(
    db,
    "INSERT INTO rate_limits (id,hits,window_start) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN window_start=excluded.window_start THEN hits+1 ELSE 1 END,window_start=excluded.window_start RETURNING hits",
    key,
    windowStart,
  ).first();
  requireThat(row.hits <= 60, 429, "Too many changes. Please wait a minute.");
}
export async function handleApi(request, env) {
  const lifecycleResponse = await handleLifecycleApi(request, env);
  if (lifecycleResponse) return lifecycleResponse;
  try {
    const url = new URL(request.url);
    const p = url.pathname.split("/").filter(Boolean).slice(1);
    const method = request.method;
    const user = identity(request);
    if (p[0] === "session" && method === "GET") return json({ user });
    requireThat(user, 401, "Sign in to continue.");
    requireThat(
      env.DB && env.BUCKET,
      503,
      "Secure workspace storage is not configured.",
    );
    const db = env.DB;
    if (!["GET", "HEAD"].includes(method)) {
      requireThat(
        request.headers.get("origin") === url.origin,
        403,
        "This request must come from the Clearcase website.",
      );
      requireThat(
        !request.headers.get("sec-fetch-site") ||
          ["same-origin", "none"].includes(
            request.headers.get("sec-fetch-site"),
          ),
        403,
        "Cross-site requests are not allowed.",
      );
      await rateLimit(db, user);
    }
    if (p[0] === "workspaces" && p.length === 1) {
      if (method === "GET") {
        const organizations = await all(
          db,
          "SELECT o.*,m.role FROM organizations o JOIN memberships m ON m.org_id=o.id WHERE m.user_id=? AND m.active=1 ORDER BY o.created_at",
          user.id,
        );
        const applications = await all(
          db,
          "SELECT c.id,c.title,c.status,c.updated_at,o.name organization_name FROM cases c JOIN organizations o ON c.org_id=o.id WHERE c.applicant_id=? ORDER BY c.updated_at DESC",
          user.id,
        );
        return json({ organizations, applications });
      }
      if (method === "POST") {
        const b = await body(request);
        const name = str(b.name, "Organization name", 2, 100);
        const orgId = id();
        const timestamp = now();
        const count = await first(
          db,
          "SELECT count(*) n FROM organizations WHERE created_by=?",
          user.id,
        );
        requireThat(
          count.n < 3,
          429,
          "The pilot supports up to three workspaces per account.",
        );
        await db.batch([
          stmt(
            db,
            "INSERT INTO organizations (id,name,created_by,created_at) VALUES (?,?,?,?)",
            orgId,
            name,
            user.id,
            timestamp,
          ),
          stmt(
            db,
            "INSERT INTO memberships (id,org_id,user_id,email,role,active,created_at) VALUES (?,?,?,?,?,1,?)",
            id(),
            orgId,
            user.id,
            user.email,
            "admin",
            timestamp,
          ),
          auditStmt(db, orgId, null, user, "workspace_created", { name }),
        ]);
        return json({ id: orgId }, 201);
      }
    }
    if (p[0] === "workspaces" && p[1]) {
      const orgId = p[1];
      const m = await member(db, orgId, user);
      if (p[2] === "cases" && method === "GET") {
        return json({
          cases: await all(
            db,
            "SELECT id,title,applicant_email,status,risk,reviewer_id,approver_id,due_at,version,updated_at FROM cases WHERE org_id=? ORDER BY updated_at DESC",
            orgId,
          ),
        });
      }
      if (p[2] === "team" && method === "GET") {
        return json({
          members: await all(
            db,
            "SELECT id,user_id,email,role,active,created_at FROM memberships WHERE org_id=? ORDER BY email",
            orgId,
          ),
          invitations:
            m.role === "admin"
              ? await all(
                  db,
                  "SELECT id,email,role,case_id,expires_at,accepted_at,revoked_at FROM invitations WHERE org_id=? ORDER BY created_at DESC LIMIT 100",
                  orgId,
                )
              : [],
        });
      }
      requireThat(
        m.role === "admin",
        403,
        "Only a workspace administrator can manage cases and access.",
      );
      if (p[2] === "cases" && method === "POST") {
        const b = await body(request);
        const title = str(b.title, "Case name", 2, 140);
        const address = email(b.email);
        const caseId = id();
        const timestamp = now();
        const count = await first(
          db,
          "SELECT count(*) n FROM cases WHERE org_id=?",
          orgId,
        );
        requireThat(
          count.n < 100,
          429,
          "The pilot supports up to 100 cases per workspace.",
        );
        requireThat(
          address !== user.email,
          400,
          "Create a case for a separate applicant.",
        );
        const staff = await first(
          db,
          "SELECT id FROM memberships WHERE org_id=? AND email=? AND active=1",
          orgId,
          address,
        );
        requireThat(
          !staff,
          400,
          "Applicants must be separate from the workspace team.",
        );
        const inv = await invitation(
          db,
          orgId,
          caseId,
          user,
          address,
          "applicant",
        );
        await db.batch([
          stmt(
            db,
            "INSERT INTO cases (id,org_id,applicant_email,title,status,profile_json,checks_json,risk,version,last_mutation,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?,?,?)",
            caseId,
            orgId,
            address,
            title,
            "draft",
            "{}",
            "{}",
            "unassessed",
            id(),
            timestamp,
            timestamp,
          ),
          inv.insert,
          auditStmt(
            db,
            orgId,
            caseId,
            user,
            "case_created",
            { title },
            "applicant",
            1,
          ),
          auditStmt(db, orgId, caseId, user, "applicant_invited", {
            email: address,
            expires_at: inv.expires_at,
          }),
        ]);
        return json(
          {
            id: caseId,
            invite: { token: inv.token, expires_at: inv.expires_at },
          },
          201,
        );
      }
      if (p[2] === "invitations" && !p[3] && method === "POST") {
        const b = await body(request);
        const address = email(b.email);
        requireThat(ROLES.includes(b.role), 400, "Choose a valid role.");
        const existing = await first(
          db,
          "SELECT id FROM memberships WHERE org_id=? AND email=? AND active=1",
          orgId,
          address,
        );
        requireThat(!existing, 409, "This person is already a team member.");
        const applicant = await first(
          db,
          "SELECT id FROM cases WHERE org_id=? AND applicant_email=?",
          orgId,
          address,
        );
        requireThat(
          !applicant,
          400,
          "An applicant cannot join the team handling their cases.",
        );
        const count = await first(
          db,
          "SELECT count(*) n FROM memberships WHERE org_id=? AND active=1",
          orgId,
        );
        requireThat(
          count.n < 25,
          429,
          "The pilot supports up to 25 active teammates.",
        );
        const inv = await invitation(db, orgId, null, user, address, b.role);
        await db.batch([
          inv.insert,
          auditStmt(db, orgId, null, user, "teammate_invited", {
            email: address,
            role: b.role,
            expires_at: inv.expires_at,
          }),
        ]);
        return json({ token: inv.token, expires_at: inv.expires_at }, 201);
      }
      if (p[2] === "invitations" && p[3] && method === "DELETE") {
        await db.batch([
          stmt(
            db,
            "UPDATE invitations SET revoked_at=? WHERE id=? AND org_id=? AND accepted_at IS NULL",
            now(),
            p[3],
            orgId,
          ),
          auditStmt(db, orgId, null, user, "invitation_revoked", {
            invitation_id: p[3],
          }),
        ]);
        return json({ ok: true });
      }
      if (p[2] === "members" && p[3] && method === "DELETE") {
        const target = await first(
          db,
          "SELECT * FROM memberships WHERE id=? AND org_id=?",
          p[3],
          orgId,
        );
        requireThat(target, 404, "Member not found.");
        requireThat(
          target.user_id !== user.id,
          400,
          "You cannot deactivate your own administrator access.",
        );
        await db.batch([
          stmt(
            db,
            "UPDATE memberships SET active=0 WHERE id=? AND org_id=?",
            target.id,
            orgId,
          ),
          stmt(
            db,
            "UPDATE invitations SET revoked_at=? WHERE org_id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL",
            now(),
            orgId,
            target.email,
          ),
          auditStmt(db, orgId, null, user, "member_deactivated", {
            email: target.email,
            role: target.role,
          }),
        ]);
        return json({ ok: true });
      }
      if (p[2] === "audit" && method === "GET")
        return json({
          events: await all(
            db,
            "SELECT actor_email,action,detail_json,created_at FROM audit WHERE org_id=? AND case_id IS NULL ORDER BY created_at DESC LIMIT 200",
            orgId,
          ),
        });
    }
    if (p[0] === "invitations" && p[1] === "accept" && method === "POST") {
      const b = await body(request);
      const token = str(b.token, "Invitation", 64, 64);
      const timestamp = now();
      const acceptance = id();
      const inv = await first(
        db,
        "SELECT * FROM invitations WHERE token_hash=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?",
        await sha(token),
        timestamp,
      );
      requireThat(
        inv,
        404,
        "This invitation expired, was revoked, or has already been used. Ask the workspace administrator for a new link.",
      );
      requireThat(
        inv.email === user.email,
        403,
        `Sign in with the invited email address to accept this invitation.`,
      );
      if (inv.case_id) {
        const c = await first(
          db,
          "SELECT * FROM cases WHERE id=?",
          inv.case_id,
        );
        requireThat(
          !c.applicant_id,
          409,
          "The applicant is already connected.",
        );
        requireThat(
          !(await first(
            db,
            "SELECT id FROM memberships WHERE org_id=? AND user_id=? AND active=1",
            inv.org_id,
            user.id,
          )),
          403,
          "Team members cannot act as applicants in their workspace.",
        );
        const result = await db.batch([
          stmt(
            db,
            "UPDATE invitations SET accepted_by=?,accepted_at=?,acceptance_nonce=? WHERE id=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?",
            user.id,
            timestamp,
            acceptance,
            inv.id,
            timestamp,
          ),
          stmt(
            db,
            "UPDATE cases SET applicant_id=?,version=version+1,updated_at=? WHERE id=? AND applicant_id IS NULL AND EXISTS(SELECT 1 FROM invitations WHERE id=? AND accepted_by=? AND acceptance_nonce=?)",
            user.id,
            timestamp,
            c.id,
            inv.id,
            user.id,
            acceptance,
          ),
          stmt(
            db,
            "INSERT INTO audit (id,org_id,case_id,actor_id,actor_email,action,detail_json,visibility,created_at,case_version) SELECT ?,org_id,id,?,?,?,?,?,?,version FROM cases WHERE id=? AND applicant_id=? AND EXISTS(SELECT 1 FROM invitations WHERE id=? AND acceptance_nonce=?)",
            id(),
            user.id,
            user.email,
            "applicant_connected",
            "{}",
            "applicant",
            timestamp,
            c.id,
            user.id,
            inv.id,
            acceptance,
          ),
        ]);
        requireThat(
          result[0].meta.changes === 1 && result[1].meta.changes === 1,
          409,
          "This invitation has already been used.",
        );
        return json({
          case_id: inv.case_id,
          org_id: inv.org_id,
          role: "applicant",
        });
      }
      requireThat(
        !(await first(
          db,
          "SELECT id FROM cases WHERE org_id=? AND applicant_email=?",
          inv.org_id,
          user.email,
        )),
        403,
        "Applicants cannot join their reviewing team.",
      );
      const result = await db.batch([
        stmt(
          db,
          "UPDATE invitations SET accepted_by=?,accepted_at=?,acceptance_nonce=? WHERE id=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?",
          user.id,
          timestamp,
          acceptance,
          inv.id,
          timestamp,
        ),
        stmt(
          db,
          "INSERT INTO memberships (id,org_id,user_id,email,role,active,created_at) SELECT ?,org_id,?,email,role,1,? FROM invitations WHERE id=? AND accepted_by=? AND acceptance_nonce=? ON CONFLICT(org_id,user_id) DO UPDATE SET active=1,role=CASE WHEN memberships.active=1 THEN memberships.role ELSE excluded.role END",
          id(),
          user.id,
          timestamp,
          inv.id,
          user.id,
          acceptance,
        ),
        stmt(
          db,
          "INSERT INTO audit (id,org_id,actor_id,actor_email,action,detail_json,visibility,created_at) SELECT ?,org_id,?,?,'teammate_joined',?,'internal',? FROM invitations WHERE id=? AND accepted_by=? AND acceptance_nonce=?",
          id(),
          user.id,
          user.email,
          JSON.stringify({ role: inv.role }),
          timestamp,
          inv.id,
          user.id,
          acceptance,
        ),
      ]);
      requireThat(
        result[0].meta.changes === 1,
        409,
        "This invitation has already been used.",
      );
      return json({ org_id: inv.org_id, role: inv.role });
    }
    if (p[0] === "cases" && p[1]) {
      const { c, m, applicant } = await accessCase(db, p[1], user);
      const can = permissions(c, m, applicant, user);
      if (p.length === 2 && method === "GET")
        return json(await detail(db, c.id, user));
      if (p[2] === "export" && method === "GET") {
        requireThat(
          can.staff,
          403,
          "Only the workspace team can export a case.",
        );
        const data = await detail(db, c.id, user);
        await auditStmt(db, c.org_id, c.id, user, "case_exported", {
          case_version: c.version,
        }).run();
        return new Response(
          JSON.stringify(
            { format: "clearcase-case-export-v1", exported_at: now(), ...data },
            null,
            2,
          ),
          {
            headers: {
              ...baseHeaders,
              "Content-Type": "application/json",
              "Content-Disposition": `attachment; filename="clearcase-${c.id}.json"`,
            },
          },
        );
      }
      if (p[2] === "evidence" && p[3] && method === "GET") {
        const file = await first(
          db,
          "SELECT * FROM evidence WHERE id=? AND case_id=? AND org_id=?",
          p[3],
          c.id,
          c.org_id,
        );
        requireThat(file, 404, "Evidence not found.");
        const object = await env.BUCKET.get(file.object_key);
        requireThat(
          object,
          503,
          "This file is temporarily unavailable. Please contact the administrator.",
        );
        await auditStmt(db, c.org_id, c.id, user, "evidence_downloaded", {
          evidence_id: file.id,
          name: file.name,
        }).run();
        return new Response(object.body, {
          headers: {
            ...baseHeaders,
            "Content-Type": "application/octet-stream",
            "Content-Length": String(file.size),
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
            "Content-Security-Policy": "default-src 'none'; sandbox",
          },
        });
      }
      if (p[2] === "evidence" && !p[3] && method === "POST") {
        requireThat(
          can.edit,
          403,
          "Only the applicant can upload evidence while a case is open for submission.",
        );
        const version = Number(url.searchParams.get("version"));
        requireThat(
          version === c.version,
          409,
          "This case changed. Refresh and try again.",
        );
        const name = str(
          url.searchParams.get("name"),
          "File name",
          1,
          150,
        ).replace(/[\\/\r\n]/g, "_");
        const kind = url.searchParams.get("kind");
        requireThat(KINDS.includes(kind), 400, "Select an evidence category.");
        const mime = request.headers.get("content-type");
        requireThat(
          ["application/pdf", "image/jpeg", "image/png"].includes(mime),
          415,
          "Upload a PDF, JPEG, or PNG file.",
        );
        const bytes = await boundedBody(request, MAX_FILE);
        requireThat(bytes.length > 8, 400, "This file is empty or invalid.");
        const signature =
          mime === "application/pdf"
            ? new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-"
            : mime === "image/jpeg"
              ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
              : [137, 80, 78, 71, 13, 10, 26, 10].every(
                  (v, i) => bytes[i] === v,
                );
        requireThat(
          signature,
          415,
          "The file contents do not match the selected file type.",
        );
        const count = await first(
          db,
          "SELECT count(*) n FROM evidence WHERE case_id=?",
          c.id,
        );
        requireThat(
          count.n < 20,
          429,
          "This case has reached its 20-file limit.",
        );
        const used = await first(
          db,
          "SELECT COALESCE(sum(size),0) n FROM evidence WHERE org_id=?",
          c.org_id,
        );
        requireThat(
          used.n + bytes.length <= MAX_ORG_BYTES,
          429,
          "This workspace has reached its 100 MB pilot storage limit.",
        );
        const fileId = id();
        const objectKey = `${c.org_id}/${c.id}/${fileId}`;
        const hash = await sha(bytes);
        await env.BUCKET.put(objectKey, bytes, {
          httpMetadata: { contentType: mime },
        });
        try {
          await mutate(
            db,
            c,
            user,
            version,
            {},
            "evidence_uploaded",
            {
              evidence_id: fileId,
              name,
              kind,
              sha256: hash,
              size: bytes.length,
            },
            "applicant",
            [
              (mutation, timestamp, newVersion) =>
                stmt(
                  db,
                  "INSERT INTO evidence (id,org_id,case_id,object_key,name,kind,mime,size,sha256,uploaded_by,created_at,case_version) SELECT ?,org_id,id,?,?,?,?,?,?,?,?,? FROM cases WHERE id=? AND last_mutation=?",
                  fileId,
                  objectKey,
                  name,
                  kind,
                  mime,
                  bytes.length,
                  hash,
                  user.id,
                  timestamp,
                  newVersion,
                  c.id,
                  mutation,
                ),
            ],
          );
        } catch (e) {
          await env.BUCKET.delete(objectKey);
          throw e;
        }
        return json(await detail(db, c.id, user), 201);
      }
      if (method === "POST") {
        const b = await body(request);
        const v = b.version;
        if (p[2] === "profile") {
          requireThat(
            can.edit,
            403,
            "Only the applicant can update an open submission.",
          );
          const profile = {
            legal_name: str(b.legal_name, "Legal name", 2, 140),
            entity_type: b.entity_type,
            country: str(b.country, "Country", 2, 80),
            address: str(b.address, "Address", 5, 500),
            registration_number:
              typeof b.registration_number === "string"
                ? str(b.registration_number, "Registration number", 0, 100)
                : "",
            owners:
              typeof b.owners === "string"
                ? str(b.owners, "Ownership details", 0, 3000)
                : "",
            purpose: str(b.purpose, "Relationship purpose", 5, 1500),
            consent: b.consent === true,
          };
          requireThat(
            ["individual", "company", "fund"].includes(profile.entity_type),
            400,
            "Choose an applicant type.",
          );
          requireThat(
            profile.entity_type === "individual" ||
              (profile.registration_number && profile.owners.length >= 10),
            400,
            "Companies and funds need a registration number and ownership/control details.",
          );
          await mutate(
            db,
            c,
            user,
            v,
            { profile_json: JSON.stringify(profile) },
            "profile_saved",
            { profile },
            "applicant",
          );
        } else if (p[2] === "submit") {
          requireThat(can.edit, 403, "This case is not open for submission.");
          const profile = parse(c.profile_json);
          requireThat(
            profile.legal_name &&
              profile.address &&
              profile.country &&
              profile.consent === true,
            400,
            "Save your applicant details and confirm permission to share evidence first.",
          );
          const files = await all(
            db,
            "SELECT kind FROM evidence WHERE case_id=?",
            c.id,
          );
          const kinds = files.map((f) => f.kind);
          requireThat(
            kinds.includes("identity") && kinds.includes("address"),
            400,
            "Upload identity and address evidence before submitting.",
          );
          requireThat(
            profile.entity_type === "individual" || kinds.includes("ownership"),
            400,
            "Upload ownership evidence for this entity.",
          );
          await mutate(
            db,
            c,
            user,
            v,
            {
              status: "submitted",
              submitted_at: now(),
              checks_json: "{}",
              review_note: null,
              reviewed_by: null,
              reviewed_at: null,
              request_note: null,
            },
            "application_submitted",
            { evidence_count: files.length },
            "applicant",
          );
        } else if (p[2] === "assign") {
          requireThat(
            can.admin,
            403,
            "Only an administrator can assign a case.",
          );
          requireThat(
            !["approved", "rejected"].includes(c.status),
            409,
            "Reopen this case before changing assignments.",
          );
          const reviewer = await first(
            db,
            "SELECT user_id,email FROM memberships WHERE org_id=? AND user_id=? AND active=1 AND role IN ('admin','reviewer')",
            c.org_id,
            b.reviewer_id ?? "",
          );
          const approver = await first(
            db,
            "SELECT user_id,email FROM memberships WHERE org_id=? AND user_id=? AND active=1 AND role IN ('admin','approver')",
            c.org_id,
            b.approver_id ?? "",
          );
          requireThat(
            reviewer && approver,
            400,
            "Choose an active reviewer and approver with the appropriate roles.",
          );
          requireThat(
            reviewer.user_id !== approver.user_id,
            400,
            "The reviewer and approver must be different people.",
          );
          requireThat(
            ![reviewer.user_id, approver.user_id].includes(c.applicant_id),
            400,
            "Applicants cannot review or approve their own case.",
          );
          const due = b.due_at ? str(b.due_at, "Due date", 10, 10) : null;
          requireThat(
            !due ||
              (/^\d{4}-\d{2}-\d{2}$/.test(due) &&
                !Number.isNaN(Date.parse(due))),
            400,
            "Enter a valid due date.",
          );
          await mutate(
            db,
            c,
            user,
            v,
            {
              reviewer_id: reviewer.user_id,
              approver_id: approver.user_id,
              due_at: due,
              reviewed_by: null,
              reviewed_at: null,
              checks_json: "{}",
              review_note: null,
              risk: "unassessed",
              ...(c.status === "awaiting_approval"
                ? { status: "submitted" }
                : {}),
            },
            "case_assigned",
            {
              reviewer: reviewer.email,
              approver: approver.email,
              due_at: due,
              review_reset: true,
            },
          );
        } else if (p[2] === "request-information") {
          requireThat(
            can.review && ["submitted", "awaiting_approval"].includes(c.status),
            403,
            "Only the assigned reviewer can request more information at this stage.",
          );
          const note = str(b.note, "Information request", 10, 2000);
          await mutate(
            db,
            c,
            user,
            v,
            {
              status: "needs_information",
              request_note: note,
              checks_json: "{}",
              review_note: null,
              reviewed_by: null,
              reviewed_at: null,
            },
            "information_requested",
            { note },
            "applicant",
          );
        } else if (p[2] === "review-draft") {
          requireThat(
            can.review && c.status === "submitted",
            403,
            "Only the assigned reviewer can save an investigation draft.",
          );
          requireThat(
            b.checks && typeof b.checks === "object",
            400,
            "Provide review checks.",
          );
          const checks = {};
          for (const key of CHECKS) {
            const check = b.checks[key] || {};
            const result = check.result || "pending";
            requireThat(
              ["pending", "clear", "concern", "not_applicable"].includes(
                result,
              ),
              400,
              "Invalid review result.",
            );
            checks[key] = {
              result,
              note: str(check.note || "", "Draft evidence notes", 0, 2000),
            };
          }
          const risk = b.risk || "unassessed";
          requireThat(
            ["unassessed", "low", "medium", "high"].includes(risk),
            400,
            "Invalid risk rating.",
          );
          const note = str(b.note || "", "Draft conclusion", 0, 4000);
          await mutate(
            db,
            c,
            user,
            v,
            { checks_json: JSON.stringify(checks), risk, review_note: note },
            "review_draft_saved",
            { checks, risk, note },
          );
        } else if (p[2] === "review") {
          requireThat(
            can.review && c.status === "submitted",
            403,
            "Only the assigned reviewer can investigate a submitted case.",
          );
          requireThat(
            b.checks && typeof b.checks === "object",
            400,
            "Complete the review checks.",
          );
          const checks = {};
          for (const key of CHECKS) {
            const check = b.checks[key];
            requireThat(
              check &&
                ["clear", "concern", "not_applicable"].includes(check.result),
              400,
              "Record a result for each review check.",
            );
            requireThat(
              !(
                ["identity", "screening"].includes(key) &&
                check.result === "not_applicable"
              ),
              400,
              "Identity and screening checks cannot be marked not applicable.",
            );
            checks[key] = {
              result: check.result,
              note: str(
                check.note,
                `${key.replaceAll("_", " ")} evidence and rationale`,
                10,
                2000,
              ),
            };
          }
          requireThat(
            ["low", "medium", "high"].includes(b.risk),
            400,
            "Choose a risk rating.",
          );
          const note = str(b.note, "Review conclusion", 20, 4000);
          await mutate(
            db,
            c,
            user,
            v,
            {
              status: "awaiting_approval",
              checks_json: JSON.stringify(checks),
              risk: b.risk,
              review_note: note,
              reviewed_by: user.id,
              reviewed_at: now(),
            },
            "review_completed",
            { checks, risk: b.risk, note },
          );
        } else if (p[2] === "decision") {
          requireThat(
            can.approve && c.status === "awaiting_approval" && c.reviewed_by,
            403,
            "Only the separate assigned approver can decide a completed review.",
          );
          requireThat(
            ["approved", "rejected", "return_to_review"].includes(b.result),
            400,
            "Choose a decision.",
          );
          const reason = str(b.reason, "Decision rationale", 20, 4000);
          if (b.result === "approved")
            requireThat(
              CHECKS.every(
                (k) =>
                  parse(c.checks_json)[k] &&
                  parse(c.checks_json)[k].result !== "concern",
              ),
              400,
              "Resolve all review concerns before approval. Return this case to the reviewer.",
            );
          if (b.result === "return_to_review") {
            await mutate(
              db,
              c,
              user,
              v,
              { status: "submitted", reviewed_by: null, reviewed_at: null },
              "returned_to_review",
              { reason },
            );
          } else {
            const files = await all(
              db,
              "SELECT id,name,kind,sha256,size,created_at FROM evidence WHERE case_id=?",
              c.id,
            );
            const snapshot = JSON.stringify({
              profile: parse(c.profile_json),
              checks: parse(c.checks_json),
              risk: c.risk,
              review_note: c.review_note,
              reviewed_at: c.reviewed_at,
              evidence: files,
            });
            await mutate(
              db,
              c,
              user,
              v,
              { status: b.result },
              "decision_recorded",
              { result: b.result, reason },
              "internal",
              [
                (mutation, timestamp, newVersion) =>
                  stmt(
                    db,
                    "INSERT INTO decisions (id,org_id,case_id,result,reason,actor_id,actor_email,reviewer_id,snapshot_json,created_at,case_version) SELECT ?,org_id,id,?,?,?,?,?,?,?,? FROM cases WHERE id=? AND last_mutation=?",
                    id(),
                    b.result,
                    reason,
                    user.id,
                    user.email,
                    c.reviewed_by,
                    snapshot,
                    timestamp,
                    newVersion,
                    c.id,
                    mutation,
                  ),
                (mutation, timestamp, newVersion) =>
                  stmt(
                    db,
                    "INSERT INTO audit (id,org_id,case_id,actor_id,actor_email,action,detail_json,visibility,created_at,case_version) SELECT ?,org_id,id,?,?,'application_closed',?,'applicant',?,? FROM cases WHERE id=? AND last_mutation=?",
                    id(),
                    user.id,
                    user.email,
                    JSON.stringify({ result: b.result }),
                    timestamp,
                    newVersion,
                    c.id,
                    mutation,
                  ),
              ],
            );
          }
        } else if (p[2] === "reopen") {
          requireThat(can.reopen, 403, "Your role cannot reopen this case.");
          const reason = str(b.reason, "Reopening reason", 20, 2000);
          await mutate(
            db,
            c,
            user,
            v,
            {
              status: "submitted",
              checks_json: "{}",
              review_note: null,
              reviewed_by: null,
              reviewed_at: null,
              risk: "unassessed",
              request_note: null,
            },
            "case_reopened",
            { reason },
            "internal",
          );
        } else if (p[2] === "invite") {
          requireThat(
            can.admin && !c.applicant_id,
            403,
            "Only an administrator can reissue an unaccepted applicant invitation.",
          );
          const inv = await invitation(
            db,
            c.org_id,
            c.id,
            user,
            c.applicant_email,
            "applicant",
          );
          await db.batch([
            stmt(
              db,
              "UPDATE invitations SET revoked_at=? WHERE case_id=? AND accepted_at IS NULL AND revoked_at IS NULL",
              now(),
              c.id,
            ),
            inv.insert,
            auditStmt(db, c.org_id, c.id, user, "applicant_reinvited", {
              expires_at: inv.expires_at,
            }),
          ]);
          return json({ token: inv.token, expires_at: inv.expires_at }, 201);
        } else fail(404, "Action not found.");
        return json(await detail(db, c.id, user));
      }
    }
    fail(404, "Endpoint not found.");
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status);
    // Deliberately exclude request bodies, names, addresses, and file content from logs.
    console.error("Clearcase API failure", e?.name ?? "Error");
    return json(
      {
        error: "This change could not be saved. Please refresh and try again.",
      },
      500,
    );
  }
}
