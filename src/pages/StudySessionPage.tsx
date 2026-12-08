import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Flame,
  HelpCircle,
  History,
  Scissors,
  Sliders,
  Volume2,
  VolumeX,
  X,
  BookOpen,
  CalendarCheck,
  LayoutGrid,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore, type ActiveStudyLaunch } from "../stores/appStore";
import {
  tauriApi,
  type StudyRecordItem,
  type UserDoneWordRecord,
  type UserLearnedWordInfo,
  type WordListWordMetaV2,
} from "../services/tauriApi";
import {
  advanceToNextWord,
  computeCorrectRatePercent,
  createStudySession,
  currentWord,
  killCurrentWord,
  revealNextHint,
  submitAnswer,
  type QuizOption,
  type StudySessionState,
  type StudyWordCard,
} from "../core/study/sessionMachine";
import { selectStudyBatch } from "../core/study/wordQueueSelector";
import { buildSpellPrompt, evaluateSpelling } from "../core/study/spellEngine";
import {
  normalizeMediaUrl,
  selectWordAudioUrl,
  StudyAudioController,
  type AccentPreference,
} from "../core/audio/studyAudioController";
import { studySfx } from "../core/audio/studySfx";
import {
  loadQuizLayoutPreference,
  resolveQuizLayout,
  saveQuizLayoutPreference,
  type QuizLayoutPreference,
} from "../core/study/quizLayout";
import { formatWinStreakDate, shouldSubmitTodayWinStreak } from "../core/study/winStreak";
import {
  clearStudyCheckpoint,
  loadStudyCheckpoint,
  saveStudyCheckpoint,
} from "../core/study/sessionPersistence";
import {
  formatGamepadButtonLabel,
  isEditableTarget,
  resolveActionForEvent,
  resolveActionForGamepadButton,
  type SemanticAction,
} from "../input/inputMap";
import { gamepadEngine, type GamepadConnectionSnapshot } from "../input/gamepadEngine";
import { WordDetailPanel } from "../components/WordDetailPanel";

interface StudySessionPageProps {
  launch: ActiveStudyLaunch;
}

