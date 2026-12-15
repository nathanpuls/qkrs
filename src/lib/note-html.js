import { needsDocumentNavigation } from './notes.js';
import { parse, parseFragment } from 'parse5';

const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const inlineTags = new Set('a abbr b br cite code em i img kbd mark s samp small span strong sub sup time u var'.split(' '));
const blockTags = new Set('audio blockquote caption dd details div dl dt figcaption figure h1 h2 h3 h4 h5 h6 hr li ol p pre summary table tbody td th thead tfoot tr ul'.split(' '));
const voidTags = new Set(['br', 'hr', 'img']);
const maxFragment = 16_384;
const escaped = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = value => value.replace(/[&<>"]/g, ch => escaped[ch]);

function safeUrl(url, forImage = false) {
    const value = url.trim();
    if (/[\\\u0000-\u0020\u007f]/.test(value)) return null;
    if (/^\/(?!\/)/.test(value)) return value;
    if (!forImage && /^(?:#|mailto:|tel:)/i.test(value)) return value;
    if (!/^https?:\/\//i.test(value)) return null;
    try {
        const parsed = new URL(value);
        return parsed.username || parsed.password ? null : parsed.href;
    } catch {
        return null;
    }
}

export function noteAudioMarkup(src, label = '') {
    return '<div class="note-audio"><audio src="' + escape(src) +
        '" aria-label="' + escape(label || 'Audio player') + '" controls preload="none" style="width:min(100%,32rem)"></audio></div>';
}

function serialize(node, inline, allowLinks, depth = 0) {
    if (depth > 40) return null;
    if (node.nodeName === '#text') return escape(node.value);
    const tag = node.tagName;
    const location = node.sourceCodeLocation;
    if (node.namespaceURI !== htmlNamespace || !(inlineTags.has(tag) || (!inline && blockTags.has(tag)))) return null;
    if (!voidTags.has(tag) && !location?.endTag && !(tag === 'tbody' && !location)) return null;

    const attrs = [];
    const attr = name => node.attrs.find(a => a.name === name)?.value;
    const add = (name, value) => { if (value != null) attrs.push(' ' + name + '="' + escape(value) + '"'); };
    add('title', attr('title'));
    if (tag === 'audio') {
        const src = safeUrl(attr('src') ?? '', true);
        return src ? noteAudioMarkup(src, attr('aria-label')) : null;
    }
    if (tag === 'a') {
        if (!allowLinks) return null;
        const href = safeUrl(attr('href') ?? '');
        add('href', href);
        if (href && needsDocumentNavigation(href)) attrs.push(' data-sveltekit-reload');
        attrs.push(' rel="noreferrer"');
    } else if (tag === 'img') {
        const src = safeUrl(attr('src') ?? '', true);
        if (!src) return null;
        add('src', src);
        add('alt', attr('alt') ?? '');
        const width = attr('width') ?? '';
        if (/^[1-9]\d{0,3}$/.test(width) && Number(width) <= 8192) add('width', width);
        attrs.push(' loading="lazy" decoding="async" referrerpolicy="no-referrer"');
    } else if (tag === 'details' && attr('open') != null) {
        attrs.push(' open');
    } else if (tag === 'th' && /^(?:row|col|rowgroup|colgroup)$/.test(attr('scope') ?? '')) {
        add('scope', attr('scope'));
    } else if (tag === 'time') {
        add('datetime', attr('datetime'));
    }
    if (tag === 'td' || tag === 'th') {
        for (const name of ['colspan', 'rowspan']) if (/^[1-9]\d?$/.test(attr(name) ?? '')) add(name, attr(name));
    }
    const open = '<' + tag + attrs.join('') + '>';
    if (voidTags.has(tag)) return open;
    let inner = '';
    for (const child of node.childNodes) {
        const rendered = serialize(child, inline, allowLinks, depth + 1);
        if (rendered === null) return null;
        inner += rendered;
    }
    return open + inner + '</' + tag + '>';
}

function fragmentAt(source, inline, allowLinks = true) {
    const tag = /^<([a-z][a-z0-9]*)(?=[\s/>])/i.exec(source)?.[1].toLowerCase();
    if (!tag || !(inlineTags.has(tag) || (!inline && blockTags.has(tag)))) return null;
    const errors = [];
    const parsed = parseFragment(source.slice(0, maxFragment), {
        sourceCodeLocationInfo: true, onParseError: issue => errors.push(issue.startOffset)
    });
    const first = parsed.childNodes[0];
    const position = first?.sourceCodeLocation;
    if (first?.tagName !== tag || position?.startOffset !== 0 ||
        errors.some(offset => offset < position.endOffset)) return null;
    const html = serialize(first, inline, allowLinks);
    return html === null ? null : { html, length: position.endOffset };
}

function preview(source, isolate, title, height, fitContent = false, gridPreview = false) {
    const mode = (fitContent ? ' data-note-snippet' : '') + (gridPreview ? ' data-grid-document' : '');
    const document = isolate(fitContent ? snippetSizing + source : source, { clipped: gridPreview });
    return '<iframe title="' + title + '" sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy"' + mode + ' style="display:block;width:100%;height:' + height +
        ';border:0;margin:0.75em 0" srcdoc="' + escape(document) + '"></iframe>';
}

// A sandboxed snippet can't be measured by the parent. Send only its content height,
// rather than the viewport height, so a small widget can shrink again.
const snippetSizing = `<style>
:where(img) { cursor: default; }
:where(a[href] img, button img) { cursor: pointer; }
</style><script>
(() => {
    async function start() {
        // Let the widget render its first text with the intended metrics.
        document.body?.getBoundingClientRect();
        await document.fonts?.ready;
        const body = document.body;
        if (!body) return;
        let last = 0;
        const measure = () => {
            const bounds = body.getBoundingClientRect();
            const margin = parseFloat(getComputedStyle(body).marginBottom) || 0;
            const height = Math.max(32, Math.min(4096, Math.ceil(bounds.bottom + scrollY + margin)));
            if (height !== last) {
                last = height;
                parent.postMessage({ type: 'qkrs:snippet-height', height }, '*');
            }
        };
        new ResizeObserver(measure).observe(body);
        window.addEventListener('resize', measure);
        window.addEventListener('load', measure, { once: true });
        measure();
    }
    document.addEventListener('DOMContentLoaded', start, { once: true });
})();
</script>`;

const htmlVoidTags = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));

function isolatedSnippetAt(source, isolate, gridPreview) {
    // Known, unstyled markup can stay inline with the notebook. Everything else
    // is handed to the browser in the existing opaque-origin preview.
    if (!/^(?:<!--[\s\S]*?-->\s*)*<[a-z]/i.test(source)) return null;
    const errors = [];
    const fragment = parseFragment(source, {
        sourceCodeLocationInfo: true, onParseError: issue => errors.push(issue.startOffset)
    });
    let length = 0;
    let cursor = 0;
    let needsPreview = false;
    let previousSafe = false;
    for (const node of fragment.childNodes) {
        if (node.nodeName === '#text' && !node.value.trim()) continue;
        const position = node.sourceCodeLocation;
        if (!position || source.slice(cursor, position.startOffset).trim()) break;
        if (node.nodeName === '#comment') {
            cursor = position.endOffset;
            continue;
        }
        if (!node.tagName || !(position.endTag || htmlVoidTags.has(node.tagName))) break;
        // A blank line after ordinary markup can separate it from the next widget.
        // Keep a directly following style/script attached to the markup it styles.
        if (!needsPreview && previousSafe && /\n[ \t]*\n/.test(source.slice(length, position.startOffset)) &&
            node.tagName !== 'style' && node.tagName !== 'script') break;
        const pending = [node];
        while (pending.length) {
            const child = pending.pop();
            const tag = child.tagName;
            if (tag && (child.namespaceURI !== htmlNamespace ||
                (!inlineTags.has(tag) && !blockTags.has(tag)) ||
                child.attrs?.some(({ name }) => /^(?:style$|class$|id$|data-|on)/i.test(name)))) {
                needsPreview = true;
            }
            pending.push(...(child.childNodes ?? []));
        }
        length = cursor = position.endOffset;
        previousSafe = !needsPreview && serialize(node, false, true) !== null;
    }
    if (!length || !needsPreview || errors.some(offset => offset < length)) return null;
    return { length, isolated: true, html: preview(source.slice(0, length), isolate, 'Embedded HTML snippet', '32px', true, gridPreview) };
}

function documentAt(source, isolate, gridPreview) {
    if (!/^(?:<!doctype\s+html\s*>|<html(?:\s|>))/i.test(source)) return null;
    const document = parse(source, { sourceCodeLocationInfo: true });
    const html = document.childNodes.find(node => node.nodeName === 'html');
    const body = html?.childNodes.find(node => node.nodeName === 'body');
    const closing = html?.sourceCodeLocation?.endTag ?? body?.sourceCodeLocation?.endTag;
    if (!closing) return null;
    const length = closing.endOffset;
    return { length, isolated: true, html: preview(source.slice(0, length), isolate, 'Embedded HTML page', 'clamp(20rem,65vh,36rem)', false, gridPreview) };
}

export function installNoteHtml(markdown, isolate) {
    markdown.block.ruler.before('html_block', 'safe_note_html', (state, start, end, silent) => {
        if (state.sCount[start] - state.blkIndent >= 4 || state.blkIndent || state.parentType === 'blockquote') return false;
        const offset = state.bMarks[start] + state.tShift[start];
        if (state.src[offset] !== '<') return false;
        const isDocument = /^<(?:!doctype|html[\s>])/i.test(state.src.slice(offset, offset + 10));
        const source = state.src.slice(offset, Math.min(state.eMarks[end - 1], offset + 131_072));
        const result = isDocument ? documentAt(source, isolate, state.env.gridPreview) :
            isolatedSnippetAt(source, isolate, state.env.gridPreview) ?? fragmentAt(source, false);
        if (!result) return false;
        const next = offset + result.length;
        let line = start;
        while (line < end && state.eMarks[line] < next) line++;
        if (line === end || state.src.slice(next, state.eMarks[line]).trim()) return false;
        if (silent) return true;
        const token = state.push('safe_note_html', '', 0);
        token.content = result.html + '\n';
        token.map = [start, line + 1];
        token.meta = { isolated: result.isolated === true };
        state.line = line + 1;
        return true;
    }, { alt: ['paragraph'] });

    markdown.inline.ruler.before('html_inline', 'safe_note_html', (state, silent) => {
        if (state.src[state.pos] !== '<') return false;
        const nextLine = state.src.indexOf('\n', state.pos);
        const end = Math.min(state.posMax, state.pos + maxFragment, nextLine === -1 ? Infinity : nextLine);
        const result = fragmentAt(state.src.slice(state.pos, end), true, state.linkLevel === 0);
        if (!result) return false;
        if (!silent) state.push('safe_note_html', '', 0).content = result.html;
        state.pos += result.length;
        return true;
    });
    markdown.renderer.rules.safe_note_html = (tokens, index) => tokens[index].content;
}

// The shared spreadsheet is not an executable HTML source. Only the
// notebook's allowlisted, non-executable HTML fragments may render as markup.
export function inboxHtml(source) {
    if (!/^\s*</.test(source)) return null;
    const root = parseFragment(source, { sourceCodeLocationInfo: true });
    const output = root.childNodes.map(child => serialize(child, false, true));
    return output.some(child => child === null) ? null : output.join('');
}
