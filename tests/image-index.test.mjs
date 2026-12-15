import test from 'node:test';
import assert from 'node:assert/strict';
import { imageIndexEntries } from '../src/lib/image-index.js';

test('lists unreferenced uploads and groups duplicate links with their page names', () => {
    const id = 'fd469c55-4122-48df-88d6-64839b7d9414';
    const spare = '43b52a2a-8ef6-424d-908a-5c9e1ecd9194';
    const uploaded = `https://qk.rs/x/images/${id}.png`;
    const staticUrl = 'https://qk.rs/x/page-images/purse-pective.png';
    const rows = imageIndexEntries([
        { path: '/family/recent', content: uploaded },
        { path: '/archive', content: '<!doctype html><html><body><img src="' + uploaded + '?v=2"></body></html>' },
        { path: '/images/purse-pective', content: staticUrl },
        { path: '/code', content: '`<img src="https://example.test/not-an-image-here.png">`' },
        { path: '/invalid', content: '<!doctype html><img src="javascript:bad" /><img src="data:image/png;base64,a" />' }
    ], [id, spare, 'not-an-id']);
    assert.deepEqual(rows.map(({url,text}) => [url,text]), [
        [uploaded, 'archive · family/recent'],
        ['https://qk.rs/x/images/' + spare + '.png', 'Image 43b52a2a'],
        [staticUrl, 'images/purse-pective']
    ]);
});

test('the index marker is a standalone note block, not a fenced example', async () => {
    const { renderNote } = await import('../src/lib/render-note.js');
    assert.match(renderNote('Intro\n@images\nOut', '/notes'), /data-note-image-index/);
    assert.doesNotMatch(renderNote('```\n@images\n```', '/notes'), /data-note-image-index/);
    assert.doesNotMatch(renderNote('`@images` and text.', '/notes'), /data-note-image-index/);
});
