---
status: accepted
date: 2026-12-16
decision-makers: "@alpertoygar"
---

# ADR-0001: Ship dead zones from a public fork that is its own update channel

## Context and problem statement

I want the usage pace line to ignore times I am not working ("dead zones"). Upstream T3 Code does not
accept feature PRs from outside contributors (CONTRIBUTING.md), so the change has to live outside
upstream. The desktop app updates itself with `electron-updater` from GitHub Releases, and the feed
(`resources/app-update.yml`) is written at build time from `GITHUB_REPOSITORY`
(`scripts/build-desktop-artifact.ts`). A build made in a fork's GitHub Actions therefore updates from
that fork's releases.

## Decision drivers

- The change must survive app updates without manual re-patching.
- The in-app update button must keep working.
- No secrets or tokens on the PC; free CI minutes.
- Keep `~/.t3` data and the phone connection (T3 Connect) working.

## Considered options

- Public fork on GitHub that builds its own releases and replaces the official app
- Private fork
- Patch the installed `app.asar` / `server.asar` directly
- Upstream PR

## Decision outcome

Chosen option: "Public fork on GitHub that builds its own releases and replaces the official app",
because it is the only option that keeps in-app updates working with no token on the PC and no
re-patching after each release.

### Consequences

- Good, because the updater follows the fork's releases with no code change: the feed comes from `GITHUB_REPOSITORY`.
- Good, because the installer keeps the same app ID, so `~/.t3` data is kept and the switch is reversible by running the official installer.
- Bad, because builds are unsigned: Windows SmartScreen warns on the first install.
- Bad, because updates arrive a few hours to a day after upstream.
- Bad, because the official mobile app computes pace on the phone, so it shows wall-clock pace, not dead-zone pace.

### Confirmation

After installing the fork's build, Settings → Updates reports the fork's version, and the next fork
release is offered by the in-app updater.

## Pros and cons of the options

### Public fork on GitHub that builds its own releases and replaces the official app

- Good, because Actions minutes are free and release downloads need no token.
- Good, because the existing release scripts can be reused.
- Bad, because the patch must be rebased on every upstream release.

### Private fork

- Good, because the code is not public.
- Bad, because the updater would need a GitHub token on the PC to read private releases.
- Bad, because Actions minutes are limited.

### Patch the installed `app.asar` / `server.asar` directly

- Good, because no build pipeline is needed.
- Bad, because the code is minified and every update overwrites it, so it needs a fragile re-patch script.

### Upstream PR

- Good, because there would be nothing to maintain.
- Bad, because upstream rejects feature PRs from outside contributors.

## More information

- [ADR-0002](0002-pace-counts-only-active-time.md): the pace change itself.
- [ADR-0004](0004-rebuild-on-stable-tags-with-upstream-versions.md): when the fork rebuilds and how it numbers releases.
