import React, { useEffect, useState } from "react";
import { Calendar, Flame, TrendingUp, Volume2, ExternalLink, CheckCircle2 } from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import {
  tauriApi,
  type CalendarDailyInfo,
  type UserDakaBaseInfo,
} from "../services/tauriApi";
import { StudyAudioController } from "../core/audio/studyAudioController";

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const StatsPage: React.FC = () => {
  const { t, fmt } = useI18n();
  const { activeBookId, studyHome, winStreak } = useAppStore();

  const [selectedDate, setSelectedDate] = useState<string>(formatDateInput(new Date()));
  const [dakaInfo, setDakaInfo] = useState<UserDakaBaseInfo | null>(null);
  const [dailyInfo, setDailyInfo] = useState<CalendarDailyInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const audio = new StudyAudioController();

  useEffect(() => {
    let alive = true;
    const now = new Date();
    const begin = new Date(now.getFullYear(), now.getMonth(), 1);
    tauriApi
      .getDakaInfo(
        {
          year: begin.getFullYear(),
          month: begin.getMonth() + 1,
          day: begin.getDate(),
          timestamp: Math.floor(begin.getTime() / 1000),
        },
        {
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          day: now.getDate(),
          timestamp: Math.floor(now.getTime() / 1000),
        }
      )
      .then((res) => alive && setDakaInfo(res))
      .catch((e) => alive && setError(String(e)));

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const numeric = Number(selectedDate.replace(/-/g, ""));
    if (!numeric) return;
    setLoading(true);
    setError(null);
    tauriApi
      .getCalendarDaily(numeric, 0, 50)
      .then((res) => alive && setDailyInfo(res))
      .catch((e) => alive && setError(String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [selectedDate]);

  const openMemoryCurve = async () => {
    setError(null);
    try {
      const res = await tauriApi.openOfficialUrl(
        `https://learn.baicizhan.com/memory-curve/${activeBookId ? `?bookId=${activeBookId}` : ""}`,
        t.stats.memoryCurveBtn,
        "memory-curve"
      );
      setStatusMsg(res.message);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="page-container">
      <div className="flex-between flex-wrap">
        <div>
          <h1 className="page-title">{t.stats.title}</h1>
          <p className="page-subtitle">{t.stats.subtitle}</p>
        </div>
        <button type="button" className="m3-btn m3-btn-tonal" onClick={openMemoryCurve}>
          <TrendingUp size={16} /> {t.stats.memoryCurveBtn} <ExternalLink size={14} />
        </button>
      </div>

      {error && <div className="m3-banner m3-banner-error">{error}</div>}
      {statusMsg && <div className="m3-banner m3-banner-info">{statusMsg}</div>}

      <div className="grid-cards">
        <div className="m3-card">
          <div className="stat-value">{dakaInfo?.totalDakaDays ?? 0}</div>
          <div className="stat-label">{t.stats.dakaTotalDays}</div>
        </div>
        <div className="m3-card">
          <div className="stat-value flex-row">
            <Flame size={24} style={{ color: "var(--md-warning)" }} />
            {winStreak?.winStreakDays ?? 0}
          </div>
          <div className="stat-label">{t.stats.winStreak}</div>
        </div>
        <div className="m3-card">
          <div className="stat-value">
            {studyHome ? `${studyHome.progress.learned} / ${studyHome.progress.total}` : "--"}
          </div>
          <div className="stat-label">{t.stats.bookProgress}</div>
        </div>
        <div className="m3-card">
          <div className="stat-value">
            {studyHome ? `${studyHome.today.learned} / ${studyHome.today.reviewed}` : "--"}
          </div>
          <div className="stat-label">
            {t.stats.learnedToday} / {t.stats.reviewedToday}
          </div>
        </div>
      </div>

      <div className="split-pane">
        {/* Monthly Daka Dates */}
        <div className="m3-card">
          <h2 className="section-title">
            <Calendar size={17} /> 本月打卡记录
          </h2>
          {!dakaInfo || dakaInfo.dakaDates.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)" }}>{t.app.noData}</div>
          ) : (
            <div className="flex-row flex-wrap">
              {dakaInfo.dakaDates.map((d, idx) => {
                const iso = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`m3-chip ${selectedDate === iso ? "selected" : "m3-chip-success"}`}
                    style={{ cursor: "pointer" }}
                    onClick={() => setSelectedDate(iso)}
                  >
                    <CheckCircle2 size={13} /> {iso}
                  </button>
                );
              })}
            </div>
          )}
          <p style={{ margin: "14px 0 0", fontSize: 12, color: "var(--md-on-surface-variant)" }}>
            {t.stats.memoryCurveDesc}
          </p>
        </div>

        {/* Daily Words History */}
        <div className="m3-card">
          <div className="flex-between flex-wrap" style={{ marginBottom: 12 }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              {t.stats.calendarTitle}
            </h2>
            <input
              type="date"
              className="m3-input"
              style={{ width: "auto", padding: "6px 12px" }}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>

          {loading ? (
            <div>{t.app.loading}</div>
          ) : !dailyInfo ? (
            <div>{t.app.noData}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="flex-between" style={{ fontSize: 13 }}>
                <span>{fmt(t.stats.dailyCount, { count: dailyInfo.dailyWordCount })}</span>
                {dailyInfo.hint && (
                  <span style={{ color: "var(--md-on-surface-variant)" }}>{dailyInfo.hint}</span>
                )}
              </div>

              {dailyInfo.words.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)" }}>{t.app.noData}</div>
              ) : (
                dailyInfo.words.map((w) => (
                  <div
                    key={w.topicId}
                    className="flex-between"
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--md-radius-md)",
                      background: "var(--md-surface-container)",
                    }}
                  >
                    <div>
                      <strong>{w.word}</strong>
                      {w.accent && (
                        <span style={{ marginLeft: 8, fontSize: 12, color: "var(--md-on-surface-variant)" }}>
                          {w.accent}
                        </span>
                      )}
                      <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginTop: 2 }}>
                        {w.mean}
                      </div>
                    </div>
                    {w.audioUri && (
                      <button
                        type="button"
                        className="m3-btn m3-btn-tonal"
                        style={{ padding: "6px 10px" }}
                        onClick={() => audio.playUrl(w.audioUri)}
                      >
                        <Volume2 size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
