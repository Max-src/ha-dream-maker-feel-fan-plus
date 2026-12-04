/**
 * Dream Maker Fan card: the fan drawn in 2D or 3D, its live state, and every
 * control the integration offers, in the styles chosen in the editor.
 *
 *   type: custom:dream-maker-fan-card
 *   entity: fan.dream_maker_feel_fan_plus   # the only required option
 *
 * Every other option (options.js) has a default and is set in the visual
 * editor (editor.js). The related entities (oscillation, light, ...) are
 * found on the fan's device (fan-model.js).
 *
 * The readout shows the values chosen in `readout_items`. With
 * `readout_opens_controls` they are buttons: a tap scrolls to that control row
 * and highlights it, or, when that row is hidden in the config, shows it until
 * the value is tapped again. Under them, the `quick_buttons` (power, next
 * mode, oscillation) act on the fan at once, drawn like the other button
 * groups (`quick_button_style`, which the control rows follow by default);
 * the settings gear joins their row.
 *
 * Performance: Home Assistant hands every card a new `hass` on any state
 * change in the house. The card only does work when one of ITS entities
 * changed (compared by reference), redraws a control group only when its
 * markup changed, and listens once on its shadow root (event delegation).
 * Animations pause while the card is off screen.
 */
import { attachSliderHandlers, buttonGroup, controlStyles, esc, isSliding, setSliderValue, speedControl } from "./controls.js";
import { Fan2D, fan2dStyles } from "./fan-visual-2d.js";
import { Fan3D, fan3dStyles } from "./fan-visual-3d.js";
import { fanActions, prefersReducedMotion, readFan, resolveEntities, timerPresets, watchedStates } from "./fan-model.js";
import { log } from "./log.js";
import { CARD_TYPE, CONTROL_ROWS, DOMAIN, EDITOR_TYPE, newViewId, resolvedLayout, withDefaults } from "./options.js";
import { defineOnce, registerCustomCard } from "./registration.js";
import { language, t, tMinutes, tValue } from "./strings.js";
import { cardStyles } from "./styles.js";
import "./editor.js";

const STYLES = [cardStyles, controlStyles, fan2dStyles, fan3dStyles].join("\n");
const FLASH_MS = 1200; // how long a row stays highlighted after its value is tapped

const MODE_ICONS = { Direct: "mdi:weather-windy", Natural: "mdi:leaf", Smart: "mdi:fan-auto" };
const SETTINGS = [
  { name: "light", label: "setting.light", icon: "mdi:lightbulb-on-outline" },
  { name: "sound", label: "setting.sound", icon: "mdi:volume-high" },
  { name: "child_lock", label: "setting.child_lock", icon: "mdi:lock" },
];
/** The readout's values' labels (options.js READOUT_ITEMS: which, in what order). */
const STAT_LABELS = {
  speed: "stat.speed",
  mode: "stat.mode",
  oscillation: "stat.oscillation",
  timer: "stat.auto_off",
  settings: "stat.settings",
};
// A value drawn as an icon rather than text (it opens its section like the others).
const STAT_ICONS = { settings: "mdi:cog" };
const QUICK_ICONS = { power: "mdi:power", next_mode: "mdi:circle-outline", oscillate: "mdi:arrow-left-right" };

class DreamMakerFanCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._markup = new Map(); // host element -> last markup drawn in it
    this._revealed = new Set(); // hidden rows shown by tapping their readout value
    this._onScreen = true;
    // Listened once, on the shadow root: survives every rebuild and redraw.
    this.shadowRoot.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (button && !button.disabled) this._onAction(button.dataset.action, button.dataset.value);
    });
    attachSliderHandlers(this.shadowRoot, {
      onLive: (value) => this._el?.pct && (this._el.pct.textContent = `${value}%`),
      onCommit: (value) => this._actions?.setPercentage(value),
    });
  }

  /* --- Home Assistant card API ------------------------------------------ */

  static getConfigElement() {
    return document.createElement(EDITOR_TYPE);
  }

  /** A new card: the first fan of the integration. */
  static getStubConfig(hass) {
    const registry = hass.entities || {};
    const fans = Object.keys(hass.states).filter((id) => id.startsWith("fan."));
    const ours = fans.find((id) => registry[id]?.platform === DOMAIN);
    // a new card is 3D by default: its own view id, so it keeps its own angle
    return { entity: ours || fans[0] || "fan.dream_maker_feel_fan_plus", view_id: newViewId() };
  }

  setConfig(config) {
    if (!config?.entity) {
      throw new Error('Set "entity" to your fan, e.g. fan.dream_maker_feel_fan_plus');
    }
    this._config = withDefaults(config);
    this._ids = undefined; // found again for the new config
    this._built = false;
    this._revealed.clear();
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const lang = language(hass);
    if (!this._ids || hass.entities !== this._registry) {
      this._registry = hass.entities;
      this._ids = resolveEntities(hass, this._config);
      this._actions = fanActions(() => this._hass, this._ids, (message) => this._toast(message));
      this._watched = undefined;
    }
    if (!this._built || lang !== this._lang) {
      this._lang = lang;
      this._build();
      this._watched = undefined;
    }
    const watched = watchedStates(hass, this._ids);
    if (this._watched && watched.every((state, i) => state === this._watched[i])) return;
    this._watched = watched;
    this._update(readFan(hass, this._ids));
  }

  getCardSize() {
    const c = this._config || withDefaults({});
    const visual = !c.show_visual ? 0 : c.visual === "2d" ? 3 : 6;
    const rows = CONTROL_ROWS.filter((row) => c[`show_${row}`]).length;
    return visual + rows + (c.show_header ? 1 : 0) + (c.show_readout ? 1 : 0);
  }

  // Sections view: resizable in width, the height follows the content.
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 4, max_columns: 12 };
  }

  connectedCallback() {
    // the system's "reduce motion" setting can change while the page is open
    this._motionQuery ??= window.matchMedia?.("(prefers-reduced-motion: reduce)");
    this._onMotionChange ??= () => this._redraw();
    this._motionQuery?.addEventListener?.("change", this._onMotionChange);
    if (!this._observer && "IntersectionObserver" in window) {
      this._observer = new IntersectionObserver((entries) => {
        this._onScreen = entries[entries.length - 1].isIntersecting;
        this._visual?.setActive(this._onScreen);
      });
    }
    this._observer?.observe(this);
    this._visual?.setActive(this._onScreen);
  }

  disconnectedCallback() {
    this._motionQuery?.removeEventListener?.("change", this._onMotionChange);
    this._observer?.disconnect();
    this._visual?.setActive(false);
  }

  /** Draw again from the last state (something other than an entity changed). */
  _redraw() {
    if (this._fan) this._update(this._fan);
  }

  /* --- building (once per config and language) --------------------------- */

  _build() {
    const c = this._config;
    const hass = this._hass;
    const label = (key) => esc(t(hass, key));
    const shown = (html, on) => (on ? html : "");
    // Every control row is built, so a tapped readout value can show a hidden one.
    const row = (name, title, extra = "") => `
      <div class="row" id="row-${name}" data-row="${name}" hidden>
        <div class="label"><span>${label(title)}</span>${extra}</div>
        <div data-host="${name}"></div>
        ${name === "speed" ? `<div class="note"></div>` : ""}
      </div>`;
    // a value: a button opening its controls, or plain text
    const stat = (key) => {
      const text = STAT_LABELS[key];
      const icon = STAT_ICONS[key];
      const value = icon ? `<ha-icon icon="${icon}"></ha-icon>` : "–";
      const content = `<span class="v" data-stat="${key}">${value}</span><span class="k">${label(text)}</span>`;
      const cls = `stat${icon ? " icon" : ""}`;
      return c.readout_opens_controls
        ? `<button type="button" class="${cls} tappable" data-action="reveal" data-value="${key}"
             aria-controls="row-${key}" title="${esc(t(hass, "stat.open", { name: t(hass, text) }))}">${content}</button>`
        : `<div class="${cls}">${content}</div>`;
    };

    // the values, then the quick buttons sharing one line (drawn on update),
    // the settings gear at its end rather than alone on a line
    const items = c.show_readout ? c.readout_items : [];
    const gearInRow = c.quick_buttons.length > 0 && items.includes("settings");
    const values = items.filter((key) => !(gearInRow && key === "settings")).map(stat).join("");
    const quick = c.quick_buttons.length
      ? `<div class="quick"><div class="quick-btns"></div>${gearInRow ? stat("settings") : ""}</div>`
      : "";

    this._visual?.destroy();
    this._visual = undefined;
    this._markup.clear();

    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="wrap layout-${resolvedLayout(c)}">
          ${shown(`<div class="head"><span class="dot"></span><span class="name"></span><span class="sub"></span></div>`, c.show_header)}
          ${shown(`<div class="stage">
            ${shown(`<div class="visual${c.fan_tap === "none" ? " notap" : ""}"></div>`, c.show_visual)}
            ${shown(`<div class="readout">${values}${quick}</div>`, values || quick)}
          </div>`, c.show_visual || values || quick)}
          ${row("speed", "section.speed", `<span class="pct"></span>`)}
          ${row("mode", "section.mode")}
          ${row("oscillation", "section.oscillation", `<span class="osc-state"></span>`)}
          ${row("timer", "section.timer", `<span class="timer-state"></span>`)}
          ${row("settings", "section.settings")}
          <div class="fault" role="alert" hidden><ha-icon icon="mdi:alert"></ha-icon><span>${label("fault")}</span></div>
        </div>
      </ha-card>`;

    const root = this.shadowRoot;
    const $ = (selector) => root.querySelector(selector);
    const byData = (attr) =>
      Object.fromEntries([...root.querySelectorAll(`[data-${attr}]`)].map((el) => [el.dataset[attr], el]));
    this._el = {
      wrap: $(".wrap"),
      dot: $(".dot"),
      name: $(".name"),
      sub: $(".sub"),
      pct: $(".pct"),
      note: $(".note"),
      oscState: $(".osc-state"),
      timerState: $(".timer-state"),
      fault: $(".fault"),
      stats: byData("stat"),
      quick: $(".quick-btns"),
      hosts: byData("host"),
      rows: byData("row"),
    };

    const visualHost = $(".visual");
    if (visualHost) this._visual = this._createVisual(visualHost);
    this._visual?.setActive(this._onScreen);

    this._built = true;
    log.debug("built", c);
  }

  _createVisual(host) {
    const c = this._config;
    const hass = this._hass;
    const onTap = () => this._onFanTap();
    if (c.visual !== "2d") {
      const name = c.name || hass.states[this._ids?.fan]?.attributes.friendly_name || c.entity;
      const action = c.fan_tap === "none" ? "" : t(hass, c.fan_tap === "power" ? "power" : "more_info");
      // what it is: a button when tapping does something, plus dragging when on
      const view = action
        ? t(hass, c.drag_to_rotate ? "view.label.tap_drag" : "view.label.tap", { name, action })
        : t(hass, c.drag_to_rotate ? "view.label" : "view.label.still", { name });
      return new Fan3D(host, {
        onTap: action ? onTap : undefined,
        viewKey: c.view_id || c.entity, // its own view (editor-assigned), else the fan's
        stand: c.show_stand,
        dragToRotate: c.drag_to_rotate,
        showViewControls: c.show_view_controls,
        blades: c.blade_style,
        labels: {
          view,
          reset: t(hass, "view.reset"),
          left: t(hass, "view.turn_left"),
          right: t(hass, "view.turn_right"),
        },
      });
    }
    // a button only when tapping it does something
    if (c.fan_tap !== "none") {
      host.addEventListener("click", onTap);
      host.setAttribute("role", "button");
      host.setAttribute("tabindex", "0");
      host.setAttribute("aria-label", t(hass, c.fan_tap === "power" ? "power" : "more_info"));
      host.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onTap()));
    }
    return new Fan2D(host, { blades: c.blade_style });
  }

  /* --- updating (only when one of the fan's entities changed) ----------- */

  _update(fan) {
    const el = this._el;
    const hass = this._hass;
    const c = this._config;
    if (!fan) {
      // nothing more to do until one of its entities changes (watchedStates)
      this._renderInto(el.wrap, `<ha-alert alert-type="warning">${esc(t(hass, "error.not_found", { entity: c.entity }))}</ha-alert>`);
      // its drawing is gone with the controls: stop it, and don't redraw them
      this._visual?.destroy();
      this._visual = undefined;
      this._fan = undefined;
      this._missing = true;
      return;
    }
    if (this._missing) {
      this._missing = false;
      this._build(); // the fan appeared: its controls replace the warning
      this._update(fan);
      return;
    }
    this._fan = fan;
    el.wrap.classList.toggle("offline", !fan.available);

    if (el.name) {
      el.name.textContent = c.name || fan.name || t(hass, "default_name");
      el.dot.classList.toggle("on", fan.available);
      el.sub.textContent = t(hass, !fan.available ? "state.offline" : fan.on ? "state.running" : "state.standby");
    }

    this._visual?.update({
      on: fan.on && fan.available,
      percentage: fan.percentage,
      oscillating: fan.oscillation.on,
      angle: fan.angle.degrees,
      light: fan.switches.light.on,
      animate: c.animate && !this._reducedMotion(),
      onLabel: t(hass, "value.on").toLocaleUpperCase(this._lang),
      offLabel: t(hass, "value.off").toLocaleUpperCase(this._lang),
    });

    const buttons = { style: c.button_style, content: c.button_content };
    // each row: whether it has anything to show (its entities exist)
    const has = (this._has = {
      speed: this._updateSpeed(fan),
      mode: this._updateModes(fan, buttons),
      oscillation: this._updateOscillation(fan, buttons),
      timer: this._updateTimer(fan, buttons),
      settings: this._updateSettings(fan, buttons),
    });
    for (const name of CONTROL_ROWS) {
      if (!has[name]) this._revealed.delete(name); // nothing to show: nothing to open
      el.rows[name].hidden = !has[name] || !(c[`show_${name}`] || this._revealed.has(name));
    }
    el.fault.hidden = !fan.fault;
    this._updateReadout(fan, has);
  }

  _updateReadout(fan, has) {
    const hass = this._hass;
    const values = {
      speed: () => (fan.percentage != null ? `${fan.percentage}%` : "–"),
      mode: () => (fan.mode ? tValue(hass, "mode", fan.mode) : "–"),
      oscillation: () =>
        !fan.oscillation.present
          ? "–"
          : fan.oscillation.on
            ? fan.angle.option || t(hass, "value.on")
            : t(hass, "value.off"),
      timer: () => (fan.timer.present ? tMinutes(hass, fan.timer.minutes) : "–"),
    };
    if (this._el.quick) this._updateQuickButtons(fan);
    for (const [key, el] of Object.entries(this._el.stats)) {
      if (values[key]) el.textContent = values[key](); // an icon value stays as built
      if (this._config.readout_opens_controls) {
        el.parentElement.setAttribute("aria-expanded", String(Boolean(has[key]) && this._revealed.has(key)));
      }
    }
  }

  /** The quick buttons the fan supports (icons only, named in their tooltip), lit while on. */
  _updateQuickButtons(fan) {
    const hass = this._hass;
    const c = this._config;
    const buttons = {
      power: { present: true, on: fan.on, label: t(hass, "quick.power") },
      next_mode: {
        present: fan.modes.length > 1,
        on: false, // a mode is always set: nothing to light
        label: fan.modes.length > 1 ? t(hass, "quick.next_mode", { name: tValue(hass, "mode", nextMode(fan)) }) : "",
      },
      oscillate: { present: fan.oscillation.present, on: fan.oscillation.on, label: t(hass, "quick.oscillate") },
    };
    const items = c.quick_buttons.filter((key) => buttons[key].present).map((key) => ({
      action: key, label: buttons[key].label, icon: QUICK_ICONS[key],
      selected: fan.available && buttons[key].on, disabled: !fan.available,
    }));
    const style = c.quick_button_style;
    this._renderInto(this._el.quick, buttonGroup(items, { style, content: "icon" }));
  }

  _updateSpeed(fan) {
    const el = this._el;
    const c = this._config;
    const hass = this._hass;
    // setting a speed also turns the fan on; never in Smart mode (the fan decides)
    const disabled = !fan.available || fan.smart;
    let sliding = false;
    if (c.slider_style === "steps" && fan.gear.present) {
      this._renderInto(el.hosts.speed, buttonGroup(
        fan.gear.options.map((option) => ({
          action: "gear", value: option, label: tValue(hass, "gear", option),
          selected: fan.on && option === fan.gear.option, disabled,
        })), { style: c.button_style, content: "text" }));
    } else {
      const style = c.slider_style === "steps" ? "slider" : c.slider_style;
      this._renderInto(el.hosts.speed, speedControl(style, { disabled, label: t(hass, "section.speed") }));
      const slider = el.hosts.speed.querySelector("[data-slider]");
      sliding = isSliding(slider);
      if (!sliding) setSliderValue(slider, fan.percentage);
    }
    // while sliding, the label follows the slider (onLive)
    if (!sliding) el.pct.textContent = fan.percentage != null ? `${fan.percentage}%` : "";
    el.note.textContent = fan.smart ? t(hass, "note.smart_speed") : "";
    return true;
  }

  _updateModes(fan, buttons) {
    const hass = this._hass;
    this._renderInto(this._el.hosts.mode, buttonGroup(
      fan.modes.map((mode) => ({
        action: "mode", value: mode, label: tValue(hass, "mode", mode),
        icon: MODE_ICONS[mode] || "mdi:fan", selected: mode === fan.mode, disabled: !fan.available,
      })), buttons));
    return fan.modes.length > 0;
  }

  /** Start/stop, then the sweep angles (running) or the left/right nudges (stopped). */
  _updateOscillation(fan, buttons) {
    const hass = this._hass;
    const osc = fan.oscillation;
    const disabled = !fan.available;
    this._el.oscState.textContent = osc.present ? t(hass, osc.on ? "value.on" : "value.off") : "";
    // start/stop is its own group: in segmented styles a group shows one
    // choice, and start/stop isn't one of the angles
    const toggle = osc.present
      ? buttonGroup([{
          action: "oscillation", label: t(hass, osc.on ? "osc.stop" : "osc.start"),
          icon: osc.on ? "mdi:pause" : "mdi:arrow-left-right", selected: osc.on, disabled,
        }], buttons)
      : "";
    const items = [];
    if (osc.on && fan.angle.present) {
      for (const option of fan.angle.options) {
        items.push({ action: "angle", value: option, label: option, selected: option === fan.angle.option, disabled });
      }
    } else if (!osc.on) {
      for (const side of ["left", "right"]) {
        if (!fan.rotate[side]) continue;
        items.push({ action: "rotate", value: side, label: t(hass, `osc.${side}`), icon: `mdi:arrow-${side}`, disabled });
      }
    }
    this._renderInto(this._el.hosts.oscillation,
      `<div class="osc-line">${toggle}${items.length ? buttonGroup(items, buttons) : ""}</div>`);
    return osc.present || fan.rotate.left || fan.rotate.right;
  }

  /**
   * The presets, the one set selected. If the fan counts the timer down, its
   * value soon matches no preset: then it reads "1 h 12 min left", and Off
   * cancels it.
   */
  _updateTimer(fan, buttons) {
    const hass = this._hass;
    const timer = fan.timer;
    if (!timer.present) {
      this._el.timerState.textContent = "";
      return false;
    }
    const presets = timerPresets(timer);
    const minutes = timer.minutes || 0;
    const countingDown = minutes > 0 && !presets.includes(minutes);
    this._el.timerState.textContent = countingDown
      ? t(hass, "value.left", { value: tMinutes(hass, minutes) })
      : tMinutes(hass, minutes);
    this._renderInto(this._el.hosts.timer, buttonGroup(
      presets.map((preset) => ({
        action: "timer", value: preset, label: tMinutes(hass, preset, true),
        selected: preset === minutes, disabled: !fan.available,
      })), { style: buttons.style, content: "text" }));
    return true;
  }

  _updateSettings(fan, buttons) {
    const items = SETTINGS.filter((s) => fan.switches[s.name].present).map((s) => ({
      action: "setting", value: s.name, label: t(this._hass, s.label), icon: s.icon,
      selected: fan.switches[s.name].on, disabled: !fan.available,
    }));
    this._renderInto(this._el.hosts.settings, buttonGroup(items, buttons));
    return items.length > 0;
  }

  /** Replace a host's markup only when it changed (keeps focus, saves work). */
  _renderInto(host, markup) {
    if (this._markup.get(host) === markup) return;
    this._markup.set(host, markup);
    host.innerHTML = markup;
  }

  /* --- actions ------------------------------------------------------------ */

  _onAction(action, value) {
    const fan = this._fan;
    const act = this._actions;
    if (!fan || !act) return;
    switch (action) {
      case "reveal":
        return this._reveal(value);
      case "power":
        return act.togglePower(fan.on);
      case "next_mode":
        return act.setMode(nextMode(fan));
      case "oscillate":
        return act.toggleOscillation(fan.oscillation.on);
      case "mode":
        return act.setMode(value);
      case "gear":
        return act.setGear(value);
      case "oscillation":
        return act.toggleOscillation(fan.oscillation.on);
      case "angle":
        return act.setAngle(value);
      case "rotate":
        return act.rotate(value);
      case "timer":
        return act.setTimer(Number(value));
      case "setting":
        return act.toggleSetting(value, fan.switches[value]?.on);
      default:
        log.warn("unknown action", action);
    }
  }

  /**
   * A readout value was tapped: show its control row. A row hidden in the
   * config is shown (tap again: hidden); a shown one is scrolled to. Either
   * way it is highlighted briefly.
   */
  _reveal(name) {
    const row = this._el.rows[name];
    if (!row || !this._has?.[name]) return; // its row has nothing to show
    if (!this._config[`show_${name}`]) {
      if (this._revealed.has(name)) this._revealed.delete(name);
      else this._revealed.add(name);
    }
    this._redraw(); // applies the row's visibility and aria-expanded
    if (row.hidden) return;
    row.classList.remove("flash");
    void row.offsetWidth; // restart the highlight animation
    row.classList.add("flash");
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => row.classList.remove("flash"), FLASH_MS);
    row.scrollIntoView({ block: "nearest", behavior: this._reducedMotion() ? "auto" : "smooth" });
  }

  /** The system asks for reduced motion (the query held while connected). */
  _reducedMotion() {
    return this._motionQuery ? this._motionQuery.matches : prefersReducedMotion();
  }

  _onFanTap() {
    const tap = this._config.fan_tap;
    if (tap === "power" && this._fan?.available) this._actions.togglePower(this._fan.on);
    else if (tap === "more_info") {
      this.dispatchEvent(new CustomEvent("hass-more-info", {
        detail: { entityId: this._ids.fan }, bubbles: true, composed: true,
      }));
    }
  }

  /** Show a failed command. Home Assistant's message already says what failed. */
  _toast(message) {
    this.dispatchEvent(new CustomEvent("hass-notification", {
      detail: { message: message || t(this._hass, "error.action") }, bubbles: true, composed: true,
    }));
  }
}

/** The mode after the current one, in the fan's order (the first when none is set). */
function nextMode(fan) {
  const i = fan.modes.indexOf(fan.mode);
  return fan.modes[(i + 1) % fan.modes.length];
}

defineOnce(CARD_TYPE, DreamMakerFanCard);
registerCustomCard({
  type: CARD_TYPE,
  name: "Dream Maker Feel Fan Plus",
  description: "Control a Dream Maker Feel Fan Plus / Novita GreenFan F-3+: 2D or 3D animated fan, speed, modes, oscillation, timer and settings.",
  preview: true,
  documentationURL: "https://github.com/Max-src/ha-dream-maker-feel-fan-plus#dashboard-card",
});
