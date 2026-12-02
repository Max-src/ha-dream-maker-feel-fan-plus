/**
 * Captures the README's screenshots of Home Assistant's own pages for the
 * integration (docs/DOCUMENTATION_SCREENSHOTS.md): npm run docs:pages
 *
 * Unlike the card's (card-docs.cjs), these show the real integration: run it
 * against your own Home Assistant with a fan set up (DOCS_HA_URL, and
 * DOCS_HA_TOKEN: a long-lived access token). Nothing there is changed: pages
 * are opened and captured.
 *
 * What identifies the account and the fan (the entry's title, the fan's
 * cloud id and serial number, the device and config entry ids) is replaced
 * on the page before each capture, and a capture still showing any of it is
 * refused. The values themselves (speed, settings) are the fan's at that
 * moment. DOCS_FILTER keeps the images whose name contains it.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const IMAGES = path.join(root, "images", "pages");
const origin = new URL(process.env.DOCS_HA_URL || "http://127.0.0.1:8123").origin;
const DOMAIN = "dreammaker";
const PAGE_TIMEOUT = 90000;
const SETTLE = 2500; // ms for a page's cards to finish drawing
const PADDING = 16; // px around what is captured
const WIDTH = 1280; // the window: wide, for a page's columns
const HEIGHT = 3200; // tall: Home Assistant scrolls its own container, not the page

// What replaces the account's and the fan's identifiers in the images
const PLACEHOLDERS = {
  title: "Dream Maker (my account)",
  serial: "DM0000000001",
  id: "0123456789abcdef0123456789abcdef",
};

// --- What is captured -------------------------------------------------------------

/** Every image: its name, the page and what of it is captured. */
const SHOTS = [
  {
    name: "integration",
    title: "The integration's page: the account and its fans",
    url: () => `/config/integrations/integration/${DOMAIN}`,
    // the header (logo, version) down to the entries
    area: (page) => union(page, ["ha-config-integration-page .header", "ha-config-integration-page ha-config-entry-row"]),
  },
  {
    name: "device",
    title: "A fan's device page",
    url: (fan) => `/config/devices/device/${fan.id}`,
    area: async (page) => {
      // its automations, scenes and scripts are the user's, not the integration's
      await hide(page, "ha-config-device-page ha-card:has-text('Related')");
      return union(page, ["ha-device-info-card", "ha-device-entities-card"]);
    },
  },
];

/** Leave out what matches `selector` (Home Assistant fades cards in, so it is
 * removed from the layout, not just made invisible). */
async function hide(page, selector) {
  const matches = page.locator(selector);
  for (let i = 0; i < (await matches.count()); i++) {
    await matches.nth(i).evaluate((el) => el.style.setProperty("display", "none", "important"));
  }
}

/** The box around every match of the selectors, padded; in page coordinates. */
async function union(page, selectors) {
  const boxes = [];
  for (const selector of selectors) {
    const matches = page.locator(selector);
    const count = await matches.count();
    assert.ok(count, `Nothing matches ${selector}: Home Assistant's page changed, update tests/docs/ha-docs.cjs`);
    for (let i = 0; i < count; i++) {
      const box = await matches.nth(i).boundingBox();
      if (box && box.width && box.height) boxes.push(box);
    }
  }
  const scroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
  const left = Math.min(...boxes.map((b) => b.x)) - PADDING;
  const top = Math.min(...boxes.map((b) => b.y)) - PADDING;
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + PADDING;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + PADDING;
  return { x: left + scroll.x, y: top + scroll.y, width: right - left, height: bottom - top };
}

// --- The fan, and what identifies it ---------------------------------------------

/** The first fan's device, and what to replace on the pages. */
async function fanAndReplacements(page) {
  const { devices, entries } = await page.evaluate(async (domain) => {
    const hass = document.querySelector("home-assistant").hass;
    const devices = await hass.callWS({ type: "config/device_registry/list" });
    const entries = await hass.callWS({ type: "config_entries/get", domain });
    return { devices: devices.filter((d) => d.identifiers.some(([d0]) => d0 === domain)), entries };
  }, DOMAIN);
  assert.ok(devices.length, "No Dream Maker fan in this Home Assistant: set up the integration first");
  // longest first, so that a value inside another is replaced with the longer one
  const replacements = [];
  for (const entry of entries) replacements.push([entry.title, PLACEHOLDERS.title], [entry.entry_id, PLACEHOLDERS.id]);
  for (const device of devices) {
    const [, cloudId] = device.identifiers.find(([d0]) => d0 === DOMAIN);
    replacements.push([device.id, PLACEHOLDERS.id], [cloudId, PLACEHOLDERS.id]);
    if (device.serial_number) replacements.push([device.serial_number, PLACEHOLDERS.serial]);
  }
  replacements.sort(([a], [b]) => b.length - a.length);
  return { fan: devices[0], replacements: replacements.filter(([from]) => from && from.length >= 4) };
}

