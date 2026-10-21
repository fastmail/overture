import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { document } from './helpers.mjs';

const { announce } = await import('../../source/dom/announce.js');

// announce() writes its message after a short delay
const wait = (ms) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const regionsIn = (container) =>
    container.childNodes.filter(
        (node) =>
            node.nodeType === 1 &&
            ['status', 'alert'].includes(node.getAttribute('role')),
    );

describe('announce', () => {
    test('writes the message into a status region in the body', async () => {
        document.body.focus();
        announce('Moved to Archive');
        const [region] = regionsIn(document.body);
        assert.equal(region.getAttribute('role'), 'status');
        assert.equal(region.textContent, '');
        await wait(150);
        assert.equal(region.textContent, 'Moved to Archive');
    });

    test('an assertive message goes in an alert region', async () => {
        document.body.focus();
        announce('Could not save', true);
        await wait(150);
        const alert = regionsIn(document.body).find(
            (node) => node.getAttribute('role') === 'alert',
        );
        assert.equal(alert.textContent, 'Could not save');
    });

    test('reuses the region, emptying it so a repeat is still a change', async () => {
        document.body.focus();
        announce('Done');
        await wait(150);
        const [region] = regionsIn(document.body);
        announce('Done');
        assert.equal(region.textContent, '');
        await wait(150);
        assert.equal(region.textContent, 'Done');
        assert.equal(
            regionsIn(document.body).filter(
                (node) => node.getAttribute('role') === 'status',
            ).length,
            1,
        );
    });

    test('announces inside the modal dialog that has focus', async () => {
        const dialog = document.createElement('div');
        dialog.setAttribute('aria-modal', 'true');
        const button = document.createElement('button');
        dialog.appendChild(button);
        document.body.appendChild(dialog);
        button.focus();
        announce('Finance');
        await wait(150);
        const [region] = regionsIn(dialog);
        assert.equal(region.getAttribute('role'), 'status');
        assert.equal(region.textContent, 'Finance');
        document.body.removeChild(dialog);
        document.body.focus();
    });
});
