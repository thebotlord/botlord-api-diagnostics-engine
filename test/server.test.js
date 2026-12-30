const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/http');

test('HTTP validation, session isolation, security headers and static assets', async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const response = await fetch(`${base}/api/state`);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.equal((await response.json()).metrics.attempts, 0);
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    const post = (path, body, headers = {}) => fetch(`${base}/api/${path}`, {
      method: 'POST',
      headers: { Origin: base, Cookie: cookie, 'Content-Type': 'application/json', ...headers },
      body
    });
    assert.equal((await post('reset', '{}', { Origin: 'http://outside.invalid' })).status, 403);
    assert.equal((await post('submit', '{')).status, 400);
    assert.equal((await post('submit', '{}')).status, 422);
    assert.equal((await post('submit', 'x'.repeat(9000))).status, 413);
    assert.equal((await post('submit', '{}', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('unknown', '{}')).status, 404);
    const submitted = await post('submit', JSON.stringify({ scenario: 'delivered', recipient: 'sim_recipient', body: 'hello', key: 'test-key', credential: 'fixture_valid_v1', burst: 1 }));
    assert.equal((await submitted.json()).state.metrics.accepted, 1);
    assert.equal((await (await fetch(`${base}/api/state`)).json()).metrics.accepted, 0);
    for (const asset of ['/', '/styles.css', '/workspace.css', '/evidence.css', '/responsive.css', '/app.js', '/api.js', '/workspace.js', '/details.js']) {
      const result = await fetch(`${base}${asset}`);
      assert.equal(result.status, 200, asset);
      assert.ok((await result.text()).length > 100);
    }
    assert.equal((await fetch(`${base}/server.js`)).status, 404);
    assert.equal((await post('reset', '{}')).status, 200);
    const reset = await fetch(`${base}/api/state`, { headers: { Cookie: cookie } });
    assert.equal((await reset.json()).metrics.accepted, 0);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
