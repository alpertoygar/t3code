import {
  ScheduledTaskId,
  type ScheduledTask,
  type ScheduledTaskUpsertInput,
  type ServerProvider,
  type UsageReminderTarget,
} from "@t3tools/contracts";
import { resetCreditExpiries } from "@t3tools/shared/usageNotices";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ScheduledTaskService from "./ScheduledTaskService.ts";

const HOUR = 60 * 60 * 1000;
// The id carries the expiry, so a changed expiry is a new task and the old one goes stale.
const ID_PREFIX = "scheduled-task:usage-reminder:";
const taskId = (creditId: string, expiresAt: number, leadHours: number) =>
  ScheduledTaskId.make(`${ID_PREFIX}${expiresAt}:${leadHours}:${creditId}`);

const expiryFormat = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZoneName: "short",
});

/** The Claude accounts' credits. `known` is false when any account could not report them. */
function claudeCredits(providers: ReadonlyArray<ServerProvider>, now: number) {
  const claude = providers.filter(
    (provider) => provider.driver === "claudeAgent" && provider.enabled,
  );
  return {
    known:
      claude.length > 0 &&
      claude.every((provider) => provider.usageLimits?.resetCredits !== undefined),
    credits: claude.flatMap((provider) => {
      const resetCredits = provider.usageLimits?.resetCredits;
      return resetCredits ? resetCreditExpiries(resetCredits, now) : [];
    }),
  };
}

export function planUsageReminders(input: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly target: UsageReminderTarget | undefined;
  readonly leadHours: ReadonlyArray<number>;
  readonly tasks: ReadonlyArray<ScheduledTask>;
  readonly now: number;
}) {
  const { target, now } = input;
  const own = new Map(
    input.tasks.filter((task) => task.id.startsWith(ID_PREFIX)).map((task) => [task.id, task]),
  );
  if (target === undefined) return { upserts: [], deletes: [...own.keys()] };

  const { known, credits } = claudeCredits(input.providers, now);
  const wanted = new Set<ScheduledTaskId>();
  const upserts = new Map<ScheduledTaskId, ScheduledTaskUpsertInput>();
  for (const { creditId, label, expiresAt } of credits) {
    for (const leadHours of input.leadHours) {
      const id = taskId(creditId, expiresAt, leadHours);
      wanted.add(id);
      const existing = own.get(id);
      const runAt = expiresAt - leadHours * HOUR;
      if (existing === undefined) {
        if (runAt <= now) continue;
      } else if (
        // Ran already, or nothing to change.
        existing.lastRunAt !== null ||
        (existing.projectId === target.projectId &&
          existing.modelSelection.instanceId === target.modelSelection.instanceId &&
          existing.modelSelection.model === target.modelSelection.model)
      ) {
        continue;
      }
      const name = `Claude ${(label ?? "usage reset").toLowerCase()}`;
      const title = `${name} expires in ${leadHours}h`;
      upserts.set(id, {
        id,
        title,
        prompt: `Reply with only this reminder and use no tools: "${title}, on ${expiryFormat.format(expiresAt)}. Use it before then."`,
        // A reminder the user switched off stays off.
        enabled: existing?.enabled ?? true,
        schedule: { type: "once", runAt: DateTime.formatIso(DateTime.makeUnsafe(runAt)) },
        projectId: target.projectId,
        modelSelection: target.modelSelection,
        workspaceStrategy: { type: "root" },
        runtimeMode: "approval-required",
        interactionMode: "default",
        threadMode: "new_thread",
        createdBy: "system",
        creationSource: "server",
      });
    }
  }
  const deletes = [...own.keys()].filter((id) => {
    if (wanted.has(id)) return false;
    const [expiresAt, leadHours] = id.slice(ID_PREFIX.length).split(":").map(Number);
    // A failed probe reports no credits, which must not cancel reminders still ahead.
    return known || expiresAt! <= now || !input.leadHours.includes(leadHours!);
  });
  return { upserts: [...upserts.values()], deletes };
}

const make = Effect.gen(function* () {
  const settings = yield* ServerSettings.ServerSettingsService;
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const scheduledTasks = yield* ScheduledTaskService.ScheduledTaskService;
  let lastInput: string | undefined;

  const reconcile = Effect.fn("UsageReminders.reconcile")(function* () {
    const providers = yield* registry.getProviders;
    const { usageReminderTarget: target, usageReminderLeadHours: leadHours } =
      yield* settings.getSettings;
    const now = yield* Clock.currentTimeMillis;
    // Provider snapshots change often; only a change to credits or settings needs the task list.
    const { known, credits } = claudeCredits(providers, now);
    const inputKey = [
      target?.projectId,
      target?.modelSelection.instanceId,
      target?.modelSelection.model,
      leadHours.join(","),
      known,
      ...credits.flatMap((credit) => [credit.creditId, credit.label, credit.expiresAt]),
    ].join("|");
    if (inputKey === lastInput) return;
    const { tasks } = yield* scheduledTasks.list();
    const plan = planUsageReminders({ providers, target, leadHours, tasks, now });
    yield* Effect.forEach(plan.deletes, (id) => scheduledTasks.delete({ id }), { discard: true });
    yield* Effect.forEach(plan.upserts, (task) => scheduledTasks.upsert(task), { discard: true });
    lastInput = inputKey;
  });

  const settingsChanges = yield* settings.subscribeChanges;
  yield* Stream.mergeAll(
    [
      Stream.succeed(undefined),
      Stream.map(settingsChanges, () => undefined),
      Stream.map(registry.streamChanges, () => undefined),
    ],
    { concurrency: "unbounded" },
  ).pipe(
    Stream.runForEach(() =>
      reconcile().pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Could not update usage reset reminders", { cause }),
        ),
      ),
    ),
    Effect.forkScoped,
  );
});

export const layer = Layer.effectDiscard(make);
