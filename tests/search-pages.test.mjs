import test from 'node:test';
import assert from 'node:assert/strict';
import { findPages, searchableNotes, searchQueryFor } from '../src/lib/search-pages.js';

const notes = [
    { path: '/', content: 'https://example.org/catalog' },
    { path: '/ce', content: 'Keep a log of completed courses.' },
    { path: '/license', content: 'Logins and a catalog' },
    { path: '/jobs/log', content: '' },
    { path: '/logo', content: '' },
    { path: '/log', content: '' },
    { path: '/ce/course-options', content: '' },
    { path: '/💡ideas', content: '' },
];

const search = query => findPages(notes, searchQueryFor(query)).map(note => note.path);

test('log ranks exact paths and title matches ahead of relevant note text', () => {
    assert.deepEqual(search('log'), ['/log', '/jobs/log', '/logo', '/ce']);
});
test('supports root, nested paths, multiword names, emoji and no matches', () => {
    assert.deepEqual(search('/'), ['/']);
    assert.deepEqual(search(' /JOBS/log/ '), ['/jobs/log']);
    assert.deepEqual(search('course options'), ['/ce/course-options']);
    assert.deepEqual(search('💡'), ['/💡ideas']);
    assert.deepEqual(search('zzzz'), []);
});


test('the saved-note index ignores empty and whitespace-only pages', () => {
    const indexed = searchableNotes([...notes, { path: '/tabs', content: ' \t\n' }]);
    assert.deepEqual(findPages(indexed, 'log').map(page => page.path), ['/ce']);
    assert.deepEqual(findPages(indexed, 'tabs'), []);
    assert.equal(indexed.some(page => page.path === '/log'), false);
});
