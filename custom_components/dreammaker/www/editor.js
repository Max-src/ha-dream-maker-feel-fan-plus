/**
 * The card's visual editor: Home Assistant's own form (ha-form), in
 * collapsible sections, so it looks and behaves like a built-in card's.
 *
 * - Fan: the fan (only fans of this integration), an optional name.
 * - Visualisation: 2D or 3D, layout, animation, what a tap does; the 3D
 *   options only while 3D is chosen; the whole section only while the
 *   drawing is shown (hidden from "Sections shown", like every other part).
 * - Controls appearance: the speed control's and the buttons' styles.
 * - Sections shown: each part of the card on or off, the drawing included.
 * - Related entities: auto-detected; set one only to override it.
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
  READOUT_ITEMS,
  DOMAIN,
  EDITOR_TYPE,
  FAN_TAP,
  LAYOUTS,
  SECTIONS,
  SLIDER_STYLES,
  VISUALS,
} from "./options.js";
import { defineOnce } from "./registration.js";
import { language, t } from "./strings.js";

const SECTION_ICONS = {
  fan: "mdi:fan",
  visual: "mdi:rotate-3d-variant",
  controls: "mdi:tune-variant",
  sections: "mdi:view-agenda-outline",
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

  const visual = [toggle("visual", VISUALS), toggle("layout", LAYOUTS), bool("animate"), dropdown("fan_tap", FAN_TAP)];
  if (data.visual === "3d") visual.push(bool("show_stand"), bool("drag_to_rotate"), bool("show_view_controls"));

  const controls = [dropdown("slider_style", SLIDER_STYLES), dropdown("button_style", BUTTON_STYLES)];
  if (data.button_style !== "icon") controls.push(toggle("button_content", BUTTON_CONTENTS));

  // the readout's own options follow its switch, while it is on
  const sections = [bool("show_header")];
  for (const name of SECTIONS) {
    sections.push(bool(`show_${name}`));
    if (name === "readout" && data.show_readout) {
      sections.push(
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
  }

  const related = Object.entries(RELATED).map(([name, spec]) => ({
    name,
    selector: { entity: { domain: spec.domain, integration: DOMAIN } },
  }));

  return [
    section("fan", [
      { name: "entity", required: true, selector: { entity: { domain: "fan", integration: DOMAIN } } },
      { name: "name", selector: { text: {} } },
    ], true),
    ...(data.show_visual ? [section("visual", visual)] : []),
    section("controls", controls),
    section("sections", sections),
    section("entities", related),
  ];
}

/** A 3D card's own view id (its remembered angle), short and random. */
const newViewId = () => Math.random().toString(36).slice(2, 10);

/** The config to save: the card type, set options, defaults left out. */
function cleaned(config) {
  const out = { type: `custom:${CARD_TYPE}` };
  // a 3D card gets its own view id, so two cards of one fan keep their own angle
  if (config.visual === "3d" && !config.view_id) config = { ...config, view_id: newViewId() };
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
    // report what cleaning added (a 3D card's view id), so it is saved
    if (this._config.visual === "3d" && !config.view_id) this._report();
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
        this._config = cleaned({ ...event.detail.value, view_id: this._config.view_id });
        this._report();
        this._render(); // options shown depend on the values (e.g. 3D options)
      });
      this.appendChild(this._form);
    }
    // show defaults for unset options (ha-form shows unset as empty/off)
    const data = { ...DEFAULTS, readout_items: [...DEFAULTS.readout_items], ...this._config };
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
