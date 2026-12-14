export const bullet = /^([ \t]*)[-+*](?:[ \t]+|$)/;

export function rowsFor(text) {
    let start = 0;
    const stack = [];
    return text.split('\n').map((value, index) => {
        const indent = value.match(/^[ \t]*/)[0].replaceAll('\t', '    ').length;
        if (value.trim()) {
            while (stack.length && stack.at(-1).indent >= indent) stack.pop();
            for (const ancestor of stack) ancestor.last = index;
        }
        const row = { value, index, start, indent, parent: stack.at(-1), last: index, list: bullet.test(value) };
        if (row.list) stack.push(row);
        start += value.length + 1;
        return row;
    });
}

// A selection retains its exact bytes and column on the adjacent source line.
export function reorder(text, start, end, direction, drop) {
    const rows = rowsFor(text);
    const row = rows.findLast(r => r.start <= start);
    const column = start - row.start;
    if (start !== end && drop === undefined) {
        const rest = text.slice(0, start) + text.slice(end);
        const target = rowsFor(rest)[row.index + direction];
        if (!target) return;
        let at = target.start + Math.min(column, target.value.length);
        if (/[\udc00-\udfff]/.test(rest[at])) at--;
        return { text: rest.slice(0, at) + text.slice(start, end) + rest.slice(at), start: at, end: at + end - start };
    }
    let index = drop ?? (direction < 0 ? row.index - 1 : row.last + 1);
    if (drop === undefined) {
        while (rows[index] && !rows[index].value.trim()) index += direction;
        while (rows[index]?.parent && rows[index].parent !== row.parent) index = rows[index].parent.index;
    }
    const target = rows[index];
    if (!target || target.parent !== row.parent || target === row || (row.parent && !target.list)) return;
    const a = direction < 0 ? target : row;
    const b = direction < 0 ? row : target;
    const values = rows.map(r => r.value);
    const first = values.slice(a.index, a.last + 1);
    const gap = values.slice(a.last + 1, b.index);
    const second = values.slice(b.index, b.last + 1);
    const replacement = drop === undefined ? [...second, ...gap, ...first] :
        direction < 0 ? [...second, ...first, ...gap] : [...gap, ...second, ...first];
    const newIndex = direction < 0 ? a.index : a.index + gap.length + second.length;
    const result = [...values.slice(0, a.index), ...replacement, ...values.slice(b.last + 1)];
    const caret = result.slice(0, newIndex).reduce((n, line) => n + line.length + 1, column);
    return { text: result.join('\n'), start: caret, end: caret };
}
