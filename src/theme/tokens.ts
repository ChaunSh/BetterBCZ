/**
 * Material 3 Expressive Design Tokens (PART 13 & PART 14)
 * - Light / Dark / System mode
 * - Windows: 6 curated accent presets (blue, teal, green, purple, orange, rose)
 * - Android 12+: Dynamic Material You seed hook (with fallback preset)
 * - All UI surfaces consume CSS variables derived from these tokens; no hardcoded colors in components.
 */

export type ThemeMode = "system" | "light" | "dark";
export type WindowsAccentId = "blue" | "teal" | "green" | "purple" | "orange" | "rose";

export interface TonalPalette {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  surface: string;
  surfaceDim: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  success: string;
  onSuccess: string;
  successContainer: string;
  onSuccessContainer: string;
  warning: string;
  warningContainer: string;
  onWarningContainer: string;
}

export interface AccentPreset {
  id: WindowsAccentId;
  swatch: string;
  light: TonalPalette;
  dark: TonalPalette;
}

function makeLightBase(overrides: Partial<TonalPalette>): TonalPalette {
  return {
    primary: "#1D5FA7",
    onPrimary: "#FFFFFF",
    primaryContainer: "#D4E3FF",
    onPrimaryContainer: "#001C3A",
    secondary: "#545F71",
    onSecondary: "#FFFFFF",
    secondaryContainer: "#D8E3F8",
    onSecondaryContainer: "#111C2B",
    tertiary: "#6D5677",
    onTertiary: "#FFFFFF",
    tertiaryContainer: "#F6D9FF",
    onTertiaryContainer: "#271430",
    surface: "#F8F9FF",
    surfaceDim: "#D8DAE3",
    surfaceContainerLowest: "#FFFFFF",
    surfaceContainerLow: "#F2F3FC",
    surfaceContainer: "#ECEDF6",
    surfaceContainerHigh: "#E6E8F0",
    surfaceContainerHighest: "#E0E2EB",
    onSurface: "#191C22",
    onSurfaceVariant: "#434750",
    outline: "#747781",
    outlineVariant: "#C4C6D0",
    error: "#BA1A1A",
    onError: "#FFFFFF",
    errorContainer: "#FFDAD6",
    onErrorContainer: "#410002",
    success: "#146C43",
    onSuccess: "#FFFFFF",
    successContainer: "#C8F5DC",
    onSuccessContainer: "#002111",
    warning: "#9A5B00",
    warningContainer: "#FFDEA8",
    onWarningContainer: "#321B00",
    ...overrides,
  };
}

function makeDarkBase(overrides: Partial<TonalPalette>): TonalPalette {
  return {
    primary: "#A5C8FF",
    onPrimary: "#00315E",
    primaryContainer: "#004785",
    onPrimaryContainer: "#D4E3FF",
    secondary: "#BCC7DC",
    onSecondary: "#263141",
    secondaryContainer: "#3D4758",
    onSecondaryContainer: "#D8E3F8",
    tertiary: "#D9BDE3",
    onTertiary: "#3D2847",
    tertiaryContainer: "#543F5E",
    onTertiaryContainer: "#F6D9FF",
    surface: "#111318",
    surfaceDim: "#111318",
    surfaceContainerLowest: "#0C0E13",
    surfaceContainerLow: "#191C22",
    surfaceContainer: "#1D2026",
    surfaceContainerHigh: "#272A31",
    surfaceContainerHighest: "#32353C",
    onSurface: "#E2E2E9",
    onSurfaceVariant: "#C4C6D0",
    outline: "#8E909A",
    outlineVariant: "#434750",
    error: "#FFB4AB",
    onError: "#690005",
    errorContainer: "#93000A",
    onErrorContainer: "#FFDAD6",
    success: "#7CDAAB",
    onSuccess: "#00381F",
    successContainer: "#005230",
    onSuccessContainer: "#C8F5DC",
    warning: "#FFB951",
    warningContainer: "#764300",
    onWarningContainer: "#FFDEA8",
    ...overrides,
  };
}

