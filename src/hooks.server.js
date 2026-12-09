import { redirect } from '@sveltejs/kit';

export function handle({ event, resolve }) {
    const subdomain = event.url.hostname.match(/^([a-z0-9-]+)\.qk\.rs$/)?.[1];
    if (subdomain && (event.request.method === 'GET' || event.request.method === 'HEAD')) {
        const suffix = event.url.pathname === '/' ? '' : event.url.pathname;
        redirect(308, 'https://qk.rs/' + subdomain + suffix + event.url.search);
    }
    return resolve(event);
}
