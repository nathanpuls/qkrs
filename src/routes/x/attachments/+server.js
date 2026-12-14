import { createAttachment } from '$lib/server/attachment-store.js';
import { isFirebaseOwner } from '$lib/server/owner-firebase.js';

export async function POST({ request, platform, fetch }) {
    try {
        return await createAttachment(request, platform?.env?.OAUTH_KV, token => isFirebaseOwner(token, fetch));
    } catch {
        return Response.json({ error: 'Could not store the file. Try again.' }, {
            status: 503, headers: { 'Cache-Control': 'no-store' }
        });
    }
}
