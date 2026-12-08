/**
 * Official Baicizhan Combo Engine (`Lpb/a`, `Lpb/c`, `Lpb/d`).
 * Tiers: 5..9, 10..29, 30..49, 50..99, 100+ (hard cap 999). Wrong answer resets streak to 0.
 */

export type ComboTier = 0 | 1 | 2 | 3 | 4 | 5;

export interface ComboState {
  current: number;
  maxCombo: number;
  tier: ComboTier;
  justReachedMilestone: boolean;
}

export const COMBO_CAP = 999;

export function getComboTier(combo: number): ComboTier {
  if (combo >= 100) return 5;
  if (combo >= 50) return 4;
  if (combo >= 30) return 3;
  if (combo >= 10) return 2;
  if (combo >= 5) return 1;
  return 0;
}

export function createComboState(): ComboState {
  return { current: 0, maxCombo: 0, tier: 0, justReachedMilestone: false };
}

export function applyComboCorrect(prev: ComboState): ComboState {
  const nextCurrent = Math.min(COMBO_CAP, prev.current + 1);
  const nextTier = getComboTier(nextCurrent);
  const milestone = nextCurrent === 5 || nextCurrent === 10 || nextCurrent === 30 || nextCurrent === 50 || nextCurrent === 100;
  return {
    current: nextCurrent,
    maxCombo: Math.max(prev.maxCombo, nextCurrent),
    tier: nextTier,
    justReachedMilestone: milestone,
  };
}

export function applyComboWrong(prev: ComboState): ComboState {
  return {
    current: 0,
    maxCombo: prev.maxCombo,
    tier: 0,
    justReachedMilestone: false,
  };
}
