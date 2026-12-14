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
