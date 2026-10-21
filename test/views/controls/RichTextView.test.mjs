/*
    RichTextView wraps a Squire editor. These tests supply a stand-in editor
    through the createEditor() hook and cover the view's own logic: value
    storage, the editing layer, state derived from the editor's path, command
    delegation, focus, and image paste/drop. The toolbar, its menus and the
    link/image overlays are not covered; see the report.
*/
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { classes, document, fire, flush, mount, unmount } from './helpers.mjs';

const { Class } = await import('../../../source/core/Core.js');
const { RichTextView, TOOLBAR_HIDDEN, TOOLBAR_AT_TOP } =
    await import('../../../source/views/controls/RichTextView.js');

class FakeEditor {
    constructor(root, config) {
        this.root = root;
        this.config = config;
        this.html = '';
        this.path = 'DIV';
        this.formats = new Set();
        this.blocks = [];
        this.calls = [];
        this.listeners = {};
        this.selection = null;
    }
    setHTML(html) {
        this.html = html;
        return this;
    }
    getHTML() {
        return this.html;
    }
    getPath() {
        return this.path;
    }
    addEventListener(type, handler) {
        this.listeners[type] = handler;
        return this;
    }
    hasFormat(tag) {
        return this.formats.has(tag);
    }
    forEachBlock(fn) {
        this.blocks.some(fn);
    }
    getSelection() {
        return this.selection;
    }
    setSelection(range) {
        this.selection = range;
        return this;
    }
    getSelectedText() {
        return 'selected text';
    }
    insertImage() {
        const img = {};
        this.calls.push(['insertImage', img]);
        return img;
    }
}
for (const command of [
    'bold',
    'italic',
    'removeLink',
    'setFontSize',
    'setTextAlignment',
    'focus',
    'blur',
    'undo',
    'redo',
    'moveCursorToStart',
    'destroy',
]) {
    FakeEditor.prototype[command] = function (arg) {
        this.calls.push([command, arg]);
        return this;
    };
}

const RichText = Class({
    Name: 'RichText',
    Extends: RichTextView,
    showToolbar: TOOLBAR_HIDDEN,
    createEditor(root, config) {
        return new FakeEditor(root, config);
    },
});

const editorCalls = (view) =>
    view.get('editor').calls.map(([command]) => command);

describe('RichTextView value', () => {
    test('is stored until the editor exists, then handed to it', () => {
        const view = new RichText().set('value', '<p>Hi</p>');
        assert.equal(view.get('value'), '<p>Hi</p>');
        view.render();
        const editor = view.get('editor');
        assert.equal(editor.html, '<p>Hi</p>');
        editor.html = '<p>Edited</p>';
        assert.equal(view.get('value'), '<p>Edited</p>');
        view.set('value', '<p>Replaced</p>');
        assert.equal(editor.html, '<p>Replaced</p>');
    });
});

describe('RichTextView rendering', () => {
    test('creates the editing layer as an accessible textbox', () => {
        const view = new RichText({
            editorId: 'body',
            editorClassName: 'u-prose',
            ariaLabel: 'Message body',
            tabIndex: 2,
            editorConfig: { blockTag: 'P' },
            styles: 'p { margin: 0 }',
        }).render();
        const editor = view.get('editor');
        const root = editor.root;
        assert.deepEqual(editor.config, { blockTag: 'P' });
        assert.equal(root.id, 'body');
        assert.deepEqual(classes(root), ['u-prose', 'v-RichText-input']);
        assert.equal(root.getAttribute('role'), 'textbox');
        assert.equal(root.getAttribute('aria-multiline'), 'true');
        assert.equal(root.getAttribute('aria-label'), 'Message body');
        assert.equal(root.getAttribute('spellcheck'), 'true');
        assert.equal(root.tabIndex, 2);
        const style = view.get('layer').firstChild;
        assert.equal(style.nodeName, 'STYLE');
        assert.equal(style.textContent, 'p { margin: 0 }');
        // Squire's events are routed through the view
        assert.deepEqual(Object.keys(editor.listeners).sort(), [
            'cursor',
            'input',
            'pasteImage',
            'pathChange',
            'select',
            'undoStateChange',
        ]);
        assert.equal(editor.listeners.pathChange, view);
    });

    test('the editing layer is attached only while in the document', () => {
        const view = new RichText().render();
        const root = view.get('editor').root;
        assert.notEqual(root.parentNode, view.get('layer'));
        mount(view);
        assert.equal(root.parentNode, view.get('layer'));
        assert.ok(editorCalls(view).includes('moveCursorToStart'));
        unmount(view);
        assert.notEqual(root.parentNode, view.get('layer'));
        // Kept in a fragment so DOM Range calls still work on it
        assert.equal(root.parentNode.nodeType, 11);
    });

    test('isDisabled and tabIndex are drawn on the editing layer', () => {
        const view = mount(new RichText({ isDisabled: true }));
        const root = view.get('editor').root;
        assert.equal(root.getAttribute('contenteditable'), 'false');
        view.set('isDisabled', false).set('tabIndex', -1);
        flush();
        assert.equal(root.getAttribute('contenteditable'), 'true');
        assert.equal(root.tabIndex, -1);
        unmount(view);
    });

    test('className reflects focus, disabled and toolbar mode', () => {
        const view = new RichText();
        assert.deepEqual(classes(view.get('className')), [
            'v-RichText',
            'v-RichText--noToolbar',
        ]);
        view.set('isFocused', true).set('isDisabled', true);
        assert.deepEqual(classes(view.get('className')), [
            'is-disabled',
            'is-focused',
            'v-RichText',
            'v-RichText--noToolbar',
        ]);
        const withToolbar = new RichTextView({ showToolbar: TOOLBAR_AT_TOP });
        assert.equal(withToolbar.get('className'), 'v-RichText');
    });

    test('destroying the view destroys the editor', () => {
        const view = new RichText().render();
        const editor = view.get('editor');
        view.destroy();
        assert.ok(editor.calls.some(([command]) => command === 'destroy'));
    });
});

