---
status: accepted
date: 2026-12-16
decision-makers: "@alpertoygar"
---

# ADR-0003: Store dead zones in server settings, edited as JSON first

## Context and problem statement

Dead zones ([ADR-0002](0002-pace-counts-only-active-time.md)) need a place to live and a way to edit
them. `ServerSettings` (`packages/contracts/src/settings.ts`) is stored in `~/.t3/userdata/settings.json`,
the server watches that file and reloads it live, and the settings reach every client.

## Decision drivers

- Small patch, cheap to rebase.
- One global list for all providers and windows.
- Edits take effect without a restart.

## Considered options

- A `usageDeadZones` field in `ServerSettings`, edited in `settings.json`; settings screen later if needed
- A settings screen now

## Decision outcome

Chosen option: "A `usageDeadZones` field in `ServerSettings`, edited in `settings.json`", because it adds
one schema field with validation and an empty default, and needs no UI code or translations.

### Consequences

- Good, because the patch stays small and touches no UI.
- Good, because the existing settings file watcher applies edits live.
- Bad, because editing means hand-writing JSON; a typo is rejected by validation.

### Confirmation

Schema tests decode a valid list, reject an invalid entry, and default to an empty list.

## Pros and cons of the options

### A `usageDeadZones` field in `ServerSettings`, edited in `settings.json`

- Good, because it reuses the existing settings storage, validation and live reload.
- Bad, because there is no visual editor.

### A settings screen now

- Good, because it is easier to use.
- Bad, because it adds UI, i18n and more files to rebase on every upstream release.

## More information

- [ADR-0002](0002-pace-counts-only-active-time.md): how the zones change the pace.
