import { noteAppearance } from './notes.js';

export const expanderRulesPath = '/@text-expander';

export function readExpansionRules(source) {
    const rules = new Map();
    let prefix = '.';
    for (const line of (source ?? '').split(/\r?\n/, 200)) {
        const trimmed = line.trim();
        const setting = /^prefix[ \t]*=[ \t]*(\S{1,12})$/iu.exec(trimmed);
        if (setting) {
            prefix = setting[1];
            continue;
        }
        const rule = /^([\p{L}\p{N}_'-]{1,48})[ \t]*=[ \t]*([^\r\n<>\x00-\x1f]{1,140})$/u.exec(trimmed);
        if (rule && rule[1].toLowerCase() !== 'prefix') rules.set(rule[1].toLowerCase(), rule[2].trim());
    }
    return { prefix, rules };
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

export function expandText(text, caret, config) {
    if (!config?.rules.size || !noteAppearance(text).textExpander ||
        /^[\p{L}\p{N}_'-]/u.test(text.slice(caret))) return null;
    const { prefix, rules } = config;
    for (const [trigger, replacement] of rules) {
        const start = caret - prefix.length - trigger.length;
        if (start < 0 || text.slice(start, start + prefix.length) !== prefix ||
            text.slice(start + prefix.length, caret).toLowerCase() !== trigger ||
            (start > 0 && !/[\s“"'(]/u.test(text[start - 1])) || isCodeOrLink(text, start)) continue;
        const rest = text.slice(caret);
        const spacer = rest.startsWith(' ') ? '' : ' ';
        return { text: text.slice(0, start) + replacement + spacer + rest, caret: start + replacement.length + 1 };
    }
    return null;
}
