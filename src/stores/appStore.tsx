import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  tauriApi,
  type AppSettings,
  type SelectBookPlanInfo,
  type SessionInfoDto,
  type StudyHomeV2,
  type UserBookBasicInfo,
  type UserEntitlementInfos,
  type UserProfile,
  type WinStreakStatus,
} from "../services/tauriApi";
import { applyThemeTokens } from "../theme/tokens";
import {
  mergeWithDefaultBindings,
  mergeWithDefaultGamepadBindings,
  type ShortcutMap,
} from "../input/inputMap";
import type { StudyMode } from "../core/study/sessionMachine";
import { formatWinStreakDate, shouldSubmitTodayWinStreak } from "../core/study/winStreak";
import { clearAllStudyCheckpoints } from "../core/study/sessionPersistence";

export type NavTab = "home" | "wordbooks" | "training" | "stats" | "settings";

export interface ActiveStudyLaunch {
  mode: StudyMode;
  bookId: number;
  customTopicIds?: number[];
  titleOverride?: string;
}

interface AppContextValue {
  booting: boolean;
  session: SessionInfoDto | null;
  profile: UserProfile | null;
  settings: AppSettings | null;
  shortcuts: ShortcutMap;
  gamepadShortcuts: ShortcutMap;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  activeBookId: number | null;
  setActiveBookId: (id: number) => void;
  selectedPlans: SelectBookPlanInfo[];
  booksById: Record<number, UserBookBasicInfo>;
  studyHome: StudyHomeV2 | null;
  winStreak: WinStreakStatus | null;
  setWinStreak: (next: WinStreakStatus | null) => void;
  entitlements: UserEntitlementInfos | null;
  homeError: string | null;
  loadingHome: boolean;
  activeStudy: ActiveStudyLaunch | null;
  launchStudy: (req: ActiveStudyLaunch) => void;
  closeStudy: (refreshAfter?: boolean) => void;
  refreshAfterLogin: (sessionInfo: SessionInfoDto) => Promise<void>;
  refreshHomeData: (overrideBookId?: number) => Promise<void>;
  updateSettings: (next: AppSettings) => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function todayYyyymmdd(): number {
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<SessionInfoDto | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [activeBookId, setActiveBookIdState] = useState<number | null>(null);
  const [selectedPlans, setSelectedPlans] = useState<SelectBookPlanInfo[]>([]);
  const [booksById, setBooksById] = useState<Record<number, UserBookBasicInfo>>({});
  const [studyHome, setStudyHome] = useState<StudyHomeV2 | null>(null);
  const [winStreak, setWinStreak] = useState<WinStreakStatus | null>(null);
  const [entitlements, setEntitlements] = useState<UserEntitlementInfos | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [loadingHome, setLoadingHome] = useState(false);
  const [activeStudy, setActiveStudy] = useState<ActiveStudyLaunch | null>(null);

  const shortcuts = mergeWithDefaultBindings(settings?.shortcuts);
  const gamepadShortcuts = mergeWithDefaultGamepadBindings(settings?.gamepadShortcuts);

  useEffect(() => {
    if (!settings) return;
    applyThemeTokens(settings.themeMode, settings.windowsAccent);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq || settings.themeMode !== "system") return;
    const onChange = () => applyThemeTokens(settings.themeMode, settings.windowsAccent);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings]);

