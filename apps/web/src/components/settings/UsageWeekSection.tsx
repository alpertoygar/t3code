import { useAtomValue } from "@effect/atom-react";
import type { UsageDeadZone } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T, useGT, Var } from "gt-react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useNowMinute } from "../../hooks/useNowMinute";
import { usePrimarySettings } from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { primaryServerProvidersAtom } from "../../state/server";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { SettingsSection, SettingsUnavailableGroup } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { claudeWeeklyReset, deadZoneWeek, type WeekRow } from "./UsageSettings.logic";

const WEEK_START_KEY = "t3code:usage-settings:week-start:v1";
const WeekStartSchema = Schema.Literals(["claude", "monday"]);
const AXIS_HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

const percent = (fraction: number) => `${fraction * 100}%`;

/** The week's dead and active time, one row per day. */
export function UsageWeekSection(props: {
  readonly zones: ReadonlyArray<UsageDeadZone>;
  readonly timeZone: string;
  readonly unavailableMessage: string | undefined;
}) {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const locale = useFormattingLocale();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const resetAt = claudeWeeklyReset(useAtomValue(primaryServerProvidersAtom));
  const [weekStart, setWeekStart] = useLocalStorage(WEEK_START_KEY, "monday", WeekStartSchema);
  const shownStart = resetAt === null ? "monday" : weekStart;
  const now = Date.parse(`${useNowMinute()}Z`);
  const { timeZone } = props;
  const week = deadZoneWeek(now, shownStart === "claude" ? resetAt : null, {
    zones: props.zones,
    timeZone,
  });

  const clock = {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    ...(timestampFormat === "locale" ? {} : { hour12: timestampFormat === "12-hour" }),
  } as const;
  const time = new Intl.DateTimeFormat(locale, clock);
  const dateTime = new Intl.DateTimeFormat(locale, {
    ...clock,
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  // Formatted apart because some locales order "weekday day" as "22 Tue".
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" });
  const dayOfMonth = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric" });
  const hours = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const active = hours.format(week.activeHours);
  const total = hours.format(week.totalHours);
  const hasOutside = week.rows.some((row) => row.inside.width < 1);

  return (
    <SettingsSection
      {...searchableSetting("usage-week")}
      description={`${dateTime.format(week.from)} – ${dateTime.format(week.to)} · ${timeZone}`}
    >
      <SettingsUnavailableGroup message={props.unavailableMessage}>
        <div className="flex flex-col gap-3 px-3 py-3 text-xs sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              <T>
                <strong>
                  <Var>{active}</Var> of <Var>{total}</Var> hours
                </strong>{" "}
                count toward pace
              </T>
            </p>
            <ToggleGroup
              aria-label={gt`Week starts at`}
              value={[shownStart]}
              onValueChange={([next]) => {
                if (next === "claude" || next === "monday") setWeekStart(next);
              }}
            >
              <Toggle value="claude" disabled={resetAt === null}>
                <T>Claude reset</T>
              </Toggle>
              <Toggle value="monday">
                <T>Monday</T>
              </Toggle>
            </ToggleGroup>
          </div>
          <ul className="flex flex-col gap-1">
            {week.rows.map((row) => (
              <DayRow
                key={row.day}
                row={row}
                label={`${weekday.format(row.day)} ${dayOfMonth.format(row.day)}`}
                formatRange={(from, to) => `${time.format(from)} – ${time.format(to)}`}
              />
            ))}
          </ul>
          <div aria-hidden className="flex gap-2 text-muted-foreground tabular-nums">
            <span className="w-14 shrink-0" />
            <div className="relative h-4 flex-1">
              {AXIS_HOURS.map((hour) => (
                <span
                  key={hour}
                  className={cn(
                    "absolute",
                    hour === 24 ? "-translate-x-full" : hour > 0 && "-translate-x-1/2",
                  )}
                  style={{ left: percent(hour / 24) }}
                >
                  {String(hour).padStart(2, "0")}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
            <LegendItem swatch="size-2.5 rounded-xs bg-info" label={gt`Dead (ignored)`} />
            <LegendItem swatch="size-2.5 rounded-xs bg-foreground/10" label={gt`Active`} />
            <LegendItem swatch="h-3 w-0.5 bg-foreground" label={gt`Now`} />
            {hasOutside ? (
              <LegendItem
                swatch="size-2.5 rounded-xs border border-border"
                label={gt`Outside this week`}
              />
            ) : null}
          </div>
        </div>
      </SettingsUnavailableGroup>
    </SettingsSection>
  );
}

function DayRow(props: {
  readonly row: WeekRow;
  readonly label: string;
  readonly formatRange: (from: number, to: number) => string;
}) {
  const gt = useGT();
  const { row } = props;
  const marks = row.dead.map((segment) => ({
    ...segment,
    text: `${segment.labels.join(", ") || gt`Dead zone`} · ${props.formatRange(segment.from, segment.to)}`,
  }));
  const summary =
    marks
      .filter((mark) => !mark.outside)
      .map((mark) => mark.text)
      .join("; ") || gt`No dead time`;
  return (
    <li className="flex items-center gap-2">
      <span
        className={cn(
          "w-14 shrink-0",
          row.today ? "font-semibold text-foreground" : "text-muted-foreground",
        )}
      >
        {props.label}
      </span>
      <span className="sr-only">{summary}</span>
      <div aria-hidden className="relative h-3.5 flex-1 rounded-sm bg-foreground/3">
        <div
          className="absolute inset-y-0 rounded-sm bg-foreground/10"
          style={{ left: percent(row.inside.left), width: percent(row.inside.width) }}
        />
        {marks.map((mark) => (
          <SharedTooltipTrigger
            key={mark.from}
            label={mark.text}
            render={
              <div
                className={cn(
                  "absolute inset-y-0 rounded-sm",
                  mark.outside ? "bg-info/20" : "bg-info",
                )}
                style={{ left: percent(mark.left), width: percent(mark.width) }}
              />
            }
          />
        ))}
        {row.now === null ? null : (
          <div
            className="pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground"
            style={{ left: percent(row.now) }}
          />
        )}
      </div>
    </li>
  );
}

function LegendItem({ swatch, label }: { readonly swatch: string; readonly label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={swatch} />
      {label}
    </span>
  );
}
