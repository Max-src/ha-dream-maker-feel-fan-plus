/**
 * The card's controls, in every style the editor offers: button groups
 * (filled, outline, segmented, modern, gradient, pill, round icons; with icon, text or both)
 * and the speed control (slider, bar, dial; "steps" is a button group).
 *
 * Markup is plain HTML strings with data-action / data-slider attributes;
 * the card listens once on its shadow root (event delegation), so redrawing a
 * group never piles up listeners. The pointer and keyboard handling of the
 * custom sliders lives here too (attachSliderHandlers), shared by all styles.
 */

const SPEED_MIN = 1;
const SPEED_MAX = 100;
const KEY_STEP = 5; // % per arrow key press
const KEY_COMMIT_DELAY = 400; // ms after the last key press: one command, not one per press

// The dial: a 270° arc in a 100 x 100 box, open at the bottom
const DIAL = { r: 40, start: 135, sweep: 270 };
const DIAL_LENGTH = 2 * Math.PI * DIAL.r;
const DIAL_ARC = (DIAL_LENGTH * DIAL.sweep) / 360;

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Text safe to put in HTML (labels can come from entity options). */
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);

const clampSpeed = (v) => Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(v)));

/* --- buttons ------------------------------------------------------------ */

/**
 * A group of buttons. items: [{action, value, label, icon, selected, disabled}].
 * An item without an icon always shows its label (e.g. "90°").
 */
export function buttonGroup(items, { style, content }) {
  const buttons = items.map((item) => {
    const showIcon = item.icon && content !== "text";
    const showText = !item.icon || content !== "icon";
    return `<button type="button" class="dm-btn${item.selected ? " sel" : ""}${showText ? "" : " icon-only"}"
        data-action="${esc(item.action)}" data-value="${esc(item.value ?? "")}"
        aria-pressed="${item.selected ? "true" : "false"}" title="${esc(item.label)}"
        aria-label="${esc(item.label)}"${item.disabled ? " disabled" : ""}>${
          showIcon ? `<ha-icon icon="${esc(item.icon)}"></ha-icon>` : ""
        }${showText ? `<span>${esc(item.label)}</span>` : ""}</button>`;
  });
  return `<div class="dm-btns s-${style} c-${content}" role="group">${buttons.join("")}</div>`;
}

/* --- speed control ------------------------------------------------------ */

/** The speed control's markup (not "steps": that's a buttonGroup). */
export function speedControl(style, { disabled, label }) {
  const aria = `role="slider" tabindex="${disabled ? -1 : 0}" aria-label="${esc(label)}"
    aria-valuemin="${SPEED_MIN}" aria-valuemax="${SPEED_MAX}" aria-disabled="${disabled}"`;
  if (style === "bar") {
    return `<div class="dm-bar" data-slider="bar" ${aria}>
      <div class="dm-bar-fill"></div><span class="dm-bar-val"></span></div>`;
  }
  if (style === "dial") {
    const arc = (cls, length) =>
      `<circle class="${cls}" cx="50" cy="50" r="${DIAL.r}" transform="rotate(${DIAL.start} 50 50)"
        stroke-dasharray="${length} ${DIAL_LENGTH}"/>`;
    return `<div class="dm-dial" data-slider="dial" ${aria}>
      <svg viewBox="0 0 100 100" aria-hidden="true">${arc("track", DIAL_ARC)}${arc("value", 0)}
        <circle class="knob" r="5.5" cx="50" cy="50"/></svg>
      <span class="dm-dial-val"></span></div>`;
  }
  return `<input class="dm-range" data-slider="range" type="range" min="${SPEED_MIN}" max="${SPEED_MAX}"
    step="1" aria-label="${esc(label)}"${disabled ? " disabled" : ""}/>`;
}

