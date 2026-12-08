/**
 * Responsive Quiz Option Layout Resolver.
 * Supports 3 explicit layouts + automatic responsive switching:
 * - `grid-2x2`: 2x2 card grid (default on intermediate/square viewports)
 * - `right-rows`: Question/Sentence on left, 4 vertically stacked option rows on right (wide desktop / tablet landscape)
 * - `bottom-rows`: Question/Sentence on top, 4 full-width touch option rows at bottom (phone / portrait)
 */

export type QuizLayoutPreference = "auto" | "grid-2x2" | "right-rows" | "bottom-rows";
export type ResolvedQuizLayout = "grid-2x2" | "right-rows" | "bottom-rows";

const STORAGE_KEY = "betterbcz_quiz_layout_pref";

export function resolveQuizLayout(
  pref: QuizLayoutPreference,
  viewportWidth: number,
  viewportHeight: number
): ResolvedQuizLayout {
  if (pref !== "auto") return pref;
  if (viewportWidth < 760 || viewportHeight > viewportWidth * 1.05) {
    return "bottom-rows";
  }
  if (viewportWidth >= 960 && viewportWidth >= viewportHeight * 1.18) {
    return "right-rows";
  }
  return "grid-2x2";
}

export function loadQuizLayoutPreference(): QuizLayoutPreference {
  if (typeof localStorage === "undefined") return "auto";
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === "auto" || raw === "grid-2x2" || raw === "right-rows" || raw === "bottom-rows") {
    return raw;
  }
  return "auto";
}

export function saveQuizLayoutPreference(pref: QuizLayoutPreference): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, pref);
}
