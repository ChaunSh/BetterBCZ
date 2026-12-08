import { describe, expect, it } from "vitest";
import { applyComboCorrect, applyComboWrong, createComboState, getComboTier } from "./combo";
import {
  advanceToNextWord,
  computeCorrectRatePercent,
  createStudySession,
  currentWord,
  isClassicWordPending,
  killCurrentWord,
  submitAnswer,
  StudyWordCard,
} from "./sessionMachine";
import { buildSpellPrompt, evaluateSpelling } from "./spellEngine";
import { selectWordAudioUrl } from "../audio/studyAudioController";
import { evaluateWikiModuleAccess, getCardPointSceneKey } from "../wiki/entitlementGuard";
import { resolveQuizLayout } from "./quizLayout";
import { formatWinStreakDate, shouldSubmitTodayWinStreak } from "./winStreak";
import { selectStudyBatch } from "./wordQueueSelector";
import {
  clearStudyCheckpoint,
  loadStudyCheckpoint,
  saveStudyCheckpoint,
  summarizeCheckpointProgress,
} from "./sessionPersistence";

function sampleCard(topicId: number, word: string): StudyWordCard {
  return {
    topicId,
    wordLevelId: 1,
    tagId: 1,
    word,
    meanCn: `释义 ${word}`,
    options: [
      { topicId, label: `释义 ${word}`, isCorrect: true },
      { topicId: topicId + 100, label: "干扰项", isCorrect: false },
    ],
    isTodayNew: true,
    initialScore: -1024,
  };
}

