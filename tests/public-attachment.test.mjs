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
