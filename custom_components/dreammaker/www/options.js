/**
 * The card's options: names, allowed values and defaults, in one place. The
 * card reads its config through withDefaults(); the editor builds its form
 * from the same lists, so the two can never disagree.
 */

export const DOMAIN = "dreammaker";
export const CARD_TYPE = "dream-maker-fan-card";
export const EDITOR_TYPE = "dream-maker-fan-card-editor";

/** How the fan is drawn: not at all, flat, the 3D head close up, or the whole 3D fan on its stand. */
export const VISUALS = ["none", "2d", "3d_head", "3d"];
/** Fan beside the readout, or above it (auto: above only for the whole 3D fan on its stand). */
export const LAYOUTS = ["auto", "side", "stacked"];
/** The speed control's look. `steps` = the four speed levels as buttons. */
export const SLIDER_STYLES = ["slider", "bar", "dial", "steps"];
/** The look of every button group (modes, oscillation, settings). */
export const BUTTON_STYLES = ["filled", "outline", "segmented", "modern", "gradient", "pill", "icon"];
/** What a button shows. The `icon` button style always shows icons only. */
export const BUTTON_CONTENTS = ["icon_text", "text", "icon"];
/** The fan blades, the same in 2D and 3D (fan-blades.js). */
export const BLADE_STYLES = ["flared", "double", "wide", "slim", "turbine"];
/** What tapping the fan drawing does. */
export const FAN_TAP = ["power", "more_info", "none"];

/** The control rows, in display order. */
export const CONTROL_ROWS = ["speed", "mode", "oscillation", "timer", "settings"];
/** The values the readout can show, in display order; each opens its own row. */
export const READOUT_ITEMS = ["speed", "mode", "oscillation", "timer", "settings"];
/** Round buttons under the values that act on the fan at once, in display order. */
export const QUICK_BUTTONS = ["power", "next_mode", "oscillate"];
/** The control rows' button look: one of BUTTON_STYLES, or `auto` (the quick buttons' style). */
export const CONTROL_BUTTON_STYLES = ["auto", ...BUTTON_STYLES];

export const DEFAULTS = Object.freeze({
  visual: "3d_head",
  layout: "auto",
  animate: true,
  fan_tap: "power",
  blade_style: "flared",
  // 3D only
  drag_to_rotate: true,
  show_view_controls: false,
  // controls
  slider_style: "slider",
  button_style: "auto",
  button_content: "icon_text",
  // sections
  show_header: true,
  show_readout: true,
  show_speed: true,
  show_mode: true,
  show_oscillation: true,
  show_timer: true,
  show_settings: true,
  // readout
  readout_items: Object.freeze([...READOUT_ITEMS]),
  quick_buttons: Object.freeze([...QUICK_BUTTONS]),
  quick_button_style: "filled",
  readout_opens_controls: true,
});

/** Keep a value only if it is one of `allowed`, else the default. */
const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

/** The config with every option set, unknown values replaced by defaults. */
export function withDefaults(config) {
  const c = { ...DEFAULTS, ...config };
  // older cards: show_visual: false, show_stand: false
  if (c.show_visual === false) c.visual = "none";
  else if (c.visual === "3d" && c.show_stand === false) c.visual = "3d_head";
  c.visual = oneOf(c.visual, VISUALS, DEFAULTS.visual);
  // derived, for the card
  c.show_visual = c.visual !== "none";
  c.show_stand = c.visual === "3d";
  c.layout = oneOf(c.layout, LAYOUTS, DEFAULTS.layout);
  c.slider_style = oneOf(c.slider_style, SLIDER_STYLES, DEFAULTS.slider_style);
  // the quick buttons' style first: the control rows' follows it by default
  // (older cards: quick_button_style: auto followed the control rows')
  if (c.quick_button_style === "auto") c.quick_button_style = c.button_style;
  c.quick_button_style = oneOf(c.quick_button_style, BUTTON_STYLES, DEFAULTS.quick_button_style);
  c.button_style = oneOf(c.button_style, CONTROL_BUTTON_STYLES, DEFAULTS.button_style);
  if (c.button_style === "auto") c.button_style = c.quick_button_style;
  c.button_content =
    c.button_style === "icon" ? "icon" : oneOf(c.button_content, BUTTON_CONTENTS, DEFAULTS.button_content);
  c.fan_tap = oneOf(c.fan_tap, FAN_TAP, DEFAULTS.fan_tap);
  c.blade_style = oneOf(c.blade_style, BLADE_STYLES, DEFAULTS.blade_style);
  // the chosen values, known ones only, always in display order
  const items = Array.isArray(c.readout_items) ? c.readout_items : DEFAULTS.readout_items;
  c.readout_items = READOUT_ITEMS.filter((item) => items.includes(item));
  if (!c.readout_items.length) c.show_readout = false;
  const quick = Array.isArray(c.quick_buttons) ? c.quick_buttons : [];
  c.quick_buttons = QUICK_BUTTONS.filter((item) => quick.includes(item));
  return c;
}

/** Whether an option's value is its default (lists compared by content). */
export function isDefault(key, value) {
  const fallback = DEFAULTS[key];
  if (Array.isArray(fallback)) {
    return Array.isArray(value) && value.length === fallback.length && fallback.every((v) => value.includes(v));
  }
  return fallback === value;
}

/** The layout actually used once `auto` is resolved. */
export function resolvedLayout(config) {
  if (!config.show_visual) return "stacked";
  if (config.layout !== "auto") return config.layout;
  return config.visual === "3d" ? "stacked" : "side";
}

/** A 3D card's own view id (its remembered angle), short and random. */
export const newViewId = () => Math.random().toString(36).slice(2, 10);
