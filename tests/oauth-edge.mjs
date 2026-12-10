import assert from 'node:assert/strict';
import test from 'node:test';

// Run against the built Pages worker with node --test tests/oauth-edge.mjs.
const origin = process.env.QKRS_EDGE_ORIGIN ?? 'http://127.0.0.1:8788';

test('a backend token exchange reaches OAuth without a browser Origin', async () => {
    const exchange = await fetch(origin + '/x/oauth/token', {
        method: 'POST',
        body: new URLSearchParams({
            client_id: 'https://chatgpt.com/oauth/client.json',
            grant_type: 'authorization_code',
            code: 'invalid-test-code'
        })
    });
    assert.equal(exchange.status, 400);
    assert.equal((await exchange.json()).error, 'invalid_grant');
});

test('cross-origin browser forms and requests cannot approve a connection', async () => {
    const form = await fetch(origin + '/x/oauth/connect', {
        method: 'POST', headers: { Origin: 'https://example.com' }, body: new URLSearchParams()
    });
    assert.equal(form.status, 403);
    const json = await fetch(origin + '/x/oauth/connect', {
        method: 'POST', headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' }, body: '{}'
    });
    assert.equal(json.status, 403);
    assert.equal((await json.json()).error, 'Origin not allowed.');
});
