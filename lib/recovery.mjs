import { analyzeOwnership } from "./ownership.mjs";
import { prepareOperations } from "./lifecycle-operations.mjs";
import { digest } from "./secure-transport.mjs";
export function validateRecovery(snapshot) {
  const s = snapshot?.state;
  if (
    snapshot?.format !== "clearcase-lifecycle-test-v1" ||
    s?.schemaVersion !== 1 ||
    s.mode !== "test" ||
    !Number.isInteger(s.version) ||
    !Array.isArray(s.customers) ||
    !Array.isArray(s.events) ||
    !Array.isArray(s.webhooks) ||
    !Array.isArray(s.notifications) ||
    !s.policies?.SG ||
    !s.policies?.LU
  )
    throw new Error("Unsupported or incomplete rehearsal backup.");
  if (
    s.customers.length > 500 ||
    s.events.length > 4000 ||
    new Set(s.customers.map((c) => c.id)).size !== s.customers.length ||
    new Set(s.events.map((e) => e.id)).size !== s.events.length
  )
    throw new Error("Backup has duplicate records or exceeds limits.");
  const restored = prepareOperations(structuredClone(s));
  for (const c of restored.customers) {
    if (
      !c.id ||
      !Array.isArray(c.evidence) ||
      !Array.isArray(c.decisions) ||
      !c.policy?.id
    )
      throw new Error("Customer record is incomplete.");
    analyzeOwnership(c.ownershipGraph);
  }
  if (snapshot.serverAudit && snapshot.serverAudit.length !== s.events.length)
    throw new Error("Audit count does not match the saved state.");
  return {
    customers: s.customers.length,
    evidence: s.customers.reduce((n, c) => n + c.evidence.length, 0),
    decisions: s.customers.reduce((n, c) => n + c.decisions.length, 0),
    events: s.events.length,
    version: s.version,
    verified: true,
    scope:
      "Isolated reconstruction; current workspace and immutable audit were not overwritten.",
  };
}
export async function inspectRecovery(text, expectedHash) {
  if (typeof text !== "string" || text.length > 2_000_000)
    throw new Error("Backup exceeds the 2 MB validation limit.");
  const hash = await digest(text);
  if (expectedHash && expectedHash !== hash)
    throw new Error("Backup checksum mismatch.");
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error("Invalid backup JSON.");
  }
  return { ...validateRecovery(backup), sha256: hash };
}

/** Restore only into a new, isolated tenant. No credentials or memberships travel. */
export function recoveryWorkspace(
  snapshot,
  {
    actor,
    sourceWorkspace,
    backupId,
    sha256,
    reason,
    at = new Date().toISOString(),
    id = () => crypto.randomUUID(),
  },
) {
  validateRecovery(snapshot);
  const s = prepareOperations(structuredClone(snapshot.state));
  if (s.customers.length > 100 || s.events.length >= 3900)
    throw new Error("Snapshot exceeds the usable recovery workspace limits.");
  s.version = 1;
  s.operations.automatic = false;
  s.operations.automaticSnapshots = false;
  s.operations.snapshotStatus = null;
  s.operations.runs = [];
  s.operations.lastTick = null;
  s.operations.lastProcessedAt = null;
  s.operations.deliveryFault = "none";
  s.proposals = s.proposals.map((p) =>
    ["scheduled", "awaiting_expert"].includes(p.status)
      ? { ...p, status: "cancelled_on_restore" }
      : p,
  );
  for (const c of s.customers) {
    c.reviewerId = null;
    c.approverId = null;
    c.draft = null;
    c.manualRequired = true;
    c.cycle++;
    if (c.workflow === "awaiting_approval") c.workflow = "analyst_review";
    if (c.workflow !== "completed") c.reviewedBy = null;
    for (const v of c.videoSessions || [])
      if (v.status === "in_progress") {
        v.status = "inconclusive";
        v.finishedAt = at;
        v.finishReason =
          "Interrupted by isolated recovery; start a new scripted attempt.";
      }
  }
  for (const q of [...s.notifications, ...s.webhooks])
    if (
      ["pending", "queued", "retry_pending", "bounced", "dead_letter"].includes(
        q.status,
      )
    ) {
      q.status = "cancelled";
      q.cancelReason = "Isolated recovery does not replay deliveries.";
    }
  s.events = s.events.map((e) => ({
    ...e,
    id: id(),
    detail: { ...e.detail, recoveryOriginEventId: e.id },
  }));
  s.recovery = {
    sourceWorkspace,
    backupId,
    sha256,
    restoredAt: at,
    restoredBy: structuredClone(actor),
    reason,
    approvalHold: true,
    scope:
      "Fictional lifecycle only. No manual evidence, credentials or team access were copied.",
  };
  s.events.push({
    id: id(),
    type: "workspace_restored",
    customerId: null,
    actor: structuredClone(actor),
    at,
    detail: {
      ...s.recovery,
      controls:
        "Only restoring administrator has access; assignments cleared, automation and automatic approvals disabled; pending deliveries cancelled.",
    },
    mode: "test",
  });
  return s;
}
