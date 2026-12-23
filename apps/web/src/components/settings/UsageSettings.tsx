import { useAtomValue } from "@effect/atom-react";
import {
  AuthSettingsWriteScope,
  MAX_USAGE_REMINDER_LEAD_HOURS,
  MAX_USAGE_REMINDER_LEAD_TIMES,
  type EnvironmentId,
  type ProviderInstanceId,
  type UsageDeadZone,
  type UsageDeadZoneWeekday,
  type UsagePromotion,
  type UsageReminderTarget,
} from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import { parseInstant } from "@t3tools/shared/usageDeadZones";
import { activePromotions } from "@t3tools/shared/usageNotices";
import * as Equal from "effect/Equal";
import { msg, T, useGT, useMessages, type Msg } from "gt-react";
import { PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import {
  PRIMARY_SETTINGS_UNAVAILABLE_MESSAGE,
  useEnvironmentSettings,
  usePrimarySettings,
  usePrimarySettingsAvailable,
  useUpdateEnvironmentSettings,
  useUpdatePrimarySettings,
} from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useProjects } from "../../state/entities";
import { useEnvironments, usePrimaryEnvironment } from "../../state/environments";
import {
  primaryServerConfigAtom,
  providersIgnoringCheckedAtAtom,
  serverEnvironment,
} from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { textDirection } from "../../textDirection";
import { formatTimeOfDay } from "../../timestampFormat";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { scheduledTaskDefaultModel, weekdayShortLabel } from "./scheduledTasksSettings.logic";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
  SettingsUnavailableGroup,
} from "./settingsLayout";
import { useSettingsScope } from "./SettingsScopeContext";
import { useSearchableSetting } from "./settingsSearch";
import { reconcileSnoozeDraft } from "./SnoozePresetsSettings.logic";
import {
  addLeadHours,
  deadZoneDraft,
  deadZoneFromDraft,
  promotionDraft,
  promotionFromDraft,
  WEEKDAYS,
  type DeadZoneDraft,
  type EntryError,
  type PromotionDraft,
} from "./UsageSettings.logic";
import { UsageWeekSection } from "./UsageWeekSection";

// Read like the Usage window reads them: in this device's time zone.
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const KIND_LABELS: Readonly<Record<UsageDeadZone["kind"], string | Msg>> = {
  weekly: msg("Weekly"),
  range: msg("One time"),
};

const ERROR_LABELS: Readonly<Record<EntryError, string | Msg>> = {
  label: msg("Enter a label."),
  days: msg("Pick at least one day."),
  time: msg("Enter the date and time."),
  order: msg("The end must be after the start."),
};

/**
 * Edits build on a local draft, so a second edit before the first save echoes back does not
 * undo the first one. A failed save falls back to the saved value.
 */
function useSavedDraft<T>(saved: T, write: (next: T, onFailed: () => void) => void) {
  const [state, setState] = useState<{
    readonly value: T;
    /** Null forces the next render to adopt the saved value. */
    readonly source: { readonly saved: T } | null;
    readonly written: ReadonlyArray<T>;
  }>({ value: saved, source: { saved }, written: [] });
  if (state.source === null || !Equal.equals(state.source.saved, saved)) {
    const reconciled =
      state.source === null
        ? ({ adopt: true } as const)
        : reconcileSnoozeDraft(state.written, saved);
    setState(
      reconciled.adopt
        ? { value: saved, source: { saved }, written: [] }
        : { value: state.value, source: { saved }, written: reconciled.pending },
    );
  }
  const save = (value: T) => {
    setState((current) => ({ ...current, value, written: [...current.written, value] }));
    write(value, () => setState((current) => ({ ...current, source: null, written: [] })));
  };
  return [state.value, save] as const;
}

export function UsageSettings() {
  const { environment } = useSettingsScope();
  return (
    <SettingsPageContainer>
      <PrimaryUsageSettings />
      {environment ? (
        <ReminderSettings
          key={environment.environmentId}
          environmentId={environment.environmentId}
        />
      ) : null}
    </SettingsPageContainer>
  );
}

