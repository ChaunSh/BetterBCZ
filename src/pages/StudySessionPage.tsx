import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  HelpCircle,
  Scissors,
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
  type UserLearnedWordInfo,
  type WordListWordMetaV2,
} from "../services/tauriApi";
import {
  advanceToNextWord,
  computeCorrectRatePercent,
  createStudySession,
  currentWord,
  isClassicWordPending,
  killCurrentWord,
  revealNextHint,
  submitAnswer,
  type QuizOption,
  type StudySessionState,
  type StudyWordCard,
} from "../core/study/sessionMachine";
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
import { isEditableTarget, resolveActionForEvent } from "../input/inputMap";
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
  const { session, shortcuts, entitlements, studyHome, winStreak, setWinStreak, closeStudy } = useAppStore();

  const [state, setState] = useState<StudySessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accent, setAccent] = useState<AccentPreference>("us");
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [layoutPref, setLayoutPref] = useState<QuizLayoutPreference>(() => loadQuizLayoutPreference());
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1200,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  }));
  const [spellInput, setSpellInput] = useState("");
  const [showKillConfirm, setShowKillConfirm] = useState(false);
  const [syncState, setSyncState] = useState<"idle" | "syncing" | "done" | "error">("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [streakUpdatedDays, setStreakUpdatedDays] = useState<number | null>(null);
  const [dakaMsg, setDakaMsg] = useState<string | null>(null);
  const [roundMeta, setRoundMeta] = useState<{ roundId: string; version: number } | null>(null);

  const audioRef = useRef<StudyAudioController>(new StudyAudioController());
  const isRoundMode = Boolean(session?.gameMode);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    studySfx.setEnabled(sfxEnabled);
  }, [sfxEnabled]);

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

  // Prepare real study queue from Baicizhan official RPCs (WordListWordMetaV3/V2 + TopicResourceV2 + ZPK)
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [roadmap, learned, bookMetaV3] = await Promise.all([
          tauriApi.getRoadmapV2(launch.bookId),
          tauriApi.getLearnedWords(launch.bookId).catch(() => []),
          tauriApi.getWordMetaV3(launch.bookId).catch(() => [] as WordListWordMetaV2[]),
        ]);

        const learnedMap = new Map<number, UserLearnedWordInfo>();
        for (const item of learned) learnedMap.set(item.topicId, item);

        let selectedElements = roadmap;
        if (launch.customTopicIds && launch.customTopicIds.length > 0) {
          const wanted = new Set(launch.customTopicIds);
          selectedElements = roadmap.filter((r) => wanted.has(r.topicId));
          if (selectedElements.length === 0) {
            selectedElements = launch.customTopicIds.map((topicId) => ({
              topicId,
              wordLevelId: launch.bookId,
              tagId: 0,
              options: [],
            }));
          }
        } else if (launch.mode === "review") {
          selectedElements = roadmap.filter((r) => {
            const rec = learnedMap.get(r.topicId);
            return rec && rec.score !== -1 && isClassicWordPending(rec.score, rec.spanDays);
          });
          if (selectedElements.length === 0) {
            selectedElements = roadmap;
          }
        } else {
          selectedElements = roadmap.filter((r) => {
            const rec = learnedMap.get(r.topicId);
            return !rec || isClassicWordPending(rec.score, rec.spanDays);
          });
        }

        const batch = selectedElements.slice(0, 12);
        if (batch.length === 0) {
          if (alive) {
            setState(createStudySession(launch.mode, []));
            setLoading(false);
          }
          return;
        }

        // Start official round on GameApiService when in Round-Based mode
        if (isRoundMode) {
          try {
            const recResp = await tauriApi.gameGetStudyRecord(launch.bookId);
            const roundWords = batch.map((b) => ({ topicId: b.topicId, halfDay: 0, halfDayUpdated: 0 }));
            const started = await tauriApi.gameStartRound(
              launch.bookId,
              roundWords,
              recResp.version,
              launch.mode === "review" ? 2 : 1,
              1
            );
            if (alive) {
              setRoundMeta({ roundId: started.roundInfo.roundId, version: recResp.version });
            }
          } catch {
            // Continue cleanly if round start unavailable for custom drill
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

            // Build 3 clean distractors guaranteed to have real Chinese meanings (ZERO "选项 #数字")
            const usedMeans = new Set<string>([meanCn.trim()]);
            const usedIds = new Set<number>([el.topicId]);
            const distractors: QuizOption[] = [];

            for (const oid of el.options) {
              if (distractors.length >= 3) break;
              if (usedIds.has(oid)) continue;
              const om = metaByTopic.get(oid);
              const omed = mediaById.get(oid);
              const label = (om?.meanCn || omed?.wordMeanCn || "").trim();
              if (label && !usedMeans.has(label)) {
                usedIds.add(oid);
                usedMeans.add(label);
                distractors.push({ topicId: oid, label, isCorrect: false });
              }
            }

            // Fill remaining distractor slots from real words in the book's WordListWordMeta pool
            if (distractors.length < 3 && validMeaningPool.length > 0) {
              const startOffset = (el.topicId * 7 + idx * 13) % validMeaningPool.length;
              for (let k = 0; k < validMeaningPool.length && distractors.length < 3; k++) {
                const cand = validMeaningPool[(startOffset + k) % validMeaningPool.length];
                if (!usedIds.has(cand.topicId) && !usedMeans.has(cand.meanCn)) {
                  usedIds.add(cand.topicId);
                  usedMeans.add(cand.meanCn);
                  distractors.push({ topicId: cand.topicId, label: cand.meanCn, isCorrect: false });
                }
              }
            }

            const rawOptions: QuizOption[] = [
              { topicId: el.topicId, label: meanCn, isCorrect: true },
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

        if (alive) {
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

  const playWordAudio = useCallback(() => {
    if (!activeWord) return;
    const url = selectWordAudioUrl(
      { wordUs: activeWord.wordAudioUs, wordUk: activeWord.wordAudioUk },
      accent
    );
    audioRef.current.playUrl(url, 1000);
  }, [activeWord, accent]);

  const playSentenceAudio = useCallback(() => {
    if (!activeWord?.sentenceAudio) return;
    audioRef.current.playUrl(activeWord.sentenceAudio);
  }, [activeWord]);

  // Official entry auto-play when entering a new quiz word
  useEffect(() => {
    if (state?.stage === "quiz" && activeWord) {
      setSpellInput("");
      playWordAudio();
    }
  }, [state?.stage, state?.currentIndex, activeWord?.topicId]);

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
        if (isRoundMode && roundMeta) {
          const items: StudyRecordItem[] = statList.map((s) => ({
            topicId: s.topicId,
            stage: s.isKilled ? 4 : s.completed ? 2 : 1,
            isKilled: s.isKilled,
            halfTime: 1,
            nextReviewTime: nowSec + 86400,
            learnTime: nowSec,
            lastModifyTime: Date.now(),
            correctTimes: s.correctTimes,
            attemptTimes: s.attemptTimes,
            usageTime: Math.round(s.usageTimeMs / 1000),
            reviewCount: s.attemptTimes,
          }));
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
        } else {
          const records: UserLearnedWordInfo[] = statList.map((s) => ({
            topicId: s.topicId,
            score: s.score,
            usedTime: Math.round(s.usageTimeMs / 1000),
            wrongTimes: s.wrongTimes,
            doneTimes: s.attemptTimes,
            spanDays: s.isTodayNew ? 0 : 1,
            updateDays: 0,
            createdAt: nowSec,
            spellScore: launch.mode === "spell" ? s.score : 0,
            listeningScore: 0,
            chnScore: 0,
            reviewRound: 1,
          }));
          await tauriApi.updateDoneData(Date.now(), records, launch.bookId, true);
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
  }, [state, syncState, isRoundMode, roundMeta, launch.bookId, launch.mode]);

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
    setState((prev) => (prev ? advanceToNextWord(prev) : prev));
  }, []);

  const handleConfirmKill = useCallback(() => {
    setShowKillConfirm(false);
    studySfx.playKill();
    setState((prev) => (prev ? killCurrentWord(prev) : prev));
  }, []);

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

  // Unified semantic keyboard shortcut handler
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = resolveActionForEvent(shortcuts, ev);
      if (!action) return;

      if (isEditableTarget(ev.target) && action !== "CONFIRM" && action !== "CANCEL") {
        return;
      }

      if (showKillConfirm) {
        if (action === "CONFIRM") {
          ev.preventDefault();
          handleConfirmKill();
        } else if (action === "CANCEL") {
          ev.preventDefault();
          setShowKillConfirm(false);
        }
        return;
      }

      if (!state) return;

      if (action === "EXIT_SESSION") {
        ev.preventDefault();
        closeStudy(true);
        return;
      }
      if (action === "REPLAY_AUDIO") {
        ev.preventDefault();
        playWordAudio();
        return;
      }
      if (action === "REPLAY_SENTENCE") {
        ev.preventDefault();
        playSentenceAudio();
        return;
      }

      if (state.stage === "quiz" && activeWord) {
        if (launch.mode !== "spell") {
          const idxMap: Partial<Record<typeof action, number>> = {
            SELECT_1: 0,
            SELECT_2: 1,
            SELECT_3: 2,
            SELECT_4: 3,
          };
          const optIdx = idxMap[action];
          if (optIdx !== undefined && activeWord.options[optIdx]) {
            ev.preventDefault();
            handleSelectOption(activeWord.options[optIdx]);
            return;
          }
        } else if (action === "CONFIRM") {
          ev.preventDefault();
          handleSubmitSpell();
          return;
        }
        if (action === "HINT") {
          ev.preventDefault();
          setState((p) => (p ? revealNextHint(p) : p));
        } else if (action === "KILL_WORD") {
          ev.preventDefault();
          setShowKillConfirm(true);
        }
      } else if (state.stage === "wiki") {
        if (action === "NEXT" || action === "CONFIRM") {
          ev.preventDefault();
          handleAdvance();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    shortcuts,
    state,
    activeWord,
    showKillConfirm,
    launch.mode,
    closeStudy,
    playWordAudio,
    playSentenceAudio,
    handleSelectOption,
    handleSubmitSpell,
    handleAdvance,
    handleConfirmKill,
  ]);

  const progressPct = useMemo(() => {
    if (!state || state.queue.length === 0) return 0;
    return Math.min(100, Math.round(((state.currentIndex + 1) / state.queue.length) * 100));
  }, [state]);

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
              {state ? `${Math.min(state.currentIndex + 1, state.queue.length)} / ${state.queue.length}` : ""}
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

          {/* QUIZ STAGE — 3 Responsive Option Layouts + Official Example Sentence Display */}
          {!loading && state && state.stage === "quiz" && activeWord && (
            <div
              className={
                launch.mode === "spell"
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
                {launch.mode !== "spell" ? (
                  <>
                    <div style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.02em" }}>
                      {activeWord.word}
                    </div>
                    {(activeWord.accentUs || activeWord.accentUk) && (
                      <div style={{ fontSize: 14, color: "var(--md-on-surface-variant)", marginTop: 4 }}>
                        {accent === "uk"
                          ? activeWord.accentUk || activeWord.accentUs
                          : activeWord.accentUs || activeWord.accentUk}
                      </div>
                    )}
                  </>
                ) : (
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
                )}

                {/* Official Question Example Sentence (shown directly on card when present) */}
                {activeWord.sentence && (
                  <div className="quiz-sentence-box">
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 15, lineHeight: 1.55 }}>
                        {launch.mode === "spell"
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
                    {activeWord.sentenceAudio && (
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
                  <button
                    type="button"
                    className="m3-btn m3-btn-tonal study-action-btn"
                    onClick={playWordAudio}
                  >
                    <Volume2 size={18} /> {t.study.audioWord}
                    {shortcuts.REPLAY_AUDIO && <span className="kbd-badge">{shortcuts.REPLAY_AUDIO}</span>}
                  </button>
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
                    onClick={() => setShowKillConfirm(true)}
                  >
                    <Scissors size={18} /> {t.study.killBtn}
                    {shortcuts.KILL_WORD && <span className="kbd-badge">{shortcuts.KILL_WORD}</span>}
                  </button>
                </div>
              </div>

              {launch.mode === "spell" ? (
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
                    const kbdKey = shortcuts[`SELECT_${idx + 1}` as keyof typeof shortcuts];
                    return (
                      <button
                        key={opt.topicId}
                        type="button"
                        className="quiz-option-card"
                        onClick={() => handleSelectOption(opt)}
                      >
                        <span className="quiz-option-kbd">{kbdKey || idx + 1}</span>
                        <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.45 }}>{opt.label}</div>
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

      {/* Kill Confirmation Dialog */}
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
          <div className="m3-card-elevated" style={{ maxWidth: 420, width: "100%" }}>
            <h3 style={{ margin: "0 0 8px" }}>{t.study.killConfirmTitle}</h3>
            <p style={{ margin: "0 0 18px", fontSize: 13, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
              {t.study.killConfirmBody}
            </p>
            <div className="flex-row" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() => setShowKillConfirm(false)}
              >
                {t.app.cancel}
              </button>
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
