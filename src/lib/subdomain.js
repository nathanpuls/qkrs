import { normalizePath } from './notes.js';

export async function subdomainTarget(url, name, read) {
    const suffix = url.pathname === '/' ? '' : url.pathname;
    const canonical = 'https://qk.rs/' + name + suffix + url.search;
    if (!suffix || name === 'x') return canonical;
    try {
        const path = normalizePath('/' + name + decodeURIComponent(suffix));
        if (path && await read(path) !== null) return canonical;
        const config = (await read('/' + name))?.trim();
        if (!/^(?:https?:\/\/)?(?:[\w-]+\.)+[\w-]+(?::\d+)?(?:\/[^\s?#\\$]*)?\/\$$/i.test(config)) return canonical;
        const target = new URL(/^https?:/i.test(config) ? config : 'https://' + config);
        // Never resolve an incoming path as a URL (including network-path references).
        target.pathname = target.pathname.slice(0, -1) + suffix.slice(1);
        target.search = url.search;
        return target.href;
    } catch {
        return canonical;
    }
}
