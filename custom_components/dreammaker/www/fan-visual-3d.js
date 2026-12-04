/**
 * The 3D fan: the pedestal fan as a model, drawn as SVG from any angle.
 *
 * The model, in millimetres: x to the right, y up, z toward the viewer; the
 * fan faces +z when its head is centred. A round base, a pole, and the head:
 * a motor housing at the back and the drum (white ribbed rim, grey grille,
 * the blades behind it) at the front. The head turns on the pole while
 * oscillating, by the fan's real sweep angle.
 *
 * Drawing: the model is turned (yaw around y, then pitch around x) and seen
 * from CAMERA, a gentle perspective. A round face (the grille, a cap) is
 * drawn in its own 2D coordinates with the affine transform of the view at
 * its centre (exact enough at this distance), so its details (spokes, blades,
 * the hub) are static SVG under one `transform`. A cylinder's side is the
 * convex hull of its two end circles; its rim ribs are the lines of the side
 * facing the camera.
 *
 * Smoothness: the grille face (grille, blades, spokes, hub) is not part of
 * the SVG but a layer above it, placed by one CSS transform (the face's
 * affine view). Its blades spin with a CSS animation on that layer, which the
 * browser runs on its compositor thread: they keep turning evenly even while
 * Home Assistant keeps the page busy (an SVG-internal animation would stall
 * with it). While the head sweeps, a frame is drawn on every display refresh,
 * placed by the time elapsed (no skipped frames, no uneven pace), and only the
 * head is recomputed: the base and the pole move only when the view does.
 *
 * Same interface as the 2D fan (fan-visual-2d.js): update(state),
 * setActive(bool), destroy().
 */
import { BLADE_RADIUS, bladesMarkup } from "./fan-blades.js";
import { motion } from "./fan-model.js";
import { esc } from "./controls.js";
import { log } from "./log.js";

const DEFAULT_VIEW = Object.freeze({ yaw: 0, pitch: 12 }); // facing you, seen a little from above
const PITCH_LIMITS = [-5, 40];
const DEGREES_PER_PIXEL = 0.5;
const KEY_STEP = 10; // degrees per arrow key
const BUTTON_TURN = 20; // degrees per turn button press
const TAP_SLOP = 6; // px a tap may move (more: a drag)
const DOUBLE_TAP_MS = 300; // a tap waits this long: a second one resets the view instead
const SAVE_DELAY = 500; // ms after the last turn
const MAX_STEP_MS = 100; // a frame after a pause (tab hidden) doesn't jump the head
const VIEW_KEY = "dreammaker_3d_view:";

const CAMERA = 1800;
const LIGHT = normalize([-0.5, 0.7, 0.6]);

// The model (mm)
const BASE = { r: 118, h: 14 };
const POLE = { r: 9, top: 292 };
const HEAD = { y: 330, drumR: 112, drumZ: [38, 70], houseR: 40, houseZ: [-34, 38] };
const SEGMENTS = 48; // points per circle (hulls)
const RIBS = 96; // ribs around the drum's rim
/** [cos, sin] of `n` angles evenly round a circle (computed once, used every frame). */
const unitCircle = (n) =>
  Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI), Math.sin((i / n) * 2 * Math.PI)]);
const CIRCLE = unitCircle(SEGMENTS);
const RIB_DIRECTIONS = unitCircle(RIBS);
const SPOKES = 72; // grille spokes
const HUB_R = 30;
const LEDS = { u: [-21, -7, 7, 21], v: BASE.r - 24, r: 3.2 };

/**
 * What the camera frames: the whole fan on its stand, or a close-up of the
 * head on the top of its pole (the pole fades out below). `center`: the point
 * looked at; `viewBox`: fits it at every pitch (the base comes forward as it
 * tilts); `poleFrom`: where the pole starts.
 */
const FRAMINGS = {
  stand: { center: [0, 225, 20], viewBox: "-250 -238 500 520", poleFrom: BASE.h, base: true },
  head: { center: [0, 312, 20], viewBox: "-170 -150 340 330", poleFrom: 170, base: false },
};

