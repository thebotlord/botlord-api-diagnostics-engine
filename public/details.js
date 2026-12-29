import { $, escape } from './workspace.js';

const guidance = {
  AUTH_EXPIRED: 'The fixture credential is expired or no longer current. Rotate the fixture, then retry with the current credential. No message was accepted by this attempt.',
  IDEMPOTENCY_CONFLICT: 'This key already represents a different payload. Restore the original payload for recovery. Use a new key only for a new message intent.',
  RATE_LIMITED: 'The token bucket is empty. Inspect Retry-After, advance the logical clock, then retry. Avoid an uncontrolled retry burst.',
  TIMEOUT_BEFORE_ACCEPTANCE: 'No acceptance record exists for this attempt. The same key is safe to retry. This fixture deliberately repeats the pre-acceptance failure.',
  TIMEOUT_AFTER_ACCEPTANCE: 'The message was accepted even though the transport timed out. Retry the exact same payload and key to retrieve the original message.',
  ACCEPTED: 'The API accepted this message. Inspect its delivery state separately; acceptance does not guarantee delivery.',
  IDEMPOTENT_REPLAY: 'The original accepted result was recovered. No additional message was created.'
};

export function emptyInspector() {
  $('detail-content').innerHTML = `
    <div class="inspector-empty">
      <div class="empty-icon">⌕</div>
      <h4>Evidence, before assumptions.</h4>
      <p>Run a diagnostic, then select an event<br>to inspect the complete request trail.</p>
      <div class="evidence-steps">
        <div><b>01</b> Reproduce a failure</div>
        <div><b>02</b> Inspect correlated evidence</div>
        <div><b>03</b> Recover & prepare a handoff</div>
      </div>
      <div class="inspector-foot">REQUESTS · HEADERS · WEBHOOKS</div>
    </div>
  `;
}

export function reproduction(request) {
  return [
    'Reset workspace to scenario v1.0 / seed 179.',
    `Select ${request.scenario}; use the recorded local fixture and advance to T+${request.time}s.`,
    `Submit recipient ${request.input.recipient}, body ${JSON.stringify(request.input.body)}, key ${request.input.key}.`,
    `Observe ${request.status || 'transport timeout'} / ${request.code}.`,
    'Replay prior requests and clock/credential events in exported order to reconstruct bucket and key state.'
  ];
}

export function makeDraft(state, request, kind) {
  const message = state.messages.find(item => item.id === request.messageId);
  const expected = 'One acceptance per unchanged idempotency key; delivery reported independently.';
  if (kind === 'Customer update') {
    const latest = state.requests.findLast(item => item.scenario === request.scenario);
    const recovered = latest.status === 202 && request.status !== 202;
    return `Customer update · synthetic local investigation\n\nWe investigated the ${request.scenario} scenario and observed ${request.code}. ${guidance[request.code]}\n\n${recovered ? 'The subsequent attempt succeeded, confirming API access or request recovery.' : 'Our next step is to apply the recovery above and check the next API result.'}\n\n${message ? `The message delivery outcome is ${message.state}; we checked this separately from the API response.` : 'This attempt has no associated accepted message.'}\n\nReference: ${request.correlation}. This editable update has not been sent.`;
  }
  if (kind === 'Shift handoff') {
    return `Shift handoff · synthetic local workspace\n\nCurrent clock: T+${state.clock}s. Scenario: ${request.scenario}.\nObservation: ${request.code}; correlation ${request.correlation}.\nMessage: ${message?.id || 'none'}; delivery: ${message?.state || 'not accepted'}.\n\nNext action: ${guidance[request.code]}\nBucket: ${state.tokens}/3 tokens. Retained evidence: ${state.requests.length} requests / ${state.events.length} events.\n\nPreserve the idempotency key ${request.input.key} for unchanged-intent retries. Export the evidence before resetting. Nothing has been sent.`;
  }
  if (kind === 'Carrier escalation') {
    const control = state.messages.find(item => item.state === 'delivered');
    return `Carrier escalation · synthetic fixture investigation\n\nReadiness: ${message?.state === 'filtered' && control ? 'Filtered message and delivered control available.' : 'Collect a filtered message and delivered control before using this draft.'}\nFiltered evidence: ${message?.state === 'filtered' ? message.id : 'Not selected'}.\nDelivered control: ${control?.id || 'Not yet observed'}.\nCorrelation: ${request.correlation}; logical time T+${request.time}s.\n\nPlease review the simulated filtering outcome against the delivered control. API acceptance was evaluated separately from terminal delivery. Attached local evidence should include webhook revisions and ignored duplicate / stale attempts.\n\nNo real carrier or recipient was contacted. This draft has not been sent.`;
  }
  return `${kind}\nSynthetic local evidence only · scenario v${state.version} · seed ${state.seed}\n\nObserved: ${request.status || 'Transport timeout'} / ${request.code}. ${guidance[request.code]}\nCorrelation: ${request.correlation}\nMessage: ${message ? `${message.id} · ${message.state}` : 'No accepted message associated with this attempt'}\n\nExpected: ${expected}\nActual: ${request.code}; delivery ${message?.state || 'not accepted'}.\n\nRecovery / next action: ${message?.state === 'filtered' ? 'Carrier fixture reports filtering. Compare the delivered control, retain webhook revisions and escalate with message ID and logical timestamps. Do not blindly resend.' : guidance[request.code]}\n\nReproduction:\n${reproduction(request).map((step, index) => `${index + 1}. ${step}`).join('\n')}\n\nScope: deterministic fixture, not a real service incident. This draft has not been sent.`;
}

