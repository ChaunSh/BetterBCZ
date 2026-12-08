/**
 * Official Baicizhan Study Session State Machine.
 * Follows verified Android 7.10.24 / 7.10.26 flows:
 * - Stages: Preparing -> Quiz -> Wiki -> Settlement
 * - Classic pending logic (`Lhb/d`): score == -1 killed, -1024 untouched,
 *   pending if (isTodayNew && score < 3) || (!isTodayNew && score < 4).
 * - Round-based tracking (`GameApiService`): tracks attempt_times, correct_times,
 *   usage_time, is_killed, review_count, and combo.
 * - Wrong answers re-enqueue the word into the active queue so the learner must master it
 *   before completing the round.
 */

import { applyComboCorrect, applyComboWrong, ComboState, createComboState } from "./combo";

export type StudyMode = "new" | "review" | "spell";
export type SessionStage = "preparing" | "quiz" | "wiki" | "settlement";

export interface QuizOption {
  topicId: number;
  label: string;
  subLabel?: string;
  imageUri?: string;
  isCorrect: boolean;
}

export interface StudyWordCard {
  topicId: number;
  wordLevelId: number;
  tagId: number;
  word: string;
  accentUs?: string;
  accentUk?: string;
  meanCn: string;
  meanEn?: string;
  sentence?: string;
  sentenceTrans?: string;
  wordAudioUs?: string;
  wordAudioUk?: string;
  sentenceAudio?: string;
  imageUri?: string;
  options: QuizOption[];
  isTodayNew: boolean;
  initialScore: number;
}

export interface WordSessionStat {
  topicId: number;
  attemptTimes: number;
  correctTimes: number;
  wrongTimes: number;
  usageTimeMs: number;
  isKilled: boolean;
  score: number;
  isTodayNew: boolean;
  completed: boolean;
}

export interface StudySessionState {
  stage: SessionStage;
  mode: StudyMode;
  queue: StudyWordCard[];
  currentIndex: number;
  combo: ComboState;
  hintLevel: number;
  lastAnswerCorrect: boolean | null;
  selectedOptionTopicId: number | null;
  stats: Record<number, WordSessionStat>;
  questionStartedAtMs: number;
  totalAttempts: number;
  totalCorrect: number;
}

/** Official Classic pending formula verified from `Lhb/d`. */
export function isClassicWordPending(score: number, spanDays: number): boolean {
  if (score === -1) return false; // killed / slashed
  if (score === -1024) return true; // untouched
  const isTodayNew = spanDays === 0;
  return (isTodayNew && score < 3) || (!isTodayNew && score < 4);
}

export function createStudySession(
  mode: StudyMode,
  words: StudyWordCard[],
  nowMs = Date.now()
): StudySessionState {
  const stats: Record<number, WordSessionStat> = {};
  for (const w of words) {
    stats[w.topicId] = {
      topicId: w.topicId,
      attemptTimes: 0,
      correctTimes: 0,
      wrongTimes: 0,
      usageTimeMs: 0,
      isKilled: false,
      score: w.initialScore === -1024 ? 0 : w.initialScore,
      isTodayNew: w.isTodayNew,
      completed: false,
    };
  }
  return {
    stage: words.length === 0 ? "settlement" : "quiz",
    mode,
    queue: [...words],
    currentIndex: 0,
    combo: createComboState(),
    hintLevel: 0,
    lastAnswerCorrect: null,
    selectedOptionTopicId: null,
    stats,
    questionStartedAtMs: nowMs,
    totalAttempts: 0,
    totalCorrect: 0,
  };
}

export function currentWord(state: StudySessionState): StudyWordCard | null {
  return state.queue[state.currentIndex] ?? null;
}