// Colours (r, g, b), shaded by how much a surface faces the light
const COLOURS = {
  white: [240, 242, 244],
  grille: [104, 109, 115],
  baseRim: [128, 133, 139],
};

let instances = 0; // unique SVG ids per card

function normalize([x, y, z]) {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const fmt = (n) => Math.round(n * 100) / 100;

/** The view: turns model points and vectors, gives their place on screen. */
function viewer(yaw, pitch, center) {
  const a = (yaw * Math.PI) / 180;
  const b = (pitch * Math.PI) / 180;
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  const turn = ([x, y, z]) => {
    const x1 = x * ca + z * sa;
    const z1 = -x * sa + z * ca;
    return [x1, y * cb - z1 * sb, y * sb + z1 * cb];
  };
  const toView = (p) => turn(add(p, center, -1));
  const project = (p) => {
    const [x, y, z] = toView(p);
    const scale = CAMERA / (CAMERA - z);
    return [x * scale, -y * scale];
  };
  return {
    project,
    /** Whether a surface at `point` facing `normal` is seen by the camera. */
    facing: (normal, point) => dot(turn(normal), add([0, 0, CAMERA], toView(point), -1)) > 1e-6,
    /** A colour lit by the light, by the direction its surface faces. */
    shade: (rgb, normal) => {
      const k = 0.7 + 0.38 * Math.max(0, dot(turn(normal), LIGHT));
      return `rgb(${rgb.map((c) => Math.min(255, Math.round(c * k))).join(",")})`;
    },
  };
}

/**
 * A flat round face's 2D frame: `origin` its centre, `u` and `v` its axes
 * (unit vectors, v down). Gives the SVG matrix drawing its 2D coordinates
 * and the screen place of a 2D point.
 */
function frame(view, origin, u, v) {
  const d = 10; // mm: a long enough step for an accurate derivative
  const [e, f] = view.project(origin);
  const [ux, uy] = view.project(add(origin, u, d));
  const [vx, vy] = view.project(add(origin, v, d));
  const [a, b, c, dd] = [(ux - e) / d, (uy - f) / d, (vx - e) / d, (vy - f) / d];
  return {
    matrix: `matrix(${fmt(a)} ${fmt(b)} ${fmt(c)} ${fmt(dd)} ${fmt(e)} ${fmt(f)})`,
    m: [a, b, c, dd, e, f],
    at: (p, q) => [e + a * p + c * q, f + b * p + dd * q],
  };
}

/** Screen points around a circle of radius `r` on a face. */
function circle(fr, r) {
  return CIRCLE.map(([c, s]) => fr.at(r * c, r * s));
}

/** The convex hull of screen points (monotone chain), as SVG points. */
function hull(points) {
  const pts = points.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half(pts.reverse())].map((p) => `${fmt(p[0])},${fmt(p[1])}`).join(" ");
}

/**
 * The grille face, in its own 2D units (1 = 1 mm, centred): the grille's
 * background, the blades (a layer that spins), then the spokes and the hub.
 * Static markup; the whole face is placed by one CSS transform (_draw).
 */
function faceMarkup(blades) {
  const r = HEAD.drumR;
  let spokes = "";
  for (let i = 0; i < SPOKES; i++) {
    const t = (i / SPOKES) * 2 * Math.PI;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    spokes += `M${fmt(c * (HUB_R + 2))} ${fmt(s * (HUB_R + 2))}L${fmt(c * (r - 6))} ${fmt(s * (r - 6))}`;
  }
  const box = `viewBox="${-r} ${-r} ${2 * r} ${2 * r}"`;
  return `
    <div class="face" aria-hidden="true">
      <svg ${box}><circle class="grille" r="${r}"/></svg>
      <div class="face-blades"><svg ${box}><g class="blades">${bladesMarkup(blades, (r - 14) / BLADE_RADIUS)}</g></svg></div>
      <svg ${box}>
        <path class="spokes" d="${spokes}"/>
        <circle class="ring" r="${r - 34}"/><circle class="ring" r="${r - 66}"/>
        <circle class="lip" r="${r - 3}"/>
        <circle class="hub" r="${HUB_R}"/>
        <circle class="status" r="${HUB_R + 3}"/>
      </svg>
    </div>`;
}


