/** Fictional record operations; retained audit/snapshots mean redaction is not full erasure. */
export const CORRECTIONS = {
  occupation: {
    label: "Correct employment to fictional self-employment",
    field: "occupation",
    value: "Self-employed designer · fictional",
  },
  volume: {
    label: "Correct expected activity to a fictional 3,000/month",
    field: "volume",
    value: "3,000 per month · synthetic",
  },
};
export function accessPackage(c, brand, at) {
  return {
    format: "clearcase-fictional-access-v1",
    mode: "test",
    generatedAt: at,
    customer: {
      id: c.id,
      name: c.name,
      region: c.region,
      profile: structuredClone(c.profile),
      consent: !!c.consent,
      submittedAt: c.submittedAt || null,
      organization: brand.name,
    },
    evidence: c.evidence
      .filter((e) => e.customerVisible && !e.ownerId)
      .map((e) => ({
        id: e.id,
        title: e.title,
        content: e.content,
        receivedAt: e.receivedAt,
        mode: "test",
      })),
    notice:
      "Fictional access response prepared for review. Internal investigation, screening, third-party and team records are excluded. No response has been sent. This is not a legal determination of disclosure rights.",
  };
}
export function redactionPlan(c) {
  return {
    removable: [
      "Current profile and display name",
      "Current working evidence, notes and ownership details",
      "Prior prepared access-response payloads",
      "Outstanding hosted customer credentials (saved workspace)",
    ],
    retained: [
      "Append-only audit and historical decision snapshots",
      "Existing private backups and previously downloaded exports",
      "Privacy request history and technical delivery receipts",
    ],
    eligible:
      !c.retention?.hold && c.status === "Closed" && !!c.retention?.dueAt,
    scope:
      "Working-record minimization only; this does not fulfill full erasure.",
  };
}
export function applyPrivacyFulfillment(s, cmd, actor, h) {
  if (!["privacy.fulfill", "privacy.reopen"].includes(cmd.type)) return false;
  const { is, ensure, text, event, at } = h;
  is("admin", "approver");
  const r = s.privacyRequests.find((r) => r.id === cmd.requestId),
    c = s.customers.find((c) => c.id === r?.customerId);
  ensure(r && c, "Select an existing privacy request.");
  const reason = text(cmd.reason);
  if (cmd.type === "privacy.reopen") {
    ensure(
      r.status === "blocked_retention",
      "Only a retention-blocked request can be reconsidered.",
    );
    r.status = "pending";
    event("privacy_request_reopened", c.id, { requestId: r.id, reason });
    return true;
  }
  ensure(
    r.status === "approved_for_simulation",
    "Review and approve this request first.",
  );
  ensure(!c.redactedAt, "The current record is already minimized.");
  if (r.kind === "access") {
    r.package = accessPackage(c, s.brand, at);
    r.result =
      "Fictional access response prepared. Download it for review; no external delivery occurred.";
    r.status = "response_prepared";
  } else {
    ensure(
      actor.id !== r.requestedBy.id,
      "A different authorized teammate must execute corrections or redaction.",
    );
    if (r.kind === "correction") {
      const change = CORRECTIONS[cmd.correction];
      ensure(change, "Choose a fixed fictional correction.");
      ensure(
        c.status !== "Closed" && c.workflow !== "awaiting_customer",
        "Submit and open the relationship before correcting a profile.",
      );
      const previousValue = c.profile[change.field];
      c.profile[change.field] = change.value;
      c.reviewedBy = null;
      c.edd = null;
      c.manualRequired = true;
      c.cycle++;
      c.status = c.suppressed ? "Frozen" : "Under review";
      if (c.workflow === "completed" || c.workflow === "awaiting_approval")
        c.workflow = "analyst_review";
      r.correction = { ...change, previousValue };
      r.status = "fulfilled";
      r.result =
        "Fixed fictional correction applied. A fresh analyst review is required; past decisions retain their original snapshots.";
    } else {
      ensure(r.kind === "erasure", "Unsupported privacy request.");
      ensure(
        !c.retention.hold &&
          c.status === "Closed" &&
          c.retention.dueAt &&
          c.retention.dueAt <= at,
        "Retention or a legal hold prevents redaction.",
      );
      ensure(
        cmd.acknowledgeRetained === true,
        "Acknowledge that audit, historical decisions and existing backups are retained.",
      );
      c.name = "Minimized fictional record";
      c.profile = {
        residence: "Minimized",
        occupation: "Minimized",
        purpose: "Minimized",
        volume: "Minimized",
      };
      c.evidence = [];
      c.checks = [];
      c.memos = [];
      c.videoSessions = [];
      c.ownershipGraph = null;
      c.ownership = null;
      c.ownershipAssessment = null;
      c.draft = null;
      c.edd = null;
      c.reviewNote = null;
      c.request = null;
      c.redactedAt = at;
      c.cycle++;
      for (const prior of s.privacyRequests.filter(
        (x) => x.customerId === c.id,
      ))
        delete prior.package;
      for (const n of s.notifications.filter(
        (n) =>
          n.customerId === c.id &&
          !["received", "suppressed", "cancelled"].includes(n.status),
      )) {
        n.status = "cancelled";
        n.message = "Cancelled after working-record minimization.";
      }
      r.status = "partially_fulfilled";
      r.retained = redactionPlan(c).retained;
      r.result =
        "Working fictional record minimized. Full erasure is NOT complete: historical audit, decision snapshots and backups remain retained.";
    }
  }
  r.fulfilledBy = structuredClone(actor);
  r.fulfilledAt = at;
  r.fulfillmentReason = reason;
  event("privacy_request_fulfilled", c.id, {
    requestId: r.id,
    kind: r.kind,
    status: r.status,
    reason,
    retained: r.retained || [],
    ...(r.correction ? { correction: r.correction } : {}),
  });
  return true;
}
