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
    fetch(request, env, context) {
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
