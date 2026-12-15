import assert from 'node:assert/strict';
import { isolatedDocument, noteReferences, renderNote, renderVariable, standaloneHtml, toggleMarkdownTask } from '../src/lib/render-note.js';

const note = '// private-looking but publicly stored #hidden =hidden\r\nFirst line\r\n  //hide this too\r\nLast line\r\n\r\nhttps://example.org\r\n\r\n```js\r\n// keep in sample code\r\n```\r\n\r\n#shown =shown';
const html = renderNote(note, '/');
assert.match(html, /First line<br>Last line/);
assert.match(html, /href="https:\/\/example.org"/);
assert.match(html, /\/\/ keep in sample code/);
assert.doesNotMatch(html, /private-looking|[#$]hidden|hide this too/);
assert.deepEqual(noteReferences(note), { tags: new Set(['shown']), variables: new Set(['shown']), tooltips: new Set() });
assert.equal(renderNote('// only comment', '/'), '');
assert.doesNotMatch(renderVariable('// hidden\nKept', '/'), /hidden/);
assert.match(renderNote('    // indented code', '/'), /\/\/ indented code/);

const checklist = '- [ ] One\n// Keep this source line\n- [ ] Two';
const rendered = renderNote(checklist, '/', true);
assert.doesNotMatch(rendered, /task-grip/);
assert.match(rendered, /id="note-task-2"/);
assert.match(rendered, /for="note-task-2"/);
assert.equal(toggleMarkdownTask(checklist, 2, true), '- [ ] One\n// Keep this source line\n- [x] Two');

const document = '<!doctype html><html><body><script>\n// JS comment\n</script></body></html>';
assert.ok(standaloneHtml(document));
assert.match(isolatedDocument(document), /\/\/ JS comment/);


const multiline = 'Start\r\n/* Hidden #secret =secret\r\n' + '```' + '\r\n*/\r\nEnd #shown =shown';
assert.match(renderNote(multiline, '/'), /Start<br>End/);
assert.doesNotMatch(renderNote(multiline, '/'), /Hidden|secret/);
assert.deepEqual(noteReferences(multiline), { tags: new Set(['shown']), variables: new Set(['shown']), tooltips: new Set() });
assert.equal(renderNote('/* hidden */', '/'), '');
assert.equal(renderVariable('/* hidden\nmore */\nVisible', '/'), 'Visible');
assert.match(renderNote('/* unclosed\nStill visible', '/'), /Still visible/);
assert.match(renderNote('    /* source example */', '/'), /\/\* source example \*\//);
assert.match(renderNote('```css\n/* keep CSS comment */\n```', '/'), /\/\* keep CSS comment \*\//);
assert.match(renderNote('<style>\n/* in a real style tag */\nbody { color: red; }\n</style>', '/'), /in a real style tag/);
assert.match(renderNote('/* hidden */ has visible suffix', '/'), /has visible suffix/);
const taskAfter = '/* hide\nthis */\n- [ ] Task';
assert.match(renderNote(taskAfter, '/', true), /data-task-line="2"/);
assert.equal(toggleMarkdownTask(taskAfter, 2, true), '/* hide\nthis */\n- [x] Task');
