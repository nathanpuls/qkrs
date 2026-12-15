import { fetchDailyVerse } from '$lib/server/verse-of-the-day.js';

export async function GET({ fetch }) {
    try {
        return Response.json(await fetchDailyVerse(fetch), {
            headers: { 'Cache-Control': 'public, max-age=300, s-maxage=900' }
        });
    } catch {
        return Response.json({ error: 'Verse of the day unavailable.' }, {
            status: 503, headers: { 'Cache-Control': 'no-store' }
        });
    }
}
