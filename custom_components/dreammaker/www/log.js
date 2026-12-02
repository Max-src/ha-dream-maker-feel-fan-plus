/**
 * One prefixed logger for every module of the card, so its messages are easy
 * to filter in the browser console ("dream-maker-fan").
 *
 * debug() is silent unless debugging is on: `localStorage.dreammaker_debug = 1`
 * in the browser console (then reload), so a normal dashboard stays quiet.
 */

const TAG = "%cdream-maker-fan";
const TAG_STYLE = "color:#48aaeb;font-weight:600";

function debugEnabled() {
  try {
    return localStorage.getItem("dreammaker_debug") === "1";
  } catch {
    return false; // storage blocked (private window, preview): stay quiet
  }
}

const DEBUG = debugEnabled();

export const log = {
  debug: (...args) => DEBUG && console.debug(TAG, TAG_STYLE, ...args),
  info: (...args) => console.info(TAG, TAG_STYLE, ...args),
  warn: (...args) => console.warn(TAG, TAG_STYLE, ...args),
  error: (...args) => console.error(TAG, TAG_STYLE, ...args),
};
