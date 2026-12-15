# Dream Maker Feel Fan Plus for Home Assistant

Control the **Dream Maker Feel Fan Plus** smart pedestal fan, also sold as the **Novita
GreenFan F-3+**, from Home Assistant: power, speed, breeze modes, oscillation and its sweep
angle, the display light, beep, child lock and the auto-off timer. It comes with a **dashboard
card** that draws the fan in 2D or 3D and shows its live state.

It signs in to the same cloud account as the **Dream Maker** mobile app, so it needs
**no extra hardware and no changes to the fan**. Your fans are found automatically.

<p>
  <img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-overview.png" alt="The dashboard card, as added: the 3D head beside the values" width="300">
  <img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-3d.png" alt="The dashboard card with the whole 3D fan on its stand" width="300">
</p>

> Not affiliated with or endorsed by Dream Maker or Novita. Use at your own risk.

## Supported devices

| Device | Status |
| --- | --- |
| **Dream Maker Feel Fan Plus** (model `fan02-w`) | ✅ Supported and tested |
| **Novita GreenFan F-3+** (also written *F-3 Plus*) | ✅ Supported: the same fan sold under the Novita brand |

**Likely to work:** other colours or regional brandings of this same fan, as long as the
Dream Maker app controls them. In technical terms: the cloud lists them as type `fan`
on the `zeico_3.0.0` protocol, which is what the integration checks.

**Not supported:** every other Dream Maker product. The Dream Maker app also covers
other fans (newer models on a different, MQTT-based protocol), heater-fans, air
purifiers, dehumidifiers and heat pumps. Those use other protocols. The integration
skips them, and the log says so once per device:

```
Skipping unsupported device Living room (fan05, type=..., protocol=zeico_4.0.0) ...
```

The original **Novita GreenFan F-3** (without the "+") and other Novita GreenFan
models (F-1, F-2, F-5 Lite) haven't been checked. If one of yours appears in the
Dream Maker app, add the integration: if the fan shows up it works, and if it doesn't,
the log line above shows what it is. Please open an issue with that line so support
can be added.

## What you get

| Entity | What it does |
| --- | --- |
| `fan` | Power, speed (1–100 %; 0 % while off, with the speed it will run at in `saved_percentage`), breeze mode (**Direct** / **Natural** / **Smart**), oscillation (for voice assistants and the fan tile) |
| `switch` Oscillation | Head oscillation on or off (the same setting, as its own control) |
| `select` Sweep angle | Oscillation width: 30 / 60 / 90 / 120 / 140° |
| `select` Speed level | The remote's four speed steps: Low / Medium / High / Max |
| `button` Rotate left / right | Nudge the head while oscillation is off |
| `switch` Display light, Beep sound, Child lock | The fan's settings |
| `number` Auto-off timer | Turns the fan off after 0–480 minutes |
| `binary_sensor` Fault | On when the fan reports a problem (diagnostic) |
| `sensor` Temperature, Humidity | Only created once your fan reports a real reading. The Feel Fan Plus has no such sensor, so on it they don't appear. |

> **Speed and Smart mode:** in **Smart** mode the fan picks its own speed and ignores
> speed changes. Switch to **Direct** or **Natural** to set the speed yourself, just like
> in the app.

## Installation

### Marketplace (recommended)

On Home Assistant 2026.11 or newer:

1. **Settings → Marketplace**, then **Add from link** (upper-right corner).
2. Enter `https://github.com/Max-src/ha-dream-maker-feel-fan-plus` and select **Add**.
3. Open **Dream Maker Feel Fan Plus**, install it, then restart Home Assistant.

On older versions, add the same address as a custom repository in HACS (category
**Integration**), the Marketplace's predecessor.

### Manual

