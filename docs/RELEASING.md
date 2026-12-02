# Releasing

HACS installs the integration from this repository's GitHub releases: the
`custom_components/dreammaker` folder as it is at the release's tag. Without any release, HACS
offers the default branch instead.

## Steps

1. Check that CI is green on `main` (Validate: hassfest, the HACS check, Ruff, the card's tests,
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

The repository is private for now. Before making it public and listing it in HACS:

- [ ] **README images:** they are relative links, which GitHub shows to a private repository's
      members. HACS shows the README outside GitHub, so make them absolute: set `IMAGE_URL` in
      [tests/docs/card-docs-readme.cjs](../tests/docs/card-docs-readme.cjs) to
      `https://raw.githubusercontent.com/Max-src/ha-dream-maker-feel-fan-plus/main/`, run `npm run docs:readme`,
      and prefix the README's other `images/...` links (the top pictures, the Home Assistant
      pages) the same way. `npm test` checks that both forms point to existing files.
- [ ] **The HACS check** runs once the repository is public (the Validate workflow skips it
      while it is private, as the HACS action can't read a private repository): check it passes.
- [x] **Repository settings:** a description and topics (`home-assistant`, `hacs`,
      `home-assistant-custom`, `fan`, `lovelace-card`) are set; issues are enabled.
- [ ] **The client certificate** (`custom_components/dreammaker/certs/`): the cloud only
      accepts clients presenting it, so the integration can't work without it. Publishing it
      makes it public: decide that knowingly.
- [ ] **HACS default list** (optional, for search in HACS without adding a custom repository):
      a first release, then a pull request to [hacs/default](https://github.com/hacs/default)
      following its checklist.
