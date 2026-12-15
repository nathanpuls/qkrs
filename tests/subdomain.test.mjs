import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from '../workers/go-qkrs.js';

const workerRoot = 'https://go-qkrs.natepuls.workers.dev';
const run = (url, pages, method = 'GET') =>
    handle(new Request(url, { method }), path => pages[path] ?? null, () => new Response(null, { status: 200 }));
const location = async (...args) => (await run(...args)).headers.get('location');

test('root reads current content and redirects only when the page is one link', async () => {
    for (const root of ['https://v.qk.rs/', workerRoot + '/v-']) {
        assert.equal(await location(root, { '/v': '/search' }), 'https://qk.rs/search');
        assert.equal(await location(root, { '/v': '[Read](https://example.org/read?q=1)' }), 'https://example.org/read?q=1');
        assert.equal(await location(root, { '/v': 'example.org/read' }, 'HEAD'), 'https://example.org/read');
        assert.equal(await location(root, { '/v': 'https://v.qk.rs/' }), 'https://qk.rs/v');
        for (const content of [null, '', 'notes\nhttps://example.org/', 'javascript:alert(1)', '//example.org',
            '[Link](//example.org)', 'https://example.org/$', 'https://example.org\nhttps://example.net']) {
            assert.equal(await location(root + '?keep=1', { '/v': content }), 'https://qk.rs/v?keep=1');
        }
        const response = await run(root, { '/v': '/search' });
        assert.equal(response.status, 302);
        assert.equal(response.headers.get('cache-control'), 'no-store');
    }
});

test('nested paths still honor exact notes and existing redirect templates', async () => {
    const pages = { '/n': 'nathanpuls.com/$', '/n/empty': '', '/n/exact': 'example.org', '/n/internal': '/search' };
    assert.equal(await location('https://n.qk.rs/real?x=1', pages), 'https://nathanpuls.com/real?x=1');
    assert.equal(await location('https://n.qk.rs/empty', pages), 'https://qk.rs/n/empty');
    assert.equal(await location('https://n.qk.rs/exact', pages), 'https://example.org/');
    assert.equal(await location('https://n.qk.rs/internal', pages), 'https://qk.rs/search');
    assert.equal(await location('https://n.qk.rs/', pages), 'https://qk.rs/n');
    assert.equal(await location('https://n.qk.rs/a', { '/n': 'n.qk.rs/$' }), 'https://qk.rs/n/a');
});

test('dedicated hosts and non-navigation methods are not changed', async () => {
    assert.equal(await location(workerRoot + '/s-', { '/s': '/search' }), 'https://qk.rs/search');
    assert.equal(await location('https://s.qk.rs/', { '/s': '/search' }), 'https://qk.rs/search');
    assert.equal(await location(workerRoot + '/s-', { '/s': 'Ordinary note' }), 'https://qk.rs/s');
    assert.equal((await run('https://t.qk.rs/a', {})).status, 200);
    assert.equal((await run('https://v.qk.rs/', {}, 'POST')).status, 200);
});
