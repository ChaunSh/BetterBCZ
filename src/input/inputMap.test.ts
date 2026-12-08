import { describe, expect, it } from "vitest";
import {
  DEFAULT_KEYBOARD_BINDINGS,
  detectShortcutConflict,
  mergeWithDefaultBindings,
  normalizeKeyCombo,
  resolveActionForEvent,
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
});
