/**
 * Official Baicizhan word batch selector across both Round-Based (`GameApiService`)
 * and Classic (`UserStudyApiService`) learning records.
 */

import type {
  StudyRecordItem,
  UserLearnedWordInfo,
  UserRoadMapElementV2,
} from "../../services/tauriApi";
import { isClassicWordPending, type StudyMode } from "./sessionMachine";

export const DEFAULT_ROUND_BATCH_SIZE = 10;

export function isWordLearnedInGame(rec?: StudyRecordItem): boolean {
  if (!rec) return false;
  return rec.isKilled || rec.stage > 0 || rec.learnTime > 0 || rec.attemptTimes > 0;
}

export function isWordCompletedInClassic(rec?: UserLearnedWordInfo): boolean {
  if (!rec) return false;
  if (rec.score === -1) return true; // slashed / killed
  return !isClassicWordPending(rec.score, rec.spanDays);
}

export interface SelectStudyBatchInput {
  mode: StudyMode;
  bookId: number;
  roadmap: UserRoadMapElementV2[];
  gameRoadmapTopicIds?: number[];
  gameRecords?: StudyRecordItem[];
  classicRecords?: UserLearnedWordInfo[];
  customTopicIds?: number[];
  batchSize?: number;
  nowSec?: number;
}

/**
 * Selects the next study batch honoring official cloud records from BOTH GameApiService
 * and UserStudyApiService so completed new words are never repeated on the next "New Study".
 */
export function selectStudyBatch(input: SelectStudyBatchInput): UserRoadMapElementV2[] {
  const {
    mode,
    bookId,
    roadmap,
    gameRoadmapTopicIds = [],
    gameRecords = [],
    classicRecords = [],
    customTopicIds,
    batchSize = DEFAULT_ROUND_BATCH_SIZE,
    nowSec = Math.floor(Date.now() / 1000),
  } = input;

  const limit = Math.max(1, Math.min(30, batchSize || DEFAULT_ROUND_BATCH_SIZE));
  const roadmapById = new Map<number, UserRoadMapElementV2>();
  for (const el of roadmap) {
    roadmapById.set(el.topicId, el);
  }

  // Order roadmap by GameApiService roadmap when available (preserving options/tagId from v2 roadmap)
  const orderedRoadmap: UserRoadMapElementV2[] = [];
  const seenOrdered = new Set<number>();
  for (const tid of gameRoadmapTopicIds) {
    if (seenOrdered.has(tid)) continue;
    seenOrdered.add(tid);
    const existing = roadmapById.get(tid);
    orderedRoadmap.push(
      existing ?? {
        topicId: tid,
        wordLevelId: bookId,
        tagId: 0,
        options: [],
      }
    );
  }
  for (const el of roadmap) {
    if (!seenOrdered.has(el.topicId)) {
      seenOrdered.add(el.topicId);
      orderedRoadmap.push(el);
    }
  }

  // Custom topic drill (e.g. from WordList / Favorites / Error Book)
  if (customTopicIds && customTopicIds.length > 0) {
    const out: UserRoadMapElementV2[] = [];
    for (const tid of customTopicIds) {
      out.push(
        roadmapById.get(tid) ?? {
          topicId: tid,
          wordLevelId: bookId,
          tagId: 0,
          options: [],
        }
      );
    }
    return out.slice(0, limit);
  }

  const gameMap = new Map<number, StudyRecordItem>();
  for (const g of gameRecords) gameMap.set(g.topicId, g);

  const classicMap = new Map<number, UserLearnedWordInfo>();
  for (const c of classicRecords) classicMap.set(c.topicId, c);

  if (mode === "new") {
    const unlearned = orderedRoadmap.filter((el) => {
      const g = gameMap.get(el.topicId);
      const c = classicMap.get(el.topicId);
      if (isWordLearnedInGame(g)) return false;
      if (isWordCompletedInClassic(c)) return false;
      return true;
    });
    return unlearned.slice(0, limit);
  }

  if (mode === "review") {
    // Prefer GameApiService review scheduling if round records exist
    if (gameMap.size > 0) {
      const learnedGame = orderedRoadmap
        .filter((el) => {
          const g = gameMap.get(el.topicId);
          return g && !g.isKilled && isWordLearnedInGame(g);
        })
        .sort((a, b) => {
          const ga = gameMap.get(a.topicId)!;
          const gb = gameMap.get(b.topicId)!;
          const aDue = ga.nextReviewTime > 0 && ga.nextReviewTime <= nowSec ? 0 : 1;
          const bDue = gb.nextReviewTime > 0 && gb.nextReviewTime <= nowSec ? 0 : 1;
          if (aDue !== bDue) return aDue - bDue;
          return (ga.nextReviewTime || ga.lastModifyTime) - (gb.nextReviewTime || gb.lastModifyTime);
        });
      if (learnedGame.length > 0) return learnedGame.slice(0, limit);
    }

    // Classic review candidates: pending learned words first, then any learned non-killed words
    const classicPending = orderedRoadmap.filter((el) => {
      const c = classicMap.get(el.topicId);
      return c && c.score !== -1 && isClassicWordPending(c.score, c.spanDays);
    });
    if (classicPending.length > 0) return classicPending.slice(0, limit);

    const classicLearned = orderedRoadmap.filter((el) => {
      const c = classicMap.get(el.topicId);
      return c && c.score !== -1 && c.score !== -1024;
    });
    if (classicLearned.length > 0) return classicLearned.slice(0, limit);

    return orderedRoadmap.slice(0, limit);
  }

  // Spell mode: prioritize already-learned non-killed words, fallback to roadmap start
  const learnedForSpell = orderedRoadmap.filter((el) => {
    const g = gameMap.get(el.topicId);
    const c = classicMap.get(el.topicId);
    const inGame = Boolean(g && !g.isKilled && isWordLearnedInGame(g));
    const inClassic = Boolean(c && c.score !== -1 && c.score !== -1024);
    return inGame || inClassic;
  });
  if (learnedForSpell.length > 0) return learnedForSpell.slice(0, limit);
  return orderedRoadmap.slice(0, limit);
}
