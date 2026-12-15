import { json } from '@sveltejs/kit';
import { fetchInboxCell } from '$lib/server/trigger-inbox.js';

const headers = { 'cache-control': 'no-store' };

export async function GET({ fetch }) {
    try {
        return json({ content: await fetchInboxCell(fetch) }, { headers });
    } catch {
        return json({ error: 'Trigger Search inbox unavailable' }, { status: 502, headers });
    }
}
