import { QKRS_TRIGGER_INBOX_SHEET } from '$env/static/private';
import { json } from '@sveltejs/kit';
import { fetchInboxCell } from '$lib/server/trigger-inbox.js';

const headers = { 'cache-control': 'no-store' };

export async function GET() {
    if (!QKRS_TRIGGER_INBOX_SHEET) return json({ error: 'Inbox feed not configured' }, { status: 503, headers });
    try {
        return json({ content: await fetchInboxCell(globalThis.fetch, QKRS_TRIGGER_INBOX_SHEET) }, { headers });
    } catch {
        return json({ error: 'Trigger Search inbox unavailable' }, { status: 502, headers });
    }
}
