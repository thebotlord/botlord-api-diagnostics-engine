const { LIMITS, boundedPush } = require('./store');

const scenarios = [
  { id: 'auth', title: 'Expired credentials', tag: '401', description: 'A previously working integration can no longer authenticate. Trace the response and restore access.' },
  { id: 'after', title: 'Timeout after acceptance', tag: 'TIMEOUT', description: 'The client received no result. Establish what happened before deciding whether to retry.' },
  { id: 'rate', title: 'Rate limit & carrier filtering', tag: '429', description: 'A traffic spike meets a downstream delivery failure. Investigate each layer independently.' },
  { id: 'before', title: 'Timeout before acceptance', tag: 'TIMEOUT', description: 'A transport interruption occurs before the message reaches the acceptance boundary.' },
  { id: 'delivered', title: 'Delivered control', tag: '202', description: 'Run a healthy control to compare API acceptance with confirmed delivery.' }
];

class Simulator {
  constructor() {
    this.reset();
  }

  reset() {
    this.clock = 0;
    this.seed = 179;
    this.sequence = 0;
    this.credential = 'fixture_valid_v1';
    this.tokens = 3;
    this.refillAt = 0;
    this.requests = [];
    this.messages = [];
    this.events = [];
    this.keys = new Map();
    this.totals = { attempts: 0, accepted: 0, delivered: 0, filtered: 0 };
  }

  id(prefix) {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return `${prefix}_${(++this.sequence).toString(16).padStart(4, '0')}_${this.seed.toString(16).slice(0, 6)}`;
  }

  event(type, data) {
    return boundedPush(this.events, { id: this.id('ev'), time: this.clock, type, ...data }, LIMITS.events);
  }