Download `dreammaker.zip` from the
[latest release](https://github.com/Max-src/ha-dream-maker-feel-fan-plus/releases/latest), unzip
it into a new `config/custom_components/dreammaker/` folder of your Home Assistant and restart.

## Setup

**Settings → Devices & services → Add integration → Dream Maker Feel Fan Plus**, then enter:

- **Server region:** *Europe (de)* for most of the world, *China (cn)* for mainland China.
  Use the region your phone app signs in to.
- **Account** and **Password:** your Dream Maker app login.

Every supported fan on the account is added automatically. Each fan's state refreshes
every 15 seconds (change it under **Configure**: 10–300 s), and a change you make
shows at once. The list of devices is read about once a minute.

<p>
  <img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/pages/integration.png" alt="The integration's page: the account and its fan" width="560">
</p>
<p>
  <img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/pages/device.png" alt="A fan's device page in Home Assistant" width="560">
</p>

Only a hash of your password is stored (what the cloud receives when signing in), never
the password itself. If the cloud stops accepting the saved sign-in (for example, you
changed the password in the app), Home Assistant shows **Sign in again** under
**Settings → Devices & services**: enter the new password there.

Requires Home Assistant 2024.11 or newer.

> **Can it find the fan on my network?** No. These fans have no local control: the app,
> and this integration, reach them through Dream Maker's cloud only. Signing in is how
> they are found.

## Dashboard card

The integration includes a card and loads it on every dashboard for you, with no
resource to add. Open a dashboard → **Edit** → **Add card**, search for
**Dream Maker Feel Fan Plus**, and pick your fan.

What it shows:

- **The fan**, drawn in **2D** (the fan icon, with depth when it turns) or **3D** (a
  model of the fan, on its whole stand or as a close-up of the head). The blades spin
  faster as the speed rises. While oscillating, the head sweeps as wide as the fan's
  sweep angle, at the real fan's pace: 5 s from side to side at 30°, 16 s at 140°.
  In 3D, the speed lights on the base follow the display light. Tap the fan to turn it
  on or off.
- **Live state:** speed, mode, oscillation (with its angle) and the auto-off timer, plus
  a gear for the settings; choose which. Tap a value to jump to its controls; if that section is hidden, the
  tap shows it (tap again to hide it). This can be turned off.
- **Controls:** speed (setting it also turns the fan on); Direct / Natural / Smart;
  oscillation start/stop with the sweep angles (or turn left/right while it is stopped);
  the auto-off timer (off, 30 min, 1, 2, 4 or 8 h; while it counts down it reads
  "1 h 12 min left", and Off cancels it); display light, beep and child lock. A fault
  banner appears if the fan reports one.

In a sections dashboard the card can be resized from 4 to 12 columns, and its height
follows its content.

### Gallery

Generated from the card itself ([how](docs/DOCUMENTATION_SCREENSHOTS.md)), so they show it as
it is. The options are explained below.

<!-- card-docs:fan:variations:start -->
<table>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-overview.png" alt="Dream Maker fan card: The default: the 3D head beside the values, quick buttons, Natural breeze at 62 %" width="280"><br>The default: the 3D head beside the values, quick buttons, Natural breeze at 62 %</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-3d.png" alt="Dream Maker fan card: 3D: the whole fan on its stand" width="280"><br>3D: the whole fan on its stand</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-3d-turned.png" alt="Dream Maker fan card: 3D turned by dragging, with the turn buttons" width="280"><br>3D turned by dragging, with the turn buttons</td>
  </tr>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-3d-head.png" alt="Dream Maker fan card: 3D close-up of the head, speed dial, outlined buttons" width="280"><br>3D close-up of the head, speed dial, outlined buttons</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-bar-segmented.png" alt="Dream Maker fan card: Speed bar, segmented buttons with text" width="280"><br>Speed bar, segmented buttons with text</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-steps-icons.png" alt="Dream Maker fan card: Speed levels as buttons, round icon buttons" width="280"><br>Speed levels as buttons, round icon buttons</td>
  </tr>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-compact.png" alt="Dream Maker fan card: A compact remote: no drawing, no values" width="280"><br>A compact remote: no drawing, no values</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-2d.png" alt="Dream Maker fan card: 2D, with the quick buttons: power, next mode, oscillation, then the gear" width="280"><br>2D, with the quick buttons: power, next mode, oscillation, then the gear</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-quick-buttons-3d.png" alt="Dream Maker fan card: The same buttons under the 3D fan, with no control rows" width="280"><br>The same buttons under the 3D fan, with no control rows</td>
  </tr>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-values-only.png" alt="Dream Maker fan card: Values only: tap one to show its controls" width="280"><br>Values only: tap one to show its controls</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-off.png" alt="Dream Maker fan card: Off: the speed it will run at, oscillation stopped" width="280"><br>Off: the speed it will run at, oscillation stopped</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-smart-timer.png" alt="Dream Maker fan card: Smart mode, auto-off counting down" width="280"><br>Smart mode, auto-off counting down</td>
  </tr>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-fault.png" alt="Dream Maker fan card: The fan reports a fault" width="280"><br>The fan reports a fault</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-offline.png" alt="Dream Maker fan card: The fan offline" width="280"><br>The fan offline</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-dark.png" alt="Dream Maker fan card: Dark theme, 3D" width="280"><br>Dark theme, 3D</td>
  </tr>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-narrow.png" alt="Dream Maker fan card: A narrow column (a phone)" width="280"><br>A narrow column (a phone)</td>
  </tr>
</table>
<!-- card-docs:fan:variations:end -->

### Visual editor

All options are set in the card editor, in five sections:

| Section | Options |
| --- | --- |
| **Fan** | The fan (only fans of this integration are listed), an optional name, the name and status line |
| **Visualisation** | The fan drawing: off, 2D, 3D head or 3D with its stand; layout; blades; animation; what tapping the fan does; for 3D, drag to rotate, turn buttons |
| **Values and quick buttons** | The values at the top: which, and whether tapping one opens its controls; the quick buttons |
| **Controls** | Each control row on or off; speed control style; button style; button content |
| **Related entities** | Found automatically from the fan's device; set one only to override it |

<!-- card-docs:fan:editors:start -->
<table>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-editor-fan.png" alt="Dream Maker fan card: The editor: the fan" width="280"><br>The editor: the fan</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-editor-visual.png" alt="Dream Maker fan card: The editor: the fan drawing (3D)" width="280"><br>The editor: the fan drawing (3D)</td>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-editor-controls.png" alt="Dream Maker fan card: The editor: the controls" width="280"><br>The editor: the controls</td>
  </tr>
  <tr>
    <td valign="top"><img src="https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/images/cards/fan-editor-readout.png" alt="Dream Maker fan card: The editor: the values and quick buttons" width="280"><br>The editor: the values and quick buttons</td>
  </tr>
</table>
<!-- card-docs:fan:editors:end -->

### Options (YAML)

Only `entity` is required. The editor writes only the options you change.

```yaml
type: custom:dream-maker-fan-card
entity: fan.dream_maker_feel_fan_plus
```

| Option | Values | Default | What it does |
| --- | --- | --- | --- |
| `entity` | a fan entity | (required) | The fan |
| `name` | text | the fan's name | The card's title |
| `visual` | `none`, `2d`, `3d_head`, `3d` | `3d_head` | The fan drawing: none, flat, a close-up of the 3D head, or the whole 3D fan on its stand |
| `layout` | `auto`, `side`, `stacked` | `auto` | Fan beside the state, or above it. `auto`: above for the whole 3D fan on its stand, else beside |
| `animate` | `true`, `false` | `true` | Spin and sweep animations. Also off while your device's "reduce motion" accessibility setting is on (applied immediately) |
| `fan_tap` | `power`, `more_info`, `none` | `power` | What tapping the fan does |
| `blade_style` | `flared`, `double`, `wide`, `slim`, `turbine` | `flared` | The fan blades, the same in 2D and 3D: 7 flared blades; 7 inside a ring and 7 outside it; 5 wide; 3 slim; 9 thin |
| `drag_to_rotate` | `true`, `false` | `true` | 3D: turn the view by dragging or with the arrow keys; double-click resets. Each card remembers its own view in the browser (the editor gives it a `view_id`) |
| `show_view_controls` | `true`, `false` | `false` | 3D: turn-left, reset and turn-right buttons under the drawing |
| `slider_style` | `slider`, `bar`, `dial`, `steps` | `slider` | Speed control: a slider, a wide draggable bar, a round dial, or the four speed levels as buttons |
| `button_style` | `auto`, `filled`, `outline`, `segmented`, `modern`, `gradient`, `pill`, `icon` | `auto` | The control rows' buttons. `auto`: the same as `quick_button_style`; `icon` = round icon-only buttons |
| `button_content` | `icon_text`, `text`, `icon` | `icon_text` | What buttons show (ignored with `button_style: icon`) |
| `show_header` | `true`, `false` | `true` | Name and status line |
| `show_readout` | `true`, `false` | `true` | The values at the top |
| `readout_items` | list of `speed`, `mode`, `oscillation`, `timer`, `settings` | all five | Which values the top shows. To remove a feature entirely (say oscillation), leave it out here and set its `show_...` to `false` |
| `quick_buttons` | list of `power`, `next_mode`, `oscillate` | all three | Buttons under the values that act at once: on/off, the next mode, oscillation on/off. Highlighted while on; the settings gear joins their row |
| `quick_button_style` | `filled`, `outline`, `segmented`, `modern`, `gradient`, `pill`, `icon` | `filled` | The quick buttons' look; the control rows follow it unless `button_style` is set |
| `readout_opens_controls` | `true`, `false` | `true` | Tap a value to open its controls: scrolls to them, or shows their section while it is hidden |
| `show_speed` | `true`, `false` | `true` | Speed control |
| `show_mode` | `true`, `false` | `true` | Mode buttons |
| `show_oscillation` | `true`, `false` | `true` | Oscillation controls |
| `show_timer` | `true`, `false` | `true` | Auto-off timer |
| `show_settings` | `true`, `false` | `true` | Display light, beep, child lock |

Related entities, all found automatically: `oscillation`, `light`, `sound`,
`child_lock`, `sweep_angle`, `speed_level`, `timer`, `rotate_left`, `rotate_right`,
`fault`. Set one (for example `light: switch.my_fan_display_light`) only if you want a
different entity.

Examples:

```yaml
# A close-up of the 3D head, with a speed dial and outlined buttons
type: custom:dream-maker-fan-card
entity: fan.dream_maker_feel_fan_plus
visual: 3d_head
slider_style: dial
button_style: outline
```

```yaml
# Values only: tap one to show its controls (no oscillation at all)
type: custom:dream-maker-fan-card
entity: fan.dream_maker_feel_fan_plus
readout_items: [speed, mode, timer]
show_speed: false
show_mode: false
show_oscillation: false
show_timer: false
show_settings: false
```

```yaml
# A compact remote: no drawing, the speed levels and round icon buttons
type: custom:dream-maker-fan-card
entity: fan.dream_maker_feel_fan_plus
visual: none
show_readout: false
slider_style: steps
button_style: icon
```

**Colour:** the card uses your theme's primary colour. To change it for this card only,
set `--dm-accent-color` in your theme or with card-mod.

### If the card doesn't appear or doesn't update

- After updating the integration, reload the page. The card's files are never cached
  stale, so a reload is enough; no restart is needed for card changes.
- If your dashboard resources are managed in YAML, the card is loaded with every page
  instead. You can also add it yourself under **Settings → Dashboards → Resources**:
  `/dreammaker/dream-maker-fan-card.js` (JavaScript module).
- Browser console messages are prefixed `dream-maker-fan`. For detailed messages, run
  `localStorage.dreammaker_debug = 1` in the browser console and reload.

### Without the custom card

`dashboard/dream_maker_fan_card.yaml` builds a similar dashboard from Home Assistant's
built-in cards only (tile, buttons, entities). Paste it into a **Manual** card.

## Automations

`blueprints/automation/dreammaker/fan_schedule.yaml` turns a fan on at a set time on
the days you choose, in a breeze mode and speed, with or without oscillation, and with
an auto-off timer (for example, Natural breeze at 40 % every night at 22:00, off after
8 h). Import it from **Settings → Automations & scenes → Blueprints → Import blueprint**
with its GitHub link, then create automations from it.

The fan works with Home Assistant's usual actions too: `fan.turn_on` (with `percentage`
or `preset_mode`), `fan.set_percentage`, `fan.set_preset_mode`, `fan.oscillate`, and
`number.set_value` on the auto-off timer.

