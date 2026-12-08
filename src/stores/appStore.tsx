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
import { mergeWithDefaultBindings, type ShortcutMap } from "../input/inputMap";
import type { StudyMode } from "../core/study/sessionMachine";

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
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  activeBookId: number | null;
  setActiveBookId: (id: number) => void;
  selectedPlans: SelectBookPlanInfo[];
  booksById: Record<number, UserBookBasicInfo>;
  studyHome: StudyHomeV2 | null;
  winStreak: WinStreakStatus | null;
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
        const [plans, bundle, catalog, streak, ent] = await Promise.all([
          tauriApi.getSelectedPlans().catch(() => [] as SelectBookPlanInfo[]),
          tauriApi.getPlansBundle().catch(() => ({ activeBookIds: [], activeUpdatedAt: 0 })),
          tauriApi.getBooksCatalog().catch(() => ({ booksInfo: [], categoriesInfo: [] })),
          tauriApi.getWinStreak(todayYyyymmdd()).catch(() => null),
          tauriApi.getEntitlements().catch(() => null),
        ]);

        const map: Record<number, UserBookBasicInfo> = {};
        for (const b of catalog.booksInfo) {
          map[b.id] = b;
        }
        setBooksById(map);
        setSelectedPlans(plans);
        setWinStreak(streak);
        setEntitlements(ent);

        const resolvedBookId =
          overrideBookId ??
          activeBookId ??
          bundle.activeBookIds[0] ??
          plans[0]?.bookId ??
          null;

        if (resolvedBookId) {
          setActiveBookIdState(resolvedBookId);
          const home = await tauriApi.getStudyHomeV2(resolvedBookId);
          setStudyHome(home);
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
        activeTab,
        setActiveTab,
        activeBookId,
        setActiveBookId,
        selectedPlans,
        booksById,
        studyHome,
        winStreak,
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
