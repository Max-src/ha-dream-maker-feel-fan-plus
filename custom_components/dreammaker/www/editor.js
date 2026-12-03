/**
 * The card's visual editor: Home Assistant's own form (ha-form), in
 * collapsible sections, so it looks and behaves like a built-in card's.
 *
 * One section per part of the card, top to bottom, each with its on/off
 * switch first and that part's options after it:
 *
 * - Fan: the fan (only fans of this integration), an optional name, the
 *   name and status line.
 * - Visualisation: the drawing, then (while on) 2D or 3D, layout, animation,
 *   what a tap does; the 3D options only while 3D is chosen.
 * - Values and quick buttons: the values at the top (which, tap to open),
 *   the quick buttons and their style (while there are any).
 * - Controls: each control row on or off, then their styles.
 * - Related entities: auto-detected; set one only to override it.
 *
 * The sections themselves never come and go: ha-form reuses its panels by
 * position, so removing one would hand its open/closed state to the next.
 * Only fields inside a section depend on the values.
 *
 * Options left at their default are not written to the card's YAML, so it
 * stays short and follows future defaults.
 */
import { RELATED } from "./fan-model.js";
import {
  BUTTON_CONTENTS,
  BUTTON_STYLES,
  CARD_TYPE,
  DEFAULTS,
  isDefault,
  QUICK_BUTTON_STYLES,
  QUICK_BUTTONS,
  READOUT_ITEMS,
  DOMAIN,
  EDITOR_TYPE,
  FAN_TAP,
  LAYOUTS,
  CONTROL_ROWS,
  SLIDER_STYLES,
  VISUALS,
} from "./options.js";
import { defineOnce } from "./registration.js";
import { language, t } from "./strings.js";

const SECTION_ICONS = {
  fan: "mdi:fan",
  visual: "mdi:rotate-3d-variant",
  readout: "mdi:gesture-tap-button",
  controls: "mdi:tune-variant",
  entities: "mdi:link-variant",
};

/**
 * ha-form is part of Home Assistant's frontend but loaded on demand: make
 * sure it is, by asking for the editor of a built-in card that uses it.
 */
async function loadHaForm() {
  if (customElements.get("ha-form")) return;
  const helpers = await window.loadCardHelpers?.();
  const card = await helpers?.createCardElement({ type: "entities", entities: [] });
  await card?.constructor?.getConfigElement?.();
}

/** The form's schema for the current options (some only show when relevant). */
function buildSchema(hass, data) {
  const label = (key) => t(hass, key);
  const choices = (name, values) =>
    values.map((value) => ({ value, label: label(`editor.${name}.${value}`) }));
  const toggle = (name, values) => ({ name, selector: { button_toggle: { options: choices(name, values) } } });
  const dropdown = (name, values) => ({
    name,
    selector: { select: { mode: "dropdown", options: choices(name, values) } },
  });
  const bool = (name) => ({ name, selector: { boolean: {} } });
  const section = (key, schema, expanded = false) => ({
    type: "expandable",
    name: `section_${key}`,
    title: label(`editor.section.${key}`),
    icon: SECTION_ICONS[key],
    flatten: true,
    expanded,
    schema,
  });

  const visual = [bool("show_visual")];
  if (data.show_visual) {
    visual.push(toggle("visual", VISUALS), toggle("layout", LAYOUTS), bool("animate"), dropdown("fan_tap", FAN_TAP));
    if (data.visual === "3d") visual.push(bool("show_stand"), bool("drag_to_rotate"), bool("show_view_controls"));
  }

  // the values' own options follow their switch; the quick buttons don't need them
  const readout = [bool("show_readout")];
  if (data.show_readout) {
    readout.push(
      {
        name: "readout_items",
        selector: {
          select: {
            multiple: true,
            mode: "list",
            options: READOUT_ITEMS.map((item) => ({ value: item, label: label(item === "timer" ? "stat.auto_off" : `stat.${item}`) })),
          },
        },
      },
      bool("readout_opens_controls"),
    );
  }
  readout.push({
    name: "quick_buttons",
    selector: { select: { multiple: true, mode: "list", options: choices("quick_buttons", QUICK_BUTTONS) } },
  });
  if (data.quick_buttons.length) {
    // the same names as the buttons' styles, plus "same as the buttons"
    readout.push({
      name: "quick_button_style",
      selector: {
        select: {
          mode: "dropdown",
          options: QUICK_BUTTON_STYLES.map((value) => ({
            value,
            label: label(value === "auto" ? "editor.quick_button_style.auto" : `editor.button_style.${value}`),
          })),
        },
      },
    });
  }

  // which rows, then how they look (a hidden row can still be opened from its value)
  const controls = [
    ...CONTROL_ROWS.map((row) => bool(`show_${row}`)),
    dropdown("slider_style", SLIDER_STYLES),
    dropdown("button_style", BUTTON_STYLES),
  ];
  if (data.button_style !== "icon") controls.push(toggle("button_content", BUTTON_CONTENTS));

  const related = Object.entries(RELATED).map(([name, spec]) => ({
    name,
    selector: { entity: { domain: spec.domain, integration: DOMAIN } },
  }));

  return [
    section("fan", [
      { name: "entity", required: true, selector: { entity: { domain: "fan", integration: DOMAIN } } },
      { name: "name", selector: { text: {} } },
      bool("show_header"),
    ], true),
    section("visual", visual),
    section("readout", readout),
    section("controls", controls),
    section("entities", related),
  ];
}

