import assert from 'node:assert/strict';
import { isolatedDocument, moveMarkdownTask, noteReferences, renderNote, renderVariable, standaloneHtml, toggleMarkdownTask } from '../src/lib/render-note.js';

const note = '// private-looking but publicly stored #hidden $hidden\r\nFirst line\r\n  //hide this too\r\nLast line\r\n\r\nhttps://example.org\r\n\r\n```js\r\n// keep in sample code\r\n```\r\n\r\n#shown $shown';
const html = renderNote(note, '/');
assert.match(html, /First line<br>Last line/);
assert.match(html, /href="https:\/\/example.org"/);
assert.match(html, /\/\/ keep in sample code/);
assert.doesNotMatch(html, /hidden|hide this too/);
assert.deepEqual(noteReferences(note), { tags: new Set(['shown']), variables: new Set(['shown']) });
assert.equal(renderNote('// only comment', '/'), '');
assert.doesNotMatch(renderVariable('// hidden\nKept', '/'), /hidden/);
assert.match(renderNote('    // indented code', '/'), /\/\/ indented code/);

const checklist = '- [ ] One\n// Keep this source line\n- [ ] Two';
const rendered = renderNote(checklist, '/', true);
assert.match(rendered, /data-task-group="0" data-task-line="2"/);
assert.match(rendered, /id="note-task-2"/);
assert.match(rendered, /for="note-task-2"/);
assert.equal(toggleMarkdownTask(checklist, 2, true), '- [ ] One\n// Keep this source line\n- [x] Two');
assert.equal(moveMarkdownTask(checklist, [0, 2], 2, 0), '- [ ] Two\n// Keep this source line\n- [ ] One');

const document = '<!doctype html><html><body><script>\n// JS comment\n</script></body></html>';
assert.ok(standaloneHtml(document));
assert.match(isolatedDocument(document), /\/\/ JS comment/);
