// A textarea has no DOM text ranges. Mirror its wrapping and measure the corresponding text.
export function tokenPosition(textarea, { start, end }) {
    return measure(textarea, (range, text) => {
        range.setStart(text, start);
        range.setEnd(text, start + 1);
        const left = range.getBoundingClientRect().left;
        range.setStart(text, end - 1);
        range.setEnd(text, end);
        const line = range.getBoundingClientRect();
        return { left, top: line.top, bottom: line.bottom };
    });
}

function measure(textarea, read) {
    const rect = textarea.getBoundingClientRect();
    const style = getComputedStyle(textarea);
    const mirror = document.createElement('div');
    for (const property of [
        'font', 'fontKerning', 'fontFeatureSettings', 'letterSpacing', 'wordSpacing',
        'lineHeight', 'textAlign', 'textIndent', 'textTransform', 'direction', 'tabSize',
        'padding', 'border', 'boxSizing', 'whiteSpace', 'overflowWrap', 'wordBreak'
    ]) mirror.style[property] = style[property];
    Object.assign(mirror.style, {
        position: 'fixed', visibility: 'hidden', pointerEvents: 'none', margin: '0',
        top: rect.top - textarea.scrollTop + 'px', left: rect.left - textarea.scrollLeft + 'px',
        width: rect.width + 'px'
    });
    const text = document.createTextNode(textarea.value + '\u200b');
    mirror.append(text);
    document.body.append(mirror);
    try {
        const range = document.createRange();
        return read(range, text);
    } finally {
        mirror.remove();
    }
}

// Measure every list marker in a single layout pass, including wrapped source lines.
export function listPositions(textarea, rows) {
    if (!rows.length) return [];
    return measure(textarea, (range, text) => rows.map(row => {
        range.setStart(text, row.start);
        range.setEnd(text, row.start + 1);
        return { ...row, top: range.getBoundingClientRect().top + window.scrollY };
    }));
}