export const WINDOWS_ACCENT_PRESETS: Record<WindowsAccentId, AccentPreset> = {
  blue: {
    id: "blue",
    swatch: "#1D5FA7",
    light: makeLightBase({}),
    dark: makeDarkBase({}),
  },
  teal: {
    id: "teal",
    swatch: "#006A6A",
    light: makeLightBase({
      primary: "#006A6A",
      primaryContainer: "#9CF1F0",
      onPrimaryContainer: "#002020",
      secondary: "#4A6363",
      secondaryContainer: "#CCE8E7",
      onSecondaryContainer: "#051F1F",
      surface: "#F4FBFB",
      surfaceContainerLow: "#EEF5F5",
      surfaceContainer: "#E8EFEF",
      surfaceContainerHigh: "#E2E9E9",
      surfaceContainerHighest: "#DCE4E4",
    }),
    dark: makeDarkBase({
      primary: "#80D5D4",
      onPrimary: "#003737",
      primaryContainer: "#004F4F",
      onPrimaryContainer: "#9CF1F0",
      secondary: "#B0CCCC",
      secondaryContainer: "#324B4B",
      onSecondaryContainer: "#CCE8E7",
      surface: "#0E1515",
      surfaceContainerLow: "#161D1D",
      surfaceContainer: "#1A2121",
      surfaceContainerHigh: "#252B2B",
      surfaceContainerHighest: "#303636",
    }),
  },
  green: {
    id: "green",
    swatch: "#2B6B3B",
    light: makeLightBase({
      primary: "#2B6B3B",
      primaryContainer: "#AEF3B6",
      onPrimaryContainer: "#00210A",
      secondary: "#516351",
      secondaryContainer: "#D4E8D1",
      onSecondaryContainer: "#0F1F11",
      surface: "#F6FBF3",
      surfaceContainerLow: "#F0F5ED",
      surfaceContainer: "#EAEFE7",
      surfaceContainerHigh: "#E4EAE1",
      surfaceContainerHighest: "#DFE4DC",
    }),
    dark: makeDarkBase({
      primary: "#93D69C",
      onPrimary: "#003915",
      primaryContainer: "#0E5225",
      onPrimaryContainer: "#AEF3B6",
      secondary: "#B8CCB6",
      secondaryContainer: "#3A4B3A",
      onSecondaryContainer: "#D4E8D1",
      surface: "#101510",
      surfaceContainerLow: "#181D18",
      surfaceContainer: "#1C211C",
      surfaceContainerHigh: "#262B26",
      surfaceContainerHighest: "#313631",
    }),
  },
  purple: {
    id: "purple",
    swatch: "#6750A4",
    light: makeLightBase({
      primary: "#6750A4",
      primaryContainer: "#EADDFF",
      onPrimaryContainer: "#21005D",
      secondary: "#625B71",
      secondaryContainer: "#E8DEF8",
      onSecondaryContainer: "#1D192B",
      surface: "#FEF7FF",
      surfaceContainerLow: "#F7F2FA",
      surfaceContainer: "#F3EDF7",
      surfaceContainerHigh: "#ECE6F0",
      surfaceContainerHighest: "#E6E0E9",
    }),
    dark: makeDarkBase({
      primary: "#D0BCFF",
      onPrimary: "#381E72",
      primaryContainer: "#4F378B",
      onPrimaryContainer: "#EADDFF",
      secondary: "#CCC2DC",
      secondaryContainer: "#4A4458",
      onSecondaryContainer: "#E8DEF8",
      surface: "#141218",
      surfaceContainerLow: "#1D1B20",
      surfaceContainer: "#211F26",
      surfaceContainerHigh: "#2B2930",
      surfaceContainerHighest: "#36343B",
    }),
  },
  orange: {
    id: "orange",
    swatch: "#984800",
    light: makeLightBase({
      primary: "#984800",
      primaryContainer: "#FFDCBF",
      onPrimaryContainer: "#311300",
      secondary: "#765842",
      secondaryContainer: "#FFDCBF",
      onSecondaryContainer: "#2B1706",
      surface: "#FFF8F4",
      surfaceContainerLow: "#FDF1EA",
      surfaceContainer: "#F7EBE4",
      surfaceContainerHigh: "#F1E6DF",
      surfaceContainerHighest: "#EBE0D9",
    }),
    dark: makeDarkBase({
      primary: "#FFB878",
      onPrimary: "#512300",
      primaryContainer: "#743500",
      onPrimaryContainer: "#FFDCBF",
      secondary: "#E6BFA5",
      secondaryContainer: "#5C412D",
      onSecondaryContainer: "#FFDCBF",
      surface: "#18120E",
      surfaceContainerLow: "#211A15",
      surfaceContainer: "#251E19",
      surfaceContainerHigh: "#302823",
      surfaceContainerHighest: "#3B332E",
    }),
  },
  rose: {
    id: "rose",
    swatch: "#9B3F5E",
    light: makeLightBase({
      primary: "#9B3F5E",
      primaryContainer: "#FFD9E2",
      onPrimaryContainer: "#3E001C",
      secondary: "#74565F",
      secondaryContainer: "#FFD9E2",
      onSecondaryContainer: "#2B151C",
      surface: "#FFF8F8",
      surfaceContainerLow: "#FEF0F2",
      surfaceContainer: "#F8EAEC",
      surfaceContainerHigh: "#F2E4E6",
      surfaceContainerHighest: "#ECDFE1",
    }),
    dark: makeDarkBase({
      primary: "#FFB1C8",
      onPrimary: "#5F1131",
      primaryContainer: "#7D2947",
      onPrimaryContainer: "#FFD9E2",
      secondary: "#E3BDC6",
      secondaryContainer: "#5B3F47",
      onSecondaryContainer: "#FFD9E2",
      surface: "#191114",
      surfaceContainerLow: "#22191C",
      surfaceContainer: "#261D20",
      surfaceContainerHigh: "#31282A",
      surfaceContainerHighest: "#3C3235",
    }),
  },
};