export const fan3dStyles = `
  .v3d { position:relative; width:100%; }
  .v3d svg { display:block; width:100%; height:var(--dm-3d-height, 260px); touch-action:pan-y;
    cursor:grab; outline:none; }
  .v3d svg.nodrag { cursor:pointer; touch-action:auto; }
  .v3d svg:focus-visible { outline:2px solid var(--dm-accent); outline-offset:-2px; border-radius:12px; }
  .v3d .shadow { fill:#000; opacity:.13; }
  /* the grille face: a layer over the SVG, placed by one transform per frame */
  .v3d .face { position:absolute; left:0; top:0; width:0; height:0; transform-origin:0 0;
    pointer-events:none; will-change:transform; visibility:hidden; }
  .v3d .face > * { position:absolute; left:-${HEAD.drumR}px; top:-${HEAD.drumR}px;
    width:${2 * HEAD.drumR}px; height:${2 * HEAD.drumR}px; overflow:visible; }
  .v3d .face svg { display:block; overflow:visible; }
  .v3d .face-blades svg { width:100%; height:100%; }
  .v3d .face-blades { animation:dm3d-spin 1.5s linear infinite paused; will-change:transform; }
  .v3d .face-blades.spin { animation-play-state:running; }
  @keyframes dm3d-spin { to { transform:rotate(360deg); } }
  .v3d .grille { fill:#686d73; }
  /* translucent as a whole, so blades that overlap stay one shade */
  .v3d .blades { fill:#c9ced3; opacity:.55; }
  .v3d .spokes, .v3d .ring { fill:none; stroke:#eef0f2; stroke-opacity:.5; stroke-width:.8; }
  .v3d .lip { fill:none; stroke:#f4f5f6; stroke-width:6; }
  .v3d .hub { fill:#50545a; }
  .v3d .status { fill:none; stroke:var(--dm-accent); stroke-width:2.5; opacity:0; transition:opacity .3s; }
  .v3d.on .status { opacity:.9; }
  .v3d .ribs { fill:none; stroke:#000; stroke-opacity:.07; stroke-width:1; }
  .v3d .led { fill:#c5cacf; }
  .v3d .led.lit { fill:var(--dm-accent); filter:drop-shadow(0 0 2px var(--dm-accent)); }
  .v3d.off { opacity:.8; }
  /* the turn buttons: under the drawing, never over the fan */
  .v3d .viewctl { display:flex; justify-content:center; gap:6px; margin-top:4px; }
  .v3d .viewctl button { width:30px; height:30px; border-radius:50%; border:none; padding:0; cursor:pointer;
    background:var(--secondary-background-color); color:var(--primary-text-color);
    display:flex; align-items:center; justify-content:center; }
  .v3d .viewctl ha-icon { --mdc-icon-size:18px; }
`;

