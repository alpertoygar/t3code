---
status: accepted
date: 2026-12-21
decision-makers: "@alpertoygar"
---

# ADR-0008: Read reset credits from the provider instead of a manual setting

## Context and problem statement

[ADR-0006](0006-promotions-and-reset-credits-as-manual-settings.md) made reset credits a hand-written
`resetCredits` list, on the premise that the app cannot detect them. That premise is wrong. The server
already reads Claude's reset grants and their expiry (`claudeResetCredits.ts`) and publishes them on
the provider snapshot, and the Usage window already shows the count and time left.

## Decision drivers

- Reminders must follow the real expiry.
- Small patch ([ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)).
- The same credit should not show twice.

## Considered options

- Detected credits only
- Detected credits plus a manual list
- Manual list only, as in ADR-0006

## Decision outcome

Chosen option: "Detected credits only", because the expiry is already there and nothing has to be
typed. This replaces the reset-credit half of ADR-0006. Promotions and `usageReminderTarget` stay as
decided there.

### Consequences

- Good, because there is no `resetCredits` setting and no new countdown row.
- Good, because reminders follow a used or changed credit by themselves.
- Bad, because detection needs usage access, a saved Claude sign-in and a platform other than macOS.
- Bad, because a credit Claude reports as not usable now has no reminders until it becomes usable.
- Bad, because it depends on an undocumented Anthropic endpoint.

### Confirmation

Planner unit tests take provider credits as input. After the build, I check that the Usage window shows
the credit and that its reminder tasks exist.

## Pros and cons of the options

### Detected credits only

- Good, because it adds no setting and cannot disagree with the Usage window.
- Bad, because hidden credits cannot be added by hand.

### Detected credits plus a manual list

- Good, because it covers hidden credits.
- Bad, because the two sources need de-duplication.

### Manual list only, as in ADR-0006

- Good, because it works on any platform.
- Bad, because the expiry is typed by hand and can show the same credit twice.

## More information

- [ADR-0005](0005-deliver-reset-reminders-as-scheduled-tasks.md)
- [ADR-0006](0006-promotions-and-reset-credits-as-manual-settings.md)
- `apps/server/src/provider/claudeResetCredits.ts`