/** A 3D card's own view id (its remembered angle), short and random. */
const newViewId = () => Math.random().toString(36).slice(2, 10);

/** The config to save: the card type, set options, defaults left out. */
function cleaned(config) {
  const out = { type: `custom:${CARD_TYPE}` };
  for (const [key, value] of Object.entries(config)) {
    if (key === "type" || value === undefined || value === "" || value === null) continue;
    if (key in DEFAULTS && isDefault(key, value)) continue;
    out[key] = value;
  }
  return out;
}

class DreamMakerFanCardEditor extends HTMLElement {
  connectedCallback() {
    if (this._loading) return;
    this._loading = loadHaForm().finally(() => {
      this._ready = true;
      this._render();
    });
  }

  setConfig(config) {
    // older cards hid the drawing with visual: none
    const { visual, ...rest } = config;
    const migrated = visual === "none" ? { ...rest, show_visual: false } : { ...config };
    this._config = cleaned(migrated);
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _report() {
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config: this._config }, bubbles: true, composed: true,
    }));
  }

  _render() {
    if (!this._ready || !this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (item) =>
        item.title ||
        t(this._hass, item.name in RELATED ? `editor.related.${item.name}` : `editor.${item.name}`);
      this._form.computeHelper = (item) => {
        const key = `editor.${item.name}.helper`;
        const text = t(this._hass, key);
        return text === key ? undefined : text;
      };
      this._form.addEventListener("value-changed", (event) => {
        event.stopPropagation();
        // the form's value is the whole config (it was given all of it): a cleared
        // field is absent from it, so it is dropped rather than kept from before
        const value = { ...event.detail.value, view_id: this._config.view_id };
        // switched to 3D here: its own view id, so two cards of one fan keep their own
        // angle (a 3D card without one keeps the fan's, never replaced on opening)
        if (value.visual === "3d" && this._config.visual !== "3d" && !value.view_id) value.view_id = newViewId();
        this._config = cleaned(value);
        this._report();
        this._render(); // options shown depend on the values (e.g. 3D options)
      });
      this.appendChild(this._form);
    }
    // show defaults for unset options (ha-form shows unset as empty/off)
    const data = { ...DEFAULTS, readout_items: [...DEFAULTS.readout_items], quick_buttons: [], ...this._config };
    this._form.hass = this._hass;
    // Home Assistant hands the editor a new hass on every state change in the
    // house: give the form new data and schema only when the options or the
    // language changed, not on each of those.
    const key = JSON.stringify([data, language(this._hass)]);
    if (key === this._formKey) return;
    this._formKey = key;
    this._form.data = data;
    this._form.schema = buildSchema(this._hass, data);
  }
}

defineOnce(EDITOR_TYPE, DreamMakerFanCardEditor);
