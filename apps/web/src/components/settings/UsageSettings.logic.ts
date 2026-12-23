import {
  UsageDeadZone,
  UsageDeadZoneWeekday,
  UsagePromotion,
  UsageReminderLeadHours,
  defaultInstanceIdForDriver,
  type ServerProvider,
} from "@t3tools/contracts";
import {
  activeMillis,
  deadIntervals,
  fromWallClock,
  parseInstant,
  wallClock,
  type UsageDeadZoneSchedule,
} from "@t3tools/shared/usageDeadZones";
import * as Schema from "effect/Schema";

import { toDateTimeLocalValue } from "./scheduledTasksSettings.logic";

export const WEEKDAYS = UsageDeadZoneWeekday.literals;

export type EntryError = "label" | "days" | "time" | "order";
type EntryResult<T> = { readonly entry: T } | { readonly error: EntryError };

export interface DeadZoneDraft {
  readonly label: string;
  readonly kind: UsageDeadZone["kind"];
  readonly days: ReadonlyArray<UsageDeadZoneWeekday>;
  /** `HH:MM`, for a weekly zone. */
  readonly start: string;
  readonly end: string;
  /** `datetime-local` values, for a one-time zone. */
  readonly from: string;
  readonly to: string;
}

export interface PromotionDraft {
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

/** A stored date or date-time as a `datetime-local` value, on this device's clock. */
function toLocalInput(value: string | undefined): string {
  if (value === undefined) return "";
  if (/(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : toDateTimeLocalValue(date);
  }
  return value.includes("T") ? value.slice(0, 16) : `${value}T00:00`;
}

// An untouched field keeps its stored text, so an offset or a date-only value survives an edit.
const fromLocalInput = (input: string, stored: string | undefined) =>
  stored !== undefined && toLocalInput(stored) === input ? stored : input;

const isDeadZone = Schema.is(UsageDeadZone);
const isPromotion = Schema.is(UsagePromotion);

export function deadZoneDraft(zone?: UsageDeadZone): DeadZoneDraft {
  const weekly = zone?.kind === "weekly" ? zone : undefined;
  const range = zone?.kind === "range" ? zone : undefined;
  return {
    label: zone?.label ?? "",
    kind: zone?.kind ?? "weekly",
    days: weekly?.days ?? WEEKDAYS,
    start: weekly?.start ?? "01:00",
    end: weekly?.end ?? "08:00",
    from: toLocalInput(range?.start),
    to: toLocalInput(range?.end),
  };
}

export function deadZoneFromDraft(
  draft: DeadZoneDraft,
  timeZone: string,
  original?: UsageDeadZone,
): EntryResult<UsageDeadZone> {
  const label = draft.label.trim();
  const shared = { ...(label ? { label } : {}), enabled: original?.enabled ?? true };
  if (draft.kind === "weekly") {
    if (draft.days.length === 0) return { error: "days" };
    const entry = {
      ...shared,
      kind: "weekly" as const,
      days: WEEKDAYS.filter((day) => draft.days.includes(day)),
      start: draft.start,
      end: draft.end,
    };
    return isDeadZone(entry) ? { entry } : { error: "time" };
  }
  const stored = original?.kind === "range" ? original : undefined;
  const entry = {
    ...shared,
    kind: "range" as const,
    start: fromLocalInput(draft.from, stored?.start),
    end: fromLocalInput(draft.to, stored?.end),
  };
  if (!isDeadZone(entry)) return { error: "time" };
  return parseInstant(entry.end, timeZone) > parseInstant(entry.start, timeZone)
    ? { entry }
    : { error: "order" };
}

export function promotionDraft(promotion?: UsagePromotion): PromotionDraft {
  return {
    label: promotion?.label ?? "",
    from: toLocalInput(promotion?.start),
    to: toLocalInput(promotion?.end),
  };
}

export function promotionFromDraft(
  draft: PromotionDraft,
  timeZone: string,
  original?: UsagePromotion,
): EntryResult<UsagePromotion> {
  const label = draft.label.trim();
  if (!label) return { error: "label" };
  const entry = {
    label,
    ...(draft.from ? { start: fromLocalInput(draft.from, original?.start) } : {}),
    end: fromLocalInput(draft.to, original?.end),
  };
  if (!isPromotion(entry)) return { error: "time" };
  const end = parseInstant(entry.end, timeZone);
  if (entry.start !== undefined && !(end > parseInstant(entry.start, timeZone))) {
    return { error: "order" };
  }
  return { entry };
}

const isLeadHours = Schema.is(UsageReminderLeadHours);

/** `leadHours` with the typed one added, longest first; null when it cannot be added. */
export function addLeadHours(
  leadHours: ReadonlyArray<number>,
  input: string,
): ReadonlyArray<number> | null {
  const next = [...leadHours, Number(input)].sort((a, b) => b - a);
  return /^\d+$/.test(input.trim()) && isLeadHours(next) ? next : null;
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

export type WeekStart = "claude" | "monday";

/** The Claude weekly reset from the default instance, or from any other that reports one. */
export function claudeWeeklyReset(providers: ReadonlyArray<ServerProvider>): number | null {
  const resets = providers
    .filter((provider) => provider.driver === "claudeAgent")
    .flatMap((provider) => {
      const window = provider.usageLimits?.windows.find(({ id }) => id === "seven_day");
      const at = Date.parse(window?.resetsAt ?? "");
      const isDefault = provider.instanceId === defaultInstanceIdForDriver(provider.driver);
      return Number.isFinite(at) ? [{ at, isDefault }] : [];
    });
  return (resets.find((reset) => reset.isDefault) ?? resets[0])?.at ?? null;
}

export interface WeekSegment {
  /** Fractions of the row's 24 wall-clock hours. */
  readonly left: number;
  readonly width: number;
  readonly from: number;
  readonly to: number;
  readonly outside: boolean;
  /** Labels of the zones it merges; unlabelled ones add none. */
  readonly labels: ReadonlyArray<string>;
}

export interface WeekRow {
  /** The calendar day, as its wall-clock midnight encoded as UTC. */
  readonly day: number;
  readonly today: boolean;
  /** The part of the track inside the week. */
  readonly inside: { readonly left: number; readonly width: number };
  readonly now: number | null;
  readonly dead: ReadonlyArray<WeekSegment>;
}

/**
 * The week containing `now`, one row per calendar day. It ends at the next reset when
 * `resetAt` is given, and otherwise runs from Monday to Monday.
 */
export function deadZoneWeek(now: number, resetAt: number | null, schedule: UsageDeadZoneSchedule) {
  const { timeZone } = schedule;
  const dayOf = (at: number) => Math.floor(wallClock(at, timeZone) / DAY) * DAY;
  const today = dayOf(now);
  let from: number;
  let to: number;
  if (resetAt === null) {
    const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
    from = fromWallClock(monday, timeZone);
    to = fromWallClock(monday + WEEK, timeZone);
  } else {
    to = resetAt + Math.max(0, Math.floor((now - resetAt) / WEEK) + 1) * WEEK;
    from = to - WEEK;
  }

  const rows: WeekRow[] = [];
  for (let day = dayOf(from); day <= dayOf(to - 1); day += DAY) {
    const start = fromWallClock(day, timeZone);
    const end = fromWallClock(day + DAY, timeZone);
    // Positions follow the wall clock, so a DST day still lines up with the hour axis.
    const position = (at: number) =>
      at >= end ? 1 : Math.min(1, Math.max(0, (wallClock(at, timeZone) - day) / DAY));
    const span = (left: number, right: number) => ({
      left: position(left),
      width: Math.max(0, position(right) - position(left)),
    });

    const merged: Array<{ from: number; to: number; labels: string[] }> = [];
    const intervals = schedule.zones
      .flatMap((zone) =>
        deadIntervals(start, end, { zones: [zone], timeZone }).map(([left, right]) => ({
          from: Math.max(left, start),
          to: Math.min(right, end),
          labels: zone.label === undefined ? [] : [zone.label],
        })),
      )
      .filter((interval) => interval.to > interval.from)
      .sort((left, right) => left.from - right.from);
    for (const interval of intervals) {
      const last = merged.at(-1);
      if (last && interval.from <= last.to) {
        last.to = Math.max(last.to, interval.to);
        last.labels = [...new Set([...last.labels, ...interval.labels])];
      } else merged.push(interval);
    }

    const dead = merged.flatMap((interval) => {
      const cuts = [from, to].filter((cut) => cut > interval.from && cut < interval.to);
      const edges = [interval.from, ...cuts, interval.to];
      return edges.slice(1).map((right, index) => {
        const left = edges[index]!;
        const outside = left < from || left >= to;
        return { ...span(left, right), from: left, to: right, outside, labels: interval.labels };
      });
    });

    rows.push({
      day,
      today: day === today,
      inside: span(Math.max(start, from), Math.min(end, to)),
      now: day === today ? position(now) : null,
      dead,
    });
  }

  return {
    from,
    to,
    rows,
    activeHours: activeMillis(from, to, schedule) / HOUR,
    totalHours: (to - from) / HOUR,
  };
}
