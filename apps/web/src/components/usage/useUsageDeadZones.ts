import type { UsageDeadZoneSchedule } from "@t3tools/shared/usageDeadZones";

import { usePrimarySettings } from "../../hooks/useSettings";

const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Dead zones from the primary server's settings, read in this device's time zone like the Usage tab. */
export function useUsageDeadZones(): UsageDeadZoneSchedule | undefined {
  const zones = usePrimarySettings((settings) => settings.usageDeadZones);
  return zones.length === 0 ? undefined : { zones, timeZone: localTimeZone };
}
