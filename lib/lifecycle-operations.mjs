import { analyzeOwnership } from "./ownership.mjs";
import { caseMemo } from "./case-assistant.mjs";
export const CHANGE_FIXTURES = [
  {
    id: "refresh30",
    title: "Synthetic bulletin: shorter customer refresh",
    description:
      "Rehearse a policy change to a 30-day review cadence. This bulletin is fictional, not a new law.",
    changes: { reviewDays: { Low: 30, Medium: 30, High: 30 } },
    rule: "DEMO-REF-01",
  },
  {
    id: "manual",
    title: "Synthetic bulletin: temporary manual approval",
    description:
      "Disable straight-through approval while compliance reviews a product change.",
    changes: { autoApprove: false },
    rule: "DEMO-EDD-01",
  },
  {
    id: "risk",
    title: "Synthetic bulletin: tighter product risk appetite",
    description:
      "Lower the illustrative high-risk threshold to 1.2. Hard rules still apply.",
    changes: { highThreshold: 1.2 },
    rule: "DEMO-EDD-01",
  },
];
export function prepareOperations(s) {
  s.operations ||= {
    automatic: false,
    providers: {
      identity: "healthy",
      screening: "healthy",
      registry: "healthy",
    },
    deliveryFault: "none",
    lastTick: null,
    runs: [],
  };
  s.proposals ||= [];
  s.monitoringFeed ||= [];
  s.privacyRequests ||= [];
  s.mockInbox ||= [];
  for (const c of s.customers) {
    c.memos ||= [];
    c.providerAttempts ||= [];
    c.retention ||= { hold: false, periodDays: 1825, dueAt: null };
  }
  return s;
}
const plus = (at, days) =>
  new Date(Date.parse(at) + days * 86400000).toISOString();
