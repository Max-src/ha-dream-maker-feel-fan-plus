/**
 * The fan as the card sees it: which entities belong to it, its state read
 * once into a plain object (readFan), the commands it accepts (fanActions),
 * and the animation timings both drawings share (motion).
 *
 * Related entities are found on the fan's device, by the key the integration
 * gives each of them (its translation_key: stable even when an entity is
 * renamed), then by entity_id suffix (an older registry, YAML-only setups).
 * Any of them can be set explicitly in the card config.
 */
import { DOMAIN } from "./options.js";
import { log } from "./log.js";

/** Config key -> how to find that entity on the fan's device. */
export const RELATED = Object.freeze({
  oscillation: { domain: "switch", key: "oscillation", suffix: /_oscillation$/ },
  light: { domain: "switch", key: "light", suffix: /_display_light$|_light$/ },
  sound: { domain: "switch", key: "sound", suffix: /_beep_sound$|_sound$/ },
  child_lock: { domain: "switch", key: "child_lock", suffix: /_child_lock$/ },
  sweep_angle: { domain: "select", key: "sweep_angle", suffix: /_sweep_angle$/ },
  speed_level: { domain: "select", key: "speed_level", suffix: /_speed_level$/ },
  timer: { domain: "number", key: "off_timer", suffix: /_auto_off_timer$|_power_delay$/ },
  rotate_left: { domain: "button", key: "rotate_left", suffix: /_rotate_left$/ },
  rotate_right: { domain: "button", key: "rotate_right", suffix: /_rotate_right$/ },
  fault: { domain: "binary_sensor", key: "fault", suffix: /_fault$/ },
});

const RELATED_KEYS = Object.keys(RELATED);

/**
 * The fan's entity ids: {fan, oscillation, light, ...}; a related entity that
 * can't be found is undefined (its controls are then hidden).
 */
export function resolveEntities(hass, config) {
  const ids = { fan: config.entity };
  const registry = hass.entities || {};
  const deviceId = registry[config.entity]?.device_id;
  const onDevice = deviceId
    ? Object.values(registry).filter((entry) => entry.device_id === deviceId)
    : [];
  for (const name of RELATED_KEYS) {
    if (config[name]) {
      ids[name] = config[name];
      continue;
    }
    const spec = RELATED[name];
    const ofDomain = (id) => id.startsWith(spec.domain + ".");
    const byKey = onDevice.find(
      (e) => ofDomain(e.entity_id) && e.platform === DOMAIN && e.translation_key === spec.key,
    );
    const found =
      byKey || onDevice.find((e) => ofDomain(e.entity_id) && spec.suffix.test(e.entity_id));
    ids[name] = found?.entity_id;
  }
  log.debug("entities for", config.entity, ids);
  return ids;
}

/** The state objects the card shows, in a fixed order (to spot a change cheaply). */
export function watchedStates(hass, ids) {
  return [ids.fan, ...RELATED_KEYS.map((k) => ids[k])].map((id) => (id ? hass.states[id] : undefined));
}

const isOn = (state) => state?.state === "on";
const usable = (state) => !!state && state.state !== "unavailable";

/** "90°" -> 90 (the sweep angle select's options). */
const degrees = (option) => {
  const n = parseInt(option, 10);
  return Number.isFinite(n) ? n : null;
};

