import test from 'node:test';
import assert from 'node:assert/strict';
import { seed, createCase, transition } from '../public/demo/model.js';
import { VERIFICATION_KEY, CHECK_IDS, REASONS, startVerification, runSimulation, viewEvidence, reviewResult, resolveMatch, requestSupplement, receiveSupplement, approvalBlockers, decideVerification, verificationExport, readSessions } from '../public/demo/verification-model.js';
const inspect = s => CHECK_IDS.reduce((s,id) => viewEvidence(s,id),s);
const acknowledge = s => CHECK_IDS.reduce((s,id) => reviewResult(s,id),s);

test('clear scenario requires running, opening evidence, acknowledging and an explicit decision', () => {
  let s = startVerification('clear');
  assert.throws(() => decideVerification(s,'approve',REASONS.approve));
  s = runSimulation(s);
  assert.equal(s.results.length,4);
  assert.throws(() => reviewResult(s,'identity'), /Open the evidence/);
  assert.throws(() => decideVerification(s,'approve',REASONS.approve), /Resolve/);
  s = acknowledge(inspect(s));
  assert.deepEqual(approvalBlockers(s),[]);
  s = decideVerification(s,'approve',REASONS.approve);
  assert.equal(s.status,'Demo approved');
  assert.equal(s.decision.demo,true);
  assert.match(s.events.at(-1).detail,/no real identity/);
  assert.throws(() => decideVerification(s,'reject',REASONS.reject));
  assert.throws(() => reviewResult(s,'identity'));
});

test('name match blocks approval until evidence-based disposition and acknowledgement', () => {
  let s = runSimulation(startVerification('match'));
  assert.throws(() => resolveMatch(s,'false-positive'), /Inspect/);
  s = inspect(s);
  assert.equal(s.results.find(r => r.id==='screening').status,'Review needed');
  assert.throws(() => reviewResult(s,'screening'), /Resolve/);
  assert.throws(() => decideVerification(s,'approve',REASONS.approve));
  s = resolveMatch(s,'false-positive');
  assert.throws(() => decideVerification(s,'approve',REASONS.approve));
  s = acknowledge(s);
  s = decideVerification(s,'approve',REASONS.approve);
  assert.ok(s.events.some(e => e.detail.includes('different birth date and country')));
  assert.equal(s.status,'Demo approved');
});

test('unresolved match stays blocked and can end with an explicit demo rejection', () => {
  let s = resolveMatch(inspect(runSimulation(startVerification('match'))),'unresolved');
  assert.throws(() => resolveMatch(s,'false-positive'));
  assert.throws(() => decideVerification(s,'approve',REASONS.approve));
  s = decideVerification(s,'reject',REASONS.unresolved);
  assert.equal(s.status,'Demo rejected');
  assert.equal(s.decision.reason,REASONS.unresolved);
});

test('missing evidence requires request, response, fresh inspection and acknowledgement', () => {
  let s = runSimulation(startVerification('missing'));
  assert.throws(() => receiveSupplement(s), /Request/);
  assert.throws(() => requestSupplement(s), /Inspect/);
  s = inspect(s);
  assert.throws(() => reviewResult(s,'address'), /Resolve/);
  s = requestSupplement(s);
  assert.equal(s.status,'Awaiting sample');
  assert.throws(() => requestSupplement(s));
  assert.throws(() => decideVerification(s,'approve',REASONS.approve));
  s = receiveSupplement(s);
  assert.equal(s.results.find(r=>r.id==='address').viewed,false);
  assert.throws(() => reviewResult(s,'address'), /Open/);
  s = acknowledge(viewEvidence(s,'address'));
  s = decideVerification(s,'approve',REASONS.approve);
  assert.equal(s.status,'Demo approved');
  assert.ok(s.events.some(e => e.actor==='Simulated applicant'));
  assert.equal(s.results.find(r=>r.id==='address').evidence[2][1],'DEMO-ID-300-ADDRESS-V2');
});

test('invalid, repeated, wrong-scenario and out-of-order actions are rejected', () => {
  assert.throws(() => startVerification('real-user'));
  let s = runSimulation(startVerification('clear'));
  assert.throws(() => runSimulation(s));
  assert.throws(() => viewEvidence(s,'unknown'));
  assert.throws(() => resolveMatch(s,'false-positive'));
  assert.throws(() => requestSupplement(s));
  assert.throws(() => decideVerification(s,'reject',REASONS.reject), /Inspect/);
  s = acknowledge(inspect(s));
  assert.throws(() => decideVerification(s,'approve','Free-text personal information'));
  assert.throws(() => decideVerification(s,'reject',REASONS.approve));
  assert.throws(() => decideVerification(s,'approve',REASONS.reject));
});

test('export and persistence retain evidence, conclusions, and demo labels', () => {
  const s = decideVerification(acknowledge(inspect(runSimulation(startVerification('clear')))),'approve',REASONS.approve);
  const roundtrip = readSessions(JSON.stringify([s]));
  assert.deepEqual(roundtrip,[s]);
  const output = verificationExport(roundtrip[0]);
  assert.match(output.warning,/FICTIONAL/);
  assert.equal(output.scenario.name,'Avery Example');
  assert.equal(output.results.length,4);
  assert.ok(output.events.every(e=>e.demo));
  assert.deepEqual(readSessions(null),[]);
  assert.throws(() => readSessions('broken'));
  assert.throws(() => readSessions('[{}]'));
});

test('verification sessions are isolated and original application flow remains compatible', () => {
  assert.notEqual(VERIFICATION_KEY,'clearcase.demo.v1');
  const cases=seed(),before=JSON.stringify(cases);
  const first=startVerification('clear'),second=startVerification('clear');
  assert.notEqual(first.id,second.id);
  const run=runSimulation(first);
  assert.equal(first.results.length,0);
  assert.equal(second.events.length,1);
  assert.equal(JSON.stringify(cases),before);
  let application=createCase({name:'Regression Demo',email:'regression@example.com',country:'Singapore',purpose:'Fictional regression check'},cases);
  application=transition(application,'Start review');
  assert.equal(application.status,'In review');
  assert.equal(run.status,'Review required');
});

test('incomplete saved checks and invalid final states cannot break the shared app', () => {
  const s=runSimulation(startVerification('match'));
  assert.throws(() => readSessions(JSON.stringify([{...s,results:s.results.slice(0,2)}])));
  assert.throws(() => readSessions(JSON.stringify([{...s,events:[]}])));
  assert.throws(() => readSessions(JSON.stringify([{...s,status:'Demo approved'}])));
  assert.throws(() => readSessions(JSON.stringify([s,s])));
});
