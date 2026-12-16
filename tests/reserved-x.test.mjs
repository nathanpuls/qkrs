import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePath, needsDocumentNavigation } from '../src/lib/notes.js';
import { renderNote } from '../src/lib/render-note.js';

test('X application paths are reserved, without reserving ordinary notes beginning with x', () => {
    for (const path of ['/x/duck-favicon.svg', '/images/purse-pective.png', '/images/fd469c55-4122-48df-88d6-64839b7d9414.png', '/X/custom/Nested', 'x/notes']) {
        assert.equal(normalizePath(path), null);
    }
    for (const path of ['/', '/x', '/x/shortcuts', '/x/images', '/xmas', '/images', '/images/purse-pective', '/projects/x/notes']) assert.equal(normalizePath(path), path);
    assert.equal(needsDocumentNavigation('/x/duck-favicon.svg'), true);
    assert.equal(needsDocumentNavigation('https://qk.rs/x/duck-favicon.svg'), true);
    assert.equal(needsDocumentNavigation('https://example.com/x/duck-favicon.svg'), false);
    assert.equal(needsDocumentNavigation('/x/pages'), false);
    assert.equal(needsDocumentNavigation('/x/hashtag/?tag=jobs'), false);
});

test('shorthand, explicit Markdown, and HTML links navigate to whole file URLs', () => {
    const html = renderNote([
        '/x/duck-favicon.svg',
        '[Vector](/x/duck-favicon.svg)',
        '<a href="/x/duck-favicon.svg">Open file</a>',
        '/x/duck-favicon.svg?v=2&size=32'
    ].join('\n\n'), '/');
    assert.equal([...html.matchAll(/href="\/x\/duck-favicon\.svg[^"]*" data-sveltekit-reload/g)].length, 4);
    assert.match(html, /href="\/x\/duck-favicon\.svg\?v=2&amp;size=32"/);
});
