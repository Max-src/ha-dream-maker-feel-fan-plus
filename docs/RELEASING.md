# Releasing

Home Assistant's **Marketplace** (Settings → Marketplace, since 2026.11; it replaced HACS)
installs the integration from this repository's GitHub releases: the
`custom_components/dreammaker` folder as it is at the latest published release (a tag alone is
not enough). Without any release, it offers the default branch's latest commit instead. Its
tooling kept the HACS names: the `hacs.json` file, the `hacs/action` check and the
[hacs/default](https://github.com/hacs/default) catalogue.
See [the Marketplace's guide for authors](https://contributors.home-assistant.io/marketplace/).

## Steps

1. Check that CI is green on `main` (Validate: hassfest, the Marketplace check, Ruff, the card's tests,
   pytest), or run the checks yourself ([DEVELOPMENT.md](DEVELOPMENT.md)).
2. Bump `version` in `custom_components/dreammaker/manifest.json`
   ([semantic versioning](https://semver.org/): a new feature bumps the minor version, a fix the
   patch). The card is loaded with this version in its address, so browsers fetch the new one.
3. In `CHANGELOG.md`, rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` and start a new
   empty `## [Unreleased]` above it. If `hacs.json`'s minimum Home Assistant version changed,
   say so.
4. Commit, then create an annotated tag and push both:
   `git tag -a vX.Y.Z -m "vX.Y.Z"`, `git push origin main`, `git push origin vX.Y.Z`.
5. Publish a GitHub release from the tag, with the CHANGELOG section as notes:
   `gh release create vX.Y.Z --title vX.Y.Z --notes-file <file> --verify-tag --latest`.

The tag must match the manifest's version (`v0.5.0` for `0.5.0`).

## Before the repository goes public

The repository is private for now. The Marketplace only reads public repositories, so nobody
can install it from there until it is public. Before making it public:

- [ ] **README images:** they are relative links, which GitHub shows to a private repository's
      members. The Marketplace shows the README outside GitHub, so make them absolute: set `IMAGE_URL` in
      [tests/docs/card-docs-readme.cjs](../tests/docs/card-docs-readme.cjs) to
      `https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/`, run `npm run docs:readme`,
      and prefix the README's other `images/...` links (the top pictures, the Home Assistant
      pages) the same way. `npm test` checks that both forms point to existing files.
- [ ] **The Marketplace check** (`hacs/action`) runs once the repository is public (the
      Validate workflow skips it while it is private, as the action can't read a private
      repository): check it passes, with no ignored checks.
- [x] **Repository settings:** a description and topics (`home-assistant`, `hacs`,
      `home-assistant-custom`, `fan`, `lovelace-card`) are set; issues are enabled.
- [ ] **The client certificate** (`custom_components/dreammaker/certs/`): the cloud only
      accepts clients presenting it, so the integration can't work without it. Publishing it
      makes it public: decide that knowingly.
- [ ] **The Marketplace catalogue** (optional: found by searching the Marketplace instead of
      added from a link): a first published release, then a pull request to
      [hacs/default](https://github.com/hacs/default) adding `Max-src/ha-dream-maker-feel-fan-plus`
      to its `integration` list, following
      [its guide](https://contributors.home-assistant.io/marketplace/guides/catalog/). Reviews
      take months; until then, people add it from the link.
