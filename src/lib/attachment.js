export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const attachmentId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const attachmentPath = /^\/(?:files|x\/attachments)\/([0-9a-f-]{36})$/;

export const fileHref = id => '/files/' + id;
export function attachmentIdFromHref(href) {
    const id = attachmentPath.exec(href)?.[1];
    return attachmentId.test(id ?? '') ? id : null;
}

export function attachmentName(value) {
    const clean = String(value ?? '').replace(/[\x00-\x1f\x7f/\\]/g, '_').trim();
    const name = Array.from(clean).slice(0, 150).join('').toWellFormed();
    return /^\.*$/.test(name) ? 'attachment' : name;
}

export function attachmentLink(name, path) {
    const label = attachmentName(name).replace(/[\\\x60*_[\]{}<>]/g, '\\$&');
    return '[' + label + '](' + path + ')';
}
