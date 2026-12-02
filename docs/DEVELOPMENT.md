# Development

## Code layout

`custom_components/dreammaker/`:

| Module | Responsibility |
| --- | --- |
| `const.py` | Domain, option keys and defaults, polling intervals, model names |
| `__init__.py` | Setup and unload of an account; migration of older entries (only the password's hash is kept); sign-in failures (reauth); the certificate expiry notice (Repairs); applying a new polling interval |
| `config_flow.py` | Sign-in (region, account, password), sign in again (reauth), options (polling interval) |
| `api.py` | The cloud client: HTTPS with the bundled client certificate (`certs/`), sign-in, device list, a fan's state, control messages; `DreamMakerSessionError` when the session is no longer accepted |
| `coordinator.py` | Polls every supported fan's state in parallel, the device list about once a minute; signs in again when the session expires or after three failed polls; skips unsupported devices (logged once each); sends commands (`async_send`) |
| `entity.py` | Base entity: the fan's device (model, firmware, serial number), availability |
| `fan.py` … `sensor.py` | One file per Home Assistant platform. Entity names come from `strings.json` (translation keys), never from code |
| `diagnostics.py` | Diagnostics download: each device's model, protocol and state, identifiers removed |
| `frontend.py` | Serves the card (`www/`, revalidated on every load) and registers it as a dashboard resource, versioned with the manifest's version |
| `strings.json`, `translations/en.json` | Texts: config flow, entities, errors, repairs. Keep both identical |
| `brand/` | The integration's icon in Home Assistant (`npm run brand:icon` draws it from the card's fan) |
| `certs/` | The client certificate the cloud requires, valid until 17 August 2030 |
| `www/` | The dashboard card (below) |

### The dashboard card

Plain ES modules, no build step and no dependency: Home Assistant serves them as they are.

| Module | Responsibility |
| --- | --- |
| `dream-maker-fan-card.js` | Entry point: loads the card and its editor, logs the version |
| `card.js` | The card: builds its markup once, then updates only what changed when one of its entities changes |
| `editor.js` | The visual editor (Home Assistant's `ha-form`, in sections); saves only options that differ from the defaults |
| `options.js` | Every option, its values and its default (`DEFAULTS`); the one place to add an option |
| `fan-model.js` | Finds the fan's related entities (by translation key on its device), reads its state (`readFan`), sends commands (`fanActions`), animation timings (`motion`) |
| `controls.js` | Speed controls (slider, bar, dial, steps) and button groups, with their styles |
| `fan-visual-2d.js`, `fan-visual-3d.js` | The two drawings. Same interface: `update(state)`, `setActive(bool)`, `destroy()` |
| `fan-blades.js` | The blade shape both drawings (and the icon) share |
| `styles.js` | The card's layout and look |
| `strings.js` | The card's texts (English) |
| `log.js` | Console messages, prefixed `dream-maker-fan`; debug ones with `localStorage.dreammaker_debug = 1` |
| `registration.js` | Registers the card in the card picker |

Animations are CSS animations where possible (the blades' spin, the 2D head's sweep), so the
browser runs them off the main thread. The 3D head is placed every frame from the elapsed time;
its stand is only redrawn when the view turns. Animations pause off screen and follow the
system's reduced-motion setting.

## Tests and checks

| Command | What it checks |
| --- | --- |
| `npm ci && npx playwright install chromium` | Once: the Node tooling and the browser |
| `npm run lint` | ESLint: the card and the tooling |
| `npm test` | The card in a real browser against a mock Home Assistant (`tests/frontend/`), the README gallery generator and the documentation's links (`tests/docs/`) |
| `pip install -r requirements_test.txt` | Once: Home Assistant's test harness |
| `pytest` | The integration in Home Assistant, against a fake cloud (`tests/integration/`) |
| `ruff check . && ruff format --check .` | Python lint and formatting |

`SCREENSHOTS=1 npm test` also saves each tested card rendering in `tests/frontend/out/` (not
committed). The documentation's screenshots are generated separately: see
[DOCUMENTATION_SCREENSHOTS.md](DOCUMENTATION_SCREENSHOTS.md).

The browser tests and the documentation screenshots use the same synthetic fan
(`tests/frontend/fixture.js`). The integration tests replace the cloud with `FakeCloud`
(`tests/integration/conftest.py`), which can lag, expire the session, fail polls or add a fan.

`tools/test_cloud.py` checks an account and its fans against the real cloud, without Home
Assistant (see the README's Troubleshooting).

## Continuous integration

| Workflow | Runs |
| --- | --- |
| [Validate](../.github/workflows/validate.yml) | On every push and pull request, and weekly: hassfest, the HACS check, Ruff, the card's lint and browser tests, pytest |
| [Documentation Screenshots](../.github/workflows/documentation-screenshots.yaml) | When the card, its tooling or the README change, and monthly: captures the card's screenshots and, on `main`, commits the ones that changed |

## Conventions

- Entity names, errors and repair texts live in `strings.json` (and the identical
  `translations/en.json`), by translation key.
- The card finds its entities by translation key, never by name, so renaming an entity never
  breaks it.
- A new card option goes in `options.js` (`DEFAULTS` and its values), `editor.js` (its field),
  `strings.js` (its label), the README's options table, and a test when it changes behaviour.
- Logging: the integration logs under `custom_components.dreammaker`; the account and the
  password never appear in logs or diagnostics.
