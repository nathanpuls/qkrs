import { normalizePath } from './notes.js';

export function destination(content) {
    const text = content?.trim();
    // Accept one whole-page Markdown link, a slash link, or a bare URL.
    const value = text?.match(/^\[[^\]\r\n]+\]\(([^\s()]+)\)$/)?.[1] ?? text;
    if (value?.endsWith('/$')) return null;
    if (value && /^\/(?!\/)[^\s\\]+$/.test(value)) {
        return new URL(value, 'https://qk.rs').href;
    }
    if (!value || !/^(?:https?:\/\/)?(?:[\w-]+\.)+[\w-]{2,}(?:[/?#][^\s]*)?$/i.test(value)) return null;
    try {
        const url = new URL(/^https?:/i.test(value) ? value : 'https://' + value);
        return url.href;
    } catch {
        return null;
    }
}

export async function subdomainTarget(url, name, read) {
    const suffix = url.pathname === '/' ? '' : url.pathname;
    const canonical = 'https://qk.rs/' + name + suffix + url.search;
    if (name === 'x') return canonical;
    const safeTarget = target => {
        if (!target) return canonical;
        const link = new URL(target);
        const sourceHost = name + '.qk.rs';
        return link.hostname === sourceHost &&
            link.pathname.replace(/\/+$/, '') === url.pathname.replace(/\/+$/, '') ? canonical : target;
    };
    try {
        const path = normalizePath('/' + name + decodeURIComponent(suffix));
        if (path) {
            const exact = await read(path);
            if (exact !== null || !suffix) return safeTarget(destination(exact));
        }
        const config = (await read('/' + name))?.trim();
        if (!/^(?:https?:\/\/)?(?:[\w-]+\.)+[\w-]+(?::\d+)?(?:\/[^\s?#\\$]*)?\/\$$/i.test(config)) return canonical;
        const target = new URL(/^https?:/i.test(config) ? config : 'https://' + config);
        // Never resolve an incoming path as a URL (including network-path references).
        target.pathname = target.pathname.slice(0, -1) + suffix.slice(1);
        target.search = url.search;
        return safeTarget(target.href);
    } catch {
        return canonical;
    }
}
