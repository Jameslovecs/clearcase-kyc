/** Shared, deterministic TEST-MODE lifecycle. Never makes real KYC decisions.
 * Both the public walkthrough and the authenticated server call this engine.
 * All identities, documents, provider results and rule packs are fictional.
 */
import { analyzeOwnership, exampleOwnership } from "./ownership.mjs";
import { applyOperations, prepareOperations } from "./lifecycle-operations.mjs";
import { videoReady } from "./video-review.mjs";
export const DEMO_NOTICE =
  "Test mode · Fictional data and simulated checks. No real identity or compliance decision.";
export const REGIONS = { LU: "Luxembourg", SG: "Singapore" };
export function identityLabel(c) {
  const method =
    c.identityMethod || (c.region === "SG" ? "myinfo" : "document_liveness");
  return {
    myinfo: "Myinfo identity",
    document_liveness: "ID document & liveness",
    eidas: "eIDAS digital identity",
    video: "Attended video · scripted demo",
  }[method];
}
export const FACTORS = [
  ["geography", "Geography", 20],
  ["product", "Product & channel", 20],
  ["identity", "Fraud & identity", 15],
  ["screening", "PEP & screening", 15],
  ["business", "Business profile", 15],
  ["activity", "Expected activity", 15],
];
export const SCENARIOS = [
  {
    id: "clean",
    name: "A straightforward customer",
    person: "Alex Morgan",
    description:
      "Clear identity and screening. Eligible for a policy-based automatic decision.",
    expected: "Automatic approval",
    scores: [0, 1, 0, 0, 0, 1],
  },
  {
    id: "match",
    name: "A name that needs a closer look",
    person: "Sam Lee",
    description:
      "A similar name appears in a fictional screening list. Compare the evidence and resolve it.",
    expected: "Analyst review",
    scores: [0, 1, 0, 2, 0, 1],
  },
  {
    id: "missing",
    name: "One document short",
    person: "Jordan Taylor",
    description:
      "Source-of-funds evidence is missing. Request it and return to the customer journey.",
    expected: "Request information",
    scores: [0, 1, 0, 0, 0, 2],
  },
  {
    id: "high",
    name: "Enhanced due diligence",
    person: "Robin Chen",
    description:
      "A fictional PEP signal and higher expected volume require EDD and separate sign-off.",
    expected: "MLRO approval",
    scores: [1, 2, 0, 3, 0, 3],
  },
  {
    id: "outage",
    name: "A provider is unavailable",
    person: "Casey Rivera",
    description:
      "The identity service times out. Keep the case pending and retry safely.",
    expected: "Pending, then retry",
    scores: [0, 1, 0, 0, 0, 1],
  },
  {
    id: "merchant",
    name: "A merchant and its owners",
    person: "Harbor Goods Demo Ltd",
    description:
      "Explore company checks, indirect ownership and separate verification for owners and control persons.",
    expected: "Company & owner verification",
    scores: [0, 1, 0, 0, 1, 1],
  },
];
export const PERSONAS = {
  admin: { id: "demo-admin", role: "admin", label: "Morgan · Administrator" },
  reviewer: { id: "demo-analyst", role: "reviewer", label: "Jamie · Analyst" },
  approver: { id: "demo-mlro", role: "approver", label: "Avery · MLRO" },
  customer: {
    id: "demo-customer",
    role: "customer",
    label: "Fictional customer",
  },
};
const copy = (value) => structuredClone(value);
const days = (date, n) =>
  new Date(Date.parse(date) + n * 86400000).toISOString();
