import type { UsageDeadZone, UsageDeadZoneWeekday } from "@t3tools/contracts";

/** Dead zones plus the IANA zone their wall-clock times are read in. */
export interface UsageDeadZoneSchedule {
  readonly zones: readonly UsageDeadZone[];
  readonly timeZone: string;
}

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS: readonly UsageDeadZoneWeekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The instant's wall clock in `timeZone`, encoded as if that wall clock were UTC. */
export function wallClock(at: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(at)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour!,
    parts.minute!,
    parts.second!,
  );
}

function offsetAt(at: number, timeZone: string): number {
  return wallClock(Math.floor(at / 1000) * 1000, timeZone) - Math.floor(at / 1000) * 1000;
}

/** Converts a wall-clock time (encoded as UTC) to an instant; a time inside a DST gap lands next to it. */
export function fromWallClock(wall: number, timeZone: string): number {
  const first = wall - offsetAt(wall, timeZone);
  return wall - offsetAt(first, timeZone);
}

const OFFSET_SUFFIX = /(Z|[+-]\d{2}:\d{2})$/;

/** Epoch millis of a date or date-time; one without an offset is read in `timeZone`. */
export function parseInstant(value: string, timeZone: string): number {
  if (OFFSET_SUFFIX.test(value)) return Date.parse(value);
  const wall = Date.parse(value.includes("T") ? `${value}Z` : `${value}T00:00Z`);
  return Number.isFinite(wall) ? fromWallClock(wall, timeZone) : Number.NaN;
}

function minutesOf(clock: string): number {
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
}

function weeklyIntervals(
  zone: Extract<UsageDeadZone, { kind: "weekly" }>,
  from: number,
  to: number,
  timeZone: string,
): Array<readonly [number, number]> {
  const start = minutesOf(zone.start) * 60_000;
  const endMinutes = minutesOf(zone.end) * 60_000;
  const end = endMinutes <= start ? endMinutes + DAY : endMinutes;
  const days = new Set(zone.days);
  const intervals: Array<readonly [number, number]> = [];
  // Start a day early so a zone that wraps past midnight into `from` is included.
  const firstDay = Math.floor(wallClock(from, timeZone) / DAY) * DAY - DAY;
  const lastDay = Math.floor(wallClock(to, timeZone) / DAY) * DAY;
  for (let day = firstDay; day <= lastDay; day += DAY) {
    // 1970-01-01 was a Thursday.
    if (!days.has(WEEKDAYS[(day / DAY + 4) % 7]!)) continue;
    intervals.push([fromWallClock(day + start, timeZone), fromWallClock(day + end, timeZone)]);
  }
  return intervals;
}

export function deadIntervals(
  from: number,
  to: number,
  schedule: UsageDeadZoneSchedule,
): Array<readonly [number, number]> {
  return schedule.zones.flatMap((zone) => {
    if (!zone.enabled) return [];
    if (zone.kind === "weekly") return weeklyIntervals(zone, from, to, schedule.timeZone);
    return [
      [parseInstant(zone.start, schedule.timeZone), parseInstant(zone.end, schedule.timeZone)],
    ] as const;
  });
}

/** Milliseconds in `[from, to)` outside every enabled dead zone; overlapping zones count once. */
export function activeMillis(from: number, to: number, schedule: UsageDeadZoneSchedule): number {
  if (!(to > from)) return 0;
  const clipped = deadIntervals(from, to, schedule)
    .map(([start, end]) => [Math.max(start, from), Math.min(end, to)] as const)
    .filter(([start, end]) => end > start)
    .sort((left, right) => left[0] - right[0]);
  let dead = 0;
  let coveredUntil = from;
  for (const [start, end] of clipped) {
    dead += Math.max(0, end - Math.max(start, coveredUntil));
    coveredUntil = Math.max(coveredUntil, end);
  }
  return to - from - dead;
}
