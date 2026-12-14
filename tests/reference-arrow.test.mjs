import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageReferenceAt } from '../src/lib/notes.js';

test('the edit arrow follows a complete variable or slash reference, including width suffixes', () => {
    const line = '$$domains\n/pic\n$logo:300';
    assert.deepEqual(pageReferenceAt(line, line.length), {start:15,end:24,path:'/logo',variable:true});
    assert.equal(pageReferenceAt(line, line.indexOf('pic') + 2)?.path, '/pic');
    assert.equal(pageReferenceAt(line, 2)?.path, '/domains');
    assert.equal(pageReferenceAt('/p/💡', '/p/💡'.length)?.path, '/p/💡');
    for (const text of ['$25','/x/obsolete','https://qk.rs/pic','`$code`']) {
        assert.equal(pageReferenceAt(text, text.length), null);
    }
});
