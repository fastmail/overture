/*
    Installs the fake DOM before the autocomplete modules load: they create
    <mark> elements, and AutoCompleteController pulls in the view classes,
    which read the DOM at import time.
*/
import { installFakeDOM, keyEvent } from '../dom/fakeDOM.mjs';

const { document } = installFakeDOM();

await import('../../source/Global.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');

export const flush = () => RunLoop.flushAllQueues();

export { document, keyEvent };

// What a rendered fragment reads as: strings as is, <mark>s as [text].
export const describeNodes = (nodes) =>
    nodes.map((node) =>
        typeof node === 'string'
            ? node
            : `${node.nodeName}:${node.textContent}`,
    );
