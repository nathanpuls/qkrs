import { noteAppearance, variableNotePath } from './notes.js';

export const magicRulesPath = '/@magic';

export function readMagicRules(source) {
    const rules = new Map();
    for (const line of (source ?? '').split(/\r?\n/, 200)) {
        const rule = /^([\p{L}\p{N}_'-]{1,48})[ \t]*=[ \t]*>?[ \t]*([^\r\n<>\x00-\x1f]{1,140})$/u.exec(line.trim());
        if (rule) rules.set(rule[1].toLowerCase(), rule[2].trim());
    }
    return rules;
}

function isCodeOrLink(text, at) {
    const lines = text.slice(0, at).split('\n');
    const current = lines.pop() ?? '';
    let fence = null;
    for (const line of lines) {
        const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (!marker) continue;
        if (!fence) fence = marker[1];
        else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
    }
    return Boolean(fence || /^(?: {4}|\t|\s*\/\/)/.test(current) ||
        (current.split('`').length - 1) % 2 || current.lastIndexOf('[') > current.lastIndexOf(']'));
}

export function expandMagic(text, caret, rules) {
    if (!rules?.size || !noteAppearance(text).magic) return null;
    const from = Math.max(0, caret - 52);
    const before = text.slice(from, caret);
    const match = /(^|[\s“"'(])([\p{L}\p{N}_'-]{1,48})([\s.,!?;:])$/u.exec(before);
    if (!match || (from && !match[1] && match.index === 0)) return null;
    const suffix = rules.get(match[2].toLowerCase());
    const end = caret - match[3].length;
    if (!suffix || /^\s*\(/.test(text.slice(end)) || isCodeOrLink(text, end)) return null;
    if (/^[$=]/.test(suffix) && variableNotePath(suffix.slice(1))) {
        const start = end - match[2].length;
        return { text: text.slice(0, start) + suffix + text.slice(end), caret: caret + suffix.length - match[2].length };
    }
    const insert = ' (' + suffix + ')';
    return { text: text.slice(0, end) + insert + text.slice(end), caret: caret + insert.length };
}
