import React, { useEffect, useState } from "react";
import { ShieldCheck, Smartphone, KeyRound, Info } from "lucide-react";
import { useI18n } from "../i18n";
import { tauriApi } from "../services/tauriApi";
import { useAppStore } from "../stores/appStore";

export const LoginPage: React.FC = () => {
  const { t, fmt } = useI18n();
  const { refreshAfterLogin } = useAppStore();

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [sendingSms, setSendingSms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSendSms = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSendingSms(true);
    try {
      await tauriApi.sendSms(phone.trim());
      setStatusMsg(t.login.smsSent);
      setCooldown(60);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setSendingSms(false);
    }
  };

  const handleLogin = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const sess = await tauriApi.loginPhone(phone.trim(), code.trim());
      await refreshAfterLogin(sess);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "var(--md-surface)",
        overflowY: "auto",
      }}
    >
      <div className="m3-card-elevated" style={{ width: "100%", maxWidth: 460 }}>
        <div className="flex-row" style={{ marginBottom: 18 }}>
          <div className="brand-badge">BCZ</div>
          <div>
            <div className="brand-title" style={{ fontSize: 22 }}>
              {t.app.name}
            </div>
            <div className="brand-subtitle">{t.app.tagline}</div>
          </div>
        </div>

        <h1 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 800 }}>{t.login.title}</h1>
        <p style={{ margin: "0 0 20px", fontSize: 13, color: "var(--md-on-surface-variant)", lineHeight: 1.5 }}>
          {t.login.subtitle}
        </p>

        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }} className="flex-row">
              <Smartphone size={15} /> {t.login.phoneLabel}
            </span>
            <input
              className="m3-input"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder={t.login.phonePlaceholder}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={submitting}
              required
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }} className="flex-row">
              <KeyRound size={15} /> {t.login.codeLabel}
            </span>
            <div className="flex-row">
              <input
                className="m3-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder={t.login.codePlaceholder}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                className="m3-btn m3-btn-tonal"
                style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                disabled={sendingSms || cooldown > 0 || phone.trim().length < 7}
                onClick={handleSendSms}
              >
                {cooldown > 0 ? fmt(t.login.resendAfter, { sec: cooldown }) : t.login.sendCode}
              </button>
            </div>
          </label>

          {statusMsg && <div className="m3-banner m3-banner-success">{statusMsg}</div>}
          {errorMsg && <div className="m3-banner m3-banner-error">{errorMsg}</div>}

          <button
            type="submit"
            className="m3-btn m3-btn-filled m3-btn-lg"
            style={{ width: "100%", marginTop: 4 }}
            disabled={submitting || phone.trim().length < 7 || code.trim().length < 4}
          >
            {submitting ? t.login.loggingIn : t.login.submit}
          </button>
        </form>

        <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="m3-banner m3-banner-info">
            <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div>{t.login.noGuestNote}</div>
              <div style={{ marginTop: 4 }}>{t.login.securityNote}</div>
            </div>
          </div>
          <div
            style={{
              fontSize: 12,
              color: "var(--md-on-surface-variant)",
              display: "flex",
              gap: 6,
              lineHeight: 1.5,
            }}
          >
            <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{t.app.officialNotice}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
