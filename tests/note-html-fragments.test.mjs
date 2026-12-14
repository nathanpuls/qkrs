import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import { parseFragment } from 'parse5';
import { installNoteHtml } from '../src/lib/note-html.js';

const render = (source) => {
    const markdown = MarkdownIt({ html: false });
    installNoteHtml(markdown, content => '<!doctype html>' + content);
    return markdown.render(source);
};
const elements = (markup, tag) => parseFragment(markup).childNodes.filter(node => node.tagName === tag);
const attr = (node, name) => node.attrs.find(item => item.name === name)?.value;

test('a bare section with a style attribute renders in an isolated frame without a full document', () => {
    const html = render('<section style="color: navy"><h1>Duck library</h1></section>');
    const [frame] = elements(html, 'iframe');
    assert.ok(frame);
    assert.equal(attr(frame, 'sandbox'), 'allow-scripts');
    assert.equal(attr(frame, 'referrerpolicy'), 'no-referrer');
    assert.match(attr(frame, 'srcdoc'), /<section style="color: navy"><h1>Duck library<\/h1><\/section>/);
});

test('SVG, custom elements, and unlisted void tags work without a style or script tag', () => {
    const source = '<duck-note><svg viewBox="0 0 20 20"><circle r="5" cx="10" cy="10"/></svg><input></duck-note>';
    const [frame] = elements(render(source), 'iframe');
    assert.ok(frame);
    assert.ok(attr(frame, 'srcdoc').includes(source));
});

test('regular note markup stays inline and Markdown after a snippet still renders', () => {
    const html = render('<details><summary>Reply</summary><p>Quack.</p></details>\n\n<section>Duck</section>\n\n**Back to the note.**');
    assert.equal(elements(html, 'details').length, 1);
    assert.equal(elements(html, 'iframe').length, 1);
    assert.match(html, /<strong>Back to the note\.<\/strong>/);
});

test('explicit HTML inside a fenced code sample does not run', () => {
    const source = '\x60\x60\x60html\n<section>Duck</section>\n\x60\x60\x60';
    const html = render(source);
    assert.equal(elements(html, 'iframe').length, 0);
    assert.match(html, /&lt;section&gt;/);
});
