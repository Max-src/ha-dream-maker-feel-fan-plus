# Releasing

Home Assistant's **Marketplace** (Settings → Marketplace, since 2026.11; it replaced HACS)
installs the integration from this repository's GitHub releases: the `dreammaker.zip` attached
to the latest published release (a tag alone is not enough). The Release zip workflow builds and
attaches it, so its download count is the number of installs and updates. Without any release, it offers the default branch's latest commit instead. Its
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
6. Check that the Release zip workflow attached `dreammaker.zip` to the release.

The tag must match the manifest's version (`v0.5.0` for `0.5.0`).

## The Marketplace catalogue

The repository is submitted to the [hacs/default](https://github.com/hacs/default) catalogue's
`integration` file (a pull request there, following
[its guide](https://contributors.home-assistant.io/marketplace/guides/catalog/)), so it can be
found by searching the Marketplace. Until that pull request is merged (reviews take months),
people add it from its link.
