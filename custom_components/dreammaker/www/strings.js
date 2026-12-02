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
    "state.running": "Running",
    "state.standby": "Standby",
    "state.offline": "Offline",
    "stat.speed": "Speed",
    "stat.mode": "Mode",
    "stat.oscillation": "Oscillation",
    "stat.auto_off": "Auto-off",
    "stat.settings": "Settings",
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
    "editor.section.controls": "Controls appearance",
    "editor.section.sections": "Sections shown",
    "editor.section.entities": "Related entities (auto-detected)",
    // editor: options
    "editor.entity": "Fan",
    "editor.name": "Name (optional)",
    "editor.visual": "Fan drawing",
    "editor.visual.2d": "2D",
    "editor.visual.3d": "3D",
    "editor.layout": "Layout",
    "editor.layout.auto": "Auto",
    "editor.layout.side": "Side by side",
    "editor.layout.stacked": "Stacked",
    "editor.layout.helper": "Auto puts the 2D fan beside the readout and the 3D fan above it.",
    "editor.animate": "Animate",
    "editor.animate.helper": "Spin the blades and sweep the head while oscillating (off when your system asks for reduced motion).",
    "editor.fan_tap": "Tapping the fan",
    "editor.fan_tap.power": "Turns it on/off",
    "editor.fan_tap.more_info": "Opens its dialog",
    "editor.fan_tap.none": "Does nothing",
    "editor.show_stand": "Show the whole stand",
    "editor.show_stand.helper": "Off: a close-up of the head on the top of its pole.",
    "editor.drag_to_rotate": "Rotate the 3D view by dragging",
    "editor.drag_to_rotate.helper": "Drag (or use the arrow keys) to turn the fan; double-click to reset. The view is remembered in this browser.",
    "editor.show_view_controls": "Show turn buttons",
    "editor.show_view_controls.helper": "Small buttons under the drawing to turn the 3D view and reset it.",
    "editor.slider_style": "Speed control",
    "editor.slider_style.slider": "Slider",
    "editor.slider_style.bar": "Bar",
    "editor.slider_style.dial": "Dial",
    "editor.slider_style.steps": "Speed levels",
    "editor.button_style": "Button style",
    "editor.button_style.filled": "Filled",
    "editor.button_style.outline": "Outline",
    "editor.button_style.segmented": "Segmented",
    "editor.button_style.flat": "Flat",
    "editor.button_style.icon": "Round icons",
    "editor.button_content": "Button content",
    "editor.button_content.icon_text": "Icon + text",
    "editor.button_content.text": "Text",
    "editor.button_content.icon": "Icon",
    "editor.show_header": "Name and status",
    "editor.show_visual": "Fan drawing",
    "editor.show_readout": "State readout",
    "editor.readout_items": "Values shown",
    "editor.readout_items.helper": "Settings shows as a gear. A value left out is gone from the card's top: pair it with hiding its section to remove that feature entirely.",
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

/** The user's language ("fr" for "fr-CA") if the card has it, else "en". */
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
