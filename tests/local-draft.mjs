import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearDraft, draftKey, getDraft, setDraft } from '../src/lib/local-draft.js';

test('stores the precise unsaved source and original base by page', () => {
    const map = new Map();
    const storage = () => ({
        getItem: k => map.get(k) ?? null,
        setItem: (k, v) => map.set(k, v),
        removeItem: k => map.delete(k)
    });
    const draft = { base: null, content: '# Untitled\n\n' };
    assert.equal(setDraft(storage, '/a', draft), true);
    assert.deepEqual(getDraft(storage, '/a'), draft);
    assert.equal(getDraft(storage, '/b'), null);
    const newer = { base: '# Untitled\n\n', content: '# Newer' };
    setDraft(storage, '/a', newer);
    clearDraft(storage, '/a', draft);
    assert.deepEqual(getDraft(storage, '/a'), newer);
    clearDraft(storage, '/a', newer);
    assert.equal(map.has(draftKey('/a')), false);
});

test('cannot mistake a disabled browser store for a saved backup', () => {
    const storage = () => { throw new Error('disabled'); };
    assert.equal(getDraft(storage, '/note'), null);
    assert.equal(setDraft(storage, '/note', { base: '', content: 'text' }), false);
});
