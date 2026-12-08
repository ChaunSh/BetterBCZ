import React from "react";
import { Home, BookOpen, Dumbbell, BarChart3, Settings } from "lucide-react";
import { useI18n } from "../i18n";
import { useAppStore, type NavTab } from "../stores/appStore";

interface NavigationShellProps {
  children: React.ReactNode;
}

export const NavigationShell: React.FC<NavigationShellProps> = ({ children }) => {
  const { t } = useI18n();
  const { activeTab, setActiveTab, profile, session } = useAppStore();

  const items: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: "home", label: t.nav.home, icon: <Home size={20} /> },
    { id: "wordbooks", label: t.nav.wordbooks, icon: <BookOpen size={20} /> },
    { id: "training", label: t.nav.training, icon: <Dumbbell size={20} /> },
    { id: "stats", label: t.nav.stats, icon: <BarChart3 size={20} /> },
    { id: "settings", label: t.nav.settings, icon: <Settings size={20} /> },
  ];

  return (
    <div className="app-shell">
      <aside className="nav-sidebar" aria-label="主导航">
        <div className="brand-header">
          <div className="brand-badge">BCZ</div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">{t.app.name}</div>
            <div className="brand-subtitle" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {profile?.nickname || session?.phoneMasked || t.app.tagline}
            </div>
          </div>
        </div>

        <nav className="nav-list">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeTab === item.id ? "active" : ""}`}
              onClick={() => setActiveTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--md-radius-md)",
            background: "var(--md-surface-container)",
            fontSize: 11,
            color: "var(--md-on-surface-variant)",
            lineHeight: 1.4,
          }}
        >
          {session?.gameMode ? t.home.syncModeRound : t.home.syncModeClassic}
        </div>
      </aside>

      <main className={`app-main ${activeTab === "home" ? "app-main--home" : ""}`}>{children}</main>

      <nav className="bottom-nav" aria-label="底部导航">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`bottom-nav-btn ${activeTab === item.id ? "active" : ""}`}
            onClick={() => setActiveTab(item.id)}
          >
            <span className="bottom-nav-pill">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
