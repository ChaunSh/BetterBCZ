import React, { useEffect, useState } from "react";
import {
  Bell,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Gamepad2,
  Github,
  Info,
  KeyRound,
  Keyboard,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Trash2,
  Volume2,
} from "lucide-react";
import { studySfx } from "../core/audio/studySfx";
import { useI18n } from "../i18n";
import { useAppStore } from "../stores/appStore";
import {
  tauriApi,
  type DeviceFlowStart,
  type GithubAuthSummary,
  type GithubReleaseAsset,
  type GithubReleaseInfo,
  type LogEntry,
  type ReleaseDownloadProgress,
  type ReleaseDownloadResult,
  type ReminderPlatformStatus,
} from "../services/tauriApi";
import {
  WINDOWS_ACCENT_PRESETS,
  type ThemeMode,
  type WindowsAccentId,
} from "../theme/tokens";
import {
  ALL_SEMANTIC_ACTIONS,
  DEFAULT_GAMEPAD_BINDINGS,
  DEFAULT_KEYBOARD_BINDINGS,
  formatGamepadButtonLabel,
  normalizeKeyCombo,
  updateShortcutBinding,
  type SemanticAction,
} from "../input/inputMap";
import { gamepadEngine, type GamepadConnectionSnapshot } from "../input/gamepadEngine";

