/**
 * Strict Official Wiki VIP & Free-Quota Guard (PART 2.5 & PART 7.4).
 * BetterBCZ NEVER bypasses VIP paywalls or server free-quota counters.
 * Gated tabs (`ROOT_AFFIX`, `EXAM_FREQ`, `SYNONYM_REPLACE`, `PHRASE`) check server
 * `StrategyApiService.get_user_entitlement_infos` and consume official free counts via
 * `consume_card_point_free_count` when applicable.
 */

export type WikiModuleKey = "BASIC" | "ROOT_AFFIX" | "EXAM_FREQ" | "SYNONYM_REPLACE" | "PHRASE";

export interface EntitlementSnapshot {
  isVipActive: boolean;
  vipExpireTimeMs: number;
  remainingFreeQuota?: number;
}

export interface WikiAccessDecision {
  allowed: boolean;
  requiresQuotaConsume: boolean;
  reason: "basic_free" | "vip_active" | "free_quota_available" | "vip_required";
}

export function evaluateWikiModuleAccess(
  moduleKey: WikiModuleKey,
  entitlement: EntitlementSnapshot,
  nowMs = Date.now()
): WikiAccessDecision {
  if (moduleKey === "BASIC") {
    return { allowed: true, requiresQuotaConsume: false, reason: "basic_free" };
  }

  const vipValid =
    entitlement.isVipActive &&
    (entitlement.vipExpireTimeMs === 0 || entitlement.vipExpireTimeMs > nowMs);

  if (vipValid) {
    return { allowed: true, requiresQuotaConsume: false, reason: "vip_active" };
  }

  if ((entitlement.remainingFreeQuota ?? 0) > 0) {
    return { allowed: false, requiresQuotaConsume: true, reason: "free_quota_available" };
  }

  return { allowed: false, requiresQuotaConsume: false, reason: "vip_required" };
}