/** Highlights target word or phrase inside the English example sentence cleanly without HTML injection. */
function renderHighlightedSentence(sentence: string, targetWord: string): React.ReactNode {
  const cleanWord = targetWord.trim();
  if (!cleanWord) return sentence;
  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${escaped}\\w*)`, "gi");
  const parts = sentence.split(re);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <span key={idx} className="quiz-highlight-word">
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const StudySessionPage: React.FC<StudySessionPageProps> = ({ launch }) => {
  const { t, fmt } = useI18n();
  const {
    session,
    settings,
    updateSettings,
    shortcuts,
    gamepadShortcuts,
    entitlements,
    selectedPlans,
    studyHome,
    winStreak,
    setWinStreak,
    closeStudy,
  } = useAppStore();

  const [gamepadStatus, setGamepadStatus] = useState<GamepadConnectionSnapshot>(() =>
    gamepadEngine.getStatus()
  );
  useEffect(() => gamepadEngine.subscribeStatus(setGamepadStatus), []);
  const hasGamepad = gamepadStatus.connectedCount > 0;

  const [state, setState] = useState<StudySessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accent, setAccent] = useState<AccentPreference>("us");
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [showAudioPopover, setShowAudioPopover] = useState(false);
  const [layoutPref, setLayoutPref] = useState<QuizLayoutPreference>(() => loadQuizLayoutPreference());
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1200,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  }));
  const [spellInput, setSpellInput] = useState("");
  const [showKillConfirm, setShowKillConfirm] = useState(false);
  const [previousWord, setPreviousWord] = useState<StudyWordCard | null>(null);
  const [showPrevDetail, setShowPrevDetail] = useState(false);
  const [loadingPrevDetail, setLoadingPrevDetail] = useState(false);
  const [syncState, setSyncState] = useState<"idle" | "syncing" | "done" | "error">("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [streakUpdatedDays, setStreakUpdatedDays] = useState<number | null>(null);
  const [dakaMsg, setDakaMsg] = useState<string | null>(null);
  const [roundMeta, setRoundMeta] = useState<{ roundId: string; version: number } | null>(null);
  const [useGameSync, setUseGameSync] = useState<boolean>(Boolean(session?.gameMode));
  const [gameRecordVersion, setGameRecordVersion] = useState<number>(0);
  const prevGameRecordsRef = useRef<Map<number, StudyRecordItem>>(new Map());
  const wordTagMapRef = useRef<Map<number, number>>(new Map());

  const audioRef = useRef<StudyAudioController>(new StudyAudioController());
  const isRoundMode = Boolean(session?.gameMode);
  const planForBook = selectedPlans.find((p) => p.bookId === launch.bookId);
  const configuredBatchSize =
    planForBook && planForBook.countPerRound >= 5 ? Math.min(30, planForBook.countPerRound) : 10;

  const voiceVolume = settings?.voiceVolume ?? 100;
  const sfxVolume = settings?.sfxVolume ?? 80;
  const confirmBeforeKill = settings?.confirmBeforeKill ?? true;

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    audioRef.current.setVolume(voiceVolume / 100);
  }, [voiceVolume]);

  useEffect(() => {
    studySfx.setEnabled(sfxEnabled);
    studySfx.setVolume(sfxVolume / 100);
  }, [sfxEnabled, sfxVolume]);

  const effectiveLayout = useMemo(
    () => resolveQuizLayout(layoutPref, viewport.w, viewport.h),
    [layoutPref, viewport.w, viewport.h]
  );

  const cycleLayoutPref = () => {
    const order: QuizLayoutPreference[] = ["auto", "grid-2x2", "right-rows", "bottom-rows"];
    const next = order[(order.indexOf(layoutPref) + 1) % order.length];
    setLayoutPref(next);
    saveQuizLayoutPreference(next);
  };

  const isCustomDrill = Boolean(launch.customTopicIds && launch.customTopicIds.length > 0);

  // Prepare real study queue — or seamlessly resume unfinished mid-round checkpoint (#resume)
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        if (!isCustomDrill) {
          const saved = loadStudyCheckpoint(session?.uniqueId, launch.bookId, launch.mode);
          if (saved && saved.state.queue.length > 0 && saved.state.stage !== "settlement") {
            let resumedState = saved.state;
            let resumedPrev = saved.previousWord;
            // If exited while viewing wiki feedback after answering, advance smoothly to the next quiz word
            if (resumedState.stage === "wiki") {
              const justAnswered = currentWord(resumedState);
              if (justAnswered) resumedPrev = justAnswered;
              resumedState = advanceToNextWord(resumedState);
            }
            if (resumedState.stage !== "settlement") {
              prevGameRecordsRef.current = new Map(saved.prevGameRecords);
              wordTagMapRef.current = new Map(saved.wordTags);
              if (alive) {
                setRoundMeta(saved.roundMeta);
                setUseGameSync(saved.useGameSync);
                setGameRecordVersion(saved.gameRecordVersion);
                setPreviousWord(resumedPrev);
                setState(resumedState);
                setLoading(false);
              }
              return;
            }
            clearStudyCheckpoint(session?.uniqueId, launch.bookId, launch.mode);
          }
        }

        const [roadmap, learned, gameRecResp, gameRoadmapResp, bookMetaV3] = await Promise.all([
          tauriApi.getRoadmapV2(launch.bookId),
          tauriApi.getLearnedWords(launch.bookId).catch(() => [] as UserLearnedWordInfo[]),
          tauriApi.gameGetStudyRecord(launch.bookId).catch(() => null),
          tauriApi.gameGetRoadmap(launch.bookId).catch(() => null),
          tauriApi.getWordMetaV3(launch.bookId).catch(() => [] as WordListWordMetaV2[]),
        ]);

        const learnedMap = new Map<number, UserLearnedWordInfo>();
        for (const item of learned) learnedMap.set(item.topicId, item);

        const prevGameMap = new Map<number, StudyRecordItem>();
        for (const rec of gameRecResp?.studyRecords ?? []) {
          prevGameMap.set(rec.topicId, rec);
        }
        prevGameRecordsRef.current = prevGameMap;

        const effectiveRoundMode =
          isRoundMode ||
          Boolean(gameRecResp && (gameRecResp.version > 0 || gameRecResp.studyRecords.length > 0));
        if (alive) {
          setUseGameSync(effectiveRoundMode);
          setGameRecordVersion(gameRecResp?.version ?? 0);
        }

        const batch = selectStudyBatch({
          mode: launch.mode,
          bookId: launch.bookId,
          roadmap,
          gameRoadmapTopicIds: gameRoadmapResp?.topicIds ?? [],
          gameRecords: gameRecResp?.studyRecords ?? [],
          classicRecords: learned,
          customTopicIds: launch.customTopicIds,
          batchSize: configuredBatchSize,
        });

        const tagMap = new Map<number, number>();
        for (const el of batch) tagMap.set(el.topicId, el.tagId || 0);
        wordTagMapRef.current = tagMap;

        if (batch.length === 0) {
          if (alive) {
            setState(createStudySession(launch.mode, []));
            setLoading(false);
          }
          return;
        }

        // Start official round on GameApiService when account uses Round-Based mode
        if (effectiveRoundMode) {
          try {
            const ver = gameRecResp?.version ?? 0;
            const roundWords = batch.map((b) => ({ topicId: b.topicId, halfDay: 0, halfDayUpdated: 0 }));
            const started = await tauriApi.gameStartRound(
              launch.bookId,
              roundWords,
              ver,
              launch.mode === "review" ? 2 : 1,
              1
            );
            if (alive) {
              setRoundMeta({ roundId: started.roundInfo.roundId, version: ver });
            }
          } catch {
            // Settlement will fall back to `gameSubmitStudyRecord` so progress still persists
          }
        }

        // Build complete meta lookup across ALL target & distractor IDs so NO option EVER falls back to "选项 #数字"!
        const metaByTopic = new Map<number, WordListWordMetaV2>();
        for (const m of bookMetaV3) {
          metaByTopic.set(m.topicKey.topicId, m);
        }

        const roadmapByTopic = new Map(roadmap.map((r) => [r.topicId, r]));
        const allIds = new Set<number>();
        for (const el of batch) {
          allIds.add(el.topicId);
          for (const optId of el.options.slice(0, 3)) allIds.add(optId);
        }

        // Fetch any topic IDs not yet in bookMetaV3 via get_word_list_word_meta_v2
        const missingKeys = Array.from(allIds)
          .filter((id) => !metaByTopic.has(id))
          .map((id) => {
            const rm = roadmapByTopic.get(id);
            return {
              topicId: id,
              wordLevelId: rm?.wordLevelId || launch.bookId,
              tagId: rm?.tagId || 0,
            };
          });

        const [fetchedMetaV2, mediaList] = await Promise.all([
          missingKeys.length > 0
            ? tauriApi.getWordMetaV2(missingKeys).catch(() => [] as WordListWordMetaV2[])
            : Promise.resolve([] as WordListWordMetaV2[]),
          tauriApi.getMediaBatch(Array.from(allIds)).catch(() => []),
        ]);

        for (const m of fetchedMetaV2) {
          metaByTopic.set(m.topicKey.topicId, m);
        }
        const mediaById = new Map(mediaList.map((m) => [m.topicId, m]));

        // Pool of all valid words with Chinese meanings for guaranteed clean distractors
        const validMeaningPool: Array<{ topicId: number; meanCn: string; word: string }> = [];
        for (const [tid, m] of metaByTopic.entries()) {
          if (m.meanCn && m.meanCn.trim()) {
            validMeaningPool.push({ topicId: tid, meanCn: m.meanCn.trim(), word: m.word });
          }
        }
        for (const m of mediaList) {
          if (m.wordMeanCn && m.wordMeanCn.trim() && !metaByTopic.has(m.topicId)) {
            validMeaningPool.push({ topicId: m.topicId, meanCn: m.wordMeanCn.trim(), word: m.word });
          }
        }

        // Fetch rich TopicResourceV2 (WordDictV2 + ZpkInfo + WordMedia) for the 12 target cards in parallel
        const cards: StudyWordCard[] = await Promise.all(
          batch.map(async (el, idx) => {
            const key = {
              topicId: el.topicId,
              wordLevelId: el.wordLevelId || launch.bookId,
              tagId: el.tagId || 0,
            };
            const topicRes = await tauriApi.getTopicV2(key, 1).catch(() => null);
            const meta = metaByTopic.get(el.topicId);
            const media = topicRes?.media ?? mediaById.get(el.topicId);
            const dict = topicRes?.dict;
            const basic = dict?.wordBasicInfo;
            const firstSentence = dict?.sentences?.[0];

            let parsedMeta: Record<string, unknown> = {};
            let unpackedUris: Record<string, string> = {};
            if (topicRes?.zpkInfo?.zpkUri) {
              try {
                const unpacked = await tauriApi.fetchZpk(el.topicId, topicRes.zpkInfo.zpkUri);
                unpackedUris = unpacked.dataUris;
                if (unpacked.metaJson) {
                  parsedMeta = JSON.parse(unpacked.metaJson) as Record<string, unknown>;
                }
              } catch {
                // WordDictV2 + WordMeta still provide complete phonetics, meanings & sentences
              }
            }

            const findUri = (suffix: string) =>
              Object.entries(unpackedUris).find(([k]) => k.toLowerCase().endsWith(suffix))?.[1];

            const dictMeanCn = dict?.chnMeans
              ?.map((m) => (m.meanType ? `${m.meanType} ${m.mean}` : m.mean))
              .filter(Boolean)
              .join("；");
            const dictMeanEn = dict?.enMeans
              ?.map((m) => (m.meanType ? `${m.meanType} ${m.mean}` : m.mean))
              .filter(Boolean)
              .join("; ");

            const wordText =
              basic?.word ||
              meta?.word ||
              (typeof parsedMeta.word === "string" ? parsedMeta.word : "") ||
              media?.word ||
              `Word #${el.topicId}`;

            const meanCn =
              dictMeanCn ||
              meta?.meanCn ||
              (typeof parsedMeta.mean_cn === "string" ? parsedMeta.mean_cn : "") ||
              media?.wordMeanCn ||
              wordText;

            // Build 3 clean distractors guaranteed to have BOTH Chinese meanings & English words (ZERO "选项 #数字")
            const usedMeans = new Set<string>([meanCn.trim()]);
            const usedWords = new Set<string>([wordText.trim().toLowerCase()]);
            const usedIds = new Set<number>([el.topicId]);
            const distractors: QuizOption[] = [];

            for (const oid of el.options) {
              if (distractors.length >= 3) break;
              if (usedIds.has(oid)) continue;
              const om = metaByTopic.get(oid);
              const omed = mediaById.get(oid);
              const label = (om?.meanCn || omed?.wordMeanCn || "").trim();
              const wordLabel = (om?.word || omed?.word || "").trim();
              if (label && !usedMeans.has(label)) {
                usedIds.add(oid);
                usedMeans.add(label);
                if (wordLabel) usedWords.add(wordLabel.toLowerCase());
                distractors.push({
                  topicId: oid,
                  label,
                  wordLabel: wordLabel || label,
                  isCorrect: false,
                });
              }
            }

            // Fill remaining distractor slots from real words in the book's WordListWordMeta pool
            if (distractors.length < 3 && validMeaningPool.length > 0) {
              const startOffset = (el.topicId * 7 + idx * 13) % validMeaningPool.length;
              for (let k = 0; k < validMeaningPool.length && distractors.length < 3; k++) {
                const cand = validMeaningPool[(startOffset + k) % validMeaningPool.length];
                if (
                  !usedIds.has(cand.topicId) &&
                  !usedMeans.has(cand.meanCn) &&
                  !usedWords.has(cand.word.toLowerCase())
                ) {
                  usedIds.add(cand.topicId);
                  usedMeans.add(cand.meanCn);
                  usedWords.add(cand.word.toLowerCase());
                  distractors.push({
                    topicId: cand.topicId,
                    label: cand.meanCn,
                    wordLabel: cand.word,
                    isCorrect: false,
                  });
                }
              }
            }

            const rawOptions: QuizOption[] = [
              { topicId: el.topicId, label: meanCn, wordLabel: wordText, isCorrect: true },
              ...distractors,
            ];
            rawOptions.sort(
              (a, b) =>
                ((a.topicId * 31 + el.topicId) % 97) - ((b.topicId * 31 + el.topicId) % 97)
            );

            const sentenceText =
              firstSentence?.sentence ||
              (typeof parsedMeta.sentence === "string" ? parsedMeta.sentence : "") ||
              media?.wordSentence ||
              undefined;
            const sentenceTransText =
              firstSentence?.sentenceTrans ||
              (typeof parsedMeta.sentence_trans === "string" ? parsedMeta.sentence_trans : "") ||
              undefined;

            const prev = learnedMap.get(el.topicId);
            return {
              topicId: el.topicId,
              wordLevelId: el.wordLevelId || launch.bookId,
              tagId: el.tagId || 0,
              word: wordText,
              accentUs:
                basic?.accentUsa ||
                (typeof parsedMeta.accent === "string" ? parsedMeta.accent : undefined),
              accentUk: basic?.accentUk || undefined,
              meanCn,
              meanEn:
                dictMeanEn ||
                (typeof parsedMeta.mean_en === "string" ? parsedMeta.mean_en : undefined),
              sentence: sentenceText,
              sentenceTrans: sentenceTransText,
              wordAudioUs:
                basic?.accentUsaAudioUri ||
                meta?.accentUsaAudioUri ||
                media?.m4aAudioPath ||
                findUri(".mp3") ||
                findUri(".m4a"),
              wordAudioUk: basic?.accentUkAudioUri || media?.amrAudioPath,
              sentenceAudio:
                firstSentence?.audioUri || findUri("sentence.mp3") || findUri("s.mp3"),
              imageUri:
                normalizeMediaUrl(firstSentence?.imgUri) ||
                findUri(".jpg") ||
                findUri(".png") ||
                findUri(".webp") ||
                undefined,
              options: rawOptions,
              isTodayNew: !prev || prev.spanDays === 0,
              initialScore: prev?.score ?? -1024,
            };
          })
        );

        // Resolve most recent previously learned word in this book so the top bar immediately displays it on entry
        let initialPrevCard: StudyWordCard | null = null;
        const latestGameRec = (gameRecResp?.studyRecords ?? [])
          .filter((r) => r.learnTime > 0 || r.stage > 0 || r.attemptTimes > 0)
          .sort((a, b) => (b.lastModifyTime || b.learnTime * 1000) - (a.lastModifyTime || a.learnTime * 1000))[0];
        const latestClassicRec = [...learned]
          .filter((r) => r.score !== -1024)
          .sort((a, b) => b.createdAt - a.createdAt)[0];
        const latestPrevId = latestGameRec?.topicId ?? latestClassicRec?.topicId ?? null;
        if (latestPrevId) {
          const pm = metaByTopic.get(latestPrevId);
          const pmed = mediaById.get(latestPrevId);
          if (pm || pmed) {
            initialPrevCard = {
              topicId: latestPrevId,
              wordLevelId: launch.bookId,
              tagId: roadmapByTopic.get(latestPrevId)?.tagId ?? 0,
              word: pm?.word || pmed?.word || `Word #${latestPrevId}`,
              meanCn: pm?.meanCn || pmed?.wordMeanCn || "",
              wordAudioUs: pm?.accentUsaAudioUri || pmed?.m4aAudioPath,
              wordAudioUk: pmed?.amrAudioPath,
              sentence: pmed?.wordSentence || undefined,
              options: [],
              isTodayNew: false,
              initialScore: 3,
            };
          }
        }

        if (alive) {
          if (initialPrevCard) {
            setPreviousWord((cur) => cur ?? initialPrevCard);
          }
          setState(createStudySession(launch.mode, cards));
        }
      } catch (e) {
        if (alive) setLoadError(String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      audioRef.current.stop();
    };
  }, [launch, isRoundMode]);

  const activeWord = state ? currentWord(state) : null;
  const activeVariant =
    activeWord?.questionVariant ?? (launch.mode === "spell" ? "spell" : "word_to_cn");

  const playWordAudioFor = useCallback(
    (card: StudyWordCard | null) => {
      if (!card) return;
      const url = selectWordAudioUrl(
        { wordUs: card.wordAudioUs, wordUk: card.wordAudioUk },
        accent
      );
      audioRef.current.playUrl(url, 1800);
    },
    [accent]
  );

  const playSentenceAudioFor = useCallback((card: StudyWordCard | null) => {
    if (!card?.sentenceAudio) return;
    audioRef.current.playUrl(card.sentenceAudio);
  }, []);

  const playWordAudio = useCallback(() => {
    playWordAudioFor(activeWord);
  }, [activeWord, playWordAudioFor]);

  const playSentenceAudio = useCallback(() => {
    playSentenceAudioFor(activeWord);
  }, [activeWord, playSentenceAudioFor]);

  // Official entry audio policy:
  // - Stage 1 new word (`new_context_choice`): auto-play Word Audio immediately followed by Example Sentence Audio (#5)
  // - Stage 2 (`word_to_cn`) & review/spell: auto-play Word Audio
  // - Stage 3 (`cn_to_word`): hold audio during question, auto-play Word Audio upon answering (in wiki stage)
  useEffect(() => {
    if (!state || !activeWord) return;
    if (state.stage === "quiz") {
      setSpellInput("");
      const wordUrl = selectWordAudioUrl(
        { wordUs: activeWord.wordAudioUs, wordUk: activeWord.wordAudioUk },
        accent
      );
      if (activeVariant === "new_context_choice") {
        audioRef.current.playSequence([wordUrl, activeWord.sentenceAudio], 240);
      } else if (activeVariant !== "cn_to_word") {
        audioRef.current.playUrl(wordUrl, 1800);
      } else {
        audioRef.current.stop();
      }
    } else if (state.stage === "wiki" && activeVariant === "cn_to_word") {
      playWordAudioFor(activeWord);
    }
  }, [state?.stage, state?.currentIndex, activeWord?.topicId, activeVariant]);

  // Continuously checkpoint unfinished round progress so mid-round exit (or app close) resumes seamlessly
  useEffect(() => {
    if (isCustomDrill || !state) return;
    if (state.stage === "settlement") {
      clearStudyCheckpoint(session?.uniqueId, launch.bookId, launch.mode);
      return;
    }
    if (state.totalAttempts > 0 || state.currentIndex > 0) {
      saveStudyCheckpoint(session?.uniqueId, {
        bookId: launch.bookId,
        mode: launch.mode,
        state,
        roundMeta,
        useGameSync,
        gameRecordVersion,
        previousWord,
        prevGameRecords: Array.from(prevGameRecordsRef.current.entries()),
        wordTags: Array.from(wordTagMapRef.current.entries()),
      });
    }
  }, [
    isCustomDrill,
    session?.uniqueId,
    launch.bookId,
    launch.mode,
    state,
    roundMeta,
    useGameSync,
    gameRecordVersion,
    previousWord,
  ]);

  // Play settlement fanfare & submit study records to official Baicizhan server
  useEffect(() => {
    if (!state || state.stage !== "settlement" || syncState !== "idle") return;
    const statList = Object.values(state.stats);
    if (statList.length === 0) return;

    studySfx.playSettlement();
    setSyncState("syncing");
    setSyncError(null);

    (async () => {
      try {
        const nowSec = Math.floor(Date.now() / 1000);
        const nowMs = Date.now();
        if (useGameSync) {
          const items: StudyRecordItem[] = statList.map((s) => {
            const prev = prevGameRecordsRef.current.get(s.topicId);
            return {
              topicId: s.topicId,
              stage: s.isKilled ? 4 : Math.max(prev?.stage ?? 0, s.completed ? 2 : 1),
              isKilled: s.isKilled,
              halfTime: Math.max(1, prev?.halfTime ?? 1),
              nextReviewTime: nowSec + 86400,
              learnTime: prev?.learnTime && prev.learnTime > 0 ? prev.learnTime : nowSec,
              lastModifyTime: nowMs,
              correctTimes: (prev?.correctTimes ?? 0) + s.correctTimes,
              attemptTimes: (prev?.attemptTimes ?? 0) + s.attemptTimes,
              usageTime: Math.max(1, Math.round(s.usageTimeMs / 1000)),
              reviewCount: (prev?.reviewCount ?? 0) + 1,
            };
          });

          let roundSynced = false;
          if (roundMeta) {
            try {
              await tauriApi.gameFinishRound({
                roundId: roundMeta.roundId,
                localVersion: roundMeta.version,
                words: items,
                studyScore: state.totalCorrect * 10,
                combo: state.combo.maxCombo,
                correctRate: computeCorrectRatePercent(state),
                lifeCount: 3,
                cakeSpellChallenge: launch.mode === "spell",
              });
              roundSynced = true;
            } catch {
              // Fall back to direct `submit_study_record` with fresh version below
            }
          }
          if (!roundSynced) {
            const freshRec = await tauriApi.gameGetStudyRecord(launch.bookId).catch(() => null);
            const ver = freshRec?.version ?? gameRecordVersion;
            await tauriApi.gameSubmitStudyRecord(ver, launch.bookId, items);
          }
        } else {
          const records: UserDoneWordRecord[] = statList.map((s) => ({
            wordTopicId: s.topicId,
            currentScore: s.score,
            spanDays: s.isTodayNew ? 0 : 1,
            usedTime: Math.max(1, Math.round(s.usageTimeMs / 1000)),
            doneTimes: Math.max(1, s.attemptTimes),
            wrongTimes: s.wrongTimes,
            isFirstDoAtToday: s.isTodayNew ? 1 : 0,
            tagId: wordTagMapRef.current.get(s.topicId) ?? 0,
            spellScore: launch.mode === "spell" ? s.score : 0,
            listeningScore: 0,
            chnScore: 0,
            reviewRound: 1,
          }));
          const prevTodayCount = (studyHome?.today.learned ?? 0) + (studyHome?.today.reviewed ?? 0);
          const dailyTarget = studyHome?.today.learningPlan ?? 0;
          const isTodayCompleted =
            dailyTarget > 0 && prevTodayCount + statList.length >= dailyTarget;
          await tauriApi.updateDoneData(nowSec, records, launch.bookId, isTodayCompleted);
        }

        // Follow official WinningStreakImpl flow: once today's studied words reach >= 5,
        // submit `submit_win_streak_records(yyyyMMdd, [yyyyMMdd])` and refresh `win_streak_status`.
        const todayInt = formatWinStreakDate();
        const prevToday = (studyHome?.today.learned ?? 0) + (studyHome?.today.reviewed ?? 0);
        const completedInRound = statList.filter((s) => s.completed || s.isKilled).length;
        if (shouldSubmitTodayWinStreak(prevToday + completedInRound, winStreak, todayInt)) {
          try {
            const updatedStreak = await tauriApi.submitWinStreak(todayInt, [todayInt]);
            setWinStreak(updatedStreak);
            setStreakUpdatedDays(updatedStreak.winStreakDays);
          } catch {
            // Do not fail round sync if win-streak upload returns transient error
          }
        }

        setSyncState("done");
      } catch (e) {
        setSyncState("error");
        setSyncError(String(e));
      }
    })();
  }, [state, syncState, useGameSync, gameRecordVersion, roundMeta, launch.bookId, launch.mode]);

  const applyAnswerWithSfx = useCallback((isCorrect: boolean, optTopicId: number | null) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = submitAnswer(prev, isCorrect, optTopicId);
      if (isCorrect) {
        if (next.combo.justReachedMilestone) {
          studySfx.playComboMilestone(next.combo.current);
        } else {
          studySfx.playCorrect(next.combo.current);
        }
      } else {
        studySfx.playWrong();
      }
      return next;
    });
  }, []);

  const handleSelectOption = useCallback(
    (opt: QuizOption) => {
      applyAnswerWithSfx(opt.isCorrect, opt.topicId);
    },
    [applyAnswerWithSfx]
  );

  const handleSubmitSpell = useCallback(() => {
    if (!activeWord || !state || state.stage !== "quiz") return;
    const res = evaluateSpelling(activeWord.word, spellInput);
    applyAnswerWithSfx(res.correct, activeWord.topicId);
  }, [activeWord, state, spellInput, applyAnswerWithSfx]);

  const handleAdvance = useCallback(() => {
    audioRef.current.stop();
    if (activeWord) {
      setPreviousWord(activeWord);
    }
    setState((prev) => (prev ? advanceToNextWord(prev) : prev));
  }, [activeWord]);

  const handleConfirmKill = useCallback(() => {
    setShowKillConfirm(false);
    audioRef.current.stop();
    studySfx.playKill();
    if (activeWord) {
      setPreviousWord(activeWord);
    }
    setState((prev) => (prev ? killCurrentWord(prev) : prev));
  }, [activeWord]);

  const handleRequestKill = useCallback(() => {
    if (!confirmBeforeKill) {
      handleConfirmKill();
    } else {
      setShowKillConfirm(true);
    }
  }, [confirmBeforeKill, handleConfirmKill]);

  const handleOpenPrevDetail = useCallback(async () => {
    if (!previousWord) return;
    setShowPrevDetail(true);
    // Enrich with full WordDictV2 (phonetics, example sentence, translations) if loaded from summary metadata
    if (!previousWord.accentUs && !previousWord.sentence) {
      setLoadingPrevDetail(true);
      try {
        const res = await tauriApi.getTopicV2(
          {
            topicId: previousWord.topicId,
            wordLevelId: previousWord.wordLevelId || launch.bookId,
            tagId: previousWord.tagId || 0,
          },
          1
        );
        const basic = res.dict?.wordBasicInfo;
        const firstSent = res.dict?.sentences?.[0];
        const meanCn =
          res.dict?.chnMeans
            ?.map((m) => (m.meanType ? `${m.meanType} ${m.mean}` : m.mean))
            .filter(Boolean)
            .join("；") || previousWord.meanCn;
        const meanEn =
          res.dict?.enMeans
            ?.map((m) => (m.meanType ? `${m.meanType} ${m.mean}` : m.mean))
            .filter(Boolean)
            .join("; ") || previousWord.meanEn;
        setPreviousWord((cur) =>
          cur && cur.topicId === previousWord.topicId
            ? {
                ...cur,
                word: basic?.word || cur.word,
                accentUs: basic?.accentUsa || cur.accentUs,
                accentUk: basic?.accentUk || cur.accentUk,
                meanCn,
                meanEn,
                sentence: firstSent?.sentence || cur.sentence,
                sentenceTrans: firstSent?.sentenceTrans || cur.sentenceTrans,
                wordAudioUs: basic?.accentUsaAudioUri || cur.wordAudioUs,
                wordAudioUk: basic?.accentUkAudioUri || cur.wordAudioUk,
                sentenceAudio: firstSent?.audioUri || cur.sentenceAudio,
                imageUri: normalizeMediaUrl(firstSent?.imgUri) || cur.imageUri,
              }
            : cur
        );
      } catch {
        // Keep available summary details
      } finally {
        setLoadingPrevDetail(false);
      }
    }
  }, [previousWord, launch.bookId]);

  const handleDaka = async () => {
    const now = new Date();
    try {
      const res = await tauriApi.submitDaka(launch.bookId, state?.totalCorrect ?? 0, {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        day: now.getDate(),
        timestamp: Math.floor(now.getTime() / 1000),
      });
      setDakaMsg(fmt(t.study.dakaSuccess, { days: res.totalDakaDays }));
    } catch (e) {
      setDakaMsg(String(e));
    }
  };

  // Unified semantic action dispatcher shared by Keyboard AND Gamepad (XInput + Standard) on Windows & Android
  const dispatchSemanticAction = useCallback(
    (action: SemanticAction): boolean => {
      if (showPrevDetail) {
        if (action === "CANCEL" || action === "PREVIOUS" || action === "SHOW_DETAIL") {
          setShowPrevDetail(false);
          return true;
        }
        if (action === "REPLAY_AUDIO" && previousWord) {
          playWordAudioFor(previousWord);
          return true;
        }
        if (action === "REPLAY_SENTENCE" && previousWord) {
          playSentenceAudioFor(previousWord);
          return true;
        }
        return false;
      }

      if (showKillConfirm) {
        if (action === "CONFIRM") {
          handleConfirmKill();
          return true;
        }
        if (action === "CANCEL") {
          setShowKillConfirm(false);
          return true;
        }
        return false;
      }

      if (!state) return false;

      if (action === "EXIT_SESSION") {
        closeStudy(true);
        return true;
      }
      if (action === "PAUSE") {
        setSfxEnabled((v) => !v);
        return true;
      }
      if (action === "REPLAY_AUDIO") {
        playWordAudio();
        return true;
      }
      if (action === "REPLAY_SENTENCE") {
        playSentenceAudio();
        return true;
      }
      if ((action === "PREVIOUS" || action === "SHOW_DETAIL") && previousWord && state.stage !== "settlement") {
        handleOpenPrevDetail();
        return true;
      }

      if (state.stage === "quiz" && activeWord) {
        if (launch.mode !== "spell") {
          const idxMap: Partial<Record<SemanticAction, number>> = {
            SELECT_1: 0,
            SELECT_2: 1,
            SELECT_3: 2,
            SELECT_4: 3,
          };
          const optIdx = idxMap[action];
          if (optIdx !== undefined && activeWord.options[optIdx]) {
            handleSelectOption(activeWord.options[optIdx]);
            return true;
          }
        } else if (action === "CONFIRM") {
          handleSubmitSpell();
          return true;
        }
        if (action === "HINT") {
          setState((p) => (p ? revealNextHint(p) : p));
          return true;
        }
        if (action === "KILL_WORD") {
          handleRequestKill();
          return true;
        }
      } else if (state.stage === "wiki") {
        if (action === "NEXT" || action === "CONFIRM") {
          handleAdvance();
          return true;
        }
      } else if (state.stage === "settlement") {
        if (action === "CONFIRM" || action === "CANCEL") {
          closeStudy(true);
          return true;
        }
      }
      return false;
    },
    [
      showPrevDetail,
      showKillConfirm,
      state,
      activeWord,
      previousWord,
      launch.mode,
      closeStudy,
      playWordAudio,
      playSentenceAudio,
      playWordAudioFor,
      playSentenceAudioFor,
      handleSelectOption,
      handleSubmitSpell,
      handleAdvance,
      handleConfirmKill,
      handleRequestKill,
      handleOpenPrevDetail,
    ]
  );

  // Keyboard listener (works on BOTH Windows & Android physical/Bluetooth keyboards)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (showPrevDetail && ev.key === "Escape") {
        ev.preventDefault();
        setShowPrevDetail(false);
        return;
      }
      const action = resolveActionForEvent(shortcuts, ev);
      if (!action) return;
      if (isEditableTarget(ev.target) && action !== "CONFIRM" && action !== "CANCEL") {
        return;
      }
      if (dispatchSemanticAction(action)) {
        ev.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts, showPrevDetail, dispatchSemanticAction]);

  // Gamepad listener (XInput on Windows + W3C Standard Gamepad on Android & Windows)
  useEffect(() => {
    return gamepadEngine.subscribeButton((buttonCode) => {
      const action = resolveActionForGamepadButton(gamepadShortcuts, buttonCode);
      if (action) {
        dispatchSemanticAction(action);
      }
    });
  }, [gamepadShortcuts, dispatchSemanticAction]);

  const uniqueWordCount = useMemo(() => (state ? Object.keys(state.stats).length : 0), [state]);
  const completedWordCount = useMemo(() => {
    if (!state) return 0;
    return Object.values(state.stats).filter((s) => s.completed || s.isKilled).length;
  }, [state]);

  const progressPct = useMemo(() => {
    if (!state || state.queue.length === 0) return 0;
    if (uniqueWordCount > 0 && launch.mode === "new") {
      const totalStageWork = uniqueWordCount * 3;
      const doneStageWork = Object.values(state.stats).reduce((acc, s) => acc + s.stagesPassed, 0);
      return Math.min(100, Math.round((doneStageWork / totalStageWork) * 100));
    }
    return Math.min(100, Math.round(((state.currentIndex + 1) / state.queue.length) * 100));
  }, [state, uniqueWordCount, launch.mode]);

  const spellPrompt = activeWord ? buildSpellPrompt(activeWord.word, "fill_blank") : null;

  const layoutLabel =
    layoutPref === "auto"
      ? t.study.layoutAuto
      : layoutPref === "grid-2x2"
        ? t.study.layoutGrid
        : layoutPref === "right-rows"
          ? t.study.layoutRightRows
          : t.study.layoutBottomRows;

  return (
    <div className="study-immersive">
      <header className="study-topbar">
        <button
          type="button"
          className="m3-btn m3-btn-tonal"
          style={{ minHeight: 40, padding: "9px 16px", fontSize: 14 }}
          onClick={() => closeStudy(true)}
        >
          <X size={17} /> {t.study.exitSession}
        </button>

        <div style={{ flex: 1, minWidth: 140 }}>
          <div className="flex-between" style={{ fontSize: 12, marginBottom: 4 }}>
            <strong>
              {launch.titleOverride ??
                (launch.mode === "new"
                  ? t.study.modeNew
                  : launch.mode === "review"
                    ? t.study.modeReview
                    : t.study.modeSpell)}
            </strong>
            <span>
              {state
                ? launch.mode === "new"
                  ? `已掌握 ${completedWordCount} / ${uniqueWordCount} 词`
                  : `${Math.min(state.currentIndex + 1, state.queue.length)} / ${state.queue.length}`
                : ""}
            </span>
          </div>
          <div className="m3-progress-track">
            <div className="m3-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        {state && state.combo.current >= 2 && (
          <span className="m3-chip m3-chip-warning">
            <Flame size={14} /> {fmt(t.study.comboLabel, { count: state.combo.current })}
          </span>
        )}

        {launch.mode !== "spell" && (
          <button
            type="button"
            className="m3-chip study-topbar-chip"
            onClick={cycleLayoutPref}
            title="切换选项排列模式（自动 / 四宫格 / 右侧四行 / 底部四行）"
          >
            <LayoutGrid size={15} /> {layoutLabel}
          </button>
        )}

        <button
          type="button"
          className={`m3-chip study-topbar-chip ${showAudioPopover ? "selected" : ""}`}
          onClick={() => setShowAudioPopover((v) => !v)}
          title="调节英文发音与提示音音量"
        >
          <Sliders size={15} /> 音量
        </button>

        <button
          type="button"
          className="m3-chip study-topbar-chip"
          onClick={() => setSfxEnabled((v) => !v)}
        >
          {sfxEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          {sfxEnabled ? t.study.sfxOn : t.study.sfxOff}
        </button>

        <button
          type="button"
          className="m3-chip study-topbar-chip"
          onClick={() => setAccent((a) => (a === "us" ? "uk" : "us"))}
        >
          {accent === "us" ? t.study.accentUs : t.study.accentUk}
        </button>
      </header>

      {/* Quick Audio Volume Popover inside Study Session */}
      {showAudioPopover && settings && (
        <div className="study-volume-popover m3-card-elevated">
          <div className="flex-between" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>音量调节</strong>
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              style={{ padding: "4px 10px", fontSize: 12 }}
              onClick={() => setShowAudioPopover(false)}
            >
              完成
            </button>
          </div>
          <label style={{ display: "block", marginBottom: 12 }}>
            <div className="flex-between" style={{ fontSize: 12, marginBottom: 4 }}>
              <span>英文发音</span>
              <strong>{voiceVolume}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={voiceVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                audioRef.current.setVolume(v / 100);
                updateSettings({ ...settings, voiceVolume: v });
              }}
              style={{ width: "100%" }}
            />
          </label>
          <label style={{ display: "block" }}>
            <div className="flex-between" style={{ fontSize: 12, marginBottom: 4 }}>
              <span>提示音</span>
              <strong>{sfxVolume}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={sfxVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                studySfx.setVolume(v / 100);
                studySfx.playCorrect(1);
                updateSettings({ ...settings, sfxVolume: v });
              }}
              style={{ width: "100%" }}
            />
          </label>
        </div>
      )}

      {/* Previous Word Quick-Inspect Bar (#3): visible at top of study page, click to inspect details */}
      {previousWord && state?.stage !== "settlement" && (
        <div className="study-prev-word-strip">
          <button
            type="button"
            className="study-prev-word-btn"
            onClick={handleOpenPrevDetail}
            title="点击查看上一个单词的完整详情"
          >
            <History size={14} style={{ flexShrink: 0, color: "var(--md-primary)" }} />
            <span style={{ color: "var(--md-on-surface-variant)", flexShrink: 0 }}>上一个：</span>
            <strong>{previousWord.word}</strong>
            {previousWord.meanCn && (
              <span className="study-prev-word-mean">{previousWord.meanCn}</span>
            )}
            <ChevronRight size={14} style={{ flexShrink: 0, opacity: 0.7 }} />
          </button>
        </div>
      )}

      <div className="study-body">
        <div className="study-stage-card">
          {loading && <div className="m3-card">{t.study.preparing}</div>}
          {loadError && <div className="m3-banner m3-banner-error">{loadError}</div>}

          {!loading && state && state.queue.length === 0 && (
            <div className="m3-card-elevated" style={{ textAlign: "center", padding: 36 }}>
              <p>{t.study.emptyQueue}</p>
              <button type="button" className="m3-btn m3-btn-filled" onClick={() => closeStudy(false)}>
                {t.app.back}
              </button>
            </div>
          )}

          {/* QUIZ STAGE — Official 3-Stage New Word Question Types + 3 Responsive Option Layouts */}
          {!loading && state && state.stage === "quiz" && activeWord && (
            <div
              className={
                activeVariant === "spell"
                  ? "study-quiz-layout--grid-2x2"
                  : `study-quiz-layout--${effectiveLayout}`
              }
            >
              <div
                className="m3-card-elevated"
                style={{
                  textAlign: "center",
                  padding: "26px 22px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                }}
              >
                {activeVariant === "spell" ? (
                  <div>
                    <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
                      {activeWord.meanCn}
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontSize: 28,
                        letterSpacing: "0.22em",
                        color: "var(--md-primary)",
                      }}
                    >
                      {spellPrompt?.maskedDisplay}
                    </div>
                  </div>
                ) : activeVariant === "cn_to_word" ? (
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--md-on-surface-variant)",
                        marginBottom: 8,
                      }}
                    >
                      请选择对应的英文单词
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.4 }}>
                      {activeWord.meanCn}
                    </div>
                    {(activeWord.stageTotal ?? 1) > 1 && (
                      <div
                        className="flex-row"
                        style={{ justifyContent: "center", gap: 6, marginTop: 10 }}
                        aria-label={`学习进度 ${activeWord.stageStep ?? 1}/${activeWord.stageTotal}`}
                      >
                        {[1, 2, 3].map((step) => (
                          <span
                            key={step}
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background:
                                step <= (activeWord.stageStep ?? 1)
                                  ? "var(--md-primary)"
                                  : "var(--md-outline-variant)",
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.02em" }}>
                      {activeWord.word}
                    </div>
                    {/* 3-stage progress dots placed cleanly between word and phonetic (#2) */}
                    {(activeWord.stageTotal ?? 1) > 1 && (
                      <div
                        className="flex-row"
                        style={{ justifyContent: "center", gap: 6, margin: "8px 0 4px" }}
                        aria-label={`学习进度 ${activeWord.stageStep ?? 1}/${activeWord.stageTotal}`}
                      >
                        {[1, 2, 3].map((step) => (
                          <span
                            key={step}
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background:
                                step <= (activeWord.stageStep ?? 1)
                                  ? "var(--md-primary)"
                                  : "var(--md-outline-variant)",
                            }}
                          />
                        ))}
                      </div>
                    )}
                    {(activeWord.accentUs || activeWord.accentUk) && (
                      <div style={{ fontSize: 14, color: "var(--md-on-surface-variant)", marginTop: 4 }}>
                        {accent === "uk"
                          ? activeWord.accentUk || activeWord.accentUs
                          : activeWord.accentUs || activeWord.accentUk}
                      </div>
                    )}
                  </>
                )}

                {/* Example Sentence Policy:
                    - Stage 1 (`new_context_choice`) & spell: shown directly on card
                    - Stage 2 (`word_to_cn`) & Stage 3 (`cn_to_word`): revealed cleanly on Hint */}
                {activeWord.sentence &&
                  (activeVariant === "new_context_choice" ||
                    activeVariant === "spell" ||
                    state.hintLevel >= 1) && (
                    <div className="quiz-sentence-box">
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 15, lineHeight: 1.55 }}>
                          {activeVariant === "spell" || activeVariant === "cn_to_word"
                            ? activeWord.sentence.replace(
                                new RegExp(activeWord.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
                                "_____"
                              )
                            : renderHighlightedSentence(activeWord.sentence, activeWord.word)}
                        </div>
                        {state.hintLevel >= 1 && activeWord.sentenceTrans && (
                          <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 6 }}>
                            {activeWord.sentenceTrans}
                          </div>
                        )}
                      </div>
                      {activeWord.sentenceAudio && activeVariant !== "cn_to_word" && (
                        <button
                          type="button"
                          className="m3-btn m3-btn-tonal"
                          style={{ minWidth: 44, minHeight: 44, padding: 10, flexShrink: 0 }}
                          onClick={playSentenceAudio}
                          title={t.study.audioSentence}
                        >
                          <Volume2 size={18} />
                        </button>
                      )}
                    </div>
                  )}

                {state.hintLevel >= 2 && activeWord.meanEn && (
                  <div className="m3-banner m3-banner-info" style={{ marginTop: 12, textAlign: "left" }}>
                    {activeWord.meanEn}
                  </div>
                )}

                <div
                  className="flex-row"
                  style={{ justifyContent: "center", marginTop: 20, gap: 12, flexWrap: "wrap" }}
                >
                  {activeVariant !== "cn_to_word" && (
                    <button
                      type="button"
                      className="m3-btn m3-btn-tonal study-action-btn"
                      onClick={playWordAudio}
                    >
                      <Volume2 size={18} /> {t.study.audioWord}
                      {shortcuts.REPLAY_AUDIO && <span className="kbd-badge">{shortcuts.REPLAY_AUDIO}</span>}
                    </button>
                  )}
                  <button
                    type="button"
                    className="m3-btn m3-btn-outlined study-action-btn"
                    onClick={() => setState((p) => (p ? revealNextHint(p) : p))}
                  >
                    <HelpCircle size={18} /> {t.study.hintBtn}
                    {shortcuts.HINT && <span className="kbd-badge">{shortcuts.HINT}</span>}
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn-danger study-action-btn"
                    onClick={handleRequestKill}
                  >
                    <Scissors size={18} /> {t.study.killBtn}
                    {shortcuts.KILL_WORD && <span className="kbd-badge">{shortcuts.KILL_WORD}</span>}
                  </button>
                </div>
              </div>

              {activeVariant === "spell" ? (
                <div className="m3-card" style={{ display: "flex", gap: 12 }}>
                  <input
                    className="m3-input"
                    autoFocus
                    placeholder={t.study.spellPlaceholder}
                    value={spellInput}
                    onChange={(e) => setSpellInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSubmitSpell();
                      }
                    }}
                  />
                  <button type="button" className="m3-btn m3-btn-filled" onClick={handleSubmitSpell}>
                    {t.study.submitSpell}
                  </button>
                </div>
              ) : (
                <div
                  className={
                    effectiveLayout === "grid-2x2" ? "quiz-options-grid" : "quiz-options-rows"
                  }
                >
                  {activeWord.options.map((opt, idx) => {
                    const slotKey = `SELECT_${idx + 1}` as SemanticAction;
                    const kbdKey = shortcuts[slotKey];
                    const gpKey = hasGamepad ? formatGamepadButtonLabel(gamepadShortcuts[slotKey]) : "";
                    const badgeText = gpKey ? `${kbdKey || idx + 1} / ${gpKey}` : kbdKey || String(idx + 1);
                    const optionText =
                      activeVariant === "cn_to_word" ? opt.wordLabel || opt.label : opt.label;
                    return (
                      <button
                        key={opt.topicId}
                        type="button"
                        className="quiz-option-card"
                        onClick={() => handleSelectOption(opt)}
                      >
                        <span className="quiz-option-kbd">{badgeText}</span>
                        <div
                          style={{
                            fontSize: activeVariant === "cn_to_word" ? 19 : 16,
                            fontWeight: activeVariant === "cn_to_word" ? 700 : 600,
                            lineHeight: 1.45,
                          }}
                        >
                          {optionText}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* WIKI / IN-SESSION DETAIL STAGE */}
          {!loading && state && state.stage === "wiki" && activeWord && (
            <div style={{ maxWidth: 820, width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
              <div
                className={`m3-banner ${
                  state.lastAnswerCorrect ? "m3-banner-success" : "m3-banner-error"
                }`}
              >
                <strong>
                  {state.lastAnswerCorrect ? t.study.correctFeedback : t.study.wrongFeedback}
                </strong>
              </div>

              <WordDetailPanel
                word={activeWord}
                bookId={launch.bookId}
                entitlements={entitlements}
                onPlayWord={playWordAudio}
                onPlaySentence={playSentenceAudio}
              />

              <div className="flex-row" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled m3-btn-lg"
                  onClick={handleAdvance}
                >
                  {t.study.nextBtn} <ArrowRight size={17} />
                  {shortcuts.NEXT && <span className="kbd-badge">{shortcuts.NEXT}</span>}
                </button>
              </div>
            </div>
          )}

          {/* SETTLEMENT STAGE */}
          {!loading && state && state.stage === "settlement" && state.queue.length > 0 && (
            <div
              className="m3-card-elevated"
              style={{ maxWidth: 820, width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}
            >
              <div className="flex-row">
                <CheckCircle2 size={28} style={{ color: "var(--md-success)" }} />
                <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>{t.study.settlementTitle}</h2>
              </div>

              <div className="grid-cards" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                <div className="m3-card">
                  <div className="stat-value">{computeCorrectRatePercent(state)}%</div>
                  <div className="stat-label">{t.study.settlementCorrectRate}</div>
                </div>
                <div className="m3-card">
                  <div className="stat-value">{state.combo.maxCombo}</div>
                  <div className="stat-label">{t.study.settlementMaxCombo}</div>
                </div>
                <div className="m3-card">
                  <div className="stat-value">{Object.keys(state.stats).length}</div>
                  <div className="stat-label">{t.study.settlementWordCount}</div>
                </div>
              </div>

              {syncState === "syncing" && (
                <div className="m3-banner m3-banner-info">{t.study.syncingRecords}</div>
              )}
              {syncState === "done" && (
                <div className="m3-banner m3-banner-success">
                  {t.study.syncSuccess}
                  {streakUpdatedDays !== null && ` · 连胜天数已更新为 ${streakUpdatedDays} 天`}
                </div>
              )}
              {syncState === "error" && (
                <div className="m3-banner m3-banner-error">
                  {fmt(t.study.syncFailed, { error: syncError ?? "" })}
                </div>
              )}
              {dakaMsg && <div className="m3-banner m3-banner-info">{dakaMsg}</div>}

              <div className="flex-row flex-wrap">
                <button type="button" className="m3-btn m3-btn-filled m3-btn-lg" onClick={handleDaka}>
                  <CalendarCheck size={17} /> {t.study.dakaBtn}
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-tonal m3-btn-lg"
                  onClick={() => closeStudy(true)}
                >
                  <BookOpen size={17} /> {t.app.back}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Previous Word Detail Modal (#3) */}
      {showPrevDetail && previousWord && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 85,
            padding: 20,
          }}
          onClick={() => setShowPrevDetail(false)}
        >
          <div
            style={{
              maxWidth: 720,
              width: "100%",
              maxHeight: "86vh",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-between" style={{ padding: "0 4px" }}>
              <span className="m3-chip selected">上一个单词详情</span>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ padding: "7px 14px" }}
                onClick={() => setShowPrevDetail(false)}
              >
                <X size={16} /> 关闭
              </button>
            </div>
            {loadingPrevDetail && <div className="m3-card">{t.app.loading}</div>}
            <WordDetailPanel
              word={previousWord}
              bookId={launch.bookId}
              entitlements={entitlements}
              onPlayWord={() => playWordAudioFor(previousWord)}
              onPlaySentence={() => playSentenceAudioFor(previousWord)}
            />
          </div>
        </div>
      )}

      {/* Kill Confirmation Dialog (#7: supports disabling future prompts) */}
      {showKillConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 80,
            padding: 20,
          }}
        >
          <div className="m3-card-elevated" style={{ maxWidth: 440, width: "100%" }}>
            <h3 style={{ margin: "0 0 8px" }}>{t.study.killConfirmTitle}</h3>
            <p style={{ margin: "0 0 18px", fontSize: 13, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
              {t.study.killConfirmBody}
            </p>
            <div className="flex-row flex-wrap" style={{ justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() => setShowKillConfirm(false)}
              >
                {t.app.cancel}
              </button>
              {settings && (
                <button
                  type="button"
                  className="m3-btn m3-btn-tonal"
                  onClick={() => {
                    updateSettings({ ...settings, confirmBeforeKill: false });
                    handleConfirmKill();
                  }}
                >
                  直接斩且不再提示
                </button>
              )}
              <button type="button" className="m3-btn m3-btn-danger" onClick={handleConfirmKill}>
                {t.app.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
