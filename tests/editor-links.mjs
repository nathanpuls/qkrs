import assert from 'node:assert/strict';
import test from 'node:test';
import { renderNote } from '../src/lib/render-note.js';
import { subdomainTarget } from '../src/lib/subdomain.js';
import { reorder } from '../src/lib/reorder.js';
import { getCompletion } from '../src/lib/notes.js';

test('root links, escaped links, code and emoji', () => {
    assert.equal(getCompletion('a /', 3).token, '/');
    assert.match(renderNote('/page', '/ideas/nested'), /href="\/page"/);
    const literal = renderNote('\\/page \\example.com \\https://example.org/a.png \\#tag ' + '\x60/page\x60', '/');
    assert.doesNotMatch(literal, /<a |\\/);
    assert.match(literal, /<code>\/page<\/code>/);
    const html = renderNote('qk.rs/💡ideas qk.rs/%F0%9F%92%A1ideas', '/');
    const links = [...html.matchAll(/href="([^"]+)">qk.rs\/💡ideas/g)];
    assert.equal(links.length, 2);
    assert.equal(new URL(links[0][1]).href, new URL(links[1][1]).href);
    assert.match(renderNote('https://images.unsplash.com/photo-123?w=10&h=15', '/'), /<img .*w=10&amp;h=15/);
});

test('move paragraphs across whitespace, preserve list subtrees and exact selections', () => {
    const source = 'A\n\nB\n\nC';
    assert.equal(reorder(source, 3, 3, -1).text, 'B\n\nA\n\nC');
    const list = '- one\n  - a\n    - nested\n  - b\n- two';
    assert.equal(reorder(list, 8, 8, 1).text, '- one\n  - b\n  - a\n    - nested\n- two');
    assert.equal(reorder(list, list.length, list.length, -1).text, '- two\n- one\n  - a\n    - nested\n  - b');
    const result = reorder(source, 3, 5, -1);
    assert.equal(result.text.slice(result.start, result.end), 'B\n');
});

test('explicit notes win, path and query cannot replace the configured host', async () => {
    const pages = new Map([['/n', 'nathanpuls.com/$'], ['/n/empty', ''], ['/n/exact', 'example.com']]);
    const resolve = suffix => subdomainTarget(new URL('https://n.qk.rs' + suffix), 'n', key => pages.get(key) ?? null);
    assert.equal(await resolve('/whatever'), 'https://nathanpuls.com/whatever');
    assert.equal(await resolve('/a/b?x=1&x=%20'), 'https://nathanpuls.com/a/b?x=1&x=%20');
    assert.equal(await resolve('/exact'), 'https://example.com/');
    for (const path of ['/empty', '/']) {
        assert.equal(await resolve(path), 'https://qk.rs/n' + (path === '/' ? '' : path));
    }
    for (const path of ['//evil.test/path', '/%2f%2fevil.test', '/https://evil.test/?next=//evil.test', '/%5c%5cevil.test']) {
        assert.equal(new URL(await resolve(path)).origin, 'https://nathanpuls.com');
    }
    pages.set('/n', 'http://example.org/base/$');
    assert.equal(await resolve('/abc'), 'http://example.org/base/abc');
    pages.set('/n', 'example.org/$\nnormal text');
    assert.equal(await resolve('/abc'), 'https://qk.rs/n/abc');
});

test('edge routing preserves dedicated hosts and sends only missing paths to templates', async () => {
    const { handle } = await import('../workers/go-qkrs.js');
    const notes = new Map([['/n', 'nathanpuls.com/$'], ['/n/page', 'A real page'], ['/n/link', 'example.org/go']]);
    const run = async (host, path, method = 'GET') => {
        const response = await handle(new Request('https://' + host + '.qk.rs' + path, { method }),
            key => notes.get(key) ?? null, () => new Response(null));
        return response.headers.get('location');
    };
    for (const host of ['x', 'note', 's', 't', 'other.host']) assert.equal(await run(host, '/a'), null);
    assert.equal(await run('n', '/a', 'POST'), null);
    assert.equal(await run('n', '/a/b?ref=x&ref=y'), 'https://nathanpuls.com/a/b?ref=x&ref=y');
    assert.equal(await run('n', '/page'), 'https://qk.rs/n/page');
    assert.equal(await run('n', '/link'), 'https://example.org/go');
    assert.equal(await run('jobs', '/a?b=1'), 'https://qk.rs/jobs/a?b=1');
});
