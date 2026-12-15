import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

process.env.QKRS_TRIGGER_INBOX_SHEET ??= '';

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
				if (id !== '\0local-worker-entrypoint') return;
				const testCimd = process.env.PUBLIC_QKRS_EMULATORS === '1' && process.env.QKRS_TEST_CIMD === '1';
				return (testCimd ? 'globalThis.Cloudflare = { compatibilityFlags: { global_fetch_strictly_public: true } };\n' : '') +
					'export class WorkerEntrypoint {}';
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
