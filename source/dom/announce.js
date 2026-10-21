import { cancel, invokeAfterDelay } from '../foundation/RunLoop.js';

/*global document */

// Screen readers only announce changes to a live region they have already
// seen, so the regions are created once and kept in the document, and the
// message is written a moment after the region is emptied.
const ANNOUNCE_DELAY = 100;
const CLEAR_AFTER = 7000;

// While a modal dialog is open, screen readers ignore everything outside it,
// including a live region in the body, so each modal dialog that has focus
// gets regions of its own. Maps container -> Map(role -> region).
const regionsByContainer = new Map();
let clearToken = null;

const getContainer = () =>
    document.activeElement?.closest?.('[aria-modal="true"]') || document.body;

const forgetDisconnected = (except) => {
    for (const [known, regions] of regionsByContainer) {
        if (!known.isConnected && known !== except) {
            // If the container is put back in the document later, it would
            // otherwise keep these as well as the new regions made for it.
            for (const region of regions.values()) {
                region.remove();
            }
            regionsByContainer.delete(known);
        }
    }
};

const getRegion = (isAssertive) => {
    const container = getContainer();
    const key = isAssertive ? 'alert' : 'status';
    forgetDisconnected(container);
    let regions = regionsByContainer.get(container);
    if (!regions) {
        regions = new Map();
        regionsByContainer.set(container, regions);
    }
    let region = regions.get(key);
    if (!region || region.parentNode !== container) {
        region = document.createElement('div');
        regions.set(key, region);
        region.setAttribute('role', key);
        region.style.cssText =
            'position:absolute;width:1px;height:1px;margin:-1px;padding:0;' +
            'border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
        container.appendChild(region);
    }
    return region;
};

/**
    Function: O.announce

    Reads a message out to screen reader users, without showing anything on
    screen. Use it for the result of an action that otherwise only changes
    the display, e.g. "Moved to Archive".

    Parameters:
        message - {String} The text to announce.
        isAssertive - {Boolean} (optional) If true, interrupts whatever the
                      screen reader is currently saying. Reserve this for
                      errors and other urgent messages.
*/
const announce = (message, isAssertive) => {
    const region = getRegion(isAssertive);
    // Empty first so repeating the same message is still a change.
    region.textContent = '';
    invokeAfterDelay(() => {
        region.textContent = message;
    }, ANNOUNCE_DELAY);
    // Don't leave stale text for someone browsing with the virtual cursor.
    if (clearToken) {
        cancel(clearToken);
    }
    clearToken = invokeAfterDelay(() => {
        clearToken = null;
        forgetDisconnected(null);
        for (const regions of regionsByContainer.values()) {
            for (const liveRegion of regions.values()) {
                liveRegion.textContent = '';
            }
        }
    }, ANNOUNCE_DELAY + CLEAR_AFTER);
};

export { announce };
