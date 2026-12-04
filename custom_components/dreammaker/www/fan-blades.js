/**
 * The blade styles both drawings use, so the 2D and 3D fans of a style are
 * identical by construction. A style is a list of parts, each one shape
 * (centred on 0,0, pointing up, within BLADE_RADIUS) repeated `count` times
 * at equal angles.
 */

export const BLADE_RADIUS = 41;

// a ring between two radii (drawn even-odd, so its middle stays open)
const ring = (outer, inner) =>
  `M0 -${outer}A${outer} ${outer} 0 1 1 0 ${outer}A${outer} ${outer} 0 1 1 0 -${outer}Z` +
  `M0 -${inner}A${inner} ${inner} 0 1 1 0 ${inner}A${inner} ${inner} 0 1 1 0 -${inner}Z`;

/** A point `r` from the centre, `deg` degrees clockwise from straight up. */
const at = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};

/**
 * A blade from radius `from` to `to`, its edges at the angles `root` [left,
 * right] at the hub and `tip` at the end (wider or turned there: a flare, a
 * sweep), its tip an arc with corners rounded by `round`.
 */
function paddle({ from, to, root, tip, round = 0 }) {
  const end = to - round;
  const edge = (side, r) => root[side] + ((tip[side] - root[side]) * (r - from)) / (to - from);
  const turn = (round / to) * (180 / Math.PI); // the corner's length, as an angle at the tip
  const steps = [0.25, 0.5, 0.75, 1].map((f) => from + (end - from) * f);
  let d = `M${at(from, root[0])}`;
  for (const r of steps) d += `L${at(r, edge(0, r))}`;
  d += `Q${at(to, tip[0])} ${at(to, tip[0] + turn)}`;
  d += `A${to} ${to} 0 0 1 ${at(to, tip[1] - turn)}`;
  d += `Q${at(to, tip[1])} ${at(end, edge(1, end))}`;
  for (const r of steps.reverse().slice(1)) d += `L${at(r, edge(1, r))}`;
  return `${d}L${at(from, root[1])}Z`;
}

export const BLADES = Object.freeze({
  // broad blades flaring to a rounded square tip, swept to one side
  flared: [{ count: 7, d: paddle({ from: 6, to: 41, root: [-16, 12], tip: [-10, 25], round: 4 }) }],
  // swept blades inside a ring, short flared paddles outside it
  double: [
    { count: 7, d: paddle({ from: 6, to: 27, root: [-16, 20], tip: [-4, 37] }) },
    { count: 1, d: ring(29, 26.5) },
    { count: 7, d: paddle({ from: 28, to: 41, root: [-9, 12], tip: [-13, 20], round: 3 }) },
  ],
  wide: [{ count: 5, d: "M0 -5 C -10 -9 -20 -20 -19 -33 C -12 -42 4 -44 13 -39 C 12 -25 7 -12 3 -5 Z" }],
  slim: [{ count: 3, d: "M-2.5 -4 C -6 -16 -7 -31 -4 -38 C -2 -42 3 -42 5 -38 C 7 -31 5 -16 2.5 -4 Z" }],
  turbine: [{ count: 9, d: "M-0.5 -6 C -9 -15 -12 -29 -6 -41 C -1 -32 2 -18 1.8 -6 Z" }],
});

/** A style's blades as SVG paths (scaled by `scale`); an unknown style draws the first. */
export function bladesMarkup(style, scale = 1) {
  const parts = BLADES[style] ?? Object.values(BLADES)[0];
  const paths = [];
  for (const { count, d } of parts) {
    for (let i = 0; i < count; i++) {
      paths.push(`<path fill-rule="evenodd" transform="rotate(${(i * 360) / count}) scale(${scale})" d="${d}"/>`);
    }
  }
  return paths.join("");
}
