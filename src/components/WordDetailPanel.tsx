import React, { useEffect, useState } from "react";
import { BookText, Lock, Sparkles, Volume2, Award } from "lucide-react";
import { useI18n } from "../i18n";
import {
  tauriApi,
  type BookConfig,
  type UserEntitlementInfos,
  type WordRootRes,
} from "../services/tauriApi";
import {
  evaluateWikiModuleAccess,
  getCardPointSceneKey,
  WIKI_CARD_POINT_SCENE_KEYS,
  type WikiModuleKey,
} from "../core/wiki/entitlementGuard";
import type { StudyWordCard } from "../core/study/sessionMachine";

interface WordDetailPanelProps {
  word: StudyWordCard;
  bookId: number;
  entitlements: UserEntitlementInfos | null;
  onPlayWord: () => void;
  onPlaySentence: () => void;
}

export const WordDetailPanel: React.FC<WordDetailPanelProps> = ({
  word,
  bookId,
  entitlements,
  onPlayWord,
  onPlaySentence,
}) => {
  const { t, fmt } = useI18n();
  const [tab, setTab] = useState<WikiModuleKey>("BASIC");
  const [rootData, setRootData] = useState<WordRootRes | null>(null);
  const [examData, setExamData] = useState<BookConfig | null>(null);
  const [unlockedThisSession, setUnlockedThisSession] = useState<Record<string, boolean>>({});
  const [quotaByScene, setQuotaByScene] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reset per-word wiki payload cleanly when switching to a different word
  useEffect(() => {
    setTab("BASIC");
    setRootData(null);
    setExamData(null);
    setNotice(null);
    setError(null);
  }, [word.topicId]);

  const member = entitlements?.memberInfo;
  const isVip = Boolean(member && member.memberType > 0 && member.expireTime > Date.now());

  // Query real server free-trial remaining counts per official CardPointScene wire key
  useEffect(() => {
    if (isVip) return;
    let alive = true;
    const keys = [WIKI_CARD_POINT_SCENE_KEYS.ROOT_AFFIX, WIKI_CARD_POINT_SCENE_KEYS.EXAM_FREQ];
    tauriApi
      .queryFreeQuota(keys)
      .then((list) => {
        if (!alive) return;
        const next: Record<string, number> = {};
        for (const q of list) {
          next[q.sceneKey] = q.remainingCount;
        }
        setQuotaByScene(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isVip, word.topicId]);

  const currentSceneKey = getCardPointSceneKey(tab);
  const remainingQuota = currentSceneKey ? (quotaByScene[currentSceneKey] ?? 0) : 0;

  const access = evaluateWikiModuleAccess(tab, {
    isVipActive: isVip || Boolean(unlockedThisSession[`${word.topicId}:${tab}`]),
    vipExpireTimeMs: isVip ? member!.expireTime : 0,
    remainingFreeQuota: remainingQuota,
  });

  useEffect(() => {
    setError(null);
    setNotice(null);
    if (!access.allowed) return;

    let alive = true;
    if (tab === "ROOT_AFFIX" && !rootData) {
      setLoading(true);
      tauriApi
        .getWordRoot(word.topicId)
        .then((res) => alive && setRootData(res))
        .catch((e) => alive && setError(String(e)))
        .finally(() => alive && setLoading(false));
    } else if (tab === "EXAM_FREQ" && !examData) {
      setLoading(true);
      tauriApi
        .getRealExamStat(bookId, word.topicId)
        .then((res) => alive && setExamData(res))
        .catch((e) => alive && setError(String(e)))
        .finally(() => alive && setLoading(false));
    }
    return () => {
      alive = false;
    };
  }, [tab, access.allowed, word.topicId, bookId, rootData, examData]);

  const handleConsumeQuota = async () => {
    if (!currentSceneKey) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await tauriApi.consumeFreeQuota(currentSceneKey);
      setQuotaByScene((prev) => ({
        ...prev,
        [currentSceneKey]: Math.max(0, res.remainingCount),
      }));
      if (res.success) {
        setUnlockedThisSession((prev) => ({ ...prev, [`${word.topicId}:${tab}`]: true }));
      } else {
        setNotice(res.failureReason || "当前免费试看次数已用完，需开通百词斩会员查看");
      }
    } catch (e) {
      const msg = String(e);
      if (msg.includes("quota") || msg.includes("次数") || msg.includes("会员")) {
        setNotice("免费试看次数已用完或当前账号不支持该项试看");
      } else {
        setError(`试看请求失败：${msg}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="m3-card-elevated" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="flex-between flex-wrap">
        <div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>{word.word}</div>
          <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 2 }}>
            {word.accentUs && <span>US {word.accentUs}</span>}
            {word.accentUk && <span style={{ marginLeft: 10 }}>UK {word.accentUk}</span>}
          </div>
        </div>
        <div className="flex-row">
          <button type="button" className="m3-btn m3-btn-tonal" onClick={onPlayWord}>
            <Volume2 size={15} /> {t.study.audioWord}
          </button>
          {word.sentenceAudio && (
            <button type="button" className="m3-btn m3-btn-outlined" onClick={onPlaySentence}>
              <Volume2 size={15} /> {t.study.audioSentence}
            </button>
          )}
        </div>
      </div>

      <div className="flex-row flex-wrap">
        {(
          [
            ["BASIC", t.study.wikiTabBasic, <BookText key="b" size={14} />],
            ["ROOT_AFFIX", t.study.wikiTabRoot, <Sparkles key="r" size={14} />],
            ["EXAM_FREQ", t.study.wikiTabExam, <Award key="e" size={14} />],
          ] as const
        ).map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            className={`m3-chip ${tab === key ? "selected" : ""}`}
            style={{ cursor: "pointer", padding: "7px 14px" }}
            onClick={() => setTab(key)}
          >
            {icon} {label}
          </button>
        ))}
      </div>

      {notice && <div className="m3-banner m3-banner-warn">{notice}</div>}
      {error && <div className="m3-banner m3-banner-error">{error}</div>}

      {tab === "BASIC" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{word.meanCn}</div>
          {word.meanEn && (
            <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)" }}>{word.meanEn}</div>
          )}
          {word.imageUri && (
            <img
              src={word.imageUri}
              alt={word.word}
              style={{
                maxHeight: 180,
                objectFit: "cover",
                borderRadius: "var(--md-radius-md)",
                alignSelf: "flex-start",
              }}
            />
          )}
          {word.sentence && (
            <div
              style={{
                padding: 14,
                borderRadius: "var(--md-radius-md)",
                background: "var(--md-surface-container)",
              }}
            >
              <div style={{ fontSize: 15, lineHeight: 1.5 }}>{word.sentence}</div>
              {word.sentenceTrans && (
                <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 6 }}>
                  {word.sentenceTrans}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab !== "BASIC" && !access.allowed && (
        <div className="m3-banner m3-banner-warn" style={{ flexDirection: "column", gap: 10 }}>
          <div className="flex-row">
            <Lock size={16} />
            <strong>{t.study.wikiVipLocked}</strong>
          </div>
          {access.requiresQuotaConsume && (
            <div className="flex-row flex-wrap">
              <span style={{ fontSize: 12 }}>
                {fmt(t.study.wikiQuotaRemaining, { count: remainingQuota })}
              </span>
              <button
                type="button"
                className="m3-btn m3-btn-filled"
                disabled={loading}
                onClick={handleConsumeQuota}
              >
                {t.study.wikiConsumeQuota}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "ROOT_AFFIX" && access.allowed && (
        <div>
          {loading ? (
            <div>{t.app.loading}</div>
          ) : !rootData || rootData.roots.length === 0 ? (
            <div style={{ color: "var(--md-on-surface-variant)", fontSize: 13 }}>{t.app.noData}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {rootData.roots.map((r, i) => (
                <div
                  key={i}
                  style={{
                    padding: 12,
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{r.root}</div>
                  <div style={{ fontSize: 13, color: "var(--md-on-surface-variant)", marginTop: 4 }}>
                    {r.explain}
                  </div>
                  {r.words.length > 0 && (
                    <div className="flex-row flex-wrap" style={{ marginTop: 8 }}>
                      {r.words.map((w, j) => (
                        <span key={j} className="m3-chip">
                          {w}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "EXAM_FREQ" && access.allowed && (
        <div>
          {loading ? (
            <div>{t.app.loading}</div>
          ) : !examData ? (
            <div style={{ color: "var(--md-on-surface-variant)", fontSize: 13 }}>{t.app.noData}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
              {examData.examFreq && (
                <div>
                  <strong>{examData.examFreq.examName}</strong>：{examData.examFreq.freqPrefix}
                </div>
              )}
              {examData.regions.length > 0 && (
                <div className="flex-row flex-wrap">
                  {examData.regions.map((rg) => (
                    <span key={rg} className="m3-chip">
                      {rg}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
