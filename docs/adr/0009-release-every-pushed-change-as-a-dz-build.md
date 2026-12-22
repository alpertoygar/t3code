---
status: accepted
date: 2026-12-21
decision-makers: "@alpertoygar"
---

# ADR-0009: Release every pushed change as a `-dz.N` build of the next patch

## Context and problem statement

[ADR-0004](0004-rebuild-on-stable-tags-with-upstream-versions.md) releases the fork only when upstream
tags a new stable version. A change to the patch itself then has no new version, so the installed app
is never offered it. Rebuilding the same version with `force` replaces the files but not the version.

## Decision drivers

- A change to the patch reaches the installed app through its own updater.
- A later upstream release must still count as newer than any fork build.
- No added updater code to rebase on every upstream release.
- A failed rebase, test or check must not ship.

## Considered options

- Release every non-docs push as `<next patch>-dz.N`
- Release `<next patch>-dz.N` only on a manual run
- Keep upstream version numbers and install rebuilds by hand

## Decision outcome

Chosen option: "Release every non-docs push as `<next patch>-dz.N`", because the push is already the
release decision and the unchanged updater offers the build.

- A new upstream stable tag without a fork release is published under upstream's number.
- Otherwise a push, or a manual run with `force`, publishes `<next patch>-dz.<highest N + 1>`. The
  daily run does nothing.
- semver orders `0.1.17 < 0.1.18-dz.N < 0.1.18`, so upstream's next release replaces the fork build.
- The app offers the update and I click. It does not install by itself.
- The gate is the fork's own tests plus format, lint and type check, not upstream's full suite.
- Old releases stay on GitHub. To roll back, I `git revert` and push.

This replaces the version-number part of ADR-0004. Its daily check and manual run stay.

### Consequences

- Good, because each pushed change shows up in the app as an update.
- Good, because fork builds are easy to tell apart from official ones.
- Bad, because unfinished work must stay unpushed.
- Bad, because a `-dz` version has no matching upstream package, so SSH remotes do not work on these
  builds. I do not use SSH.
- Bad, because releases accumulate.

### Confirmation

The workflow fails unless `latest.yml` exists and holds the version it chose. After the first run, the
release is GitHub's "Latest" and the installed app offers it.

## Pros and cons of the options

### Release every non-docs push as `<next patch>-dz.N`

- Good, because no extra step is needed after the push.
- Bad, because every push costs a build.

### Release `<next patch>-dz.N` only on a manual run

- Good, because pushes are free of side effects.
- Bad, because I must remember to run the workflow, or the app stays on the old build.

### Keep upstream version numbers and install rebuilds by hand

- Good, because nothing changes.
- Bad, because the updater never offers a rebuild of an installed version.

## More information

- [ADR-0001](0001-ship-dead-zones-from-a-public-fork.md): why there is a fork.
- [ADR-0004](0004-rebuild-on-stable-tags-with-upstream-versions.md)
- Rejected version forms: `0.1.1701` is above every official version, `0.1.17.1` is not valid semver,
  `0.1.17+1` counts as equal to `0.1.17`, and `0.1.17-1` counts as older.
