import { attachmentId, attachmentName, MAX_ATTACHMENT_BYTES } from '../attachment.js';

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
    return Response.json({ name, path: '/x/attachments/' + id }, {
        status: 201, headers: { 'Cache-Control': 'no-store' }
    });
}

export async function downloadAttachment(id, store) {
    if (!attachmentId.test(id)) return reply(404, 'File not found.');
    if (!store) return reply(503, 'File storage is unavailable.');
    const { value, metadata } = await store.getWithMetadata(key(id), { type: 'stream' });
    if (!value) return reply(404, 'File not found.');
    const name = attachmentName(metadata?.name);
    const fallback = name.replace(/[^\x20-\x7e]|["%]/g, '_');
    const utf8 = encodeURIComponent(name).replace(/['()*]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
    return new Response(value, { headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="' + fallback + '"; filename*=UTF-8\x27\x27' + utf8,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "sandbox; default-src 'none'",
        'X-Robots-Tag': 'noindex',
        'Cache-Control': 'public, max-age=300'
    } });
}
