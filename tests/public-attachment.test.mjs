import assert from 'node:assert/strict';
import test from 'node:test';
import { attachmentLink, MAX_ATTACHMENT_BYTES } from '../src/lib/attachment.js';
import { createAttachment, downloadAttachment } from '../src/lib/server/attachment-store.js';
import { renderNote, standaloneMedia } from '../src/lib/render-note.js';

test('accepts owner upload and returns bytes to anyone as a sandboxed download', async () => {
    const records = new Map();
    const store = {
        put: async (key, value, {metadata}) => records.set(key, {value, metadata}),
        getWithMetadata: async key => records.get(key) ?? {value:null}
    };
    const req = (auth, length = 12) => new Request('https://qk.rs/x/attachments', {
        method:'POST', headers: {
            authorization: auth, 'content-type':'application/octet-stream', 'content-length':String(length),
            'x-qkrs-filename':encodeURIComponent('Café [v2].pdf\n')
        }, body: 'example file'
    });
    const owner = async token => token === 'correct.owner.token';
    assert.equal((await createAttachment(req('Bearer wrong.token'), store, owner)).status, 403);
    assert.equal((await createAttachment(req('Bearer correct.owner.token', MAX_ATTACHMENT_BYTES + 1), store, owner)).status, 413);
    assert.equal(records.size, 0);
    const upload = await createAttachment(req('Bearer correct.owner.token'), store, owner);
    assert.equal(upload.status, 201);
    const {name,path} = await upload.json();
    assert.match(renderNote(attachmentLink(name,path), '/'), /download="">Café \[v2\]\.pdf_<\/a>/);
    assert.equal((await downloadAttachment('oauth:private',store)).status,404);
    const response = await downloadAttachment(path.split('/').pop(), store);
    assert.equal(await response.text(),'example file');
    assert.equal(response.headers.get('content-type'),'application/octet-stream');
    assert.match(response.headers.get('content-disposition'),/^attachment;.*Caf%C3%A9/);
    assert.equal(response.headers.get('x-content-type-options'),'nosniff');
});

test('recognizes both exact Gemini image endpoints without changing download URLs', () => {
    for (const prefix of ['gg-dl','rd-gg-dl']) {
        const url = 'https://lh3.googleusercontent.com/' + prefix + '/Ab_cd-Ef=s1344-rw';
        assert.deepEqual(standaloneMedia(url), { kind:'image', src:url });
    }
    assert.equal(standaloneMedia('https://other.test/gg-dl/Ab_cd-Ef=s1344-rw'), null);
});

test('existing MP3 attachment links get a player; playback has byte ranges', async () => {
    const id = '9e319520-c67d-45ae-b5d7-4d961104eaac';
    const stored = name => ({
        getWithMetadata: async () => ({value:new TextEncoder().encode('0123456789').buffer, metadata:{name}})
    });
    const html = renderNote('[Song \\[mix\\].MP3](/x/attachments/' + id + ')', '/');
    assert.match(html, /<audio [^>]*\?play=1[^>]*aria-label="Song \[mix\].MP3"/);
    assert.match(html, /download>Download Song \[mix\].MP3/);
    assert.doesNotMatch(renderNote('[Notes.pdf](/x/attachments/' + id + ')', '/'), /<audio/);
    assert.equal((await downloadAttachment(id, stored('Notes.pdf'), {play:true})).status, 415);
    const playback = await downloadAttachment(id, stored('Song.mp3'), {play:true, range:'bytes=2-5'});
    assert.equal(playback.status,206);
    assert.equal(playback.headers.get('content-type'),'audio/mpeg');
    assert.equal(playback.headers.get('content-range'),'bytes 2-5/10');
    assert.equal(await playback.text(),'2345');
    assert.equal(await (await downloadAttachment(id, stored('Song.mp3'), {play:true, range:'bytes=-3'})).text(),'789');
    assert.equal((await downloadAttachment(id, stored('Song.mp3'), {play:true, range:'bytes=99-'})).status,416);
    const full = await downloadAttachment(id, stored('Song.mp3'), {play:true});
    assert.equal(full.headers.get('content-length'),'10');
    assert.equal(await full.text(),'0123456789');
});

test('only genuine PDF uploads can be opened inline, with a separate download', async () => {
    const id = '9e319520-c67d-45ae-b5d7-4d961104eaac';
    const path = '/files/' + id;
    const pdf = new TextEncoder().encode('%PDF-1.7\n% sample').buffer;
    const store = (name, value) => ({ getWithMetadata: async () => ({value, metadata: {name}}) });
    const inline = await downloadAttachment(id, store('Budget.pdf', pdf), {preview: true});
    assert.equal(inline.headers.get('content-type'), 'application/pdf');
    assert.match(inline.headers.get('content-disposition'), /^inline;/);
    assert.deepEqual(await inline.arrayBuffer(), pdf);
    const file = await downloadAttachment(id, store('Budget.pdf', pdf));
    assert.match(file.headers.get('content-disposition'), /^attachment;/);
    const mislabeled = await downloadAttachment(id, store('Fake.pdf', new TextEncoder().encode('<b>not a PDF</b>').buffer), {preview: true});
    assert.equal(mislabeled.headers.get('content-type'), 'application/octet-stream');
    const word = await downloadAttachment(id, store('Budget.docx', pdf), {preview: true});
    assert.match(word.headers.get('content-disposition'), /^attachment;/);
    for (const href of [path, '/x/attachments/' + id]) {
        const html = renderNote(attachmentLink('Budget.pdf', href), '/files');
        assert.ok(html.includes('href="' + path + '?preview=1" data-sveltekit-reload="">Budget.pdf</a>'));
        assert.ok(html.includes('href="' + path + '" aria-label="Download Budget.pdf"'));
        assert.match(html, /lucide-download/);
        assert.doesNotMatch(html, /target="_blank"/);
    }
    assert.doesNotMatch(renderNote(attachmentLink('Budget.docx', path), '/files'), /preview=1|lucide-download/);
});
