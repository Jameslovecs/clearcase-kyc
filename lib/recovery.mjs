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
