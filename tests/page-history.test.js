import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHistory } from '../src/lib/page-history.js';

test('typing coalesces until a pause, selection change or paste', () => {
    const h = pageHistory('');
    const type = (text, start, time) => h.record(text, start + 1, { type: 'insertText', start, end: start }, time);
    type('a', 0, 10);
    type('ab', 1, 30);
    type('abc', 2, 1000);
    type('zabc', 0, 1100);
    h.record('paste', 5, { type: 'insertFromPaste', start: 0, end: 4 });
    assert.deepEqual(h.entries.map(entry => entry.text), ['', 'ab', 'abc', 'zabc', 'paste']);
    assert.equal(h.move(-1).text, 'zabc');
    assert.equal(h.move(1).text, 'paste');
});

test('redo survives a round trip and new edits discard redo', () => {
    const h = pageHistory('a');
    h.record('b');
    h.record('c');
    h.move(-1);
    const data = JSON.parse(JSON.stringify(h.snapshot()));
    const reopened = pageHistory('b', data);
    assert.equal(reopened.move(1).text, 'c');
    reopened.move(-1);
    reopened.record('d');
    assert.equal(reopened.move(1), null);
    assert.equal(reopened.current.text, 'd');
    assert.equal(reopened.move(-1).text, 'b');
});

test('keep 20 undo steps, including across a remote change', () => {
    const h = pageHistory('0');
    for (let i = 1; i <= 50; i++) h.record(String(i));
    const reopened = pageHistory('from another device', h.snapshot());
    assert.equal(reopened.current.text, 'from another device');
    for (let i = 50; i >= 31; i--) assert.equal(reopened.move(-1).text, String(i));
    assert.equal(reopened.move(-1), null);
});