/** Show `value` (1-100) on a speed control, whatever its style. */
export function setSliderValue(el, value) {
  if (!el || value == null) return;
  const v = clampSpeed(value);
  el.dataset.value = v;
  const kind = el.dataset.slider;
  if (kind === "range") {
    el.value = v;
    fillRange(el);
    return;
  }
  el.setAttribute("aria-valuenow", v);
  if (kind === "bar") {
    el.querySelector(".dm-bar-fill").style.width = `${v}%`;
    el.querySelector(".dm-bar-val").textContent = `${v}%`;
  } else if (kind === "dial") {
    const share = (v - SPEED_MIN) / (SPEED_MAX - SPEED_MIN);
    el.querySelector(".value").setAttribute("stroke-dasharray", `${DIAL_ARC * share} ${DIAL_LENGTH}`);
    const angle = ((DIAL.start + DIAL.sweep * share) * Math.PI) / 180;
    const knob = el.querySelector(".knob");
    knob.setAttribute("cx", 50 + DIAL.r * Math.cos(angle));
    knob.setAttribute("cy", 50 + DIAL.r * Math.sin(angle));
    el.querySelector(".dm-dial-val").textContent = `${v}%`;
  }
}

/** The native slider's filled share, for its track (a CSS variable). */
function fillRange(el) {
  const share = (Number(el.value) - SPEED_MIN) / (SPEED_MAX - SPEED_MIN);
  el.style.setProperty("--dm-fill", `${(share * 100).toFixed(1)}%`);
}

/** Whether the user is moving this control (don't overwrite it with the fan's state). */
export const isSliding = (el) => el?.dataset.sliding === "1";

/** The value under the pointer on a bar or dial. */
function valueAt(el, event) {
  const rect = el.getBoundingClientRect();
  if (el.dataset.slider === "bar") {
    const share = (event.clientX - rect.left) / rect.width;
    return clampSpeed(SPEED_MIN + share * (SPEED_MAX - SPEED_MIN));
  }
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  let along = ((Math.atan2(dy, dx) * 180) / Math.PI - DIAL.start + 720) % 360;
  // in the gap at the bottom: the nearer end
  if (along > DIAL.sweep) along = along > DIAL.sweep + (360 - DIAL.sweep) / 2 ? 0 : DIAL.sweep;
  return clampSpeed(SPEED_MIN + (along / DIAL.sweep) * (SPEED_MAX - SPEED_MIN));
}

/**
 * Pointer, keyboard and native-range handling for every speed control under
 * `root`: onLive(value) while it moves (no command), onCommit(value) once.
 */
