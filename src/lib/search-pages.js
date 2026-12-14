import { noteAppearance } from './notes.js';

const separator = /[\s/_-]+/u;

// A cleared note may still have a saved record and history.
export const searchableNotes = pages => pages.filter(page => Boolean(noteAppearance(page.content ?? '').source.trim()));

export function searchQueryFor(input) {
    const query = input.trim().normalize('NFC').toLowerCase();
    return query === '/' ? query : query.replace(/^\/+|\/+$/gu, '').replace(/\s+/gu, ' ');
}

export function findPages(pages, query) {
    if (!query) return [];
    if (query === '/') return pages.filter(page => page.path === '/').slice(0, 1);
    const terms = query.split(separator).filter(Boolean);
    if (!terms.length) return [];
    const bodyPatterns = terms.map(term => new RegExp(
        '(?:^|[^\\p{L}\\p{N}\\p{M}])' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
        '(?=$|[^\\p{L}\\p{N}\\p{M}])', 'u'));
    return pages.flatMap(page => {
        const path = page.path.slice(1).normalize('NFC').toLowerCase();
        const leaf = path.split('/').at(-1);
        const pathTerms = path.split(separator);
        const score = path === query ? 0
            : leaf === query ? 1
            : leaf.startsWith(query) ? 2
            : path.startsWith(query) ? 3
            : path.includes(query) || terms.every(term => pathTerms.some(part => part.startsWith(term))) ? 4
            : null;
        if (score !== null) return [{ page, score }];
        const body = noteAppearance(page.content ?? '').source.normalize('NFC').toLowerCase().replace(/https?:\/\/\S+/gu, ' ');
        return bodyPatterns.every(pattern => pattern.test(body)) ? [{ page, score: 5 }] : [];
    }).sort((a, b) => a.score - b.score || a.page.path.length - b.page.path.length ||
        a.page.path.localeCompare(b.page.path)).slice(0, 50).map(result => result.page);
}
