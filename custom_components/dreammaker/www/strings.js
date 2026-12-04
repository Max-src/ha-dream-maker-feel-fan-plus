/**
 * Every word the card and its editor show. English only for now; a language is
 * added as another block next to `en` (picked from the user's Home Assistant
 * profile, English when missing). `{name}` in a
 * string is replaced by the value of the same name.
 *
 * Values that come from the fan (its preset modes, speed levels, sweep
 * angles) are looked up as "mode.<value>" / "gear.<value>"; an unknown one is
 * shown as the fan reports it.
 */

const STRINGS = {
  en: {
    // card
    "default_name": "Dream Maker Fan",
    "state.running": "Running",
    "state.standby": "Standby",
    "state.offline": "Offline",
    "stat.speed": "Speed",
    "stat.mode": "Mode",
    "stat.oscillation": "Oscillation",
    "stat.auto_off": "Auto-off",
    "stat.settings": "Settings",
    "quick.power": "Turn the fan on or off",
    "quick.next_mode": "Next mode: {name}",
    "quick.oscillate": "Start or stop oscillation",
    "section.speed": "Fan speed",
    "section.mode": "Mode",
    "section.oscillation": "Oscillation",
    "section.timer": "Auto-off timer",
    "section.settings": "Settings",
    "stat.open": "{name}: show its controls",
    "note.smart_speed": "Speed is automatic in Smart mode.",
    "osc.start": "Start",
    "osc.stop": "Stop",
    "osc.left": "Left",
    "osc.right": "Right",
    "setting.light": "Display light",
    "setting.sound": "Beep",
    "setting.child_lock": "Child lock",
    "fault": "The fan reports a fault",
    "value.on": "On",
    "value.off": "Off",
    "value.minutes": "{value} min",
    "value.hours": "{value} h",
    "value.hours_minutes": "{hours} h {minutes} min",
    "value.minutes_short": "{value}m",
    "value.hours_short": "{value}h",
    "value.hours_minutes_short": "{hours}h{minutes}",
    "value.left": "{value} left",
    "error.not_found": "{entity} was not found. Pick your fan in the card editor.",
    "error.action": "Could not send the command.",
    "power": "Power",
    "more_info": "Details",
    "view.reset": "Reset view",
    "view.turn_left": "Turn left",
    "view.turn_right": "Turn right",
    "view.label": "{name}: drag to turn the 3D view",
    "view.label.still": "{name}",
    "view.label.tap": "{name}: {action}",
    "view.label.tap_drag": "{name}: {action}, or drag to turn the 3D view",
    "mode.Direct": "Direct",
    "mode.Natural": "Natural",
    "mode.Smart": "Smart",
    "gear.Low": "Low",
    "gear.Medium": "Medium",
    "gear.High": "High",
    "gear.Max": "Max",
    // editor: sections
    "editor.section.fan": "Fan",
    "editor.section.visual": "Visualisation",
    "editor.section.readout": "Values and quick buttons",
    "editor.section.controls": "Controls",
    "editor.section.entities": "Related entities (auto-detected)",
    // editor: options
    "editor.entity": "Fan",
    "editor.name": "Name (optional)",
    "editor.visual": "Fan drawing",
    "editor.visual.2d": "2D",
    "editor.visual.none": "Off",
    "editor.visual.3d_head": "3D head",
    "editor.visual.3d": "3D with stand",
    "editor.layout": "Layout",
    "editor.layout.auto": "Auto",
    "editor.layout.side": "Side by side",
    "editor.layout.stacked": "Stacked",
    "editor.layout.helper": "Auto puts the fan beside the values, and the whole 3D fan on its stand above them.",
    "editor.animate": "Animate",
    "editor.animate.helper": "Spin the blades and sweep the head while oscillating (off when your system asks for reduced motion).",
    "editor.blade_style": "Blades",
    "editor.blade_style.flared": "Flared (7)",
    "editor.blade_style.double": "Double ring (7 + 7)",
    "editor.blade_style.wide": "Wide (5)",
    "editor.blade_style.slim": "Slim (3)",
    "editor.blade_style.turbine": "Turbine (9)",
    "editor.fan_tap": "Tapping the fan",
    "editor.fan_tap.power": "Turns it on/off",
    "editor.fan_tap.more_info": "Opens its dialog",
    "editor.fan_tap.none": "Does nothing",
    "editor.drag_to_rotate": "Rotate the 3D view by dragging",
    "editor.drag_to_rotate.helper": "Drag (or use the arrow keys) to turn the fan; double-click to reset. The view is remembered in this browser.",
    "editor.show_view_controls": "Show turn buttons",
    "editor.show_view_controls.helper": "Small buttons under the drawing to turn the 3D view and reset it.",
    "editor.slider_style": "Speed control style",
    "editor.slider_style.slider": "Slider",
    "editor.slider_style.bar": "Bar",
    "editor.slider_style.dial": "Dial",
    "editor.slider_style.steps": "Speed levels",
    "editor.button_style": "Button style",
    "editor.button_style.auto": "Same as the quick buttons",
    "editor.button_style.filled": "Filled",
    "editor.button_style.outline": "Outline",
    "editor.button_style.segmented": "Segmented",
    "editor.button_style.modern": "Modern",
    "editor.button_style.gradient": "Gradient",
    "editor.button_style.pill": "Pill",
    "editor.button_style.icon": "Round icons",
    "editor.button_content": "Button content",
    "editor.button_content.icon_text": "Icon + text",
    "editor.button_content.text": "Text",
    "editor.button_content.icon": "Icon",
    "editor.show_header": "Name and status",
    "editor.show_readout": "Values at the top",
    "editor.readout_items": "Values shown",
    "editor.readout_items.helper": "Settings shows as a gear. A value left out is gone from the card's top: pair it with hiding its section to remove that feature entirely.",
    "editor.quick_buttons": "Quick buttons",
    "editor.quick_buttons.helper": "Buttons under the values that act on the fan at once. The settings gear joins their row.",
    "editor.quick_buttons.power": "Power",
    "editor.quick_buttons.next_mode": "Next mode",
    "editor.quick_buttons.oscillate": "Oscillation on/off",
    "editor.quick_button_style": "Quick buttons style",
    "editor.readout_opens_controls": "Tap a value to open its controls",
    "editor.readout_opens_controls.helper": "Tapping a value takes you to its controls. If their section is hidden, the tap shows it until you tap the value again.",
    "editor.show_speed": "Speed control",
    "editor.show_mode": "Mode buttons",
    "editor.show_oscillation": "Oscillation controls",
    "editor.show_timer": "Auto-off timer",
    "editor.show_settings": "Settings (light, beep, child lock)",
    "editor.related.oscillation": "Oscillation switch",
    "editor.related.light": "Display light switch",
    "editor.related.sound": "Beep switch",
    "editor.related.child_lock": "Child lock switch",
    "editor.related.sweep_angle": "Sweep angle",
    "editor.related.speed_level": "Speed level",
    "editor.related.timer": "Auto-off timer",
    "editor.related.rotate_left": "Rotate left button",
    "editor.related.rotate_right": "Rotate right button",
    "editor.related.fault": "Fault sensor",
  },
};

