import React, { useEffect, useMemo, useState } from "react";
import { BookMarked, Search, Check, Scissors, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import {
  tauriApi,
  type UserBookCategory,
  type UserBookBasicInfo,
  type WordListItem,
  type WordMedia,
} from "../services/tauriApi";
import { WheelPicker, type WheelOption } from "../components/WheelPicker";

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

  // Word list status
  const [wordItems, setWordItems] = useState<WordListItem[]>([]);
  const [wordMediaMap, setWordMediaMap] = useState<Record<number, WordMedia>>({});
  const [wordFilter, setWordFilter] = useState<"all" | "learned" | "unlearned" | "killed">("all");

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
    try {
      const list = await tauriApi.getWordListStatus(bookId);
      setWordItems(list);
      const batchIds = list.slice(0, 60).map((w) => w.topicId);
      if (batchIds.length > 0) {
        const media = await tauriApi.getMediaBatch(batchIds);
        const map: Record<number, WordMedia> = {};
        for (const m of media) map[m.topicId] = m;
        setWordMediaMap(map);
      }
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
    try {
      await tauriApi.selectBook(bookId, dCount, rCount, 0, grpCount);
      setActiveBookId(bookId);
      await refreshHomeData(bookId);
      setFeedback(t.wordbooks.planSaved);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleWordAction = async (topicId: number, action: "kill" | "unkill" | "relearn") => {
    if (!activeBookId) return;
    setError(null);
    try {
      if (action === "kill") await tauriApi.cutWords(activeBookId, [topicId]);
      if (action === "unkill") await tauriApi.cancelCutWords(activeBookId, [topicId]);
      if (action === "relearn") await tauriApi.relearnWords(activeBookId, [topicId]);
      await loadWordList(activeBookId);
    } catch (e) {
      setError(String(e));
    }
  };

  const currentBookInfo = activeBookId ? booksById[activeBookId] : null;
  const remainingWords = Math.max(
    0,
    (currentBookInfo?.totalWordsCount ?? 0) - (activePlan?.learnedWordsCount ?? 0)
  );
  const estDays = dailyCount > 0 ? Math.max(1, Math.ceil(remainingWords / dailyCount)) : 0;

  const filteredWordList = useMemo(() => {
    return wordItems
      .filter((w) => {
        if (wordFilter === "killed") return w.cut;
        if (wordFilter === "learned") return !w.cut && w.mastered > 0;
        if (wordFilter === "unlearned") return !w.cut && w.mastered === 0;
        return true;
      })
      .slice(0, 80);
  }, [wordItems, wordFilter]);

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
                  onClick={() => handleSelectBook(activeBookId, dailyCount, reviewCount, newGroups)}
                >
                  <Check size={16} /> {t.wordbooks.savePlan}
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
                ["all", t.wordbooks.filterAll],
                ["learned", t.wordbooks.filterLearned],
                ["unlearned", t.wordbooks.filterUnlearned],
                ["killed", t.wordbooks.filterKilled],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                className={`m3-chip ${wordFilter === f ? "selected" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => setWordFilter(f)}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="m3-card">{t.app.loading}</div>
          ) : filteredWordList.length === 0 ? (
            <div className="m3-card">{t.app.noData}</div>
          ) : (
            <div className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filteredWordList.map((item) => {
                const media = wordMediaMap[item.topicId];
                return (
                  <div
                    key={item.topicId}
                    className="flex-between flex-wrap"
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--md-radius-md)",
                      background: "var(--md-surface-container)",
                    }}
                  >
                    <div>
                      <strong>{media?.word ?? `Topic #${item.topicId}`}</strong>
                      {media?.wordMeanCn && (
                        <span style={{ marginLeft: 10, fontSize: 13, color: "var(--md-on-surface-variant)" }}>
                          {media.wordMeanCn}
                        </span>
                      )}
                      {item.cut && (
                        <span className="m3-chip m3-chip-warning" style={{ marginLeft: 8 }}>
                          {t.wordbooks.filterKilled}
                        </span>
                      )}
                    </div>
                    <div className="flex-row">
                      {item.cut ? (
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
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
