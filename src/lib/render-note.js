import { frameLocationScript } from './frame-location.js';
import { installNoteIcons } from './note-icons.js';
import { codeBlockMarkup } from './note-code.js';
import { liveInboxMarker, liveInboxMarkup } from './live-inbox.js';
import { attachmentIdFromHref, fileHref } from './attachment.js';
import MarkdownIt from 'markdown-it';
import { parse, parseFragment } from 'parse5';
import { formatTextForView } from './regex.js';
import { needsDocumentNavigation, noteAppearance, pageHref, readablePath, variableNamePattern, variableNotePath } from './notes.js';
import { installNoteHtml, noteAudioMarkup } from './note-html.js';

const markdown = MarkdownIt({ html: true, breaks: true }).disable('image');
const escape = markdown.utils.escapeHtml;
installNoteHtml(markdown, isolatedDocument);
installNoteIcons(markdown);
const renderFence = markdown.renderer.rules.fence;
markdown.renderer.rules.fence = (...args) => codeBlockMarkup(renderFence(...args));

markdown.renderer.rules.code_inline = (tokens, index) =>
    '<code class="note-inline-code" role="button" tabindex="0">' + escape(tokens[index].content) + '</code>';

function youtubeId(url) {
    const host = url.hostname.toLowerCase();
    let id;
    if (host === 'youtu.be') id = url.pathname.slice(1);
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
        id = url.pathname === '/watch' ? url.searchParams.get('v') :
            /^\/(?:shorts|live|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id ?? '') ? id : null;
}

const imageExtension = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i;
const audioExtension = /\.(?:aac|flac|m4a|mp3|oga|ogg|opus|wav|weba)$/i;

export function standaloneMedia(line) {
    const explicit = /^https?:\/\/\S+$/i.test(line);
    // Only a recognizable hostname plus a path implies HTTPS; a leading
    // slash and ordinary filenames keep their existing Quackers behavior.
    const bareHost = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)(?::\d{1,5})?\/[^\s\\]+$/i;
    if (!explicit && !bareHost.test(line)) return null;
    try {
        const url = new URL(explicit ? line : 'https://' + line);
        if (url.username || url.password) return null;
        const id = youtubeId(url);
        if (explicit && id) return { kind: 'youtube', id };
        // Identify the file by its path, leaving signed URLs and query parameters intact.
        const path = decodeURIComponent(url.pathname);
        const geminiImage = url.origin === 'https://lh3.googleusercontent.com' &&
            /^\/(?:rd-)?gg-dl\/[\w-]+(?:=[\w-]+)?$/.test(path);
        if (imageExtension.test(path) || geminiImage ||
            (url.hostname === 'images.unsplash.com' && /^\/(?:premium_)?photo-[\w-]+$/.test(path))) return { kind: 'image', src: url.href };
        if (explicit && audioExtension.test(path)) return { kind: 'audio', src: url.href };
    } catch {
        return null;
    }
    return null;
}

