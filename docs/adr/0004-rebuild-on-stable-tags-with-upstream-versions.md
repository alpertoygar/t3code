---
status: accepted
date: 2026-12-16
decision-makers: "@alpertoygar"
---

# ADR-0004: Rebuild automatically on stable upstream tags, with upstream version numbers

## Context and problem statement

The fork ([ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)) must follow upstream releases or it
falls behind. Upstream tags stable releases as `vX.Y.Z` and nightlies as `vX.Y.Z-nightly.*`.
`electron-updater` compares semver versions and treats a pre-release suffix as a different channel.

## Decision drivers

- No manual work for each upstream release.
- Only stable builds on my main machine.
- The updater must offer each fork release as a normal stable update.
- A failed rebase or test must not ship.

## Considered options

- Daily scheduled check for a new stable `vX.Y.Z` tag, plus a manual run; versions identical to upstream
- Rebuild on nightlies too
- Manual rebuilds only
- Versions with a fork suffix such as `-dz`

## Decision outcome

Chosen option: "Daily scheduled check for a new stable `vX.Y.Z` tag, plus a manual run; versions
identical to upstream", because it needs no manual work, ships only stable code, and keeps the updater's
version comparison and channel detection unchanged.

### Consequences

- Good, because a new upstream stable release becomes a fork release in about a day with no action from me.
- Good, because if the rebase or tests fail, the workflow fails and I stay on my last good build.
- Bad, because a rebase conflict in `usageLimits.ts` needs a manual fix.
- Bad, because a fork release and the official release share a version number, so the version alone does not tell which one is installed.

### Confirmation

The workflow skips tags that already have a fork release and ignores tags with a pre-release suffix.
A manual run on the current stable tag produces a release with `latest.yml`.

## Pros and cons of the options

### Daily scheduled check for a new stable `vX.Y.Z` tag, plus a manual run; versions identical to upstream

- Good, because it runs about once a week in practice.
- Bad, because updates lag upstream by up to a day plus build time.

### Rebuild on nightlies too

- Good, because new features arrive sooner.
- Bad, because many more builds, and nightly code is less stable.

### Manual rebuilds only

- Good, because nothing runs unattended.
- Bad, because I must remember to run it for every release.

### Versions with a fork suffix such as `-dz`

- Good, because the fork build is easy to tell apart.
- Bad, because semver reads the suffix as a pre-release, which confuses the updater's comparison and channel detection.

## More information

- [ADR-0001](0001-ship-dead-zones-from-a-public-fork.md): why there is a fork.
- [ADR-0009](0009-release-every-pushed-change-as-a-dz-build.md) replaces the version-number part
