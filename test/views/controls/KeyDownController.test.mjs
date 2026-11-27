import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fire, flush } from './helpers.mjs';

const { KeyDownController } =
    await import('../../../source/views/controls/KeyDownController.js');
const { ViewEventsController } =
    await import('../../../source/views/ViewEventsController.js');

const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const isRegistered = (controller) =>
    ViewEventsController._eventTargets.some(
        ([, target]) => target === controller,
    );

test('registers for view events until destroyed', () => {
    const controller = new KeyDownController();
    assert.equal(isRegistered(controller), true);
    controller.destroy();
    assert.equal(isRegistered(controller), false);
});

test('tracks the trigger key going down and up', () => {
    const controller = new KeyDownController({ key: 'Meta' });
    fire(controller, 'keydown', { key: 'Shift' });
    assert.equal(controller.get('isKeyDown'), false);
    fire(controller, 'keydown', { key: 'Meta' });
    assert.equal(controller.get('isKeyDown'), true);
    fire(controller, 'keyup', { key: 'Shift' });
    assert.equal(controller.get('isKeyDown'), true);
    fire(controller, 'keyup', { key: 'Meta' });
    assert.equal(controller.get('isKeyDown'), false);
    controller.destroy();
});

test('losing focus counts as the key going up', () => {
    const controller = new KeyDownController({ key: 'Meta' });
    fire(controller, 'keydown', { key: 'Meta' });
    fire(controller, 'blur', {});
    assert.equal(controller.get('isKeyDown'), false);
    controller.destroy();
});

test('with a delay, only activates if the key is held long enough', async () => {
    const controller = new KeyDownController({ key: 'Meta', delay: 20 });
    fire(controller, 'keydown', { key: 'Meta' });
    assert.equal(controller.get('isKeyDown'), false);
    fire(controller, 'keyup', { key: 'Meta' });
    await wait(40);
    flush();
    assert.equal(controller.get('isKeyDown'), false);

    fire(controller, 'keydown', { key: 'Meta' });
    await wait(40);
    flush();
    assert.equal(controller.get('isKeyDown'), true);
    controller.destroy();
    assert.equal(controller.get('isKeyDown'), false);
});

test(
    'the default trigger off Apple platforms is the Control key',
    {
        todo: "the default key is 'Ctrl', but KeyboardEvent#key reports 'Control'",
    },
    () => {
        // navigator.platform is linux in these tests
        const controller = new KeyDownController();
        fire(controller, 'keydown', { key: 'Control' });
        assert.equal(controller.get('isKeyDown'), true);
        controller.destroy();
    },
);