// Existing uploads already use a one-line Markdown attachment link. Upgrade
// MP3 links at render time, without changing the note or re-uploading the file.
const mp3Attachment = /^\[((?:\\.|[^\]\\])*)\]\((\/(?:files|x\/attachments)\/[0-9a-f-]{36})\)$/;
markdown.block.ruler.before('paragraph', 'mp3_attachment', (state, start, _end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const line = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]).trim();
    const match = mp3Attachment.exec(line);
    const id = match && attachmentIdFromHref(match[2]);
    if (!id || !/\.mp3$/i.test(match[1])) return false;
    if (silent) return true;
    const token = state.push('mp3_attachment', '', 0);
    token.meta = { label: match[1].replace(/\\([\\`*_[\]{}<>])/g, '$1'), path: fileHref(id) };
    token.map = [start, start + 1];
    state.line = start + 1;
    return true;
}, { alt: ['paragraph'] });

markdown.renderer.rules.mp3_attachment = (tokens, index) => {
    const { label, path } = tokens[index].meta;
    return noteAudioMarkup(path + '?play=1', label) + '<p><a href="' + path + '" download>Download ' +
        escape(label) + '</a></p>\n';
};

markdown.block.ruler.before('paragraph', 'standalone_media', (state, start, _end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const media = standaloneMedia(state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]).trim());
    if (!media) return false;
    if (silent) return true;
    const token = state.push('standalone_media', '', 0);
    token.meta = media;
    token.map = [start, start + 1];
    state.line = start + 1;
    return true;
}, { alt: ['paragraph'] });

export function noteImageMarkup(src, inline = false) {
    return '<img data-note-image src="' + escape(src) + '" alt="Embedded image" loading="lazy" decoding="async" referrerpolicy="no-referrer"' +
        (inline ? '' : ' style="display:block;max-width:100%;height:auto;margin:0.75em 0"') + '>';
}

markdown.renderer.rules.standalone_media = (tokens, index, _options, { gridPreview = false } = {}) => {
    const media = tokens[index].meta;
    if (media.kind === 'image') return noteImageMarkup(media.src) + '\n';
    if (media.kind === 'audio') return noteAudioMarkup(media.src) + '\n';
    if (gridPreview) return '<span class="page-grid-play" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24"><path d="M8 4.5a1 1 0 0 0-1.5.85v13.3a1 1 0 0 0 1.5.85l11-6.65a1 1 0 0 0 0-1.7z" fill="currentColor"/></svg></span>\n';
    return '<iframe title="YouTube video" src="https://www.youtube-nocookie.com/embed/' + media.id +
        '" style="display:block;width:100%;aspect-ratio:16/9;height:auto;border:0;margin:0.75em 0" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>\n';
};

// Utility blocks can appear in regular notes without changing the editor.
const noteUtilities = new Map([
    ['@images', 'data-note-image-index'],
    ['@verse-of-the-day', 'data-note-daily-verse'],
    ['@ai-news', 'data-note-ai-news']
]);
markdown.block.ruler.before('paragraph', 'note_utility', (state, start, _end, silent) => {
    const line = state.src.slice(state.bMarks[start], state.eMarks[start]).trimEnd();
    if (state.sCount[start] !== 0 || !noteUtilities.has(line)) return false;
    if (silent) return true;
    const token = state.push('note_utility', '', 0);
    token.content = line;
    token.map = [start, start + 1];
    state.line = start + 1;
    return true;
}, { alt: ['paragraph'] });
markdown.renderer.rules.note_utility = (tokens, index) =>
    '<div ' + noteUtilities.get(tokens[index].content) + '></div>\n';

// Unsupported or incomplete HTML still displays as literal text.
markdown.renderer.rules.html_inline = (tokens, index) => escape(tokens[index].content);
markdown.renderer.rules.html_block = (tokens, index) =>
    '<p>' + escape(tokens[index].content.trimEnd()).replaceAll('\n', '<br>') + '</p>\n';
// Consume escaped links before Markdown strips punctuation escapes.
markdown.inline.ruler.before('escape', 'literal_link', (state, silent) => {
    if (state.src[state.pos] !== '\\') return false;
    const word = /^[^\s\x60]+/.exec(state.src.slice(state.pos + 1, state.posMax))?.[0];
    if (!word || !(/^[+=]/.test(word) && [...word.matchAll(variablePattern())].some(match => match.index === 0)) &&
        !legacyNodes(word).some(node => node.nodeName === 'a')) return false;
    if (!silent) state.push('literal_link', '', 0).content = word;
    state.pos += word.length + 1;
    return true;
});
markdown.renderer.rules.literal_link = (tokens, i) => escape(tokens[i].content);

const variablePattern = () => new RegExp(String.raw`(?<![\w/$])((?<!\+)\+|(?<!=)=)(${variableNamePattern})(?::([1-9]\d{0,3})(?![\w-]|\.\d))?`, 'gu');
const imageWidth = width => /^[1-9]\d{0,3}$/.test(width ?? '') && Number(width) <= 8192;
const widthAttributes = width => imageWidth(width)
    ? ' data-variable-width="' + width + '" style="--variable-image-width:' + width + 'px"'
    : '';
const tagHref = /^\/x\/hashtag\/\?tag=([a-z0-9_-]+)$/;
export const templatePattern = () => /(?:\$|%24)(?![\w-])/gi;

function legacyNodes(text) {
    return parseFragment(formatTextForView(text)).childNodes;
}

function attr(node, name) {
    return node.attrs?.find(item => item.name === name)?.value ?? '';
}

function linkAttributes(href) {
    if (needsDocumentNavigation(href)) return ' data-sveltekit-reload';
    if (/^https?:\/\//i.test(href)) {
        const external = !/^https?:\/\/qk\.rs(?:[/?#]|$)/i.test(href);
        return external ? ' rel="noreferrer"' : '';
    }
    return '';
}

const linkOpen = markdown.renderer.rules.link_open ?? ((tokens, index, options, env, renderer) =>
    renderer.renderToken(tokens, index, options));

markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
    const href = tokens[index].attrGet('href') ?? '';
    if (needsDocumentNavigation(href)) {
        tokens[index].attrSet('data-sveltekit-reload', '');
    } else if (linkAttributes(href)) {
        tokens[index].attrSet('rel', 'noreferrer');
    }
    const id = attachmentIdFromHref(href);
    if (id) {
        const path = fileHref(id);
        const end = tokens.findIndex((token, i) => i > index && token.type === 'link_close');
        const name = end < 0 ? '' : tokens.slice(index + 1, end).map(token => token.content || '').join('').trim();
        const preview = /\.pdf$/i.test(name);
        tokens[index].attrSet('href', path + (preview ? '?preview=1' : ''));
        tokens[index].attrSet('data-sveltekit-reload', '');
        if (preview) tokens[end].meta = { download: path, name };
        else tokens[index].attrSet('download', '');
    }
    return linkOpen(tokens, index, options, env, renderer);
};

// Lucide Download (ISC) from the pinned icon package.
const downloadIcon = '<svg class="note-lucide lucide lucide-download" aria-hidden="true" focusable="false" width="1em" height="1em" style="vertical-align:-.125em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/></svg>';
markdown.renderer.rules.link_close = (tokens, index, options, env, renderer) => {
    const close = renderer.renderToken(tokens, index, options);
    const attachment = tokens[index].meta;
    if (!attachment?.download) return close;
    const label = escape('Download ' + attachment.name);
    return close + '<a href="' + attachment.download + '" aria-label="' + label + '" title="' + label +
        '" download="" data-sveltekit-reload="" style="margin-inline-start:.55em">' + downloadIcon + '</a>';
};

function renderLegacyNode(node, path) {
    if (node.nodeName === '#text') {
        const text = escape(node.value);
        return text.replace(variablePattern(), (literal, prefix, name, width) => {
            const path = variableNotePath(name);
            if (!path) return literal;
            const key = escape(path.slice(1));
            const suffix = width === undefined ? '' : ':' + width;
            if (prefix === '+') {
                const label = name[0].toUpperCase() + name.slice(1).replace(/[-_]/g, ' ');
                const sized = imageWidth(width);
                return '<a class="variable-popover-trigger" href="' + escape(pageHref(path)) + '" data-note-popover="' + key + '"' +
                    (sized ? ' data-preview-image-width="' + width + '"' : '') +
                    '>' + escape(label) + '</a>' + (sized ? '' : suffix);
            }
            return '<span class="note-variable" data-variable="' + key + '"' + widthAttributes(width) + '>' +
                (imageWidth(width) ? literal : literal.slice(0, literal.length - suffix.length)) + '</span>' +
                (imageWidth(width) ? '' : suffix);
        });
    }
    if (node.nodeName === 'br') return '<br>';
    const children = (node.childNodes ?? []).map(child => renderLegacyNode(child, path)).join('');
    if (node.nodeName !== 'a') return children;
    const href = attr(node, 'href');
    if (!/^(?:https?:\/\/|mailto:|tel:|\/(?![\\/]))/i.test(href)) return children;
    const label = (node.childNodes ?? []).map(child => child.nodeName === 'br' ? '<br>' : escape(/^https?:\/\/qk\.rs\//i.test(href) ? readablePath(child.value ?? '') : child.value ?? '')).join('');
    const prior = path !== '/' && /^\/[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(href)
        ? ' data-prior-child="' + escape(path + href) + '"' : '';
    return '<a' + prior + ' href="' + escape(href) + '"' + linkAttributes(href) + '>' + label + '</a>';
}

function taskMarker(line) {
    return /^(\s*(?:>\s*)*(?:[-+*]|\d{1,9}[.)])[ \t]+)\[([ xX])\](?=\s|$)/.exec(line ?? '');
}

export function toggleMarkdownTask(source, line, checked) {
    const lines = source.split('\n');
    const match = taskMarker(lines[line]);
    if (!match || (match[2].toLowerCase() === 'x') === checked) return source;
    const position = match[1].length + 1;
    lines[line] = lines[line].slice(0, position) + (checked ? 'x' : ' ') + lines[line].slice(position + 1);
    return lines.join('\n');
}

markdown.core.ruler.after('text_join', 'task_lists', state => {
    const lines = state.src.split('\n');
    const sourceLine = line => state.env.sourceLines?.[line] ?? line;
    const taskPrefix = state.env.taskPrefix ?? 'note-task-';
    for (const [i, item] of state.tokens.entries()) {
        if (item.type !== 'list_item_open' || state.tokens[i + 1]?.type !== 'paragraph_open') continue;
        const line = item.map?.[0];
        const match = taskMarker(lines[line]);
        const inline = state.tokens[i + 2];
        const first = inline?.children?.[0];
        if (!match || inline?.type !== 'inline' || first?.type !== 'text' || !/^\[[ xX]\](?=\s|$)/.test(first.content)) {
            continue;
        }
        const input = new state.Token('task_checkbox', '', 0);
        input.meta = { line: sourceLine(line), checked: match[2].toLowerCase() === 'x' };
        first.content = first.content.replace(/^\[[ xX]\][ \t]*/, '');
        item.attrJoin('class', 'task-list-item');
        const labelOpen = new state.Token('label_open', 'label', 1);
        labelOpen.attrSet('for', taskPrefix + sourceLine(line));
        labelOpen.attrSet('class', input.meta.checked ? 'task-label task-done' : 'task-label');
        inline.children.unshift(input, labelOpen);
        inline.children.push(new state.Token('label_close', 'label', -1));
    }
});

markdown.renderer.rules.task_checkbox = (tokens, index, _options, { canToggleTasks = false, taskPrefix = 'note-task-' }) => {
    const { line, checked } = tokens[index].meta;
    return '<input class="task-checkbox" type="checkbox" id="' + taskPrefix + line + '" data-task-line="' + line + '" aria-label="' +
        (checked ? 'Mark task incomplete' : 'Mark task complete') + '"' +
        (checked ? ' checked' : '') + (canToggleTasks ? '' : ' disabled') + '> ';
};

markdown.core.ruler.after('task_lists', 'legacy_links', state => {
    for (const block of state.tokens) {
        if (!block.children) continue;
        let inLink = false;
        const output = [];
        for (let i = 0; i < block.children.length; i++) {
            const token = block.children[i];
            if (token.type === 'link_open') inLink = true;
            if (token.type === 'link_close') inLink = false;
            if (inLink || token.type !== 'text') {
                output.push(token);
                continue;
            }
            let text = token.content;
            while (block.children[i + 1]?.type === 'softbreak' && block.children[i + 2]?.type === 'text') {
                text += '\n' + block.children[i + 2].content;
                i += 2;
            }
            const replacement = new state.Token('legacy_links', '', 0);
            replacement.meta = legacyNodes(text);
            output.push(replacement);
        }
        block.children = output;
    }
});

markdown.renderer.rules.legacy_links = (tokens, index, options, { path = '/' }) =>
    tokens[index].meta.map(node => renderLegacyNode(node, path)).join('');

export function standaloneVariable(source) {
    const single = new RegExp(String.raw`^(?:[ \t]*\r?\n)* {0,3}=(${variableNamePattern})[ \t]*(?:\r?\n[ \t]*)*$`, 'u');
    const appearance = noteAppearance(source);
    return !appearance.grid && Boolean(variableNotePath(single.exec(appearance.source)?.[1]));
}

export function standaloneHtml(source) {
    const text = noteAppearance(source).source.trimStart();
    if (/^<!doctype\s+html\s*>/i.test(text)) return true;
    if (!/^(?:<!doctype\s+html\s*>|<html(?:\s|>))/i.test(text)) return false;
    const document = parse(text, { sourceCodeLocationInfo: true });
    const html = document.childNodes.find(node => node.nodeName === 'html');
    const body = html?.childNodes.find(node => node.nodeName === 'body');
    return Boolean(html?.sourceCodeLocation?.endTag || body?.sourceCodeLocation?.endTag);
}

function keepFrameFragmentsLocal(source) {
    // A srcdoc preview inherits the outer page's base URL. A bare "#" would
    // otherwise load that whole page again inside the iframe.
    const changes = [];
    const nodes = [parse(source, { sourceCodeLocationInfo: true })];
    while (nodes.length) {
        const node = nodes.pop();
        for (const child of node.childNodes ?? []) nodes.push(child);
        if (node.content) nodes.push(node.content);
        if (node.tagName !== 'a' && node.tagName !== 'area') continue;
        const location = node.sourceCodeLocation?.attrs?.href;
        if (!location) continue;
        const href = attr(node, 'href').trim();
        const target = attr(node, 'target').toLowerCase();
        if ((href && !href.startsWith('#')) || (target && target !== '_self')) continue;
        changes.push({ ...location, replacement: 'href="about:srcdoc' + escape(href || '#') + '"' });
    }
    if (!changes.length) return source;
    let end = 0;
    const parts = [];
    for (const change of changes.sort((a, b) => a.startOffset - b.startOffset)) {
        parts.push(source.slice(end, change.startOffset), change.replacement);
        end = change.endOffset;
    }
    return parts.join('') + source.slice(end);
}

// Limit the bridge to layout information. Scriptless documents get a fresh
// CSP nonce for this script only; their own scripts remain blocked.
function embeddedSizing(nonce) {
    return `<script nonce="${nonce}">
(() => {
    document.addEventListener('DOMContentLoaded', () => {
        const body = document.body;
        if (!body) return;
        const range = document.createRange();
        const px = value => parseFloat(value) || 0;
        let previous;
        let queued;
        function measure() {
            queued = false;
            if (body.querySelector('[data-qkrs-pending]') || body.hasAttribute('data-qkrs-pending')) return;
            const style = getComputedStyle(body);
            // Measure the content, not the viewport-sized body. This also
            // works for centered widgets using min-height:100vh.
            range.selectNodeContents(body);
            const content = range.getBoundingClientRect();
            const vertical = ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom',
                'borderTopWidth', 'borderBottomWidth'].reduce((sum, key) => sum + Math.max(0, px(style[key])), 0);
            const bounds = body.getBoundingClientRect();
            const viewportBody = px(style.minHeight) >= innerHeight - 1 || Math.abs(bounds.height - innerHeight) < 1;
            const lastBlock = [...body.children].reverse().find(node => node.getClientRects().length);
            const tail = lastBlock ? Math.max(0, px(getComputedStyle(lastBlock).marginBottom)) : 0;
            const naturalBottom = viewportBody ? 0 :
                Math.max(bounds.bottom + px(style.marginBottom), content.bottom + tail) + scrollY;
            const overflow = Math.max(body.scrollHeight, document.documentElement.scrollHeight);
            const height = Math.min(32000, Math.max(32, Math.ceil(content.height + vertical), Math.ceil(naturalBottom),
                overflow > innerHeight + 1 ? Math.ceil(overflow) : 0));
            if (height !== previous) {
                previous = height;
                parent.postMessage({ type: 'qkrs:embedded-height', height }, '*');
            }
        }
        function schedule() {
            if (queued) return;
            queued = true;
            setTimeout(measure, 0);
        }
        new MutationObserver(schedule).observe(body, { attributes: true, childList: true, characterData: true, subtree: true });
        new ResizeObserver(schedule).observe(body);
        addEventListener('resize', schedule);
        addEventListener('load', schedule, true);
        document.fonts?.ready.then(schedule);
        measure();
    }, { once: true });
})();
</script>`;
}

export function isolatedDocument(source, { editNonce = null, scriptless = false, locationNonce = null, fitNonce = null, clipped = false } = {}) {
    // Put the policy before any user markup. The iframe also has an opaque origin.
    const nonces = [editNonce, fitNonce].filter(Boolean).map(nonce => "'nonce-" + nonce + "'");
    const scriptPolicy = scriptless ? (nonces.join(' ') || "'none'") : "'unsafe-inline' https:";
    // Authored scripts can call public HTTPS APIs, subject to endpoint CORS.
    // Synced HTML remains scriptless and cannot initiate fetch requests.
    const connectionPolicy = scriptless ? '' : 'connect-src https:; ';
    const policy = "default-src 'none'; script-src " + scriptPolicy + "; " + connectionPolicy + "style-src 'unsafe-inline' https:; img-src https: data: blob:; media-src https: data: blob:; font-src https: data:; form-action 'none'; base-uri 'none'";
    const appearance = noteAppearance(source);
    const tileControls = 'a,button,input,label,textarea,select,summary,video,audio,[role=button],[contenteditable]';
    const clip = clipped ? '<style>html,body{overflow:clip!important}' +
        '*:not(:is(' + tileControls + ')):not(:is(' + tileControls + ') *){cursor:pointer!important}</style>' +
        '<script' + (fitNonce ? ' nonce="' + fitNonce + '"' : '') + '>' +
        'document.documentElement.setAttribute("data-qkrs-grid","");' +
        'addEventListener("click",e=>{if(e.isTrusted&&!e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&' +
        '!e.target?.closest?.("' + tileControls + '"))' +
        'parent.postMessage({type:"qkrs:grid-open"},"*")})</script>' : '';
    const theme = appearance.dark ? '<style>html,body{color-scheme:dark;background:#000;color:#fff}a{color:inherit}</style>' : '';
    const bridge = editNonce ? '<script nonce="' + editNonce + '">addEventListener("keydown",e=>{if(e.key==="e"&&!e.repeat&&!e.defaultPrevented&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target?.closest?.("input,textarea,select,button,a,[contenteditable]")){e.preventDefault();parent.postMessage("qkrs:standalone-edit","*")}})</script>' : '';
    return '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + theme + clip + bridge +
        (!scriptless && locationNonce ? frameLocationScript(locationNonce) : '') +
        (fitNonce ? embeddedSizing(fitNonce) : '') +
        keepFrameFragmentsLocal(appearance.source.trimStart().replace(/^<!doctype\s+html\s*>/i, ''));
}

const commentLine = /^[ \t]*\/\//m;
const blockCommentStart = /^ {0,3}\/\*/m;

// Let the Markdown block parser identify comments so CSS, scripts and fenced
// examples retain their own syntax, and markup inside a hidden block cannot
// accidentally open a code fence or consume the rest of the note.
markdown.block.ruler.before('paragraph', 'note_block_comment', (state, start, end, silent) => {
    if (state.blkIndent || state.sCount[start] >= 4 || state.parentType === 'blockquote') return false;
    const offset = state.bMarks[start] + state.tShift[start];
    if (!state.src.startsWith('/*', offset)) return false;
    const close = state.src.indexOf('*/', offset + 2);
    if (close < 0 || close + 2 > state.eMarks[end - 1]) return false;
    let line = start;
    while (line < end && state.eMarks[line] < close + 2) line++;
    // Require the comment to end the line, rather than swallowing following text.
    if (line === end || state.src.slice(close + 2, state.eMarks[line]).trim()) return false;
    if (silent) return true;
    const token = state.push('note_block_comment', '', 0);
    token.map = [start, line + 1];
    state.line = line + 1;
    return true;
}, { alt: ['paragraph'] });
markdown.renderer.rules.note_block_comment = () => '';


function withoutLineComments(source) {
    const { directiveLines } = noteAppearance(source);
    if (!directiveLines.length && !commentLine.test(source) && !blockCommentStart.test(source)) return { text: source };

    const normalized = source.replace(/\r\n?/g, '\n');
    const blocks = [];
    markdown.block.parse(normalized, markdown, {}, blocks);
    const codeLines = new Set();
    const hiddenLines = new Set(directiveLines);
    for (const block of blocks) {
        const targets = block.type === 'note_block_comment' ? hiddenLines
            : block.type === 'fence' || block.type === 'code_block' || block.meta?.isolated ? codeLines : null;
        if (!targets) continue;
        for (let line = block.map[0]; line < block.map[1]; line++) targets.add(line);
    }

    const visible = [];
    // Task controls still point to the original editable source lines.
    const sourceLines = [];
    normalized.split('\n').forEach((line, index) => {
        if (hiddenLines.has(index) || (commentLine.test(line) && !codeLines.has(index))) return;
        visible.push(line);
        sourceLines.push(index);
    });
    return { text: visible.join('\n'), sourceLines };
}

export function renderNote(source, path, canToggleTasks = false, taskPrefix, gridPreview = false) {
    const appearance = noteAppearance(source);
    if (appearance.source.trim() === liveInboxMarker) return liveInboxMarkup;
    const { text, sourceLines } = withoutLineComments(source);
    const env = { path, canToggleTasks, sourceLines, taskPrefix, gridPreview };
    if (!appearance.grid) return markdown.render(text, env);

    // Keep the stored source as plain references. Only group top-level
    // references in View; headings, prose, code and list nesting stay intact.
    const tokens = markdown.parse(text, env);
    let html = '';
    let start = 0;
    const entry = token => token?.type === 'note_variable_block' && token.level === 0;
    for (let i = 0; i < tokens.length; i++) {
        if (!entry(tokens[i])) continue;
        html += markdown.renderer.render(tokens.slice(start, i), markdown.options, env);
        html += '<section class="page-grid" aria-label="Page grid">';
        while (entry(tokens[i])) {
            const token = tokens[i++];
            const target = '/' + token.meta.name;
            const name = readablePath(target).slice(1).toLowerCase().replaceAll('-', ' ').replaceAll('/', ' / ');
            const href = escape(pageHref(target));
            html += '<article class="page-grid-tile" data-grid-line="' + sourceLines[token.map[0]] + '">' +
                '<a class="page-grid-link" href="' + href + '" aria-label="' + escape(name) + '"></a>' +
                (canToggleTasks && !taskPrefix && !gridPreview
                    ? '<a class="grid-drag-zone" href="' + href + '" tabindex="-1" aria-hidden="true"></a>' : '') +
                '<div class="page-grid-content">' +
                markdown.renderer.render([token], markdown.options, env) + '</div></article>';
        }
        html += '</section>';
        start = i--;
    }
    return html + markdown.renderer.render(tokens.slice(start), markdown.options, env);
}

// A links-only homepage can use cards without a new editor or stored format.
export function landingLinks(markup) {
    const elements = nodes => nodes.filter(node => node.nodeName !== '#text' || node.value.trim());
    const cards = [];

    function readLinks(nodes) {
        const items = elements(nodes);
        if (!items.length) return false;
        for (const item of items) {
            if (item.nodeName === 'p' || item.nodeName === 'ul' || item.nodeName === 'ol' || item.nodeName === 'li') {
                if (!readLinks(item.childNodes ?? [])) return false;
                continue;
            }
            if (item.nodeName === 'br') continue;
            if (item.nodeName !== 'a' || item.childNodes.some(node => node.nodeName !== '#text')) return false;
            const href = attr(item, 'href');
            const label = item.childNodes.map(node => node.value).join('').trim();
            if (!label || !/^(?:https?:\/\/|\/(?![\\/]))/i.test(href)) return false;
            try {
                const url = new URL(href, 'https://qk.rs');
                if (!['https:', 'http:'].includes(url.protocol)) return false;
                const external = url.hostname !== 'qk.rs';
                cards.push({ label, href, external, detail: (external ? url.hostname : '') +
                    (url.pathname === '/' && external ? '' : url.pathname) });
            } catch {
                return false;
            }
        }
        return true;
    }

    return markup && readLinks(parseFragment(markup).childNodes) && cards.length >= 2 ? cards : null;
}


const blockVariable = new RegExp(String.raw`^=(${variableNamePattern})(?::([1-9]\d{0,3}))?$`, 'u');
markdown.block.ruler.before('paragraph', 'note_variable_block', (state, start, _end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const literal = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]).trimEnd();
    const match = literal.match(blockVariable);
    const path = variableNotePath(match?.[1]);
    if (!path || (match[2] && !imageWidth(match[2]))) return false;
    if (!silent) {
        const token = state.push('note_variable_block', 'div', 0);
        token.content = literal;
        token.meta = { name: path.slice(1), width: match[2] };
        token.map = [start, start + 1];
        state.line = start + 1;
    }
    return true;
}, { alt: ['paragraph'] });
markdown.renderer.rules.note_variable_block = (tokens, index) => {
    const { content, meta } = tokens[index];
    return '<div class="note-variable" data-variable="' + meta.name + '" data-variable-block' +
        widthAttributes(meta.width) + '>' + escape(content) + '</div>\n';
};

export function renderVariable(source, path, block = false, _sized = false, tasks, gridPreview = false) {
    if (block || noteAppearance(source).source.trim() === liveInboxMarker) return renderNote(source, path, tasks?.enabled, tasks?.prefix, gridPreview);
    const visible = withoutLineComments(source).text;
    const media = standaloneMedia(visible.trim());
    if (media?.kind === 'image') return noteImageMarkup(media.src, true);
    return markdown.renderInline(visible, { path });
}

export function noteReferences(source) {
    const tags = new Set();
    const variables = new Set();
    const tooltips = new Set();
    if (!source || standaloneHtml(source)) return { tags, variables, tooltips };
    for (const block of markdown.parse(withoutLineComments(source).text, {})) {
        if (block.type === 'note_variable_block') variables.add(block.meta.name);
        for (const token of block.children ?? []) {
            if (token.type !== 'legacy_links') continue;
            for (const node of token.meta) {
                if (node.nodeName === 'a') {
                    const tag = attr(node, 'href').match(tagHref)?.[1];
                    if (tag && tag.length <= 128) tags.add(tag);
                } else if (node.nodeName === '#text') {
                    for (const [, marker, name] of node.value.matchAll(variablePattern())) {
                        const target = variableNotePath(name);
                        if (target) {
                            variables.add(target.slice(1));
                            if (marker === '+') tooltips.add(target.slice(1));
                        }
                    }
                }
            }
        }
    }
    return { tags, variables, tooltips };
}