describe("Core Study Engines", () => {
  it("matches official combo tiers and 999 cap", () => {
    let s = createComboState();
    for (let i = 0; i < 10; i++) s = applyComboCorrect(s);
    expect(s.current).toBe(10);
    expect(s.tier).toBe(2);
    expect(s.justReachedMilestone).toBe(true);
    expect(getComboTier(100)).toBe(5);
    s = applyComboWrong(s);
    expect(s.current).toBe(0);
    expect(s.maxCombo).toBe(10);
  });

  it("matches official classic pending formula", () => {
    expect(isClassicWordPending(-1, 0)).toBe(false); // killed
    expect(isClassicWordPending(-1024, 0)).toBe(true); // untouched
    expect(isClassicWordPending(2, 0)).toBe(true); // today new < 3
    expect(isClassicWordPending(3, 0)).toBe(false); // today new >= 3
    expect(isClassicWordPending(3, 2)).toBe(true); // review < 4
    expect(isClassicWordPending(4, 2)).toBe(false); // review >= 4
  });

  it("runs 3-stage progression for new words, re-enqueues wrong answers, and removes slashed words cleanly", () => {
    const words = [sampleCard(1, "alpha"), sampleCard(2, "beta")];
    let sess = createStudySession("new", words, 1000);
    expect(currentWord(sess)?.topicId).toBe(1);
    expect(currentWord(sess)?.questionVariant).toBe("new_context_choice");
    expect(currentWord(sess)?.stageStep).toBe(1);
    expect(currentWord(sess)?.stageTotal).toBe(3);

    // Wrong answer on alpha Stage 1 -> transitions to wiki and re-inserts Stage 1 retry
    sess = submitAnswer(sess, false, 101, 2000);
    expect(sess.stage).toBe("wiki");
    expect(sess.queue.length).toBe(3);
    expect(sess.combo.current).toBe(0);

    // Advance to beta and kill it -> removes beta cleanly
    sess = advanceToNextWord(sess, 3000);
    expect(currentWord(sess)?.topicId).toBe(2);
    sess = killCurrentWord(sess, 4000);
    expect(sess.stats[2].isKilled).toBe(true);
    expect(sess.stats[2].score).toBe(-1);

    // Retried alpha Stage 1 -> correct -> promotes to Stage 2 (word_to_cn), NOT settled yet!
    expect(currentWord(sess)?.topicId).toBe(1);
    expect(currentWord(sess)?.questionVariant).toBe("new_context_choice");
    sess = submitAnswer(sess, true, 1, 5000);
    expect(sess.stats[1].completed).toBe(false);
    expect(sess.stats[1].stagesPassed).toBe(1);

    // Advance to alpha Stage 2 (word_to_cn) -> correct -> promotes to Stage 3 (cn_to_word)
    sess = advanceToNextWord(sess, 6000);
    expect(currentWord(sess)?.questionVariant).toBe("word_to_cn");
    expect(currentWord(sess)?.stageStep).toBe(2);
    sess = submitAnswer(sess, true, 1, 7000);
    expect(sess.stats[1].completed).toBe(false);
    expect(sess.stats[1].stagesPassed).toBe(2);

    // Advance to alpha Stage 3 (cn_to_word) -> correct -> completes alpha and settles!
    sess = advanceToNextWord(sess, 8000);
    expect(currentWord(sess)?.questionVariant).toBe("cn_to_word");
    expect(currentWord(sess)?.stageStep).toBe(3);
    sess = submitAnswer(sess, true, 1, 9000);
    expect(sess.stats[1].completed).toBe(true);
    expect(sess.stats[1].score).toBeGreaterThanOrEqual(3);

    sess = advanceToNextWord(sess, 10000);
    expect(sess.stage).toBe("settlement");
    expect(computeCorrectRatePercent(sess)).toBe(80);
  });

  it("evaluates spelling prompts and accent audio fallback", () => {
    const prompt = buildSpellPrompt("stellar", "fill_blank");
    expect(prompt.maskedDisplay).toBe("s_____r");
    expect(evaluateSpelling("Stellar", "  stellar ").correct).toBe(true);
    expect(evaluateSpelling("stellar", "stelar").firstMismatchIndex).toBe(4);

    expect(
      selectWordAudioUrl({ wordUs: "/us/a.mp3" }, "uk")
    ).toBe("https://7n.bczcdn.com/us/a.mp3");
  });

  it("strictly enforces VIP and server free quota on gated wiki tabs", () => {
    expect(
      evaluateWikiModuleAccess("BASIC", { isVipActive: false, vipExpireTimeMs: 0 }).allowed
    ).toBe(true);

    expect(
      evaluateWikiModuleAccess("ROOT_AFFIX", { isVipActive: false, vipExpireTimeMs: 0, remainingFreeQuota: 0 }).reason
    ).toBe("vip_required");

    expect(
      evaluateWikiModuleAccess("EXAM_FREQ", { isVipActive: false, vipExpireTimeMs: 0, remainingFreeQuota: 2 })
    ).toEqual({ allowed: false, requiresQuotaConsume: true, reason: "free_quota_available" });

    expect(
      evaluateWikiModuleAccess("ROOT_AFFIX", { isVipActive: true, vipExpireTimeMs: 9_999_999_999_999 }, 1000).allowed
    ).toBe(true);

    // Official CardPointScene.General wire keys verified from classes10.dex
    expect(getCardPointSceneKey("BASIC")).toBeNull();
    expect(getCardPointSceneKey("ROOT_AFFIX")).toBe("word_root_affix");
    expect(getCardPointSceneKey("EXAM_FREQ")).toBe("real_exam");
  });

  it("resolves responsive quiz layouts for portrait, wide landscape, and manual overrides", () => {
    expect(resolveQuizLayout("auto", 412, 915)).toBe("bottom-rows");
    expect(resolveQuizLayout("auto", 1280, 800)).toBe("right-rows");
    expect(resolveQuizLayout("auto", 860, 800)).toBe("grid-2x2");
    expect(resolveQuizLayout("grid-2x2", 412, 915)).toBe("grid-2x2");
    expect(resolveQuizLayout("right-rows", 412, 915)).toBe("right-rows");
    expect(resolveQuizLayout("bottom-rows", 1280, 800)).toBe("bottom-rows");
  });

  it("matches official WinningStreakImpl 5-word daily threshold and yyyyMMdd date format", () => {
    const today = formatWinStreakDate(new Date(2026, 11, 8));
    expect(today).toBe(20261208);

    const enabledNotYetToday = {
      enable: 1,
      winStreakDays: 3,
      latestWinStreakDate: 20261207,
      enableExperienceRanking: 1,
      taskStatus: 0,
    };
    expect(shouldSubmitTodayWinStreak(4, enabledNotYetToday, today)).toBe(false);
    expect(shouldSubmitTodayWinStreak(5, enabledNotYetToday, today)).toBe(true);
    expect(
      shouldSubmitTodayWinStreak(10, { ...enabledNotYetToday, latestWinStreakDate: today }, today)
    ).toBe(false);
    expect(
      shouldSubmitTodayWinStreak(10, { ...enabledNotYetToday, enable: 0 }, today)
    ).toBe(false);
  });

  it("excludes words already learned in either GameApiService or Classic mode on next New Study", () => {
    const roadmap = Array.from({ length: 25 }, (_, i) => ({
      topicId: 100 + i,
      wordLevelId: 1,
      tagId: 0,
      options: [],
    }));

    // Round-mode records for the first 10 words (100..109)
    const gameRecords = Array.from({ length: 10 }, (_, i) => ({
      topicId: 100 + i,
      stage: 2,
      isKilled: false,
      halfTime: 1,
      nextReviewTime: 2_000_000_000,
      learnTime: 1_700_000_000,
      lastModifyTime: 1_700_000_000_000,
      correctTimes: 1,
      attemptTimes: 1,
      usageTime: 4,
      reviewCount: 1,
    }));

    const nextNewBatch = selectStudyBatch({
      mode: "new",
      bookId: 1,
      roadmap,
      gameRecords,
      classicRecords: [],
      batchSize: 10,
    });
    expect(nextNewBatch.map((w) => w.topicId)).toEqual([
      110, 111, 112, 113, 114, 115, 116, 117, 118, 119,
    ]);

    // Classic-mode completed today records (score >= 3, spanDays = 0) should also be skipped
    const classicRecords = [
      {
        topicId: 110,
        score: 3,
        usedTime: 5,
        wrongTimes: 0,
        doneTimes: 1,
        spanDays: 0,
        updateDays: 0,
        createdAt: 1_700_000_000,
        spellScore: 0,
        listeningScore: 0,
        chnScore: 0,
        reviewRound: 1,
      },
    ];
    const nextAfterClassic = selectStudyBatch({
      mode: "new",
      bookId: 1,
      roadmap,
      gameRecords,
      classicRecords,
      batchSize: 5,
    });
    expect(nextAfterClassic.map((w) => w.topicId)).toEqual([111, 112, 113, 114, 115]);

    // Review mode prioritizes due GameApiService learned words
    const reviewBatch = selectStudyBatch({
      mode: "review",
      bookId: 1,
      roadmap,
      gameRecords,
      batchSize: 5,
      nowSec: 2_100_000_000,
    });
    expect(reviewBatch.map((w) => w.topicId)).toEqual([100, 101, 102, 103, 104]);
  });

  it("saves, resumes, expires next day, and clears mid-round study checkpoints", () => {
    const store = new Map<string, string>();
    const mockStorage = {
      get length() { return store.size; },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    };
    (globalThis as unknown as { localStorage: typeof mockStorage }).localStorage = mockStorage;

    const today = new Date(2026, 11, 9, 10, 0, 0);
    const tomorrow = new Date(2026, 11, 10, 9, 0, 0);
    const words = [sampleCard(1, "alpha"), sampleCard(2, "beta")];
    let sess = createStudySession("new", words, today.getTime());
    sess = submitAnswer(sess, true, 1, today.getTime() + 1000);
    sess = advanceToNextWord(sess, today.getTime() + 2000);

    const saved = saveStudyCheckpoint(
      42,
      {
        bookId: 99,
        mode: "new",
        state: sess,
        roundMeta: { roundId: "r-123", version: 7 },
        useGameSync: true,
        gameRecordVersion: 7,
        previousWord: words[0],
        prevGameRecords: [],
        wordTags: [[1, 1], [2, 1]],
      },
      today
    );
    expect(saved).toBe(true);

    const resumed = loadStudyCheckpoint(42, 99, "new", today);
    expect(resumed).not.toBeNull();
    expect(resumed?.state.currentIndex).toBe(1);
    expect(resumed?.state.stats[1].stagesPassed).toBe(1);
    expect(resumed?.roundMeta?.roundId).toBe("r-123");
    expect(resumed?.previousWord?.word).toBe("alpha");
    expect(summarizeCheckpointProgress(resumed)).toEqual({ mastered: 0, total: 2, attempts: 1 });

    // Next calendar day automatically expires the stale checkpoint
    expect(loadStudyCheckpoint(42, 99, "new", tomorrow)).toBeNull();

    // Explicit clear removes checkpoint cleanly
    saveStudyCheckpoint(
      42,
      {
        bookId: 99,
        mode: "new",
        state: sess,
        roundMeta: null,
        useGameSync: false,
        gameRecordVersion: 0,
        previousWord: null,
        prevGameRecords: [],
        wordTags: [],
      },
      today
    );
    clearStudyCheckpoint(42, 99, "new");
    expect(loadStudyCheckpoint(42, 99, "new", today)).toBeNull();
  });
});
