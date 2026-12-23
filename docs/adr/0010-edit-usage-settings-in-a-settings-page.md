---
status: accepted
date: 2026-12-23
decision-makers: "@alpertoygar"
---

# ADR-0010: Edit the usage settings in a settings page, with chosen reminder lead times

## Context and problem statement

Dead zones ([ADR-0003](0003-dead-zones-setting-edited-as-json-first.md)), promotions and the reminder
target ([ADR-0006](0006-promotions-and-reset-credits-as-manual-settings.md)) could only be edited by
hand in `settings.json`, and both records left a settings screen for later. Reminder lead times were
fixed at 48h, 24h and 3h ([ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)).

## Decision drivers

- No hand-written JSON.
- Edits reach the server that reads them.
- Small patch, cheap to rebase ([ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)).

## Considered options

- A "Usage" settings page on web and desktop, plus a `usageReminderLeadHours` setting
- The page, with fixed lead times
- Keep editing `settings.json`

## Decision outcome

Chosen option: "A 'Usage' settings page on web and desktop, plus a `usageReminderLeadHours` setting",
because the schemas and the live reload already exist, so the page only needs to write them.

Dead zones and promotions are written to the primary environment, where the Usage window reads them.
The reminder target and lead times are written to the environment picked in Settings, where its
reminder tasks run. Lead times are up to eight different whole hours from 1 to 720, default 48, 24
and 3; an empty list means no reminders.

### Consequences

- Good, because the settings are validated as they are typed.
- Good, because removing a lead time removes its pending task, even while the provider cannot report
  its credits.
- Bad, because the page adds UI and translations to rebase on every upstream release.
- Bad, because mobile cannot edit these settings
  ([ADR-0007](0007-show-usage-notices-on-web-and-desktop-only.md)).

### Confirmation

Tests cover decoding the lead times, patching the settings, the planner with chosen lead times and the
form-to-entry conversion. One pass in a real client covers the page.

## Pros and cons of the options

### A "Usage" settings page on web and desktop, plus a `usageReminderLeadHours` setting

- Good, because everything about the fork's usage features is edited in one place.
- Bad, because it is the largest of the options.

### The page, with fixed lead times

- Good, because the planner does not change.
- Bad, because the useful warning time depends on how often I open the app.

### Keep editing `settings.json`

- Good, because it adds no code.
- Bad, because a typo silently drops an entry.

## More information

- [ADR-0003](0003-dead-zones-setting-edited-as-json-first.md)
- [ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)
- [ADR-0006](0006-promotions-and-reset-credits-as-manual-settings.md)
- `apps/web/src/components/settings/UsageSettings.tsx`
