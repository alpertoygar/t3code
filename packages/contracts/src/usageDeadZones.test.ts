import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "./settings.ts";

const decode = Schema.decodeUnknownSync(ServerSettings);

describe("usageDeadZones setting", () => {
  it("defaults to no zones", () => {
    expect(DEFAULT_SERVER_SETTINGS.usageDeadZones).toEqual([]);
  });

  it("keeps valid zones, defaults enabled, and drops unreadable entries", () => {
    const settings = decode({
      usageDeadZones: [
        { kind: "weekly", days: ["mon", "fri"], start: "22:00", end: "07:00", label: "Night" },
        { kind: "range", start: "2026-12-20", end: "2026-12-27T09:30", enabled: false },
        { kind: "weekly", days: [], start: "22:00", end: "07:00" },
        { kind: "weekly", days: ["mon"], start: "25:00", end: "07:00" },
        { kind: "range", start: "next week", end: "2026-12-27" },
      ],
    });
    expect(settings.usageDeadZones).toEqual([
      {
        kind: "weekly",
        days: ["mon", "fri"],
        start: "22:00",
        end: "07:00",
        label: "Night",
        enabled: true,
      },
      { kind: "range", start: "2026-12-20", end: "2026-12-27T09:30", enabled: false },
    ]);
  });
});
