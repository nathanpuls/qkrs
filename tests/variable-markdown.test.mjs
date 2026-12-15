import test from 'node:test';
import assert from 'node:assert/strict';
import { noteReferences, renderNote, renderVariable } from '../src/lib/render-note.js';

test('a variable on its own line is a block and stays indexed', () => {
    const source = 'Before\n$arnp\nAfter';
    assert.match(renderNote(source, '/'), /<p>Before<\/p>\n<div class="note-variable" data-variable="arnp" data-variable-block>\$arnp<\/div>\n<p>After<\/p>/);
    assert.deepEqual([...noteReferences(source).variables], ['arnp']);
});

test('an included note keeps headings, lists, links and code blocks', () => {
    const source = '# License\n\n## Steps\n\n1. **Apply**\n2. [Read more](/more)';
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
test('an optional colon width keeps the original variable name and hyphenated pages', () => {
    const source = '$pic:200\n\nInline $pic:320.\n\n$pic-200\n\n$$pic:250';
    const html = renderNote(source, '/');
    assert.match(html, /data-variable="pic" data-variable-block data-variable-width="200"/);
    assert.match(html, /data-variable="pic" data-variable-width="320"/);
    assert.match(html, /data-variable="pic-200" data-variable-block/);
    assert.match(html, /data-note-popover="pic" data-preview-image-width="250"[^>]*>Pic<\/button>/);
    assert.deepEqual([...noteReferences(source).variables], ['pic', 'pic-200']);
    assert.doesNotMatch(renderNote('$pic:0 $pic:8193 $pic:200.5', '/'), /data-variable-width/);
    assert.match(renderVariable('https://example.test/pic.jpg', '/pic', false, true), /<img[^>]*pic.jpg/);
});

test('variables consume a complete nested path in block and inline views', () => {
    const ref = '$countdown-to-christmas/js';
    assert.match(renderNote(ref, '/'), /data-variable="countdown-to-christmas\/js" data-variable-block/);
    assert.match(renderNote('Before ' + ref + ' after', '/'), /data-variable="countdown-to-christmas\/js"/);
    assert.match(renderNote('$$photos/elf:100', '/'), /data-note-popover="photos\/elf" data-preview-image-width="100"/);
    assert.deepEqual(noteReferences(ref + '\n\n$$photos/elf').variables, new Set(['countdown-to-christmas/js', 'photos/elf']));
    assert.doesNotMatch(renderNote('$x/shortcuts', '/'), /data-variable/);
});
