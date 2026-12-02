// Elements that are controls of their own, focusable without a tabindex
const CONTROL_SELECTOR =
    'a[href], button, input, select, textarea, [contenteditable]';

// Inputs that aren't typed into
const NON_TEXT_INPUT_TYPES = new Set([
    'button',
    'checkbox',
    'color',
    'file',
    'image',
    'radio',
    'range',
    'reset',
    'submit',
]);

/**
    Function: O.isTextField

    Parameters:
        node - {Element} The element to check.

    Returns:
        {Boolean} Is it a field the user types into?
*/
const isTextField = (node) =>
    (node.nodeName === 'INPUT' && !NON_TEXT_INPUT_TYPES.has(node.type)) ||
    node.nodeName === 'TEXTAREA' ||
    !!node.isContentEditable;

/**
    Function: O.isDrawn

    Parameters:
        node - {Element} The element to check.

    Returns:
        {Boolean} Is it laid out, rather than not in the document or hidden
        with display: none (itself or an ancestor)?
*/
const isDrawn = (node) => !!node.getClientRects().length;

/**
    Function: O.isTabbable

    Parameters:
        node - {Element} The element to check.

    Returns:
        {Boolean} Can Tab move focus to it?
*/
const isTabbable = (node) =>
    node.tabIndex >= 0 &&
    !node.disabled &&
    node.type !== 'hidden' &&
    isDrawn(node);

export { CONTROL_SELECTOR, isDrawn, isTabbable, isTextField };
