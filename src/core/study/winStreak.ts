/**
 * Official Baicizhan Win Streak (`连胜天数`) logic verified from `WinningStreakImpl` (`classes12.dex`):
 * - Date encoding (`winningstreak/b.c`): local `yyyyMMdd` integer (e.g. `20261208`).
 * - Daily threshold (`WinningStreakImpl$winning`): `count >= 5` words learned/reviewed today -> `DONE TODAY`.
 * - Submission RPC: `UserStudyApiService.submit_win_streak_records(client_date, [today])`,
 *   followed immediately by `win_streak_status(client_date)` to refresh `win_streak_days`.
 */

import type { WinStreakStatus } from "../../services/tauriApi";

export const WIN_STREAK_DAILY_THRESHOLD = 5;

export function formatWinStreakDate(date = new Date()): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

export function shouldSubmitTodayWinStreak(
  todayStudiedCount: number,
  status: WinStreakStatus | null,
  todayYyyymmdd = formatWinStreakDate()
): boolean {
  if (todayStudiedCount < WIN_STREAK_DAILY_THRESHOLD) return false;
  if (!status) return true;
  if (status.enable === 0) return false;
  return status.latestWinStreakDate !== todayYyyymmdd;
}
