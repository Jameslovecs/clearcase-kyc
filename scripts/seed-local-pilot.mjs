/** Creates fictional browser-test fixtures in LOCAL Miniflare storage only.
 * No HTTP endpoint, remote option, deployment import or production backdoor.
 * Run after local migrations, with the development server stopped.
 */
import { Miniflare } from "miniflare";
import { handleApi } from "../lib/kyc-api.mjs";
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("local fixture");}}',
  compatibilityDate: "2026-05-15",
  d1Databases: { DB: "00000000-0000-4000-8000-000000000000" },
  r2Buckets: { BUCKET: "site-creator-r2" },
  d1Persist: ".wrangler/state/v3/d1",
  r2Persist: ".wrangler/state/v3/r2",
});
const env = {
  DB: await mf.getD1Database("DB"),
  BUCKET: await mf.getR2Bucket("BUCKET"),
};
const local = { id: "local_seedy", email: "seedy@sites.test" };
const person = (name) => ({
  id: "fixture-" + name,
  email: name + "@example.test",
});
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP3cAAAAASUVORK5CYII=",
    "base64",
  ),
);
const endpoints = {};
async function call(user, path, data, raw = false) {
  const response = await handleApi(
    new Request("https://local-fixture.test/api/" + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        "oai-authenticated-user-id": user.id,
        "oai-authenticated-user-email": user.email,
        Origin: "https://local-fixture.test",
        "Content-Type": raw ? "image/png" : "application/json",
      },
      ...(data !== undefined
        ? { body: raw ? data : JSON.stringify(data) }
        : {}),
    }),
    env,
  );
  const result = await response.json();
  if (!response.ok) throw new Error(path + ": " + result.error);
  return result;
}
async function invite(admin, org, target, role) {
  const inv = await call(admin, `workspaces/${org}/invitations`, {
    email: target.email,
    role,
  });
  await call(target, "invitations/accept", { token: inv.token });
}
async function newCase(
  admin,
  org,
  applicant,
  title,
  reviewer,
  approver,
  submitted = true,
) {
  let c = await call(admin, `workspaces/${org}/cases`, {
    email: applicant.email,
    title,
  });
  await call(applicant, "invitations/accept", { token: c.invite.token });
  let d = await call(admin, "cases/" + c.id);
  d = await call(admin, `cases/${c.id}/assign`, {
    version: d.case.version,
    reviewer_id: reviewer.id,
    approver_id: approver.id,
  });
  if (submitted) {
    d = await call(applicant, `cases/${c.id}/profile`, {
      version: d.case.version,
      legal_name: "Fictional Test Applicant",
      entity_type: "individual",
      country: "Exampleland",
      address: "123 Fictional Test Road",
      purpose: "Local browser acceptance testing only",
      owners: "",
      registration_number: "",
      consent: true,
    });
    for (const kind of ["identity", "address"])
      d = await call(
        applicant,
        `cases/${c.id}/evidence?kind=${kind}&name=fictional-${kind}.png&version=${d.case.version}`,
        png,
        true,
      );
    d = await call(applicant, `cases/${c.id}/submit`, {
      version: d.case.version,
    });
  }
  return d;
}
try {
  const previous = await env.DB.prepare(
    "SELECT id FROM organizations WHERE name='Fictional browser validation'",
  ).first();
  if (previous) {
    console.log(
      "Local fixtures already exist. Use the workspace in your browser.",
    );
  } else {
    const reviewer = person("reviewer"),
      approver = person("approver");
    const org = await call(local, "workspaces", {
      name: "Fictional browser validation",
    });
    await invite(local, org.id, reviewer, "reviewer");
    await invite(local, org.id, approver, "approver");
    let d = await newCase(
      local,
      org.id,
      person("review-applicant"),
      "Fictional case · review this",
      local,
      approver,
    );
    endpoints.reviewer = "/?case=" + d.case.id;
    d = await newCase(
      local,
      org.id,
      person("approval-applicant"),
      "Fictional case · approve this",
      reviewer,
      local,
    );
    d = await call(reviewer, `cases/${d.case.id}/review`, {
      version: d.case.version,
      checks: Object.fromEntries(
        ["identity", "ownership", "screening", "source_of_funds"].map((k) => [
          k,
          {
            result: k === "ownership" ? "not_applicable" : "clear",
            note: "Fictional local fixture; reviewed against test-only evidence on 2026-12-02.",
          },
        ]),
      ),
      risk: "low",
      note: "The fictional test evidence supports approval for this local test only.",
    });
    endpoints.approver = "/?case=" + d.case.id;
    const otherAdmin = person("other-admin");
    const other = await call(otherAdmin, "workspaces", {
      name: "Fictional applicant organization",
    });
    await invite(otherAdmin, other.id, approver, "approver");
    d = await newCase(
      otherAdmin,
      other.id,
      local,
      "Fictional case · submit evidence",
      otherAdmin,
      approver,
      false,
    );
    endpoints.applicant = "/?case=" + d.case.id;
    console.log(
      JSON.stringify(
        { localBrowser: "http://127.0.0.1:4173", ...endpoints },
        null,
        2,
      ),
    );
  }
} finally {
  await mf.dispose();
}
