// Ignore only the dynamic attributes emitted by the task-list renderer. Keep
// all other markup, including iframe source and disabled state, in the check.
function neutralMarkup(markup) {
    return markup
        .replace(/(<input class="task-checkbox" type="checkbox" id="note-task-\d+" data-task-line="\d+" aria-label=")Mark task (?:in)?complete"(?: checked)?/g, '$1Mark task"')
        .replace(/(<label for="note-task-\d+" class="task-label)(?: task-done)?"/g, '$1"');
}

export function patchTaskList(node, before, after) {
    if (before === after) return false;
    if (!before?.includes('data-task-line=') || neutralMarkup(before) !== neutralMarkup(after)) return false;

    const template = node.ownerDocument.createElement('template');
    template.innerHTML = after;
    const selector = 'input.task-checkbox[data-task-line]';
    const intended = [...template.content.querySelectorAll(selector)];
    // A transcluded note can reuse line numbers. Its tasks are not owned by
    // this editor, so leave its DOM and bindings alone.
    const current = [...node.querySelectorAll(selector)]
        .filter(input => !input.closest('.note-variable, .variable-popover'));
    if (intended.length !== current.length || intended.some((input, i) => input.id !== current[i].id)) return false;
    intended.forEach((input, i) => {
        const old = current[i];
        const checked = input.hasAttribute('checked');
        old.toggleAttribute('checked', checked);
        old.checked = checked;
        old.setAttribute('aria-label', input.getAttribute('aria-label'));
        if (old.nextElementSibling?.matches('label.task-label')) {
            old.nextElementSibling.classList.toggle('task-done', checked);
        }
    });
    return true;
}
