/**
 * Unified Semantic Input Mapping Layer (PART 15).
 * - Maps keyboard keys/combos (and future Gamepad inputs) to semantic domain actions.
 * - Supports full customization, conflict detection, clearing, and reset to defaults.
 * - Reserves GamepadBinding and FeedbackSink interfaces without shipping half-baked controller hacks.
 */

export type SemanticAction =
  | "NEXT"
  | "PREVIOUS"
  | "SELECT_1"
  | "SELECT_2"
  | "SELECT_3"
  | "SELECT_4"
  | "CONFIRM"
  | "CANCEL"
  | "REPLAY_AUDIO"
  | "REPLAY_SENTENCE"
  | "SHOW_DETAIL"
  | "KILL_WORD"
  | "HINT"
  | "PAUSE"
  | "EXIT_SESSION";

export const ALL_SEMANTIC_ACTIONS: SemanticAction[] = [
  "SELECT_1",
  "SELECT_2",
  "SELECT_3",
  "SELECT_4",
  "CONFIRM",
  "NEXT",
  "PREVIOUS",
  "REPLAY_AUDIO",
  "REPLAY_SENTENCE",
  "SHOW_DETAIL",
  "HINT",
  "KILL_WORD",
  "PAUSE",
  "CANCEL",
  "EXIT_SESSION",
];

export const DEFAULT_KEYBOARD_BINDINGS: Record<SemanticAction, string> = {
  SELECT_1: "1",
  SELECT_2: "2",
  SELECT_3: "3",
  SELECT_4: "4",
  CONFIRM: "Enter",
  NEXT: "ArrowRight",
  PREVIOUS: "ArrowLeft",
  REPLAY_AUDIO: "R",
  REPLAY_SENTENCE: "E",
  SHOW_DETAIL: "D",
  HINT: "H",
  KILL_WORD: "K",
  PAUSE: "Space",
  CANCEL: "Escape",
  EXIT_SESSION: "Ctrl+W",
};

/** Reserved interface for future Gamepad integration (PART 3.2 & PART 15). */
export interface GamepadBinding {
  action: SemanticAction;
  buttonIndex?: number;
  axisIndex?: number;
  axisDirection?: -1 | 1;
}

/** Reserved interface for future haptics / audio / visual input feedback hooks. */
export interface FeedbackSink {
  onActionTriggered(action: SemanticAction, source: "keyboard" | "mouse" | "touch" | "gamepad"): void;
}

export type ShortcutMap = Record<SemanticAction, string>;

export interface ConflictCheckResult {
  hasConflict: boolean;
  conflictingAction: SemanticAction | null;
}

/** Normalizes a KeyboardEvent into a canonical binding string like `Ctrl+Shift+K`, `Enter`, `Space`, `1`. */
export function normalizeKeyCombo(event: {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}): string | null {
  const raw = event.key;
  if (!raw || ["Control", "Shift", "Alt", "Meta", "Dead", "Unidentified"].includes(raw)) {
    return null;
  }

  const mods: string[] = [];
  if (event.ctrlKey) mods.push("Ctrl");
  if (event.altKey) mods.push("Alt");
  if (event.shiftKey && raw.length > 1) mods.push("Shift");
  if (event.metaKey) mods.push("Meta");

  let mainKey = raw;
  if (raw === " ") {
    mainKey = "Space";
  } else if (raw.length === 1) {
    mainKey = raw.toUpperCase();
  }

  // If shift was held with a letter and Ctrl/Alt is also held, preserve Shift explicitly
  if (event.shiftKey && raw.length === 1 && (event.ctrlKey || event.altKey)) {
    mods.push("Shift");
  }

  return [...mods, mainKey].join("+");
}

export function mergeWithDefaultBindings(saved?: Record<string, string> | null): ShortcutMap {
  const merged: ShortcutMap = { ...DEFAULT_KEYBOARD_BINDINGS };
  if (!saved) return merged;
  for (const action of ALL_SEMANTIC_ACTIONS) {
    if (Object.prototype.hasOwnProperty.call(saved, action)) {
      merged[action] = saved[action] ?? "";
    }
  }
  return merged;
}

export function detectShortcutConflict(
  bindings: ShortcutMap,
  targetAction: SemanticAction,
  candidateCombo: string
): ConflictCheckResult {
  const normalized = candidateCombo.trim();
  if (!normalized) {
    return { hasConflict: false, conflictingAction: null };
  }
  for (const action of ALL_SEMANTIC_ACTIONS) {
    if (action === targetAction) continue;
    if (bindings[action] && bindings[action].toLowerCase() === normalized.toLowerCase()) {
      return { hasConflict: true, conflictingAction: action };
    }
  }
  return { hasConflict: false, conflictingAction: null };
}

export function updateShortcutBinding(
  bindings: ShortcutMap,
  targetAction: SemanticAction,
  candidateCombo: string
): { next: ShortcutMap; conflict: ConflictCheckResult } {
  const conflict = detectShortcutConflict(bindings, targetAction, candidateCombo);
  if (conflict.hasConflict) {
    return { next: bindings, conflict };
  }
  return {
    next: {
      ...bindings,
      [targetAction]: candidateCombo.trim(),
    },
    conflict,
  };
}

export function resolveActionForEvent(
  bindings: ShortcutMap,
  event: {
    key: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
  }
): SemanticAction | null {
  const combo = normalizeKeyCombo(event);
  if (!combo) return null;
  for (const action of ALL_SEMANTIC_ACTIONS) {
    const bound = bindings[action];
    if (bound && bound.toLowerCase() === combo.toLowerCase()) {
      return action;
    }
  }
  return null;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined") return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
