// Deterministic fictional fixtures only. No network, uploads, or identity decisions.
export const VERIFICATION_KEY = 'clearcase.verification.v1';
export const SCENARIOS = [
  { id: 'clear', title: 'Clear sample', name: 'Avery Example', summary: 'Matching fictional identity fields, readable evidence, and no simulated list match.', dob: '1992-04-18', country: 'Example Republic', document: 'DEMO-ID-100', address: '12 Sample Lane, Example City' },
  { id: 'match', title: 'Name match to review', name: 'Morgan Sample', summary: 'A fictional watchlist record shares the name. Compare the evidence before deciding.', dob: '1988-06-09', country: 'Example Republic', document: 'DEMO-ID-200', address: '34 Sample Lane, Example City' },
  { id: 'missing', title: 'Missing evidence', name: 'Riley Fiction', summary: 'Address evidence is absent. Request and receive a preset sample supplement.', dob: '1995-10-22', country: 'Example Republic', document: 'DEMO-ID-300', address: '56 Sample Lane, Example City' },
];
export const CHECK_IDS = ['identity', 'document', 'screening', 'address'];
export const REASONS = {
  approve: 'All simulated checks reviewed; no unresolved demo issues.',
  reject: 'Demo reviewer declines this case after inspecting the sample evidence.',
  unresolved: 'The sample evidence does not resolve the simulated name match.',
};
export function scenarioFor(id) {
  const scenario = SCENARIOS.find(s => s.id === id);
  if (!scenario) throw new Error('Choose a preset fictional case.');
  return scenario;
}
const event = (action, detail) => ({ at: new Date().toISOString(), actor: 'Demo reviewer', action, detail, demo: true });
export function startVerification(scenarioId) {
  scenarioFor(scenarioId);
  return { id: `DEMO-${crypto.randomUUID()}`, scenarioId, demo: true, status: 'Not run', results: [], resolution: null, supplement: false, decision: null, events: [event('Demo session created', 'Preset fictional data only. No application was created.')] };
}
function result(id, title, status, summary, evidence) {
  return { id, title, status, summary, evidence, demo: true, viewed: false, reviewed: false };
}
export function runSimulation(session) {
  if (session.status !== 'Not run') throw new Error('This simulation has already run. Start a new session to repeat it.');
  const s = scenarioFor(session.scenarioId);
  const results = [
    result('identity', 'Identity comparison', 'Clear', 'The preset profile and document fields match.', [
      ['Profile name', s.name], ['Document name', s.name], ['Profile birth date', s.dob], ['Document birth date', s.dob], ['Comparison', 'Exact match in fictional fixture; no real identity verified.'],
    ]),
    result('document', 'Document inspection', 'Clear', 'The sample document is configured to be readable and valid.', [
      ['Document reference', s.document], ['Issuer', 'Fictional Example Authority'], ['Readability', 'Preset: readable'], ['Validity', 'Preset: in date; no authenticity or expiry calculation'], ['Face / liveness', 'Not performed. No camera, image, biometric data, or authenticity check.'],
    ]),
    result('screening', 'List screening', s.id === 'match' ? 'Review needed' : 'Clear', s.id === 'match' ? 'A simulated name-only candidate needs review.' : 'No candidate in the fictional demonstration list.', s.id === 'match' ? [
      ['List source', 'Invented Demo Watchlist v1 — not an official list'], ['Record ID', 'DEMO-LIST-42'], ['Candidate name', s.name], ['Candidate birth date', '1960-01-02'], ['Profile birth date', s.dob], ['Candidate country', 'Fictional Island'], ['Profile country', s.country], ['Matching signal', 'Name only; birth date and country differ'], ['Coverage', 'One fictional fixture. No sanctions, PEP, or adverse-media service queried.'],
    ] : [
      ['List source', 'Invented Demo Watchlist v1 — not an official list'], ['Search name', s.name], ['Candidates', '0 in this preset result'], ['Coverage', 'Fictional fixture only; no external lists queried.'],
    ]),
    result('address', 'Address evidence', s.id === 'missing' ? 'Missing' : 'Clear', s.id === 'missing' ? 'No sample address document is attached.' : 'The preset address and sample statement agree.', [
      ['Profile address', s.address], ['Document reference', s.id === 'missing' ? 'Not supplied' : `${s.document}-ADDRESS`], ['Comparison', s.id === 'missing' ? 'Cannot compare until sample evidence is supplied.' : 'Preset address matches; no actual residence verified.'],
    ]),
  ];
  return { ...session, results, status: 'Review required', events: [...session.events, event('Simulated checks completed', 'Four deterministic fixture results generated locally. No external service contacted.')] };
}
function assertOpen(session) {
  if (!session.results.length || session.decision) throw new Error('Run the simulation first. Final demo decisions cannot be changed.');
}
function withResult(session, id, fn, action, detail) {
  assertOpen(session);
  if (!CHECK_IDS.includes(id)) throw new Error('Unknown simulated check.');
  return { ...session, results: session.results.map(r => r.id === id ? fn(r) : r), events: [...session.events, event(action, detail)] };
}
export function viewEvidence(session, id) {
  if (!CHECK_IDS.includes(id) || !session.results.length) throw new Error('No evidence available.');
  if (session.decision || session.results.find(r => r.id === id).viewed) return session;
  return withResult(session, id, r => ({ ...r, viewed: true }), 'Demo evidence opened', id);
}
export function reviewResult(session, id) {
  if (session.status === 'Awaiting sample') throw new Error('Receive the requested sample before continuing review.');
  return withResult(session, id, r => {
    if (!r.viewed) throw new Error('Open the evidence before acknowledging this check.');
    if (r.status !== 'Clear') throw new Error('Resolve the demo issue before acknowledging this check.');
    if (r.reviewed) throw new Error('This check is already acknowledged.');
    return { ...r, reviewed: true };
  }, 'Demo check acknowledged', id);
}
export function resolveMatch(session, resolution) {
  assertOpen(session);
  const r = session.results.find(r => r.id === 'screening');
  if (session.scenarioId !== 'match' || session.resolution || !r.viewed) throw new Error('Inspect the unresolved name-match evidence first.');
  if (!['false-positive', 'unresolved'].includes(resolution)) throw new Error('Choose a preset review conclusion.');
  return { ...session, resolution, results: session.results.map(r => r.id === 'screening' ? {
    ...r, status: resolution === 'false-positive' ? 'Clear' : 'Unresolved', reviewed: false,
    summary: resolution === 'false-positive' ? 'Demo reviewer dismissed the name-only match: birth date and country differ.' : 'Demo reviewer retained the unresolved match. Approval is blocked.',
  } : r), events: [...session.events, event('Simulated match disposition', resolution === 'false-positive' ? 'Name-only candidate dismissed in demo: different birth date and country.' : REASONS.unresolved)] };
}
export function requestSupplement(session) {
  assertOpen(session);
  const address = session.results.find(r => r.id === 'address');
  if (session.scenarioId !== 'missing' || session.supplement || session.status === 'Awaiting sample' || !address.viewed) throw new Error('Inspect the missing evidence before requesting the sample supplement.');
  return { ...session, status: 'Awaiting sample', events: [...session.events, event('Demo evidence requested', 'Preset request: provide sample address evidence. No email or message was sent.')] };
}
export function receiveSupplement(session) {
  assertOpen(session);
  if (session.status !== 'Awaiting sample' || session.scenarioId !== 'missing') throw new Error('Request the sample supplement first.');
  const s = scenarioFor(session.scenarioId);
  return { ...session, supplement: true, status: 'Review required', results: session.results.map(r => r.id === 'address' ? {
    ...r, status: 'Clear', summary: 'A preset sample address statement is now available. Inspect it again.', viewed: false, reviewed: false,
    evidence: [['Profile address', s.address], ['Sample statement address', s.address], ['Document reference', `${s.document}-ADDRESS-V2`], ['Source', 'Built-in fictional supplement; no file uploaded'], ['Comparison', 'Preset match only; no actual residence verified.']],
  } : r), events: [...session.events, { ...event('Demo supplement received', 'Preset applicant response and sample statement added locally. Address check requires fresh inspection.'), actor: 'Simulated applicant' }] };
}
export function approvalBlockers(session) {
  if (!session.results.length) return ['Run simulated checks first.'];
  if (session.decision) return ['A final demo decision has already been recorded.'];
  if (session.status === 'Awaiting sample') return ['Receive the requested sample supplement.'];
  return session.results.filter(r => r.status !== 'Clear' || !r.reviewed).map(r => `${r.title}: ${r.status === 'Clear' ? 'inspect evidence and acknowledge' : r.status.toLowerCase()}.`);
}
export function decideVerification(session, decision, reason) {
  assertOpen(session);
  if (!['approve', 'reject'].includes(decision) || !Object.values(REASONS).includes(reason)) throw new Error('Choose an explicit demo decision and preset reason.');
  if (decision === 'approve' && reason !== REASONS.approve) throw new Error('Use the approval reason for an approval.');
  if (decision === 'reject' && reason === REASONS.approve) throw new Error('Use a rejection reason for a rejection.');
  if (decision === 'approve' && approvalBlockers(session).length) throw new Error('Resolve all demo issues and acknowledge every check before approval.');
  if (decision === 'reject' && !session.results.every(r => r.viewed)) throw new Error('Inspect all four evidence panels before rejecting the demo case.');
  return { ...session, status: decision === 'approve' ? 'Demo approved' : 'Demo rejected', decision: { outcome: decision, reason, at: new Date().toISOString(), demo: true }, events: [...session.events, event(`Final demo decision: ${decision}`, `${reason} Simulation only; no real identity or compliance conclusion.`)] };
}
export function verificationExport(session) {
  return { warning: 'FICTIONAL DEMONSTRATION ONLY. Not an identity verification or compliance decision. Browser-local history is not tamper-proof.', scenario: scenarioFor(session.scenarioId), ...session };
}
// Treat unreadable local data as unavailable rather than letting it break the
// application workspace. Do not migrate or write the original application key.
export function readSessions(text) {
  if (!text) return [];
  const value = JSON.parse(text);
  const statuses = ['Not run', 'Review required', 'Awaiting sample', 'Demo approved', 'Demo rejected'];
  const validEvent = e => e && e.demo === true && ['action', 'detail', 'actor'].every(k => typeof e[k] === 'string') && Number.isFinite(Date.parse(e.at));
  const validResult = r => r && r.demo === true && CHECK_IDS.includes(r.id)
    && ['title', 'summary'].every(k => typeof r[k] === 'string')
    && ['Clear', 'Review needed', 'Missing', 'Unresolved'].includes(r.status)
    && typeof r.viewed === 'boolean' && typeof r.reviewed === 'boolean'
    && Array.isArray(r.evidence) && r.evidence.every(e => Array.isArray(e) && e.length === 2 && e.every(v => typeof v === 'string'));
  const validSession = s => s && s.demo === true && typeof s.id === 'string'
    && SCENARIOS.some(p => p.id === s.scenarioId) && statuses.includes(s.status)
    && Array.isArray(s.events) && s.events.length > 0 && s.events.every(validEvent)
    && Array.isArray(s.results) && s.results.every(validResult)
    && (s.status === 'Not run' ? s.results.length === 0 : s.results.length === 4 && new Set(s.results.map(r => r.id)).size === 4)
    && (['Demo approved', 'Demo rejected'].includes(s.status)
      ? s.decision?.demo === true && s.decision.outcome === (s.status === 'Demo approved' ? 'approve' : 'reject') && typeof s.decision.reason === 'string' && Number.isFinite(Date.parse(s.decision.at))
      : s.decision === null);
  if (!Array.isArray(value) || !value.every(validSession) || new Set(value.map(s => s.id)).size !== value.length) {
    throw new Error('The saved verification history is unreadable.');
  }
  return value;
}