export function attachSliderHandlers(root, { onLive, onCommit }) {
  const sliderOf = (event) => event.target.closest?.("[data-slider]");
  let keyTimer;
  let keyRange; // the native range last moved by a key (its changes are debounced)
  const commitLater = (el, value) => {
    clearTimeout(keyTimer);
    keyTimer = setTimeout(() => {
      delete el.dataset.sliding;
      onCommit(value);
    }, KEY_COMMIT_DELAY);
  };

  // native range
  root.addEventListener("input", (event) => {
    const el = sliderOf(event);
    if (el?.dataset.slider !== "range") return;
    el.dataset.sliding = "1";
    fillRange(el);
    onLive(Number(el.value));
  });
  root.addEventListener("change", (event) => {
    const el = sliderOf(event);
    if (el?.dataset.slider !== "range") return;
    if (el === keyRange) return commitLater(el, Number(el.value)); // one command, not one per press
    delete el.dataset.sliding;
    onCommit(Number(el.value));
  });
  // a drag back to its start fires no change: stop sliding anyway (nothing to send)
  root.addEventListener("focusout", (event) => {
    const el = sliderOf(event);
    if (el?.dataset.slider === "range" && el !== keyRange) delete el.dataset.sliding;
  });

  // bar and dial: drag
  root.addEventListener("pointerdown", (event) => {
    const el = sliderOf(event);
    if (el?.dataset.slider === "range") {
      keyRange = undefined;
      const done = () => {
        window.removeEventListener("pointerup", done);
        window.removeEventListener("pointercancel", done);
        delete el.dataset.sliding;
      };
      window.addEventListener("pointerup", done);
      window.addEventListener("pointercancel", done);
      return;
    }
    if (!el || el.getAttribute("aria-disabled") === "true") return;
    event.preventDefault();
    el.setPointerCapture?.(event.pointerId);
    const before = el.dataset.value ? Number(el.dataset.value) : undefined;
    el.dataset.sliding = "1";
    let value = valueAt(el, event);
    setSliderValue(el, value);
    onLive(value);
    const move = (e) => {
      value = valueAt(el, e);
      setSliderValue(el, value);
      onLive(value);
    };
    const end = (e) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      delete el.dataset.sliding;
      if (e.type === "pointerup") return onCommit(value);
      // cancelled (e.g. the page scrolled on a phone): back to before, nothing sent
      if (before !== undefined) {
        setSliderValue(el, before);
        onLive(before);
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  });

  // bar and dial: arrow keys (Home/End: the ends)
  root.addEventListener("keydown", (event) => {
    const el = sliderOf(event);
    if (el?.dataset.slider === "range") {
      keyRange = el;
      return;
    }
    if (!el || el.getAttribute("aria-disabled") === "true") return;
    const current = Number(el.dataset.value) || SPEED_MIN;
    const next = {
      ArrowRight: current + KEY_STEP,
      ArrowUp: current + KEY_STEP,
      ArrowLeft: current - KEY_STEP,
      ArrowDown: current - KEY_STEP,
      Home: SPEED_MIN,
      End: SPEED_MAX,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const value = clampSpeed(next);
    el.dataset.sliding = "1";
    setSliderValue(el, value);
    onLive(value);
    commitLater(el, value);
  });
}

/* --- styles ------------------------------------------------------------- */

export const controlStyles = `
  /* button groups */
  .dm-btns { display:flex; gap:6px; flex-wrap:wrap; }
  .dm-btn { flex:1 1 0; min-width:min-content; min-height:36px; display:flex; align-items:center; justify-content:center;
    gap:6px; padding:7px 10px; border-radius:10px; border:1px solid transparent; font:inherit; font-size:.85rem;
    background:var(--secondary-background-color); color:var(--primary-text-color); cursor:pointer;
    user-select:none; -webkit-tap-highlight-color:transparent; transition:background .15s, color .15s, border-color .15s; }
  .dm-btn span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .dm-btn ha-icon { --mdc-icon-size:18px; flex:0 0 auto; }
  .dm-btn:disabled { opacity:.4; cursor:default; }
  .dm-btn:focus-visible { outline:2px solid var(--dm-accent); outline-offset:2px; }
  @media (hover:hover) { .dm-btn:not(:disabled):hover { filter:brightness(1.08); } }

  .s-filled .dm-btn.sel { background:var(--dm-accent); color:var(--dm-on-accent); }

  .s-outline .dm-btn { background:transparent; border-color:var(--divider-color, #8885); }
  .s-outline .dm-btn.sel { border-color:var(--dm-accent); color:var(--dm-accent);
    background:color-mix(in srgb, var(--dm-accent) 12%, transparent); }

  .s-segmented { gap:0; padding:3px; border-radius:12px; background:var(--secondary-background-color); flex-wrap:nowrap; }
  .s-segmented .dm-btn { background:transparent; border-radius:9px; }
  .s-segmented .dm-btn.sel { background:var(--card-background-color, #fff); color:var(--dm-accent);
    box-shadow:0 1px 3px #0003; }

  /* modern: soft tints of the accent, the chosen one stronger */
  .s-modern .dm-btn { border-radius:12px; background:color-mix(in srgb, var(--dm-accent) 8%, var(--card-background-color, #fff)); }
  .s-modern .dm-btn.sel { background:color-mix(in srgb, var(--dm-accent) 22%, var(--card-background-color, #fff));
    color:var(--dm-accent); font-weight:600; }

  /* gradient: a faint gradient, the chosen one in full (from the accent colour) */
  .s-gradient .dm-btn { background:linear-gradient(135deg, color-mix(in srgb, var(--dm-accent) 14%, var(--card-background-color, #fff)),
      color-mix(in srgb, var(--dm-accent) 4%, var(--card-background-color, #fff))); }
  .s-gradient .dm-btn.sel { color:#fff; box-shadow:0 2px 8px color-mix(in srgb, var(--dm-accent) 35%, transparent);
    background:linear-gradient(135deg, var(--dm-accent), color-mix(in srgb, var(--dm-accent) 55%, #4a148c)); }

  /* pill: fully rounded */
  .s-pill .dm-btn { border-radius:999px; padding:7px 12px; }
  .s-pill .dm-btn.sel { background:var(--dm-accent); color:var(--dm-on-accent); }

  .s-icon { gap:10px; justify-content:center; }
  .s-icon .dm-btn { flex:0 0 44px; width:44px; height:44px; min-height:44px; padding:0; border-radius:50%; }
  .s-icon .dm-btn span { font-size:.72rem; }
  .s-icon .dm-btn ha-icon { --mdc-icon-size:22px; }
  .s-icon .dm-btn.sel { background:var(--dm-accent); color:var(--dm-on-accent); }

  .c-icon .dm-btn ha-icon { --mdc-icon-size:20px; }

  /* speed: native slider, its track themed (the browser's own is near black
     in a light theme): filled up to --dm-fill in the accent colour */
  .dm-range { --dm-track:linear-gradient(to right, var(--dm-accent) var(--dm-fill, 0%),
      var(--secondary-background-color, #e5e5e5) var(--dm-fill, 0%));
    -webkit-appearance:none; appearance:none; width:100%; height:24px; margin:0; background:transparent;
    cursor:pointer; touch-action:pan-y; }
  .dm-range::-webkit-slider-runnable-track { height:6px; border-radius:3px; background:var(--dm-track); }
  .dm-range::-moz-range-track { height:6px; border-radius:3px; background:var(--dm-track); }
  .dm-range::-webkit-slider-thumb { -webkit-appearance:none; appearance:none; width:20px; height:20px; margin-top:-7px;
    border-radius:50%; background:var(--dm-accent); border:3px solid var(--card-background-color, #fff);
    box-shadow:0 1px 3px #0005; }
  .dm-range::-moz-range-thumb { width:14px; height:14px; border-radius:50%; background:var(--dm-accent);
    border:3px solid var(--card-background-color, #fff); box-shadow:0 1px 3px #0005; }
  .dm-range:disabled { opacity:.45; cursor:default; }
  .dm-range:focus-visible { outline:none; }
  .dm-range:focus-visible::-webkit-slider-thumb { outline:2px solid var(--dm-accent); outline-offset:2px; }
  .dm-range:focus-visible::-moz-range-thumb { outline:2px solid var(--dm-accent); outline-offset:2px; }

  /* speed: bar */
  .dm-bar { position:relative; height:40px; border-radius:12px; overflow:hidden; cursor:ew-resize;
    background:var(--secondary-background-color); touch-action:pan-y; }
  .dm-bar-fill { position:absolute; inset:0 auto 0 0; width:0; background:var(--dm-accent); transition:width .12s; }
  .dm-bar[data-sliding] .dm-bar-fill { transition:none; }
  .dm-bar-val { position:absolute; inset:0; display:flex; align-items:center; justify-content:center;
    font-weight:600; color:var(--primary-text-color); text-shadow:0 0 6px var(--card-background-color, #fff); }

  /* speed: dial */
  .dm-dial { position:relative; width:150px; height:150px; margin:0 auto; cursor:grab; touch-action:none; }
  .dm-dial svg { width:100%; height:100%; display:block; }
  .dm-dial circle { fill:none; stroke-linecap:round; stroke-width:8; }
  .dm-dial .track { stroke:var(--secondary-background-color); }
  .dm-dial .value { stroke:var(--dm-accent); }
  .dm-dial .knob { fill:var(--card-background-color, #fff); stroke:var(--dm-accent); stroke-width:3; }
  .dm-dial-val { position:absolute; inset:0; display:flex; align-items:center; justify-content:center;
    font-size:1.5rem; font-weight:600; color:var(--primary-text-color); pointer-events:none; }

  .dm-bar[aria-disabled="true"], .dm-dial[aria-disabled="true"] { opacity:.45; cursor:default; }
  .dm-bar:focus-visible, .dm-dial:focus-visible { outline:2px solid var(--dm-accent); outline-offset:2px; }
`;
