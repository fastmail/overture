import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { byTag, find, fire, flush, mount, unmount } from './helpers.mjs';

const { FileButtonView } =
    await import('../../../source/views/controls/FileButtonView.js');
const { Obj } = await import('../../../source/foundation/Object.js');

const fileInput = (view) => find(view.get('layer'), byTag('input'));

const choose = (view, files) => {
    const input = fileInput(view);
    input.files = files;
    input.value = 'C:\\fakepath\\' + (files[0]?.name || '');
    fire(view, 'change', { target: input });
};

describe('FileButtonView rendering', () => {
    test('draws a hidden file input reflecting the accept options', () => {
        const view = new FileButtonView({
            label: 'Upload',
            acceptMultiple: true,
            acceptFolder: true,
            acceptOnlyTypes: 'image/png,image/jpeg',
        }).render();
        const input = fileInput(view);
        assert.equal(input.getAttribute('type'), 'file');
        assert.equal(input.getAttribute('accept'), 'image/png,image/jpeg');
        assert.equal(input.multiple, true);
        assert.equal(input.webkitdirectory, true);
        assert.ok(input.classList.contains('v-FileButton-input'));
    });

    test('accepts any single file by default', () => {
        const input = fileInput(new FileButtonView().render());
        assert.equal(input.getAttribute('accept'), null);
        assert.equal(input.multiple, false);
        assert.equal(input.webkitdirectory, undefined);
    });

    test('is styled as a button', () => {
        const view = new FileButtonView();
        const names = view.get('className').split(' ');
        assert.ok(names.includes('v-Button'));
        assert.ok(names.includes('v-FileButton'));
        view.set('isDisabled', true);
        assert.ok(view.get('className').split(' ').includes('is-disabled'));
    });

    test('tabIndex and disabled apply to the button, not the input', () => {
        const view = mount(new FileButtonView({ tabIndex: -1 }));
        const layer = view.get('layer');
        view.set('tabIndex', 0).set('isDisabled', true);
        flush();
        assert.equal(layer.tabIndex, 0);
        assert.equal(layer.disabled, true);
        unmount(view);
    });
});

describe('FileButtonView activation', () => {
    test('activating opens the file picker', () => {
        const view = mount(new FileButtonView());
        view.activate();
        assert.equal(fileInput(view).clickCount, 1);
        unmount(view);
    });

    test('chosen files are passed to the target method', () => {
        const calls = [];
        const target = {
            upload: (...args) => calls.push(args),
        };
        const view = mount(new FileButtonView({ target, method: 'upload' }));
        const files = [{ name: 'a.png' }, { name: 'b.png' }];
        choose(view, files);
        assert.deepEqual(calls, [[files, view]]);
        // Cleared so choosing the same file again fires a change
        assert.equal(fileInput(view).value, '');
        unmount(view);
    });

    test('or fired as the action with the files', () => {
        const target = new Obj();
        const fired = [];
        target.on('filesChosen', (event) => fired.push(event));
        const view = mount(
            new FileButtonView({ target, action: 'filesChosen' }),
        );
        const files = [{ name: 'a.txt' }];
        choose(view, files);
        assert.equal(fired.length, 1);
        assert.deepEqual(fired[0].files, files);
        assert.equal(fired[0].originView, view);
        unmount(view);
    });

    test('nothing is called with no files or while disabled', () => {
        const calls = [];
        const target = { upload: (files) => calls.push(files) };
        const view = mount(new FileButtonView({ target, method: 'upload' }));
        let activated = 0;
        view.on('button:activate', () => {
            activated += 1;
        });
        choose(view, []);
        view.set('isDisabled', true);
        choose(view, [{ name: 'x' }]);
        assert.deepEqual(calls, []);
        // The menu still needs to know the button was used
        assert.equal(activated, 2);
        unmount(view);
    });
});
