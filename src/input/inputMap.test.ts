import { describe, expect, it } from "vitest";
import {
  DEFAULT_GAMEPAD_BINDINGS,
  DEFAULT_KEYBOARD_BINDINGS,
  detectShortcutConflict,
  formatGamepadButtonLabel,
  mergeWithDefaultBindings,
  mergeWithDefaultGamepadBindings,
  normalizeKeyCombo,
  resolveActionForEvent,
  resolveActionForGamepadButton,
  updateShortcutBinding,
} from "./inputMap";

describe("Unified Input Mapping Layer", () => {
  it("normalizes single keys and modifier combos", () => {
    expect(normalizeKeyCombo({ key: " " })).toBe("Space");
    expect(normalizeKeyCombo({ key: "k" })).toBe("K");
    expect(normalizeKeyCombo({ key: "w", ctrlKey: true })).toBe("Ctrl+W");
    expect(normalizeKeyCombo({ key: "ArrowRight", altKey: true })).toBe("Alt+ArrowRight");
    expect(normalizeKeyCombo({ key: "Control", ctrlKey: true })).toBeNull();
  });

  it("detects conflicts and prevents silent overwrite", () => {
    const base = mergeWithDefaultBindings();
    const conflict = detectShortcutConflict(base, "HINT", "K");
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.conflictingAction).toBe("KILL_WORD");

    const updated = updateShortcutBinding(base, "HINT", "K");
    expect(updated.conflict.hasConflict).toBe(true);
    expect(updated.next.HINT).toBe(DEFAULT_KEYBOARD_BINDINGS.HINT);
  });

  it("supports clearing, rebinding, and resolving semantic actions", () => {
    const base = mergeWithDefaultBindings();
    const cleared = updateShortcutBinding(base, "KILL_WORD", "");
    expect(cleared.conflict.hasConflict).toBe(false);
    expect(cleared.next.KILL_WORD).toBe("");

    const rebound = updateShortcutBinding(cleared.next, "HINT", "K");
    expect(rebound.conflict.hasConflict).toBe(false);
    expect(rebound.next.HINT).toBe("K");

    expect(resolveActionForEvent(rebound.next, { key: "k" })).toBe("HINT");
    expect(resolveActionForEvent(rebound.next, { key: "1" })).toBe("SELECT_1");
  });

  it("provides conflict-free default XInput gamepad bindings and supports rebinding", () => {
    const gp = mergeWithDefaultGamepadBindings();
    const seen = new Set(Object.values(gp));
    expect(seen.size).toBe(Object.keys(DEFAULT_GAMEPAD_BINDINGS).length);

    expect(resolveActionForGamepadButton(gp, "DPadUp")).toBe("SELECT_1");
    expect(resolveActionForGamepadButton(gp, "A")).toBe("CONFIRM");
    expect(resolveActionForGamepadButton(gp, "X")).toBe("KILL_WORD");
    expect(resolveActionForGamepadButton(gp, "LB")).toBe("REPLAY_AUDIO");
    expect(formatGamepadButtonLabel("DPadRight")).toBe("→");
    expect(formatGamepadButtonLabel("Start")).toBe("Menu");

    // Conflict detection works identically on gamepad bindings
    const conflict = updateShortcutBinding(gp, "HINT", "A");
    expect(conflict.conflict.hasConflict).toBe(true);
    expect(conflict.conflict.conflictingAction).toBe("CONFIRM");

    const cleared = updateShortcutBinding(gp, "CONFIRM", "");
    const rebound = updateShortcutBinding(cleared.next, "HINT", "A");
    expect(rebound.conflict.hasConflict).toBe(false);
    expect(resolveActionForGamepadButton(rebound.next, "A")).toBe("HINT");
  });
});
