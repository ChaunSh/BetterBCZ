import React from "react";
import { AppProvider, useAppStore } from "./stores/appStore";
import { NavigationShell } from "./components/NavigationShell";
import { LoginPage } from "./pages/LoginPage";
import { HomePage } from "./pages/HomePage";
import { WordbooksPage } from "./pages/WordbooksPage";
import { TrainingPage } from "./pages/TrainingPage";
import { StatsPage } from "./pages/StatsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StudySessionPage } from "./pages/StudySessionPage";
import { useI18n } from "./i18n";

const RootRouter: React.FC = () => {
  const { t } = useI18n();
  const { booting, session, activeTab, activeStudy } = useAppStore();

  if (booting) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--md-surface)",
          color: "var(--md-on-surface-variant)",
        }}
      >
        {t.app.loading}
      </div>
    );
  }

  if (!session?.loggedIn) {
    return <LoginPage />;
  }

  return (
    <>
      <NavigationShell>
        {activeTab === "home" && <HomePage />}
        {activeTab === "wordbooks" && <WordbooksPage />}
        {activeTab === "training" && <TrainingPage />}
        {activeTab === "stats" && <StatsPage />}
        {activeTab === "settings" && <SettingsPage />}
      </NavigationShell>

      {activeStudy && <StudySessionPage launch={activeStudy} />}
    </>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <RootRouter />
  </AppProvider>
);

export default App;
