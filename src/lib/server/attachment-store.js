import { attachmentId, attachmentName, fileHref, MAX_ATTACHMENT_BYTES } from '../attachment.js';

const key = id => 'qkrs:public-attachment:v1:' + id;
const reply = (status, error) => Response.json({ error }, {
    status, headers: { 'Cache-Control': 'no-store' }
});

export async function createAttachment(request, store, owner) {
    const token = /^Bearer ([\w.-]+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token || !await owner(token)) return reply(403, 'Only the owner can upload files.');
    if (!store) return reply(503, 'File storage is unavailable.');
    if (request.headers.get('content-type') !== 'application/octet-stream') return reply(415, 'Expected a file.');
    const length = Number(request.headers.get('content-length'));
    if (!length || !Number.isSafeInteger(length) || length < 0 || length > MAX_ATTACHMENT_BYTES)
        return reply(413, 'Files must be between 1 byte and 20 MiB.');
    let name;
    try { name = attachmentName(decodeURIComponent(request.headers.get('x-qkrs-filename') ?? '')); }
    catch { return reply(400, 'Invalid filename.'); }
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== length || bytes.byteLength > MAX_ATTACHMENT_BYTES)
        return reply(413, 'Invalid file size.');
    const id = crypto.randomUUID();
    // This KV binding is already provisioned. Use a distinct key prefix and
    // validate full UUIDs; the public handler cannot address other entries.
    await store.put(key(id), bytes, { metadata: { name } });
    return Response.json({ name, path: fileHref(id) }, {
        status: 201, headers: { 'Cache-Control': 'no-store' }
    });
}

export async function downloadAttachment(id, store, { play = false, preview = false, range } = {}) {
    if (!attachmentId.test(id)) return reply(404, 'File not found.');
    if (!store) return reply(503, 'File storage is unavailable.');
    const { value, metadata } = await store.getWithMetadata(key(id), { type: (play || preview) ? 'arrayBuffer' : 'stream' });
    if (!value) return reply(404, 'File not found.');
    const name = attachmentName(metadata?.name);
    if (play) {
        if (!/\.mp3$/i.test(name)) return reply(415, 'This attachment is not an MP3.');
        return playMp3(value, range);
    }
    const pdf = preview && /\.pdf$/i.test(name) && /^%PDF-[12]\.\d(?:\r|\n)/.test(
        new TextDecoder().decode(new Uint8Array(value, 0, Math.min(12, value.byteLength)))
    );
    const fallback = name.replace(/[^\x20-\x7e]|["%]/g, '_');
    const utf8 = encodeURIComponent(name).replace(/['()*]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
    return new Response(value, { headers: {
        'Content-Type': pdf ? 'application/pdf' : 'application/octet-stream',
        'Content-Disposition': (pdf ? 'inline' : 'attachment') + '; filename="' + fallback + '"; filename*=UTF-8\x27\x27' + utf8,
        'X-Content-Type-Options': 'nosniff',
        ...(pdf ? { 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } :
            { 'Content-Security-Policy': "sandbox; default-src 'none'" }),
        'X-Robots-Tag': 'noindex',
        'Cache-Control': 'public, max-age=300'
    } });
}


function playMp3(bytes, requestedRange) {
    const count = bytes.byteLength;
    const headers = new Headers({
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "sandbox; default-src 'none'",
        'X-Robots-Tag': 'noindex',
        'Cache-Control': 'public, max-age=300',
        'Accept-Ranges': 'bytes'
    });
    if (!requestedRange) {
        headers.set('Content-Length', count);
        return new Response(bytes, { headers });
    }
    const match = /^bytes=(\d*)-(\d*)$/i.exec(requestedRange);
    const suffix = match?.[1] === '';
    const start = !match ? NaN : suffix ? Math.max(0, count - Number(match[2])) : Number(match[1]);
    const end = !match ? NaN : suffix || !match[2] ? count - 1 : Math.min(Number(match[2]), count - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= count) {
        headers.set('Content-Range', 'bytes */' + count);
        return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + count);
    headers.set('Content-Length', end - start + 1);
    return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}