describe('RichTextView format state', () => {
    const withPath = (path) => {
        const view = new RichText().render();
        fire(view, 'pathChange', { detail: { path } });
        return view;
    };

    test('reads inline formats from the path', () => {
        const view = withPath('DIV>B>I>A');
        assert.equal(view.get('isBold'), true);
        assert.equal(view.get('isItalic'), true);
        assert.equal(view.get('isLink'), true);
        assert.equal(view.get('isUnderlined'), false);
        assert.equal(view.get('isStriked'), false);
    });

    test('matches whole tag names only', () => {
        const view = withPath('BLOCKQUOTE>SPAN.font');
        // Neither B (BLOCKQUOTE) nor S (SPAN) is applied
        assert.equal(view.get('isBold'), false);
        assert.equal(view.get('isStriked'), false);
    });

    test('lists and code come from the path too', () => {
        assert.equal(withPath('UL>LI').get('isUnorderedList'), true);
        assert.equal(withPath('OL>LI').get('isOrderedList'), true);
        assert.equal(withPath('PRE').get('isCode'), true);
        assert.equal(withPath('DIV>CODE').get('isCode'), true);
        assert.equal(withPath('DIV').get('isCode'), false);
    });

    test('a selection spanning nodes asks the editor', () => {
        const view = withPath('(selection)');
        const editor = view.get('editor');
        editor.formats.add('U').add('CODE');
        view.propertyDidChange('path');
        assert.equal(view.get('isUnderlined'), true);
        assert.equal(view.get('isBold'), false);
        assert.equal(view.get('isCode'), true);
    });

    test('alignment and direction come from the path, with defaults', () => {
        const view = withPath('DIV.align-center[dir=rtl]>B');
        assert.equal(view.get('alignment'), 'center');
        assert.equal(view.get('direction'), 'rtl');
        const plain = withPath('DIV');
        assert.equal(plain.get('alignment'), 'left');
        assert.equal(plain.get('direction'), 'ltr');
    });

    test('across a selection, alignment is shared or empty', () => {
        const view = new RichText().render();
        const editor = view.get('editor');
        editor.blocks = [
            { style: { textAlign: 'right' }, dir: 'rtl' },
            { style: { textAlign: 'right' }, dir: 'rtl' },
        ];
        fire(view, 'pathChange', { detail: { path: '(selection)' } });
        assert.equal(view.get('alignment'), 'right');
        assert.equal(view.get('direction'), 'rtl');

        editor.blocks.push({ style: { textAlign: '' }, dir: '' });
        view.propertyDidChange('path');
        assert.equal(view.get('alignment'), '');
        assert.equal(view.get('direction'), '');
    });

    test('undo state follows the editor', () => {
        const view = new RichText().render();
        const event = fire(view, 'undoStateChange', {
            detail: { canUndo: true, canRedo: false },
        });
        assert.equal(view.get('canUndo'), true);
        assert.equal(view.get('canRedo'), false);
        assert.equal(event.propagationStopped, true);
    });

    test('tracks whether text is selected', () => {
        const view = new RichText().render();
        fire(view, 'select');
        assert.equal(view.get('isTextSelected'), true);
        fire(view, 'cursor');
        assert.equal(view.get('isTextSelected'), false);
    });
});

