import { readPublicNote } from '$lib/server/public-note.js';
import { subdomainTarget } from '$lib/subdomain.js';
import { redirect } from '@sveltejs/kit';
import { GET as mcpGet, POST as mcpPost } from '$lib/server/mcp.js';
import { handleMcpOAuth } from '$lib/server/mcp-oauth.js';

export async function handle({ event, resolve }) {
    const subdomain = event.url.hostname.match(/^([a-z0-9-]+)\.qk\.rs$/)?.[1];
    if (subdomain && (event.request.method === 'GET' || event.request.method === 'HEAD')) {
        const target = await subdomainTarget(event.url, subdomain, path => readPublicNote(path, fetch));
        redirect(event.url.pathname === '/' ? 308 : 302, target);
    }
    if (/^\/%40text-expander\/?$/i.test(event.url.pathname) && ['GET', 'HEAD'].includes(event.request.method)) {
        redirect(308, '/@text-expander' + event.url.search);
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
