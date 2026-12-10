// A textarea has no DOM text ranges. Mirror its wrapping and measure the corresponding text.
export function tokenPosition(textarea, { start, end }) {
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
        range.setStart(text, start);
        range.setEnd(text, start + 1);
        const left = range.getBoundingClientRect().left;
        range.setStart(text, end - 1);
        range.setEnd(text, end);
        const line = range.getBoundingClientRect();
        return { left, top: line.top, bottom: line.bottom };
    } finally {
        mirror.remove();
    }
}
