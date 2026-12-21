import type { UsageDeadZone } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { activeMillis } from "./usageDeadZones.ts";
import { elapsedShare, headroomOf, paceOf, paceRemainingPercent } from "./usageLimits.ts";

const HOUR = 60 * 60 * 1000;
const timeZone = "America/Chicago";
// December is CST (UTC-6); 2026-12-14 is a Monday.
const cst = (day: number, hour: number) => Date.UTC(2026, 11, day, hour + 6);
const everyDay = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const nightly: UsageDeadZone = {
  kind: "weekly",
  days: everyDay,
  start: "22:00",
  end: "07:00",
  enabled: true,
};
const active = (from: number, to: number, ...zones: UsageDeadZone[]) =>
  activeMillis(from, to, { zones, timeZone });

describe("activeMillis", () => {
  it("counts wall-clock time when there are no zones", () => {
    expect(active(cst(14, 0), cst(16, 0))).toBe(48 * HOUR);
  });

  it("subtracts a nightly rule that wraps past midnight, including the night before `from`", () => {
    // Mon 00-07, Mon 22-Tue 07, Tue 22-24 are dead.
    expect(active(cst(14, 0), cst(16, 0), nightly)).toBe(30 * HOUR);
  });

  it("fits a 5-hour window across a night", () => {
    expect(active(cst(14, 20), cst(15, 1), nightly)).toBe(2 * HOUR);
  });

  it("only applies weekly rules on their days", () => {
    const weekend: UsageDeadZone = {
      ...nightly,
      days: ["sat", "sun"],
      start: "00:00",
      end: "00:00",
    };
    // Mon 14 to Mon 21: Sat 19 and Sun 20 are dead all day.
    expect(active(cst(14, 0), cst(21, 0), weekend)).toBe(5 * 24 * HOUR);
  });

  it("reads offset-free ranges in the time zone and offset ranges as given", () => {
    const local: UsageDeadZone = {
      kind: "range",
      start: "2026-12-15",
      end: "2026-12-15T12:00",
      enabled: true,
    };
    const utc: UsageDeadZone = {
      ...local,
      start: "2026-12-15T18:00:00Z",
      end: "2026-12-15T20:00:00Z",
    };
    expect(active(cst(14, 0), cst(16, 0), local)).toBe(36 * HOUR);
    expect(active(cst(14, 0), cst(16, 0), utc)).toBe(46 * HOUR);
  });

  it("counts overlapping zones once and ignores disabled ones", () => {
    const week: UsageDeadZone = {
      kind: "range",
      start: "2026-12-15T00:00",
      end: "2026-12-16T00:00",
      enabled: true,
    };
    const disabled: UsageDeadZone = { ...week, start: "2026-12-14", enabled: false };
    // Tue is fully dead; Mon 00-07 and Mon 22-24 add 9 hours.
    expect(active(cst(14, 0), cst(16, 0), nightly, week, disabled)).toBe(15 * HOUR);
  });

  it("returns zero for a fully dead or empty span", () => {
    const allDay: UsageDeadZone = { ...nightly, start: "00:00", end: "00:00" };
    expect(active(cst(14, 0), cst(16, 0), allDay)).toBe(0);
    expect(active(cst(14, 0), cst(14, 0), nightly)).toBe(0);
  });

  it("follows the local clock across DST changes", () => {
    // 2026-03-08 springs forward: the 22:00-07:00 night is 8 real hours.
    const springFrom = Date.UTC(2026, 2, 7, 18); // Sat 12:00 CST
    const springTo = Date.UTC(2026, 2, 8, 17); // Sun 12:00 CDT
    expect(active(springFrom, springTo, nightly)).toBe(springTo - springFrom - 8 * HOUR);
    // 2026-11-01 falls back: the night is 10 real hours.
    const fallFrom = Date.UTC(2026, 9, 31, 17); // Sat 12:00 CDT
    const fallTo = Date.UTC(2026, 10, 1, 18); // Sun 12:00 CST
    expect(active(fallFrom, fallTo, nightly)).toBe(fallTo - fallFrom - 10 * HOUR);
  });
});

describe("pace with dead zones", () => {
  const schedule = { zones: [nightly], timeZone };
  // Mon 20:00 to Tue 01:00 has two active hours, 20:00-22:00.
  const window = {
    id: "five_hour",
    kind: "session",
    label: "Session",
    usedPercent: 50,
    windowDurationMins: 300,
    resetsAt: "2026-12-15T07:00:00.000Z", // Tue 01:00 CST
  } as const;

  it("counts only active time", () => {
    const now = cst(14, 21);
    expect(elapsedShare(window, now)).toBeCloseTo(0.2);
    expect(elapsedShare(window, now, schedule)).toBeCloseTo(0.5);
    expect(paceRemainingPercent(window, now, schedule)).toBe(50);
    expect(paceOf(window, now)).toBe("ahead");
    expect(paceOf(window, now, schedule)).toBe("on");
  });

  it("holds the pace while a dead zone lasts", () => {
    expect(elapsedShare(window, cst(14, 23), schedule)).toBe(1);
    expect(elapsedShare(window, cst(15, 0), schedule)).toBe(1);
  });

  it("falls back to the clock when the whole window is dead", () => {
    const dead = { ...window, resetsAt: "2026-12-15T10:00:00.000Z" };
    expect(elapsedShare(dead, cst(15, 1), schedule)).toBeCloseTo(0.4);
  });

  it("spreads what is left over the remaining active hours", () => {
    // One active hour (21:00-22:00) left for 50%, against 20% an hour around the clock.
    expect(headroomOf(window, cst(14, 21), schedule)).toEqual({
      perHour: 50,
      multiple: 2.5,
      activeHoursLeft: 1,
    });
    // The figure holds still inside a dead zone, where nothing can be spent.
    expect(headroomOf(window, cst(14, 22), schedule)).toBeNull();
  });

  it("has no headroom figure without dead zones or a reset clock", () => {
    expect(headroomOf(window, cst(14, 21))).toBeNull();
    expect(headroomOf({ ...window, resetsAt: undefined }, cst(14, 21), schedule)).toBeNull();
  });
});
