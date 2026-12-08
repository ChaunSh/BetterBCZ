/**
 * Official Baicizhan Study Session State Machine.
 * Follows verified Android 7.10.24 / 7.10.26 flows:
 * - Stages: Preparing -> Quiz -> Wiki -> Settlement
 * - Official New Word 3-Stage Progression (`isTodayNew && score < 3`):
 *     Stage 1 (`new_context_choice`): Word + Example Sentence -> Choose Chinese (auto-plays word + sentence)
 *     Stage 2 (`word_to_cn`): Word / Audio -> Choose Chinese (no sentence; auto-plays word)
 *     Stage 3 (`cn_to_word`): Chinese Meaning -> Choose English Word (plays word after answer)
 * - Classic pending logic (`Lhb/d`): score == -1 killed, -1024 untouched,
 *   pending if (isTodayNew && score < 3) || (!isTodayNew && score < 4).
 * - Wrong answers re-enqueue the word at the same stage 2–3 slots later.
 * - Killing ("斩") a word immediately removes all remaining stages of that word from the queue.
 */

import { applyComboCorrect, applyComboWrong, ComboState, createComboState } from "./combo";

export type StudyMode = "new" | "review" | "spell";
export type SessionStage = "preparing" | "quiz" | "wiki" | "settlement";

export type QuestionVariant =
  | "new_context_choice" // New Stage 1: Word + Example Sentence -> Chinese (word + sentence auto-audio)
  | "word_to_cn"         // New Stage 2 / Review: Word -> Chinese (word auto-audio)
  | "cn_to_word"         // New Stage 3: Chinese -> English Word (audio after answer)
  | "spell";             // Spelling mode

export interface QuizOption {
  topicId: number;
  label: string;       // Chinese meaning
  wordLabel?: string;  // English word (used in Stage 3 cn_to_word)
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
  /** Current question variant for this queue entry. */
  questionVariant?: QuestionVariant;
  /** 1-based stage step for display (e.g. 1/3, 2/3, 3/3 for new words). */
  stageStep?: number;
  /** Total stages required to complete this word in this session. */
  stageTotal?: number;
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
  /** Number of stages passed so far in this session (0..3 for new words). */
  stagesPassed: number;
  /** Total stages needed to mark word complete in this session. */
  stagesRequired: number;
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

export const NEW_WORD_STAGE_VARIANTS: readonly QuestionVariant[] = [
  "new_context_choice",
  "word_to_cn",
  "cn_to_word",
] as const;

/** Official Classic pending formula verified from `Lhb/d`. */
export function isClassicWordPending(score: number, spanDays: number): boolean {
  if (score === -1) return false; // killed / slashed
  if (score === -1024) return true; // untouched
  const isTodayNew = spanDays === 0;
  return (isTodayNew && score < 3) || (!isTodayNew && score < 4);
}

/** Deterministically rotates options order for a later stage so answers don't sit in the same slot. */
function rotateOptions(options: QuizOption[], shift: number): QuizOption[] {
  if (options.length <= 1) return options;
  const s = ((shift % options.length) + options.length) % options.length;
  return [...options.slice(s), ...options.slice(0, s)];
}

export function resolveInitialVariant(mode: StudyMode): {
  variant: QuestionVariant;
  totalStages: number;
} {
  if (mode === "spell") return { variant: "spell", totalStages: 1 };
  if (mode === "new") return { variant: "new_context_choice", totalStages: 3 };
  return { variant: "word_to_cn", totalStages: 1 };
}

export function createStudySession(
  mode: StudyMode,
  words: StudyWordCard[],
  nowMs = Date.now()
): StudySessionState {
  const { variant, totalStages } = resolveInitialVariant(mode);
  const stats: Record<number, WordSessionStat> = {};
  const initialQueue: StudyWordCard[] = words.map((w) => {
    const req = w.stageTotal ?? totalStages;
    const initialVariant = w.questionVariant ?? variant;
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
      stagesPassed: 0,
      stagesRequired: req,
    };
    return {
      ...w,
      questionVariant: initialVariant,
      stageStep: w.stageStep ?? 1,
      stageTotal: req,
    };
  });

  return {
    stage: initialQueue.length === 0 ? "settlement" : "quiz",
    mode,
    queue: initialQueue,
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
  let nextStagesPassed = prevStat.stagesPassed;
  let completed = prevStat.completed;

  if (isCorrect) {
    nextStagesPassed = Math.min(prevStat.stagesRequired, prevStat.stagesPassed + 1);
    if (nextStagesPassed >= prevStat.stagesRequired) {
      nextScore = Math.max(prevStat.score + 1, prevStat.isTodayNew ? 3 : 4);
      completed = true;
    } else {
      // Interleave next stage of this new word 3–4 slots later so the learner tests recall after spacing
      nextScore = Math.max(prevStat.score + 1, nextStagesPassed);
      completed = false;
      const nextVariant =
        NEW_WORD_STAGE_VARIANTS[nextStagesPassed] ?? "cn_to_word";
      const nextCard: StudyWordCard = {
        ...card,
        questionVariant: nextVariant,
        stageStep: nextStagesPassed + 1,
        stageTotal: prevStat.stagesRequired,
        options: rotateOptions(card.options, nextStagesPassed + 1),
      };
      const insertAt = Math.min(nextQueue.length, state.currentIndex + 4);
      nextQueue.splice(insertAt, 0, nextCard);
    }
  } else {
    nextScore = Math.max(0, prevStat.score - 1);
    completed = false;
    // Re-insert wrong word at the SAME stage 2–3 slots later for official in-round reinforcement
    const retryCard: StudyWordCard = {
      ...card,
      options: rotateOptions(card.options, 1),
    };
    const insertAt = Math.min(nextQueue.length, state.currentIndex + 3);
    nextQueue.splice(insertAt, 0, retryCard);
  }

  const nextStat: WordSessionStat = {
    ...prevStat,
    attemptTimes: prevStat.attemptTimes + 1,
    correctTimes: prevStat.correctTimes + (isCorrect ? 1 : 0),
    wrongTimes: prevStat.wrongTimes + (isCorrect ? 0 : 1),
    usageTimeMs: prevStat.usageTimeMs + elapsed,
    score: nextScore,
    completed,
    stagesPassed: nextStagesPassed,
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
  // Remove all future stages / retries of the slashed word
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
        stagesPassed: prevStat.stagesRequired,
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