  const refreshHomeData = useCallback(
    async (overrideBookId?: number) => {
      setLoadingHome(true);
      setHomeError(null);
      try {
        const [plans, bundle, catalog, streak, ent, gameHome, gameHomeV2] = await Promise.all([
          tauriApi.getSelectedPlans().catch(() => [] as SelectBookPlanInfo[]),
          tauriApi.getPlansBundle().catch(() => ({ activeBookIds: [], activeUpdatedAt: 0 })),
          tauriApi.getBooksCatalog().catch(() => ({ booksInfo: [], categoriesInfo: [] })),
          tauriApi.getWinStreak(todayYyyymmdd()).catch(() => null),
          tauriApi.getEntitlements().catch(() => null),
          tauriApi.gameGetHome().catch(() => null),
          tauriApi.gameGetHomeV2().catch(() => null),
        ]);

        const map: Record<number, UserBookBasicInfo> = {};
        for (const b of catalog.booksInfo) {
          map[b.id] = b;
        }
        setBooksById(map);

        // Merge authoritative GameApiService plan counts (`targetRound` / `groupPlan`) into selectedPlans
        // so Round-Mode accounts immediately reflect updates from `select_game_book` everywhere.
        const gamePlanMap = new Map(
          (gameHomeV2?.plans ?? []).map((gp) => [gp.bookId, gp])
        );
        const mergedPlans: SelectBookPlanInfo[] = plans.map((p) => {
          const gp = gamePlanMap.get(p.bookId);
          const gameBookMatch = gameHome && gameHome.book.bookId === p.bookId ? gameHome : null;
          const wordsPerRound =
            (gp && gp.countPerRound >= 5 ? gp.countPerRound : 0) ||
            (p.countPerRound >= 5 ? p.countPerRound : 10);
          const gameDaily =
            (gp && gp.targetRound > 0 ? gp.targetRound * wordsPerRound : 0) ||
            (gameBookMatch && gameBookMatch.learnInfo.groupPlan > 0
              ? gameBookMatch.learnInfo.groupPlan * wordsPerRound
              : 0);
          return {
            ...p,
            countPerRound: wordsPerRound,
            dailyPlanCount: gameDaily > 0 ? gameDaily : p.dailyPlanCount,
            bookGroup: gp && gp.targetRound > 0 ? gp.targetRound : p.bookGroup,
          };
        });
        setSelectedPlans(mergedPlans);
        setWinStreak(streak);
        setEntitlements(ent);

        const resolvedBookId =
          overrideBookId ??
          activeBookId ??
          gameHomeV2?.activeBookIds?.[0] ??
          (gameHome?.book.bookId ? gameHome.book.bookId : undefined) ??
          bundle.activeBookIds[0] ??
          mergedPlans[0]?.bookId ??
          null;

        if (resolvedBookId) {
          setActiveBookIdState(resolvedBookId);
          const classicHome = await tauriApi.getStudyHomeV2(resolvedBookId).catch(() => null);
          const planForBook = mergedPlans.find((p) => p.bookId === resolvedBookId);
          const bookInfo = map[resolvedBookId];
          const gameBookMatches = gameHome && gameHome.book.bookId === resolvedBookId ? gameHome : null;
          const gamePlanEntry = gameHomeV2?.plans.find((p) => p.bookId === resolvedBookId);

          let learned = Math.max(
            classicHome?.progress.learned ?? 0,
            gameBookMatches?.book.learned ?? 0,
            planForBook?.learnedWordsCount ?? 0
          );
          let mastered = Math.max(
            classicHome?.progress.mastered ?? 0,
            gameBookMatches?.book.mastered ?? 0,
            planForBook?.mastered ?? 0
          );
          let total =
            gameBookMatches?.book.totalCount ||
            classicHome?.progress.total ||
            bookInfo?.totalWordsCount ||
            0;

          // If both home summary endpoints still report 0 learned (common on round-mode accounts),
          // derive exact real counts from cloud study records (`game_get_study_record` / `get_learned_words`).
          if (learned === 0 && mastered === 0) {
            const [gameRecs, classicRecs] = await Promise.all([
              tauriApi.gameGetStudyRecord(resolvedBookId).catch(() => null),
              tauriApi.getLearnedWords(resolvedBookId).catch(() => []),
            ]);
            if (gameRecs && gameRecs.studyRecords.length > 0) {
              learned = gameRecs.studyRecords.filter((r) => r.attemptTimes > 0 || r.stage > 0 || r.isKilled).length;
              mastered = gameRecs.studyRecords.filter((r) => r.isKilled || r.stage >= 3).length;
            } else if (classicRecs.length > 0) {
              learned = classicRecs.filter((r) => r.score !== -1024).length;
              mastered = classicRecs.filter((r) => r.score === -1 || r.score >= 4).length;
            }
          }

          if (total === 0 && learned > 0) {
            total = learned;
          }

          const wordsPerRound =
            (gamePlanEntry && gamePlanEntry.countPerRound >= 5 ? gamePlanEntry.countPerRound : 0) ||
            (planForBook && planForBook.countPerRound >= 5 ? planForBook.countPerRound : 10);
          const gameDailyPlan =
            (gamePlanEntry && gamePlanEntry.targetRound > 0
              ? gamePlanEntry.targetRound * wordsPerRound
              : 0) ||
            (gameBookMatches && gameBookMatches.learnInfo.groupPlan > 0
              ? gameBookMatches.learnInfo.groupPlan * wordsPerRound
              : 0);

          const todayLearned = Math.max(
            classicHome?.today.learned ?? 0,
            gameBookMatches?.learnInfo.learned ?? 0,
            gamePlanEntry ? gamePlanEntry.finishRound * wordsPerRound : 0
          );
          const todayLearningPlan =
            gameDailyPlan ||
            planForBook?.dailyPlanCount ||
            classicHome?.today.learningPlan ||
            0;
          const todayReviewed = Math.max(
            classicHome?.today.reviewed ?? 0,
            gameBookMatches?.learnInfo.reviewed ?? 0
          );
          const todayReviewPlan =
            planForBook?.reviewPlanCount || classicHome?.today.reviewPlan || 0;

          const finished =
            Boolean(classicHome?.today.finished) ||
            (todayLearningPlan > 0 && todayLearned >= todayLearningPlan);

          const mergedHome: StudyHomeV2 = {
            bookStatus: classicHome?.bookStatus ?? gameBookMatches?.book.status ?? 0,
            progress: { mastered, learned, total },
            today: {
              learned: todayLearned,
              learningPlan: todayLearningPlan,
              reviewed: todayReviewed,
              reviewPlan: todayReviewPlan,
              finished,
              bookFinished: Boolean(classicHome?.today.bookFinished) || (total > 0 && learned >= total),
              learningFinishedToday:
                Boolean(classicHome?.today.learningFinishedToday) || finished,
              learningFinished:
                Boolean(classicHome?.today.learningFinished) || (total > 0 && learned >= total),
            },
          };
          setStudyHome(mergedHome);

          // Mirror official WinningStreakImpl.a(): if today's studied count already meets
          // the official 5-word threshold (or daily plan finished) and today's win streak
          // hasn't been uploaded yet, submit `submit_win_streak_records` and refresh status.
          const todayInt = formatWinStreakDate();
          const todayStudiedTotal =
            mergedHome.today.learned +
            mergedHome.today.reviewed +
            (mergedHome.today.finished ? 5 : 0);
          if (shouldSubmitTodayWinStreak(todayStudiedTotal, streak, todayInt)) {
            tauriApi
              .submitWinStreak(todayInt, [todayInt])
              .then((updated) => setWinStreak(updated))
              .catch(() => {});
          }
        } else {
          setStudyHome(null);
        }
      } catch (e) {
        setHomeError(String(e));
      } finally {
        setLoadingHome(false);
      }
    },
    [activeBookId]
  );

