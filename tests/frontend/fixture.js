/**
 * A synthetic fan for the card: its entities' states and registry entries,
 * as Home Assistant hands them to a card. Shared by the browser tests
 * (harness.html) and the documentation screenshots (tests/docs/), so both
 * show the same fan.
 */
export const FAN = "fan.dream_maker_feel_fan_plus";
export const DEVICE = "device-1";
export const DEVICE_NAME = "Bedroom fan";
const PLATFORM = "dreammaker";

// entity id -> [state, attributes, translation_key, name]
const BASE = {
  [FAN]: ["on", { percentage: 62, preset_mode: "Natural", preset_modes: ["Direct", "Natural", "Smart"] }, "fan", null],
  "switch.fan_oscillation": ["on", {}, "oscillation", "Oscillation"],
  "switch.fan_display_light": ["on", {}, "light", "Display light"],
  "switch.fan_beep_sound": ["off", {}, "sound", "Beep sound"],
  "switch.fan_child_lock": ["off", {}, "child_lock", "Child lock"],
  "select.fan_sweep_angle": ["90°", { options: ["30°", "60°", "90°", "120°", "140°"] }, "sweep_angle", "Sweep angle"],
  "select.fan_speed_level": ["High", { options: ["Low", "Medium", "High", "Max"] }, "speed_level", "Speed level"],
  "number.fan_auto_off_timer": ["30", { min: 0, max: 480, step: 30 }, "off_timer", "Auto-off timer"],
  "button.fan_rotate_left": ["unknown", {}, "rotate_left", "Rotate left"],
  "button.fan_rotate_right": ["unknown", {}, "rotate_right", "Rotate right"],
  "binary_sensor.fan_fault": ["off", {}, "fault", "Fault"],
};

/**
 * The fan's states and registry entries. `overrides`: {entity_id or
 * translation_key: {state?, attributes?}}; `offline`: every entity unavailable.
 */
export function fanEntities(overrides = {}, { offline = false } = {}) {
  const states = {};
  const entities = {};
  for (const [id, [state, attributes, key, name]] of Object.entries(BASE)) {
    const o = overrides[id] || overrides[key] || {};
    const friendly = { friendly_name: name ? `${DEVICE_NAME} ${name}` : DEVICE_NAME };
    states[id] = {
      entity_id: id,
      state: offline ? "unavailable" : String(o.state ?? state),
      // an unavailable entity keeps only its name
      attributes: offline ? friendly : { ...friendly, ...attributes, ...(o.attributes || {}) },
      last_changed: "2026-01-14T08:40:00+00:00",
      last_updated: "2026-01-14T08:40:00+00:00",
      context: { id: "docs", parent_id: null, user_id: null },
    };
    entities[id] = {
      entity_id: id, device_id: DEVICE, platform: PLATFORM, translation_key: key,
      has_entity_name: true, name: null, area_id: null, hidden: false, entity_category: null,
    };
  }
  return { states, entities };
}

/** The fan's device, as in hass.devices. */
export const device = () => ({
  id: DEVICE, name: DEVICE_NAME, name_by_user: null, manufacturer: "Dream Maker", model: "Feel Fan Plus",
  model_id: "fan02-w", area_id: null, config_entries: ["docs"], identifiers: [[PLATFORM, "docs"]], disabled_by: null,
});