describe('RichTextView commands', () => {
    test('formatting commands are passed to the editor', () => {
        const view = new RichText().render();
        view.bold().italic().setFontSize('16px').setTextAlignment('right');
        assert.deepEqual(view.get('editor').calls, [
            ['bold', undefined],
            ['italic', undefined],
            ['setFontSize', '16px'],
            ['setTextAlignment', 'right'],
        ]);
    });

    test('undo and redo refocus the editor', () => {
        const view = new RichText().render();
        view.undo().redo();
        assert.deepEqual(editorCalls(view), ['undo', 'focus', 'redo', 'focus']);
    });

    test('commands before the editor exists do nothing', () => {
        const view = new RichText();
        assert.equal(view.bold(), view);
        assert.equal(view.focus(), view);
        assert.equal(view.getSelectedText(), '');
    });

    test('getSelectedText asks the editor', () => {
        const view = new RichText().render();
        assert.equal(view.getSelectedText(), 'selected text');
    });

    test('the link shortcut removes an existing link', () => {
        const view = new RichText().render();
        fire(view, 'pathChange', { detail: { path: 'DIV>A' } });
        const event = fire(view, 'keydown', { key: 'k', ctrlKey: true });
        assert.equal(event.defaultPrevented, true);
        assert.ok(editorCalls(view).includes('removeLink'));
    });

    test('Escape blurs the editor', () => {
        const view = new RichText().render();
        fire(view, 'keydown', { key: 'Escape', keyCode: 27 });
        assert.deepEqual(editorCalls(view), ['blur']);
    });
});

describe('RichTextView focus', () => {
    test('focus shows the toolbar; it hides after blur', async () => {
        const view = mount(new RichText());
        fire(view, 'focus');
        assert.equal(view.get('isFocused'), true);
        assert.equal(view.get('isToolbarShown'), true);
        fire(view, 'blur');
        assert.equal(view.get('isFocused'), false);
        // Checked in the next event loop, in case focus moved to the toolbar
        assert.equal(view.get('isToolbarShown'), true);
        await new Promise((resolve) => setTimeout(resolve, 5));
        assert.equal(view.get('isToolbarShown'), false);
        unmount(view);
    });

    test('the selection is restored when re-entering the document', () => {
        const view = mount(new RichText());
        const editor = view.get('editor');
        const text = document.createTextNode('hello');
        editor.selection = {
            startContainer: text,
            startOffset: 1,
            endContainer: text,
            endOffset: 4,
        };
        fire(view, 'focus');
        unmount(view);
        assert.deepEqual(view.get('savedSelection'), {
            sc: text,
            so: 1,
            ec: text,
            eo: 4,
        });
        editor.selection = null;
        editor.calls.length = 0;
        mount(view);
        assert.equal(editor.selection.startContainer, text);
        assert.equal(editor.selection.startOffset, 1);
        assert.equal(editor.selection.endOffset, 4);
        assert.ok(editorCalls(view).includes('focus'));
        assert.equal(view.get('savedSelection'), null);
        unmount(view);
    });

    test('clicking an image inside a link does not follow the link', () => {
        const view = mount(new RichText());
        const link = document.createElement('a');
        const img = document.createElement('img');
        link.appendChild(img);
        view.get('editor').root.appendChild(link);
        assert.equal(
            fire(view, 'click', { target: img }).defaultPrevented,
            true,
        );
        assert.equal(
            fire(view, 'click', { target: img, metaKey: true })
                .defaultPrevented,
            false,
        );
        assert.equal(
            fire(view, 'click', { target: link }).defaultPrevented,
            false,
        );
        unmount(view);
    });
});

describe('RichTextView images', () => {
    class FakeFileReader {
        readAsDataURL(file) {
            this.result = `data:${file.type};base64,AAAA`;
            this.onload();
        }
    }
    globalThis.FileReader = window.FileReader = FakeFileReader;

    const insertedImages = (view) =>
        view
            .get('editor')
            .calls.filter(([command]) => command === 'insertImage')
            .map(([, img]) => img.src);

    test('pasted images of accepted types are inserted', () => {
        const view = new RichText().render();
        const item = (type) => ({
            type,
            getAsFile: () => ({ type }),
        });
        fire(view, 'pasteImage', {
            detail: {
                clipboardData: {
                    items: [
                        item('image/png'),
                        item('text/plain'),
                        item('image/x-unknown'),
                        { type: 'image/gif', getAsFile: () => null },
                    ],
                },
            },
        });
        assert.deepEqual(insertedImages(view), ['data:image/png;base64,AAAA']);
    });

    test('dropped image files are inserted', () => {
        const view = new RichText().render();
        view.drop({
            hasDataType: (type) => type === 'image/jpeg',
            getFiles: (pattern) =>
                [{ type: 'image/jpeg' }, { type: 'text/plain' }].filter(
                    (file) => pattern.test(file.type),
                ),
        });
        assert.deepEqual(insertedImages(view), ['data:image/jpeg;base64,AAAA']);
    });

    test('a drop without images inserts nothing', () => {
        const view = new RichText().render();
        view.drop({
            hasDataType: () => false,
            getFiles: () => [{ type: 'image/png' }],
        });
        assert.deepEqual(insertedImages(view), []);
    });
});
