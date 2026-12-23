---
status: accepted
date: 2026-12-21
decision-makers: "@alpertoygar"
---

# ADR-0006: Keep promotions and reset credits as manual settings

## Context and problem statement

Claude runs promotions (for example 2x usage until Jan 3) and grants one-time usage resets that
expire. The Agent SDK's `get_usage` response and rate-limit events carry only `utilization` and
`resets_at` per window, so the app cannot detect a promotion or a reset credit. I still want a banner
for the first and an expiry countdown with reminders for the second.

## Decision drivers

- Neither fact is available from the SDK.
- Small patch with no new UI, as for dead zones ([ADR-0003](0003-dead-zones-setting-edited-as-json-first.md)).
- Edits apply without a restart.
- The feature must ship before Dec 25.

## Considered options

- Two `ServerSettings` lists, `promotions` and `resetCredits`, plus a `usageReminderTarget`, edited in `settings.json`
- One combined `usageNotices` list
- Scrape Anthropic's announcement pages
- A settings screen now

## Decision outcome

Chosen option: "Two settings lists plus `usageReminderTarget`, edited in `settings.json`", because the
two kinds need different fields, the file watcher already applies edits live, and no UI or detection
code is needed.

### Consequences

- Good, because the patch adds schema fields and display code only.
- Good, because a credit entry drives its reminders: `{ label, expiresAt }` becomes 48h, 24h and 3h
  tasks ([ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)).
- Good, because expired entries are ignored and pruned on edit, as for dead zones.
- Bad, because I must write each promotion and credit by hand, and a typo is rejected by validation.
- Bad, because without `usageReminderTarget` (a project and a cheap model) no reminders are created and
  the countdown row shows a hint.
- Bad, because reminder lead times are fixed at 48h, 24h and 3h (replaced by
  [ADR-0010](0010-edit-usage-settings-in-a-settings-page.md)).

### Confirmation

Schema tests decode valid entries, reject invalid ones and default to empty lists. Logic tests cover
time left and the active window of a promotion.

## Pros and cons of the options

### Two settings lists plus `usageReminderTarget`, edited in `settings.json`

- Good, because each list has its own fields and nothing is inferred.
- Bad, because it needs hand-written JSON until a UI exists.

### One combined `usageNotices` list

- Good, because it needs one field and one display path.
- Bad, because promotions and credits differ (start date, reminders), so the entry needs a kind and
  optional fields.

### Scrape Anthropic's announcement pages

- Good, because it would be automatic.
- Bad, because it breaks when the page changes and adds a network dependency the app does not have.

### A settings screen now

- Good, because no JSON editing.
- Bad, because it needs UI, mobile and translation work; planned as a later project for promotions,
  credits and dead zones together.

## More information

- [ADR-0003](0003-dead-zones-setting-edited-as-json-first.md)
- [ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)
- [ADR-0008](0008-detect-reset-credits-from-the-provider.md) replaces the reset-credit half
- [ADR-0010](0010-edit-usage-settings-in-a-settings-page.md) adds the settings page
- `apps/server/src/provider/claudeUsageLimits.ts`
