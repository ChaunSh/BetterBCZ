/**
 * Cross-platform Gamepad & XInput Input Engine for Windows and Android.
 * - Windows: listens to native Rust XInput (`xinput1_4.dll`) Tauri events (`xinput-button`, `xinput-status`)
 *   AND falls back seamlessly to W3C `navigator.getGamepads()` for non-XInput HID/Bluetooth controllers.
 * - Android: uses Android 12+ System WebView W3C `navigator.getGamepads()` (supports Bluetooth/USB Xbox,
 *   XInput, DualSense, Switch Pro, 8BitDo controllers out of the box).
 * - Deduplicates simultaneous native XInput + WebView2 button presses within a 160ms window so a single
 *   button press never double-triggers an action.
 */

import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { tauriApi, type XInputStatus } from "../services/tauriApi";
import {
  STANDARD_GAMEPAD_INDEX_TO_CODE,
  type GamepadButtonCode,
} from "./inputMap";

export interface GamepadConnectionSnapshot {
  connectedCount: number;
  source: "none" | "xinput" | "web-gamepad";
  controllerName: string;
}

type ButtonListener = (button: GamepadButtonCode, source: "xinput" | "web-gamepad") => void;
type StatusListener = (status: GamepadConnectionSnapshot) => void;

const STICK_THRESHOLD = 0.58;
const XINPUT_DEDUPE_MS = 160;

class GamepadInputEngine {
  private started = false;
  private buttonListeners = new Set<ButtonListener>();
  private statusListeners = new Set<StatusListener>();
  private unlistenBtn: UnlistenFn | null = null;
  private unlistenStatus: UnlistenFn | null = null;
  private rafId = 0;

  private nativeXInputCount = 0;
  private lastNativePressMs = new Map<string, number>();
  private webPrevPressed = new Map<number, Set<GamepadButtonCode>>();
  private status: GamepadConnectionSnapshot = {
    connectedCount: 0,
    source: "none",
    controllerName: "",
  };

  private emitStatus(next: GamepadConnectionSnapshot): void {
    if (
      next.connectedCount === this.status.connectedCount &&
      next.source === this.status.source &&
      next.controllerName === this.status.controllerName
    ) {
      return;
    }
    this.status = next;
    for (const cb of this.statusListeners) {
      cb(next);
    }
  }

  private emitButton(button: GamepadButtonCode, source: "xinput" | "web-gamepad"): void {
    const now = performance.now();
    if (source === "xinput") {
      this.lastNativePressMs.set(button, now);
    } else if (this.nativeXInputCount > 0) {
      // On Windows when native XInput is connected, WebView2 may mirror the same press slightly later
      const lastNative = this.lastNativePressMs.get(button) ?? -9999;
      if (now - lastNative < XINPUT_DEDUPE_MS) {
        return;
      }
    }
    for (const cb of this.buttonListeners) {
      cb(button, source);
    }
  }

  private refreshCombinedStatus(): void {
    if (this.nativeXInputCount > 0) {
      this.emitStatus({
        connectedCount: this.nativeXInputCount,
        source: "xinput",
        controllerName:
          this.nativeXInputCount > 1
            ? `XInput 手柄 × ${this.nativeXInputCount}`
            : "XInput 手柄",
      });
      return;
    }

    const webPads = this.readWebGamepads();
    if (webPads.length > 0) {
      const firstId = webPads[0].id || "标准游戏手柄";
      this.emitStatus({
        connectedCount: webPads.length,
        source: "web-gamepad",
        controllerName: firstId.length > 36 ? `${firstId.slice(0, 36)}…` : firstId,
      });
      return;
    }

    this.emitStatus({
      connectedCount: 0,
      source: "none",
      controllerName: "",
    });
  }

