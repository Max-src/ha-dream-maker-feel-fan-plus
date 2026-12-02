# Documentation screenshots

The README's screenshots are generated, so they show the integration as it is:

- **the dashboard card and its editor** (`images/cards/`): a synthetic fan, in a real Home
  Assistant, in CI. This is most of this page.
- **Home Assistant's pages for the integration** (`images/pages/`): the integration's page and
  a fan's device page, captured from a real fan on your computer. See
  [Home Assistant's pages](#home-assistants-pages).

The prose, tables and YAML are written by hand. `npm test` also checks that every file the
documentation links to exists.

For the card, automation only replaces the galleries between the README's markers,

```
<!-- card-docs:fan:variations:start --> ... <!-- card-docs:fan:variations:end -->
<!-- card-docs:fan:editors:start -->    ... <!-- card-docs:fan:editors:end -->
```

and fails on missing, duplicate or reversed markers. The two pictures at the top of the README
(`fan-overview.png`, `fan-3d.png`) are gallery images too, so they stay current.

## The scenarios

[tests/docs/card-docs-catalogue.json](../tests/docs/card-docs-catalogue.json) lists every image:
the card's **variations** (a scenario each) and its **editors** (the visual editor). A scenario
has a `title` (the caption) and may set:

| Field | What it does |
| --- | --- |
| `config` | The card's options, e.g. `{"visual": "3d", "slider_style": "dial"}` |
| `state` | The fan's state, by entity (its translation key or entity id): `{"fan": {"state": "off"}, "off_timer": {"state": "72"}}` |
| `offline` | Every entity unavailable |
| `dark` | Home Assistant's dark theme |
| `width` | The column, default 440 px |
| `view` | 3D: `{yaw, pitch}`, as if turned by dragging |
| `open` | Editors: the section shown open (`fan`, `visual`, `controls`, `sections`, `entities`) |

The fan is the browser tests' ([tests/frontend/fixture.js](../tests/frontend/fixture.js)):
"Bedroom fan" at 62 % in Natural breeze, oscillating over 90°, auto-off in 30 minutes, the
display light on. Add a scenario to the catalogue: its image and caption follow. The image is
`images/cards/fan-<name>.png` (`fan-editor-<name>.png` for an editor).

A new scenario has no image until the Documentation Screenshots workflow captures it; until
then `npm run docs:check` lists it as pending instead of failing.

## How they are captured

[tests/docs/card-docs.cjs](../tests/docs/card-docs.cjs) opens a real, logged-in Home Assistant
dashboard with Playwright, so the card gets Home Assistant's fonts, theme and elements
(`ha-card`, `ha-icon`, `ha-form`). The card's files are served from the checkout, and
[tests/docs/card-docs-browser.js](../tests/docs/card-docs-browser.js) gives it the synthetic fan
(its entities, registry entries and device), so that Home Assistant needs neither the
integration nor a fan. Nothing is saved there: the theme is changed in memory only.

Animations are off for the capture (the browser asks for reduced motion, which the card
follows), so the fan is still and two captures can be compared.

Each image is captured in fresh browser contexts until two captures match: normally twice, a
third time when the first two differ, so a single odd capture is outvoted. "Match" allows the
small anti-aliasing noise of Chromium's software rendering
([tests/docs/card-docs-compare.cjs](../tests/docs/card-docs-compare.cjs)); a missing font, an
element caught mid-change or a layout shift still differ. A verified image is written only when
it differs from the committed one, so a run never commits noise.

One image never fails a run: an image that can't be verified keeps its committed version and is
listed in the run's summary with the reason; its captures and a diff image (magenta: real
differences, yellow: noise) are in `test-results/card-docs/`, which CI uploads as the
`card-documentation-diagnostics` artifact. The run fails only when nothing could be captured.

## Running it yourself

Node 22, then `npm ci` and `npx playwright install chromium` (on Linux
`npx playwright install --with-deps chromium`).

Against a fresh disposable Home Assistant on localhost (Docker), let the runner onboard it:

```bash
docker run -d --name docs-ha -p 8123:8123 ghcr.io/home-assistant/home-assistant:2026.11.3
DOCS_HA_ONBOARD=1 npm run docs:update
docker rm -f docs-ha
```

Onboarding only works on a Home Assistant that was never set up, and is refused for anything but
localhost: start a new container for each run.

Or against your own Home Assistant, with a long-lived access token (your profile, *Security*).
The token is only used in memory; the card's files come from the checkout, not from that Home
Assistant, which isn't changed. In PowerShell:

```powershell
$env:DOCS_HA_URL = 'http://homeassistant.local:8123'
$env:DOCS_HA_TOKEN = Get-Content C:\Users\me\.ha_token
npm run docs:update
```

- `npm run docs:screenshots` captures the images (`DOCS_FILTER=3d` for the matching ones).
- `npm run docs:readme` rebuilds the README galleries from the images; `npm run docs:check`
  fails when they are stale.
- `npm run docs:update` does both. `npm test` tests the gallery generator.

Images captured on another Home Assistant version or platform can differ slightly (fonts, form
elements) from CI's: CI's are the ones committed.

## In CI

[Documentation Screenshots](../.github/workflows/documentation-screenshots.yaml) runs on pull
requests and pushes to `main` that touch the card, its tooling or the README, monthly, and on
request. It boots a pinned Home Assistant container, onboards it, checks the galleries against
the committed images (a new scenario's image is pending), and captures. Pull requests only get
the images as artifacts. On `main`, a second job commits the changed images and galleries
(`[docs-generated]` in the message, which keeps it from running again on its own commit), unless
`main` moved on meanwhile. It never changes anything else. Branch protection must allow that
push, or the job fails visibly and the images stay available as artifacts.

When a scenario is removed from the catalogue, delete its image in the same change: unrelated
images are never deleted automatically.

To follow a newer Home Assistant, change the container's version in the workflow (and in the
example above), then let the workflow refresh the images.

## Home Assistant's pages

These need the real integration and a fan (Dream Maker's cloud), which CI doesn't have, so they
are captured from your own Home Assistant: run it after adding, renaming or removing entities,
or when Home Assistant's pages change. In PowerShell:

```powershell
$env:DOCS_HA_URL = 'http://homeassistant.local:8123'
$env:DOCS_HA_TOKEN = Get-Content C:\Users\me\.ha_token
npm run docs:pages
```

[tests/docs/ha-docs.cjs](../tests/docs/ha-docs.cjs) lists the images and what each shows;
`DOCS_FILTER` keeps the matching ones. Each is captured in a fresh browser in Home Assistant's
default light theme, whatever your profile's, and written to `images/pages/`. Nothing is
changed in Home Assistant: pages are only opened.

What identifies your account and fan is replaced on the page before each capture: the entry's
title (it can be your email or phone number) becomes `Dream Maker (my account)`; the fan's
serial number `DM0000000001`; the fan's cloud id and the device and config entry ids
`0123456789abcdef0123456789abcdef`. An image still showing one of them is not written.
Everything else is your fan as it is: its name, area, readings and settings, so look at the
images before committing them.

When Home Assistant's pages change, a selector may no longer match: that image is reported as
not captured (the run fails) and its committed version stays.
