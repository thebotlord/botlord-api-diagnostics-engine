export const $ = id => document.getElementById(id);

export function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

export function render(state, selected, inspect) {
  const metrics = [
    ['API attempts', state.metrics.attempts, 'All responses, including retries', '↗'],
    ['Accepted messages', state.metrics.accepted, 'Accepted ≠ delivered', '▣'],
    ['Delivery outcomes', `${state.metrics.delivered} / ${state.metrics.filtered}`, 'Delivered / carrier filtered', '⌁'],
    ['Unresolved cases', state.metrics.unresolved, 'Scenarios awaiting API recovery', '⚑']
  ];
  $('metrics').innerHTML = metrics.map(([label, value, hint, icon]) => `
    <article class="metric">
      <div class="metric-label">${label}<span class="metric-icon">${icon}</span></div>
      <div class="metric-value">${value}</div>
      <small>${hint}</small>
    </article>
  `).join('');
  $('clock').textContent = `T+${String(state.clock).padStart(3, '0')}s`;
  const subtitles = ['Authentication · Access recovery', 'Transport · Idempotent recovery', 'Throughput · Delivery investigation', 'Transport · Acceptance boundary', 'Baseline · Healthy message flow'];
  $('scenarios').innerHTML = state.scenarios.map((scenario, index) => `
    <button class="scenario ${selected === scenario.id ? 'active' : ''}" data-scenario="${scenario.id}" aria-pressed="${selected === scenario.id}">
      <span class="scenario-symbol">${['⌘', '◷', '≋', '↯', '✓'][index]}</span>
      <span><strong>${scenario.title}</strong><small>${subtitles[index]}</small></span>
      <span class="scenario-tag">${scenario.tag}</span>
    </button>
  `).join('');
  const scenario = state.scenarios.find(item => item.id === selected);
  $('case-title').textContent = scenario.title;
  $('case-description').textContent = scenario.description;
  $('case-tag').textContent = `CASE 0${state.scenarios.indexOf(scenario) + 1} · SCENARIO V1.0`;
  $('export').disabled = !state.requests.length;
  $('export').title = state.requests.length ? 'Download local evidence bundle' : 'Run a diagnostic first';
  $('retry').disabled = !state.requests.length;
  $('advance').disabled = !state.requests.length;
  $('recovery-help').textContent = state.requests.length ? `Bucket: ${state.tokens}/3 tokens · +1 token per 10 logical seconds. Retry preserves payload and key.` : 'Run a diagnostic to unlock recovery controls.';
  const filter = $('filter').value;
  const events = state.events.filter(event => filter === 'all' || (filter === 'errors' ? event.status === 0 || event.status >= 400 : event.type === filter)).slice().reverse();
  $('event-count').textContent = `${state.events.length} events`;
  $('activity-empty').hidden = Boolean(events.length);
  if (!events.length && state.events.length) $('activity-empty').textContent = 'No events match this filter.';
  $('timeline').innerHTML = events.map(event => `
    <tr>
      <td><span class="status-pill ${event.status === 0 || event.status >= 400 ? 'error' : ''}">${escape(event.summary)}</span></td>
      <td>${escape(event.correlation || 'workspace')}</td>
      <td>T+${String(event.time).padStart(3, '0')}s</td>
      <td><button data-event="${event.id}">Inspect ↗</button></td>
    </tr>
  `).join('');
  $('timeline').querySelectorAll('[data-event]').forEach(button => button.addEventListener('click', () => inspect(button.dataset.event, button)));
}
