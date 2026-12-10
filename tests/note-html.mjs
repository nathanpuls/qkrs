import assert from 'node:assert/strict';
import { renderNote, standaloneHtml } from '../src/lib/render-note.js';

const render = source => renderNote(source, '/');
assert.equal(render('Before <strong>bold</strong> after'), '<p>Before <strong>bold</strong> after</p>\n');
assert.match(render('Intro\n<details>\n<summary>More</summary>\n<p>Body</p>\n</details>\nAfter'),
    /<p>Intro<\/p>\n<details>\s*<summary>More<\/summary>\s*<p>Body<\/p>\s*<\/details>\n<p>After<\/p>/);
assert.match(render('<table><tr><td>One</td></tr></table>'), /<table><tbody><tr><td>One<\/td><\/tr><\/tbody><\/table>/);
assert.match(render('`<details>sample</details>`'), /<code>&lt;details&gt;sample&lt;\/details&gt;<\/code>/);
assert.match(render('```html\n<div>Show source</div>\n```'), /&lt;div&gt;Show source&lt;\/div&gt;/);
assert.match(render('<div>Incomplete'), /&lt;div&gt;Incomplete/);
assert.match(render('<div><strong>Missing end tag</div>'), /&lt;div&gt;/);
assert.match(render('<strong style="display:none" class="note-variable" onclick="noop">Visible</strong>'), /<strong>Visible<\/strong>/);
assert.doesNotMatch(render('<div><script>ignored</script></div>'), /<script>/);
assert.doesNotMatch(render('<div><iframe title="no"></iframe></div>'), /<iframe/);
assert.doesNotMatch(render('<strong>ok <a href="ftp://example.org">link</a></strong>'), /href=/);
assert.match(render('<a href="https://example.org/?x=1&amp;y=2">link</a>'), /href="https:\/\/example.org\/\?x=1&amp;y=2"/);
assert.equal(render('// <details>hidden</details>'), '');
assert.ok(standaloneHtml('<!doctype html><html><body><script>1</script></body></html>'));

const mixedPage = render('Intro\n<!doctype html>\n<html><head><title>Example</title></head><body><h1>Inside</h1></body></html>\nStill a note');
assert.match(mixedPage, /^<p>Intro<\/p>\n<iframe title="Embedded HTML page" sandbox="allow-scripts"/);
assert.match(mixedPage, /srcdoc="&lt;!doctype html&gt;.*Content-Security-Policy/);
assert.match(mixedPage, /&lt;h1&gt;Inside&lt;\/h1&gt;.*<\/iframe>\n<p>Still a note<\/p>/);
