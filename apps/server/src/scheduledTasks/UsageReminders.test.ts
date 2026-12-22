import {
  ProjectId,
  ProviderInstanceId,
  type ScheduledTask,
  type ServerProvider,
  type ServerProviderResetCredits,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { planUsageReminders } from "./UsageReminders.ts";

const now = Date.parse("2026-12-22T12:00:00Z");
const target = {
  projectId: ProjectId.make("project-1"),
  modelSelection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "haiku" },
};
const claude = (resetCredits?: ServerProviderResetCredits) =>
  ({
    driver: "claudeAgent",
    enabled: true,
    usageLimits: { resetCredits },
  }) as unknown as ServerProvider;
// 36 hours ahead, so the 48h reminder is already past.
const credit = { availableCount: 1, nextCreditId: "g1", nextExpiresAt: "2026-12-24T00:00:00Z" };

const plan = (input: Partial<Parameters<typeof planUsageReminders>[0]>) =>
  planUsageReminders({ providers: [claude(credit)], target, tasks: [], now, ...input });

/** The tasks as stored after `plan` ran them. */
const saved = (patch: Partial<ScheduledTask> = {}) =>
  plan({}).upserts.map((task) => ({ ...task, lastRunAt: null, ...patch }) as ScheduledTask);

describe("planUsageReminders", () => {
  it("creates the reminders still ahead", () => {
    expect(plan({}).upserts.map((task) => task.schedule)).toEqual([
      { type: "once", runAt: "2026-12-23T00:00:00.000Z" },
      { type: "once", runAt: "2026-12-23T21:00:00.000Z" },
    ]);
    expect(plan({ tasks: saved() })).toEqual({ upserts: [], deletes: [] });
  });

  it("moves pending reminders to a new target but leaves run ones", () => {
    const moved = { ...target, projectId: ProjectId.make("project-2") };
    expect(plan({ tasks: saved({ enabled: false }), target: moved }).upserts).toMatchObject([
      { projectId: "project-2", enabled: false },
      { projectId: "project-2", enabled: false },
    ]);
    const ran = saved({ lastRunAt: "2026-12-23T00:00:00Z" });
    expect(plan({ tasks: ran, target: moved }).upserts).toEqual([]);
  });

  it("cancels when the credit is used or the target is removed, not when a probe fails", () => {
    const tasks = saved();
    const ids = tasks.map((task) => task.id);
    expect(plan({ tasks, providers: [claude({ availableCount: 0 })] }).deletes).toEqual(ids);
    expect(plan({ tasks, target: undefined }).deletes).toEqual(ids);
    expect(plan({ tasks, providers: [claude()] }).deletes).toEqual([]);
    const afterExpiry = Date.parse("2026-12-24T00:00:00Z");
    expect(plan({ tasks, providers: [claude()], now: afterExpiry }).deletes).toEqual(ids);
  });
});