export class Fan3D {
  /**
   * options: onTap() (a tap without drag; none: tapping does nothing), viewKey (where the view is
   * remembered), stand (the whole stand, else a close-up of the head),
   * dragToRotate, showViewControls, blades (a style of fan-blades.js), labels {view, reset, left, right}.
   */
  constructor(container, { onTap, viewKey, stand = true, dragToRotate, showViewControls, blades, labels }) {
    const id = `dm3d${++instances}`;
    this._framing = stand ? FRAMINGS.stand : FRAMINGS.head;
    this._onTap = onTap;
    this._viewKey = VIEW_KEY + viewKey;
    this._drag = dragToRotate;
    this._view = this._loadView();
    this._headYaw = 0; // degrees, the oscillation
    this._phase = 0;
    this._state = {};
    this._active = true;
    this._raf = 0;

    const controls = showViewControls
      ? `<div class="viewctl">
          <button type="button" data-view="left" title="${esc(labels.left)}" aria-label="${esc(labels.left)}"><ha-icon icon="mdi:rotate-left"></ha-icon></button>
          <button type="button" data-view="reset" title="${esc(labels.reset)}" aria-label="${esc(labels.reset)}"><ha-icon icon="mdi:restore"></ha-icon></button>
          <button type="button" data-view="right" title="${esc(labels.right)}" aria-label="${esc(labels.right)}"><ha-icon icon="mdi:rotate-right"></ha-icon></button>
        </div>`
      : "";
    container.innerHTML = `
      <div class="v3d">
        <svg viewBox="${this._framing.viewBox}" role="${onTap ? "button" : "img"}" aria-label="${esc(labels.view)}"
             ${onTap || dragToRotate ? `tabindex="0"` : ""} class="${dragToRotate ? "" : "nodrag"}">
          <defs>
            <linearGradient id="${id}-side" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e3e6e9"/>
              <stop offset="1" stop-color="#b9bec3"/>
            </linearGradient>
            <linearGradient id="${id}-fade" x1="0" x2="0" y1="0" y2="1">
              <stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#000"/>
            </linearGradient>
            <mask id="${id}-pole" maskContentUnits="objectBoundingBox">
              <rect width="1" height="1" fill="url(#${id}-fade)"/>
            </mask>
          </defs>
          ${this._framing.base ? `
          <g data-part="shadow"><circle class="shadow" r="${BASE.r * 1.12}"/></g>
          <polygon data-part="baseSide" fill="rgb(${COLOURS.baseRim})"/>
          <g data-part="baseTop"><circle data-fill r="${BASE.r}"/>
            ${LEDS.u.map((u) => `<circle class="led" cx="${u}" cy="${LEDS.v}" r="${LEDS.r}"/>`).join("")}
          </g>` : ""}
          <g data-part="head">
            <polygon data-part="pole" fill="url(#${id}-side)"${this._framing.base ? "" : ` mask="url(#${id}-pole)"`}/>
            <polygon data-part="houseSide" fill="url(#${id}-side)"/>
            <g data-part="houseBack"><circle data-fill r="${HEAD.houseR}"/></g>
            <polygon data-part="drumSide" fill="url(#${id}-side)"/>
            <path data-part="ribs" class="ribs"/>
            <g data-part="drumBack"><circle data-fill r="${HEAD.drumR}"/>
              <circle r="${HEAD.drumR - 20}" fill="none" stroke="#0001"/></g>
          </g>
        </svg>
        ${faceMarkup(blades)}
        ${controls}
      </div>`;
    this._root = container.firstElementChild;
    this._svg = this._root.querySelector("svg");
    this._head = this._root.querySelector('[data-part="head"]');
    this._parts = {};
    for (const el of this._root.querySelectorAll("[data-part]")) this._parts[el.dataset.part] = el;
    this._face = this._root.querySelector(".face");
    this._blades = this._root.querySelector(".face-blades");
    this._leds = [...this._root.querySelectorAll(".led")];
    // the fills a frame re-shades (looked up once)
    this._fills = {
      baseTop: this._parts.baseTop?.querySelector("[data-fill]"),
      drumBack: this._parts.drumBack.querySelector("[data-fill]"),
      houseBack: this._parts.houseBack.querySelector("[data-fill]"),
      grille: this._face.querySelector(".grille"),
    };
    // the face layer follows the SVG's size (the card resized, the layout changed)
    this._fit = null;
    this._resize = new ResizeObserver(() => {
      this._fit = this._measureFit();
      this._requestDraw();
    });
    this._resize.observe(this._svg);
    this._bind();
    this._draw();
  }

  /* --- state ------------------------------------------------------------ */

  update({ on, percentage, oscillating, angle, animate, light }) {
    const prev = this._state;
    this._state = { on, percentage, oscillating, angle, animate, light };
    this._root.classList.toggle("on", on);
    this._root.classList.toggle("off", !on);

    // blades: a compositor animation, only its duration changes
    const dur = `${motion.spinSeconds(percentage).toFixed(2)}s`;
    if (this._blades.style.animationDuration !== dur) this._blades.style.animationDuration = dur;
    this._syncSpin();

    // the base's speed LEDs: lit while running with the display on
    const lit = on && light ? Math.ceil((percentage ?? 0) / 25) : 0;
    this._leds.forEach((led, i) => led.classList.toggle("lit", i < lit));

    if (prev.oscillating !== oscillating || prev.on !== on || prev.angle !== angle || prev.animate !== animate) {
      this._syncSwing();
    }
  }

