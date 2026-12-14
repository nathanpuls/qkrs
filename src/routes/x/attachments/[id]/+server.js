import { downloadAttachment } from '$lib/server/attachment-store.js';

export function GET({ params, platform }) {
    return downloadAttachment(params.id, platform?.env?.OAUTH_KV);
}