export function resolveEffectiveThemeMode(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function applyThemeTokens(
  mode: ThemeMode,
  accent: WindowsAccentId,
  androidDynamicOverride?: Partial<TonalPalette>
): void {
  if (typeof document === "undefined") return;
  const resolved = resolveEffectiveThemeMode(mode);
  const preset = WINDOWS_ACCENT_PRESETS[accent] ?? WINDOWS_ACCENT_PRESETS.blue;
  const palette: TonalPalette = {
    ...(resolved === "dark" ? preset.dark : preset.light),
    ...(androidDynamicOverride ?? {}),
  };

  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.accent = preset.id;

  const mapping: Record<keyof TonalPalette, string> = {
    primary: "--md-primary",
    onPrimary: "--md-on-primary",
    primaryContainer: "--md-primary-container",
    onPrimaryContainer: "--md-on-primary-container",
    secondary: "--md-secondary",
    onSecondary: "--md-on-secondary",
    secondaryContainer: "--md-secondary-container",
    onSecondaryContainer: "--md-on-secondary-container",
    tertiary: "--md-tertiary",
    onTertiary: "--md-on-tertiary",
    tertiaryContainer: "--md-tertiary-container",
    onTertiaryContainer: "--md-on-tertiary-container",
    surface: "--md-surface",
    surfaceDim: "--md-surface-dim",
    surfaceContainerLowest: "--md-surface-lowest",
    surfaceContainerLow: "--md-surface-low",
    surfaceContainer: "--md-surface-container",
    surfaceContainerHigh: "--md-surface-high",
    surfaceContainerHighest: "--md-surface-highest",
    onSurface: "--md-on-surface",
    onSurfaceVariant: "--md-on-surface-variant",
    outline: "--md-outline",
    outlineVariant: "--md-outline-variant",
    error: "--md-error",
    onError: "--md-on-error",
    errorContainer: "--md-error-container",
    onErrorContainer: "--md-on-error-container",
    success: "--md-success",
    onSuccess: "--md-on-success",
    successContainer: "--md-success-container",
    onSuccessContainer: "--md-on-success-container",
    warning: "--md-warning",
    warningContainer: "--md-warning-container",
    onWarningContainer: "--md-on-warning-container",
  };

  (Object.keys(mapping) as Array<keyof TonalPalette>).forEach((k) => {
    root.style.setProperty(mapping[k], palette[k]);
  });
}