  private readWebGamepads(): Gamepad[] {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
      return [];
    }
    try {
      const raw = navigator.getGamepads();
      const out: Gamepad[] = [];
      for (let i = 0; i < raw.length; i++) {
        const gp = raw[i];
        if (gp && gp.connected) out.push(gp);
      }
      return out;
    } catch {
      return [];
    }
  }

  private pollWebGamepads = (): void => {
    const pads = this.readWebGamepads();
    if (this.nativeXInputCount === 0) {
      this.refreshCombinedStatus();
    }

    const seenIndices = new Set<number>();
    for (const gp of pads) {
      seenIndices.add(gp.index);
      const prev = this.webPrevPressed.get(gp.index) ?? new Set<GamepadButtonCode>();
      const curr = new Set<GamepadButtonCode>();

      // Standard W3C buttons 0..15
      const count = Math.min(gp.buttons.length, STANDARD_GAMEPAD_INDEX_TO_CODE.length);
      for (let i = 0; i < count; i++) {
        const b = gp.buttons[i];
        const pressed = b.pressed || b.value >= 0.55;
        if (pressed) {
          curr.add(STANDARD_GAMEPAD_INDEX_TO_CODE[i]);
        }
      }

      // Left analog stick axes -> DPad directions (for controllers without hat-switch buttons)
      if (gp.axes.length >= 2) {
        const ax = gp.axes[0] ?? 0;
        const ay = gp.axes[1] ?? 0;
        if (ay <= -STICK_THRESHOLD) curr.add("DPadUp");
        else if (ay >= STICK_THRESHOLD) curr.add("DPadDown");
        if (ax <= -STICK_THRESHOLD) curr.add("DPadLeft");
        else if (ax >= STICK_THRESHOLD) curr.add("DPadRight");
      }

      // Android D-Pad hat axes (some Bluetooth controllers expose D-Pad on axes 6/7 or 9)
      if (gp.axes.length >= 8) {
        const hx = gp.axes[6] ?? 0;
        const hy = gp.axes[7] ?? 0;
        if (hy <= -0.6) curr.add("DPadUp");
        else if (hy >= 0.6) curr.add("DPadDown");
        if (hx <= -0.6) curr.add("DPadLeft");
        else if (hx >= 0.6) curr.add("DPadRight");
      }

      for (const code of curr) {
        if (!prev.has(code)) {
          this.emitButton(code, "web-gamepad");
        }
      }
      this.webPrevPressed.set(gp.index, curr);
    }

    // Prune disconnected indices
    for (const idx of Array.from(this.webPrevPressed.keys())) {
      if (!seenIndices.has(idx)) {
        this.webPrevPressed.delete(idx);
      }
    }

    if (this.buttonListeners.size > 0 || this.statusListeners.size > 0) {
      this.rafId = requestAnimationFrame(this.pollWebGamepads);
    } else {
      this.rafId = 0;
    }
  };

  private ensureStarted(): void {
    if (!this.started && typeof window !== "undefined") {
      this.started = true;

      // Sync initial Windows native XInput status
      tauriApi
        .getXInputStatus()
        .then((st: XInputStatus) => {
          this.nativeXInputCount = st.connectedCount;
          this.refreshCombinedStatus();
        })
        .catch(() => {});

      // Subscribe to native Windows XInput Tauri events
      listen<{ controllerIndex: number; button: string }>("xinput-button", (ev) => {
        const btn = ev.payload?.button as GamepadButtonCode | undefined;
        if (btn) {
          this.emitButton(btn, "xinput");
        }
      })
        .then((u) => {
          this.unlistenBtn = u;
        })
        .catch(() => {});

      listen<XInputStatus>("xinput-status", (ev) => {
        this.nativeXInputCount = ev.payload?.connectedCount ?? 0;
        this.refreshCombinedStatus();
      })
        .then((u) => {
          this.unlistenStatus = u;
        })
        .catch(() => {});

      window.addEventListener("gamepadconnected", () => this.refreshCombinedStatus());
      window.addEventListener("gamepaddisconnected", () => this.refreshCombinedStatus());
    }

    if (!this.rafId && typeof requestAnimationFrame !== "undefined") {
      this.rafId = requestAnimationFrame(this.pollWebGamepads);
    }
  }

  getStatus(): GamepadConnectionSnapshot {
    this.ensureStarted();
    return this.status;
  }

  subscribeButton(cb: ButtonListener): () => void {
    this.buttonListeners.add(cb);
    this.ensureStarted();
    return () => {
      this.buttonListeners.delete(cb);
    };
  }

  subscribeStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    this.ensureStarted();
    cb(this.status);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  dispose(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.unlistenBtn?.();
    this.unlistenStatus?.();
    this.unlistenBtn = null;
    this.unlistenStatus = null;
    this.started = false;
  }
}

export const gamepadEngine = new GamepadInputEngine();
