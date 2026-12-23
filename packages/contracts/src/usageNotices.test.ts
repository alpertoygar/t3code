import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_SERVER_SETTINGS, ServerSettings, ServerSettingsPatch } from "./settings.ts";

const decode = Schema.decodeUnknownSync(ServerSettings);
const decodePatch = Schema.decodeUnknownSync(ServerSettingsPatch);

describe("usage notice settings", () => {
  it("defaults to no promotions or reminder target", () => {
    expect(DEFAULT_SERVER_SETTINGS.promotions).toEqual([]);
    expect(DEFAULT_SERVER_SETTINGS.usageReminderTarget).toBeUndefined();
  });

  it("keeps valid entries and drops unreadable ones", () => {
    const settings = decode({
      promotions: [
        { label: "2x usage", start: "2026-12-20", end: "2027-01-03" },
        { label: "2x usage", end: "next month" },
        { end: "2027-01-03" },
      ],
      usageReminderTarget: {
        projectId: "project-1",
        modelSelection: { instanceId: "claudeAgent", model: "claude-haiku-5-5" },
      },
    });
    expect(settings.promotions).toEqual([
      { label: "2x usage", start: "2026-12-20", end: "2027-01-03" },
    ]);
    expect(settings.usageReminderTarget?.projectId).toBe("project-1");
  });

  it("ignores an unreadable reminder target without failing the settings", () => {
    expect(decode({ usageReminderTarget: { projectId: "" } }).usageReminderTarget).toBeUndefined();
  });

  it("reads lead times, falling back to the defaults for unusable ones", () => {
    const leadHours = (usageReminderLeadHours?: unknown) =>
      decode({ usageReminderLeadHours }).usageReminderLeadHours;
    expect(DEFAULT_SERVER_SETTINGS.usageReminderLeadHours).toEqual([48, 24, 3]);
    expect(leadHours([72, 1])).toEqual([72, 1]);
    expect(leadHours([])).toEqual([]);
    expect(leadHours([3, 3])).toEqual([48, 24, 3]);
    expect(leadHours([0])).toEqual([48, 24, 3]);
  });

  it("takes usage settings in a patch, with null clearing the reminder target", () => {
    expect(decodePatch({ usageReminderTarget: null }).usageReminderTarget).toBeNull();
    expect(decodePatch({ usageReminderLeadHours: [6] }).usageReminderLeadHours).toEqual([6]);
    for (const usageReminderLeadHours of [[0], [1.5], [3, 3], [721]]) {
      expect(() => decodePatch({ usageReminderLeadHours })).toThrow();
    }
  });
});
