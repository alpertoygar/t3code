import {
  UsageDeadZone,
  UsageDeadZoneWeekday,
  UsagePromotion,
  UsageReminderLeadHours,
} from "@t3tools/contracts";
import { parseInstant } from "@t3tools/shared/usageDeadZones";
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
