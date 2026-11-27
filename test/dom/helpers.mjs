/*
    Installs the fake DOM (see fakeDOM.mjs) before loading the dom modules,
    which read document and patch Element.prototype at import time.
*/
import { installFakeDOM } from './fakeDOM.mjs';

const { document, window } = installFakeDOM();

await import('../../source/Global.js');
const Element = await import('../../source/dom/Element.js');
const { bind } = await import('../../source/foundation/Binding.js');
const { Obj } = await import('../../source/foundation/Object.js');
const RunLoop = await import('../../source/foundation/RunLoop.js');

export { document, window, Element, bind, Obj, RunLoop };
