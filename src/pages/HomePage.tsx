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

  const [cloudWords, setCloudWords] = useState<NebulaWordItem[]>([]);
  const [togetherStatus, setTogetherStatus] = useState<string | null>(null);
  const [openingTogether, setOpeningTogether] = useState(false);

  const currentBook = activeBookId ? booksById[activeBookId] : null;

  // Populate the Nebula Word Cloud with real words from WordListWordMetaV2 / V3 (every word has text + meaning + audio)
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
            metaV3.slice(0, 42).map((m) => ({
              topicId: m.topicKey.topicId,
              word: m.word,
              meanCn: m.meanCn,
              audioUri: m.accentUsaAudioUri,
            }))
          );
          return;
        }

        const roadmap = await tauriApi.getRoadmapV2(activeBookId);
        const slice = roadmap.slice(0, 40);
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

  return (
    <div className="page-container home-nebula-layout">
      {/* Compact Top Bar: Book Switcher + Streak + Sync */}
      <div className="flex-between flex-wrap" style={{ gap: 10 }}>
        <button
          type="button"
          className="m3-btn m3-btn-tonal"
          style={{ padding: "8px 16px" }}
          onClick={() => setActiveTab("wordbooks")}
        >
          <BookOpen size={16} />
          <strong>{currentBook?.name ?? (activeBookId ? `Book #${activeBookId}` : t.home.goSelectBook)}</strong>
          <ChevronRight size={15} />
        </button>

        <div className="flex-row">
          {winStreak && winStreak.winStreakDays > 0 && (
            <span className="m3-chip m3-chip-warning">
              <Flame size={15} /> {t.home.streakDays} {winStreak.winStreakDays}
            </span>
          )}
          {studyHome?.today.finished && (
            <span className="m3-chip m3-chip-success">
              <CheckCircle2 size={14} /> {t.home.todayFinished}
            </span>
          )}
          <button
            type="button"
            className="m3-btn m3-btn-outlined"
            style={{ padding: "7px 14px", fontSize: 13 }}
            onClick={() => refreshHomeData()}
            disabled={loadingHome}
          >
            <RefreshCw size={14} /> {t.home.refreshHome}
          </button>
        </div>
      </div>

      {homeError && <div className="m3-banner m3-banner-error">{homeError}</div>}

      {!activeBookId ? (
        <div className="m3-card-elevated" style={{ textAlign: "center", padding: 40 }}>
          <BookOpen size={38} style={{ color: "var(--md-primary)", marginBottom: 12 }} />
          <p style={{ margin: "0 0 18px", fontSize: 15 }}>{t.home.noBookSelected}</p>
          <button
            type="button"
            className="m3-btn m3-btn-filled m3-btn-lg"
            onClick={() => setActiveTab("wordbooks")}
          >
            {t.home.goSelectBook}
          </button>
        </div>
      ) : (
        <div className="home-hero-grid">
          {/* PRIMARY VISUAL HERO: Original-style 3D Nebula Word Cloud */}
          <section className="m3-card-elevated home-nebula-hero" style={{ padding: 12 }}>
            <WordCloudCanvas words={cloudWords} emptyText={t.app.loading} height={440} />
          </section>

          {/* Compact Docked Progress Card & Study Action Panel */}
          <aside className="home-action-dock">
            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="flex-between">
                <div>
                  <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)" }}>
                    {t.home.currentBook}
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
                    {currentBook?.name ?? `Book #${activeBookId}`}
                  </div>
                </div>
                <span className="m3-chip selected" style={{ fontSize: 13 }}>
                  {progressPct}%
                </span>
              </div>

              <div className="m3-progress-track">
                <div className="m3-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: 8,
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    padding: "10px 6px",
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{learned}</div>
                  <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>
                    {t.home.progressLearned}
                  </div>
                </div>
                <div
                  style={{
                    padding: "10px 6px",
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{mastered}</div>
                  <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>
                    {t.home.progressMastered}
                  </div>
                </div>
                <div
                  style={{
                    padding: "10px 6px",
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{total}</div>
                  <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>
                    {t.home.progressTotal}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 8,
                }}
              >
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>
                    {t.home.todayNew}
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>
                    {studyHome?.today.learned ?? 0} / {studyHome?.today.learningPlan ?? 0}
                  </div>
                </div>
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ fontSize: 11, color: "var(--md-on-surface-variant)" }}>
                    {t.home.todayReview}
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>
                    {studyHome?.today.reviewed ?? 0} / {studyHome?.today.reviewPlan ?? 0}
                  </div>
                </div>
              </div>

              {/* Primary CTA Buttons */}
              <button
                type="button"
                className="m3-btn m3-btn-filled m3-btn-lg"
                style={{ width: "100%" }}
                onClick={() => launchStudy({ mode: "new", bookId: activeBookId })}
              >
                <Play size={18} /> {t.home.startStudy}
              </button>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-tonal"
                  onClick={() => launchStudy({ mode: "review", bookId: activeBookId })}
                >
                  <RotateCcw size={15} /> {t.home.startReview}
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-tonal"
                  onClick={() => launchStudy({ mode: "spell", bookId: activeBookId })}
                >
                  <Keyboard size={15} /> {t.home.startSpell}
                </button>
              </div>
            </div>

            {/* Compact Together Study Entry */}
            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-between">
                <div className="flex-row">
                  <Users size={16} style={{ color: "var(--md-primary)" }} />
                  <strong>{t.home.togetherStudy}</strong>
                </div>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined"
                  style={{ padding: "6px 14px", fontSize: 12 }}
                  disabled={openingTogether}
                  onClick={handleOpenTogetherStudy}
                >
                  {t.app.openExternal}
                </button>
              </div>
              {togetherStatus && (
                <div className="m3-banner m3-banner-info" style={{ padding: "8px 12px", fontSize: 12 }}>
                  {togetherStatus}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