  setActive(active) {
    if (this._active === active) return;
    this._active = active;
    this._syncSpin();
    this._syncSwing();
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    cancelAnimationFrame(this._drawRaf);
    this._drawQueued = false;
    clearTimeout(this._tapTimer);
    if (this._saveTimer) {
      // a view turned just now: remember it
      clearTimeout(this._saveTimer);
      this._saveTimer = 0;
      this._saveView();
    }
    this._resize.disconnect();
  }

  /**
   * Where SVG units land in the drawing's box (scale and offset), as the browser
   * actually lays the SVG out: its screen transform, relative to the box.
   * Measured when the size changes, never per frame.
   *
   * Screen measures include the transforms of the page around the card (Home
   * Assistant's dialogs open with a zoom animation): divided by that zoom
   * (screen width / layout width) they are the box's own pixels, which the
   * face layer is placed in, whatever the zoom at the time of measuring.
   */
  _measureFit() {
    const m = this._svg.getScreenCTM?.();
    const box = this._root.getBoundingClientRect();
    const zoom = box.width / this._root.offsetWidth;
    if (!m || !box.width || !zoom) return null;
    return { scale: m.a / zoom, dx: (m.e - box.left) / zoom, dy: (m.f - box.top) / zoom };
  }

  _syncSpin() {
    const { on, animate } = this._state;
    this._blades.classList.toggle("spin", Boolean(on && animate && this._active));
  }

