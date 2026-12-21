---
status: accepted
date: 2026-12-21
decision-makers: "@alpertoygar"
---

# ADR-0005: Deliver reset-credit reminders as scheduled tasks

## Context and problem statement

I want a reminder on desktop and on my phone before a spare Claude usage reset expires. Phone pushes
go through T3 Connect's relay, which accepts only agent-activity state shaped like a thread
(`RelayAgentActivityState` has `threadId` and `deepLink`). The relay and the store mobile apps are
upstream's, so the fork cannot add a notification type to either.

## Decision drivers

- Reminders must reach the phone without changing the relay or the mobile apps.
- Desktop and phone should behave like the chat notifications I already get.
- Small patch, cheap to rebase ([ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)).
- The feature must ship before the first credit expires on Dec 25.

## Considered options

- Server-created one-time scheduled tasks that complete as normal threads
- In-app toasts and OS notifications only
- A push to an outside service such as ntfy

## Decision outcome

Chosen option: "Server-created one-time scheduled tasks", because a completed scheduled-task thread
already reaches desktop and phone through the existing chat notification path, with no relay or mobile
change.

### Consequences

- Good, because phone and desktop reminders need no mobile or relay code.
- Good, because editing or removing a credit can update or cancel its tasks through the existing
  scheduled-task service.
- Bad, because each reminder costs one small model turn.
- Bad, because a task needs a project and a model, so a `usageReminderTarget` setting is required
  (see [ADR-0006](0006-promotions-and-reset-credits-as-manual-settings.md)).
- Bad, because phone delivery depends on T3 Connect being linked and completion notifications being on.

### Confirmation

Unit tests cover the planner that decides which tasks to create, update or cancel for a credit list.
After the build, a short-delay test task confirms that the phone receives the push.

## Pros and cons of the options

### Server-created one-time scheduled tasks

- Good, because it reuses the existing notification path on every client.
- Bad, because it spends a model turn per reminder.

### In-app toasts and OS notifications only

- Good, because it costs no model turns.
- Bad, because nothing reaches the phone, and it needs new notification code in the web app.

### A push to an outside service such as ntfy

- Good, because it sends a real notification without a model turn.
- Bad, because it adds an outside service, a secret topic and a second path that behaves unlike chat
  notifications.

## More information

- [ADR-0001](0001-ship-dead-zones-from-a-public-fork.md)
- [ADR-0006](0006-promotions-and-reset-credits-as-manual-settings.md)
- `packages/contracts/src/relay.ts` (`RelayAgentActivityState`)
- `apps/server/src/scheduledTasks/ScheduledTaskService.ts`
