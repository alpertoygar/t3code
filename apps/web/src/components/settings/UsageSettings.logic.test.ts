import type { UsageDeadZone, UsagePromotion } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  addLeadHours,
  deadZoneDraft,
  deadZoneFromDraft,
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
