import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { Miniflare } from "miniflare";
import { handleApi } from "../../lib/kyc-api.mjs";
let mf, env;
before(async () => {
  mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("test");}}',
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
    const statements = sql
      .split("--> statement-breakpoint")
      .map((x) => x.trim())
      .filter(Boolean);
    if (statements.length)
      await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
  }
});
after(async () => {
  await mf?.dispose();
});
const who = (name) => ({ id: "test-" + name, email: name + "@example.test" });
async function call(user, path, method = "GET", data, extra = {}) {
  const headers = {
    ...(user
      ? {
          "oai-authenticated-user-id": user.id,
          "oai-authenticated-user-email": user.email,
        }
      : {}),
    ...(method !== "GET"
      ? { Origin: "https://clearcase.test", "Content-Type": "application/json" }
      : {}),
    ...extra,
  };
  const response = await handleApi(
    new Request("https://clearcase.test/api/" + path, {
      method,
      headers,
      ...(data !== undefined
        ? { body: data instanceof Uint8Array ? data : JSON.stringify(data) }
        : {}),
    }),
    env,
  );
  let body;
  const type = response.headers.get("content-type");
  if (type?.includes("json")) body = await response.json();
  else body = new Uint8Array(await response.arrayBuffer());
  return { status: response.status, body, headers: response.headers };
}
async function ok(user, path, method = "GET", data) {
  const r = await call(user, path, method, data);
  assert.ok(r.status < 300, `${path}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
async function fixture(tag) {
  const admin = who(tag + "-admin"),
    reviewer = who(tag + "-reviewer"),
    approver = who(tag + "-approver"),
    applicant = who(tag + "-applicant"),
    viewer = who(tag + "-viewer"),
    outsider = who(tag + "-outsider");
  const org = await ok(admin, "workspaces", "POST", { name: "Test " + tag });
  for (const [person, role] of [
    [reviewer, "reviewer"],
    [approver, "approver"],
    [viewer, "viewer"],
  ]) {
    const inv = await ok(admin, `workspaces/${org.id}/invitations`, "POST", {
      email: person.email,
      role,
    });
    await ok(person, "invitations/accept", "POST", { token: inv.token });
  }
  const c = await ok(admin, `workspaces/${org.id}/cases`, "POST", {
    title: "Fictional Applicant " + tag,
    email: applicant.email,
  });
  await ok(applicant, "invitations/accept", "POST", { token: c.invite.token });
  let d = await ok(admin, "cases/" + c.id);
  d = await ok(admin, `cases/${c.id}/assign`, "POST", {
    version: d.case.version,
    reviewer_id: reviewer.id,
    approver_id: approver.id,
  });
  return {
    admin,
    reviewer,
    approver,
    applicant,
    viewer,
    outsider,
    org,
    caseId: c.id,
    detail: d,
  };
}
const png = new Uint8Array([
  137,
  80,
  78,
  71,
  13,
  10,
  26,
  10,
  ...new TextEncoder().encode("fictional fixture payload"),
]);
async function upload(f, kind = "identity", bytes = png) {
  const d = await ok(f.applicant, "cases/" + f.caseId);
  const r = await call(
    f.applicant,
    `cases/${f.caseId}/evidence?kind=${kind}&name=fictional.png&version=${d.case.version}`,
    "POST",
    bytes,
    { "Content-Type": "image/png" },
  );
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function submit(f) {
  let d = await ok(f.applicant, "cases/" + f.caseId);
  await ok(f.applicant, `cases/${f.caseId}/profile`, "POST", {
    version: d.case.version,
    legal_name: "Fictional Person",
    entity_type: "individual",
    country: "Exampleland",
    address: "123 Example Street",
    purpose: "Fictional test account",
    owners: "",
    registration_number: "",
    consent: true,
  });
  await upload(f, "identity");
  d = await upload(f, "address");
  return ok(f.applicant, `cases/${f.caseId}/submit`, "POST", {
    version: d.case.version,
  });
}
function review(version, concern = false) {
  return {
    version,
    risk: "medium",
    note: "I reviewed the fictional evidence against the documented pilot policy.",
    checks: Object.fromEntries(
      ["identity", "ownership", "screening", "source_of_funds"].map((key) => [
        key,
        {
          result:
            concern && key === "screening"
              ? "concern"
              : key === "ownership"
                ? "not_applicable"
                : "clear",
          note: "Fictional evidence reviewed manually; test source and date recorded.",
        },
      ]),
    ),
  };
}

test("complete persistent applicant → reviewer → separate approver → teammate reopen workflow", async () => {
  const f = await fixture("flow");
  let d = await submit(f);
  d = await ok(
    f.reviewer,
    `cases/${f.caseId}/review`,
    "POST",
    review(d.case.version),
  );
  assert.equal(d.case.status, "awaiting_approval");
  assert.equal(
    (
      await call(f.reviewer, `cases/${f.caseId}/decision`, "POST", {
        version: d.case.version,
        result: "approved",
        reason: "Reviewed evidence supports this documented decision.",
      })
    ).status,
    403,
  );
  d = await ok(f.approver, `cases/${f.caseId}/decision`, "POST", {
    version: d.case.version,
    result: "approved",
    reason: "Reviewed evidence supports this documented decision.",
  });
  assert.equal(d.case.status, "approved");
  assert.equal(d.decisions.length, 1);
  assert.equal(d.decisions[0].snapshot.evidence.length, 2);
  const fresh = await ok(f.viewer, "cases/" + f.caseId);
  assert.equal(fresh.case.status, "approved");
  assert.equal(fresh.evidence.length, 2);
  assert.equal(fresh.decisions[0].reviewer_id, f.reviewer.id);
  const file = await call(
    f.viewer,
    `cases/${f.caseId}/evidence/${fresh.evidence[0].id}`,
  );
  assert.equal(file.status, 200);
  assert.deepEqual(file.body, png);
  assert.equal(
    file.headers.get("cache-control"),
    "private, no-store, max-age=0",
  );
  const exportData = await ok(f.viewer, `cases/${f.caseId}/export`);
  assert.equal(exportData.format, "clearcase-case-export-v1");
  d = await ok(f.admin, `cases/${f.caseId}/reopen`, "POST", {
    version: d.case.version,
    reason: "A new ownership event requires a fresh review.",
  });
  assert.equal(d.case.status, "submitted");
  assert.equal(d.decisions.length, 1);
  assert.deepEqual(d.case.checks, {});
  assert.ok(d.history.some((e) => e.action === "case_reopened"));
  assert.ok(d.history.some((e) => e.action === "evidence_downloaded"));
});
test("tenant isolation covers cases, listing, files, exports, mutations and team access", async () => {
  const f = await fixture("isolation");
  await submit(f);
  const d = await ok(f.admin, "cases/" + f.caseId);
  await ok(f.outsider, "workspaces", "POST", {
    name: "Unrelated organization",
  });
  for (const path of [
    `cases/${f.caseId}`,
    `cases/${f.caseId}/evidence/${d.evidence[0].id}`,
    `cases/${f.caseId}/export`,
    `workspaces/${f.org.id}/cases`,
    `workspaces/${f.org.id}/team`,
  ])
    assert.equal((await call(f.outsider, path)).status, 404, path);
  assert.equal(
    (
      await call(f.outsider, `cases/${f.caseId}/reopen`, "POST", {
        version: d.case.version,
        reason: "Unauthorized reopen request must fail.",
      })
    ).status,
    404,
  );
  assert.deepEqual((await ok(f.outsider, "workspaces")).applications, []);
  assert.equal((await call(null, "cases/" + f.caseId)).status, 401);
});
test("invitations are email-bound, single-use, expiring and revocable", async () => {
  const admin = who("invite-admin"),
    target = who("invite-target"),
    other = who("invite-other");
  const org = await ok(admin, "workspaces", "POST", {
    name: "Invitation tests",
  });
  const inv = await ok(admin, `workspaces/${org.id}/invitations`, "POST", {
    email: target.email,
    role: "reviewer",
  });
  assert.equal(
    (await call(other, "invitations/accept", "POST", { token: inv.token }))
      .status,
    403,
  );
  await ok(target, "invitations/accept", "POST", { token: inv.token });
  assert.equal(
    (await call(target, "invitations/accept", "POST", { token: inv.token }))
      .status,
    404,
  );
  const inv2 = await ok(admin, `workspaces/${org.id}/invitations`, "POST", {
    email: other.email,
    role: "viewer",
  });
  const team = await ok(admin, `workspaces/${org.id}/team`);
  const entry = team.invitations.find((i) => i.email === other.email);
  await ok(admin, `workspaces/${org.id}/invitations/${entry.id}`, "DELETE");
  assert.equal(
    (await call(other, "invitations/accept", "POST", { token: inv2.token }))
      .status,
    404,
  );
  const inv3 = await ok(admin, `workspaces/${org.id}/invitations`, "POST", {
    email: other.email,
    role: "viewer",
  });
  await env.DB.prepare(
    "UPDATE invitations SET expires_at='2000-01-01T00:00:00.000Z' WHERE email=?",
  )
    .bind(other.email)
    .run();
  assert.equal(
    (await call(other, "invitations/accept", "POST", { token: inv3.token }))
      .status,
    404,
  );
  const rows = await env.DB.prepare(
    "SELECT token_hash FROM invitations WHERE org_id=?",
  )
    .bind(org.id)
    .all();
  assert.ok(rows.results.every((r) => r.token_hash !== inv.token));
});
test("missing information loop, review concerns and applicant privacy are enforced", async () => {
  const f = await fixture("followup");
  let d = await submit(f);
  d = await ok(f.reviewer, `cases/${f.caseId}/request-information`, "POST", {
    version: d.case.version,
    note: "Please provide a newer fictional address document.",
  });
  assert.equal(d.case.status, "needs_information");
  d = await upload(f, "address");
  d = await ok(f.applicant, `cases/${f.caseId}/submit`, "POST", {
    version: d.case.version,
  });
  d = await ok(
    f.reviewer,
    `cases/${f.caseId}/review`,
    "POST",
    review(d.case.version, true),
  );
  const privateView = await ok(f.applicant, "cases/" + f.caseId);
  assert.equal(privateView.case.checks, undefined);
  assert.equal(privateView.decisions.length, 0);
  assert.ok(!privateView.history.some((e) => e.action === "review_completed"));
  assert.equal(
    (
      await call(f.approver, `cases/${f.caseId}/decision`, "POST", {
        version: d.case.version,
        result: "approved",
        reason: "Attempt to approve with unresolved screening concerns.",
      })
    ).status,
    400,
  );
  d = await ok(f.approver, `cases/${f.caseId}/decision`, "POST", {
    version: d.case.version,
    result: "return_to_review",
    reason: "Investigate the screening concern before a final decision.",
  });
  assert.equal(d.case.status, "submitted");
  d = await ok(
    f.reviewer,
    `cases/${f.caseId}/review`,
    "POST",
    review(d.case.version, true),
  );
  d = await ok(f.approver, `cases/${f.caseId}/decision`, "POST", {
    version: d.case.version,
    result: "rejected",
    reason: "The documented concern cannot be resolved in this review.",
  });
  assert.equal(d.case.status, "rejected");
});
test("roles, self-review, stale writes, content validation and CSRF are blocked", async () => {
  const f = await fixture("guards");
  const c = f.caseId;
  let d = await ok(f.admin, "cases/" + c);
  assert.equal(
    (
      await call(f.admin, `cases/${c}/assign`, "POST", {
        version: d.case.version,
        reviewer_id: f.admin.id,
        approver_id: f.admin.id,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(f.viewer, `cases/${c}/assign`, "POST", {
        version: d.case.version,
        reviewer_id: f.reviewer.id,
        approver_id: f.approver.id,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call(f.applicant, `cases/${c}/submit`, "POST", {
        version: d.case.version,
      })
    ).status,
    400,
  );
  const invalid = new TextEncoder().encode("<html>not an image</html>");
  assert.equal(
    (
      await call(
        f.applicant,
        `cases/${c}/evidence?kind=identity&name=bad.png&version=${d.case.version}`,
        "POST",
        invalid,
        { "Content-Type": "image/png" },
      )
    ).status,
    415,
  );
  assert.equal(
    (
      await call(
        f.admin,
        `workspaces/${f.org.id}/cases`,
        "POST",
        { title: "CSRF test", email: "x@example.test" },
        { Origin: "https://evil.test" },
      )
    ).status,
    403,
  );
  await submit(f);
  d = await ok(f.reviewer, "cases/" + c);
  const version = d.case.version;
  const results = await Promise.all([
    call(f.reviewer, `cases/${c}/review`, "POST", review(version)),
    call(f.reviewer, `cases/${c}/review`, "POST", review(version)),
  ]);
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.ok(results.some((r) => [403, 409].includes(r.status)));
  d = await ok(f.admin, "cases/" + c);
  assert.equal(
    d.history.filter((e) => e.action === "review_completed").length,
    1,
  );
  assert.equal(
    (
      await call(f.applicant, `cases/${c}/profile`, "POST", {
        version: d.case.version,
      })
    ).status,
    403,
  );
  const team = await ok(f.admin, `workspaces/${f.org.id}/team`);
  await ok(
    f.admin,
    `workspaces/${f.org.id}/members/${team.members.find((m) => m.user_id === f.viewer.id).id}`,
    "DELETE",
  );
  assert.equal((await call(f.viewer, "cases/" + c)).status, 404);
});
test("audit, decisions and evidence metadata are append-only in the database", async () => {
  const f = await fixture("immutable");
  let d = await submit(f);
  d = await ok(
    f.reviewer,
    `cases/${f.caseId}/review`,
    "POST",
    review(d.case.version),
  );
  await ok(f.approver, `cases/${f.caseId}/decision`, "POST", {
    version: d.case.version,
    result: "approved",
    reason: "Fictional acceptance criteria are met for this case.",
  });
  for (const table of ["audit", "evidence", "decisions"]) {
    await assert.rejects(
      env.DB.prepare(`DELETE FROM ${table} WHERE case_id=?`)
        .bind(f.caseId)
        .run(),
      /immutable/i,
    );
  }
  await assert.rejects(
    env.DB.prepare("UPDATE audit SET action=? WHERE case_id=?")
      .bind("tampered", f.caseId)
      .run(),
    /immutable/i,
  );
});

test("concurrent invitation acceptance grants membership and records the event exactly once", async () => {
  const admin = who("race-admin"),
    target = who("race-target");
  const org = await ok(admin, "workspaces", "POST", {
    name: "Concurrent invitations",
  });
  const inv = await ok(admin, `workspaces/${org.id}/invitations`, "POST", {
    email: target.email,
    role: "reviewer",
  });
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      call(target, "invitations/accept", "POST", { token: inv.token }),
    ),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  const events = await env.DB.prepare(
    "SELECT count(*) n FROM audit WHERE org_id=? AND action='teammate_joined'",
  )
    .bind(org.id)
    .first();
  assert.equal(events.n, 1);
});
test("concurrent uploads preserve one committed file and remove the losing object", async () => {
  const f = await fixture("uploads");
  const version = f.detail.case.version;
  const prefix = `${f.org.id}/${f.caseId}/`;
  const results = await Promise.all(
    ["one", "two"].map((name) =>
      call(
        f.applicant,
        `cases/${f.caseId}/evidence?kind=identity&name=${name}.png&version=${version}`,
        "POST",
        png,
        { "Content-Type": "image/png" },
      ),
    ),
  );
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 1);
  const files = (await ok(f.admin, "cases/" + f.caseId)).evidence;
  assert.equal(files.length, 1);
  assert.equal((await env.BUCKET.list({ prefix })).objects.length, 1);
  assert.equal(
    (
      await call(
        f.viewer,
        `cases/${f.caseId}/evidence?kind=identity&name=forbidden.png&version=${version}`,
        "POST",
        png,
        { "Content-Type": "image/png" },
      )
    ).status,
    403,
  );
  const tooLarge = new Uint8Array(8 * 1024 * 1024 + 1);
  const d = await ok(f.applicant, "cases/" + f.caseId);
  assert.equal(
    (
      await call(
        f.applicant,
        `cases/${f.caseId}/evidence?kind=identity&name=huge.png&version=${d.case.version}`,
        "POST",
        tooLarge,
        { "Content-Type": "image/png" },
      )
    ).status,
    413,
  );
});
test("reassignment invalidates a pending approval and old approvers lose decision rights", async () => {
  const f = await fixture("reassignment");
  let d = await submit(f);
  d = await ok(
    f.reviewer,
    `cases/${f.caseId}/review`,
    "POST",
    review(d.case.version),
  );
  d = await ok(f.admin, `cases/${f.caseId}/assign`, "POST", {
    version: d.case.version,
    reviewer_id: f.reviewer.id,
    approver_id: f.admin.id,
  });
  assert.equal(d.case.status, "submitted");
  assert.equal(d.case.reviewed_by, null);
  assert.deepEqual(d.case.checks, {});
  assert.equal(
    (
      await call(f.approver, `cases/${f.caseId}/decision`, "POST", {
        version: d.case.version,
        result: "approved",
        reason:
          "An obsolete approval assignment must not authorize a decision.",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        f.viewer,
        `cases/${f.caseId}/review`,
        "POST",
        review(d.case.version),
      )
    ).status,
    403,
  );
});
test("organization applicants cannot be elevated to staff and own cases cannot be created for staff", async () => {
  const f = await fixture("separation");
  assert.equal(
    (
      await call(f.admin, `workspaces/${f.org.id}/invitations`, "POST", {
        email: f.applicant.email,
        role: "admin",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(f.admin, `workspaces/${f.org.id}/cases`, "POST", {
        email: f.reviewer.email,
        title: "Self review attempt",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(f.admin, `workspaces/${f.org.id}/cases`, "POST", {
        email: f.admin.email,
        title: "Self approval attempt",
      })
    ).status,
    400,
  );
  assert.equal(
    (await call(f.applicant, `cases/${f.caseId}/export`)).status,
    403,
  );
});

test("partial investigation drafts persist but cannot be approved", async () => {
  const f = await fixture("draft");
  let d = await submit(f);
  d = await ok(f.reviewer, `cases/${f.caseId}/review-draft`, "POST", {
    version: d.case.version,
    checks: {
      identity: {
        result: "clear",
        note: "First document checked against fictional profile.",
      },
    },
    risk: "",
    note: "Work in progress",
  });
  assert.equal(d.case.status, "submitted");
  assert.equal(d.case.checks.screening.result, "pending");
  const otherDevice = await ok(f.viewer, "cases/" + f.caseId);
  assert.equal(otherDevice.case.review_note, "Work in progress");
  assert.ok(otherDevice.history.some((e) => e.action === "review_draft_saved"));
  assert.equal(
    (
      await call(f.approver, `cases/${f.caseId}/decision`, "POST", {
        version: d.case.version,
        result: "approved",
        reason: "Incomplete drafts must not become final decisions.",
      })
    ).status,
    403,
  );
});

test("deactivation revokes older pending invitations so access cannot be silently restored", async () => {
  const admin = who("revoke-admin"),
    target = who("revoke-target");
  const org = await ok(admin, "workspaces", "POST", {
    name: "Revocation regression",
  });
  const firstInvite = await ok(
    admin,
    `workspaces/${org.id}/invitations`,
    "POST",
    { email: target.email, role: "viewer" },
  );
  const oldInvite = await ok(
    admin,
    `workspaces/${org.id}/invitations`,
    "POST",
    { email: target.email, role: "admin" },
  );
  await ok(target, "invitations/accept", "POST", { token: firstInvite.token });
  const team = await ok(admin, `workspaces/${org.id}/team`);
  await ok(
    admin,
    `workspaces/${org.id}/members/${team.members.find((m) => m.user_id === target.id).id}`,
    "DELETE",
  );
  assert.equal(
    (
      await call(target, "invitations/accept", "POST", {
        token: oldInvite.token,
      })
    ).status,
    404,
  );
  assert.equal((await call(target, `workspaces/${org.id}/cases`)).status, 404);
});
