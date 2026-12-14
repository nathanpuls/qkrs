import { error } from '@sveltejs/kit';
import { databaseUrl } from '$lib/server/public-note.js';

export async function GET({ params, fetch }) {
    const id = params.file.slice(0, -4);
    const response = await fetch(databaseUrl('qkrsImages/' + id), { signal: AbortSignal.timeout(8000) });
    if (!response.ok) error(502);
    const data = await response.json();
    if (!data?.startsWith('iVBORw0KGgo')) error(404);
    return new Response(Uint8Array.from(atob(data), c => c.charCodeAt(0)), {
        headers: { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'public, max-age=31536000, immutable' }
    });
}
