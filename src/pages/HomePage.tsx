import React, { useEffect, useState } from "react";
import {
  Play,
  RotateCcw,
  Keyboard,
  Users,
  Flame,
  RefreshCw,
  BookOpen,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import { tauriApi } from "../services/tauriApi";
import { WordCloudCanvas, type NebulaWordItem } from "../components/WordCloudCanvas";
import { formatWinStreakDate } from "../core/study/winStreak";
import {
  loadStudyCheckpoint,
  summarizeCheckpointProgress,
} from "../core/study/sessionPersistence";

export const HomePage: React.FC = () => {
  const { t } = useI18n();
  const {
    session,
    activeBookId,
    booksById,
    studyHome,
    winStreak,
    loadingHome,
    homeError,
    refreshHomeData,
    setActiveTab,
    launchStudy,
  } = useAppStore();

  const [cloudWords, setCloudWords] = useState<NebulaWordItem[]>([]);
  const [togetherStatus, setTogetherStatus] = useState<string | null>(null);
  const [openingTogether, setOpeningTogether] = useState(false);

  const currentBook = activeBookId ? booksById[activeBookId] : null;

  useEffect(() => {
    if (!activeBookId) {
      setCloudWords([]);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const metaV3 = await tauriApi.getWordMetaV3(activeBookId).catch(() => []);
        if (metaV3.length > 0 && alive) {
          setCloudWords(
            metaV3.slice(0, 32).map((m) => ({
              topicId: m.topicKey.topicId,
              word: m.word,
              meanCn: m.meanCn,
              audioUri: m.accentUsaAudioUri,
            }))
          );
          return;
        }

        const roadmap = await tauriApi.getRoadmapV2(activeBookId);
        const slice = roadmap.slice(0, 32);
        if (slice.length === 0 || !alive) return;

        const metaV2 = await tauriApi
          .getWordMetaV2(
            slice.map((r) => ({
              topicId: r.topicId,
              wordLevelId: r.wordLevelId || activeBookId,
              tagId: r.tagId || 0,
            }))
          )
          .catch(() => []);

        if (metaV2.length > 0 && alive) {
          setCloudWords(
            metaV2.map((m) => ({
              topicId: m.topicKey.topicId,
              word: m.word,
              meanCn: m.meanCn,
              audioUri: m.accentUsaAudioUri,
            }))
          );
          return;
        }

        const media = await tauriApi.getMediaBatch(slice.map((r) => r.topicId));
        if (alive) {
          setCloudWords(
            media.map((m) => ({
              topicId: m.topicId,
              word: m.word,
              meanCn: m.wordMeanCn,
              audioUri: m.m4aAudioPath || m.amrAudioPath,
            }))
          );
        }
      } catch {
        if (alive) setCloudWords([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [activeBookId]);

  const handleOpenTogetherStudy = async () => {
    setOpeningTogether(true);
    setTogetherStatus(null);
    try {
      const res = await tauriApi.openTogetherStudy();
      setTogetherStatus(res.message);
    } catch (e) {
      setTogetherStatus(String(e));
    } finally {
      setOpeningTogether(false);
    }
  };

  const learned = studyHome?.progress.learned ?? 0;
  const mastered = studyHome?.progress.mastered ?? 0;
  const total = studyHome?.progress.total || currentBook?.totalWordsCount || 0;
  const progressPct = total > 0 ? Math.min(100, Math.round((learned / total) * 100)) : 0;
  const isTodayStreakDone = Boolean(
    winStreak &&
      winStreak.winStreakDays > 0 &&
      winStreak.latestWinStreakDate === formatWinStreakDate()
  );
  const savedNewProgress = activeBookId
    ? summarizeCheckpointProgress(loadStudyCheckpoint(session?.uniqueId, activeBookId, "new"))
    : null;
  const savedReviewProgress = activeBookId
    ? summarizeCheckpointProgress(loadStudyCheckpoint(session?.uniqueId, activeBookId, "review"))
    : null;

  return (
    <div className="home-canvas-stage">
      {/* FULL-SCREEN INTERACTIVE 3D NEBULA WORD CLOUD BACKGROUND */}
      {activeBookId && <WordCloudCanvas words={cloudWords} emptyText={t.app.loading} />}

      {/* FLOATING CONTROL DOCK — Bottom-Right on Desktop/Tablet, Bottom-Center on Mobile */}
      <aside className="home-floating-dock">
        {homeError && (
          <div className="m3-banner m3-banner-error" style={{ padding: "8px 12px", fontSize: 12 }}>
            {homeError}
          </div>
        )}

        {!activeBookId ? (
          <div className="home-glass-card" style={{ textAlign: "center", padding: 24 }}>
            <BookOpen size={32} style={{ color: "var(--md-primary)", marginBottom: 10 }} />
            <p style={{ margin: "0 0 14px", fontSize: 14 }}>{t.home.noBookSelected}</p>
            <button
              type="button"
              className="m3-btn m3-btn-filled m3-btn-lg"
              style={{ width: "100%" }}
              onClick={() => setActiveTab("wordbooks")}
            >
              {t.home.goSelectBook}
            </button>
          </div>
        ) : (
          <div className="home-glass-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Book Header + Streak + Sync */}
            <div className="flex-between" style={{ gap: 8 }}>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ padding: "7px 12px", fontSize: 13, minWidth: 0, maxWidth: "68%" }}
                onClick={() => setActiveTab("wordbooks")}
              >
                <BookOpen size={15} style={{ flexShrink: 0 }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {currentBook?.name ?? `Book #${activeBookId}`}
                </span>
                <ChevronRight size={14} style={{ flexShrink: 0 }} />
              </button>

              <div className="flex-row" style={{ gap: 6 }}>
                {winStreak && winStreak.winStreakDays > 0 && (
                  <span
                    className={`m3-chip ${isTodayStreakDone ? "streak-pill-done" : "m3-chip-warning"}`}
                    style={{ padding: "5px 11px" }}
                    title={isTodayStreakDone ? "今日已完成连胜" : "今日学习满 5 词点亮连胜"}
                  >
                    <Flame size={13} className={isTodayStreakDone ? "streak-flame-lit" : undefined} />{" "}
                    {winStreak.winStreakDays}
                  </span>
                )}
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined"
                  style={{ padding: "6px 9px" }}
                  onClick={() => refreshHomeData()}
                  disabled={loadingHome}
                  title={t.home.refreshHome}
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            </div>

            {/* Real Progress Bar & Metrics */}
            <div>
              <div className="flex-between" style={{ fontSize: 12, marginBottom: 6 }}>
                <span style={{ color: "var(--md-on-surface-variant)" }}>
                  {t.home.progressLearned} <strong>{learned}</strong> / {total} · {t.home.progressMastered}{" "}
                  <strong>{mastered}</strong>
                </span>
                <strong style={{ color: "var(--md-primary)" }}>{progressPct}%</strong>
              </div>
              <div className="m3-progress-track">
                <div className="m3-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            {/* Today's New & Review Counters */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: "var(--md-radius-md)",
                  background: "var(--md-surface-container)",
                }}
              >
                <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>{t.home.todayNew}</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
                  {studyHome?.today.learned ?? 0} / {studyHome?.today.learningPlan ?? 0}
                </div>
              </div>
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: "var(--md-radius-md)",
                  background: "var(--md-surface-container)",
                }}
              >
                <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>{t.home.todayReview}</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
                  {studyHome?.today.reviewed ?? 0} / {studyHome?.today.reviewPlan ?? 0}
                </div>
              </div>
            </div>

            {studyHome?.today.finished && (
              <div className="m3-chip m3-chip-success" style={{ alignSelf: "flex-start" }}>
                <CheckCircle2 size={14} /> {t.home.todayFinished}
              </div>
            )}

            {/* Primary Study Launch CTA + Secondary Modes */}
            <button
              type="button"
              className="m3-btn m3-btn-filled m3-btn-lg"
              style={{ width: "100%" }}
              onClick={() => launchStudy({ mode: "new", bookId: activeBookId })}
            >
              <Play size={18} />{" "}
              {savedNewProgress && savedNewProgress.attempts > 0
                ? `继续学习（已掌握 ${savedNewProgress.mastered}/${savedNewProgress.total} 词）`
                : t.home.startStudy}
            </button>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ padding: "10px 8px", fontSize: 13 }}
                onClick={() => launchStudy({ mode: "review", bookId: activeBookId })}
              >
                <RotateCcw size={14} />{" "}
                {savedReviewProgress && savedReviewProgress.attempts > 0 ? "继续复习" : "复习"}
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ padding: "10px 8px", fontSize: 13 }}
                onClick={() => launchStudy({ mode: "spell", bookId: activeBookId })}
              >
                <Keyboard size={14} /> 拼写
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                style={{ padding: "10px 8px", fontSize: 13 }}
                disabled={openingTogether}
                onClick={handleOpenTogetherStudy}
              >
                <Users size={14} /> {t.home.togetherStudy}
              </button>
            </div>

            {togetherStatus && (
              <div className="m3-banner m3-banner-info" style={{ padding: "8px 10px", fontSize: 12 }}>
                {togetherStatus}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