  /** Run the oscillation loop only while the head should move. */
  _syncSwing() {
    const { on, oscillating, animate, angle } = this._state;
    const moving = on && oscillating && animate && this._active;
    if (moving && !this._raf) {
      // continue from where the head is (a real fan stops where it is)
      const amp = motion.swingDegrees(angle);
      this._phase = Math.asin(clamp(this._headYaw / amp, [-1, 1]));
      this._last = performance.now();
      this._raf = requestAnimationFrame((t) => this._tick(t));
    } else if (!moving && this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  /** One frame of the sweep, on every display refresh, by the time elapsed. */
  _tick(now) {
    this._raf = requestAnimationFrame((t) => this._tick(t));
    const elapsed = Math.min(MAX_STEP_MS, now - this._last);
    this._last = now;
    const { angle } = this._state;
    this._phase += (elapsed / 1000) * ((2 * Math.PI) / motion.swingSeconds(angle));
    this._headYaw = motion.swingDegrees(angle) * Math.sin(this._phase);
    this._draw();
  }

  /** Draw on the next frame (several changes in one frame: one drawing). */
  _requestDraw() {
    if (this._drawQueued) return;
    this._drawQueued = true;
    this._drawRaf = requestAnimationFrame(() => {
      this._drawQueued = false;
      this._draw();
    });
  }

  /* --- drawing ---------------------------------------------------------- */

  _draw() {
    const view = viewer(this._view.yaw, this._view.pitch, this._framing.center);

    // the base and the pole move only with the view: not redrawn while the head sweeps
    const viewKey = `${this._view.yaw},${this._view.pitch}`;
    if (viewKey !== this._standDrawn) {
      this._standDrawn = viewKey;
      this._drawStand(view);
    }
    this._drawHead(view);
  }

  _drawStand(view) {
    const framing = this._framing;
    const p = this._parts;
    const set = (el, name, value) => el.setAttribute(name, value);

    // base: floor shadow, rim, top (with its LEDs)
    if (framing.base) {
      const X = [1, 0, 0];
      const Z = [0, 0, 1];
      const floor = frame(view, [0, 0, 0], X, Z);
      const top = frame(view, [0, BASE.h, 0], X, Z);
      set(p.shadow, "transform", floor.matrix);
      set(p.baseSide, "points", hull([...circle(floor, BASE.r), ...circle(top, BASE.r)]));
      const topSeen = view.facing([0, 1, 0], [0, BASE.h, 0]);
      p.baseTop.style.display = topSeen ? "" : "none";
      set(p.baseTop, "transform", top.matrix);
      set(this._fills.baseTop, "fill", view.shade(COLOURS.white, [0, 1, 0]));
    }

    // pole: a quad around its axis on screen
    const [x0, y0] = view.project([0, framing.poleFrom, 0]);
    const [x1, y1] = view.project([0, POLE.top, 0]);
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const w = POLE.r * (CAMERA / (CAMERA + 200)); // ~constant at this distance
    const [nx, ny] = [(-(y1 - y0) / len) * w, ((x1 - x0) / len) * w];
    set(p.pole, "points", [
      [x0 - nx, y0 - ny], [x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny],
    ].map((q) => q.map(fmt).join(",")).join(" "));
  }

  _drawHead(view) {
    const p = this._parts;
    const set = (el, name, value) => el.setAttribute(name, value);

    // head: turned on the pole by the oscillation
    const h = (this._headYaw * Math.PI) / 180;
    const [ch, sh] = [Math.cos(h), Math.sin(h)];
    const rot = ([x, y, z]) => [x * ch + z * sh, y, -x * sh + z * ch];
    const at = (z) => add(rot([0, 0, z]), [0, HEAD.y, 0]);
    const U = rot([1, 0, 0]);
    const V = [0, -1, 0];
    const forward = rot([0, 0, 1]);
    const back = [-forward[0], 0, -forward[2]];

    const drumFront = frame(view, at(HEAD.drumZ[1]), U, V);
    const drumBack = frame(view, at(HEAD.drumZ[0]), U, V);
    const houseBack = frame(view, at(HEAD.houseZ[0]), U, V);
    const houseFront = frame(view, at(HEAD.houseZ[1]), U, V);

    set(p.drumSide, "points", hull([...circle(drumFront, HEAD.drumR), ...circle(drumBack, HEAD.drumR)]));
    set(p.houseSide, "points", hull([...circle(houseFront, HEAD.houseR), ...circle(houseBack, HEAD.houseR)]));

    // the rim's ribs: lines along the drum, on the side facing the camera
    let ribs = "";
    for (const [c, s] of RIB_DIRECTIONS) {
      const normal = add(add([0, 0, 0], U, c), V, s);
      const [bx, by] = drumBack.at(HEAD.drumR * c, HEAD.drumR * s);
      if (!view.facing(normal, add(at(HEAD.drumZ[0]), normal, HEAD.drumR))) continue;
      const [fx, fy] = drumFront.at(HEAD.drumR * c, HEAD.drumR * s);
      ribs += `M${fmt(bx)} ${fmt(by)}L${fmt(fx)} ${fmt(fy)}`;
    }
    set(p.ribs, "d", ribs);

    const frontSeen = view.facing(forward, at(HEAD.drumZ[1]));
    set(p.drumBack, "transform", drumBack.matrix);
    set(p.houseBack, "transform", houseBack.matrix);
    // the face layer: the face's view, from SVG units to the element's pixels
    const fit = this._fit;
    if (fit && frontSeen) {
      const [a, b, c, d, e, f] = drumFront.m;
      const k = fit.scale;
      this._face.style.transform =
        `matrix(${k * a},${k * b},${k * c},${k * d},${k * e + fit.dx},${k * f + fit.dy})`;
    }
    this._face.style.visibility = fit && frontSeen ? "visible" : "hidden";
    p.drumBack.style.display = frontSeen ? "none" : "";
    p.houseBack.style.display = frontSeen ? "none" : "";
    set(this._fills.grille, "fill", view.shade(COLOURS.grille, forward));
    set(this._fills.drumBack, "fill", view.shade(COLOURS.white, back));
    set(this._fills.houseBack, "fill", view.shade(COLOURS.white, back));

    // back to front: seen from the front, the pole and housing are behind the
    // drum; from the back, in front of it
    // (the grille face is a layer above all of it, shown only when seen)
    const order = frontSeen
      ? ["pole", "houseSide", "houseBack", "drumSide", "ribs", "drumBack"]
      : ["drumSide", "ribs", "drumBack", "pole", "houseSide", "houseBack"];
    if (this._order !== order[0]) {
      for (const name of order) this._head.appendChild(p[name]);
      this._order = order[0];
    }
  }

  /* --- the view: drag, keys, buttons, remembered -------------------------- */

  _bind() {
    const svg = this._svg;
    svg.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      // a second press soon after a tap: a double-click, not two taps
      const second = Boolean(this._tapTimer);
      this._cancelTap();
      this._press = { x: event.clientX, y: event.clientY, view: { ...this._view }, moved: false, second };
      if (this._drag) svg.setPointerCapture?.(event.pointerId);
    });
    svg.addEventListener("pointermove", (event) => {
      const press = this._press;
      if (!press || !this._drag) return;
      const dx = event.clientX - press.x;
      const dy = event.clientY - press.y;
      if (!press.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
      press.moved = true;
      // touch turns only sideways, so the page still scrolls
      const pitch = event.pointerType === "touch" ? press.view.pitch : press.view.pitch + dy * DEGREES_PER_PIXEL;
      this._setView({ yaw: press.view.yaw + dx * DEGREES_PER_PIXEL, pitch });
    });
    const release = () => {
      const press = this._press;
      this._press = undefined;
      if (!press || press.moved || press.second || !this._onTap) return;
      // with dragging on, a double-click resets the view: wait to see it isn't one
      if (!this._drag) return this._onTap();
      this._tapTimer = setTimeout(() => {
        this._tapTimer = 0;
        this._onTap();
      }, DOUBLE_TAP_MS);
    };
    svg.addEventListener("pointerup", release);
    svg.addEventListener("pointercancel", () => (this._press = undefined));
    svg.addEventListener("dblclick", () => {
      if (!this._drag) return;
      this._cancelTap();
      this._setView({ ...DEFAULT_VIEW });
    });
    svg.addEventListener("keydown", (event) => {
      const v = this._view;
      const views = {
        ArrowLeft: { ...v, yaw: v.yaw - KEY_STEP },
        ArrowRight: { ...v, yaw: v.yaw + KEY_STEP },
        ArrowUp: { ...v, pitch: v.pitch + KEY_STEP },
        ArrowDown: { ...v, pitch: v.pitch - KEY_STEP },
        Home: { ...DEFAULT_VIEW },
      };
      if ((event.key === "Enter" || event.key === " ") && this._onTap) {
        event.preventDefault();
        this._onTap?.();
      } else if (this._drag && views[event.key]) {
        event.preventDefault();
        this._setView(views[event.key]);
      }
    });
    this._root.querySelector(".viewctl")?.addEventListener("click", (event) => {
      const action = event.target.closest("[data-view]")?.dataset.view;
      const v = this._view;
      if (action === "left") this._setView({ ...v, yaw: v.yaw - BUTTON_TURN });
      else if (action === "right") this._setView({ ...v, yaw: v.yaw + BUTTON_TURN });
      else if (action === "reset") this._setView({ ...DEFAULT_VIEW });
    });
  }

  _cancelTap() {
    clearTimeout(this._tapTimer);
    this._tapTimer = 0;
  }

  _setView({ yaw, pitch }) {
    this._view = { yaw: ((yaw % 360) + 360) % 360, pitch: clamp(pitch, PITCH_LIMITS) };
    this._requestDraw();
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = 0;
      this._saveView();
    }, SAVE_DELAY);
  }

  _loadView() {
    try {
      const saved = JSON.parse(localStorage.getItem(this._viewKey));
      if (saved && Number.isFinite(saved.yaw) && Number.isFinite(saved.pitch)) {
        return { yaw: saved.yaw, pitch: clamp(saved.pitch, PITCH_LIMITS) };
      }
    } catch {
      // nothing saved, or storage blocked: the default view
    }
    return { ...DEFAULT_VIEW };
  }

  _saveView() {
    try {
      localStorage.setItem(this._viewKey, JSON.stringify(this._view));
    } catch (err) {
      log.debug("3D view not remembered (storage unavailable)", err);
    }
  }
}
