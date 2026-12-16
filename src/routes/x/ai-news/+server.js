import { fetchAiNews } from '$lib/server/ai-news.js';

const headers = {
    'X-Content-Type-Options': 'nosniff'
};

export async function GET({ fetch, request, platform }) {
    const cache = platform?.caches?.default ?? globalThis.caches?.default;
    const cacheKey = new Request(new URL('/x/ai-news', request.url));
    if (cache) {
        const existing = await cache.match(cacheKey).catch(() => null);
        if (existing) return existing;
    }

    try {
        const response = Response.json({ stories: await fetchAiNews(fetch) }, {
            headers: { ...headers, 'Cache-Control': 'public, max-age=300, s-maxage=900' }
        });
        if (cache && platform?.context) platform.context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
        return response;
    } catch {
        return Response.json({ error: 'AI headlines are unavailable.' }, {
            status: 503, headers: { ...headers, 'Cache-Control': 'no-store' }
        });
    }
}