/** Dead zones and promotions, which the Usage window reads from the primary environment. */
function PrimaryUsageSettings() {
  const gt = useGT();
  const m = useMessages();
  const searchableSetting = useSearchableSetting();
  const primaryEnvironment = usePrimaryEnvironment();
  const { environments } = useEnvironments();
  const available = usePrimarySettingsAvailable();
  const loaded = useAtomValue(primaryServerConfigAtom) !== null;
  const writable = useEnvironmentScope(
    primaryEnvironment?.environmentId ?? null,
    AuthSettingsWriteScope,
  );
  // Until the server's lists arrive, a save would replace them with the empty defaults.
  const disabled = !loaded || !writable;
  const update = useUpdatePrimarySettings();
  const [zones, saveZones] = useSavedDraft(
    usePrimarySettings((settings) => settings.usageDeadZones),
    (usageDeadZones, onFailed) => update({ usageDeadZones }, { onFailed }),
  );
  const [promotions, savePromotions] = useSavedDraft(
    usePrimarySettings((settings) => settings.promotions),
    (next, onFailed) => update({ promotions: next }, { onFailed }),
  );
  const savedOn =
    environments.length > 1 && primaryEnvironment
      ? gt`Saved on ${{ environment: primaryEnvironment.label }}.`
      : null;
  const unavailableMessage = available ? undefined : m(PRIMARY_SETTINGS_UNAVAILABLE_MESSAGE);
  const withSavedOn = (text: string) => (
    <>
      {text} {savedOn}
    </>
  );
  return (
    <>
      <UsageWeekSection zones={zones} timeZone={timeZone} unavailableMessage={unavailableMessage} />
      <EntryList
        {...searchableSetting("usage-dead-zones")}
        description={withSavedOn(gt`Time the usage pace ignores.`)}
        unavailableMessage={unavailableMessage}
        disabled={disabled}
        entries={zones}
        onSave={saveZones}
        emptyLabel={gt`No dead zones`}
        entryName={(zone) => zone.label ?? gt`Dead zone`}
        renderSummary={(zone) => <DeadZoneSummary zone={zone} />}
        renderLeadingControl={(zone, replace, locked) => (
          <Switch
            aria-label={gt`Enable ${{ name: zone.label ?? gt`Dead zone` }}`}
            checked={zone.enabled}
            disabled={locked}
            onCheckedChange={(enabled) => replace({ ...zone, enabled })}
          />
        )}
        renderEditor={(zone, onSubmit, onCancel) => (
          <DeadZoneEditor zone={zone} onSubmit={onSubmit} onCancel={onCancel} />
        )}
      />
      <EntryList
        {...searchableSetting("usage-promotions")}
        description={withSavedOn(gt`Banner in the Usage window while running.`)}
        unavailableMessage={unavailableMessage}
        disabled={disabled}
        entries={promotions}
        onSave={savePromotions}
        emptyLabel={gt`No promotions`}
        entryName={(promotion) => promotion.label}
        renderSummary={(promotion) => <PromotionSummary promotion={promotion} />}
        renderEditor={(promotion, onSubmit, onCancel) => (
          <PromotionEditor promotion={promotion} onSubmit={onSubmit} onCancel={onCancel} />
        )}
      />
    </>
  );
}

