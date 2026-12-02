/**
 * Browser side of the documentation screenshots (tests/docs/card-docs.cjs):
 * mounts the card, or its editor, in the real Home Assistant frontend with a
 * synthetic fan, for the runner to screenshot (#card-docs).
 *
 * The page is a real, logged-in Home Assistant dashboard: its fonts, theme
 * and elements (ha-card, ha-icon, ha-form...). Synthetic: the fan, its
 * entities and its device (tests/frontend/fixture.js, the browser tests'
 * fan). The card gets a copy of the page's `hass` with those added, so that
 * Home Assistant needs neither the integration nor a fan. Loaded after the
 * card's module, as a module (window.cardDocs).
 */
import { DEVICE, FAN, device, fanEntities } from "../frontend/fixture.js";

const VIEW_ID = "docs"; // the 3D card's, so a scenario can give it a view
const VIEW_KEY = "dreammaker_3d_view:"; // where the 3D card keeps it (fan-visual-3d.js)
const SETTLE_TIMEOUT = 15000;

/** The page's hass with the synthetic fan added (its states, registry, device). */
function syntheticHass(hass, scenario) {
  const { states, entities } = fanEntities(scenario.state, { offline: !!scenario.offline });
  return {
    ...hass,
    states: { ...hass.states, ...states },
    entities: { ...hass.entities, ...entities },
    devices: { ...hass.devices, [DEVICE]: device() },
    async callWS(message) {
      // the entity pickers filter by integration with the entities' sources
      if (message.type === "entity/source") {
        const sources = await hass.callWS(message);
        for (const id of Object.keys(entities)) sources[id] = { domain: "dreammaker" };
        return sources;
      }
      return hass.callWS(message);
    },
    callService() {
      throw Error("The documentation fixture calls no service");
    },
  };
}

/**
 * Home Assistant's newer elements (the editor's entity pickers) read the
 * states and registries from the page's root through Lit context, not from
 * `hass`: answer their requests under `container` with the synthetic ones.
 */
function provideContext(container, hass) {
  const values = {
    states: hass.states,
    entities: hass.entities,
    devices: hass.devices,
    hassApi: {
      callService: hass.callService,
      callApi: hass.callApi,
      callApiRaw: hass.callApiRaw,
      callWS: hass.callWS,
      sendWS: hass.sendWS,
      fetchWithAuth: hass.fetchWithAuth,
    },
  };
  container.addEventListener("context-request", (event) => {
    if (!Object.hasOwn(values, event.context)) return;
    event.stopPropagation();
    event.callback(values[event.context], () => {});
  });
}

/** Home Assistant's default theme, light or dark, applied to the page
 * (in memory: nothing is saved to the user's profile). */
function applyTheme(host, dark) {
  if (typeof host._updateHass !== "function" || typeof host._applyTheme !== "function") {
    throw Error("Home Assistant's theme internals changed: update tests/docs/card-docs-browser.js");
  }
  host._updateHass({ selectedTheme: { theme: "default", dark } });
  host._applyTheme(dark);
  if (host.hass.themes.darkMode !== dark) throw Error("The theme did not apply");
}

/** Every element under `root`, through open shadow roots. */
function* elements(root) {
  for (const element of root.querySelectorAll("*")) {
    yield element;
    if (element.shadowRoot) yield* elements(element.shadowRoot);
  }
}

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

async function until(condition, what) {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > SETTLE_TIMEOUT) throw Error(`Timed out waiting for ${what}`);
    await frame();
  }
}

// Transitions and animations off, in every shadow root too: a capture
// mid-fade or mid-spin would differ from the next one
const stillSheet = new CSSStyleSheet();
stillSheet.replaceSync("*, *::before, *::after { transition: none !important; animation: none !important; }");

/** Wait until nothing under `root` is still rendering. */
async function settled(root) {
  await document.fonts.ready;
  for (let pass = 0; pass < 50; pass++) {
    let rendering = false;
    for (const element of elements(root)) {
      const shadow = element.shadowRoot;
      if (shadow && !shadow.adoptedStyleSheets.includes(stillSheet)) {
        shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, stillSheet];
      }
      // a Lit element: updateComplete is false when another update follows
      if (element.updateComplete && (await element.updateComplete) === false) rendering = true;
      // an icon still loading its path
      if (element.localName === "ha-svg-icon" && element.path === undefined && element.closest?.("ha-icon")) {
        rendering = true;
      }
    }
    await frame();
    if (!rendering && pass > 1) return;
  }
  throw Error("The card kept rendering");
}

