import type { ServerProviderResetCredits, UsagePromotion } from "@t3tools/contracts";

import { parseInstant } from "./usageDeadZones.ts";

export interface ActivePromotion {
  readonly label: string;
  readonly endsAt: number;
}

/** Promotions running at `now`, soonest end first. */
export function activePromotions(
  promotions: readonly UsagePromotion[],
  now: number,
  timeZone: string,
): ActivePromotion[] {
  return promotions
    .flatMap((promotion) => {
      const endsAt = parseInstant(promotion.end, timeZone);
      const started =
        promotion.start === undefined || parseInstant(promotion.start, timeZone) <= now;
      return started && endsAt > now ? [{ label: promotion.label, endsAt }] : [];
    })
    .sort((a, b) => a.endsAt - b.endsAt);
}

export interface ResetCreditExpiry {
  readonly creditId: string;
  readonly label: string | undefined;
  readonly expiresAt: number;
}

/** Banked credits that are lost if unused; one per kind when the provider lists kinds. */
export function resetCreditExpiries(
  credits: ServerProviderResetCredits,
  now: number,
): ResetCreditExpiry[] {
  if (credits.availableCount === 0) return [];
  const listed = credits.options ?? [
    {
      creditId: credits.nextCreditId ?? "next",
      label: undefined,
      expiresAt: credits.nextExpiresAt,
    },
  ];
  return listed.flatMap(({ creditId, label, expiresAt }) => {
    const at = expiresAt === undefined ? Number.NaN : Date.parse(expiresAt);
    return at > now ? [{ creditId, label, expiresAt: at }] : [];
  });
}
