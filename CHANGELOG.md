# Changelog

Notable changes to the Dream Maker Feel Fan Plus integration (the fan is also sold as the
Novita GreenFan F-3+). Releases follow [semantic versioning](https://semver.org/); how a
release is made is in [docs/RELEASING.md](docs/RELEASING.md).

## [Unreleased]

## [1.0.2] - 2026-12-15

### Changed

- Each release has a `dreammaker.zip`, which the Marketplace installs (`zip_release`).
  Manual installs use it too.

## [1.0.1] - 2026-12-15

### Fixed

- The password field is masked by its type when signing in and when signing in again.
- The card's files are listed once at start-up, so serving them no longer touches the disk
  on Home Assistant's event loop.
- `tools/test_cloud.py` no longer stops with a `TypeError` before signing in (the unused
  `--installer` option is removed).

## [1.0.0] - 2026-12-05

First public version.

### Added

- Sign in with the Dream Maker app's account (Europe or China region); every supported fan on
  the account is added. Only a hash of the password is stored; Home Assistant asks to sign in
  again if the cloud stops accepting it.
- Entities for each fan: the fan (power, speed, Direct / Natural / Smart, oscillation),
  oscillation, sweep angle, speed level, rotate left and right, display light, beep, child lock,
  auto-off timer, fault; temperature and humidity once a fan reports them.
- Polling interval option (10–300 s, 15 s by default); the session is renewed by itself.
- Diagnostics download (identifiers removed), a notice in Repairs before the client certificate
  expires, the integration's own icon.
- A dashboard card, loaded automatically: the fan in 2D or 3D (its whole stand or the head),
  live values, speed and mode controls, oscillation, the auto-off timer and settings, in a
  visual editor with seven styles of buttons and four of speed control. It adapts to narrow
  columns.
  Quick buttons under the values (on by default): power, next mode, oscillation.
  Five styles of fan blades, the same in 2D and 3D.
- A blueprint to turn a fan on at a set time, and a dashboard made of built-in cards only.
- Generated documentation screenshots of the card ([docs/DOCUMENTATION_SCREENSHOTS.md](docs/DOCUMENTATION_SCREENSHOTS.md)).
