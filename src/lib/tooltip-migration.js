import { renderNote, standaloneHtml } from './render-note.js';

// Only change source tokens that actually render as tooltips. Comparing the
// resulting markup keeps Markdown, literal code, HTML, and comments intact.
export function convertTooltipMarkers(source, path) {
    if (!source?.includes('$$') || standaloneHtml(source)) return source;
    const original = renderNote(source, path);
    if (!original.includes('data-note-popover=')) return source;
    let migrated = source;
    for (const { index } of [...source.matchAll(/\$\$(?=[a-z])/gi)].reverse()) {
        const before = migrated.slice(0, index);
        const after = migrated.slice(index + 2);
        const next = before + '+' + after;
        if (renderNote(next, path) === original && renderNote(before + '!' + after, path) !== original) {
            migrated = next;
        }
    }
    return migrated;
}
