import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchDailyVerse } from '../src/lib/server/verse-of-the-day.js';
import { renderNote } from '../src/lib/render-note.js';

test('reads the official feed as text with an official source link', async () => {
    const result = await fetchDailyVerse(async (url, options) => {
        assert.match(url, /^https:\/\/www\.biblegateway\.com\/votd\/get\//);
        assert.equal(options.redirect, 'manual');
        return Response.json({ votd: {
            rawtext: ' Example verse. ', reference: 'Luke 1:30–33', version_id: 'NIV',
            text: '<script>unsafe</script>', permalink: 'https://unrelated.test/'
        } });
    });
    assert.equal(result.text, 'Example verse.');
    assert.equal(result.reference, 'Luke 1:30–33');
    assert.equal(new URL(result.url).origin, 'https://www.biblegateway.com');
    await assert.rejects(fetchDailyVerse(() => Response.redirect('https://unrelated.test/')));
    await assert.rejects(fetchDailyVerse(() => new Response('bad data')));
    await assert.rejects(fetchDailyVerse(() => Response.json({ votd: {} })));
});

test('the verse command inserts a block without affecting Markdown or code', () => {
    const markup = renderNote('# Bible\n\n@verse-of-the-day\n\nA note.', '/bible');
    assert.match(markup, /<h1>Bible<\/h1>/);
    assert.match(markup, /data-note-daily-verse/);
    assert.match(markup, /<p>A note.<\/p>/);
    assert.doesNotMatch(renderNote('```\n@verse-of-the-day\n```', '/bible'), /data-note-daily-verse/);
});
