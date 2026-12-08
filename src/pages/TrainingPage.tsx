import React, { useEffect, useRef, useState } from "react";
import {
  Headphones,
  Radio,
  CheckSquare,
  Zap,
  Brain,
  Gamepad2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ArrowLeft,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import {
  tauriApi,
  type AiQuizAccuracyRsp,
  type AiQuizSessionInfo,
  type AiQuizSubmitAnswerRsp,
  type WordMedia,
  type WordRadioTopic,
} from "../services/tauriApi";
import { StudyAudioController } from "../core/audio/studyAudioController";

type TrainingView = "hub" | "speed_listen" | "walk_listen" | "word_radio" | "self_test" | "ai_quiz";

export const TrainingPage: React.FC = () => {
  const { t, fmt } = useI18n();
  const { activeBookId, launchStudy } = useAppStore();

  const [view, setView] = useState<TrainingView>("hub");
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Audio player state for Speed Listen / Walk Listen / Word Radio
  const [playlist, setPlaylist] = useState<WordMedia[]>([]);
  const [radioItems, setRadioItems] = useState<WordRadioTopic[]>([]);
  const [playIndex, setPlayIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [sleepMin, setSleepMin] = useState(0);
  const audioRef = useRef<StudyAudioController>(new StudyAudioController());

  // Self-test state
  const [selfTestKnown, setSelfTestKnown] = useState(0);
  const [selfTestUnknown, setSelfTestUnknown] = useState(0);

  // AI Quiz state
  const [aiAcc, setAiAcc] = useState<AiQuizAccuracyRsp | null>(null);
  const [aiSession, setAiSession] = useState<AiQuizSessionInfo | null>(null);
  const [aiMediaMap, setAiMediaMap] = useState<Record<number, WordMedia>>({});
  const [aiIndex, setAiIndex] = useState(0);
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiResult, setAiResult] = useState<AiQuizSubmitAnswerRsp | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current.stop();
    };
  }, []);

  useEffect(() => {
    audioRef.current.setPlaybackRate(speed);
  }, [speed]);

  useEffect(() => {
    if (sleepMin <= 0 || !playing) return;
    const timer = setTimeout(() => {
      setPlaying(false);
      audioRef.current.stop();
    }, sleepMin * 60 * 1000);
    return () => clearTimeout(timer);
  }, [sleepMin, playing]);

  // Continuous playback loop for Speed Listen / Walk Listen / Word Radio
  useEffect(() => {
    if (!playing) return;
    let cancelled = false;
    (async () => {
      if (view === "word_radio") {
        const item = radioItems[playIndex];
        if (!item) return;
        const tracks = [item.wordAudio, item.meaningAudio, item.contextAudio].filter(Boolean);
        for (const u of tracks) {
          if (cancelled) return;
          await audioRef.current.playUrl(u);
        }
        if (!cancelled && playIndex + 1 < radioItems.length) {
          setPlayIndex((i) => i + 1);
        } else if (!cancelled) {
          setPlaying(false);
        }
      } else if (view === "speed_listen" || view === "walk_listen") {
        const item = playlist[playIndex];
        if (!item) return;
        await audioRef.current.playUrl(item.m4aAudioPath || item.amrAudioPath);
        if (!cancelled && playIndex + 1 < playlist.length) {
          setPlayIndex((i) => i + 1);
        } else if (!cancelled) {
          setPlaying(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [playing, playIndex, view, playlist, radioItems]);

  const loadBookMediaQueue = async (targetView: TrainingView) => {
    if (!activeBookId) {
      setError("请先在「词书」中选择一本词书。");
      return;
    }
    setError(null);
    setInfoMsg(null);
    try {
      const roadmap = await tauriApi.getRoadmapV2(activeBookId);
      const ids = roadmap.slice(0, 30).map((r) => r.topicId);
      const media = await tauriApi.getMediaBatch(ids);
      setPlaylist(media);
      setPlayIndex(0);
      setPlaying(false);
      setSelfTestKnown(0);
      setSelfTestUnknown(0);
      setView(targetView);
    } catch (e) {
      setError(String(e));
    }
  };

  const openWordRadio = async () => {
    if (!activeBookId) {
      setError("请先选择词书。");
      return;
    }
    setError(null);
    try {
      const page = await tauriApi.getWordRadio(activeBookId, 20, 1);
      setRadioItems(page.items);
      setPlayIndex(0);
      setPlaying(false);
      setView("word_radio");
    } catch (e) {
      setError(String(e));
    }
  };

  const startHardReview = async () => {
    if (!activeBookId) return;
    setError(null);
    try {
      const hard = await tauriApi.getHardReviewWords(activeBookId, 15);
      const ids = hard.map((h) => h.topicId);
      if (ids.length === 0) {
        setInfoMsg("当前词书暂无难词记录。");
        return;
      }
      launchStudy({
        mode: "review",
        bookId: activeBookId,
        customTopicIds: ids,
        titleOverride: t.training.hardReview,
      });
    } catch (e) {
      setError(String(e));
    }
  };

  const openAiQuiz = async () => {
    setError(null);
    setView("ai_quiz");
    try {
      const acc = await tauriApi.aiQuizGetAccuracy();
      setAiAcc(acc);
    } catch (e) {
      setError(String(e));
    }
  };

  const startAiQuizSession = async () => {
    if (!activeBookId) return;
    setError(null);
    setAiResult(null);
    try {
      const sess = await tauriApi.aiQuizStart(activeBookId, 8);
      setAiSession(sess);
      setAiIndex(0);
      setAiAnswer("");
      const media = await tauriApi.getMediaBatch(sess.words.map((w) => w.topicId));
      const map: Record<number, WordMedia> = {};
      for (const m of media) map[m.topicId] = m;
      setAiMediaMap(map);
    } catch (e) {
      setError(String(e));
    }
  };

  const submitAiQuizAnswer = async () => {
    if (!aiSession) return;
    const item = aiSession.words[aiIndex];
    if (!item || !aiAnswer.trim()) return;
    setError(null);
    try {
      const isLast = aiIndex + 1 >= aiSession.words.length;
      const rsp = await tauriApi.aiQuizSubmit(item.id, aiAnswer.trim(), isLast);
      setAiResult(rsp);
    } catch (e) {
      setError(String(e));
    }
  };

  const openOfficialH5Game = async (url: string, title: string, label: string) => {
    setError(null);
    setInfoMsg(null);
    try {
      const res = await tauriApi.openOfficialUrl(url, title, label);
      setInfoMsg(res.message);
    } catch (e) {
      setError(String(e));
    }
  };

  const returnHub = () => {
    setPlaying(false);
    audioRef.current.stop();
    setView("hub");
  };

  return (
    <div className="page-container">
      <div className="flex-between flex-wrap">
        <div>
          <h1 className="page-title">{t.training.title}</h1>
          <p className="page-subtitle">{t.training.subtitle}</p>
        </div>
        {view !== "hub" && (
          <button type="button" className="m3-btn m3-btn-tonal" onClick={returnHub}>
            <ArrowLeft size={16} /> {t.training.backToHub}
          </button>
        )}
      </div>

      {error && <div className="m3-banner m3-banner-error">{error}</div>}
      {infoMsg && <div className="m3-banner m3-banner-info">{infoMsg}</div>}

      {view === "hub" && (
        <>
          {/* Audio & Self-Test Training */}
          <div className="grid-cards">
            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-row">
                <Headphones size={20} style={{ color: "var(--md-primary)" }} />
                <strong>{t.training.speedListen}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.training.speedListenDesc}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-filled"
                style={{ marginTop: "auto" }}
                onClick={() => loadBookMediaQueue("speed_listen")}
              >
                进入
              </button>
            </div>

            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-row">
                <Headphones size={20} style={{ color: "var(--md-secondary)" }} />
                <strong>{t.training.walkListen}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.training.walkListenDesc}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ marginTop: "auto" }}
                onClick={() => loadBookMediaQueue("walk_listen")}
              >
                进入
              </button>
            </div>

            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-row">
                <Radio size={20} style={{ color: "var(--md-primary)" }} />
                <strong>{t.training.wordRadio}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.training.wordRadioDesc}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ marginTop: "auto" }}
                onClick={openWordRadio}
              >
                进入
              </button>
            </div>

            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-row">
                <CheckSquare size={20} style={{ color: "var(--md-primary)" }} />
                <strong>{t.training.selfTest}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.training.selfTestDesc}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ marginTop: "auto" }}
                onClick={() => loadBookMediaQueue("self_test")}
              >
                进入
              </button>
            </div>

            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-row">
                <Zap size={20} style={{ color: "var(--md-warning)" }} />
                <strong>{t.training.hardReview}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.training.hardReviewDesc}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-filled"
                style={{ marginTop: "auto" }}
                onClick={startHardReview}
              >
                开始攻坚
              </button>
            </div>

            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-row">
                <Brain size={20} style={{ color: "var(--md-tertiary)" }} />
                <strong>{t.training.aiQuiz}</strong>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.training.aiQuizDesc}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ marginTop: "auto" }}
                onClick={openAiQuiz}
              >
                进入
              </button>
            </div>
          </div>

          {/* PlusReview Drills */}
          <div className="m3-card">
            <h2 className="section-title">{t.training.plusReviewTitle}</h2>
            <div className="flex-row flex-wrap">
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                disabled={!activeBookId}
                onClick={() =>
                  activeBookId &&
                  launchStudy({
                    mode: "review",
                    bookId: activeBookId,
                    titleOverride: t.training.meaningChoice,
                  })
                }
              >
                {t.training.meaningChoice}
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                disabled={!activeBookId}
                onClick={() =>
                  activeBookId &&
                  launchStudy({
                    mode: "review",
                    bookId: activeBookId,
                    titleOverride: t.training.listeningReview,
                  })
                }
              >
                {t.training.listeningReview}
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                disabled={!activeBookId}
                onClick={() =>
                  activeBookId &&
                  launchStudy({
                    mode: "spell",
                    bookId: activeBookId,
                    titleOverride: t.training.spellingReview,
                  })
                }
              >
                {t.training.spellingReview}
              </button>
            </div>

            <div className="m3-banner m3-banner-warn" style={{ marginTop: 14 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>{t.training.phraseMatch}</strong>：{t.training.phraseMatchStatus}
              </div>
            </div>
          </div>

          {/* Official H5 Training Games */}
          <div className="m3-card">
            <h2 className="section-title">
              <Gamepad2 size={18} /> {t.training.h5GamesTitle}
            </h2>
            <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--md-on-surface-variant)" }}>
              {t.training.h5GamesDesc}
            </p>
            <div className="flex-row flex-wrap">
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() =>
                  openOfficialH5Game("https://learn.baicizhan.com/4x4/", t.training.game4x4, "game-4x4")
                }
              >
                {t.training.game4x4} <ExternalLink size={14} />
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() =>
                  openOfficialH5Game("https://pk.baicizhan.com/pages/challenge/index.html", t.training.gamePk, "game-pk")
                }
              >
                {t.training.gamePk} <ExternalLink size={14} />
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() =>
                  openOfficialH5Game(
                    "https://reading.baicizhan.com/h5/fe-incentive-system/index/snatch-word/landing",
                    t.training.gameSnatch,
                    "game-snatch"
                  )
                }
              >
                {t.training.gameSnatch} <ExternalLink size={14} />
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() =>
                  openOfficialH5Game(
                    "https://reading.baicizhan.com/h5/fe-incentive-system/index/word-elimination-practice/",
                    t.training.gameElimination,
                    "game-elim"
                  )
                }
              >
                {t.training.gameElimination} <ExternalLink size={14} />
              </button>
            </div>
          </div>
        </>
      )}

      {/* SPEED LISTEN / WALK LISTEN / WORD RADIO PLAYER */}
      {(view === "speed_listen" || view === "walk_listen" || view === "word_radio") && (
        <div className="m3-card-elevated" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ textAlign: "center", padding: "18px 8px" }}>
            {view === "word_radio" ? (
              radioItems[playIndex] ? (
                <>
                  <div style={{ fontSize: 34, fontWeight: 800 }}>{radioItems[playIndex].topic}</div>
                  <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 6 }}>
                    {radioItems[playIndex].bookName} · {playIndex + 1} / {radioItems.length}
                  </div>
                </>
              ) : (
                <div>{t.app.noData}</div>
              )
            ) : playlist[playIndex] ? (
              <>
                <div style={{ fontSize: 34, fontWeight: 800 }}>{playlist[playIndex].word}</div>
                <div style={{ fontSize: 16, marginTop: 8 }}>{playlist[playIndex].wordMeanCn}</div>
                {playlist[playIndex].wordSentence && (
                  <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 8 }}>
                    {playlist[playIndex].wordSentence}
                  </div>
                )}
                <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginTop: 8 }}>
                  {playIndex + 1} / {playlist.length}
                </div>
              </>
            ) : (
              <div>{t.app.noData}</div>
            )}
          </div>

          <div className="flex-row" style={{ justifyContent: "center" }}>
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              disabled={playIndex <= 0}
              onClick={() => setPlayIndex((i) => Math.max(0, i - 1))}
            >
              <SkipBack size={16} /> {t.training.prevWord}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-filled m3-btn-lg"
              onClick={() => {
                if (playing) {
                  setPlaying(false);
                  audioRef.current.stop();
                } else {
                  setPlaying(true);
                }
              }}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
              {playing ? t.training.pause : t.training.play}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              onClick={() =>
                setPlayIndex((i) =>
                  Math.min((view === "word_radio" ? radioItems.length : playlist.length) - 1, i + 1)
                )
              }
            >
              {t.training.nextWord} <SkipForward size={16} />
            </button>
          </div>

          <div className="flex-between flex-wrap" style={{ paddingTop: 10, borderTop: "1px solid var(--md-outline-variant)" }}>
            <div className="flex-row">
              <span style={{ fontSize: 13 }}>{t.training.playbackSpeed}：</span>
              {[0.75, 1.0, 1.25, 1.5].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={`m3-chip ${speed === sp ? "selected" : ""}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSpeed(sp)}
                >
                  {sp}x
                </button>
              ))}
            </div>
            <div className="flex-row">
              <span style={{ fontSize: 13 }}>{t.training.sleepTimer}：</span>
              {[0, 10, 20, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`m3-chip ${sleepMin === m ? "selected" : ""}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSleepMin(m)}
                >
                  {m === 0 ? t.training.timerOff : fmt(t.training.timerMin, { min: m })}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SELF TEST */}
      {view === "self_test" && (
        <div className="m3-card-elevated" style={{ textAlign: "center", padding: 30 }}>
          {playlist[playIndex] ? (
            <>
              <div style={{ fontSize: 34, fontWeight: 800 }}>{playlist[playIndex].word}</div>
              <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 6 }}>
                {playIndex + 1} / {playlist.length} · 认识 {selfTestKnown} · 不认识 {selfTestUnknown}
              </div>
              <div className="flex-row" style={{ justifyContent: "center", marginTop: 22 }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled m3-btn-lg"
                  onClick={() => {
                    setSelfTestKnown((c) => c + 1);
                    setPlayIndex((i) => i + 1);
                  }}
                >
                  {t.training.know}
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-danger m3-btn-lg"
                  onClick={() => {
                    setSelfTestUnknown((c) => c + 1);
                    setPlayIndex((i) => i + 1);
                  }}
                >
                  {t.training.dontKnow}
                </button>
              </div>
            </>
          ) : (
            <div>
              <h3>自检完成</h3>
              <p>
                认识 {selfTestKnown} 词 · 待巩固 {selfTestUnknown} 词
              </p>
              <button type="button" className="m3-btn m3-btn-filled" onClick={returnHub}>
                {t.training.backToHub}
              </button>
            </div>
          )}
        </div>
      )}

      {/* AI QUIZ */}
      {view === "ai_quiz" && (
        <div className="m3-card-elevated" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {aiAcc && (
            <div className="m3-banner m3-banner-info">
              {fmt(t.training.aiQuizAccuracy, {
                rate: aiAcc.accuracy30d,
                answered: aiAcc.answeredCount,
              })}
            </div>
          )}

          {!aiSession ? (
            <button type="button" className="m3-btn m3-btn-filled m3-btn-lg" onClick={startAiQuizSession}>
              {t.training.aiQuizStart}
            </button>
          ) : aiSession.words[aiIndex] ? (
            <>
              <div style={{ fontSize: 30, fontWeight: 800 }}>
                {aiMediaMap[aiSession.words[aiIndex].topicId]?.word ??
                  `Topic #${aiSession.words[aiIndex].topicId}`}
              </div>
              <div className="flex-row">
                <input
                  className="m3-input"
                  placeholder={t.training.aiQuizInputPlaceholder}
                  value={aiAnswer}
                  onChange={(e) => setAiAnswer(e.target.value)}
                />
                <button type="button" className="m3-btn m3-btn-filled" onClick={submitAiQuizAnswer}>
                  {t.training.aiQuizSubmit}
                </button>
              </div>
              {aiResult && (
                <div className="m3-banner m3-banner-success" style={{ flexDirection: "column", gap: 6 }}>
                  <div>判题状态：{aiResult.status} · 铜板 +{aiResult.copper}</div>
                  {aiResult.judgeReason && <div>{aiResult.judgeReason}</div>}
                  <button
                    type="button"
                    className="m3-btn m3-btn-tonal"
                    onClick={() => {
                      setAiResult(null);
                      setAiAnswer("");
                      setAiIndex((i) => i + 1);
                    }}
                  >
                    {t.training.nextWord}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="m3-banner m3-banner-success">本轮 AI 测验已完成！</div>
          )}
        </div>
      )}
    </div>
  );
};
