import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteAppearance } from '../src/lib/notes.js';
import { isolatedDocument, renderNote, standaloneHtml } from '../src/lib/render-note.js';

test('only a standalone @dark at the top or bottom sets the theme', () => {
    const dark = '\r\n@dark\r\nHello';
    assert.deepEqual(noteAppearance(dark), { dark: true, hideBreadcrumbs: false, grid: false, textExpander: false, earthquake: false, source: '\nHello', directiveLines: [1] });
    assert.equal(renderNote(dark, '/dark'), '<p>Hello</p>\n');
    assert.equal(renderNote('Hello\n@dark', '/dark'), '<p>Hello</p>\n');
    assert.deepEqual(noteAppearance('@dark\nHello\n@dark').directiveLines, [0, 2]);
    for (const literal of ['    @dark', '\t@dark', 'Write @dark', '```\n@dark\n```', '@darkness', 'Before\n@dark\nAfter', '```\n@dark', '~~~\n@dark', '\\@dark']) {
        assert.equal(noteAppearance(literal).dark, false);
        assert.match(renderNote(literal, '/normal'), /@dark/);
    }
});

test('the theme supports standalone HTML and preserves original task line offsets', () => {
    const html = '@dark\n<!doctype html><html><body>After hours</body></html>';
    assert.equal(standaloneHtml(html), true);
    assert.match(isolatedDocument(html), /color-scheme:dark;background:#000;color:#fff/);
    assert.doesNotMatch(isolatedDocument(html), /@dark/);
    assert.match(renderNote('@dark\n\n- [ ] Check me', '/dark', true), /data-task-line="2"/);
});

test('hide-breadcrumbs and dark combine at the edges and stay literal inside fenced code', () => {
    assert.deepEqual(noteAppearance('@hide-breadcrumbs\n@dark\nText'), { dark: true, hideBreadcrumbs: true, grid: false, textExpander: false, earthquake: false, source: 'Text', directiveLines: [0, 1] });
    assert.deepEqual(noteAppearance('Text\n@dark\n@hide-breadcrumbs').directiveLines, [1, 2]);
    assert.equal(noteAppearance('Text\n```\n@hide-breadcrumbs').hideBreadcrumbs, false);
    assert.match(renderNote('@hide-breadcrumbs\nText', '/normal'), /<p>Text<\/p>/);
});
