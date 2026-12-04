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
  "3d-head": { visual: "3d_head", slider_style: "dial", button_style: "outline" },
  "bar-segmented": { slider_style: "bar", button_style: "segmented", button_content: "text" },
  "steps-icons": { slider_style: "steps", button_style: "icon" },
  "outline-no-drawing": { visual: "none", button_style: "outline" },
  "modern-pill-gradient": { button_style: "modern", quick_buttons: ["power", "oscillate"], quick_button_style: "pill" },
  "gradient-text": { button_style: "gradient", button_content: "text" },
  "pill-bar": { button_style: "pill", slider_style: "bar" },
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

test("editor saves only changed options, and gives a card switched to 3D its own view", async () => {
  const { page } = await openPage();
  const saved = await page.evaluate(async () => {
    const { editor, saved } = window.mountEditor({ slider_style: "slider", visual: "2d" });
    await new Promise((r) => setTimeout(r, 50));
    const value = { type: "custom:dream-maker-fan-card", entity: window.FAN, slider_style: "slider", visual: "3d" };
    editor.querySelector("ha-form").dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
    return saved.at(-1);
  });
  assert.equal(saved.visual, "3d");
  assert.equal(saved.slider_style, undefined, "a default is not written");
  assert.match(saved.view_id, /^[a-z0-9]+$/);
  await page.close();
});

test("editor: opening a 3D card without a view id changes nothing", async () => {
  const { page } = await openPage();
  const saved = await page.evaluate(async () => {
    const { saved } = window.mountEditor({ visual: "3d" });
    await new Promise((r) => setTimeout(r, 50));
    return saved;
  });
  assert.deepEqual(saved, []);
  await page.close();
});

/** A pointer event a test sends (bubbles out of the shadow root, like a real one). */
const POINTER = { bubbles: true, composed: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true };

test("bar: a cancelled drag (a phone scroll) sends nothing and goes back", async () => {
  const { page } = await openPage();
  const result = await page.evaluate((POINTER) => {
    const root = window.mountCard({ slider_style: "bar" }).shadowRoot;
    const bar = root.querySelector('[data-slider="bar"]');
    const rect = bar.getBoundingClientRect();
    const at = (share) => ({ ...POINTER, clientX: rect.left + rect.width * share, clientY: rect.top + 5 });
    window.calls.length = 0;
    bar.dispatchEvent(new PointerEvent("pointerdown", at(0.2)));
    const during = root.querySelector(".pct").textContent;
    bar.dispatchEvent(new PointerEvent("pointercancel", at(0.2)));
    return { calls: window.calls.length, during, value: bar.dataset.value, pct: root.querySelector(".pct").textContent, sliding: "sliding" in bar.dataset };
  }, POINTER);
  assert.notEqual(result.during, "62%");
  assert.deepEqual({ ...result, during: undefined }, { calls: 0, during: undefined, value: "62", pct: "62%", sliding: false });
  await page.close();
});

test("slider: a drag back to its start still follows the fan afterwards", async () => {
  const { page } = await openPage();
  const result = await page.evaluate((POINTER) => {
    const card = window.mountCard();
    const range = card.shadowRoot.querySelector('[data-slider="range"]');
    window.calls.length = 0;
    range.dispatchEvent(new PointerEvent("pointerdown", POINTER));
    for (const v of [80, 62]) {
      range.value = v;
      range.dispatchEvent(new Event("input", { bubbles: true }));
    }
    range.dispatchEvent(new PointerEvent("pointerup", POINTER)); // no change: it ended where it started
    window.updateCard(card, { [window.FAN]: { attributes: { percentage: 30 } } });
    return { calls: window.calls.length, value: range.value, pct: card.shadowRoot.querySelector(".pct").textContent };
  }, POINTER);
  assert.deepEqual(result, { calls: 0, value: "30", pct: "30%" });
  await page.close();
});