const height = (element) => element?.getBoundingClientRect().height || 0;
const visible = (element) => element.getClientRects().length > 0;

/** What the card must show, or the capture is wrong. */
function checkCard(card) {
  const shadow = card.shadowRoot;
  if (!shadow?.querySelector("ha-card")) throw Error("The card did not render");
  if (shadow.querySelector("hui-error-card, ha-alert")) throw Error(`The card shows an error: ${shadow.textContent.trim()}`);
  if (!height(shadow.querySelector("ha-card"))) throw Error("The card has no height");
}

/** What the editor must show: its form, every shown option rendered. */
function checkEditor(editor) {
  const selectors = [...elements(editor)].filter((el) => el.localName === "ha-selector" && visible(el));
  if (!selectors.length) throw Error("The editor shows no option");
  for (const selector of selectors) {
    if (height(selector) < 20) throw Error("An option of the editor is not rendered yet");
  }
}

/** An editor section's panel, once Home Assistant has loaded and drawn it. */
const panelOf = (section) => section.shadowRoot?.querySelector("ha-expansion-panel");

/** Open only the editor section named `open` (fan, visual, controls, sections, entities). */
async function openSection(editor, open) {
  const sections = [...elements(editor)].filter((el) => el.localName === "ha-form-expandable");
  const wanted = `section_${open}`;
  if (!sections.some((el) => el.schema?.name === wanted)) throw Error(`The editor has no section ${open}`);
  await until(() => sections.every(panelOf), "the editor's sections (if this times out, Home Assistant's form changed: update tests/docs/card-docs-browser.js)");
  for (const section of sections) panelOf(section).expanded = section.schema.name === wanted;
}

/**
 * Mount an image's subject in a fresh #card-docs container: the card with
 * the scenario's state and options, or (group "editors") its editor.
 */
async function mount({ element, group, scenario }) {
  const host = document.querySelector("home-assistant");
  if (!host?.hass?.connected || !customElements.get("ha-card")) {
    throw Error("A loaded, logged-in Home Assistant frontend is required");
  }
  const Card = customElements.get(element);
  if (!Card) throw Error(`Card not loaded: ${element}`);
  applyTheme(host, !!scenario.dark);
  document.getElementById("card-docs")?.remove();
  const container = document.createElement("div");
  container.id = "card-docs";
  container.style.cssText =
    `position:fixed;top:0;left:0;z-index:100000;box-sizing:border-box;padding:16px;` +
    `width:${scenario.width || 440}px;background:var(--primary-background-color);`;
  host.shadowRoot.append(container);

  if (scenario.view) localStorage.setItem(VIEW_KEY + VIEW_ID, JSON.stringify(scenario.view));
  else localStorage.removeItem(VIEW_KEY + VIEW_ID);
  const config = { type: `custom:${element}`, entity: FAN, view_id: VIEW_ID, ...scenario.config };
  const hass = syntheticHass(host.hass, scenario);
  provideContext(container, hass);

  if (group === "editors") {
    const editor = await Card.getConfigElement();
    const card = document.createElement("ha-card");
    card.style.padding = "16px";
    card.append(editor);
    container.append(card);
    editor.hass = hass;
    editor.setConfig(config);
    await until(() => [...elements(editor)].some((el) => el.localName === "ha-form-expandable"), "the editor's form");
    await openSection(editor, scenario.open || "fan");
    await until(() => {
      try {
        checkEditor(editor);
        return true;
      } catch {
        return false;
      }
    }, "the editor's options");
    await settled(container);
    checkEditor(editor);
  } else {
    const card = document.createElement(element);
    card.setConfig(config);
    card.hass = hass;
    container.append(card);
    await settled(container);
    checkCard(card);
  }
  if (container.scrollWidth > container.clientWidth) throw Error("Horizontal overflow");
}

window.cardDocs = { mount };
