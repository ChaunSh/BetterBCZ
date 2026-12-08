/**
 * Official Baicizhan Spelling Engine (`Lwc/c`, `Lgd/a`, `Lgd/e`).
 * Supports full-word spelling, missing-letter fill-blank, and Cake-style partial/copy prompts.
 */

export interface SpellPrompt {
  mode: "full" | "fill_blank" | "copy";
  targetWord: string;
  maskedDisplay: string;
  missingIndices: number[];
}

export function normalizeSpellInput(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[’‘]/g, "'");
}

export function evaluateSpelling(targetWord: string, userInput: string): {
  correct: boolean;
  normalizedTarget: string;
  normalizedInput: string;
  firstMismatchIndex: number;
} {
  const normalizedTarget = normalizeSpellInput(targetWord);
  const normalizedInput = normalizeSpellInput(userInput);
  if (normalizedTarget === normalizedInput) {
    return {
      correct: true,
      normalizedTarget,
      normalizedInput,
      firstMismatchIndex: -1,
    };
  }
  const minLen = Math.min(normalizedTarget.length, normalizedInput.length);
  let mismatch = minLen;
  for (let i = 0; i < minLen; i++) {
    if (normalizedTarget[i] !== normalizedInput[i]) {
      mismatch = i;
      break;
    }
  }
  return {
    correct: false,
    normalizedTarget,
    normalizedInput,
    firstMismatchIndex: mismatch,
  };
}

export function buildSpellPrompt(targetWord: string, mode: "full" | "fill_blank" | "copy"): SpellPrompt {
  const clean = targetWord.trim();
  if (mode === "copy") {
    return {
      mode,
      targetWord: clean,
      maskedDisplay: clean,
      missingIndices: [],
    };
  }
  if (mode === "full" || clean.length <= 3) {
    const indices = Array.from(clean).map((_, i) => i).filter((i) => /[a-zA-Z]/.test(clean[i]));
    return {
      mode: "full",
      targetWord: clean,
      maskedDisplay: clean.replace(/[a-zA-Z]/g, "_"),
      missingIndices: indices,
    };
  }

  // Fill-blank: keep first and last letters visible, blank interior letters
  const chars = Array.from(clean);
  const missingIndices: number[] = [];
  const masked = chars
    .map((ch, idx) => {
      if (idx > 0 && idx < chars.length - 1 && /[a-zA-Z]/.test(ch)) {
        missingIndices.push(idx);
        return "_";
      }
      return ch;
    })
    .join("");
  return {
    mode: "fill_blank",
    targetWord: clean,
    maskedDisplay: masked,
    missingIndices,
  };
}