## Troubleshooting

To see what the integration does, add this to `configuration.yaml` and restart:

```yaml
logger:
  logs:
    custom_components.dreammaker: debug
```

For a bug report, attach the diagnostics: **Settings → Devices & services → Dream
Maker → ⋮ → Download diagnostics**. It holds each device's model, protocol and reported
state; your account and the devices' identifiers are removed.

To check your account and fan without Home Assistant, run the test tool. It prints the
exact state your fan reports, and with `--probe` it also tests a control write and then
restores the setting:

```bash
pip install aiohttp
python tools/test_cloud.py --region de --account you@example.com --password 'secret'
```

## How it works

- **Connection:** HTTPS with a client certificate (mutual TLS) to
  `api.<region>.dream-maker.com:8445`, as the app does. The certificate ships in
  `custom_components/dreammaker/certs/` and is valid until **17 August 2030**; from six
  months before, Home Assistant shows a notice under **Settings → Repairs**.
- **Reading:** each fan's full state (speed, oscillation, angle, light, …) every
  15 seconds (all fans at once), and the account's device list (names, online, new
  fans) about once a minute.
- **Session:** if the cloud's session expires, the integration signs in again by
  itself; it also does after three failed refreshes in a row. Only a refused password
  asks you to sign in again.
- **App version:** the integration presents itself to the cloud as version 1.6.8 of
  the app (`VERSION` in `api.py`). If Dream Maker ever stops accepting old app
  versions, every request fails with a message about the version: raise it there.
- **Writing:** one control message per setting (the fan applies one setting per
  message); power goes first, so "turn on at 60 %" works in one action.

## Development

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the layout of the code, the tests and
the checks, [docs/DOCUMENTATION_SCREENSHOTS.md](docs/DOCUMENTATION_SCREENSHOTS.md) for the
generated screenshots, and [docs/RELEASING.md](docs/RELEASING.md) for releases. Changes are
listed in [CHANGELOG.md](CHANGELOG.md).

## License

MIT, see [LICENSE](LICENSE).