/** A list setting whose entries are edited one at a time, in place. */
function EntryList<T>(props: {
  readonly id: string;
  readonly title: string;
  readonly description: ReactNode;
  readonly unavailableMessage: string | undefined;
  readonly disabled: boolean;
  readonly entries: ReadonlyArray<T>;
  readonly onSave: (entries: ReadonlyArray<T>) => void;
  readonly emptyLabel: string;
  readonly entryName: (entry: T) => string;
  readonly renderSummary: (entry: T) => ReactNode;
  readonly renderLeadingControl?: (
    entry: T,
    replace: (next: T) => void,
    locked: boolean,
  ) => ReactNode;
  readonly renderEditor: (
    entry: T | undefined,
    onSubmit: (next: T) => void,
    onCancel: () => void,
  ) => ReactNode;
}) {
  const gt = useGT();
  const { entries, disabled } = props;
  // The entry itself, not its index, so a list changed elsewhere never overwrites another one.
  const [editing, setEditing] = useState<{ readonly original: T | undefined } | null>(null);
  const editingIndex =
    editing?.original === undefined
      ? -1
      : entries.findIndex((entry) => Equal.equals(entry, editing.original));
  const cancel = () => setEditing(null);
  const submit = (next: T) => {
    props.onSave(
      editingIndex === -1
        ? [...entries, next]
        : entries.map((entry, index) => (index === editingIndex ? next : entry)),
    );
    cancel();
  };
  return (
    <SettingsSection
      id={props.id}
      title={props.title}
      description={props.description}
      headerAction={
        <Button
          variant="outline"
          size="xs"
          disabled={disabled}
          onClick={() => setEditing({ original: undefined })}
        >
          <PlusIcon />
          <T>Add</T>
        </Button>
      }
    >
      <SettingsUnavailableGroup message={props.unavailableMessage}>
        {entries.map((entry, index) => {
          const name = props.entryName(entry);
          const isEditing = index === editingIndex;
          return (
            <SettingsRow
              // oxlint-disable-next-line react/no-array-index-key -- entries have no id and may repeat
              key={index}
              title={<span dir={textDirection(name)}>{name}</span>}
              description={props.renderSummary(entry)}
              control={
                <div className="flex items-center justify-end gap-1">
                  {props.renderLeadingControl?.(
                    entry,
                    (next) =>
                      props.onSave(entries.map((other, at) => (at === index ? next : other))),
                    disabled || isEditing,
                  )}
                  <Button
                    variant="ghost-muted"
                    size="icon-sm"
                    aria-label={gt`Edit ${{ name }}`}
                    disabled={disabled}
                    onClick={() => setEditing({ original: entry })}
                  >
                    <PencilIcon />
                  </Button>
                  <Button
                    variant="ghost-destructive"
                    size="icon-sm"
                    aria-label={gt`Delete ${{ name }}`}
                    disabled={disabled}
                    onClick={() => {
                      if (isEditing) cancel();
                      props.onSave(entries.filter((_, at) => at !== index));
                    }}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              }
            >
              {isEditing ? props.renderEditor(entry, submit, cancel) : null}
            </SettingsRow>
          );
        })}
        {editing !== null && editingIndex === -1 ? (
          <div className="px-3 pt-1 sm:px-4">
            {props.renderEditor(editing.original, submit, cancel)}
          </div>
        ) : entries.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground sm:px-4">{props.emptyLabel}</p>
        ) : null}
      </SettingsUnavailableGroup>
    </SettingsSection>
  );
}

