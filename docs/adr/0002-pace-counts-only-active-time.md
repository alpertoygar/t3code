---
status: accepted
date: 2026-12-16
decision-makers: "@alpertoygar"
---

# ADR-0002: Usage pace counts only active time, with a wall-clock fallback

## Context and problem statement

Each usage-limit bar shows a pace tick, a "time left" percentage and an ahead / on / under verdict.
All of them come from one function, `elapsedShare(window, now)` in `packages/shared/src/usageLimits.ts`,
which uses wall-clock time. When I sleep or the PC is off for a week, the expected pace keeps rising,
so the bar says I am "under" pace when I simply was not working.

## Decision drivers

- Pace should reflect the time I can actually work.
- "Used %" comes from the provider and must stay as reported.
- Keep the patch small so rebasing on upstream stays cheap.
- Predictable behavior: no guessing whether I was working.

## Considered options

- Active-time share with a wall-clock fallback when the whole window is dead
- Active-time share that hides the pace when the whole window is dead
- Active-time share that switches a zone off when usage is detected inside it
- Keep wall-clock pace

## Decision outcome

Chosen option: "Active-time share with a wall-clock fallback when the whole window is dead", because it
changes only the pace math in one place, keeps the provider's "used %" untouched, and always shows a pace.

`elapsedShare = activeMillis(windowStart, now) / activeMillis(windowStart, resetsAt)`, where
`activeMillis` subtracts the union of all dead intervals. Dead zones are weekly rules (days plus a time
range that may wrap past midnight) and one-off date ranges, in the app's usage time zone. One global list
applies to all providers and windows. Detection is strict: working inside a dead zone does not end it.

### Consequences

- Good, because the pace tick, "time left" and the verdict on the Limits tab and in the small meters all follow, since they share `elapsedShare`.
- Good, because with no zones the result equals the old wall-clock share, so existing behavior is unchanged.
- Bad, because work done inside a dead zone shows as "ahead" (strict mode).
- Bad, because the Daily cost chart, Totals and Breakdown do not change (they show real spend).

### Confirmation

Unit tests for `activeMillis` (nightly wrap, ranges, overlaps, fully dead window, DST, 5-hour window)
and the existing `usageLimits` tests passing unchanged with an empty zone list.

## Pros and cons of the options

### Active-time share with a wall-clock fallback when the whole window is dead

- Good, because a pace is always shown.
- Bad, because inside a fully dead window the pace moves even though no active time passes.

### Active-time share that hides the pace when the whole window is dead

- Good, because it never shows a pace that ignores the zones.
- Bad, because the bar loses its tick, which looks like a bug.

### Active-time share that switches a zone off when usage is detected inside it

- Good, because unplanned work would move the pace.
- Bad, because it needs usage-event tracking and heuristics, and the result is hard to predict.

### Keep wall-clock pace

- Good, because there is nothing to build.
- Bad, because the pace stays misleading after nights and days off.

## More information

- [ADR-0003](0003-dead-zones-setting-edited-as-json-first.md): where the zones are stored.
