/**
 * Draws the integration's icon (custom_components/dreammaker/brand/): the
 * card's own fan (its blades, fan-blades.js) in a ring, on a transparent
 * background, at 256 and 512 px as Home Assistant's brand images want.
 * Home Assistant shows it on the integration's pages. Our own drawing, not a
 * manufacturer's logo.  npm run brand:icon
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const OUT = path.join(root, "custom_components", "dreammaker", "brand");
const BLUE = "#0398d0";

async function main() {
  const { bladesMarkup } = await import("../custom_components/dreammaker/www/fan-blades.js");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="46" fill="#f2f6f8" stroke="${BLUE}" stroke-width="5"/>
    <g transform="translate(50 50)" fill="${BLUE}">${bladesMarkup(3, 0.98)}</g>
    <circle cx="50" cy="50" r="8" fill="${BLUE}"/>
    <circle cx="50" cy="50" r="3.2" fill="#fff"/>
  </svg>`;
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [name, size] of [["icon.png", 256], ["icon@2x.png", 512]]) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
      await page.screenshot({ path: path.join(OUT, name), omitBackground: true });
      await page.close();
      console.log(`written: ${path.relative(root, path.join(OUT, name))}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
