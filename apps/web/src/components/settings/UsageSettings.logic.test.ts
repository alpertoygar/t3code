import type { ServerProvider, UsageDeadZone, UsagePromotion } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  addLeadHours,
  claudeWeeklyReset,
  deadZoneDraft,
  deadZoneFromDraft,
  deadZoneWeek,
  promotionDraft,
  promotionFromDraft,
} from "./UsageSettings.logic";

describe("dead zone forms", () => {
  it("round-trips a weekly zone and keeps it switched off", () => {
    const zone: UsageDeadZone = {
      kind: "weekly",
      days: ["mon", "sun"],
      start: "22:00",
      end: "06:00",
      enabled: false,
    };
    expect(deadZoneFromDraft(deadZoneDraft(zone), "UTC", zone)).toEqual({ entry: zone });
    const draft = { ...deadZoneDraft(zone), label: " Nights ", days: ["sun", "tue"] as const };
    expect(deadZoneFromDraft(draft, "UTC", zone)).toEqual({
      entry: { ...zone, label: "Nights", days: ["tue", "sun"] },
    });
    expect(deadZoneFromDraft({ ...draft, days: [] }, "UTC")).toEqual({ error: "days" });
    expect(deadZoneFromDraft({ ...draft, start: "" }, "UTC")).toEqual({ error: "time" });
  });

  it("keeps the stored text of an untouched one-time field", () => {
    const zone: UsageDeadZone = {
      kind: "range",
      start: "2027-02-02",
      end: "2027-02-09T09:00:00",
      enabled: true,
    };
    const draft = deadZoneDraft(zone);
    expect(draft).toMatchObject({ from: "2027-02-02T00:00", to: "2027-02-09T09:00" });
    expect(deadZoneFromDraft(draft, "UTC", zone)).toEqual({ entry: zone });
    expect(deadZoneFromDraft({ ...draft, to: "2027-02-10T09:00" }, "UTC", zone)).toEqual({
      entry: { ...zone, end: "2027-02-10T09:00" },
    });
    expect(deadZoneFromDraft({ ...draft, to: draft.from }, "UTC", zone)).toEqual({
      error: "order",
    });
  });
});

describe("promotion forms", () => {
  it("leaves out an empty start and asks for a label and an end after it", () => {
    const draft = { label: "2x usage", from: "", to: "2027-01-03T16:00" };
    expect(promotionFromDraft(draft, "UTC")).toEqual({
      entry: { label: "2x usage", end: "2027-01-03T16:00" },
    });
    expect(promotionFromDraft({ ...draft, label: " " }, "UTC")).toEqual({ error: "label" });
    expect(promotionFromDraft({ ...draft, to: "" }, "UTC")).toEqual({ error: "time" });
    expect(promotionFromDraft({ ...draft, from: "2027-01-04T00:00" }, "UTC")).toEqual({
      error: "order",
    });
  });

  it("keeps a stored offset that the form cannot show", () => {
    const promotion: UsagePromotion = { label: "2x", end: "2027-01-03T16:00:00-08:00" };
    expect(promotionFromDraft(promotionDraft(promotion), "UTC", promotion)).toEqual({
      entry: promotion,
    });
  });
});

describe("addLeadHours", () => {
  it("adds a new positive whole number of hours, longest first", () => {
    expect(addLeadHours([48, 3], "24")).toEqual([48, 24, 3]);
    for (const input of ["", "0", "1.5", "-2", "3", "721"]) {
      expect(addLeadHours([48, 3], input)).toBeNull();
    }
    expect(addLeadHours([1, 2, 3, 4, 5, 6, 7, 8], "9")).toBeNull();
  });
});

describe("dead zone week", () => {
  const night: UsageDeadZone = {
    kind: "weekly",
    label: "Night",
    days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    start: "23:00",
    end: "07:00",
    enabled: true,
  };

  it("keeps wall-clock positions and real hours across a DST change", () => {
    const week = deadZoneWeek(Date.parse("2027-03-10T18:00:00Z"), null, {
      zones: [night, { ...night, label: "Lie-in", start: "06:00", end: "08:00" }],
      timeZone: "America/Chicago",
    });
    expect(week.rows).toHaveLength(7);
    expect(week.totalHours).toBe(167);
    // Nine dead hours a day, less the one that Sunday skips.
    expect(week.activeHours).toBe(167 - (7 * 9 - 1));
    const sunday = week.rows[6]!;
    expect(
      sunday.dead.map(({ left, width }) => [Math.round(left * 24), Math.round(width * 24)]),
    ).toEqual([
      [0, 8],
      [23, 1],
    ]);
    expect(sunday.dead[0]!.labels).toEqual(["Night", "Lie-in"]);
  });

  it("ends at the next reset and marks time outside the window", () => {
    const week = deadZoneWeek(
      Date.parse("2026-12-23T20:00:00Z"),
      // Two weeks old, so it rolls forward.
      Date.parse("2026-12-15T23:00:00Z"),
      { zones: [night], timeZone: "UTC" },
    );
    expect(new Date(week.to).toISOString()).toBe("2026-12-29T23:00:00.000Z");
    expect(week.rows).toHaveLength(8);
    expect(week.totalHours).toBe(168);
    expect(week.activeHours).toBe(112);
    expect(week.rows[0]!.inside.left * 24).toBe(23);
    expect(week.rows[0]!.dead.map((segment) => segment.outside)).toEqual([true, false]);
    expect(week.rows[7]!.dead.map((segment) => segment.outside)).toEqual([false, true]);
  });

  it("takes the weekly reset of the default Claude instance", () => {
    const provider = (instanceId: string, resetsAt?: string) =>
      ({
        instanceId,
        driver: "claudeAgent",
        usageLimits: { windows: [{ id: "seven_day", resetsAt }] },
      }) as unknown as ServerProvider;
    const other = provider("work", "2027-01-02T00:00:00Z");
    expect(claudeWeeklyReset([other, provider("claudeAgent", "2027-01-01T00:00:00Z")])).toBe(
      Date.parse("2027-01-01T00:00:00Z"),
    );
    expect(claudeWeeklyReset([provider("claudeAgent"), other])).toBe(
      Date.parse("2027-01-02T00:00:00Z"),
    );
    expect(claudeWeeklyReset([])).toBeNull();
  });
});