export function showDetails(state, eventId, activeTab = 'Response') {
  const event = state.events.find(item => item.id === eventId);
  const request = state.requests.find(item => item.correlation === event?.correlation);
  if (!request) {
    $('detail-content').innerHTML = `<h4>Workspace event</h4><pre>${escape(JSON.stringify(event, null, 2))}</pre>`;
    return;
  }
  const message = state.messages.find(item => item.id === request.messageId);
  const tabs = ['Response', 'Message', 'Webhooks', 'Runbook', 'Draft'];
  $('detail-content').innerHTML = `
    <span class="status-pill ${request.status !== 202 ? 'error' : ''}">${escape(request.status || 'TIMEOUT')} · ${escape(request.code)}</span>
    <span class="detail-id">${escape(request.correlation)}</span>
    <div class="tabs" role="tablist" aria-label="Evidence sections">${tabs.map(tab => `<button role="tab" aria-selected="${tab === activeTab}" class="${tab === activeTab ? 'active' : ''}" data-tab="${tab}">${tab}</button>`).join('')}</div>
    <div id="tab-content" role="tabpanel"></div>
  `;
  const content = $('tab-content');
  if (activeTab === 'Response') content.innerHTML = `<div class="detail-copy">${escape(guidance[request.code])}</div><pre>${escape(JSON.stringify({ headers: request.headers, response: request.response, request: request.input }, null, 2))}</pre>`;
  if (activeTab === 'Message') content.innerHTML = `<div class="detail-copy">Acceptance and delivery are independent. Terminal states never regress.</div><pre>${escape(JSON.stringify(message || { accepted: false }, null, 2))}</pre>`;
  if (activeTab === 'Webhooks') content.innerHTML = `<div class="detail-copy">Duplicate and stale revisions are acknowledged and ignored. Malformed fixtures are rejected with 400.</div><pre>${escape(JSON.stringify(state.events.filter(item => item.messageId && item.messageId === request.messageId && item.type === 'webhook'), null, 2))}</pre>`;
  if (activeTab === 'Runbook') content.innerHTML = `<div class="detail-copy"><h4>Diagnosis & recovery</h4><p>${escape(guidance[request.code])}</p><h4>Reproduce this observation</h4><ol>${reproduction(request).map(step => `<li>${escape(step)}</li>`).join('')}</ol><h4>Escalation criteria</h4><p>Escalate inconsistent replay or terminal-state regression to engineering. For filtered delivery, retain the message ID, filtering event and delivered control before preparing a carrier escalation.</p></div>`;
  if (activeTab === 'Draft') {
    content.innerHTML = `<label for="draft-kind">Local draft type</label><select id="draft-kind"><option>Customer update</option><option>Shift handoff</option><option>Carrier escalation</option><option>Engineering bug report</option></select><label for="draft" class="sr-only">Editable evidence draft</label><textarea id="draft"></textarea><p class="form-hint">Editable locally. Nothing is sent.</p>`;
    const update = () => { $('draft').value = makeDraft(state, request, $('draft-kind').value); };
    $('draft-kind').addEventListener('change', update);
    update();
  }
  $('detail-content').querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
    showDetails(state, eventId, button.dataset.tab);
    $('detail-content').querySelector(`[data-tab="${button.dataset.tab}"]`).focus();
  }));
}
