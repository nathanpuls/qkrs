import { downloadAttachment } from '$lib/server/attachment-store.js';

export function GET({ params, platform, request, url }) {
    return downloadAttachment(params.id, platform?.env?.OAUTH_KV, {
        play: url.searchParams.get('play') === '1', preview: url.searchParams.get('preview') === '1', range: request.headers.get('range')
    });
}
