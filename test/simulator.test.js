const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Simulator } = require('../src/simulator');

function fixture(engine, overrides = {}) {
  return { scenario: 'delivered', recipient: 'sim_test_recipient', body: 'Synthetic test', credential: engine.credential, key: 'test-key', burst: 1, ...overrides };
}

test('seeded replay and reset reproduce exact evidence', () => {
  const first = new Simulator();
  const second = new Simulator();
  first.submit(fixture(first));
  second.submit(fixture(second));
  assert.deepEqual(first.state(), second.state());
  first.reset();
  assert.equal(first.clock, 0);
  assert.equal(first.requests.length, 0);
  assert.equal(first.tokens, 3);
});

test('expired credential fails closed and rotation recovers', () => {
  const engine = new Simulator();
  assert.equal(engine.submit(fixture(engine, { credential: 'fixture_expired' })).results[0].status, 401);
  assert.equal(engine.messages.length, 0);
  engine.rotate();
  assert.equal(engine.submit(fixture(engine)).results[0].status, 202);
});

test('token bucket boundary and Retry-After follow logical time', () => {
  const engine = new Simulator();
  const results = engine.submit(fixture(engine, { burst: 4 })).results;
  assert.deepEqual(results.map(item => item.status), [202, 202, 202, 429]);
  assert.equal(results[3].headers['Retry-After'], '10');
  engine.advance(9);
  assert.equal(engine.submit(fixture(engine, { key: 'other-key' })).results[0].headers['Retry-After'], '1');
  engine.advance(1);
  assert.equal(engine.submit(fixture(engine, { key: 'other-key' })).results[0].status, 202);
});

test('timeout before acceptance creates neither message nor key', () => {
  const engine = new Simulator();
  const request = engine.submit(fixture(engine, { scenario: 'before' })).results[0];
  assert.equal(request.status, 0);
  assert.equal(engine.messages.length, 0);
  assert.equal(engine.keys.size, 0);
});

test('ambiguous timeout recovers original result and rejects payload conflict', () => {
  const engine = new Simulator();
  const input = fixture(engine, { scenario: 'after' });
  const first = engine.submit(input).results[0];
  assert.equal(first.status, 0);
  assert.equal(engine.messages.length, 1);
  const replay = engine.submit(input).results[0];
  assert.equal(replay.code, 'IDEMPOTENT_REPLAY');
  assert.equal(replay.messageId, first.messageId);
  assert.equal(engine.submit({ ...input, body: 'Changed payload' }).results[0].status, 409);
  assert.equal(engine.messages.length, 1);
});

test('webhook reducer ignores duplicate, stale and malformed fixtures', () => {
  const engine = new Simulator();
  engine.submit(fixture(engine, { scenario: 'rate' }));
  assert.equal(engine.messages[0].state, 'filtered');
  const webhooks = engine.events.filter(item => item.type === 'webhook');
  assert.deepEqual(webhooks.map(item => item.applied), [true, true, false, false, false]);
  assert.equal(webhooks.at(-1).status, 400);
  assert.equal(engine.totals.filtered, 1);
});

test('idempotency expires at 300 logical seconds', () => {
  const engine = new Simulator();
  const input = fixture(engine);
  engine.submit(input);
  engine.advance(299);
  assert.equal(engine.submit(input).results[0].code, 'IDEMPOTENT_REPLAY');
  engine.advance(1);
  assert.equal(engine.submit(input).results[0].code, 'ACCEPTED');
  assert.equal(engine.messages.length, 2);
});

test('retention is bounded with deterministic oldest-first eviction', () => {
  const engine = new Simulator();
  for (let index = 0; index < 100; index++) {
    engine.advance(10);
    engine.submit(fixture(engine, { key: `test-${index}` }));
  }
  assert.equal(engine.requests.length, 80);
  assert.equal(engine.messages.length, 80);
  assert.equal(engine.events.length, 160);
  assert.equal(engine.requests[0].input.key, 'test-20');
  assert.equal(engine.totals.accepted, 100);
});

test('invalid input never mutates diagnostic state', () => {
  const engine = new Simulator();
  const result = engine.submit({ scenario: 'unknown', burst: 9 });
  assert.ok(result.errors.recipient);
  assert.ok(result.errors.scenario);
  assert.ok(result.errors.burst);
  assert.equal(engine.requests.length, 0);
});
