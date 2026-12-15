const icon = shape => '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shape + '</svg>';
const copyIcon = icon('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>');
const checkIcon = icon('<path d="m5 12 4 4L19 6"/>');
const errorIcon = icon('<path d="M12 5v8m0 5h.01"/>');

export function codeBlockMarkup(pre) {
    return '<div class="note-code-block">' + pre +
        '<button type="button" class="note-copy-code" aria-label="Copy code" title="Copy code">' +
        copyIcon + '</button><span class="note-code-status" role="status"></span></div>\n';
}

export function bindCodeCopies(root, onNotice) {
    let inlineAttempt = 0;
    const onInline = async event => {
        const code = event.target.closest?.('.note-inline-code');
        if (!code || !root.contains(code) || event.defaultPrevented ||
            event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
            (event.type === 'click' && (event.button !== 0 || document.getSelection()?.toString())) ||
            (event.type === 'keydown' && (!['Enter', ' '].includes(event.key) || event.repeat))) return;
        event.preventDefault();
        const attempt = ++inlineAttempt;
        let message;
        try {
            await navigator.clipboard.writeText(code.textContent);
            message = 'Copied';
        } catch { message = 'Could not copy'; }
        if (attempt === inlineAttempt && root.contains(code)) onNotice?.(message);
    };
    const feedback = new Map();
    const onClick = async event => {
        const button = event.target.closest?.('.note-copy-code');
        if (!button || !root.contains(button)) return;
        const block = button.closest('.note-code-block');
        const code = block?.querySelector(':scope > pre > code');
        const status = block?.querySelector(':scope > .note-code-status');
        if (!code || !status) return;
        const previous = feedback.get(button);
        clearTimeout(previous?.timer);
        const attempt = {};
        feedback.set(button, attempt);
        let copied = false;
        try {
            await navigator.clipboard.writeText(code.textContent);
            copied = true;
        } catch {}
        if (feedback.get(button) !== attempt || !root.contains(button)) return;
        button.innerHTML = copied ? checkIcon : errorIcon;
        status.textContent = copied ? 'Code copied' : 'Could not copy code';
        attempt.timer = setTimeout(() => {
            feedback.delete(button);
            button.innerHTML = copyIcon;
            status.textContent = '';
        }, 1600);
    };
    const onKey = event => {
        if (event.key !== 'c' || event.defaultPrevented || event.isComposing || event.ctrlKey ||
            event.metaKey || event.altKey || event.shiftKey ||
            event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])') ||
            document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') ||
            document.getSelection()?.toString()) return;
        const focused = event.target?.closest?.('.note-code-block');
        const block = focused && root.contains(focused) ? focused : root.querySelector('.note-code-block:hover');
        const button = block?.querySelector(':scope > .note-copy-code');
        if (!button) return;
        event.preventDefault();
        if (!event.repeat) button.click();
    };
    root.addEventListener('click', onClick);
    root.addEventListener('click', onInline);
    root.addEventListener('keydown', onInline);
    window.addEventListener('keydown', onKey, true);
    return () => {
        root.removeEventListener('click', onClick);
        root.removeEventListener('click', onInline);
        root.removeEventListener('keydown', onInline);
        inlineAttempt += 1;
        window.removeEventListener('keydown', onKey, true);
        for (const attempt of feedback.values()) clearTimeout(attempt.timer);
        feedback.clear();
    };
}
