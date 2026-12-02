/**
 * The blade shape both drawings use: one blade (centred on 0,0, reaching
 * BLADE_RADIUS up) repeated at equal angles, so they are identical by
 * construction.
 */

export const BLADE_RADIUS = 41;
const BLADE = "M0 -1 C -7 -10 -8 -27 5 -41 C 12 -28 8 -11 1 -1 Z";

/** `count` evenly spaced blades as SVG paths (scaled by `scale`). */
export function bladesMarkup(count, scale = 1) {
  const step = 360 / count;
  const paths = [];
  for (let i = 0; i < count; i++) {
    paths.push(`<path transform="rotate(${i * step}) scale(${scale})" d="${BLADE}"/>`);
  }
  return paths.join("");
}
