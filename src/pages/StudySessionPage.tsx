import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  HelpCircle,
  Scissors,
  Volume2,
  X,
  BookOpen,
  CalendarCheck,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore, type ActiveStudyLaunch } from "../stores/appStore";
import {
  tauriApi,
  type StudyRecordItem,
  type UserLearnedWordInfo,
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
  selectWordAudioUrl,
  StudyAudioController,
  type AccentPreference,
} from "../core/audio/studyAudioController";
import { isEditableTarget, resolveActionForEvent } from "../input/inputMap";
import { WordDetailPanel } from "../components/WordDetailPanel";

interface StudySessionPageProps {
  launch: ActiveStudyLaunch;
}

export const StudySessionPage: React.FC<StudySessionPageProps> = ({ launch }) => {
  const { t, fmt } = useI18n();
  const { session, shortcuts, entitlements, closeStudy } = useAppStore();

  const [state, setState] = useState<StudySessionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accent, setAccent] = useState<AccentPreference>("us");
  const [spellInput, setSpellInput] = useState("");
  const [showKillConfirm, setShowKillConfirm] = useState(false);
  const [syncState, setSyncState] = useState<"idle" | "syncing" | "done" | "error">("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [dakaMsg, setDakaMsg] = useState<string | null>(null);
  const [roundMeta, setRoundMeta] = useState<{ roundId: string; version: number } | null>(null);

  const audioRef = useRef<StudyAudioController>(new StudyAudioController());
  const isRoundMode = Boolean(session?.gameMode);

  // Prepare real study queue from Baicizhan official RPCs
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const roadmap = await tauriApi.getRoadmapV2(launch.bookId);
        const learned = await tauriApi.getLearnedWords(launch.bookId).catch(() => []);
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

        // If account is in modern Round-Based mode, start official round on GameApiService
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
            // Fall back cleanly if round start unavailable for custom drill
          }
        }

        // Collect all topic IDs (targets + distractor options) to fetch real media & meanings
        const allIds = new Set<number>();
        for (const el of batch) {
          allIds.add(el.topicId);
          for (const optId of el.options.slice(0, 3)) allIds.add(optId);
        }
        const mediaList = await tauriApi.getMediaBatch(Array.from(allIds));
        const mediaById = new Map(mediaList.map((m) => [m.topicId, m]));

        // Fetch ZPK infos for the active batch and unpack first cards on demand
        const zpkInfos = await tauriApi
          .getZpkInfos(
            batch.map((b) => ({
              topicId: b.topicId,
              wordLevelId: b.wordLevelId || launch.bookId,
              tagId: b.tagId || 0,
            }))
          )
          .catch(() => []);
        const zpkByTopic = new Map(zpkInfos.map((z) => [z.topicKey.topicId, z]));

        const cards: StudyWordCard[] = await Promise.all(
          batch.map(async (el, idx) => {
            const media = mediaById.get(el.topicId);
            let parsedMeta: Record<string, unknown> = {};
            let unpackedUris: Record<string, string> = {};

            const zpk = zpkByTopic.get(el.topicId);
            if (zpk?.zpkUri) {
              try {
                const unpacked = await tauriApi.fetchZpk(el.topicId, zpk.zpkUri);
                unpackedUris = unpacked.dataUris;
                if (unpacked.metaJson) {
                  parsedMeta = JSON.parse(unpacked.metaJson) as Record<string, unknown>;
                }
              } catch {
                // Keep WordMedia fields when ZPK is unavailable
              }
            }

            const findUri = (suffix: string) =>
              Object.entries(unpackedUris).find(([k]) => k.toLowerCase().endsWith(suffix))?.[1];

            const wordText = String(parsedMeta.word ?? media?.word ?? `Word #${el.topicId}`);
            const meanCn = String(parsedMeta.mean_cn ?? media?.wordMeanCn ?? "");
            const distractorIds = el.options.filter((id) => id !== el.topicId).slice(0, 3);
            while (distractorIds.length < 3 && mediaList.length > distractorIds.length + 1) {
              const cand = mediaList[(idx + distractorIds.length + 1) % mediaList.length];
              if (cand.topicId !== el.topicId && !distractorIds.includes(cand.topicId)) {
                distractorIds.push(cand.topicId);
              } else {
                break;
              }
            }

            const rawOptions: QuizOption[] = [
              { topicId: el.topicId, label: meanCn || wordText, isCorrect: true },
              ...distractorIds.map((oid) => {
                const dm = mediaById.get(oid);
                return {
                  topicId: oid,
                  label: dm?.wordMeanCn || dm?.word || `选项 #${oid}`,
                  isCorrect: false,
                };
              }),
            ];
            // Deterministic shuffle per topicId
            rawOptions.sort((a, b) => ((a.topicId * 31 + el.topicId) % 97) - ((b.topicId * 31 + el.topicId) % 97));

            const prev = learnedMap.get(el.topicId);
            return {
              topicId: el.topicId,
              wordLevelId: el.wordLevelId || launch.bookId,
              tagId: el.tagId || 0,
              word: wordText,
              accentUs: typeof parsedMeta.accent === "string" ? parsedMeta.accent : undefined,
              meanCn,
              meanEn: typeof parsedMeta.mean_en === "string" ? parsedMeta.mean_en : undefined,
              sentence: String(parsedMeta.sentence ?? media?.wordSentence ?? "") || undefined,
              sentenceTrans:
                typeof parsedMeta.sentence_trans === "string" ? parsedMeta.sentence_trans : undefined,
              wordAudioUs: media?.m4aAudioPath || findUri(".mp3") || findUri(".m4a"),
              wordAudioUk: media?.amrAudioPath,
              sentenceAudio: findUri("sentence.mp3") || findUri("s.mp3"),
              imageUri: findUri(".jpg") || findUri(".png") || findUri(".webp"),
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

  // Submit study records to official Baicizhan server upon reaching settlement
  useEffect(() => {
    if (!state || state.stage !== "settlement" || syncState !== "idle") return;
    const statList = Object.values(state.stats);
    if (statList.length === 0) return;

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
        setSyncState("done");
      } catch (e) {
        setSyncState("error");
        setSyncError(String(e));
      }
    })();
  }, [state, syncState, isRoundMode, roundMeta, launch.bookId, launch.mode]);

  const handleSelectOption = useCallback(
    (opt: QuizOption) => {
      setState((prev) => (prev ? submitAnswer(prev, opt.isCorrect, opt.topicId) : prev));
    },
    []
  );

  const handleSubmitSpell = useCallback(() => {
    if (!activeWord || !state || state.stage !== "quiz") return;
    const res = evaluateSpelling(activeWord.word, spellInput);
    setState((prev) => (prev ? submitAnswer(prev, res.correct, activeWord.topicId) : prev));
  }, [activeWord, state, spellInput]);

  const handleAdvance = useCallback(() => {
    setState((prev) => (prev ? advanceToNextWord(prev) : prev));
  }, []);

  const handleConfirmKill = useCallback(() => {
    setShowKillConfirm(false);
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

      // Allow typing normally inside spelling input except Enter / Escape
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

  return (
    <div className="study-immersive">
      <header className="study-topbar">
        <button
          type="button"
          className="m3-btn m3-btn-tonal"
          style={{ padding: "8px 14px" }}
          onClick={() => closeStudy(true)}
        >
          <X size={16} /> {t.study.exitSession}
        </button>

        <div style={{ flex: 1 }}>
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

        <button
          type="button"
          className="m3-chip"
          style={{ cursor: "pointer" }}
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

          {/* QUIZ STAGE */}
          {!loading && state && state.stage === "quiz" && activeWord && (
            <>
              <div className="m3-card-elevated" style={{ textAlign: "center", padding: "30px 24px" }}>
                {launch.mode !== "spell" ? (
                  <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.02em" }}>
                    {activeWord.word}
                  </div>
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

                <div
                  className="flex-row"
                  style={{ justifyContent: "center", marginTop: 14, flexWrap: "wrap" }}
                >
                  <button type="button" className="m3-btn m3-btn-tonal" onClick={playWordAudio}>
                    <Volume2 size={16} /> {t.study.audioWord}
                    {shortcuts.REPLAY_AUDIO && <span className="kbd-badge">{shortcuts.REPLAY_AUDIO}</span>}
                  </button>
                  {activeWord.sentenceAudio && (
                    <button type="button" className="m3-btn m3-btn-outlined" onClick={playSentenceAudio}>
                      <Volume2 size={16} /> {t.study.audioSentence}
                    </button>
                  )}
                  <button
                    type="button"
                    className="m3-btn m3-btn-outlined"
                    onClick={() => setState((p) => (p ? revealNextHint(p) : p))}
                  >
                    <HelpCircle size={16} /> {t.study.hintBtn}
                    {shortcuts.HINT && <span className="kbd-badge">{shortcuts.HINT}</span>}
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn-danger"
                    onClick={() => setShowKillConfirm(true)}
                  >
                    <Scissors size={16} /> {t.study.killBtn}
                    {shortcuts.KILL_WORD && <span className="kbd-badge">{shortcuts.KILL_WORD}</span>}
                  </button>
                </div>

                {state.hintLevel >= 1 && activeWord.sentence && (
                  <div
                    className="m3-banner m3-banner-info"
                    style={{ marginTop: 16, textAlign: "left" }}
                  >
                    <div>
                      <div>{activeWord.sentence}</div>
                      {state.hintLevel >= 2 && activeWord.sentenceTrans && (
                        <div style={{ marginTop: 4, opacity: 0.85 }}>{activeWord.sentenceTrans}</div>
                      )}
                    </div>
                  </div>
                )}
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
                <div className="quiz-options-grid">
                  {activeWord.options.map((opt, idx) => {
                    const kbdKey = shortcuts[`SELECT_${idx + 1}` as keyof typeof shortcuts];
                    return (
                      <button
                        key={opt.topicId}
                        type="button"
                        className="quiz-option-card"
                        onClick={() => handleSelectOption(opt)}
                      >
                        <div className="flex-between">
                          <span className="kbd-badge">{kbdKey || idx + 1}</span>
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>{opt.label}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* WIKI / IN-SESSION DETAIL STAGE */}
          {!loading && state && state.stage === "wiki" && activeWord && (
            <>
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
            </>
          )}

          {/* SETTLEMENT STAGE */}
          {!loading && state && state.stage === "settlement" && state.queue.length > 0 && (
            <div className="m3-card-elevated" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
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
                <div className="m3-banner m3-banner-success">{t.study.syncSuccess}</div>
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
