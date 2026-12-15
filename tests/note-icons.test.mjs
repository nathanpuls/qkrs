import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNote } from '../src/lib/render-note.js';

test('known inline Lucide icons render as decorative SVG, code and unknown names stay literal', () => {
    const page = '/x/shortcuts';
    const shown = renderNote('Before :lucide-search: after. `S`', page);
    assert.match(shown, /<svg[^>]+lucide-search[^>]+aria-hidden="true"/);
    assert.match(shown, /<code[^>]*>S<\/code>/);
    for (const source of ['`:lucide-search:`', ':lucide-unknown:', ':lucide-search" onclick=alert(1):']) {
        assert.doesNotMatch(renderNote(source, page), /<svg/);
    }
});
