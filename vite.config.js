import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
	plugins: [
		sveltekit(),
		{
			name: 'local-worker-entrypoint',
			apply: 'serve',
			resolveId(id) {
				if (id === 'cloudflare:workers') return '\0local-worker-entrypoint';
			},
			load(id) {
				if (id === '\0local-worker-entrypoint') return 'export class WorkerEntrypoint {}';
			}
		}
	],
	// Vite runs dev SSR in Node. The OAuth server uses KV through Wrangler's
	// local binding and does not instantiate the provider's WorkerEntrypoint.
	ssr: command === 'serve' ? { noExternal: ['@cloudflare/workers-oauth-provider'] } : undefined,
	define: {
		__BUILD_TIME__: Date.now()
	},
	server: {
		host: true, // Listen on all network interfaces (allows mobile access)
		hmr: {
			overlay: true // Show errors as overlay in browser
		}
	}
}));