test("3D: a double-click resets the view without tapping, a single tap toggles power", async () => {
  const { page } = await openPage();
  const box = await page.evaluate(() => {
    const card = window.mountCard({ visual: "3d" });
    window.calls.length = 0;
    const r = card.shadowRoot.querySelector(".v3d svg").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.dblclick(box.x, box.y);
  await page.waitForTimeout(450);
  const afterDouble = await page.evaluate(() => window.calls.length);
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(450);
  const afterSingle = await page.evaluate(() => window.calls.map(([d, s]) => `${d}.${s}`));
  assert.equal(afterDouble, 0);
  assert.deepEqual(afterSingle, ["fan.turn_off"]);
  await page.close();
});

test("3D: a fan that disappears stops its drawing", async () => {
  const { page } = await openPage();
  const result = await page.evaluate(() => {
    const card = window.mountCard({ visual: "3d" });
    const visual = card._visual;
    let destroyed = false;
    const destroy = visual.destroy.bind(visual);
    visual.destroy = () => {
      destroyed = true;
      destroy();
    };
    const hass = card._hass;
    const { [window.FAN]: gone, ...states } = hass.states;
    card.hass = { ...hass, states };
    card._redraw(); // e.g. the reduced-motion setting changed: nothing to rebuild
    const root = card.shadowRoot;
    return {
      gone: Boolean(gone), destroyed, visual: card._visual, raf: visual._raf,
      alert: Boolean(root.querySelector("ha-alert")), rows: root.querySelectorAll("[data-row]").length,
    };
  });
  assert.deepEqual(result, { gone: true, destroyed: true, visual: undefined, raf: 0, alert: true, rows: 0 });
  await page.close();
});

test("readout: a value whose section has nothing to show doesn't open it", async () => {
  const { page } = await openPage();
  const result = await page.evaluate(() => {
    const root = window.mountCard({ show_timer: false }, { "number.fan_auto_off_timer": { state: "unavailable" } }).shadowRoot;
    const value = root.querySelector('button[data-action="reveal"][data-value="timer"]');
    value.click();
    const mode = root.querySelector('button[data-action="reveal"][data-value="mode"]');
    return {
      expanded: value.getAttribute("aria-expanded"),
      hidden: root.querySelector('[data-row="timer"]').hidden,
      controls: root.getElementById(mode.getAttribute("aria-controls"))?.dataset.row,
      fault: root.querySelector(".fault").getAttribute("role"),
    };
  });
  assert.deepEqual(result, { expanded: "false", hidden: true, controls: "mode", fault: "alert" });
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

test("quick buttons are on by default, can be removed, and act on the fan at once", async () => {
  const { page } = await openPage();
  const result = await page.evaluate(() => {
    const byDefault = window.mountCard({}).shadowRoot.querySelectorAll(".quick .quick-btns button").length;
    const removed = window.mountCard({ quick_buttons: [] }).shadowRoot.querySelectorAll(".quick").length;
    const root = window.mountCard({ quick_buttons: ["oscillate", "power", "next_mode"] }).shadowRoot;
    const button = (key) => root.querySelector(`button[data-action="${key}"]`);
    const pressed = ["power", "oscillate"].map((key) => button(key).getAttribute("aria-pressed"));
    window.calls.length = 0;
    for (const key of ["power", "next_mode", "oscillate"]) button(key).click();
    const order = [...root.querySelectorAll(".quick button")].map((b) => b.dataset.action === "reveal" ? b.dataset.value : b.dataset.action);
    // the quick buttons' style (filled by default); the control rows follow it unless set
    const styleOf = (config, where) => window.mountCard(config).shadowRoot.querySelector(`${where} .dm-btns`).className;
    const styles = [
      styleOf({ quick_buttons: ["power"], button_style: "outline" }, ".quick-btns"),
      styleOf({ quick_buttons: ["power"], quick_button_style: "icon" }, ".quick-btns"),
      styleOf({ quick_buttons: ["power"], quick_button_style: "pill" }, '[data-row="mode"]'),
      styleOf({ quick_buttons: ["power"], quick_button_style: "pill", button_style: "outline" }, '[data-row="mode"]'),
      styleOf({ quick_buttons: ["power"], quick_button_style: "auto", button_style: "modern" }, ".quick-btns"),
    ];
    return { byDefault, removed, order, styles, pressed, calls: window.calls.map(([d, s, data]) => `${d}.${s}:${data.preset_mode ?? data.entity_id}`) };
  });
  assert.deepEqual(result, {
    byDefault: 3,
    removed: 0,
    order: ["power", "next_mode", "oscillate", "settings"], // the gear ends the row
    styles: [
      "dm-btns s-filled c-icon",
      "dm-btns s-icon c-icon",
      "dm-btns s-pill c-icon_text",
      "dm-btns s-outline c-icon_text",
      "dm-btns s-modern c-icon", // older cards: auto followed the control rows
    ],
    pressed: ["true", "true"],
    calls: ["fan.turn_off:fan.dream_maker_feel_fan_plus", "fan.set_preset_mode:Smart", "switch.turn_off:switch.fan_oscillation"],
  });
  await page.close();
});

test("3D: the face stays on the drum inside a zoomed dialog", async () => {
  const { page } = await openPage();
  const transforms = await page.evaluate(async () => {
    const face = async (zoom) => {
      const card = window.mountCard({ visual: "3d", layout: "side" });
      // measured while zoomed (a dialog's opening animation), then the zoom ends
      card.style.cssText = `display:block; transform:scale(${zoom}); transform-origin:0 0`;
      await new Promise((ok) => setTimeout(ok, 150));
      card.style.transform = "";
      await new Promise((ok) => setTimeout(ok, 50));
      const transform = card.shadowRoot.querySelector(".face").style.transform;
      card.remove();
      return transform;
    };
    return [await face(1), await face(0.8)];
  });
  // the head sweeps between the two captures: compare within a pixel (zoom alone was 20 % off)
  const [plain, zoomed] = transforms.map((m) => m.match(/-?[\d.]+/g).map(Number));
  assert.ok(zoomed.every((v, i) => Math.abs(v - plain[i]) < (i < 4 ? 0.01 : 1)), `${transforms}`);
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

test("blade styles: the same blades in 2D and 3D", async () => {
  const { page, errors } = await openPage();
  const blades = await page.evaluate(async () => {
    const out = {};
    for (const style of ["flared", "double", "wide", "slim", "turbine", "nonsense"]) {
      for (const visual of ["2d", "3d"]) {
        const card = window.mountCard({ visual, blade_style: style });
        await new Promise((ok) => setTimeout(ok, 50));
        // the shapes, without the drawing's own scale
        out[`${style}-${visual}`] = [...card.shadowRoot.querySelectorAll(".blades path")]
          .map((p) => `${p.getAttribute("transform").replace(/ scale\(.*\)/, "")} ${p.getAttribute("d")}`);
        card.remove();
      }
    }
    return out;
  });
  for (const [style, n] of [["flared", 7], ["double", 15], ["wide", 5], ["slim", 3], ["turbine", 9]]) {
    assert.equal(blades[`${style}-2d`].length, n, style);
    assert.deepEqual(blades[`${style}-2d`], blades[`${style}-3d`], style);
  }
  assert.deepEqual(blades["nonsense-2d"], blades["flared-2d"], "an unknown style falls back to flared");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the drawing: older cards' show_visual and show_stand still apply", async () => {
  const { page } = await openPage();
  const r = await page.evaluate(async () => {
    const drawn = (config) => {
      const card = window.mountCard(config);
      const root = card.shadowRoot;
      const out = root.querySelector(".v3d") ? (root.querySelector('[data-part="baseTop"]') ? "3d" : "3d_head")
        : root.querySelector(".v2d") ? "2d" : "none";
      card.remove();
      return out;
    };
    // the editor shows an older card's drawing as the one choice, and saves it so
    const { editor, saved } = window.mountEditor({ visual: "3d", show_stand: false, show_visual: true });
    await new Promise((ok) => setTimeout(ok, 50));
    const form = editor.querySelector("ha-form");
    const value = { ...form.data, slider_style: "bar" };
    form.dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
    return {
      none: drawn({ visual: "none" }),
      oldNone: drawn({ show_visual: false }),
      head: drawn({ visual: "3d_head" }),
      oldHead: drawn({ visual: "3d", show_stand: false }),
      stand: drawn({ visual: "3d" }),
      saved: saved.at(-1),
    };
  });
  assert.equal(r.none, "none");
  assert.equal(r.oldNone, "none");
  assert.equal(r.head, "3d_head");
  assert.equal(r.oldHead, "3d_head");
  assert.equal(r.stand, "3d");
  assert.equal(r.saved?.show_stand, undefined, "the editor drops the old switches");
  assert.equal(r.saved?.visual, undefined, "the 3D head is the default: not written");
  await page.close();
});

test("a new card: the 3D head with quick buttons, and its own view id", async () => {
  const { page } = await openPage();
  const r = await page.evaluate(() => {
    const Card = customElements.get("dream-maker-fan-card");
    const stubs = [Card.getStubConfig(window.makeHass()), Card.getStubConfig(window.makeHass())];
    const root = window.mountCard({}).shadowRoot;
    return {
      stubs,
      head: Boolean(root.querySelector(".v3d")) && !root.querySelector('[data-part="baseTop"]'),
      side: Boolean(root.querySelector(".layout-side")),
      quick: root.querySelectorAll(".quick-btns button").length,
    };
  });
  for (const stub of r.stubs) assert.match(stub.view_id, /^[a-z0-9]+$/);
  assert.notEqual(r.stubs[0].view_id, r.stubs[1].view_id, "each new card its own");
  assert.deepEqual([r.head, r.side, r.quick], [true, true, 3]);
  await page.close();
});
