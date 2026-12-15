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

export function tokenContainsPoint(textarea, { start, end }, x, y) {
    return measure(textarea, (range, text) => {
        range.setStart(text, start);
        range.setEnd(text, end);
        return [...range.getClientRects()].some(box =>
            x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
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

// A wrapped source line has one handle but can be hovered on any of its screen rows.
export function sourceLinePositions(textarea, rows) {
    if (!rows.length) return [];
    const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight);
    return measure(textarea, (range, text) => rows.map(row => {
        range.setStart(text, row.start);
        range.setEnd(text, row.start + row.value.length);
        const boxes = range.getClientRects();
        // Some engines give an empty range no rectangle for a blank line.
        if (!boxes.length) range.setEnd(text, row.start + Math.max(row.value.length, 1));
        const measured = boxes.length ? boxes : range.getClientRects();
        const first = measured[0] ?? range.getBoundingClientRect();
        const last = measured[measured.length - 1] ?? first;
        return { ...row, top: first.top + window.scrollY, height: last.top - first.top + lineHeight };
    }));
}