/** The user's language (its base, e.g. "de" for "de-CH") if the card has it, else "en" (English only for now). */
export function language(hass) {
  const wanted = (hass?.locale?.language || hass?.language || "en").toLowerCase();
  if (STRINGS[wanted]) return wanted;
  const base = wanted.split("-")[0];
  return STRINGS[base] ? base : "en";
}

/** The string `key` in the user's language, with `values` filled in. */
export function t(hass, key, values = {}) {
  const text = STRINGS[language(hass)][key] ?? STRINGS.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));
}

/** A value reported by the fan (a mode, a speed level), translated when known. */
export function tValue(hass, prefix, value) {
  const key = `${prefix}.${value}`;
  const text = t(hass, key);
  return text === key ? String(value) : text;
}

/**
 * A duration in minutes, as people say it: "Off", "30 min", "2 h", "1 h 30 min";
 * `short` for narrow buttons: "30m", "2h", "1h30".
 */
export function tMinutes(hass, minutes, short = false) {
  if (!minutes || minutes <= 0) return t(hass, "value.off");
  const key = (name) => `value.${name}${short ? "_short" : ""}`;
  if (minutes < 60) return t(hass, key("minutes"), { value: minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest
    ? t(hass, key("hours_minutes"), { hours, minutes: rest })
    : t(hass, key("hours"), { value: hours });
}
