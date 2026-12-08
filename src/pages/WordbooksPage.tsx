import React, { useEffect, useMemo, useState } from "react";
import { BookMarked, Search, Check, Scissors, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import {
  tauriApi,
  type StudyRecordItem,
  type UserBookCategory,
  type UserBookBasicInfo,
  type UserLearnedWordInfo,
  type WordListItem,
  type WordListWordMetaV2,
} from "../services/tauriApi";
import { isWordCompletedInClassic, isWordLearnedInGame } from "../core/study/wordQueueSelector";
import { WheelPicker, type WheelOption } from "../components/WheelPicker";

interface MergedWordRow {
  topicId: number;
  word: string;
  meanCn: string;
  isKilled: boolean;
  isLearned: boolean;
}

export const WordbooksPage: React.FC = () => {
  const { t, fmt } = useI18n();
  const { activeBookId, setActiveBookId, selectedPlans, refreshHomeData } = useAppStore();

  const [subTab, setSubTab] = useState<"shelf" | "catalog" | "wordlist">("shelf");
  const [books, setBooks] = useState<UserBookBasicInfo[]>([]);
  const [categories, setCategories] = useState<UserBookCategory[]>([]);
  const [selectedCate, setSelectedCate] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Plan editor — group counts driven by two side-by-side drum wheel pickers (#2)
  const activePlan = selectedPlans.find((p) => p.bookId === activeBookId);
  const wordsPerGroup =
    activePlan && activePlan.countPerRound >= 5 ? activePlan.countPerRound : 10;
  const [newGroups, setNewGroups] = useState<number>(() =>
    Math.max(1, Math.min(20, Math.round((activePlan?.dailyPlanCount || 20) / wordsPerGroup)))
  );
  const [reviewGroups, setReviewGroups] = useState<number>(() =>
    Math.max(1, Math.min(30, Math.round((activePlan?.reviewPlanCount || 40) / wordsPerGroup)))
  );
  const dailyCount = newGroups * wordsPerGroup;
  const reviewCount = reviewGroups * wordsPerGroup;

  const newGroupOptions = useMemo<WheelOption[]>(
    () =>
      Array.from({ length: 20 }, (_, i) => {
        const g = i + 1;
        return { value: g, label: `${g} 组`, subLabel: `${g * wordsPerGroup}词` };
      }),
    [wordsPerGroup]
  );

  const reviewGroupOptions = useMemo<WheelOption[]>(
    () =>
      Array.from({ length: 30 }, (_, i) => {
        const g = i + 1;
        return { value: g, label: `${g} 组`, subLabel: `${g * wordsPerGroup}词` };
      }),
    [wordsPerGroup]
  );

  // Word list status (unified across GameApiService + Classic + WordListWordMetaV3 so zero blank rows & exact statuses)
  const [wordRows, setWordRows] = useState<MergedWordRow[]>([]);
  const [gameRecordMap, setGameRecordMap] = useState<Map<number, StudyRecordItem>>(new Map());
  const [gameVersion, setGameVersion] = useState<number>(0);
  const [wordFilter, setWordFilter] = useState<"all" | "learned" | "unlearned" | "killed">("all");
  const [wordSearch, setWordSearch] = useState("");
  const [wordLimit, setWordLimit] = useState(80);
  const [savingPlan, setSavingPlan] = useState(false);

  useEffect(() => {
    if (activePlan) {
      const wpg = activePlan.countPerRound >= 5 ? activePlan.countPerRound : 10;
      setNewGroups(Math.max(1, Math.min(20, Math.round((activePlan.dailyPlanCount || 20) / wpg))));
      setReviewGroups(Math.max(1, Math.min(30, Math.round((activePlan.reviewPlanCount || 40) / wpg))));
    }
  }, [activePlan?.bookId, activePlan?.dailyPlanCount, activePlan?.reviewPlanCount, activePlan?.countPerRound]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    tauriApi
      .getBooksCatalog()
      .then((res) => {
        if (!alive) return;
        setBooks(res.booksInfo);
        setCategories(res.categoriesInfo);
      })
      .catch((e) => alive && setError(String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const loadWordList = async (bookId: number) => {
    setLoading(true);
    setError(null);
    setWordLimit(80);
    try {
      const [metaV3, roadmap, statusList, classicLearned, gameRecResp] = await Promise.all([
        tauriApi.getWordMetaV3(bookId).catch(() => [] as WordListWordMetaV2[]),
        tauriApi.getRoadmapV2(bookId).catch(() => []),
        tauriApi.getWordListStatus(bookId).catch(() => [] as WordListItem[]),
        tauriApi.getLearnedWords(bookId).catch(() => [] as UserLearnedWordInfo[]),
        tauriApi.gameGetStudyRecord(bookId).catch(() => null),
      ]);

      const metaMap = new Map<number, { word: string; meanCn: string }>();
      for (const m of metaV3) {
        const w = m.word.trim();
        if (w) metaMap.set(m.topicKey.topicId, { word: w, meanCn: m.meanCn.trim() });
      }

      const statusMap = new Map<number, WordListItem>();
      for (const s of statusList) statusMap.set(s.topicId, s);

      const classicMap = new Map<number, UserLearnedWordInfo>();
      for (const c of classicLearned) classicMap.set(c.topicId, c);

      const gMap = new Map<number, StudyRecordItem>();
      for (const g of gameRecResp?.studyRecords ?? []) gMap.set(g.topicId, g);
      setGameRecordMap(gMap);
      setGameVersion(gameRecResp?.version ?? 0);

      // Build ordered unique topic IDs across roadmap, metaV3, and cloud records
      const orderedIds: number[] = [];
      const seen = new Set<number>();
      const pushId = (id: number) => {
        if (id > 0 && !seen.has(id)) {
          seen.add(id);
          orderedIds.push(id);
        }
      };
      for (const r of roadmap) pushId(r.topicId);
      for (const m of metaV3) pushId(m.topicKey.topicId);
      for (const g of gameRecResp?.studyRecords ?? []) pushId(g.topicId);
      for (const s of statusList) pushId(s.topicId);

      // Fetch any missing metadata for the first chunk of IDs via getWordMetaV2 (so never blank)
      const missingKeys = orderedIds
        .filter((id) => !metaMap.has(id))
        .slice(0, 120)
        .map((topicId) => ({ topicId, wordLevelId: bookId, tagId: 0 }));
      if (missingKeys.length > 0) {
        const extraMeta = await tauriApi.getWordMetaV2(missingKeys).catch(() => [] as WordListWordMetaV2[]);
        for (const m of extraMeta) {
          const w = m.word.trim();
          if (w) metaMap.set(m.topicKey.topicId, { word: w, meanCn: m.meanCn.trim() });
        }
      }

      const rows: MergedWordRow[] = [];
      for (const tid of orderedIds) {
        const meta = metaMap.get(tid);
        if (!meta || !meta.word) continue; // Never render empty/phantom rows

        const g = gMap.get(tid);
        const c = classicMap.get(tid);
        const st = statusMap.get(tid);

        const isKilled = Boolean(g?.isKilled || c?.score === -1 || st?.cut);
        const isLearned =
          !isKilled &&
          Boolean(
            isWordLearnedInGame(g) ||
              isWordCompletedInClassic(c) ||
              (c && c.score !== -1024 && c.score > 0) ||
              (st && (st.mastered > 0 || st.status > 0))
          );

        rows.push({
          topicId: tid,
          word: meta.word,
          meanCn: meta.meanCn,
          isKilled,
          isLearned,
        });
      }

      setWordRows(rows);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "wordlist" && activeBookId) {
      loadWordList(activeBookId);
    }
  }, [subTab, activeBookId]);

  const booksById = useMemo(() => {
    const map: Record<number, UserBookBasicInfo> = {};
    for (const b of books) map[b.id] = b;
    return map;
  }, [books]);

  const filteredCatalog = useMemo(() => {
    let idsAllowed: Set<number> | null = null;
    if (selectedCate !== "all") {
      const cat = categories.find((c) => c.cateId === selectedCate || c.categoryName === selectedCate);
      idsAllowed = new Set<number>();
      cat?.subCategories.forEach((sc) => sc.bookIds.forEach((id) => idsAllowed!.add(id)));
    }
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      if (idsAllowed && !idsAllowed.has(b.id)) return false;
      if (q && !b.name.toLowerCase().includes(q) && !b.desc.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [books, categories, selectedCate, search]);

  const handleSelectBook = async (
    bookId: number,
    dCount = dailyCount,
    rCount = reviewCount,
    grpCount = newGroups
  ) => {
    setError(null);
    setFeedback(null);
    setSavingPlan(true);
    try {
      // Persist to BOTH official backends:
      // 1) GameApiService.select_game_book(book_id, group_count) for Round-Mode accounts (target_round / group_plan)
      // 2) UserStudyApiService.select_book(book_id, daily, review, mode, group_count) for Classic & review plan
      const results = await Promise.allSettled([
        tauriApi.gameSelectBook(bookId, grpCount),
        tauriApi.selectBook(bookId, dCount, rCount, 0, grpCount),
      ]);
      const anyOk = results.some((r) => r.status === "fulfilled");
      if (!anyOk) {
        const firstErr = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
        throw new Error(String(firstErr?.reason ?? "保存学习计划失败"));
      }
      if (bookId !== activeBookId) {
        await tauriApi.setActivePlans([bookId]).catch(() => {});
      }
      setActiveBookId(bookId);
      await refreshHomeData(bookId);
      setFeedback(t.wordbooks.planSaved);
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingPlan(false);
    }
  };

  const handleWordAction = async (topicId: number, action: "kill" | "unkill" | "relearn") => {
    if (!activeBookId) return;
    setError(null);
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const existingGame = gameRecordMap.get(topicId);
      const hasGameRecords = gameVersion > 0 || gameRecordMap.size > 0;

      const ops: Promise<unknown>[] = [];
      if (action === "kill") {
        ops.push(tauriApi.cutWords(activeBookId, [topicId]));
        if (hasGameRecords) {
          ops.push(
            tauriApi.gameSubmitStudyRecord(gameVersion, activeBookId, [
              {
                topicId,
                stage: 4,
                isKilled: true,
                halfTime: Math.max(1, existingGame?.halfTime ?? 1),
                nextReviewTime: nowSec + 86400 * 365,
                learnTime: existingGame?.learnTime || nowSec,
                lastModifyTime: Date.now(),
                correctTimes: (existingGame?.correctTimes ?? 0) + 1,
                attemptTimes: (existingGame?.attemptTimes ?? 0) + 1,
                usageTime: existingGame?.usageTime ?? 1,
                reviewCount: (existingGame?.reviewCount ?? 0) + 1,
              },
            ])
          );
        }
      } else if (action === "unkill") {
        ops.push(tauriApi.cancelCutWords(activeBookId, [topicId]));
        if (hasGameRecords) {
          ops.push(
            tauriApi.gameSubmitStudyRecord(gameVersion, activeBookId, [
              {
                topicId,
                stage: 1,
                isKilled: false,
                halfTime: Math.max(1, existingGame?.halfTime ?? 1),
                nextReviewTime: nowSec,
                learnTime: existingGame?.learnTime || nowSec,
                lastModifyTime: Date.now(),
                correctTimes: existingGame?.correctTimes ?? 1,
                attemptTimes: existingGame?.attemptTimes ?? 1,
                usageTime: existingGame?.usageTime ?? 1,
                reviewCount: existingGame?.reviewCount ?? 1,
              },
            ])
          );
        }
      } else if (action === "relearn") {
        ops.push(tauriApi.relearnWords(activeBookId, [topicId]));
        if (hasGameRecords) {
          ops.push(
            tauriApi.gameSubmitStudyRecord(gameVersion, activeBookId, [
              {
                topicId,
                stage: 0,
                isKilled: false,
                halfTime: 0,
                nextReviewTime: 0,
                learnTime: 0,
                lastModifyTime: Date.now(),
                correctTimes: 0,
                attemptTimes: 0,
                usageTime: 0,
                reviewCount: 0,
              },
            ])
          );
        }
      }

      await Promise.allSettled(ops);
      await loadWordList(activeBookId);
      refreshHomeData(activeBookId).catch(() => {});
    } catch (e) {
      setError(String(e));
    }
  };

  const wordCounts = useMemo(() => {
    let learned = 0;
    let unlearned = 0;
    let killed = 0;
    for (const r of wordRows) {
      if (r.isKilled) killed += 1;
      else if (r.isLearned) learned += 1;
      else unlearned += 1;
    }
    return { all: wordRows.length, learned, unlearned, killed };
  }, [wordRows]);

  const filteredWordList = useMemo(() => {
    const q = wordSearch.trim().toLowerCase();
    return wordRows.filter((w) => {
      if (wordFilter === "killed" && !w.isKilled) return false;
      if (wordFilter === "learned" && (!w.isLearned || w.isKilled)) return false;
      if (wordFilter === "unlearned" && (w.isLearned || w.isKilled)) return false;
      if (q && !w.word.toLowerCase().includes(q) && !w.meanCn.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [wordRows, wordFilter, wordSearch]);

  const currentBookInfo = activeBookId ? booksById[activeBookId] : null;
  const remainingWords = Math.max(
    0,
    (currentBookInfo?.totalWordsCount ?? 0) - (activePlan?.learnedWordsCount ?? 0)
  );
  const estDays = dailyCount > 0 ? Math.max(1, Math.ceil(remainingWords / dailyCount)) : 0;

  return (
    <div className="page-container">
      <div>
        <h1 className="page-title">{t.wordbooks.title}</h1>
        <p className="page-subtitle">{t.wordbooks.subtitle}</p>
      </div>

      <div className="flex-row flex-wrap">
        {(
          [
            ["shelf", t.wordbooks.tabShelf],
            ["catalog", t.wordbooks.tabCatalog],
            ["wordlist", t.wordbooks.tabWordList],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`m3-chip ${subTab === id ? "selected" : ""}`}
            style={{ cursor: "pointer", padding: "8px 18px", fontSize: 13 }}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && <div className="m3-banner m3-banner-success">{feedback}</div>}
      {error && <div className="m3-banner m3-banner-error">{error}</div>}

      {subTab === "shelf" && (
        <div className="split-pane">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {selectedPlans.length === 0 ? (
              <div className="m3-card">{t.app.noData}</div>
            ) : (
              selectedPlans.map((plan) => {
                const info = booksById[plan.bookId];
                const isActive = plan.bookId === activeBookId;
                return (
                  <div
                    key={plan.bookId}
                    className="m3-card"
                    style={{
                      borderColor: isActive ? "var(--md-primary)" : undefined,
                      borderWidth: isActive ? 2 : 1,
                    }}
                  >
                    <div className="flex-between">
                      <div>
                        <div className="flex-row">
                          <BookMarked size={17} style={{ color: "var(--md-primary)" }} />
                          <strong>{info?.name ?? `Book #${plan.bookId}`}</strong>
                          {isActive && <span className="m3-chip selected">{t.wordbooks.activeBadge}</span>}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginTop: 6 }}>
                          已学 {plan.learnedWordsCount} / {info?.totalWordsCount ?? "?"} · {t.wordbooks.dailyPlan}{" "}
                          {plan.dailyPlanCount} · {t.wordbooks.reviewPlan} {plan.reviewPlanCount}
                        </div>
                      </div>
                      {!isActive && (
                        <button
                          type="button"
                          className="m3-btn m3-btn-tonal"
                          onClick={() => handleSelectBook(plan.bookId, plan.dailyPlanCount || 20, plan.reviewPlanCount || 40)}
                        >
                          {t.wordbooks.switchBook}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {activeBookId && (
            <div className="m3-card-elevated">
              <h2 className="section-title">
                <SlidersHorizontal size={17} /> 调整学习计划
              </h2>
              <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--md-on-surface-variant)" }}>
                {currentBookInfo?.name ?? `Book #${activeBookId}`}
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Two side-by-side drum wheel pickers for New Study Groups & Review Groups (#2) */}
                <div className="wheel-picker-pair">
                  <WheelPicker
                    title={`每日新学组数（${dailyCount}词）`}
                    options={newGroupOptions}
                    value={newGroups}
                    onChange={setNewGroups}
                  />
                  <WheelPicker
                    title={`每日复习组数（${reviewCount}词）`}
                    options={reviewGroupOptions}
                    value={reviewGroups}
                    onChange={setReviewGroups}
                  />
                </div>

                <div className="m3-banner m3-banner-info">
                  {fmt(t.wordbooks.estimatedDays, { days: estDays })}（每组 {wordsPerGroup} 词 · 剩余约{" "}
                  {remainingWords} 词）
                </div>

                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
                  disabled={savingPlan}
                  onClick={() => handleSelectBook(activeBookId, dailyCount, reviewCount, newGroups)}
                >
                  <Check size={16} /> {savingPlan ? "正在保存…" : t.wordbooks.savePlan}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "catalog" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="flex-row flex-wrap">
            <div style={{ position: "relative", flex: "1 1 260px" }}>
              <Search
                size={16}
                style={{
                  position: "absolute",
                  left: 14,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--md-on-surface-variant)",
                }}
              />
              <input
                className="m3-input"
                style={{ paddingLeft: 38 }}
                placeholder={t.wordbooks.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              className={`m3-chip ${selectedCate === "all" ? "selected" : ""}`}
              style={{ cursor: "pointer" }}
              onClick={() => setSelectedCate("all")}
            >
              {t.wordbooks.filterAll}
            </button>
            {categories.map((c) => (
              <button
                key={c.cateId || c.categoryName}
                type="button"
                className={`m3-chip ${selectedCate === (c.cateId || c.categoryName) ? "selected" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedCate(c.cateId || c.categoryName)}
              >
                {c.categoryName}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="m3-card">{t.wordbooks.syncing}</div>
          ) : (
            <div className="grid-cards">
              {filteredCatalog.slice(0, 60).map((b) => (
                <div key={b.id} className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div className="flex-between">
                    <strong style={{ fontSize: 15 }}>{b.name}</strong>
                    <span className="m3-chip">{fmt(t.wordbooks.wordsCount, { count: b.totalWordsCount })}</span>
                  </div>
                  {b.desc && (
                    <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
                      {b.desc}
                    </p>
                  )}
                  <div style={{ marginTop: "auto", paddingTop: 6 }}>
                    <button
                      type="button"
                      className={`m3-btn ${b.id === activeBookId ? "m3-btn-tonal" : "m3-btn-filled"}`}
                      style={{ width: "100%" }}
                      onClick={() => handleSelectBook(b.id, dailyCount, reviewCount)}
                    >
                      {b.id === activeBookId ? t.wordbooks.activeBadge : t.wordbooks.switchBook}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "wordlist" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="flex-row flex-wrap">
            {(
              [
                ["all", `${t.wordbooks.filterAll} (${wordCounts.all})`],
                ["learned", `${t.wordbooks.filterLearned} (${wordCounts.learned})`],
                ["unlearned", `${t.wordbooks.filterUnlearned} (${wordCounts.unlearned})`],
                ["killed", `${t.wordbooks.filterKilled} (${wordCounts.killed})`],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                className={`m3-chip ${wordFilter === f ? "selected" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => {
                  setWordFilter(f);
                  setWordLimit(80);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ position: "relative", maxWidth: 420 }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 13,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--md-on-surface-variant)",
              }}
            />
            <input
              className="m3-input"
              style={{ paddingLeft: 36 }}
              placeholder="搜索当前词表单词或中文释义…"
              value={wordSearch}
              onChange={(e) => setWordSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="m3-card">{t.app.loading}</div>
          ) : filteredWordList.length === 0 ? (
            <div className="m3-card">{t.app.noData}</div>
          ) : (
            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filteredWordList.slice(0, wordLimit).map((item) => (
                <div
                  key={item.topicId}
                  className="flex-between flex-wrap"
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--md-radius-md)",
                    background: "var(--md-surface-container)",
                  }}
                >
                  <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                    <strong>{item.word}</strong>
                    {item.meanCn && (
                      <span style={{ marginLeft: 10, fontSize: 13, color: "var(--md-on-surface-variant)" }}>
                        {item.meanCn}
                      </span>
                    )}
                    {item.isKilled ? (
                      <span className="m3-chip m3-chip-warning" style={{ marginLeft: 8 }}>
                        {t.wordbooks.filterKilled}
                      </span>
                    ) : item.isLearned ? (
                      <span className="m3-chip m3-chip-success" style={{ marginLeft: 8 }}>
                        {t.wordbooks.filterLearned}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex-row">
                    {item.isKilled ? (
                      <button
                        type="button"
                        className="m3-btn m3-btn-outlined"
                        style={{ padding: "6px 12px", fontSize: 12 }}
                        onClick={() => handleWordAction(item.topicId, "unkill")}
                      >
                        {t.wordbooks.actionUnkill}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="m3-btn m3-btn-tonal"
                        style={{ padding: "6px 12px", fontSize: 12 }}
                        onClick={() => handleWordAction(item.topicId, "kill")}
                      >
                        <Scissors size={13} /> {t.wordbooks.actionKill}
                      </button>
                    )}
                    <button
                      type="button"
                      className="m3-btn m3-btn-outlined"
                      style={{ padding: "6px 12px", fontSize: 12 }}
                      onClick={() => handleWordAction(item.topicId, "relearn")}
                    >
                      <RotateCcw size={13} /> {t.wordbooks.actionRelearn}
                    </button>
                  </div>
                </div>
              ))}

              {filteredWordList.length > wordLimit && (
                <button
                  type="button"
                  className="m3-btn m3-btn-tonal"
                  style={{ alignSelf: "center", marginTop: 4 }}
                  onClick={() => setWordLimit((n) => n + 100)}
                >
                  加载更多（已显示 {wordLimit} / {filteredWordList.length}）
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
