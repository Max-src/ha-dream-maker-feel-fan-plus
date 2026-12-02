/**
 * Dashboard card tests: the card in a real browser (Chromium, through
 * Playwright) against a mock Home Assistant (harness.html).
 *
 *   npm test                 run them
 *   SCREENSHOTS=1 npm test   also save a screenshot of each rendering (tests/frontend/out/)
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(__dirname, "out");
const TYPES = { ".html": "text/html", ".js": "text/javascript" };
let server;
let browser;
let base;

before(async () => {
  server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}/tests/frontend/harness.html`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

/** A fresh page with the harness loaded; collects console errors and page errors. */
async function openPage() {
  const page = await browser.newPage({ viewport: { width: 920, height: 1400 } });
  const errors = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.ready);
  return { page, errors };
}

async function screenshot(page, name) {
  if (!process.env.SCREENSHOTS) return;
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

const RENDERINGS = {
  "2d-defaults": {},
  "3d-stand": { visual: "3d", show_view_controls: true },
  "3d-head": { visual: "3d", show_stand: false, slider_style: "dial", button_style: "outline" },
  "bar-segmented": { slider_style: "bar", button_style: "segmented", button_content: "text" },
  "steps-icons": { slider_style: "steps", button_style: "icon" },
  "flat-no-drawing": { show_visual: false, button_style: "flat" },
};

for (const [name, config] of Object.entries(RENDERINGS)) {
  test(`renders ${name} without errors`, async () => {
    const { page, errors } = await openPage();
    const rows = await page.evaluate((c) => {
      const card = window.mountCard(c);
      return [...card.shadowRoot.querySelectorAll("[data-row]")].filter((r) => !r.hidden).map((r) => r.dataset.row);
    }, config);
    await page.waitForTimeout(150);
    await screenshot(page, name);
    assert.deepEqual(errors, []);
    assert.deepEqual(rows, ["speed", "mode", "oscillation", "timer", "settings"]);
    await page.close();
  });
}

test("buttons send the matching service calls", async () => {
  const { page } = await openPage();
  const calls = await page.evaluate(() => {
    const root = window.mountCard().shadowRoot;
    const click = (selector) => root.querySelector(selector).click();
    click('button[data-action="mode"][data-value="Smart"]');
    click('button[data-action="angle"][data-value="140°"]');
    click('button[data-action="oscillation"]');
    click('button[data-action="timer"][data-value="120"]');
    click('button[data-action="setting"][data-value="sound"]');
    return window.calls;
  });
  assert.deepEqual(calls, [
    ["fan", "set_preset_mode", { entity_id: "fan.dream_maker_feel_fan_plus", preset_mode: "Smart" }],
    ["select", "select_option", { entity_id: "select.fan_sweep_angle", option: "140°" }],
    ["switch", "turn_off", { entity_id: "switch.fan_oscillation" }],
    ["number", "set_value", { entity_id: "number.fan_auto_off_timer", value: 120 }],
    ["switch", "turn_on", { entity_id: "switch.fan_beep_sound" }],
  ]);
  await page.close();
});

test("rotate buttons show while oscillation is off", async () => {
  const { page } = await openPage();
  const actions = await page.evaluate(() => {
    const root = window.mountCard({}, { "switch.fan_oscillation": { state: "off" } }).shadowRoot;
    return [...root.querySelectorAll('[data-host="oscillation"] button')].map(
      (b) => `${b.dataset.action}:${b.dataset.value}`,
    );
  });
  assert.deepEqual(actions, ["oscillation:", "rotate:left", "rotate:right"]);
  await page.close();
});

test("speed can be set while the fan is off, not in Smart mode", async () => {
  const { page } = await openPage();
  const result = await page.evaluate(() => {
    const off = window.mountCard({}, { [window.FAN]: { state: "off" } });
    const smart = window.mountCard({}, { [window.FAN]: { attributes: { preset_mode: "Smart" } } });
    const slider = (card) => card.shadowRoot.querySelector("[data-slider]");
    return { off: slider(off).disabled, smart: slider(smart).disabled };
  });
  assert.deepEqual(result, { off: false, smart: true });
  await page.close();
});

test("a readout value shows its hidden section, and hides it again", async () => {
  const { page } = await openPage();
  const states = await page.evaluate(() => {
    const root = window.mountCard({ show_mode: false }).shadowRoot;
    const hidden = () => root.querySelector('[data-row="mode"]').hidden;
    const value = root.querySelector('button[data-action="reveal"][data-value="mode"]');
    const seen = [hidden()];
    value.click();
    seen.push(hidden());
    value.click();
    seen.push(hidden());
    return seen;
  });
  assert.deepEqual(states, [true, false, true]);
  await page.close();
});

test("readout shows only the chosen values, as text when tapping is off", async () => {
  const { page } = await openPage();
  const stats = await page.evaluate(() => {
    const root = window.mountCard({ readout_items: ["timer", "speed"], readout_opens_controls: false }).shadowRoot;
    return [...root.querySelectorAll(".stat")].map((s) => `${s.tagName}:${s.querySelector(".k").textContent}`);
  });
  assert.deepEqual(stats, ["DIV:Speed", "DIV:Auto-off"]);
  await page.close();
});

test("a timer counting down reads as time left", async () => {
  const { page } = await openPage();
  const result = await page.evaluate(() => {
    const root = window.mountCard({}, { "number.fan_auto_off_timer": { state: "72" } }).shadowRoot;
    return [root.querySelector(".timer-state").textContent, root.querySelectorAll('[data-host="timer"] .sel').length];
  });
  assert.deepEqual(result, ["1 h 12 min left", 0]);
  await page.close();
});

test("the card only redraws when one of its entities changes", async () => {
  const { page } = await openPage();
  const redraws = await page.evaluate(() => {
    const card = window.mountCard();
    let count = 0;
    const original = card._update.bind(card);
    card._update = (fan) => {
      count++;
      original(fan);
    };
    const hass = card._hass;
    card.hass = { ...hass, states: { ...hass.states, "light.kitchen": { state: "on", attributes: {} } } };
    const unchanged = count;
    window.updateCard(card, { [window.FAN]: { attributes: { percentage: 80 } } });
    return [unchanged, count];
  });
  assert.deepEqual(redraws, [0, 1]);
  await page.close();
});

test("editor saves only changed options, and gives a 3D card its own view", async () => {
  const { page } = await openPage();
  const saved = await page.evaluate(async () => {
    const { saved } = window.mountEditor({ visual: "3d", slider_style: "slider" });
    await new Promise((r) => setTimeout(r, 50));
    return saved.at(-1);
  });
  assert.equal(saved.visual, "3d");
  assert.equal(saved.slider_style, undefined, "a default is not written");
  assert.match(saved.view_id, /^[a-z0-9]+$/);
  await page.close();
});

test("while off, the card shows the speed the fan will run at", async () => {
  const { page } = await openPage();
  const shown = await page.evaluate(() => {
    const root = window.mountCard({}, {
      [window.FAN]: { state: "off", attributes: { percentage: 0, saved_percentage: 40 } },
    }).shadowRoot;
    return [root.querySelector('[data-stat="speed"]').textContent, root.querySelector("[data-slider]").value];
  });
  assert.deepEqual(shown, ["40%", "40"]);
  await page.close();
});

test("the settings gear shows the hidden settings section", async () => {
  const { page } = await openPage();
  const states = await page.evaluate(() => {
    const root = window.mountCard({ show_settings: false }).shadowRoot;
    const hidden = () => root.querySelector('[data-row="settings"]').hidden;
    const before = hidden();
    root.querySelector('button[data-action="reveal"][data-value="settings"]').click();
    return [before, hidden(), Boolean(root.querySelector('[data-stat="settings"] ha-icon'))];
  });
  assert.deepEqual(states, [true, false, true]);
  await page.close();
});

test("3D: the grille face sits on the drum, turn buttons under the drawing", async () => {
  const { page } = await openPage();
  for (const [yaw, pitch] of [[-28, 12], [40, 25], [0, 0]]) {
    const r = await page.evaluate(async ([yaw, pitch]) => {
      localStorage.setItem("dreammaker_3d_view:test", JSON.stringify({ yaw, pitch }));
      const card = window.mountCard({
        visual: "3d", view_id: "test", show_view_controls: true,
      }, { "switch.fan_oscillation": { state: "off" } });
      await new Promise((ok) => setTimeout(ok, 150));
      const root = card.shadowRoot;
      const face = root.querySelector(".face .grille").getBoundingClientRect();
      const drum = root.querySelector('[data-part="drumSide"]').getBoundingClientRect();
      const svg = root.querySelector(".v3d svg").getBoundingClientRect();
      const buttons = root.querySelector(".viewctl").getBoundingClientRect();
      card.remove();
      return { face, drum, svgBottom: svg.bottom, buttonsTop: buttons.top };
    }, [yaw, pitch]);
    // the face (the drum's front) is centred inside the drum's outline; a transformed
    // element's box is its transformed square's, so only its centre is compared
    const cx = (r.face.left + r.face.right) / 2;
    const cy = (r.face.top + r.face.bottom) / 2;
    assert.ok(cx > r.drum.left && cx < r.drum.right, `x at ${yaw},${pitch}`);
    assert.ok(cy > r.drum.top && cy < r.drum.bottom, `y at ${yaw},${pitch}`);
    assert.ok(r.face.width < r.drum.width * 1.2, `size at ${yaw},${pitch}`);
    assert.ok(r.buttonsTop >= r.svgBottom, "turn buttons below the fan");
  }
  await page.close();
});
