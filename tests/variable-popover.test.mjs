import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCompletion } from '../src/lib/notes.js';
import { renderNote, noteReferences } from '../src/lib/render-note.js';

test('double dollars make a popover trigger, not an inline expansion', () => {
    const source = '$$domains\n\n$domains\n\n$25 and $$25.\n\n`$$literal`';
    const markup = renderNote(source, '/');
    assert.match(markup, /data-note-popover="domains"[^>]*>Domains/);
    assert.match(markup, /data-variable="domains" data-variable-block/);
    assert.match(markup, /\$25 and \$\$25/);
    assert.doesNotMatch(markup, /data-note-popover="literal"/);
    assert.deepEqual([...noteReferences(source).variables], ['domains']);
    assert.equal(getCompletion('See $$dom', 9)?.token, '$$dom');
});


test('a valid preview width is consumed while invalid suffixes remain text', () => {
    const markup = renderNote('See $$logo:100, $$logo:9000 and $$logo:20.5.', '/');
    assert.match(markup, /data-note-popover="logo" data-preview-image-width="100"[^>]*>Logo<\/button>,/);
    assert.match(markup, /Logo<\/button>:9000/);
    assert.match(markup, /Logo<\/button>:20\.5/);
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

test('migration replaces actual tooltip references but leaves other double dollars intact', async () => {
    const { convertTooltipMarkers } = await import('../src/lib/tooltip-migration.js');
    const source = '$$inbox\n\nSee $$images/logo:120.\n\n`$$inbox`\n\n// $$inbox\n\n```sh\necho $$shell\n```\n\n$$42';
    const expected = '+inbox\n\nSee +images/logo:120.\n\n`$$inbox`\n\n// $$inbox\n\n```sh\necho $$shell\n```\n\n$$42';
    assert.equal(convertTooltipMarkers(source, '/'), expected);
    assert.equal(convertTooltipMarkers(expected, '/'), expected);
    assert.equal(renderNote(expected, '/'), renderNote(source, '/'));
    assert.equal(convertTooltipMarkers('<!doctype html><p>$$inbox</p>', '/'), '<!doctype html><p>$$inbox</p>');
});
