/**
 * Local Mid-Round Study Session Checkpoint Persistence.
 * Preserves exact in-progress round state (queue, currentIndex, 3-stage progress,
 * stats, combo, roundMeta, previousWord) whenever the user exits mid-round or closes the app,
 * so re-entering resumes seamlessly from the exact word and stage without restarting from zero.
 */

import type { StudyRecordItem } from "../../services/tauriApi";
import type { StudyMode, StudySessionState, StudyWordCard } from "./sessionMachine";
import { formatWinStreakDate } from "./winStreak";

const STORAGE_PREFIX = "betterbcz:active-study:v1:";

export interface SavedStudyCheckpoint {
  version: 1;
  savedDate: number; // local yyyyMMdd
  savedAtMs: number;
  bookId: number;
  mode: StudyMode;
  state: StudySessionState;
  roundMeta: { roundId: string; version: number } | null;
  useGameSync: boolean;
  gameRecordVersion: number;
  previousWord: StudyWordCard | null;
  prevGameRecords: Array<[number, StudyRecordItem]>;
  wordTags: Array<[number, number]>;
}

function buildKey(uniqueId: number | string | null | undefined, bookId: number, mode: StudyMode): string {
  const uid = uniqueId ?? "default";
  return `${STORAGE_PREFIX}${uid}:${bookId}:${mode}`;
}

/** Strips large inline `data:` URIs (from unpacked ZPKs) while keeping lightweight HTTPS CDN URLs. */
function sanitizeCardForStorage(card: StudyWordCard): StudyWordCard {
  const cleanUri = (uri?: string) => {
    if (!uri) return undefined;
    if (uri.startsWith("data:") && uri.length > 2048) return undefined;
    return uri;
  };
  return {
    ...card,
    wordAudioUs: cleanUri(card.wordAudioUs),
    wordAudioUk: cleanUri(card.wordAudioUk),
    sentenceAudio: cleanUri(card.sentenceAudio),
    imageUri: cleanUri(card.imageUri),
  };
}

export function saveStudyCheckpoint(
  uniqueId: number | string | null | undefined,
  checkpoint: Omit<SavedStudyCheckpoint, "version" | "savedDate" | "savedAtMs">,
  now = new Date()
): boolean {
  if (typeof localStorage === "undefined") return false;
  // Never persist empty or already-settled sessions
  if (checkpoint.state.stage === "settlement" || checkpoint.state.queue.length === 0) {
    clearStudyCheckpoint(uniqueId, checkpoint.bookId, checkpoint.mode);
    return false;
  }

  const payload: SavedStudyCheckpoint = {
    version: 1,
    savedDate: formatWinStreakDate(now),
    savedAtMs: now.getTime(),
    bookId: checkpoint.bookId,
    mode: checkpoint.mode,
    state: {
      ...checkpoint.state,
      // Always resume cleanly at the question or wiki card with fresh timer
      queue: checkpoint.state.queue.map(sanitizeCardForStorage),
    },
    roundMeta: checkpoint.roundMeta,
    useGameSync: checkpoint.useGameSync,
    gameRecordVersion: checkpoint.gameRecordVersion,
    previousWord: checkpoint.previousWord ? sanitizeCardForStorage(checkpoint.previousWord) : null,
    prevGameRecords: checkpoint.prevGameRecords,
    wordTags: checkpoint.wordTags,
  };

  try {
    localStorage.setItem(buildKey(uniqueId, checkpoint.bookId, checkpoint.mode), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadStudyCheckpoint(
  uniqueId: number | string | null | undefined,
  bookId: number,
  mode: StudyMode,
  now = new Date()
): SavedStudyCheckpoint | null {
  if (typeof localStorage === "undefined") return null;
  const key = buildKey(uniqueId, bookId, mode);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedStudyCheckpoint;
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.bookId !== bookId ||
      parsed.mode !== mode ||
      !parsed.state ||
      !Array.isArray(parsed.state.queue) ||
      parsed.state.queue.length === 0 ||
      parsed.state.stage === "settlement"
    ) {
      localStorage.removeItem(key);
      return null;
    }

    // Expire stale checkpoints from a previous calendar day so daily plans stay fresh
    const today = formatWinStreakDate(now);
    if (parsed.savedDate !== today) {
      localStorage.removeItem(key);
      return null;
    }

    // Resume directly on quiz stage if they exited while looking at wiki feedback of the previous answer
    // (preserving currentIndex cleanly so the user never loses their place)
    const clampedIndex = Math.max(0, Math.min(parsed.state.queue.length - 1, parsed.state.currentIndex));
    return {
      ...parsed,
      state: {
        ...parsed.state,
        currentIndex: clampedIndex,
        questionStartedAtMs: now.getTime(),
      },
    };
  } catch {
    return null;
  }
}

export function clearStudyCheckpoint(
  uniqueId: number | string | null | undefined,
  bookId: number,
  mode: StudyMode
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(buildKey(uniqueId, bookId, mode));
  } catch {
    // ignore storage errors
  }
}

export function clearAllStudyCheckpoints(): void {
  if (typeof localStorage === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // ignore storage errors
  }
}

export function summarizeCheckpointProgress(
  cp: SavedStudyCheckpoint | null
): { mastered: number; total: number; attempts: number } | null {
  if (!cp) return null;
  const stats = Object.values(cp.state.stats);
  if (stats.length === 0) return null;
  const mastered = stats.filter((s) => s.completed || s.isKilled).length;
  return {
    mastered,
    total: stats.length,
    attempts: cp.state.totalAttempts,
  };
}
