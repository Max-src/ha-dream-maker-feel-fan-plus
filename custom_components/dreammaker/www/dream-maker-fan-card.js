/**
 * Dream Maker Feel Fan Plus card — the module dashboards load.
 *
 * The integration serves this folder and registers this file as a dashboard
 * resource on startup (see frontend.py), so there is nothing to add by hand.
 * The card itself is split into small modules imported from here:
 *
 *   card.js            the card (layout, state, actions)
 *   editor.js          the visual editor (sections, options)
 *   options.js         option names, values and defaults (shared)
 *   strings.js         every visible word (English only for now)
 *   fan-model.js       related entities, the fan's state, its commands
 *   controls.js        button groups and speed controls, in every style
 *   fan-visual-2d.js   the flat animated fan
 *   fan-visual-3d.js   the 3D model of the fan
 *   fan-blades.js      the blade shape both drawings use
 *   styles.js          the card's layout
 *   log.js             console logging ("dream-maker-fan")
 *   registration.js    define once, list in the card picker
 */
import "./card.js";
import { log } from "./log.js";

// The integration loads this file as ...?v=<its version> (manifest.json): the one
// place the version is written.
const VERSION = new URL(import.meta.url).searchParams.get("v") || "dev";
log.info(`card ${VERSION} loaded`);