  advance(seconds) {
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600) {
      throw new Error('seconds must be an integer from 1 to 3600');
    }
    this.clock += seconds;
    this.tokens = Math.min(3, this.tokens + Math.floor((this.clock - this.refillAt) / 10));
    this.refillAt = this.clock - ((this.clock - this.refillAt) % 10);
    for (const [key, record] of this.keys) {
      if (record.expires <= this.clock) this.keys.delete(key);
    }
    this.event('clock', { summary: `Logical clock advanced by ${seconds}s` });
    return this.state();
  }

  rotate() {
    this.credential = `fixture_valid_v${this.sequence + 2}`;
    this.event('credential', { summary: 'Local fixture credential rotated' });
    return this.state();
  }

  validate(input) {
    const errors = {};
    if (!scenarios.some(item => item.id === input.scenario)) errors.scenario = 'Choose a known scenario.';
    if (!/^sim_[a-z0-9_]{3,32}$/.test(input.recipient || '')) errors.recipient = 'Use sim_ followed by 3–32 lowercase letters, digits or underscores.';
    if (typeof input.body !== 'string' || !input.body.trim() || input.body.length > 320) errors.body = 'Enter 1–320 characters.';
    if (!/^fixture_[a-z0-9_]{1,60}$/.test(input.credential || '')) errors.credential = 'Use a local fixture credential.';
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(input.key || '')) errors.key = 'Use 3–64 letters, digits, hyphens or underscores.';
    if (!Number.isInteger(input.burst) || input.burst < 1 || input.burst > 8) errors.burst = 'Burst must be 1–8.';
    return errors;
  }

  submit(input) {
    const errors = this.validate(input);
    if (Object.keys(errors).length) return { errors, state: this.state() };
    const results = [];
    for (let index = 0; index < input.burst; index++) {
      results.push(this.attempt({ ...input, key: input.burst > 1 ? `${input.key}-${index + 1}` : input.key }));
    }
    return { results, state: this.state() };
  }

  attempt(input) {
    const correlation = this.id('req');
    const headers = { 'X-Correlation-ID': correlation, 'X-Scenario-Version': '1.0', 'Content-Type': 'application/json' };
    let status = 202;
    let code = 'ACCEPTED';
    let message;
    let replay = false;
    const fingerprint = JSON.stringify([input.recipient, input.body, input.scenario]);
    const existing = this.keys.get(input.key);
    if (input.credential !== this.credential) {
      status = 401;
      code = 'AUTH_EXPIRED';
    } else if (existing && existing.fingerprint !== fingerprint) {
      status = 409;
      code = 'IDEMPOTENCY_CONFLICT';
    } else if (existing) {
      message = existing.message;
      replay = true;
      code = 'IDEMPOTENT_REPLAY';
    } else if (this.tokens === 0) {
      status = 429;
      code = 'RATE_LIMITED';
      headers['Retry-After'] = String(10 - (this.clock - this.refillAt));
    } else {
      this.tokens--;
      if (input.scenario === 'before') {
        status = 0;
        code = 'TIMEOUT_BEFORE_ACCEPTANCE';
      } else {
        message = { id: this.id('msg'), acceptedAt: this.clock, state: 'accepted', recipient: input.recipient, scenario: input.scenario };
        boundedPush(this.messages, message, LIMITS.messages);
        if (this.keys.size >= LIMITS.keys) this.keys.delete(this.keys.keys().next().value);
        this.keys.set(input.key, { fingerprint, message, expires: this.clock + 300 });
        this.totals.accepted++;
        this.event('accepted', { correlation, messageId: message.id, summary: 'Message accepted · delivery pending' });
        if (input.scenario === 'after') {
          status = 0;
          code = 'TIMEOUT_AFTER_ACCEPTANCE';
        }
        const terminal = input.scenario === 'rate' ? 'filtered' : 'delivered';
        this.webhook(message, 'sent', 1, correlation);
        this.webhook(message, terminal, 2, correlation);
        this.webhook(message, terminal, 2, correlation);
        this.webhook(message, 'sent', 1, correlation);
        this.webhook(message, 'malformed', 3, correlation);
      }
    }
    this.totals.attempts++;
    const response = status === 202 ? { messageId: message.id, accepted: true, replay } : {
      error: { code, message: guidance[code], retryable: [0, 429].includes(status) }
    };
    const request = { id: correlation, correlation, time: this.clock, scenario: input.scenario, input: { ...input }, status, code, headers, response, messageId: message?.id };
    boundedPush(this.requests, request, LIMITS.requests);
    this.event('request', { correlation, messageId: message?.id, status, summary: `${status || 'TIMEOUT'} · ${code}` });
    return request;
  }

  webhook(message, state, revision, correlation) {
    const malformed = state === 'malformed';
    const applied = !malformed && revision > (message.revision || 0) && !['delivered', 'filtered'].includes(message.state);
    if (applied) {
      message.state = state;
      message.revision = revision;
      if (state === 'delivered' || state === 'filtered') this.totals[state]++;
    }
    this.event('webhook', { correlation, messageId: message.id, state, revision, applied, status: malformed ? 400 : 200, summary: malformed ? '400 · malformed fixture rejected' : `${state} · ${applied ? 'applied' : 'duplicate / stale ignored'}` });
  }

  state() {
    const latestByScenario = new Map();
    for (const request of this.requests) {
      latestByScenario.set(request.scenario, request);
    }
    const unresolved = [...latestByScenario.values()].filter(request => request.status !== 202);
    return { version: '1.0', seed: 179, clock: this.clock, credential: this.credential, tokens: this.tokens, scenarios, limits: LIMITS, metrics: { ...this.totals, unresolved: unresolved.length }, requests: this.requests, messages: this.messages, events: this.events };
  }
}

const guidance = {
  AUTH_EXPIRED: 'Rotate the local fixture credential, then retry the same request.',
  IDEMPOTENCY_CONFLICT: 'Restore the original payload to replay, or use a new key for a new intent.',
  RATE_LIMITED: 'Advance the logical clock by Retry-After seconds before retrying.',
  TIMEOUT_BEFORE_ACCEPTANCE: 'No message was accepted. Retry with the same key; this fixture repeats the transport interruption.',
  TIMEOUT_AFTER_ACCEPTANCE: 'Acceptance exists despite the timeout. Retry the unchanged payload with the same key.'
};

module.exports = { Simulator, guidance };
