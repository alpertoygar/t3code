---
status: accepted
date: 2026-12-21
decision-makers: "@alpertoygar"
---

# ADR-0007: Show the promotion banner and credit countdown on web and desktop only

## Context and problem statement

The fork builds the desktop app, which wraps the web UI ([ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)).
The mobile apps are installed from the App Store and Google Play, so a fork patch cannot reach them.
The promotion banner and the reset-credit countdown need a client surface.

## Decision drivers

- Only web and desktop can carry fork changes.
- Phone reminders already arrive as notifications ([ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)).
- `i18n:check` fails on untranslated user-facing copy.

## Considered options

- Web and desktop only, with copy through `i18n:generate`
- Web and desktop plus mobile code
- English-only copy

## Decision outcome

Chosen option: "Web and desktop only, with copy through `i18n:generate`", because it is the only
surface the fork can ship and it keeps the i18n check green.

### Consequences

- Good, because the patch touches only `apps/web` and shared code.
- Good, because `i18n:check` passes without exceptions.
- Bad, because the mobile Usage view shows neither the banner nor the countdown.
- Bad, because the translation files add to the patch size.

### Confirmation

`vp run i18n:check` passes. After the build, I check the Usage window in a real client with a test
promotion and credit in `settings.json`.

## Pros and cons of the options

### Web and desktop only, with copy through `i18n:generate`

- Good, because it ships and passes CI.
- Bad, because mobile has no banner.

### Web and desktop plus mobile code

- Good, because the surfaces would match.
- Bad, because the mobile change could not be installed from the stores.

### English-only copy

- Good, because it is a smaller patch.
- Bad, because `i18n:check` may fail, and it complicates rebases.

## More information

- [ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)
- [ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)
