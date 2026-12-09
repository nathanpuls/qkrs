import { redirect } from '@sveltejs/kit';
import { GET as mcpGet, POST as mcpPost } from '$lib/server/mcp.js';
import { handleMcpOAuth } from '$lib/server/mcp-oauth.js';

export async function handle({ event, resolve }) {
    const subdomain = event.url.hostname.match(/^([a-z0-9-]+)\.qk\.rs$/)?.[1];
    if (subdomain && (event.request.method === 'GET' || event.request.method === 'HEAD')) {
        const suffix = event.url.pathname === '/' ? '' : event.url.pathname;
        redirect(308, 'https://qk.rs/' + subdomain + suffix + event.url.search);
    }
    const oauth = await handleMcpOAuth(event);
    if (oauth) return oauth;
    if (event.route.id === '/x/mcp' && event.url.pathname === '/x/mcp') {
        const { method, headers } = event.request;
        if (method === 'POST') return mcpPost(event);
        if (method === 'GET' || method === 'HEAD') {
            const navigation = method === 'GET' && headers.get('sec-fetch-mode') === 'navigate' &&
                headers.get('sec-fetch-dest') === 'document' && headers.get('accept')?.includes('text/html');
            if (!navigation) return mcpGet();
            event.setHeaders({ 'Cache-Control': 'no-store', Vary: 'Sec-Fetch-Mode, Sec-Fetch-Dest' });
        }
    }
    return resolve(event);
}
