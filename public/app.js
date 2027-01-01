import { api, download } from './api.js';
import { $, render } from './workspace.js';
import { emptyInspector, showDetails, reproduction, makeDraft } from './details.js';

let state;
let selected = 'auth';
let busy = false;
let invokingControl;
let selectedEvent;

function announce(message) {
  $('notice').textContent = message;
}

function inspect(eventId, control) {
  selectedEvent = eventId;
  showDetails(state, eventId);
  if (matchMedia('(max-width: 719px)').matches) {
    invokingControl = control;
    $('inspector').classList.add('modal-open');
    $('inspector').setAttribute('role', 'dialog');
    $('inspector').setAttribute('aria-modal', 'true');
    $('close-detail').focus();
  }
}

function closeDetail() {
  $('inspector').classList.remove('modal-open');
  $('inspector').removeAttribute('role');
  $('inspector').removeAttribute('aria-modal');
  invokingControl?.focus();
}

function refresh() {
  render(state, selected, inspect);
  $('scenarios').querySelectorAll('[data-scenario]').forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.scenario;
    $('key').value = `diag-${selected}-${String(state.requests.length + 1).padStart(3, '0')}`;
    $('credential').value = selected === 'auth' ? 'fixture_expired' : state.credential;
    $('burst').value = selected === 'rate' ? '5' : '1';
    refresh();
    $('scenarios').querySelector(`[data-scenario="${selected}"]`).focus();
  }));
}

function credentialOptions(value) {
  $('credential').replaceChildren(...['fixture_expired', state.credential].map(item => {
    const option = document.createElement('option');
    option.value = item;
    option.textContent = item;
    return option;
  }));
  $('credential').value = value;
}

async function operation(action) {
  if (busy) return;
  busy = true;
  $('submit').disabled = true;
  $('submit').innerHTML = '<span class="spinner"></span> Running diagnostic…';
  $('composer').setAttribute('aria-busy', 'true');
  ['rotate', 'retry', 'advance', 'reset'].forEach(id => { $(id).disabled = true; });
  try {
    await new Promise(resolve => setTimeout(resolve, 160));
    await action();
    $('connection').textContent = '● Connected';
  } catch (error) {
    $('connection').textContent = '○ Disconnected';
    announce(error.message);
  } finally {
    busy = false;
    $('submit').disabled = false;
    $('submit').innerHTML = '<span>▶</span> Run diagnostic <span class="shortcut">LOCAL</span>';
    $('composer').removeAttribute('aria-busy');
    $('rotate').disabled = false;
    $('reset').disabled = false;
    if (state) refresh();
  }
}

function input() {
  return { scenario: selected, recipient: $('recipient').value, body: $('body').value, credential: $('credential').value, key: $('key').value, burst: Number($('burst').value) };
}

async function submit(payload) {
  const result = await api('submit', payload);
  state = result.state;
  for (const field of ['recipient', 'body', 'credential', 'key', 'burst']) {
    $(`${field}-error`).textContent = result.errors?.[field] || '';
    $(field).setAttribute('aria-invalid', Boolean(result.errors?.[field]));
  }
  if (result.errors) {
    $(Object.keys(result.errors)[0])?.focus();
    announce('Check the highlighted fields before running the diagnostic.');
    return;
  }
  refresh();
  const request = result.results.at(-1);
  const event = state.events.findLast(item => item.correlation === request.correlation && item.type === 'request');
  inspect(event.id, $('submit'));
  announce(`${result.results.length} attempt(s) complete. ${request.status || 'Transport timeout'} · ${request.code}. Evidence captured locally.`);
}

$('composer').addEventListener('submit', event => {
  event.preventDefault();
  operation(() => submit(input()));
});
$('body').addEventListener('input', () => { $('body-count').textContent = `${$('body').value.length} / 320`; });
$('body').dispatchEvent(new Event('input'));
$('rotate').addEventListener('click', () => operation(async () => {
  state = (await api('rotate', {})).state;
  credentialOptions(state.credential);
  announce('Local fixture rotated. The composer now uses the current credential.');
}));
$('retry').addEventListener('click', () => operation(() => {
  const previous = state.requests.at(-1);
  return submit({ ...previous.input, credential: $('credential').value, burst: 1 });
}));
$('advance').addEventListener('click', () => operation(async () => {
  state = (await api('advance', { seconds: 10 })).state;
  announce('Logical clock advanced by 10 seconds. Rate-limit tokens and key expiry updated.');
}));
$('filter').addEventListener('change', refresh);
$('export').addEventListener('click', async () => {
  try {
    const evidence = await api('export');
    download({ ...evidence, findings: evidence.requests.map(request => ({ correlation: request.correlation, code: request.code, reproduction: reproduction(request) })), drafts: evidence.requests.map(request => makeDraft(evidence, request, 'Engineering bug report')) });
    announce('Evidence bundle downloaded locally.');
  } catch (error) {
    announce(error.message);
  }
});
$('reset').addEventListener('click', () => $('reset-dialog').showModal());
$('cancel-reset').addEventListener('click', () => $('reset-dialog').close());
$('confirm-reset').addEventListener('click', () => {
  $('reset-dialog').close();
  operation(async () => {
    state = (await api('reset', {})).state;
    selected = 'auth';
    selectedEvent = undefined;
    $('composer').reset();
    $('body').dispatchEvent(new Event('input'));
    closeDetail();
    credentialOptions('fixture_expired');
    emptyInspector();
    announce('Workspace reset. Seed, clock, credentials and all evidence restored.');
  });
});
$('close-detail').addEventListener('click', closeDetail);
$('inspector').addEventListener('keydown', event => {
  if (!$('inspector').classList.contains('modal-open')) return;
  if (event.key === 'Escape') closeDetail();
  if (event.key !== 'Tab') return;
  const controls = [...$('inspector').querySelectorAll('button, select, textarea')].filter(item => item.offsetParent !== null);
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
emptyInspector();
operation(async () => {
  state = await api('state');
  credentialOptions('fixture_expired');
  refresh();
});