export const SettingsPage: React.FC = () => {
  const { t, fmt } = useI18n();
  const { session, profile, settings, shortcuts, gamepadShortcuts, updateSettings, logout } = useAppStore();

  const isAndroid = session?.platform === "android";

  // Keyboard & Gamepad shortcut recorder state (works on BOTH Windows & Android!)
  const [recordingAction, setRecordingAction] = useState<SemanticAction | null>(null);
  const [shortcutConflict, setShortcutConflict] = useState<string | null>(null);
  const [recordingGamepadAction, setRecordingGamepadAction] = useState<SemanticAction | null>(null);
  const [gamepadConflict, setGamepadConflict] = useState<string | null>(null);
  const [gamepadStatus, setGamepadStatus] = useState<GamepadConnectionSnapshot>(() =>
    gamepadEngine.getStatus()
  );

  // Android reminder state
  const [reminderStatus, setReminderStatus] = useState<ReminderPlatformStatus | null>(null);
  const [reminderMsg, setReminderMsg] = useState<string | null>(null);

  // GitHub Release manual module state (PART 12)
  const [repoUrlInput, setRepoUrlInput] = useState(settings?.githubRepoUrl ?? "");
  const [clientIdInput, setClientIdInput] = useState(settings?.githubClientId ?? "");
  const [ghAuth, setGhAuth] = useState<GithubAuthSummary | null>(null);
  const [deviceFlow, setDeviceFlow] = useState<DeviceFlowStart | null>(null);
  const [ghMsg, setGhMsg] = useState<string | null>(null);
  const [ghError, setGhError] = useState<string | null>(null);
  const [releases, setReleases] = useState<GithubReleaseInfo[]>([]);
  const [fetchingReleases, setFetchingReleases] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ReleaseDownloadProgress | null>(null);
  const [downloadResult, setDownloadResult] = useState<ReleaseDownloadResult | null>(null);

  // Local redacted logs
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [copiedLogs, setCopiedLogs] = useState(false);

  useEffect(() => {
    if (settings) {
      setRepoUrlInput(settings.githubRepoUrl);
      setClientIdInput(settings.githubClientId);
    }
  }, [settings?.githubRepoUrl, settings?.githubClientId]);

  useEffect(() => {
    tauriApi.getReminderStatus().then(setReminderStatus).catch(() => {});
    tauriApi.githubGetAuthStatus().then(setGhAuth).catch(() => {});
    tauriApi.getLogs().then(setLogs).catch(() => {});

    let unlisten: (() => void) | null = null;
    tauriApi
      .onGithubDownloadProgress((p) => setDownloadProgress(p))
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  // Live shortcut capture listener
  useEffect(() => {
    if (!recordingAction || !settings) return;
    const onKeyDown = async (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === "Escape") {
        setRecordingAction(null);
        return;
      }
      const combo = normalizeKeyCombo(ev);
      if (!combo) return;
      const { next, conflict } = updateShortcutBinding(shortcuts, recordingAction, combo);
      if (conflict.hasConflict && conflict.conflictingAction) {
        setShortcutConflict(
          fmt(t.settings.conflictWarning, {
            key: combo,
            action: t.actions[conflict.conflictingAction],
          })
        );
        return;
      }
      setShortcutConflict(null);
      setRecordingAction(null);
      await updateSettings({ ...settings, shortcuts: next });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingAction, settings, shortcuts, updateSettings, fmt, t]);

  // Live gamepad connection status & button recorder (XInput on Windows + W3C Gamepad on Android/Windows)
  useEffect(() => {
    return gamepadEngine.subscribeStatus(setGamepadStatus);
  }, []);

  useEffect(() => {
    if (!recordingGamepadAction || !settings) return;
    return gamepadEngine.subscribeButton((buttonCode) => {
      const { next, conflict } = updateShortcutBinding(
        gamepadShortcuts,
        recordingGamepadAction,
        buttonCode
      );
      if (conflict.hasConflict && conflict.conflictingAction) {
        setGamepadConflict(
          fmt(t.settings.conflictWarning, {
            key: formatGamepadButtonLabel(buttonCode),
            action: t.actions[conflict.conflictingAction],
          })
        );
        return;
      }
      setGamepadConflict(null);
      setRecordingGamepadAction(null);
      updateSettings({ ...settings, gamepadShortcuts: next });
    });
  }, [recordingGamepadAction, settings, gamepadShortcuts, updateSettings, fmt, t]);

  if (!settings) return null;

  const handleClearShortcut = async (action: SemanticAction) => {
    const next = { ...shortcuts, [action]: "" };
    setShortcutConflict(null);
    await updateSettings({ ...settings, shortcuts: next });
  };

  const handleResetShortcuts = async () => {
    setShortcutConflict(null);
    await updateSettings({ ...settings, shortcuts: { ...DEFAULT_KEYBOARD_BINDINGS } });
  };

  const handleClearGamepadShortcut = async (action: SemanticAction) => {
    const next = { ...gamepadShortcuts, [action]: "" };
    setGamepadConflict(null);
    await updateSettings({ ...settings, gamepadShortcuts: next });
  };

  const handleResetGamepadShortcuts = async () => {
    setGamepadConflict(null);
    await updateSettings({ ...settings, gamepadShortcuts: { ...DEFAULT_GAMEPAD_BINDINGS } });
  };

  const handleToggleReminder = async (enabled: boolean, hour?: number, minute?: number) => {
    setReminderMsg(null);
    try {
      const next = {
        ...settings.reminder,
        enabled,
        hour: hour ?? settings.reminder.hour,
        minute: minute ?? settings.reminder.minute,
      };
      const st = await tauriApi.updateReminder(next);
      setReminderStatus(st);
      setReminderMsg(st.note);
    } catch (e) {
      setReminderMsg(String(e));
    }
  };

  const saveGithubInputs = async () => {
    await updateSettings({
      ...settings,
      githubRepoUrl: repoUrlInput.trim(),
      githubClientId: clientIdInput.trim(),
    });
  };

  const handleFetchReleases = async () => {
    setGhError(null);
    setGhMsg(null);
    setFetchingReleases(true);
    try {
      await saveGithubInputs();
      const list = await tauriApi.githubFetchReleases(repoUrlInput.trim(), clientIdInput.trim());
      setReleases(list);
      if (list.length === 0) setGhMsg("该仓库暂无 Release。");
    } catch (e) {
      setGhError(String(e));
    } finally {
      setFetchingReleases(false);
    }
  };

  const handleStartDeviceFlow = async () => {
    setGhError(null);
    setGhMsg(null);
    try {
      await saveGithubInputs();
      const started = await tauriApi.githubStartDeviceFlow(clientIdInput.trim());
      setDeviceFlow(started);
      tauriApi.openPathOrUrl(started.verificationUri).catch(() => {});
    } catch (e) {
      setGhError(String(e));
    }
  };

  const handlePollDeviceFlow = async () => {
    if (!deviceFlow) return;
    setGhError(null);
    try {
      const poll = await tauriApi.githubPollDeviceFlow(clientIdInput.trim(), deviceFlow.deviceCode);
      setGhMsg(poll.message);
      if (poll.status === "authorized") {
        setDeviceFlow(null);
        const st = await tauriApi.githubGetAuthStatus();
        setGhAuth(st);
      }
    } catch (e) {
      setGhError(String(e));
    }
  };

  const handleRevokeGithub = async () => {
    await tauriApi.githubRevokeAuth();
    setGhAuth(await tauriApi.githubGetAuthStatus());
    setGhMsg("已撤销本机 GitHub 授权。");
  };

  const handleDownloadAsset = async (asset: GithubReleaseAsset) => {
    setGhError(null);
    setDownloadResult(null);
    setDownloadProgress({ assetName: asset.name, downloaded: 0, total: asset.size });
    try {
      const res = await tauriApi.githubDownloadAsset(asset, clientIdInput.trim());
      setDownloadResult(res);
    } catch (e) {
      setGhError(String(e));
    } finally {
      setDownloadProgress(null);
    }
  };

  const handleCopyLogs = async () => {
    const text = await tauriApi.exportLogsText();
    await navigator.clipboard?.writeText(text);
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1800);
  };

  return (
    <div className="page-container">
      <div>
        <h1 className="page-title">{t.settings.title}</h1>
        <p className="page-subtitle">{t.settings.subtitle}</p>
      </div>

      {/* Account & Security */}
      <section className="m3-card">
        <h2 className="section-title">
          <ShieldCheck size={18} /> {t.settings.sectionAccount}
        </h2>
        <div className="flex-between flex-wrap">
          <div>
            <strong>{profile?.nickname || session?.phoneMasked || "--"}</strong>
            <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginTop: 4 }}>
              UID：{session?.uniqueId ?? "--"} · {session?.phoneMasked ?? "--"}
            </div>
          </div>
          <button
            type="button"
            className="m3-btn m3-btn-danger"
            onClick={() => {
              if (window.confirm(t.settings.logoutConfirm)) {
                logout();
              }
            }}
          >
            <LogOut size={16} /> {t.settings.logout}
          </button>
        </div>
      </section>

      {/* Study Audio & Interaction Settings (#6 & #7) */}
      <section className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          <Volume2 size={18} /> 学习音效与交互
        </h2>

        <label style={{ display: "block" }}>
          <div className="flex-between" style={{ fontSize: 13, marginBottom: 6 }}>
            <span>英文发音音量（单词与例句）</span>
            <strong>{settings.voiceVolume ?? 100}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.voiceVolume ?? 100}
            onChange={(e) =>
              updateSettings({ ...settings, voiceVolume: Number(e.target.value) })
            }
            style={{ width: "100%" }}
          />
        </label>

        <label style={{ display: "block" }}>
          <div className="flex-between" style={{ fontSize: 13, marginBottom: 6 }}>
            <span>答题提示音音量</span>
            <div className="flex-row" style={{ gap: 8 }}>
              <strong>{settings.sfxVolume ?? 80}%</strong>
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={(ev) => {
                  ev.preventDefault();
                  studySfx.setEnabled(true);
                  studySfx.setVolume((settings.sfxVolume ?? 80) / 100);
                  studySfx.playCorrect(1);
                }}
              >
                试听
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.sfxVolume ?? 80}
            onChange={(e) => {
              const v = Number(e.target.value);
              studySfx.setVolume(v / 100);
              updateSettings({ ...settings, sfxVolume: v });
            }}
            style={{ width: "100%" }}
          />
        </label>

        <label className="flex-between" style={{ cursor: "pointer", paddingTop: 4 }}>
          <div className="flex-row" style={{ gap: 10 }}>
            <Scissors size={16} style={{ color: "var(--md-primary)", flexShrink: 0 }} />
            <div>
              <strong>斩掉单词前二次确认</strong>
              <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)", marginTop: 2 }}>
                关闭后，在学习页点击“斩”或按快捷键将直接斩掉该词，不再弹出确认窗口
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            style={{ width: 18, height: 18, accentColor: "var(--md-primary)" }}
            checked={settings.confirmBeforeKill ?? true}
            onChange={(e) =>
              updateSettings({ ...settings, confirmBeforeKill: e.target.checked })
            }
          />
        </label>
      </section>

      {/* Theme & Material 3 Expressive Appearance */}
      <section className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          <Palette size={18} /> {t.settings.sectionAppearance}
        </h2>

        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>{t.settings.themeMode}</div>
          <div className="flex-row flex-wrap">
            {(
              [
                ["system", t.settings.themeSystem],
                ["light", t.settings.themeLight],
                ["dark", t.settings.themeDark],
              ] as Array<[ThemeMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`m3-chip ${settings.themeMode === mode ? "selected" : ""}`}
                style={{ cursor: "pointer", padding: "8px 16px" }}
                onClick={() => updateSettings({ ...settings, themeMode: mode })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {!isAndroid ? (
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
              {t.settings.windowsAccent}
            </div>
            <div className="flex-row flex-wrap">
              {(Object.keys(WINDOWS_ACCENT_PRESETS) as WindowsAccentId[]).map((id) => {
                const preset = WINDOWS_ACCENT_PRESETS[id];
                const active = settings.windowsAccent === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`m3-chip ${active ? "selected" : ""}`}
                    style={{ cursor: "pointer", padding: "8px 14px" }}
                    onClick={() => updateSettings({ ...settings, windowsAccent: id })}
                  >
                    <span
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: "50%",
                        background: preset.swatch,
                        display: "inline-block",
                      }}
                    />
                    {t.settings.accents[id]}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <label className="flex-between">
            <div>
              <strong>{t.settings.androidDynamic}</strong>
              <div style={{ fontSize: 12, color: "var(--md-on-surface-variant)" }}>
                {t.settings.androidDynamicDesc}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.androidDynamicColor}
              onChange={(e) => updateSettings({ ...settings, androidDynamicColor: e.target.checked })}
            />
          </label>
        )}
      </section>

      {/* Keyboard & Gamepad (XInput + Standard) Shortcuts — Supported on BOTH Windows & Android */}
      <section className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="flex-between flex-wrap">
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>
              <Keyboard size={18} /> {t.settings.sectionShortcuts}（Windows / 安卓通用）
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--md-on-surface-variant)" }}>
              同时支持 Windows 与安卓外接/蓝牙键盘，点击对应动作即可重新录制按键。
            </p>
          </div>
          <button type="button" className="m3-btn m3-btn-outlined" onClick={handleResetShortcuts}>
            <RotateCcw size={14} /> {t.settings.resetAllShortcuts}
          </button>
        </div>

        {shortcutConflict && <div className="m3-banner m3-banner-error">{shortcutConflict}</div>}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 10,
          }}
        >
          {ALL_SEMANTIC_ACTIONS.map((action) => {
            const isRecording = recordingAction === action;
            return (
              <div
                key={action}
                className="flex-between"
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--md-radius-md)",
                  background: "var(--md-surface-container)",
                }}
              >
                <span style={{ fontSize: 13 }}>{t.actions[action]}</span>
                <div className="flex-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`m3-btn ${isRecording ? "m3-btn-filled" : "m3-btn-tonal"}`}
                    style={{ padding: "5px 12px", fontSize: 12 }}
                    onClick={() => {
                      setRecordingGamepadAction(null);
                      setRecordingAction(isRecording ? null : action);
                    }}
                  >
                    {isRecording ? t.settings.pressKeyHint : shortcuts[action] || "未绑定"}
                  </button>
                  {shortcuts[action] && (
                    <button
                      type="button"
                      className="m3-btn m3-btn-outlined"
                      style={{ padding: "5px 8px" }}
                      title={t.settings.clearBinding}
                      onClick={() => handleClearShortcut(action)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--md-outline-variant)", margin: "4px 0" }} />

        <div className="flex-between flex-wrap">
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>
              <Gamepad2 size={18} /> 手柄快捷键（支持 XInput / 蓝牙与 USB 标准手柄）
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--md-on-surface-variant)" }}>
              Windows 原生支持 XInput 与标准手柄，安卓原生支持蓝牙 / USB 手柄，点击按钮后按下手柄键即可绑定。
            </p>
          </div>
          <div className="flex-row flex-wrap" style={{ gap: 8 }}>
            <span
              className={`m3-chip ${gamepadStatus.connectedCount > 0 ? "m3-chip-success" : ""}`}
              style={{ padding: "5px 12px" }}
            >
              <Gamepad2 size={13} />
              {gamepadStatus.connectedCount > 0
                ? `已连接：${gamepadStatus.controllerName}`
                : "未检测到手柄"}
            </span>
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={handleResetGamepadShortcuts}
            >
              <RotateCcw size={14} /> 恢复默认手柄映射
            </button>
          </div>
        </div>

        {gamepadConflict && <div className="m3-banner m3-banner-error">{gamepadConflict}</div>}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 10,
          }}
        >
          {ALL_SEMANTIC_ACTIONS.map((action) => {
            const isRecording = recordingGamepadAction === action;
            const boundCode = gamepadShortcuts[action];
            return (
              <div
                key={`gp-${action}`}
                className="flex-between"
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--md-radius-md)",
                  background: "var(--md-surface-container)",
                }}
              >
                <span style={{ fontSize: 13 }}>{t.actions[action]}</span>
                <div className="flex-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`m3-btn ${isRecording ? "m3-btn-filled" : "m3-btn-tonal"}`}
                    style={{ padding: "5px 12px", fontSize: 12 }}
                    onClick={() => {
                      setRecordingAction(null);
                      setRecordingGamepadAction(isRecording ? null : action);
                    }}
                  >
                    {isRecording
                      ? "请按手柄按键…"
                      : boundCode
                        ? formatGamepadButtonLabel(boundCode)
                        : "未绑定"}
                  </button>
                  {boundCode && (
                    <button
                      type="button"
                      className="m3-btn m3-btn-outlined"
                      style={{ padding: "5px 8px" }}
                      title={t.settings.clearBinding}
                      onClick={() => handleClearGamepadShortcut(action)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily Study Reminder (Android-only per PART 11) */}
      <section className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          <Bell size={18} /> {t.settings.sectionReminder}
        </h2>

        {reminderStatus?.supported ? (
          <>
            <label className="flex-between">
              <span>{t.settings.reminderEnable}</span>
              <input
                type="checkbox"
                checked={settings.reminder.enabled}
                onChange={(e) => handleToggleReminder(e.target.checked)}
              />
            </label>
            <div className="flex-row">
              <span>{t.settings.reminderTime}：</span>
              <input
                type="time"
                className="m3-input"
                style={{ width: "auto" }}
                value={`${String(settings.reminder.hour).padStart(2, "0")}:${String(
                  settings.reminder.minute
                ).padStart(2, "0")}`}
                onChange={(e) => {
                  const [hh, mm] = e.target.value.split(":").map(Number);
                  if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
                    handleToggleReminder(settings.reminder.enabled, hh, mm);
                  }
                }}
              />
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)" }}>
              {t.settings.reminderAndroidNote}
            </p>
            {reminderMsg && <div className="m3-banner m3-banner-info">{reminderMsg}</div>}
          </>
        ) : (
          <div className="m3-banner m3-banner-info">{t.settings.reminderWindowsNotice}</div>
        )}
      </section>

      {/* Manual GitHub Release Checker & Downloader (PART 12) */}
      <section className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          <Github size={18} /> {t.settings.sectionGithub}
        </h2>
        <p style={{ margin: 0, fontSize: 12, color: "var(--md-on-surface-variant)" }}>
          {t.settings.githubNoAutoUpdate}
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{t.settings.githubRepoLabel}</span>
            <input
              className="m3-input"
              placeholder={t.settings.githubRepoPlaceholder}
              value={repoUrlInput}
              onChange={(e) => setRepoUrlInput(e.target.value)}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{t.settings.githubClientIdLabel}</span>
            <input
              className="m3-input"
              placeholder={t.settings.githubClientIdPlaceholder}
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
            />
          </label>
        </div>

        <div className="flex-row flex-wrap">
          <button
            type="button"
            className="m3-btn m3-btn-filled"
            disabled={fetchingReleases || !repoUrlInput.trim()}
            onClick={handleFetchReleases}
          >
            <RefreshCw size={15} /> {t.settings.githubManualRefresh}
          </button>

          {ghAuth?.authenticated ? (
            <button type="button" className="m3-btn m3-btn-danger" onClick={handleRevokeGithub}>
              {t.settings.githubRevokeAuth}
            </button>
          ) : (
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              disabled={!clientIdInput.trim()}
              onClick={handleStartDeviceFlow}
            >
              <KeyRound size={15} /> {t.settings.githubStartAuth}
            </button>
          )}

          <span className={`m3-chip ${ghAuth?.authenticated ? "m3-chip-success" : ""}`}>
            {ghAuth?.authenticated ? t.settings.githubAuthOk : t.settings.githubAuthNone}
          </span>
        </div>

        {deviceFlow && (
          <div className="m3-banner m3-banner-info" style={{ flexDirection: "column", gap: 10 }}>
            <div>{t.settings.githubDeviceCodeHint}</div>
            <div className="flex-row flex-wrap">
              <code className="kbd-badge" style={{ fontSize: 18, padding: "6px 14px" }}>
                {deviceFlow.userCode}
              </code>
              <button
                type="button"
                className="m3-btn m3-btn-outlined"
                onClick={() => tauriApi.openPathOrUrl(deviceFlow.verificationUri)}
              >
                {deviceFlow.verificationUri} <ExternalLink size={14} />
              </button>
              <button type="button" className="m3-btn m3-btn-filled" onClick={handlePollDeviceFlow}>
                {t.settings.githubPollBtn}
              </button>
            </div>
          </div>
        )}

        {ghMsg && <div className="m3-banner m3-banner-info">{ghMsg}</div>}
        {ghError && <div className="m3-banner m3-banner-error">{ghError}</div>}

        {downloadProgress && (
          <div className="m3-banner m3-banner-info">
            正在下载 {downloadProgress.assetName}：{Math.round(downloadProgress.downloaded / 1024)} KB /{" "}
            {Math.round(downloadProgress.total / 1024)} KB
          </div>
        )}

        {downloadResult && (
          <div
            className={`m3-banner ${
              downloadResult.sha256Verified === false ? "m3-banner-error" : "m3-banner-success"
            }`}
            style={{ flexDirection: "column", gap: 8 }}
          >
            <div>已保存至：{downloadResult.savedPath}</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, wordBreak: "break-all" }}>
              SHA-256：{downloadResult.computedSha256}
            </div>
            <div>
              {downloadResult.sha256Verified === true
                ? t.settings.githubShaOk
                : downloadResult.sha256Verified === false
                  ? t.settings.githubShaFail
                  : t.settings.githubShaNone}
            </div>
            {downloadResult.sha256Verified !== false && (
              <button
                type="button"
                className="m3-btn m3-btn-filled"
                style={{ alignSelf: "flex-start" }}
                onClick={() => tauriApi.openPathOrUrl(downloadResult.savedPath)}
              >
                {t.settings.githubOpenDownloaded}
              </button>
            )}
          </div>
        )}

        {releases.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {releases.map((rel) => (
              <div
                key={rel.tagName}
                style={{
                  padding: 14,
                  borderRadius: "var(--md-radius-md)",
                  background: "var(--md-surface-container)",
                }}
              >
                <div className="flex-between flex-wrap">
                  <strong>
                    {rel.name || rel.tagName} ({rel.tagName})
                  </strong>
                  <span style={{ fontSize: 12, color: "var(--md-on-surface-variant)" }}>
                    {rel.publishedAt.slice(0, 10)}
                  </span>
                </div>
                {rel.body && (
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      fontSize: 12,
                      color: "var(--md-on-surface-variant)",
                      margin: "8px 0",
                    }}
                  >
                    {rel.body.slice(0, 600)}
                  </pre>
                )}
                <div className="flex-row flex-wrap" style={{ marginTop: 8 }}>
                  {rel.assets.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className="m3-btn m3-btn-tonal"
                      style={{ padding: "7px 14px", fontSize: 12 }}
                      onClick={() => handleDownloadAsset(asset)}
                    >
                      <Download size={14} /> {asset.name} ({Math.round(asset.size / 1024)} KB)
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Local Redacted Diagnostic Logs */}
      <section className="m3-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="flex-between flex-wrap">
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>
              <FileText size={18} /> {t.settings.sectionLogs}
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--md-on-surface-variant)" }}>
              {t.settings.logsDesc}
            </p>
          </div>
          <div className="flex-row">
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={() => tauriApi.getLogs().then(setLogs)}
            >
              <RefreshCw size={14} /> {t.settings.logsRefresh}
            </button>
            <button type="button" className="m3-btn m3-btn-tonal" onClick={handleCopyLogs}>
              <Copy size={14} /> {copiedLogs ? t.app.copied : t.settings.logsCopy}
            </button>
          </div>
        </div>

        <pre
          style={{
            maxHeight: 200,
            overflow: "auto",
            margin: 0,
            padding: 12,
            borderRadius: "var(--md-radius-md)",
            background: "var(--md-surface-lowest)",
            border: "1px solid var(--md-outline-variant)",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          {logs.length === 0
            ? t.app.noData
            : logs
                .slice(-60)
                .map((l) => `${l.timestamp} [${l.level}] [${l.target}] ${l.message}`)
                .join("\n")}
        </pre>
      </section>

      {/* About & Official Compatibility Notice */}
      <section className="m3-card">
        <h2 className="section-title">
          <Info size={18} /> {t.settings.sectionAbout}
        </h2>
        <div style={{ fontSize: 13, lineHeight: 1.6, color: "var(--md-on-surface-variant)" }}>
          <div>
            <strong>{t.app.name}</strong> · {t.settings.versionLabel}：0.1.0
          </div>
          <div style={{ marginTop: 6 }}>{t.app.officialNotice}</div>
        </div>
      </section>
    </div>
  );
};
