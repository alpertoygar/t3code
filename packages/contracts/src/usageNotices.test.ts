import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "./settings.ts";

const decode = Schema.decodeUnknownSync(ServerSettings);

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
});
