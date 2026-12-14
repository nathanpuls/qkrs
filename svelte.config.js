import adapter from '@sveltejs/adapter-cloudflare';
import { appendFile, rename, writeFile } from 'node:fs/promises';

const cloudflare = adapter();
const pagesOutput = '.svelte-kit/cloudflare';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	kit: {
		adapter: {
			...cloudflare,
			async adapt(builder) {
				await cloudflare.adapt(builder);
				// OAuth clients submit form-encoded token requests without a browser Origin.
				// Only the OAuth protocol endpoints run before SvelteKit's browser CSRF checks.
				await rename(pagesOutput + '/_worker.js', pagesOutput + '/svelte-worker.js');
				await writeFile(pagesOutput + '/_worker.js', `
import app from './svelte-worker.js';
import { handleOAuthProtocol } from '../../src/lib/server/mcp-oauth-protocol.js';

export default {
    ...app,
    async fetch(request, env, context) {
        // Serve Firebase's sign-in helpers on the app origin, before the note catch-all.
        const url = new URL(request.url);
        if (url.origin === 'https://qk.rs' && (url.pathname.startsWith('/__/auth/') ||
            url.pathname === '/__/firebase/init.json')) {
            const { method } = request;
            if (!['GET', 'HEAD', 'POST'].includes(method)) return new Response(null, { status: 405 });
            url.hostname = 'fwdng-1d5f9.firebaseapp.com';
            // Never pass site cookies or authorization headers to the helper.
            const headers = new Headers();
            if (request.headers.has('content-type')) headers.set('content-type', request.headers.get('content-type'));
            const upstream = await fetch(url, {
                method, headers, redirect: 'manual', body: method === 'POST' ? request.body : null
            });
            const response = new Response(upstream.body, upstream);
            response.headers.delete('set-cookie');
            response.headers.set('cache-control', 'no-store');
            return response;
        }
        const oauth = request.method === 'POST' && handleOAuthProtocol(request, env, context);
        return oauth || app.fetch(request, env, context);
    }
};
`);
				await appendFile(pagesOutput + '/.assetsignore', '\nsvelte-worker.js\n');
			}
		},
		version: {
			pollInterval: 60000 // poll for new versions every minute
		}
	}
};

export default config;
