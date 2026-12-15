import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchInboxCell, singleCsvCell } from '../src/lib/server/trigger-inbox.js';
import { renderInboxFragment } from '../src/lib/live-inbox.js';
import { inboxHtml } from '../src/lib/note-html.js';
import { renderNote, renderVariable } from '../src/lib/render-note.js';
const fakeSheet = 'this_is_a_fake_spreadsheet_id';

test('the feed reads exactly Inbox B2 and preserves multiline HTML, commas and quotes', async () => {
    const result = await fetchInboxCell(async (url, options) => {
        assert.equal(options.redirect, 'manual');
        const query = new URL(url).searchParams;
        assert.equal(query.get('gid'), '136235642');
        assert.equal(query.get('range'), 'B2');
        assert.equal(query.get('headers'), '0');
        return new Response('"<p>Hello, ""friend""</p>\nNext line"\r\n', {headers:{'content-type':'text/csv; charset=utf-8'}});
    }, fakeSheet);
    assert.equal(result, '<p>Hello, "friend"</p>\nNext line');
    assert.equal(singleCsvCell('""\n'), '');
    for (const csv of ['a,b', '"a"\n"b"', '"a","b"']) assert.throws(() => singleCsvCell(csv));
    await assert.rejects(fetchInboxCell(async () => new Response('<html>Sign in</html>', {headers:{'content-type':'text/html'}}), fakeSheet));
    await assert.rejects(fetchInboxCell(() => assert.fail('must not fetch'), undefined));
});
test('direct and embedded views accept the same live marker without executing sheet content', () => {
    assert.match(renderNote('@trigger-inbox', '/trigger-search'), /data-trigger-inbox/);
    assert.match(renderVariable('@trigger-inbox', '/trigger-search', true), /data-trigger-inbox/);
    assert.match(renderNote('=trigger-search', '/inbox'), /data-variable="trigger-search"/);
    assert.match(inboxHtml('<details><summary>Case</summary><p>Note</p></details>'), /<summary>Case<\/summary>/);
    assert.equal(inboxHtml('<script>not executed</script>'), null);
    assert.doesNotMatch(inboxHtml('<p onclick="no()">Note</p>'), /onclick/);
});

test('the live feed embeds standalone image URLs without treating arbitrary text as HTML', () => {
    const image = 'https://qk.rs/x/images/example.png?size=200&download=0';
    assert.match(renderInboxFragment(image), /<img data-note-image src="https:\/\/qk\.rs\/x\/images\/example\.png\?size=200&amp;download=0"/);
    assert.match(renderInboxFragment('qk.rs/x/duck-favicon.svg'), /<img data-note-image/);
    assert.match(renderInboxFragment('<img src="/local.png" onerror="no()">'), /<img src="\/local.png"/);
    assert.doesNotMatch(renderInboxFragment('<img src="/local.png" onerror="no()">'), /onerror/);
    for (const text of ['Image', 'javascript:alert(1).png', 'https://example.com/ordinary-link', '<script>no()</script>']) {
        assert.equal(renderInboxFragment(text), null);
    }
});