/** Everything the card shows, read once from Home Assistant's states. */
export function readFan(hass, ids) {
  const st = (name) => (ids[name] ? hass.states[ids[name]] : undefined);
  const fan = st("fan");
  if (!fan) return null;

  const a = fan.attributes;
  const osc = st("oscillation");
  const angle = st("sweep_angle");
  const gear = st("speed_level");
  const timer = st("timer");
  const fault = st("fault");
  const mode = a.preset_mode ?? null;
  const timerMinutes = timer ? Number(timer.state) : NaN;
  const ta = timer?.attributes || {};
  // the fan reports 0 % while off; saved_percentage is what it runs at once on
  const percentage = fan.state === "on" ? a.percentage : (a.saved_percentage ?? a.percentage);

  return {
    name: a.friendly_name,
    available: fan.state !== "unavailable",
    on: fan.state === "on",
    percentage: percentage != null ? Math.round(percentage) : null,
    mode,
    modes: a.preset_modes || [],
    // Smart mode drives the speed itself: manual speed is ignored there
    smart: mode === "Smart",
    oscillation: { present: usable(osc), on: isOn(osc) },
    angle: {
      present: usable(angle),
      option: angle?.state ?? null,
      degrees: degrees(angle?.state),
      options: angle?.attributes.options || [],
    },
    gear: {
      present: usable(gear),
      option: gear?.state ?? null,
      options: gear?.attributes.options || [],
    },
    timer: {
      present: usable(timer),
      minutes: Number.isFinite(timerMinutes) ? timerMinutes : null,
      min: Number(ta.min ?? 0),
      max: Number(ta.max ?? 480),
      step: Number(ta.step ?? 30) || 30,
    },
    switches: {
      light: { present: usable(st("light")), on: isOn(st("light")) },
      sound: { present: usable(st("sound")), on: isOn(st("sound")) },
      child_lock: { present: usable(st("child_lock")), on: isOn(st("child_lock")) },
    },
    rotate: { left: usable(st("rotate_left")), right: usable(st("rotate_right")) },
    fault: isOn(fault),
  };
}

/**
 * The fan's commands. Each returns the service call's promise; a failure is
 * logged and passed to `onError` (the card shows it as a toast).
 */
export function fanActions(getHass, ids, onError) {
  const call = (domain, service, data) => {
    log.debug("call", `${domain}.${service}`, data);
    return getHass()
      .callService(domain, service, data)
      .catch((err) => {
        log.error(`${domain}.${service} failed`, data, err);
        onError(err?.message || "");
      });
  };
  const toggleSwitch = (name, on) =>
    call("switch", on ? "turn_off" : "turn_on", { entity_id: ids[name] });
  return {
    togglePower: (on) => call("fan", on ? "turn_off" : "turn_on", { entity_id: ids.fan }),
    setPercentage: (percentage) => call("fan", "set_percentage", { entity_id: ids.fan, percentage }),
    setMode: (preset_mode) => call("fan", "set_preset_mode", { entity_id: ids.fan, preset_mode }),
    setGear: (option) => call("select", "select_option", { entity_id: ids.speed_level, option }),
    setAngle: (option) => call("select", "select_option", { entity_id: ids.sweep_angle, option }),
    toggleOscillation: (on) => toggleSwitch("oscillation", on),
    toggleSetting: (name, on) => toggleSwitch(name, on),
    rotate: (side) => call("button", "press", { entity_id: ids[`rotate_${side}`] }),
    setTimer: (minutes) => call("number", "set_value", { entity_id: ids.timer, value: minutes }),
  };
}

/**
 * The real fan's sweep, one way (left to right), measured on the device:
 * 5 s for 30°, 16 s for 140°; other angles in proportion between the two.
 */
const SWEEP = { from: { angle: 30, seconds: 5 }, to: { angle: 140, seconds: 16 } };
const SWEEP_RATE = (SWEEP.to.seconds - SWEEP.from.seconds) / (SWEEP.to.angle - SWEEP.from.angle);

/** Animation timings shared by the 2D and 3D drawings. */
export const motion = {
  /** Seconds per blade turn: slower at low speed, never a blur. */
  spinSeconds: (percentage) => Math.max(0.35, 2.2 - ((percentage ?? 30) / 100) * 1.9),
  /** The head's sweep each side of centre (degrees): half the sweep angle. */
  swingDegrees: (angle) => (angle ?? 90) / 2,
  /** Seconds for a full sweep, there and back (twice the measured one-way time). */
  swingSeconds: (angle) => 2 * (SWEEP.from.seconds + ((angle ?? 90) - SWEEP.from.angle) * SWEEP_RATE),
};

/** The auto-off presets offered (minutes), within the timer entity's range and step. */
const TIMER_PRESETS = [0, 30, 60, 120, 240, 480];
export function timerPresets({ min, max, step }) {
  return TIMER_PRESETS.filter((m) => m >= min && m <= max && (m - min) % step === 0);
}

/** Whether the user's system asks for reduced motion. */
export function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
