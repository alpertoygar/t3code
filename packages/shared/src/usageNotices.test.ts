import { describe, expect, it } from "vite-plus/test";

import { activePromotions, resetCreditExpiries } from "./usageNotices.ts";

const now = Date.parse("2026-12-22T12:00:00Z");

describe("activePromotions", () => {
  it("keeps only running promotions, reading bare dates in the time zone", () => {
    const active = activePromotions(
      [
        { label: "later end", end: "2027-01-03" },
        { label: "not started", start: "2026-12-23", end: "2027-01-03" },
        { label: "ended", end: "2026-12-22T11:00Z" },
        { label: "sooner end", start: "2026-12-22T14:00", end: "2026-12-24" },
      ],
      now,
      "Europe/Istanbul",
    );
    expect(active).toEqual([
      { label: "sooner end", endsAt: Date.parse("2026-12-23T21:00:00Z") },
      { label: "later end", endsAt: Date.parse("2027-01-02T21:00:00Z") },
    ]);
  });
});

describe("resetCreditExpiries", () => {
  it("lists each kind that is still to expire", () => {
    const option = { label: "Full reset", description: "Refills.", availableCount: 1 };
    expect(
      resetCreditExpiries(
        {
          availableCount: 3,
          options: [
            { ...option, creditId: "a", expiresAt: "2026-12-25T00:00:00Z" },
            { ...option, creditId: "gone", expiresAt: "2026-12-21T00:00:00Z" },
            { ...option, creditId: "forever" },
          ],
        },
        now,
      ),
    ).toEqual([
      { creditId: "a", label: "Full reset", expiresAt: Date.parse("2026-12-25T00:00:00Z") },
    ]);
  });

  it("falls back to the next expiry and reports nothing without banked credits", () => {
    const nextExpiresAt = "2026-12-25T00:00:00Z";
    expect(resetCreditExpiries({ availableCount: 1, nextExpiresAt }, now)).toHaveLength(1);
    expect(resetCreditExpiries({ availableCount: 0, nextExpiresAt }, now)).toEqual([]);
  });
});
