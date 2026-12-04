/**
 * The 2D fan: the flat fan icon, given real depth. The head is a stack of
 * layers along the depth axis (CSS 3D): the motor housing at the back, the
 * rim as a ring of thin walls, the blades set back inside it, the grille ring
 * and the hub in front. Facing you it is the familiar flat icon; when the
 * head turns while oscillating (rotateY, as wide as the fan's sweep), the
 * layers separate in perspective and the rim shows its thickness.
 *
 * Pure CSS animation of HTML layers (the head's turn, the blades' spin), which
 * the browser runs on its compositor thread: smooth even while the page is
 * busy, and nothing runs in JavaScript per frame.
 * Same interface as the 3D fan (fan-visual-3d.js): update(state),
 * setActive(bool), destroy().
 */
import { bladesMarkup } from "./fan-blades.js";
import { motion } from "./fan-model.js";

// Beyond this the head would be seen almost edge-on.
const MAX_SWING = 65;
// Depth (px) of the parts, from the grille (0) back
const RIM = { depth: 18, layers: 9 };
const BLADES_Z = -9;
const HOUSING = { from: -22, to: -40, layers: 6 };
const HUB_Z = 3;

const layer = (z, cls, inner = "") => `<div class="layer ${cls}" style="--z:${z}px">${inner}</div>`;

function headMarkup(blades) {
  const parts = [];
  // the motor housing: a short cylinder behind the drum (back cap last = furthest)
  for (let i = 0; i < HOUSING.layers; i++) {
    const z = HOUSING.from + ((HOUSING.to - HOUSING.from) * i) / (HOUSING.layers - 1);
    parts.push(layer(z.toFixed(1), i === HOUSING.layers - 1 ? "housing cap" : "housing"));
  }
  // the drum's back, then its rim as rings from back to front
  parts.push(layer(-RIM.depth, "back"));
  for (let i = 0; i < RIM.layers; i++) {
    const z = -RIM.depth + (RIM.depth * i) / (RIM.layers - 1);
    parts.push(layer(z.toFixed(1), i === RIM.layers - 1 ? "rim front" : "rim"));
  }
  parts.push(layer(BLADES_Z, "blades-layer", `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g class="blades" fill="var(--dm-accent)"><g transform="translate(50 50)">${bladesMarkup(blades)}</g></g>
    </svg>`));
  parts.push(layer(HUB_Z, "hub-layer", `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="7.5" fill="var(--dm-accent)"/>
      <circle cx="50" cy="50" r="3" fill="#fff" opacity=".9"/>
    </svg>`));
  return parts.join("");
}

export const fan2dStyles = `
  .v2d { position:relative; width:150px; height:150px; perspective:600px;
    display:flex; align-items:center; justify-content:center; }
  .v2d::before { content:""; position:absolute; inset:0; border-radius:50%;
    background:radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--dm-accent) 16%, transparent), transparent 70%); }
  .v2d .head { position:relative; width:100%; height:100%; transform-style:preserve-3d; }
  .v2d .head.osc { animation:dm-head var(--dm-swing-time, 10s) ease-in-out infinite; will-change:transform; }
  @keyframes dm-head {
    0%, 100% { transform:rotateY(calc(var(--dm-swing, 40deg) * -1)); }
    50% { transform:rotateY(var(--dm-swing, 40deg)); }
  }
  .v2d .layer { position:absolute; border-radius:50%; box-sizing:border-box; transform:translateZ(var(--z));
    backface-visibility:visible; }
  .v2d .rim { inset:3px; border:2.5px solid color-mix(in srgb, var(--primary-text-color) 16%, var(--card-background-color, #fff)); }
  .v2d .rim.front { border-color:var(--divider-color, #d4d4d4); border-width:3px; }
  .v2d .back { inset:5px; background:color-mix(in srgb, var(--primary-text-color) 6%, var(--card-background-color, #fff)); }
  .v2d .housing { inset:52px; background:color-mix(in srgb, var(--primary-text-color) 14%, var(--card-background-color, #fff)); }
  .v2d .housing.cap { background:color-mix(in srgb, var(--primary-text-color) 24%, var(--card-background-color, #fff)); }
  .v2d .blades-layer, .v2d .hub-layer { inset:0; }
  .v2d svg { width:100%; height:100%; display:block; }
  /* the blades' layer spins (keeping its depth): an HTML layer, so composited */
  .v2d .blades-layer { animation:dm-spin 2s linear infinite paused; will-change:transform; }
  .v2d .blades-layer.spin { animation-play-state:running; }
  .v2d.off { opacity:.6; }
  .v2d.paused .head, .v2d.paused .blades-layer { animation-play-state:paused; }
  .v2d .badge { position:absolute; bottom:2px; left:50%; transform:translateX(-50%);
    font-size:.72rem; font-weight:600; letter-spacing:.04em; color:var(--secondary-text-color); }
  @keyframes dm-spin {
    from { transform:translateZ(var(--z)) rotate(0deg); }
    to { transform:translateZ(var(--z)) rotate(360deg); }
  }
`;

export class Fan2D {
  /** options: blades (a style of fan-blades.js). */
  constructor(container, { blades } = {}) {
    container.innerHTML = `
      <div class="v2d">
        <div class="head">${headMarkup(blades)}</div>
        <span class="badge"></span>
      </div>`;
    this._root = container.firstElementChild;
    this._head = this._root.querySelector(".head");
    this._blades = this._root.querySelector(".blades-layer");
    this._badge = this._root.querySelector(".badge");
  }

  update({ on, percentage, oscillating, angle, animate, onLabel, offLabel }) {
    this._root.classList.toggle("off", !on);
    this._badge.textContent = on ? onLabel : offLabel;
    this._blades.classList.toggle("spin", on && animate);
    this._blades.style.animationDuration = `${motion.spinSeconds(percentage)}s`;
    this._head.classList.toggle("osc", on && oscillating && animate);
    this._head.style.setProperty("--dm-swing", `${Math.min(MAX_SWING, motion.swingDegrees(angle))}deg`);
    this._head.style.setProperty("--dm-swing-time", `${motion.swingSeconds(angle)}s`);
  }

  /** Pause the animations while the card is off screen. */
  setActive(active) {
    this._root.classList.toggle("paused", !active);
  }

  destroy() {}
}