export function operationsImpact(s, proposal) {
  return s.customers
    .filter((c) => c.region === proposal.region && c.status !== "Closed")
    .map((c) => ({
      id: c.id,
      name: c.name,
      previousPolicy: c.policy.id,
      previousTier: c.risk?.tier || "unassessed",
      nextTier:
        c.risk?.tier === "Prohibited" || c.scenario === "high"
          ? c.risk?.tier || "High"
          : c.risk
            ? c.risk.factors.reduce(
                (n, f) =>
                  n +
                  (f.score * (proposal.changes.weights?.[f.key] ?? f.weight)) /
                    100,
                0,
              ) > (proposal.changes.highThreshold ?? c.policy.highThreshold)
              ? "High"
              : c.risk.score >= c.policy.mediumThreshold
                ? "Medium"
                : "Low"
            : "unassessed",
      requiresReview: true,
    }));
}
export function applyOperations(s, cmd, actor, h) {
  const { is, ensure, text, event, at, uuid, assess, notify, webhook, c } = h;
  const reason = () => text(cmd.reason);
  function activate(p) {
    const list = s.policies[p.region],
      base = list.at(-1),
      version = base.status === "draft" ? base.version : base.version + 1;
    const policy = {
      ...structuredClone(base),
      ...structuredClone(p.changes),
      id: `${p.region}-DEMO-${version}`,
      version,
      status: "approved",
      signedBy: p.approvedBy,
      signedAt: p.approvedAt,
      effectiveAt: p.effectiveAt,
      proposalId: p.id,
      reason: p.reason,
    };
    if (base.status === "draft") list[list.length - 1] = policy;
    else list.push(policy);
    p.status = "active";
    p.activatedAt = at;
    p.policyId = policy.id;
    p.impact = operationsImpact(s, p);
    event("rule_pack_activated", null, {
      proposalId: p.id,
      policy: policy.id,
      affectedCustomers: p.impact.map((x) => x.id),
      simulated: true,
    });
  }
  function refresh(item, due) {
    item.cycle++;
    item.workflow = "refresh_requested";
    item.status = "Under review";
    item.reviewedBy = null;
    item.refreshDue = due;
    item.request = "Please confirm or update your demonstration details.";
    notify(item, "refresh-start", item.request);
    event("scheduled_refresh_opened", item.id, {
      dueAt: due,
      rule: "DEMO-REF-01",
    });
    webhook(item, "customer.status_changed");
  }
  switch (cmd.type) {
    case "operations.configure":
      is("admin");
      if (cmd.automatic !== undefined)
        s.operations.automatic = cmd.automatic === true;
      if (cmd.deliveryFault !== undefined) {
        ensure(
          ["none", "once", "always", "bounce"].includes(cmd.deliveryFault),
          "Choose a supported delivery fault.",
        );
        s.operations.deliveryFault = cmd.deliveryFault;
      }
      if (cmd.provider) {
        ensure(
          ["identity", "screening", "registry"].includes(cmd.provider) &&
            ["healthy", "unavailable"].includes(cmd.health),
          "Choose a supported mock provider state.",
        );
        s.operations.providers[cmd.provider] = cmd.health;
      }
      event("operations_configured", null, {
        automatic: s.operations.automatic,
        providers: s.operations.providers,
        deliveryFault: s.operations.deliveryFault,
      });
      return true;
    case "operations.tick": {
      is("admin", "system");
      const requested = cmd.until || at;
      ensure(
        Number.isFinite(Date.parse(requested)),
        "Invalid processing time.",
      );
      const time = new Date(
        Math.max(Date.parse(s.clock), Date.parse(requested)),
      ).toISOString();
      s.clock = time;
      const before = s.events.length;
      for (const p of s.proposals.filter(
        (p) => p.status === "scheduled" && p.effectiveAt <= time,
      ))
        activate(p);
      for (const item of s.customers) {
        if (
          item.status === "Active" &&
          item.workflow === "completed" &&
          item.nextReview
        ) {
          const lead = item.risk?.tier === "High" ? 60 : 30;
          if (Date.parse(item.nextReview) - Date.parse(time) <= lead * 86400000)
            refresh(item, item.nextReview);
        }
        if (
          item.workflow === "provider_pending" &&
          (!item.providerRetryAt || item.providerRetryAt <= time)
        ) {
          const attempts = item.providerAttempts.length;
          if (attempts < 3) {
            const healthy = [
              "identity",
              "screening",
              ...(item.kind === "business" ? ["registry"] : []),
            ].every((k) => s.operations.providers[k] === "healthy");
            item.providerAttempts.push({
              at: time,
              status: healthy ? "success" : "timeout",
              attempt: attempts + 1,
              mode: "mock",
            });
            item.providerRetryAt = plus(
              time,
              (5 * Math.pow(2, attempts)) / 1440,
            );
            if (healthy) {
              item.providerDown = false;
              assess(item);
              event("provider_retry_succeeded", item.id, {
                attempt: attempts + 1,
                mode: "mock",
              });
            } else {
              event("provider_retry_failed", item.id, {
                attempt: attempts + 1,
                nextAttemptAt: item.providerRetryAt,
              });
              if (attempts + 1 === 3) {
                item.providerDeadLetter = true;
                event("provider_dead_lettered", item.id, { attempts: 3 });
              }
            }
          }
        }
        if (item.workflow !== "refresh_requested" || !item.refreshDue) continue;
        const remaining =
          (Date.parse(item.refreshDue) - Date.parse(time)) / 86400000;
        for (const [day, label] of [
          [30, "Refresh reminder"],
          [14, "Reminder"],
          [7, "Final reminder"],
          [0, "Refresh overdue"],
          [-30, "Internal escalation"],
        ])
          if (remaining <= day)
            notify(
              item,
              "refresh-day-" + day,
              `${label}: please return to your secure customer portal.`,
              plus(item.refreshDue, -day),
            );
        const status =
          remaining <= -30
            ? "Frozen"
            : remaining <= 0
              ? "Limited"
              : "Under review";
        if (item.status !== status) {
          item.status = status;
          item.limits =
            status === "Frozen"
              ? "No movement · demo restriction"
              : status === "Limited"
                ? "Receive / withdraw own funds only · demo restriction"
                : "Existing demo limits during review";
          event("scheduled_restriction_changed", item.id, { status });
          webhook(item, "customer.status_changed");
        }
      }
      s.operations.lastTick = time;
      s.operations.runs.unshift({
        id: uuid(),
        at: time,
        changes: s.events.length - before,
        actor: actor.label,
      });
      s.operations.runs = s.operations.runs.slice(0, 30);
      // A heartbeat is kept separately; only meaningful work enters the case audit.
      return true;
    }
    case "delivery.requeue": {
      is("admin");
      const item =
        cmd.kind === "webhook"
          ? s.webhooks.find((x) => x.id === cmd.itemId)
          : s.notifications.find((x) => x.id === cmd.itemId);
      ensure(item, "Delivery not found.");
      ensure(
        ["dead_letter", "bounced", "retry_pending"].includes(item.status),
        "Only failed deliveries can be requeued.",
      );
      item.status = cmd.kind === "webhook" ? "pending" : "queued";
      item.attempts = 0;
      item.retryAt = at;
      event("delivery_requeued", item.customerId, {
        itemId: item.id,
        reason: reason(),
      });
      return true;
    }
    case "customer.channel":
      is("admin", "reviewer");
      ensure(
        c && ["email", "sms", "push"].includes(cmd.channel),
        "Choose a supported mock channel.",
      );
      c.notificationChannel = cmd.channel;
      event("notification_channel_changed", c.id, {
        channel: cmd.channel,
        simulated: true,
      });
      return true;
    case "provider.requeue":
      is("admin", "reviewer");
      ensure(
        c?.workflow === "provider_pending",
        "This case has no pending provider work.",
      );
      c.providerAttempts = [];
      c.providerRetryAt = at;
      c.providerDeadLetter = false;
      event("provider_requeued", c.id, { reason: reason() });
      return true;
    case "rules.propose": {
      is("admin", "reviewer");
      ensure(["LU", "SG"].includes(cmd.region), "Choose a jurisdiction.");
      const fixture = CHANGE_FIXTURES.find((f) => f.id === cmd.fixture);
      ensure(fixture, "Choose a synthetic change bulletin.");
      ensure(s.proposals.length < 100, "Policy proposal limit reached.");
      const effective = cmd.effectiveAt || at;
      ensure(
        Number.isFinite(Date.parse(effective)),
        "Choose a valid effective date.",
      );
      const p = {
        id: uuid(),
        region: cmd.region,
        title: fixture.title,
        description: fixture.description,
        changes: structuredClone(fixture.changes),
        rule: fixture.rule,
        proposedBy: structuredClone(actor),
        proposedAt: at,
        effectiveAt: new Date(effective).toISOString(),
        status: "awaiting_expert",
        reason: reason(),
        mode: "synthetic bulletin",
      };
      p.impact = operationsImpact(s, p);
      s.proposals.unshift(p);
      event("rule_change_proposed", null, {
        proposalId: p.id,
        rule: p.rule,
        region: p.region,
        reason: p.reason,
      });
      return true;
    }
    case "rules.approve":
    case "rules.reject": {
      is("admin", "approver");
      const p = s.proposals.find((p) => p.id === cmd.proposalId);
      ensure(
        p?.status === "awaiting_expert",
        "This proposal is not awaiting expert review.",
      );
      ensure(
        p.proposedBy.id !== actor.id,
        "A different authorized person must review this rule change.",
      );
      p.reviewReason = reason();
      p.approvedBy = structuredClone(actor);
      p.approvedAt = at;
      p.status = cmd.type === "rules.approve" ? "scheduled" : "rejected";
      event("rule_change_reviewed", null, {
        proposalId: p.id,
        outcome: p.status,
        reason: p.reviewReason,
      });
      if (p.status === "scheduled" && p.effectiveAt <= s.clock) activate(p);
      return true;
    }
    case "recovery.record":
      is("admin");
      ensure(
        ["created", "verified", "deleted"].includes(cmd.action),
        "Unsupported recovery action.",
      );
      event("recovery_snapshot_" + cmd.action, null, {
        backupId: cmd.backupId,
        sha256: cmd.hash,
        isolated: true,
      });
      return true;
    case "memo.generate":
      is("admin", "reviewer", "approver");
      ensure(
        c && c.checks.length,
        "Complete customer submission before creating a memo.",
      );
      ensure(c.memos.length < 20, "This case has reached its memo limit.");
      const memo = {
        id: uuid(),
        ...caseMemo(c, at),
        actor: structuredClone(actor),
      };
      c.memos.push(memo);
      event("case_memo_generated", c.id, {
        memoId: memo.id,
        citations: memo.citations,
        mode: memo.mode,
      });
      return true;
    case "feed.ingest": {
      is("admin", "reviewer", "api");
      ensure(
        c && c.status !== "Closed" && c.status !== "Pending",
        "Select an onboarded test customer.",
      );
      ensure(
        [
          "transaction_spike",
          "device_change",
          "ownership_change",
          "screening",
          "profile_change",
        ].includes(cmd.signal),
        "Unsupported monitoring signal.",
      );
      const externalId = cmd.eventId || uuid();
      ensure(
        typeof externalId === "string" && externalId.length <= 100,
        "Use an event ID of at most 100 characters.",
      );
      if (s.monitoringFeed.some((e) => e.externalId === externalId))
        return true;
      const signal = {
        id: uuid(),
        externalId,
        customerId: c.id,
        type: cmd.signal,
        at,
        mode: "mock feed",
      };
      s.monitoringFeed.unshift(signal);
      c.cycle++;
      c.manualRequired = true;
      c.reviewedBy = null;
      c.edd = null;
      c.status = "Under review";
      c.workflow = "analyst_review";
      if (cmd.signal === "screening") {
        c.hit = "open";
        c.status = "Frozen";
        c.suppressed = true;
        for (const n of s.notifications.filter(
          (n) => n.customerId === c.id && !n.delivered,
        )) {
          n.status = "suppressed";
          n.message = "Message suppressed during internal review.";
        }
      } else if (cmd.signal === "profile_change") {
        c.workflow = "refresh_requested";
        c.refreshDue = plus(at, 30);
        c.request = "Please confirm or update your demonstration details.";
        notify(c, "refresh-start", c.request);
      } else if (cmd.signal === "ownership_change" && c.ownershipGraph) {
        for (const p of c.ownershipGraph.parties.filter(
          (p) => p.kind === "person",
        ))
          p.status = "pending";
      } else {
        c.scores[5] = 3;
        c.scores[2] = cmd.signal === "device_change" ? 2 : c.scores[2];
      }
      c.evidence.push({
        id: uuid(),
        title: "Synthetic monitoring signal",
        kind: "monitoring",
        source: "Mock event feed",
        content: `Fictional ${cmd.signal.replaceAll("_", " ")} event. Source event ID: ${externalId}. No real transaction or device was observed.`,
        receivedAt: at,
        customerVisible: false,
        mode: "test",
      });
      event("monitoring_signal_received", c.id, signal);
      if (c.workflow !== "refresh_requested") assess(c);
      else webhook(c, "customer.status_changed");
      return true;
    }
    case "ownership.update": {
      is("admin", "reviewer");
      ensure(
        c?.ownershipGraph &&
          c.workflow !== "awaiting_customer" &&
          c.workflow !== "completed",
        "Open this business case for review before editing ownership.",
      );
      ensure(
        !c.reviewerId || c.reviewerId === actor.id,
        "This case is assigned to another analyst.",
      );
      const graph = structuredClone(c.ownershipGraph),
        edge = graph.edges.find((e) => e.id === cmd.edgeId);
      ensure(edge, "Ownership edge not found.");
      edge.percent = Number(cmd.percent);
      analyzeOwnership(graph);
      c.ownershipGraph = graph;
      c.manualRequired = true;
      c.reviewedBy = null;
      c.edd = null;
      event("ownership_updated", c.id, {
        edgeId: edge.id,
        percent: edge.percent,
        reason: reason(),
      });
      assess(c);
      return true;
    }
    case "owner.submit": {
      is("customer");
      ensure(
        c?.ownershipGraph &&
          !c.suppressed &&
          c.workflow !== "awaiting_customer" &&
          c.status !== "Closed",
        "The owner journey is not available.",
      );
      const person = analyzeOwnership(c.ownershipGraph).owners.find(
        (p) => p.id === cmd.ownerId && p.required,
      );
      ensure(
        person && person.status !== "verified",
        "This owner is already verified or not required.",
      );
      ensure(cmd.consent === true, "Demonstration consent is required.");
      const p = c.ownershipGraph.parties.find((p) => p.id === person.id);
      p.status = "verified";
      p.verifiedAt = at;
      p.source = "Simulated identity and screening adapters";
      c.evidence.push({
        id: uuid(),
        ownerId: p.id,
        title: `Synthetic owner check · ${p.name}`,
        kind: "owner",
        source: p.source,
        content:
          "Fictional identity, liveness and screening receipt. No live registry or identity service was called.",
        receivedAt: at,
        customerVisible: false,
        mode: "test",
      });
      event("owner_verified", c.id, {
        ownerId: p.id,
        consent: true,
        simulated: true,
      });
      assess(c);
      return true;
    }
    case "case.close":
      is("admin", "approver");
      ensure(
        c && c.status !== "Closed" && c.workflow === "completed",
        "Only a completed active case can be offboarded.",
      );
      c.status = "Closed";
      c.nextReview = null;
      c.retention.dueAt = plus(at, c.retention.periodDays);
      c.closedAt = at;
      c.limits = "No account access";
      event("relationship_closed", c.id, {
        reason: reason(),
        retentionDue: c.retention.dueAt,
      });
      webhook(c, "customer.status_changed");
      return true;
    case "privacy.hold":
      is("admin", "approver");
      ensure(c, "Select a customer.");
      c.retention.hold = cmd.hold === true;
      c.retention.reason = reason();
      event(c.retention.hold ? "legal_hold_set" : "legal_hold_released", c.id, {
        reason: c.retention.reason,
      });
      return true;
    case "privacy.request": {
      is("admin", "reviewer", "approver");
      ensure(c, "Select a customer.");
      ensure(
        ["access", "correction", "erasure"].includes(cmd.kind),
        "Choose a request type.",
      );
      const request = {
        id: uuid(),
        customerId: c.id,
        kind: cmd.kind,
        requestedBy: structuredClone(actor),
        at,
        status: "pending",
        reason: reason(),
      };
      s.privacyRequests.unshift(request);
      event("privacy_request_opened", c.id, {
        requestId: request.id,
        kind: request.kind,
      });
      return true;
    }
    case "privacy.review": {
      is("admin", "approver");
      const r = s.privacyRequests.find((r) => r.id === cmd.requestId),
        item = s.customers.find((c) => c.id === r?.customerId);
      ensure(
        r && item && r.status === "pending",
        "Select a pending privacy request.",
      );
      r.reviewedBy = structuredClone(actor);
      r.reviewedAt = at;
      r.reviewReason = reason();
      r.status =
        r.kind === "erasure" &&
        (item.retention.hold ||
          item.status !== "Closed" ||
          !item.retention.dueAt ||
          item.retention.dueAt > at)
          ? "blocked_retention"
          : "approved_for_simulation";
      r.result =
        r.status === "blocked_retention"
          ? "Hold or retention period prevents erasure. No records deleted."
          : "Workflow approved. Export access data or review the simulated redaction plan; no audit records are deleted.";
      event("privacy_request_reviewed", item.id, {
        requestId: r.id,
        status: r.status,
        reason: r.reviewReason,
      });
      return true;
    }
    default:
      return false;
  }
}