function useInstantFormat() {
  const locale = useFormattingLocale();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const now = new Date(`${useNowMinute()}Z`);
  return (value: string) => {
    const at = parseInstant(value, timeZone);
    if (!Number.isFinite(at)) return value;
    return new Intl.DateTimeFormat(locale, {
      ...(new Date(at).getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      ...(timestampFormat === "locale" ? {} : { hour12: timestampFormat === "12-hour" }),
    }).format(at);
  };
}

function DeadZoneSummary({ zone }: { readonly zone: UsageDeadZone }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const instant = useInstantFormat();
  if (zone.kind === "range") {
    return `${gt`One time`} · ${instant(zone.start)} – ${instant(zone.end)}`;
  }
  const days =
    zone.days.length === WEEKDAYS.length
      ? gt`Every day`
      : zone.days.map((day) => dayLabel(day, locale)).join(", ");
  const start = formatTimeOfDay(zone.start, timestampFormat);
  const end = formatTimeOfDay(zone.end, timestampFormat);
  return `${days} · ${start} – ${end}`;
}

// The literals start on Monday; `weekdayShortLabel` counts from Sunday.
const dayLabel = (day: UsageDeadZoneWeekday, locale: string | undefined) =>
  weekdayShortLabel((WEEKDAYS.indexOf(day) + 1) % 7, locale);

function PromotionSummary({ promotion }: { readonly promotion: UsagePromotion }) {
  const gt = useGT();
  const instant = useInstantFormat();
  const now = Date.parse(`${useNowMinute()}Z`);
  const end = instant(promotion.end);
  const range =
    promotion.start === undefined ? gt`Until ${{ end }}` : `${instant(promotion.start)} – ${end}`;
  return activePromotions([promotion], now, timeZone).length > 0
    ? `${range} · ${gt({ context: "a promotion that is active now" })`running`}`
    : range;
}

function EditorActions(props: { error: EntryError | null; onCancel: () => void }) {
  const m = useMessages();
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {props.error ? (
        <p role="alert" className="me-auto text-xs text-destructive-foreground">
          {m(ERROR_LABELS[props.error])}
        </p>
      ) : null}
      <Button variant="ghost" size="sm" onClick={props.onCancel}>
        <T>Cancel</T>
      </Button>
      <Button type="submit" size="sm">
        <T>Save</T>
      </Button>
    </div>
  );
}

function Field(props: {
  label: string;
  type: "text" | "time" | "datetime-local";
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{props.label}</Label>
      <Input
        nativeInput
        size="sm"
        id={id}
        type={props.type}
        autoFocus={props.autoFocus}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  );
}