const ensure = (condition, message) => {
  if (!condition) throw new Error(message);
};
const text = (value, min = 10, max = 1500) => {
  ensure(
    typeof value === "string" &&
      value.trim().length >= min &&
      value.length <= max,
    `Enter a reason of ${min}–${max} characters.`,
  );
  return value.trim();
};
export function newPolicy(region, at) {
  return {
    id: `${region}-DEMO-1`,
    version: 1,
    region,
    status: "draft",
    createdAt: at,
    name: `${REGIONS[region]} payments · illustrative pack`,
    effectiveAt: at,
    counselReviewed: false,
    licence: region === "SG" ? "Payment institution · test" : "PI / EMI · test",
    product: "Payments and e-money",
    conditions: { customerTypes: ["person", "business"], region, mode: "test" },
    autoApprove: true,
    mediumThreshold: 1,
    highThreshold: 1.8,
    reviewDays: { Low: 1825, Medium: 730, High: 365 },
    weights: Object.fromEntries(
      FACTORS.map(([key, , weight]) => [key, weight]),
    ),
    rules: [
      {
        id: "DEMO-ID-01",
        title: "Identity result required",
        description:
          "A successful simulated identity check is required before approval.",
        source: "Product policy example; requires local counsel review.",
      },
      {
        id: "DEMO-SCR-01",
        title: "Resolve screening hits",
        description:
          "Unresolved hits block approval. A confirmed fictional sanctions match is prohibited.",
        source: "Product policy example; not a sanctions-law determination.",
      },
      {
        id: "DEMO-EDD-01",
        title: "Enhanced review",
        description: "High risk requires recorded EDD and a separate approver.",
        source: "Ellen workflow proposal; illustrative risk appetite.",
      },
      {
        id: "DEMO-REF-01",
        title: "Keep information current",
        description:
          "Refresh cadence and restrictions follow the versioned demonstration policy.",
        source: "Example cadence, not a statement of a legal deadline.",
      },
    ],
    disclaimer:
      "Illustrative, not counsel-reviewed. Not authorized for real customers.",
  };
}
export function initialLifecycle(at = new Date().toISOString()) {
  return {
    schemaVersion: 1,
    version: 0,
    mode: "test",
    clock: at,
    brand: { name: "Northstar Pay", color: "#6554c0" },
    policies: { LU: [newPolicy("LU", at)], SG: [newPolicy("SG", at)] },
    customers: [],
    events: [],
    notifications: [],
    webhooks: [],
  };
}
export function activePolicy(state, region) {
  const list = state.policies[region];
  return copy(
    [...list].reverse().find((p) => p.status === "approved") || list.at(-1),
  );
}
export function riskAssessment(c, policy) {
  const factors = FACTORS.map(([key, label], i) => ({
    key,
    label,
    score: c.scores[i],
    weight: policy.weights[key],
    contribution: (c.scores[i] * policy.weights[key]) / 100,
  }));
  const score =
    Math.round(factors.reduce((sum, f) => sum + f.contribution, 0) * 100) / 100;
  const tier =
    c.hit === "confirmed"
      ? "Prohibited"
      : c.scenario === "high" || score > policy.highThreshold
        ? "High"
        : score >= policy.mediumThreshold
          ? "Medium"
          : "Low";
  return {
    factors,
    score,
    tier,
    rulePack: policy.id,
    policyVersion: policy.version,
    hardRules:
      c.hit === "confirmed"
        ? ["DEMO-SCR-01: confirmed fictional sanctions match"]
        : c.scenario === "high"
          ? ["DEMO-EDD-01: fictional PEP requires enhanced review"]
          : [],
  };
}
export function publicCustomer(c, brand) {
  // Explicit allowlist: never send risk, hit details, review reasons or internal events.
  return {
    id: c.id,
    name: c.name,
    region: c.region,
    identityMethod: c.identityMethod,
    kind: c.kind,
    requestVersion: c.cycle,
    locale: c.locale || brand.locale || "en",
    brand,
    profile: c.profile,
    mode: "test",
    consent: c.consent,
    evidence: c.evidence.filter((e) => e.customerVisible),
    customerStatus:
      c.workflow === "awaiting_customer"
        ? "Ready to begin"
        : c.status === "Active"
          ? "Approved"
          : c.status === "Closed"
            ? "We will be in touch"
            : "Under review",
    step:
      c.workflow === "awaiting_customer"
        ? "onboarding"
        : c.workflow === "needs_information" && !c.suppressed
          ? "information"
          : c.workflow === "refresh_requested" && !c.suppressed
            ? "refresh"
            : "result",
    request: !c.suppressed ? c.request || null : null,
    submittedAt: c.submittedAt,
    completed: ![
      "awaiting_customer",
      "needs_information",
      "refresh_requested",
    ].includes(c.workflow),
    video:
      c.identityMethod === "video"
        ? {
            status: videoReady(c) ? "complete" : "waiting_for_operator",
            notice:
              "Scripted video rehearsal. No camera, microphone or recording is used.",
          }
        : null,
  };
}
export function lifecycleCommand(previous, command, actor, context = {}) {
  ensure(
    previous?.schemaVersion === 1 && previous.mode === "test",
    "Unsupported lifecycle state.",
  );
  ensure(actor?.id && actor?.role, "An actor is required.");
  const s = prepareOperations(copy(previous)),
    at =
      command.type === "operations.tick"
        ? new Date(
            Math.max(
              Date.parse(s.clock),
              Date.parse(command.until || context.now || s.clock),
            ),
          ).toISOString()
        : context.now || s.clock,
    uuid = context.id || (() => crypto.randomUUID());
  const is = (...roles) =>
    ensure(
      roles.includes(actor.role),
      "Your role does not permit this action.",
    );
  const event = (type, customerId, detail = {}) => {
    const e = {
      id: uuid(),
      type,
      customerId,
      actor:
        type === "automatic_decision"
          ? {
              id: "policy-engine",
              role: "system",
              label: "Deterministic demo engine",
            }
          : { ...actor },
      at,
      detail:
        type === "automatic_decision"
          ? { ...detail, initiatedBy: actor.id }
          : detail,
      mode: "test",
    };
    s.events.push(e);
    return e;
  };
  const webhook = (c, type) => {
    const item = {
      id: uuid(),
      type,
      customerId: c.id,
      at,
      mode: "test",
      status: "pending",
      attempts: 0,
      // Do not disclose screening or suspicious-review context to customer-facing channels.
      payload: {
        mode: "test",
        customer_id: c.id,
        status: c.suppressed ? "Under review" : c.status,
        decision:
          c.status === "Active"
            ? "approved"
            : c.status === "Closed"
              ? "not_approved"
              : "pending",
      },
    };
    s.webhooks.push(item);
  };
  const notify = (c, key, message, dueAt = at) => {
    const unique = `${c.id}:${c.cycle}:${key}`;
    if (s.notifications.some((n) => n.key === unique)) return;
    s.notifications.push({
      id: uuid(),
      key: unique,
      customerId: c.id,
      at,
      dueAt,
      channel: c.notificationChannel || "email",
      locale: c.locale || s.brand.locale || "en",
      attempts: 0,
      message: c.suppressed
        ? "Message suppressed during internal review."
        : message,
      status: c.suppressed ? "suppressed" : "queued",
      delivered: false,
      mode: "test",
    });
  };
  const decide = (c, result, reason, automatic = false) => {
    const policy = c.policy;
    c.status = result === "approved" ? "Active" : "Closed";
    c.workflow = "completed";
    c.request = null;
    if (result !== "approved") {
      c.closedAt = at;
      c.retention ||= { hold: false, periodDays: 1825 };
      c.retention.dueAt = days(at, c.retention.periodDays);
    }
    c.nextReview =
      result === "approved"
        ? days(at, policy.reviewDays[c.risk.tier] || 365)
        : null;
    c.limits =
      result === "approved"
        ? c.risk.tier === "High"
          ? "Reduced demo limits · enhanced monitoring"
          : "Standard demo limits"
        : "No account access";
    c.decisions.push({
      id: uuid(),
      result,
      reason,
      at,
      automatic,
      actor: automatic
        ? {
            id: "policy-engine",
            role: "system",
            label: "Deterministic demo engine",
          }
        : copy(actor),
      reviewer: c.reviewedBy || null,
      snapshot: {
        profile: copy(c.profile),
        identityMethod: c.identityMethod,
        risk: copy(c.risk),
        policy: copy(policy),
        evidence: copy(c.evidence),
        checks: copy(c.checks),
        ownership: copy(c.ownershipGraph || c.ownership || null),
        edd: copy(c.edd || null),
        video: copy(c.videoSessions || []),
      },
    });
    event(automatic ? "automatic_decision" : "decision_signed", c.id, {
      result,
      reason,
      policy: policy.id,
      policyVersion: policy.version,
    });
    webhook(c, "customer.decision");
  };
  const assess = (c) => {
    if (
      s.operations.providers.identity === "unavailable" ||
      s.operations.providers.screening === "unavailable" ||
      (c.kind === "business" &&
        s.operations.providers.registry === "unavailable")
    )
      c.providerDown = true;
    const ownership = analyzeOwnership(c.ownershipGraph);
    c.ownershipAssessment = ownership;
    c.risk = riskAssessment(c, c.policy);
    c.checks = [
      {
        id: "identity",
        title: identityLabel(c),
        status: c.providerDown
          ? "unavailable"
          : videoReady(c)
            ? "clear"
            : "needs_review",
        source: `Simulated ${identityLabel(c)} adapter`,
        evidenceIds:
          c.identityMethod === "video"
            ? c.evidence.filter((e) => e.kind === "video").map((e) => e.id)
            : ["id-" + c.id],
        reference: `DEMO-ID-${c.id.slice(0, 8)}`,
        checkedAt: at,
        rule: "DEMO-ID-01",
      },
      {
        id: "screening",
        title: "Sanctions, PEP & adverse media",
        status:
          c.hit === "open"
            ? "needs_review"
            : c.hit === "confirmed"
              ? "confirmed_match"
              : c.scenario === "high"
                ? "pep"
                : "clear",
        source: "Fictional screening dataset · not live lists",
        evidenceIds: ["screen-" + c.id],
        reference: `DEMO-SCR-${c.id.slice(0, 8)}`,
        checkedAt: at,
        rule: "DEMO-SCR-01",
      },
      {
        id: "funds",
        title: "Source of funds",
        status: c.gaps.length ? "missing" : "clear",
        source: "Synthetic evidence checklist",
        evidenceIds: c.evidence
          .filter((e) => e.kind === "funds")
          .map((e) => e.id),
        checkedAt: at,
        rule: "DEMO-EDD-01",
      },
    ];
    if (c.kind === "business")
      c.checks.push({
        id: "ownership",
        title: "Company & beneficial owners",
        status:
          ownership.valid && !ownership.pending?.length
            ? "clear"
            : "needs_review",
        source: "Mock registry + linked owner verification",
        evidenceIds: ["registry-" + c.id],
        checkedAt: at,
        rule: "DEMO-KYB-01",
      });
    event("checks_completed", c.id, {
      risk: copy(c.risk),
      checks: copy(c.checks),
      simulated: true,
    });
    if (c.hit === "confirmed")
      return decide(
        c,
        "rejected",
        "Confirmed match in the fictional demo dataset.",
        true,
      );
    c.status = c.suppressed ? "Frozen" : "Under review";
    c.workflow = "analyst_review";
    if (c.providerDown) c.workflow = "provider_pending";
    else if (!videoReady(c)) c.workflow = "video_pending";
    if (
      !c.suppressed &&
      !c.providerDown &&
      videoReady(c) &&
      !c.gaps.length &&
      ownership.valid &&
      !ownership.pending?.length &&
      !["open", "confirmed"].includes(c.hit) &&
      ["Low", "Medium"].includes(c.risk.tier) &&
      c.policy.status === "approved" &&
      c.policy.autoApprove &&
      !s.recovery?.approvalHold &&
      !c.manualRequired
    )
      decide(
        c,
        "approved",
        "All simulated checks clear; within the signed demonstration policy.",
        true,
      );
    else webhook(c, "customer.status_changed");
  };
  const c = command.customerId
    ? s.customers.find((x) => x.id === command.customerId)
    : null;
  if (command.customerId) ensure(c, "Customer not found.");
  if (c?.redactedAt)
    ensure(
      command.type === "privacy.hold",
      "This fictional working record was minimized and is read-only.",
    );
  if (
    ["customer.submit", "customer.supply", "customer.refresh"].includes(
      command.type,
    ) &&
    command.locale
  ) {
    ensure(
      ["en", "zh", "ms", "ta", "fr", "de"].includes(command.locale),
      "Unsupported portal language.",
    );
    c.locale = command.locale;
  }
  const analyst = () => {
    is("admin", "reviewer");
    ensure(
      !c.reviewerId || c.reviewerId === actor.id,
      "This case is assigned to another analyst.",
    );
    ensure(
      !["awaiting_customer", "completed"].includes(c.workflow),
      "This case is not open for investigation.",
    );
  };
  const reason = () => text(command.reason);
  switch (command.type) {
    case "brand.update":
      is("admin");
      s.brand = {
        name: text(command.name, 2, 60),
        color: /^#[0-9a-f]{6}$/i.test(command.color)
          ? command.color
          : "#6554c0",
        locale: ["en", "zh", "ms", "ta", "fr", "de"].includes(command.locale)
          ? command.locale
          : s.brand.locale || "en",
      };
      event("brand_updated", null, s.brand);
      break;
    case "policy.propose":
    case "policy.publish": {
      is("admin", "approver");
      ensure(REGIONS[command.region], "Choose Luxembourg or Singapore.");
      const list = s.policies[command.region],
        base = list.at(-1);
      const policy = copy(base);
      policy.version =
        base.status === "draft" ? base.version : base.version + 1;
      policy.id = `${command.region}-DEMO-${policy.version}`;
      policy.status = "approved";
      policy.autoApprove = command.autoApprove !== false;
      if (command.weights !== undefined) {
        const w = command.weights;
        ensure(
          w &&
            typeof w === "object" &&
            Object.keys(w).length === FACTORS.length &&
            FACTORS.every(
              ([key]) =>
                Number.isInteger(w[key]) && w[key] >= 0 && w[key] <= 100,
            ) &&
            FACTORS.reduce((total, [key]) => total + w[key], 0) === 100,
          "All six risk weights must be integers between 0 and 100 and total 100%.",
        );
        policy.weights = copy(w);
      }
      if (command.highThreshold !== undefined) {
        ensure(
          Number.isFinite(command.highThreshold) &&
            command.highThreshold >= 1 &&
            command.highThreshold <= 3,
          "High threshold must be between 1 and 3.",
        );
        policy.highThreshold = command.highThreshold;
      }
      if (command.reviewDays !== undefined) {
        ensure(
          Number.isInteger(command.reviewDays) &&
            command.reviewDays >= 30 &&
            command.reviewDays <= 1825,
          "Review cadence must be 30–1825 days.",
        );
        policy.reviewDays = {
          Low: command.reviewDays,
          Medium: Math.min(730, command.reviewDays),
          High: Math.min(365, command.reviewDays),
        };
      }
      if (command.type === "policy.propose") {
        ensure(s.proposals.length < 100, "Policy proposal limit reached.");
        const proposal = {
          id: uuid(),
          region: command.region,
          title: "Proposed policy configuration",
          description:
            "Review the illustrative weights, approval setting and cadence before activation.",
          changes: {
            weights: policy.weights,
            highThreshold: policy.highThreshold,
            reviewDays: policy.reviewDays,
            autoApprove: policy.autoApprove,
          },
          rule: "DEMO-POL-01",
          proposedBy: copy(actor),
          proposedAt: at,
          effectiveAt: at,
          status: "awaiting_expert",
          reason: reason(),
          mode: "manual policy proposal",
        };
        s.proposals.unshift(proposal);
        event("rule_change_proposed", null, {
          proposalId: proposal.id,
          region: proposal.region,
          changes: copy(proposal.changes),
          reason: proposal.reason,
        });
        break;
      }
      ensure(
        base.status === "draft",
        "Changes to a signed policy require a proposal and independent review. Use policy.propose.",
      );
      policy.signedBy = copy(actor);
      policy.signedAt = at;
      policy.effectiveAt = at;
      policy.reason = reason();
      if (base.status === "draft") list[list.length - 1] = policy;
      else list.push(policy);
      event("policy_signed", null, {
        region: command.region,
        version: policy.version,
        reason: policy.reason,
        impactedCustomerIds: s.customers
          .filter(
            (x) =>
              x.region === command.region &&
              x.policy.version !== policy.version &&
              x.status !== "Closed",
          )
          .map((x) => x.id),
      });
      break;
    }
    case "customer.create": {
      is("admin", "reviewer", "api");
      ensure(
        s.customers.length < 100,
        "This test workspace supports 100 customers.",
      );
      const scenario = SCENARIOS.find((x) => x.id === command.scenario);
      ensure(
        scenario && REGIONS[command.region],
        "Choose a valid fictional scenario and jurisdiction.",
      );
      const cid = uuid();
      const policy = activePolicy(s, command.region);
      const method =
        command.identityMethod ||
        (command.region === "SG" ? "myinfo" : "document_liveness");
      ensure(
        (command.region === "SG"
          ? ["myinfo", "document_liveness"]
          : ["eidas", "document_liveness", "video"]
        ).includes(method),
        "Choose a supported identity method for this jurisdiction.",
      );
      const customer = {
        id: cid,
        createdAt: at,
        region: command.region,
        identityMethod: method,
        scenario: scenario.id,
        name: scenario.person,
        kind: scenario.id === "merchant" ? "business" : "person",
        policy,
        ownershipGraph: scenario.id === "merchant" ? exampleOwnership() : null,
        locale: ["en", "zh", "ms", "ta", "fr", "de"].includes(command.locale)
          ? command.locale
          : s.brand.locale || "en",
        status: "Pending",
        workflow: "awaiting_customer",
        consent: false,
        scores: [...scenario.scores],
        hit: scenario.id === "match" ? "open" : "clear",
        providerDown: scenario.id === "outage",
        gaps: scenario.id === "missing" ? ["Source-of-funds statement"] : [],
        profile: {
          residence: REGIONS[command.region],
          occupation:
            scenario.id === "high"
              ? "Public office · fictional"
              : "Product designer · fictional",
          purpose: "Everyday payments",
          volume:
            scenario.id === "high"
              ? "25,000 per month · synthetic"
              : "1,500 per month · synthetic",
          birthDate: "1991-04-12",
          email: "customer@example.test",
        },
        ownership:
          scenario.id === "merchant"
            ? [
                {
                  name: "Demo Holdings Ltd",
                  share: 60,
                  owner: "Taylor Demo",
                  indirectShare: 36,
                  calculation: "60% × 60% = 36%",
                  verified: true,
                },
                {
                  name: "Riley Demo",
                  share: 40,
                  indirectShare: 40,
                  calculation: "Direct 40%",
                  verified: true,
                },
                {
                  name: "Casey Demo",
                  share: 40,
                  indirectShare: 24,
                  calculation: "60% × 40% = 24%",
                  verified: true,
                },
              ]
            : [],
        evidence: [],
        checks: [],
        decisions: [],
        cycle: 0,
        suppressed: false,
        limits: "Not activated",
        nextReview: null,
      };
      s.customers.unshift(customer);
      event("session_created", cid, {
        scenario: scenario.id,
        region: command.region,
        policy: policy.id,
      });
      break;
    }
    case "customer.submit": {
      is("customer");
      ensure(
        c.workflow === "awaiting_customer",
        "This onboarding session was already submitted.",
      );
      ensure(
        command.consent === true,
        "Confirm the demonstration consent to continue.",
      );
      c.consent = true;
      if (c.identityMethod === "video") {
        ensure(
          command.videoConsent === true,
          "Confirm the scripted video demonstration consent.",
        );
        c.videoConsentAt = at;
        c.videoSessions = [];
        c.manualRequired = true;
      }
      c.submittedAt = at;
      if (
        [
          "identity",
          "screening",
          ...(c.kind === "business" ? ["registry"] : []),
        ].some((k) => s.operations.providers[k] === "unavailable")
      )
        c.providerDown = true;
      c.providerAttempts = [
        {
          at,
          status: c.providerDown ? "timeout" : "success",
          attempt: 1,
          mode: "mock",
        },
      ];
      if (c.providerDown)
        c.providerRetryAt = new Date(Date.parse(at) + 300000).toISOString();
      c.evidence = [
        {
          id: "id-" + c.id,
          title: `Synthetic ${identityLabel(c)} receipt`,
          kind: "identity",
          source: "Demo fixture",
          receivedAt: at,
          customerVisible: true,
          content: `${c.name} · DOB 1991-04-12 · fictional specimen. No authentic document or biometric data.`,
          mode: "test",
        },
        {
          id: "screen-" + c.id,
          title: "Fictional screening evidence",
          kind: "screening",
          source: "Demo screening adapter",
          receivedAt: at,
          customerVisible: false,
          content:
            c.hit === "open"
              ? "Applicant: Sam Lee, born 1991-04-12. Fictional list record: Samuel Lee, born 1962-09-08, different country. Similar name; mismatched date of birth and geography. Analyst resolution required."
              : c.scenario === "high"
                ? "Fictional PEP record; no sanctions match. Enhanced due diligence required by demo policy."
                : "No match in the small fictional demonstration dataset. This is not a real screening result.",
          mode: "test",
        },
      ];
      if (c.identityMethod === "video")
        c.evidence = c.evidence.filter((e) => e.kind !== "identity");
      if (!c.gaps.length)
        c.evidence.push({
          id: "funds-" + c.id,
          title: "Synthetic source-of-funds statement",
          kind: "funds",
          source: "Demo fixture",
          receivedAt: at,
          customerVisible: true,
          content:
            "Fictional salary and savings statement. Expected activity is supplied for demonstration only.",
          mode: "test",
        });
      if (c.kind === "business")
        c.evidence.push({
          id: "registry-" + c.id,
          title: "Synthetic company registry extract",
          kind: "ownership",
          source: "Demo fixture",
          receivedAt: at,
          customerVisible: true,
          content:
            "Harbor Goods Demo Ltd. Fictional directors and ownership chain. No registry was queried.",
          mode: "test",
        });
      event("customer_consented_and_submitted", c.id, {
        noticeVersion: "demo-privacy-v1",
        evidenceIds: c.evidence.map((e) => e.id),
      });
      assess(c);
      break;
    }
    case "case.assign":
      is("admin", "reviewer");
      ensure(
        typeof command.reviewerId === "string" &&
          typeof command.approverId === "string" &&
          command.reviewerId !== command.approverId,
        "Choose different analyst and approver accounts.",
      );
      if (actor.role === "reviewer") {
        ensure(
          command.reviewerId === actor.id,
          "Analysts may assign only themselves.",
        );
        ensure(
          !c.reviewerId || c.reviewerId === actor.id,
          "Ask an administrator to reassign another analyst’s case.",
        );
      }
      ensure(
        c.workflow !== "awaiting_approval",
        "Return the case to investigation before reassigning.",
      );
      c.reviewerId = command.reviewerId;
      c.approverId = command.approverId;
      event("case_assigned", c.id, {
        reviewerId: c.reviewerId,
        approverId: c.approverId,
      });
      break;
    case "hit.resolve":
      analyst();
      ensure(c.hit === "open", "There is no unresolved screening match.");
      ensure(
        ["false_positive", "confirmed"].includes(command.resolution),
        "Choose a screening resolution.",
      );
      c.hit = command.resolution;
      c.manualRequired = true;
      if (c.hit === "false_positive") c.scores[3] = 0;
      event("screening_resolved", c.id, {
        resolution: c.hit,
        reason: reason(),
        evidenceId: "screen-" + c.id,
      });
      assess(c);
      break;
    case "provider.retry":
      analyst();
      ensure(c.providerDown, "There is no pending provider check.");
      c.providerDown = false;
      event("provider_retried", c.id, { simulated: true });
      assess(c);
      break;
    case "information.request":
      analyst();
      ensure(
        !c.suppressed,
        "Customer requests are suppressed during confidential review.",
      );
      c.request = "Please provide the demonstration source-of-funds statement.";
      c.workflow = "needs_information";
      c.manualRequired = true;
      if (!c.gaps.length) c.gaps = ["Source-of-funds statement"];
      event("information_requested", c.id, { internalReason: reason() });
      notify(c, "information-" + s.events.length, c.request);
      break;
    case "customer.supply":
      is("customer");
      ensure(
        c.workflow === "needs_information" && !c.suppressed,
        "No customer information is currently requested.",
      );
      c.evidence.push({
        id: uuid(),
        title: "Supplemental synthetic funds statement",
        kind: "funds",
        source: "Demo customer",
        receivedAt: at,
        customerVisible: true,
        content:
          "Fictional supplemental evidence supplied in response to a request. No real document uploaded.",
        mode: "test",
      });
      c.gaps = [];
      c.request = null;
      c.reviewedBy = null;
      event("customer_supplied_evidence", c.id);
      assess(c);
      break;
    case "review.draft":
      analyst();
      ensure(
        c.workflow !== "awaiting_approval",
        "Return the case to the analyst before changing review notes.",
      );
      c.draft = {
        reason: reason(),
        edd: command.edd === true,
        actor: copy(actor),
        at,
      };
      event("review_draft_saved", c.id, {
        reason: c.draft.reason,
        edd: c.draft.edd,
      });
      break;
    case "review.complete":
      analyst();
      ensure(
        analyzeOwnership(c.ownershipGraph).valid &&
          !analyzeOwnership(c.ownershipGraph).pending?.length,
        "Resolve ownership gaps and complete every required owner/director check first.",
      );
      ensure(
        c.workflow === "analyst_review",
        "Complete the outstanding customer or provider step before finalizing review.",
      );
      ensure(
        !c.providerDown && videoReady(c) && !c.gaps.length && c.hit !== "open",
        "Resolve provider errors, screening matches and missing evidence first.",
      );
      ensure(
        c.reviewerId === actor.id && c.approverId && c.approverId !== actor.id,
        "Assign yourself as analyst and a different approver first.",
      );
      ensure(
        c.risk.tier !== "Prohibited",
        "A prohibited customer cannot be approved.",
      );
      if (c.risk.tier === "High") {
        ensure(
          command.edd === true,
          "Record enhanced due diligence before completing a high-risk review.",
        );
        c.edd = {
          completed: true,
          reason: reason(),
          evidenceIds: c.evidence.map((e) => e.id),
          actor: copy(actor),
          at,
        };
      }
      c.reviewedBy = copy(actor);
      c.reviewNote = reason();
      c.workflow = "awaiting_approval";
      event("review_completed", c.id, {
        reason: c.reviewNote,
        edd: c.edd || null,
      });
      break;
    case "decision.approve":
    case "decision.reject":
      is("admin", "approver");
      ensure(
        c.workflow === "awaiting_approval",
        "A completed analyst review is required.",
      );
      ensure(
        c.approverId === actor.id && c.reviewedBy?.id !== actor.id,
        "Only the assigned separate approver may sign off.",
      );
      ensure(
        !c.providerDown &&
          videoReady(c) &&
          !c.gaps.length &&
          !["open", "confirmed"].includes(c.hit),
        "Unresolved checks block a decision.",
      );
      if (command.type === "decision.approve") {
        ensure(!c.suppressed, "Clear the confidential hold before approval.");
        const ownership = analyzeOwnership(c.ownershipGraph);
        ensure(
          ownership.valid && !ownership.pending?.length,
          "Complete required owner checks before approval.",
        );
      }
      decide(
        c,
        command.type === "decision.approve" ? "approved" : "rejected",
        reason(),
      );
      break;
    case "review.return":
      is("admin", "approver");
      ensure(
        c.workflow === "awaiting_approval" && c.approverId === actor.id,
        "Only the assigned approver may return this review.",
      );
      c.workflow = "analyst_review";
      c.reviewedBy = null;
      event("review_returned", c.id, { reason: reason() });
      break;
    case "monitor.trigger": {
      is("admin", "reviewer", "api");
      ensure(
        c.status !== "Pending" && c.status !== "Closed",
        "Activate this customer before triggering monitoring.",
      );
      ensure(
        c.workflow === "completed",
        "Finish the current review before starting another.",
      );
      ensure(
        ["screening", "profile", "expiry", "scheduled", "policy"].includes(
          command.trigger,
        ),
        "Choose a supported monitoring event.",
      );
      c.cycle++;
      c.reviewedBy = null;
      c.edd = null;
      c.manualRequired = true;
      c.policy = activePolicy(s, c.region);
      event("monitoring_triggered", c.id, {
        trigger: command.trigger,
        cycle: c.cycle,
        reason: command.reason || "Demonstration monitoring event",
        policy: c.policy.id,
      });
      if (command.trigger === "scheduled") {
        c.manualRequired = false;
        assess(c);
        break;
      }
      c.status = "Under review";
      c.workflow = "analyst_review";
      if (command.trigger === "screening") {
        c.hit = "open";
        c.status = "Frozen";
        c.suppressed = true;
        c.limits = "No movement · demo restriction";
        for (const n of s.notifications.filter(
          (n) => n.customerId === c.id && n.status === "queued",
        )) {
          n.status = "suppressed";
          n.message = "Message suppressed during internal review.";
        }
        c.evidence.push({
          id: uuid(),
          title: "New fictional monitoring match",
          kind: "screening",
          source: "Simulated monitoring feed",
          receivedAt: at,
          customerVisible: false,
          content:
            "New synthetic name match. Compare with existing identity evidence before resolving. No live list was queried.",
          mode: "test",
        });
      } else if (["profile", "expiry"].includes(command.trigger)) {
        c.workflow = "refresh_requested";
        c.request = "Please confirm or update your demonstration details.";
        c.refreshDue = days(at, command.trigger === "expiry" ? 0 : 30);
        c.nextReview = c.refreshDue;
        if (command.trigger === "expiry") {
          c.status = "Limited";
          c.limits = "Receive / withdraw own funds only · demo restriction";
        }
        notify(c, "refresh-start", c.request);
      }
      c.risk = riskAssessment(c, c.policy);
      if (command.trigger === "screening") {
        const check = c.checks.find((x) => x.id === "screening");
        if (check) {
          check.status = "needs_review";
          check.checkedAt = at;
          check.evidenceIds.push(c.evidence.at(-1).id);
        }
      }
      webhook(c, "customer.status_changed");
      break;
    }
    case "customer.refresh":
      is("customer");
      ensure(
        c.workflow === "refresh_requested" && !c.suppressed,
        "No customer refresh is requested.",
      );
      ensure(
        command.consent === true,
        "Confirm the demonstration consent to continue.",
      );
      c.refreshDue = null;
      c.request = null;
      c.manualRequired = false;
      event("customer_refreshed", c.id, { consent: true, simulated: true });
      assess(c);
      break;
    case "confidential.clear":
      is("admin", "approver");
      ensure(
        c.suppressed && c.hit !== "open",
        "Resolve the screening match first.",
      );
      c.suppressed = false;
      if (c.status === "Frozen") c.status = "Under review";
      event("confidential_review_cleared", c.id, { reason: reason() });
      webhook(c, "customer.status_changed");
      break;
    case "clock.advance": {
      is("admin");
      ensure(
        Number.isInteger(command.days) &&
          command.days > 0 &&
          command.days <= 90,
        "Advance the demo clock by 1–90 days.",
      );
      s.clock = days(s.clock, command.days);
      event("demo_clock_advanced", null, { from: previous.clock, to: s.clock });
      for (const item of s.customers) {
        if (!item.refreshDue || item.workflow !== "refresh_requested") continue;
        const remaining =
          (Date.parse(item.refreshDue) - Date.parse(s.clock)) / 86400000;
        for (const [day, label] of [
          [30, "Refresh reminder"],
          [14, "Reminder"],
          [7, "Final reminder"],
          [0, "Refresh overdue"],
          [-30, "Internal escalation"],
        ]) {
          if (remaining <= day)
            notify(
              item,
              "refresh-day-" + day,
              `${label}: please return to your secure customer portal.`,
              days(item.refreshDue, -day),
            );
        }
        const status =
          remaining <= -30
            ? "Frozen"
            : remaining <= 0
              ? "Limited"
              : "Under review";
        if (status !== item.status) {
          item.status = status;
          item.limits =
            status === "Frozen"
              ? "No movement · demo restriction"
              : "Receive / withdraw own funds only · demo restriction";
          webhook(item, "customer.status_changed");
          event("refresh_restriction_changed", item.id, {
            status,
            simulatedAt: s.clock,
          });
        }
      }
      break;
    }
    case "notification.preview": {
      is("admin", "reviewer");
      const n = s.notifications.find((n) => n.id === command.notificationId);
      ensure(n, "Notification not found.");
      ensure(n.status !== "suppressed", "This notification is suppressed.");
      n.status = "previewed";
      event("notification_previewed", n.customerId, {
        notificationId: n.id,
        sent: false,
      });
      break;
    }
    case "webhook.test": {
      is("admin");
      const w = s.webhooks.find((w) => w.id === command.webhookId);
      ensure(w, "Webhook not found.");
      w.attempts++;
      w.status = command.fail === true ? "retry_pending" : "test_received";
      w.lastAttemptAt = at;
      event("webhook_tested", w.customerId, {
        webhookId: w.id,
        status: w.status,
        idempotencyKey: w.id,
        externalDelivery: false,
      });
      break;
    }
    default:
      if (
        !applyOperations(s, command, actor, {
          is,
          ensure,
          text,
          event,
          at,
          uuid,
          assess,
          notify,
          webhook,
          c,
        })
      )
        throw new Error("Unknown lifecycle action.");
  }
  s.version++;
  return s;
}