/** Replace `replacements` everywhere on the page (text, fields, links, titles);
 * the ones still found after (none, normally). */
function redact(page, replacements) {
  return page.evaluate((replacements) => {
    const swap = (text) => replacements.reduce((t, [from, to]) => t.split(from).join(to), text);
    const visit = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = swap(node.nodeValue);
        if (text !== node.nodeValue) node.nodeValue = text;
      }
      for (const el of root.querySelectorAll("*")) {
        for (const name of ["href", "title", "aria-label", "value"]) {
          const value = el.getAttribute(name);
          if (value && swap(value) !== value) el.setAttribute(name, swap(value));
        }
        if (typeof el.value === "string" && swap(el.value) !== el.value) el.value = swap(el.value);
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(document);
    // what is left: in the text of the whole page, through its shadow roots
    const texts = [];
    const collect = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node.nodeValue);
      for (const el of root.querySelectorAll("*")) {
        if (typeof el.value === "string") texts.push(el.value);
        if (el.shadowRoot) collect(el.shadowRoot);
      }
    };
    collect(document);
    const all = texts.join("\n");
    // a placeholder may contain what it replaced (the title): only look outside them
    const shown = replacements.reduce((t, [, to]) => t.split(to).join(""), all);
    return replacements.map(([from]) => from).filter((from) => shown.includes(from));
  }, replacements);
}

// --- Capturing ------------------------------------------------------------------------

function storageState(token) {
  const tokens = {
    access_token: token,
    token_type: "Bearer",
    expires_in: 10 * 365 * 24 * 3600,
    hassUrl: origin,
    clientId: `${origin}/`,
    expires: Date.now() + 10 * 365 * 24 * 3600 * 1000,
  };
  const localStorage = {
    hassTokens: JSON.stringify(tokens),
    // Home Assistant's default theme, light, whatever the user's profile says
    selectedTheme: JSON.stringify({ theme: "default", dark: false }),
  };
  return {
    cookies: [],
    origins: [{ origin, localStorage: Object.entries(localStorage).map(([name, value]) => ({ name, value })) }],
  };
}

async function open(browser, token, url) {
  const context = await browser.newContext({
    storageState: storageState(token),
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 2,
    locale: "en-GB",
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(PAGE_TIMEOUT);
  await page.goto(origin + url);
  await page.waitForFunction(() => document.querySelector("home-assistant")?.hass?.connected);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE);
  return { context, page };
}

async function main() {
  const token = process.env.DOCS_HA_TOKEN;
  assert.ok(token, "Set DOCS_HA_URL and DOCS_HA_TOKEN (a long-lived access token) of a Home Assistant with a fan");
  const filter = process.env.DOCS_FILTER;
  const shots = SHOTS.filter((shot) => !filter || shot.name.includes(filter));
  assert.ok(shots.length, "No image matches DOCS_FILTER");
  fs.mkdirSync(IMAGES, { recursive: true });

  const browser = await chromium.launch({ args: ["--force-color-profile=srgb", "--font-render-hinting=none"] });
  const failed = [];
  try {
    const first = await open(browser, token, "/config/integrations/dashboard");
    const { fan, replacements } = await fanAndReplacements(first.page);
    await first.context.close();
    for (const shot of shots) {
      const file = path.join(IMAGES, `${shot.name}.png`);
      console.log(`${path.relative(root, file)}: ${shot.title}`);
      const { context, page } = await open(browser, token, shot.url(fan));
      try {
        const clip = await shot.area(page);
        const left = await redact(page, replacements);
        assert.equal(left.length, 0, "The account's or fan's identifiers are still shown: not captured");
        await page.screenshot({ path: file, clip, type: "png" });
      } catch (error) {
        console.warn(`  not captured: ${error.message.split("\n")[0]}`);
        failed.push(shot.name);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`\nHome Assistant pages: ${shots.length - failed.length} captured${failed.length ? `, failed: ${failed.join(", ")}` : ""}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