  const refreshAfterLogin = useCallback(
    async (sess: SessionInfoDto) => {
      setSession(sess);
      if (sess.loggedIn) {
        tauriApi.getProfile().then(setProfile).catch(() => {});
        await refreshHomeData();
      }
    },
    [refreshHomeData]
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [loadedSettings, loadedSession] = await Promise.all([
          tauriApi.getSettings(),
          tauriApi.getSession(),
        ]);
        if (!alive) return;
        setSettings(loadedSettings);
        applyThemeTokens(loadedSettings.themeMode, loadedSettings.windowsAccent);
        setSession(loadedSession);

        if (loadedSession.loggedIn) {
          tauriApi.checkToken().catch(() => {});
          tauriApi.getProfile().then((p) => alive && setProfile(p)).catch(() => {});
          await refreshHomeData();
        }
      } catch (e) {
        if (alive) setHomeError(String(e));
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const setActiveBookId = useCallback(
    (id: number) => {
      setActiveBookIdState(id);
      refreshHomeData(id);
    },
    [refreshHomeData]
  );

  const updateSettings = useCallback(async (next: AppSettings) => {
    const saved = await tauriApi.saveSettings(next);
    setSettings(saved);
  }, []);

  const logout = useCallback(async () => {
    await tauriApi.logout();
    clearAllStudyCheckpoints();
    setSession((prev) =>
      prev
        ? { ...prev, loggedIn: false, uniqueId: null, phoneMasked: null }
        : { loggedIn: false, uniqueId: null, phoneMasked: null, gameMode: 0, platform: "windows" }
    );
    setProfile(null);
    setStudyHome(null);
    setSelectedPlans([]);
    setActiveStudy(null);
    setActiveTab("home");
  }, []);

  const launchStudy = useCallback((req: ActiveStudyLaunch) => {
    setActiveStudy(req);
  }, []);

  const closeStudy = useCallback(
    (refreshAfter = true) => {
      setActiveStudy(null);
      if (refreshAfter) {
        refreshHomeData();
      }
    },
    [refreshHomeData]
  );

  return (
    <AppContext.Provider
      value={{
        booting,
        session,
        profile,
        settings,
        shortcuts,
        gamepadShortcuts,
        activeTab,
        setActiveTab,
        activeBookId,
        setActiveBookId,
        selectedPlans,
        booksById,
        studyHome,
        winStreak,
        setWinStreak,
        entitlements,
        homeError,
        loadingHome,
        activeStudy,
        launchStudy,
        closeStudy,
        refreshAfterLogin,
        refreshHomeData,
        updateSettings,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppStore must be used within AppProvider");
  return ctx;
}
