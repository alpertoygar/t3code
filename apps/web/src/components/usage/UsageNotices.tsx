import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import type { collectLimitAccounts } from "@t3tools/shared/usageLimits";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { activePromotions, resetCreditExpiries } from "@t3tools/shared/usageNotices";
import { Link } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { BellOffIcon, ZapIcon } from "lucide-react";

import { usePrimarySettings } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { InlineButton } from "../ui/button";

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Shown when this server has a Claude reset credit to lose but nowhere to run its reminders. */
function MissingReminderTarget({
  environmentId,
  environmentLabel,
  providers,
  now,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string | null;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly now: number;
}) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const gt = useGT();
  const expiring = providers.some((provider) => {
    const credits = provider.usageLimits?.resetCredits;
    return (
      provider.driver === "claudeAgent" &&
      provider.enabled &&
      credits !== undefined &&
      resetCreditExpiries(credits, now).length > 0
    );
  });
  if (!expiring || !settings || settings.usageReminderTarget !== undefined) return null;
  const message = gt`Reset credit reminders are off.`;
  return (
    <Alert variant="warning" role="status">
      <BellOffIcon />
      <AlertDescription>
        {environmentLabel === null ? message : `${environmentLabel}: ${message}`}{" "}
        <InlineButton
          render={
            <Link to="/settings/usage" search={{ machine: environmentId }} hash="usage-reminders" />
          }
        >
          {gt`Turn them on in Settings → Usage`}
        </InlineButton>
      </AlertDescription>
    </Alert>
  );
}

/** Running promotions, and a hint when a reset credit will expire without a reminder. */
export function UsageNotices({
  presentations,
  now,
}: {
  readonly presentations: Parameters<typeof collectLimitAccounts>[0];
  readonly now: number;
}) {
  const promotions = usePrimarySettings((settings) => settings.promotions);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  return (
    <div className="flex flex-col gap-2 empty:hidden">
      {activePromotions(promotions, now, timeZone).map(({ label, endsAt }) => {
        const date = formatUpcomingTimestamp(
          new Date(endsAt).toISOString(),
          timestampFormat,
          now,
          undefined,
          m,
        );
        const timeLeft = formatDuration(endsAt - now, m);
        return (
          <Alert key={`${label}:${endsAt}`} variant="success" role="status">
            <ZapIcon />
            <AlertTitle>{label}</AlertTitle>
            <AlertDescription>{gt`Ends ${{ date }} · ${{ timeLeft }} left`}</AlertDescription>
          </Alert>
        );
      })}
      {[...presentations].map(([environmentId, presentation]) => (
        <MissingReminderTarget
          key={environmentId}
          environmentId={environmentId}
          environmentLabel={presentations.size > 1 ? presentation.entry.target.label : null}
          providers={presentation.serverConfig?.providers ?? []}
          now={now}
        />
      ))}
    </div>
  );
}
