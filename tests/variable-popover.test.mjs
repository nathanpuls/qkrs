import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCompletion } from '../src/lib/notes.js';
import { renderNote, noteReferences } from '../src/lib/render-note.js';

test('old dollar syntax is literal and not indexed or suggested', () => {
    const source = '$domains\n\n$$domains\n\n%24domains\n\n$25 and $$25.';
    const markup = renderNote(source, '/');
    assert.match(markup, /\$domains/);
    assert.match(markup, /\$\$domains/);
    assert.match(markup, /%24domains/);
    assert.match(markup, /\$25 and \$\$25/);
    assert.doesNotMatch(markup, /data-(?:variable|note-popover)/);
    assert.deepEqual([...noteReferences(source).variables], []);
    assert.equal(getCompletion('See $$dom', 9), null);
});

test('a valid preview width is consumed while invalid suffixes remain text', () => {
    const markup = renderNote('See +logo:100, +logo:9000 and +logo:20.5.', '/');
    assert.match(markup, /data-note-popover="logo" data-preview-image-width="100"[^>]*>Logo<\/a>,/);
    assert.match(markup, /Logo<\/a>:9000/);
    assert.match(markup, /Logo<\/a>:20\.5/);
    assert.doesNotMatch(markup, /data-preview-image-width="(?:9000|20)"/);
});

test('plus references are tooltips without changing Markdown bullets, code, or arithmetic', () => {
    const source = '+inbox\n\nSee +images/logo:120.\n\n+ A bullet\n\nC++work and +42\n\n`+literal`\n\n\\+example\n\n$plain';
    const markup = renderNote(source, '/');
    assert.match(markup, /data-note-popover="inbox"/);
    assert.match(markup, /data-note-popover="images\/logo" data-preview-image-width="120"/);
    assert.match(markup, /<li>A bullet<\/li>/);
    assert.match(markup, /C\+\+work and \+42/);
    assert.doesNotMatch(markup, /data-note-popover="(?:work|literal|example)"/);
    assert.deepEqual([...noteReferences(source).tooltips], ['inbox', 'images/logo']);
    assert.equal(getCompletion('See +', 5)?.token, '+');
    assert.equal(getCompletion('See +in', 7)?.token, '+in');
});