export function submitAnswer(
  state: StudySessionState,
  isCorrect: boolean,
  selectedOptionTopicId: number | null,
  nowMs = Date.now()
): StudySessionState {
  const card = currentWord(state);
  if (!card || state.stage !== "quiz") return state;

  const prevStat = state.stats[card.topicId];
  const elapsed = Math.max(0, nowMs - state.questionStartedAtMs);
  const nextQueue = [...state.queue];

  let nextScore = prevStat.score;
  let completed = prevStat.completed;
  if (isCorrect) {
    nextScore = Math.max(prevStat.score + 1, prevStat.isTodayNew ? 3 : 4);
    completed = true;
  } else {
    nextScore = Math.max(0, prevStat.score - 1);
    completed = false;
    // Re-insert wrong word 2 slots later (or at queue tail) for official in-round reinforcement
    const insertAt = Math.min(nextQueue.length, state.currentIndex + 3);
    nextQueue.splice(insertAt, 0, card);
  }

  const nextStat: WordSessionStat = {
    ...prevStat,
    attemptTimes: prevStat.attemptTimes + 1,
    correctTimes: prevStat.correctTimes + (isCorrect ? 1 : 0),
    wrongTimes: prevStat.wrongTimes + (isCorrect ? 0 : 1),
    usageTimeMs: prevStat.usageTimeMs + elapsed,
    score: nextScore,
    completed,
  };

  return {
    ...state,
    stage: "wiki",
    queue: nextQueue,
    combo: isCorrect ? applyComboCorrect(state.combo) : applyComboWrong(state.combo),
    lastAnswerCorrect: isCorrect,
    selectedOptionTopicId,
    stats: {
      ...state.stats,
      [card.topicId]: nextStat,
    },
    totalAttempts: state.totalAttempts + 1,
    totalCorrect: state.totalCorrect + (isCorrect ? 1 : 0),
  };
}

export function killCurrentWord(state: StudySessionState, nowMs = Date.now()): StudySessionState {
  const card = currentWord(state);
  if (!card) return state;

  const prevStat = state.stats[card.topicId];
  const elapsed = Math.max(0, nowMs - state.questionStartedAtMs);
  // Remove any future re-enqueued copies of the slashed word
  const filteredQueue = state.queue.filter(
    (item, idx) => idx <= state.currentIndex || item.topicId !== card.topicId
  );

  const nextState: StudySessionState = {
    ...state,
    queue: filteredQueue,
    combo: applyComboCorrect(state.combo),
    lastAnswerCorrect: true,
    stats: {
      ...state.stats,
      [card.topicId]: {
        ...prevStat,
        attemptTimes: prevStat.attemptTimes + 1,
        correctTimes: prevStat.correctTimes + 1,
        usageTimeMs: prevStat.usageTimeMs + elapsed,
        isKilled: true,
        score: -1, // Official classic kill marker
        completed: true,
      },
    },
    totalAttempts: state.totalAttempts + 1,
    totalCorrect: state.totalCorrect + 1,
  };

  return advanceToNextWord(nextState, nowMs);
}

export function revealNextHint(state: StudySessionState): StudySessionState {
  if (state.stage !== "quiz") return state;
  return {
    ...state,
    hintLevel: Math.min(2, state.hintLevel + 1),
  };
}

export function advanceToNextWord(state: StudySessionState, nowMs = Date.now()): StudySessionState {
  const nextIndex = state.currentIndex + 1;
  if (nextIndex >= state.queue.length) {
    return {
      ...state,
      stage: "settlement",
      lastAnswerCorrect: null,
      selectedOptionTopicId: null,
      hintLevel: 0,
    };
  }
  return {
    ...state,
    stage: "quiz",
    currentIndex: nextIndex,
    lastAnswerCorrect: null,
    selectedOptionTopicId: null,
    hintLevel: 0,
    questionStartedAtMs: nowMs,
  };
}

export function computeCorrectRatePercent(state: StudySessionState): number {
  if (state.totalAttempts === 0) return 100;
  return Math.round((state.totalCorrect / state.totalAttempts) * 100);
}
