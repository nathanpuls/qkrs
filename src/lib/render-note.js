import MarkdownIt from 'markdown-it';
import { parse, parseFragment } from 'parse5';
import { formatTextForView } from './regex.js';
import { shorthandPath } from './notes.js';

const markdown = MarkdownIt({ html: true, breaks: true }).disable('image');
const escape = markdown.utils.escapeHtml;
// Parse raw markup as a single token where possible, so linkification never
// modifies attributes or the contents of a raw HTML block.
markdown.renderer.rules.html_inline = (tokens, index) => escape(tokens[index].content);
markdown.renderer.rules.html_block = (tokens, index) =>
    '<p>' + escape(tokens[index].content.trimEnd()).replaceAll('\n', '<br>') + '</p>\n';
const variablePattern = () => /(?<![\w/$])(?:\$|%24)([A-Za-z][\w-]*)/g;
const tagHref = /^\/x\/hashtag\/\?tag=([a-z0-9_-]+)$/;
export const templatePattern = () => /(?:\$|%24)(?![\w-])/gi;

function legacyNodes(text) {
    return parseFragment(formatTextForView(text)).childNodes;
}

function attr(node, name) {
    return node.attrs?.find(item => item.name === name)?.value ?? '';
}

function linkAttributes(href) {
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
    const external = linkAttributes(href) !== '';
    if (external) {
        tokens[index].attrSet('rel', 'noreferrer');
    }
    return linkOpen(tokens, index, options, env, renderer);
};

function renderLegacyNode(node, path) {
    if (node.nodeName === '#text') {
        const text = escape(node.value);
        return text.replace(variablePattern(), (literal, name) =>
            '<span class="note-variable" data-variable="' + name.toLowerCase() + '">' + literal + '</span>');
    }
    if (node.nodeName === 'br') return '<br>';
    const children = (node.childNodes ?? []).map(child => renderLegacyNode(child, path)).join('');
    if (node.nodeName !== 'a') return children;
    const href = attr(node, 'href');
    if (!/^(?:https?:\/\/|mailto:|tel:|\/(?![\\/]))/i.test(href)) return children;
    const label = (node.childNodes ?? []).map(child => child.nodeName === 'br' ? '<br>' : escape(child.value ?? '')).join('');
    return '<a href="' + escape(shorthandPath(path, href)) + '"' + linkAttributes(href) + '>' + label + '</a>';
}

markdown.core.ruler.after('text_join', 'legacy_links', state => {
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

export function standaloneHtml(source) {
    const text = source.trimStart();
    if (!/^(?:<!doctype\s+html\s*>|<html(?:\s|>))/i.test(text)) return false;
    const document = parse(text, { sourceCodeLocationInfo: true });
    const html = document.childNodes.find(node => node.nodeName === 'html');
    const body = html?.childNodes.find(node => node.nodeName === 'body');
    return Boolean(html?.sourceCodeLocation?.endTag || body?.sourceCodeLocation?.endTag);
}

export function isolatedDocument(source) {
    // Put the policy before any user markup. The iframe also has an opaque origin.
    const policy = "default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src https: data: blob:; media-src https: data: blob:; font-src https: data:; form-action 'none'; base-uri 'none'";
    return '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
        source.trimStart().replace(/^<!doctype\s+html\s*>/i, '');
}

export function renderNote(source, path) {
    return markdown.render(source, { path });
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

export function renderVariable(source, path) {
    return markdown.renderInline(source, { path });
}

export function noteReferences(source) {
    const tags = new Set();
    const variables = new Set();
    if (!source || standaloneHtml(source)) return { tags, variables };
    for (const block of markdown.parse(source, {})) {
        for (const token of block.children ?? []) {
            if (token.type !== 'legacy_links') continue;
            for (const node of token.meta) {
                if (node.nodeName === 'a') {
                    const tag = attr(node, 'href').match(tagHref)?.[1];
                    if (tag && tag.length <= 128) tags.add(tag);
                } else if (node.nodeName === '#text') {
                    for (const [, name] of node.value.matchAll(variablePattern())) variables.add(name.toLowerCase());
                }
            }
        }
    }
    return { tags, variables };
}
