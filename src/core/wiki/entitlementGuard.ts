/**
 * Strict Official Wiki VIP & Free-Quota Guard (PART 2.5 & PART 7.4).
 * BetterBCZ NEVER bypasses VIP paywalls or server free-quota counters.
 * Gated tabs (`ROOT_AFFIX`, `EXAM_FREQ`, `SYNONYM_REPLACE`, `PHRASE`) check server
 * `StrategyApiService.get_user_entitlement_infos` and consume official free counts via
 * `consume_card_point_free_count` when applicable.
 */

export type WikiModuleKey = "BASIC" | "ROOT_AFFIX" | "EXAM_FREQ" | "SYNONYM_REPLACE" | "PHRASE";

/**
 * Official `CardPointScene.General` wire values verified from `classes10.dex`
 * (`com.baicizhan.app.biz.game.model.monetization.CardPointScene$General`).
 */
export const WIKI_CARD_POINT_SCENE_KEYS: Record<Exclude<WikiModuleKey, "BASIC">, string> = {
  ROOT_AFFIX: "word_root_affix",
  EXAM_FREQ: "real_exam",
  SYNONYM_REPLACE: "synonym_replacement",
  PHRASE: "word_collocations",
};

export function getCardPointSceneKey(moduleKey: WikiModuleKey): string | null {
  if (moduleKey === "BASIC") return null;
  return WIKI_CARD_POINT_SCENE_KEYS[moduleKey];
}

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
