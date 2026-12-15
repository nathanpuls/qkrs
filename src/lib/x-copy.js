// App copy uses the same owner-authorized storage as notes, but is not a notebook page.
const copyPrefix = '/_qkrs-ui';
export const isXCopyStoragePath = path => path === copyPrefix || path.startsWith(copyPrefix + '/');
export const xCopyStoragePath = path => copyPrefix + path;

export function parseXCopy(raw) {
    const value = Object.create(null);
    try {
        const saved = JSON.parse(raw ?? '{}');
        for (const [key, text] of Object.entries(saved ?? {})) {
            if (typeof text === 'string') value[key] = text;
        }
    } catch { /* A missing customization has no overrides. */ }
    return value;
}