function DeadZoneEditor(props: {
  zone: UsageDeadZone | undefined;
  onSubmit: (zone: UsageDeadZone) => void;
  onCancel: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const [draft, setDraft] = useState<DeadZoneDraft>(() => deadZoneDraft(props.zone));
  const [error, setError] = useState<EntryError | null>(null);
  const patch = (next: Partial<DeadZoneDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setError(null);
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        const result = deadZoneFromDraft(draft, timeZone, props.zone);
        if ("error" in result) setError(result.error);
        else props.onSubmit(result.entry);
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field
          label={gt`Name`}
          type="text"
          autoFocus
          value={draft.label}
          onChange={(label) => patch({ label })}
        />
        <Select
          value={draft.kind}
          items={{ weekly: m(KIND_LABELS.weekly), range: m(KIND_LABELS.range) }}
          onValueChange={(kind) => {
            if (kind === "weekly" || kind === "range") patch({ kind });
          }}
        >
          <SelectTrigger size="sm" className="w-32" aria-label={gt`Kind`}>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {(["weekly", "range"] as const).map((kind) => (
              <SelectItem key={kind} value={kind}>
                {m(KIND_LABELS[kind])}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      {draft.kind === "weekly" ? (
        <>
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            aria-label={gt`Days`}
            value={[...draft.days]}
            onValueChange={(values) =>
              patch({ days: WEEKDAYS.filter((day) => values.includes(day)) })
            }
          >
            {WEEKDAYS.map((day) => (
              <Toggle key={day} value={day}>
                {dayLabel(day, locale)}
              </Toggle>
            ))}
          </ToggleGroup>
          <div className="flex flex-wrap items-end gap-3">
            <Field
              label={gt`Start`}
              type="time"
              value={draft.start}
              onChange={(start) => patch({ start })}
            />
            <Field
              label={gt`End`}
              type="time"
              value={draft.end}
              onChange={(end) => patch({ end })}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            <T>
              An end at or before the start runs past midnight. The same start and end cover the
              whole day.
            </T>
          </p>
        </>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Field
            label={gt`Start`}
            type="datetime-local"
            value={draft.from}
            onChange={(from) => patch({ from })}
          />
          <Field
            label={gt`End`}
            type="datetime-local"
            value={draft.to}
            onChange={(to) => patch({ to })}
          />
        </div>
      )}
      <EditorActions error={error} onCancel={props.onCancel} />
    </form>
  );
}

function PromotionEditor(props: {
  promotion: UsagePromotion | undefined;
  onSubmit: (promotion: UsagePromotion) => void;
  onCancel: () => void;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState<PromotionDraft>(() => promotionDraft(props.promotion));
  const [error, setError] = useState<EntryError | null>(null);
  const patch = (next: Partial<PromotionDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setError(null);
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        const result = promotionFromDraft(draft, timeZone, props.promotion);
        if ("error" in result) setError(result.error);
        else props.onSubmit(result.entry);
      }}
    >
      <Field
        label={gt`Label`}
        type="text"
        autoFocus
        value={draft.label}
        onChange={(label) => patch({ label })}
      />
      <div className="flex flex-wrap items-end gap-3">
        <Field
          label={gt`Start (optional)`}
          type="datetime-local"
          value={draft.from}
          onChange={(from) => patch({ from })}
        />
        <Field
          label={gt`End`}
          type="datetime-local"
          value={draft.to}
          onChange={(to) => patch({ to })}
        />
      </div>
      <EditorActions error={error} onCancel={props.onCancel} />
    </form>
  );
}

/** Reset-credit reminders, saved on the environment whose tasks they become. */
function ReminderSettings({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useEnvironmentSettings(environmentId);
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const loaded = useAtomValue(serverEnvironment.settingsValueAtom(environmentId)) !== null;
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  // Until the server's settings arrive, a save would replace them with the defaults.
  const writable = loaded && canWrite;
  const update = useUpdateEnvironmentSettings(environmentId);
  const [leadHours, saveLeadHours] = useSavedDraft(
    settings.usageReminderLeadHours,
    (usageReminderLeadHours, onFailed) => update({ usageReminderLeadHours }, { onFailed }),
  );
  const [target, saveTarget] = useSavedDraft<UsageReminderTarget | undefined>(
    settings.usageReminderTarget,
    (next, onFailed) => update({ usageReminderTarget: next ?? null }, { onFailed }),
  );
  const projects = useProjects()
    .filter(
      (project) =>
        project.environmentId === environmentId &&
        (project.archivedAt == null || project.id === target?.projectId),
    )
    .sort((left, right) => Number(right.pinnedAt != null) - Number(left.pinnedAt != null));

  // What the pickers show while reminders are off is what turning them on saves.
  const projectId = target?.projectId ?? projects[0]?.id;
  const project = projects.find((candidate) => candidate.id === projectId);
  const entries = providerInstanceEntriesFor(providers, settings, project?.id ?? null);
  const selection =
    target?.modelSelection ??
    cheapReminderModel(entries) ??
    scheduledTaskDefaultModel(settings, project ?? null, entries);
  const modelOptions = getCustomModelOptionsByInstance(
    settings,
    providers,
    selection?.instanceId,
    selection?.model,
  );
  const locked = !writable || target === undefined;

  return (
    <SettingsSection
      {...searchableSetting("usage-reminders")}
      description={gt`Scheduled tasks before a free reset expires.`}
    >
      <SettingsRow
        {...searchableSetting("usage-reminder-lead-times")}
        description={gt`Hours before a reset credit expires.`}
      >
        <LeadTimes leadHours={leadHours} disabled={!writable} onChange={saveLeadHours} />
      </SettingsRow>
      <SettingsRow
        {...searchableSetting("usage-reminder-target")}
        description={gt`Project and model that post the reminder.`}
        control={
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            <Select
              value={project?.id ?? ""}
              disabled={locked}
              onValueChange={(next) => {
                const chosen = projects.find((candidate) => candidate.id === next);
                if (target && chosen) saveTarget({ ...target, projectId: chosen.id });
              }}
            >
              <SelectTrigger size="sm" className="w-48" aria-label={gt`Project`}>
                <SelectValue placeholder={gt`Select a project`}>{project?.title}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {projects.map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id} label={candidate.title}>
                    <span className="block truncate" dir={textDirection(candidate.title)}>
                      {candidate.title}
                    </span>
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            {selection ? (
              <ProviderModelPicker
                environmentId={environmentId}
                disabled={locked}
                activeInstanceId={selection.instanceId}
                model={selection.model}
                lockedProvider={null}
                instanceEntries={entries}
                modelOptionsByInstance={modelOptions}
                isComposerOwned={false}
                triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                onInstanceModelChange={(instanceId: ProviderInstanceId, model: string) => {
                  if (!target) return;
                  if (instanceId === selection.instanceId && model === selection.model) return;
                  saveTarget({
                    ...target,
                    modelSelection: createModelSelection(instanceId, model),
                  });
                }}
              />
            ) : null}
          </div>
        }
      />
      <SettingsRow
        title={gt`Reminders`}
        description={gt`Turning them off removes their scheduled tasks.`}
        control={
          <Switch
            aria-label={gt`Reminders`}
            checked={target !== undefined}
            disabled={!writable || (target === undefined && (!project || !selection))}
            onCheckedChange={(checked) => {
              if (!checked) saveTarget(undefined);
              else if (project && selection) {
                saveTarget({ projectId: project.id, modelSelection: selection });
              }
            }}
          />
        }
      />
    </SettingsSection>
  );
}

/** A reminder is one short reply, so prefer Haiku over the everyday default model. */
function cheapReminderModel(entries: ReturnType<typeof providerInstanceEntriesFor>) {
  for (const entry of entries) {
    if (entry.driverKind !== "claudeAgent" || !entry.enabled || !entry.isAvailable) continue;
    if (!entry.installed || entry.snapshot.auth.status === "unauthenticated") continue;
    const haiku = entry.models.find((model) => model.slug.includes("haiku"));
    if (haiku) return createModelSelection(entry.instanceId, haiku.slug);
  }
  return null;
}

function LeadTimes(props: {
  leadHours: ReadonlyArray<number>;
  disabled: boolean;
  onChange: (leadHours: ReadonlyArray<number>) => void;
}) {
  const gt = useGT();
  // The typed hours while adding one; null when the field is closed.
  const [input, setInput] = useState<string | null>(null);
  const next = input === null ? null : addLeadHours(props.leadHours, input);
  return (
    <div className="flex flex-wrap items-center gap-2 pt-3 pb-2">
      {props.leadHours.map((hours) => (
        <Button
          key={hours}
          variant="outline"
          size="xs"
          disabled={props.disabled}
          aria-label={gt`Remove the ${{ hours }} hour reminder`}
          onClick={() => props.onChange(props.leadHours.filter((other) => other !== hours))}
        >
          {gt({ context: "hours, abbreviated" })`${{ count: hours }}h`}
          <XIcon />
        </Button>
      ))}
      {props.leadHours.length === 0 ? (
        <span className="text-xs text-muted-foreground">
          <T>No reminders</T>
        </span>
      ) : null}
      {input === null ? (
        <Button
          variant="ghost-muted"
          size="xs"
          disabled={props.disabled || props.leadHours.length >= MAX_USAGE_REMINDER_LEAD_TIMES}
          onClick={() => setInput("")}
        >
          <PlusIcon />
          <T>Add</T>
        </Button>
      ) : (
        <form
          noValidate
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!next) return;
            props.onChange(next);
            setInput(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            // Closes the field, not the settings window.
            event.preventDefault();
            event.stopPropagation();
            setInput(null);
          }}
        >
          <Input
            nativeInput
            size="sm"
            type="number"
            className="w-24"
            autoFocus
            min={1}
            max={MAX_USAGE_REMINDER_LEAD_HOURS}
            aria-label={gt`Hours before expiry`}
            aria-invalid={input !== "" && !next}
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <Button type="submit" size="xs" disabled={props.disabled || !next}>
            <T>Add</T>
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setInput(null)}>
            <T>Cancel</T>
          </Button>
        </form>
      )}
    </div>
  );
}
