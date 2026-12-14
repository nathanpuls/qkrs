import test from 'node:test';
import assert from 'node:assert/strict';
import { noteReferences, renderNote, renderVariable } from '../src/lib/render-note.js';

test('a variable on its own line is a block and stays indexed', () => {
    const source = 'Before\n$arnp\nAfter';
    assert.match(renderNote(source, '/'), /<p>Before<\/p>\n<div class="note-variable" data-variable="arnp" data-variable-block>\$arnp<\/div>\n<p>After<\/p>/);
    assert.deepEqual([...noteReferences(source).variables], ['arnp']);
});

test('an included note keeps headings, lists, links and code blocks', () => {
    const source = '# License\n\n## Steps\n\n1. **Apply**\n2. [Read more](/more)\n\n    example';
    const html = renderVariable(source, '/arnp', true);
    assert.match(html, /<h1>License<\/h1>/);
    assert.match(html, /<h2>Steps<\/h2>/);
    assert.match(html, /<ol>\s*<li><strong>Apply<\/strong><\/li>/);
    assert.match(html, /href="\/more">Read more/);
    assert.match(renderVariable('    example', '/arnp', true), /<pre><code>example/);
    assert.match(renderVariable('- [ ] Apply', '/arnp', true), /<input[^>]+disabled/);
});

test('inline variables, hidden lines and code samples retain their behavior', () => {
    const html = renderNote('About $arnp today\n\n// $hidden\n\n    $literal', '/');
    assert.match(html, /About <span class="note-variable" data-variable="arnp">\$arnp<\/span> today/);
    assert.doesNotMatch(html, /data-variable="(?:hidden|literal)"/);
    assert.match(html, /<pre><code>\$literal/);
    assert.doesNotMatch(renderVariable('# Still inline', '/arnp'), /<h1>/);
});
