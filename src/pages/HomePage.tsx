import React, { useEffect, useState } from "react";
import {
  Play,
  RotateCcw,
  Keyboard,
  Users,
  Flame,
  RefreshCw,
  BookOpen,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import { tauriApi, type WordMedia } from "../services/tauriApi";
import { WordCloudCanvas } from "../components/WordCloudCanvas";

export const HomePage: React.FC = () => {
  const { t } = useI18n();
  const {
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

  const [cloudWords, setCloudWords] = useState<WordMedia[]>([]);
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
        const roadmap = await tauriApi.getRoadmapV2(activeBookId);
        const sampleIds = roadmap.slice(0, 24).map((r) => r.topicId);
        if (sampleIds.length === 0 || !alive) return;
        const media = await tauriApi.getMediaBatch(sampleIds);
        if (alive) setCloudWords(media);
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

  const progressPct =
    studyHome && studyHome.progress.total > 0
      ? Math.min(100, Math.round((studyHome.progress.learned / studyHome.progress.total) * 100))
      : 0;

  return (
    <div className="page-container">
      <div className="flex-between flex-wrap">
        <div>
          <h1 className="page-title">{t.home.greeting}</h1>
          <p className="page-subtitle">
            {currentBook ? `${t.home.currentBook}：${currentBook.name}` : t.home.noBookSelected}
          </p>
        </div>

        <div className="flex-row">
          {winStreak && winStreak.winStreakDays > 0 && (
            <span className="m3-chip m3-chip-warning">
              <Flame size={15} /> {t.home.streakDays}：{winStreak.winStreakDays}
            </span>
          )}
          <button
            type="button"
            className="m3-btn m3-btn-tonal"
            onClick={() => refreshHomeData()}
            disabled={loadingHome}
          >
            <RefreshCw size={15} /> {t.home.refreshHome}
          </button>
        </div>
      </div>

      {homeError && <div className="m3-banner m3-banner-error">{homeError}</div>}

      {!activeBookId ? (
        <div className="m3-card-elevated" style={{ textAlign: "center", padding: 36 }}>
          <BookOpen size={36} style={{ color: "var(--md-primary)", marginBottom: 12 }} />
          <p style={{ margin: "0 0 16px", fontSize: 15 }}>{t.home.noBookSelected}</p>
          <button
            type="button"
            className="m3-btn m3-btn-filled m3-btn-lg"
            onClick={() => setActiveTab("wordbooks")}
          >
            {t.home.goSelectBook}
          </button>
        </div>
      ) : (
        <div className="split-pane">
          {/* Primary Study Hero & Launch Actions */}
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="m3-card-tonal">
              <div className="flex-between flex-wrap" style={{ marginBottom: 14 }}>
                <div>
                  <div style={{ fontSize: 13, opacity: 0.85 }}>{t.home.currentBook}</div>
                  <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>
                    {currentBook?.name ?? `Book #${activeBookId}`}
                  </div>
                </div>
                {studyHome?.today.finished && (
                  <span className="m3-chip m3-chip-success">
                    <CheckCircle2 size={14} /> {t.home.todayFinished}
                  </span>
                )}
              </div>

              <div className="grid-cards" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
                <div>
                  <div className="stat-value">{studyHome?.progress.learned ?? 0}</div>
                  <div className="stat-label" style={{ color: "inherit", opacity: 0.8 }}>
                    {t.home.progressLearned}
                  </div>
                </div>
                <div>
                  <div className="stat-value">{studyHome?.progress.mastered ?? 0}</div>
                  <div className="stat-label" style={{ color: "inherit", opacity: 0.8 }}>
                    {t.home.progressMastered}
                  </div>
                </div>
                <div>
                  <div className="stat-value">{studyHome?.progress.total ?? currentBook?.totalWordsCount ?? 0}</div>
                  <div className="stat-label" style={{ color: "inherit", opacity: 0.8 }}>
                    {t.home.progressTotal}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                <div className="flex-between" style={{ fontSize: 12, marginBottom: 6 }}>
                  <span>词书进度</span>
                  <span>{progressPct}%</span>
                </div>
                <div className="m3-progress-track" style={{ background: "rgba(0,0,0,0.14)" }}>
                  <div className="m3-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
              </div>

              <div className="flex-row flex-wrap" style={{ marginTop: 20 }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-filled m3-btn-lg"
                  onClick={() => launchStudy({ mode: "new", bookId: activeBookId })}
                >
                  <Play size={18} /> {t.home.startStudy}
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-lg"
                  style={{ background: "var(--md-surface-lowest)" }}
                  onClick={() => launchStudy({ mode: "review", bookId: activeBookId })}
                >
                  <RotateCcw size={17} /> {t.home.startReview}
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-lg"
                  style={{ background: "var(--md-surface-lowest)" }}
                  onClick={() => launchStudy({ mode: "spell", bookId: activeBookId })}
                >
                  <Keyboard size={17} /> {t.home.startSpell}
                </button>
              </div>
            </div>

            {/* Today's Plan Breakdown */}
            <div className="m3-card">
              <h2 className="section-title">今日任务</h2>
              <div className="grid-cards" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div className="stat-label">{t.home.todayNew}</div>
                  <div className="stat-value" style={{ fontSize: 24, marginTop: 4 }}>
                    {studyHome?.today.learned ?? 0} / {studyHome?.today.learningPlan ?? 0}
                  </div>
                </div>
                <div
                  style={{
                    padding: 14,
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div className="stat-label">{t.home.todayReview}</div>
                  <div className="stat-value" style={{ fontSize: 24, marginTop: 4 }}>
                    {studyHome?.today.reviewed ?? 0} / {studyHome?.today.reviewPlan ?? 0}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Pane: Word Cloud & Together Study */}
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="m3-card">
              <h2 className="section-title">
                <Sparkles size={17} /> {t.home.wordCloudTitle}
              </h2>
              <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--md-on-surface-variant)" }}>
                {t.home.wordCloudDesc}
              </p>
              <WordCloudCanvas words={cloudWords} emptyText={t.app.noData} />
            </div>

            <div className="m3-card">
              <h2 className="section-title">
                <Users size={17} /> {t.home.togetherStudy}
              </h2>
              <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.together.subtitle}
              </p>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                disabled={openingTogether}
                onClick={handleOpenTogetherStudy}
              >
                <Users size={16} /> {t.together.launchBtn}
              </button>
              {togetherStatus && (
                <div className="m3-banner m3-banner-info" style={{ marginTop: 12 }}>
                  {togetherStatus}
                </div>
              )}
              <p style={{ margin: "10px 0 0", fontSize: 11, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                {t.together.securityNotice}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
