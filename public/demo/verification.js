import { SCENARIOS, VERIFICATION_KEY, REASONS, scenarioFor, startVerification, runSimulation, viewEvidence, reviewResult, resolveMatch, requestSupplement, receiveSupplement, approvalBlockers, decideVerification, verificationExport, readSessions } from './verification-model.js';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const time = value => new Date(value).toLocaleString();
const badge = value => `<span class="badge ${['Clear', 'Demo approved'].includes(value) ? 'approved' : ['Missing', 'Review needed', 'Unresolved', 'Awaiting sample'].includes(value) ? 'awaiting' : value === 'Demo rejected' ? 'rejected' : 'submitted'}">${escape(value)}</span>`;
export function createVerificationUI({ render, toast, modal, download }) {
  let sessions = [], activeId = null, storageNotice = '';
  try { sessions = readSessions(localStorage.getItem(VERIFICATION_KEY)); }
  catch { storageNotice = 'Verification history could not be loaded. Existing application data is unchanged. New demo sessions will remain in memory until you reload.'; }
  activeId = sessions[0]?.id;
  const active = () => sessions.find(s => s.id === activeId);
  function persist() {
    if (storageNotice) return;
    try { localStorage.setItem(VERIFICATION_KEY, JSON.stringify(sessions)); }
    catch { storageNotice = 'Browser storage is unavailable. Verification changes will last only while this page stays open.'; }
  }
  function change(fn, message) {
    try {
      const next = fn(active());
      sessions = sessions.map(s => s.id === next.id ? next : s);
      persist(); render(); if (message) toast(message);
    } catch (error) { toast(error.message); }
  }
  function html() {
    const s = active();
    return `<div class="eyebrow">FICTIONAL CASES · LOCAL SIMULATION</div>
      <div class="heading"><div><h1>Verification</h1><p>Explore an entire review, without submitting an application.</p></div><span class="demo">DEMO ONLY</span></div>
      <div class="notice verification-notice"><strong>Every profile, document, list result and decision below is simulated.</strong><br>No real information is collected here. No external verification service is called. These results establish neither identity nor regulatory compliance.</div>
      ${storageNotice ? `<div class="notice" role="status">${escape(storageNotice)}</div>` : ''}
      <div class="scenario-grid">${SCENARIOS.map(p => `<section class="panel pad scenario-card"><span class="eyebrow">FICTIONAL PRESET</span><h2>${p.title}</h2><strong>${p.name}</strong><p>${p.summary}</p><button data-v-start="${p.id}" class="${p.id === 'clear' ? 'primary' : ''}">Try ${p.title.toLowerCase()}</button></section>`).join('')}</div>
      ${sessions.length ? `<section class="verification-history"><label for="verification-session">Saved demo sessions (${sessions.length})</label><select id="verification-session">${sessions.map(x => `<option value="${escape(x.id)}" ${x.id === activeId ? 'selected' : ''}>${escape(scenarioFor(x.scenarioId).name)} · ${escape(x.status)} · ${escape(time(x.events[0]?.at))} · ${escape(x.id.slice(-6))}</option>`).join('')}</select></section>` : '<section class="panel empty">Choose a fictional preset above to begin. Your original applications will not change.</section>'}
      ${s ? sessionHTML(s) : ''}`;
  }
  function sessionHTML(s) {
    const p = scenarioFor(s.scenarioId), blockers = approvalBlockers(s), address = s.results.find(r => r.id === 'address'), screening = s.results.find(r => r.id === 'screening');
    return `<section class="panel pad verification-profile"><div class="heading"><div><span class="eyebrow">FICTIONAL PROFILE</span><h2>${p.name}</h2><p>${p.country} · Born ${p.dob} · ${p.document}</p></div>${badge(s.status)}</div><p class="subtle">Demo session ${escape(s.id.slice(-8))} · Separate from your applications</p>${s.status === 'Not run' ? '<button class="primary" id="v-run">Run simulated checks</button>' : ''}</section>
      ${s.results.length ? `<div class="detailgrid verification-grid"><div class="stack"><section class="panel pad"><h2>Simulated checks</h2><p>Open each evidence panel before acknowledging its result.</p>${s.results.map(r => `<article class="verification-check"><div class="verification-result-heading"><h3>${escape(r.title)}</h3>${badge(r.status)}</div><p>${escape(r.summary)}</p><div class="actions"><button data-v-evidence="${r.id}">View ${r.id} evidence</button><button data-v-review="${r.id}" ${!r.viewed || r.status !== 'Clear' || r.reviewed || s.decision || s.status === 'Awaiting sample' ? 'disabled' : ''}>${r.reviewed ? 'Acknowledged' : 'Acknowledge '+r.id+' check'}</button></div><small>${r.reviewed ? 'Demo evidence inspected and acknowledged.' : !r.viewed ? 'Evidence not yet inspected.' : 'Evidence inspected; result not yet acknowledged.'}</small></article>`).join('')}</section>
      ${s.scenarioId === 'match' ? `<section class="panel pad"><span class="demo">SIMULATED MATCH</span><h2>Human review</h2><p>In this fixture, only the name matches. The birth date and country differ. This is an illustrative comparison, not a rule for real screening.</p>${!s.resolution && !s.decision ? `<label class="verification-label" for="v-resolution">Preset review conclusion</label><select id="v-resolution"><option value="">Choose a conclusion</option><option value="false-positive">Dismiss sample match: different birth date and country</option><option value="unresolved">Keep sample match unresolved</option></select><button id="v-resolve" ${!screening.viewed ? 'disabled' : ''}>Record demo review</button><small>Inspect the screening evidence first.</small>` : `<div class="policy">${s.resolution === 'false-positive' ? 'Demo match dismissed based on different birth date and country.' : s.resolution === 'unresolved' ? 'Demo match remains unresolved. Approval is blocked.' : 'No match disposition recorded before final rejection.'}</div>`}</section>` : ''}
      ${s.scenarioId === 'missing' ? `<section class="panel pad"><span class="demo">SIMULATED FOLLOW-UP</span><h2>Request missing evidence</h2><p>The preset request asks for a sample address statement. The preset response supplies fictional evidence. No email is sent and no file is uploaded.</p>${s.decision ? `<div class="policy">Demo case closed. ${s.supplement ? 'Sample supplement is retained in the evidence and audit record.' : 'No sample supplement received.'}</div>` : s.status === 'Awaiting sample' ? '<div class="policy">Request recorded. Waiting for a simulated applicant response.</div><button id="v-receive" class="primary">Receive preset sample response</button>' : !s.supplement ? `<button id="v-request" ${!address.viewed ? 'disabled' : ''}>Request sample address evidence</button><small>Inspect the address evidence first.</small>` : '<div class="policy">Preset response received. Reopen address evidence and acknowledge the new sample result.</div>'}</section>` : ''}
      </div><div class="stack" style="align-content:start"><section class="panel pad"><h2>Demo decision</h2>${s.decision ? `<div class="verification-decision">${badge(s.status)}<p>${escape(s.decision.reason)}</p><small>${escape(time(s.decision.at))}</small></div><div class="notice">Final simulation outcome only. No real person was verified, approved or rejected.</div>` : `<p>A final demo decision is recorded with a preset reason.</p>${blockers.length ? `<div class="policy"><strong>Before demo approval</strong><ul>${blockers.map(b => `<li>${escape(b)}</li>`).join('')}</ul></div>` : '<div class="notice">All simulated checks have been inspected and acknowledged. Ready for a demo decision.</div>'}<button class="primary" id="v-approve" ${blockers.length ? 'disabled' : ''}>Approve demo case</button><button class="danger" id="v-reject" ${s.results.some(r => !r.viewed) ? 'disabled' : ''}>Reject demo case</button><small>Rejection requires inspecting all four evidence panels.</small>`}</section><section class="panel pad"><h2>Demo audit record</h2><p>Browser-local history; not tamper-proof.</p><button id="v-export">Download demo audit JSON</button><ol class="verification-audit">${[...s.events].reverse().map(e => `<li><strong>${escape(e.action)}</strong><p>${escape(e.detail)}</p><small>${escape(e.actor)} · ${escape(time(e.at))}</small></li>`).join('')}</ol></section></div></div>` : ''}`;
  }
  function bind() {
    document.querySelectorAll('[data-v-start]').forEach(b => b.onclick = () => {
      const session = startVerification(b.dataset.vStart); sessions.unshift(session); activeId = session.id; persist(); render();
      document.querySelector('#v-run')?.focus();
    });
    document.querySelector('#verification-session')?.addEventListener('change', e => { activeId = e.target.value; render(); });
    document.querySelector('#v-run')?.addEventListener('click', () => change(runSimulation, 'Simulated checks complete. No external service was contacted.'));
    document.querySelectorAll('[data-v-evidence]').forEach(b => b.onclick = () => {
      const id = b.dataset.vEvidence;
      change(s => viewEvidence(s, id));
      const r = active().results.find(x => x.id === id);
      modal(`<span class="demo">FICTIONAL DEMO EVIDENCE</span><h2 style="margin-top:16px">${escape(r.title)}</h2><p>${escape(r.summary)}</p><dl class="verification-evidence">${r.evidence.map(([k,v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl><div class="notice">Static fictional fixture. Not a real document, search result or verification.</div><div class="actions"><button data-close>Close evidence</button></div>`);
    });
    document.querySelectorAll('[data-v-review]').forEach(b => b.onclick = () => change(s => reviewResult(s, b.dataset.vReview), 'Demo check acknowledged.'));
    document.querySelector('#v-resolve')?.addEventListener('click', () => { const value = document.querySelector('#v-resolution').value; change(s => resolveMatch(s, value), 'Demo match review recorded.'); });
    document.querySelector('#v-request')?.addEventListener('click', () => change(requestSupplement, 'Preset request recorded locally. No message sent.'));
    document.querySelector('#v-receive')?.addEventListener('click', () => change(receiveSupplement, 'Sample response received. Inspect the updated address evidence.'));
    for (const decision of ['approve', 'reject']) document.querySelector('#v-'+decision)?.addEventListener('click', () => {
      const s = active(), reason = decision === 'approve' ? REASONS.approve : s.resolution === 'unresolved' ? REASONS.unresolved : REASONS.reject;
      modal(`<span class="demo">DEMO DECISION ONLY</span><h2 style="margin-top:16px">${decision === 'approve' ? 'Approve' : 'Reject'} this fictional case?</h2><p>${escape(reason)}</p><div class="notice">This closes this demo session. It is not an identity or compliance judgment. The case and evidence will remain available in saved demo sessions.</div><div class="actions"><button data-close>Cancel</button><button id="v-confirm" class="${decision === 'approve' ? 'primary' : 'danger'}">Confirm demo ${decision === 'approve' ? 'approval' : 'rejection'}</button></div>`);
      document.querySelector('#v-confirm').onclick = () => { document.querySelector('#modal').close(); change(s => decideVerification(s, decision, reason), 'Final demo decision recorded.'); };
    });
    document.querySelector('#v-export')?.addEventListener('click', () => download(JSON.stringify(verificationExport(active()), null, 2), `${active().id}-demo-audit.json`, 'application/json'));
  }
  return { html, bind };
}
