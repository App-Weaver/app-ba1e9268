export type ThemeId = "parchment" | "midnight" | "blueprint" | "botanical";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  description: string;
  swatches: readonly [string, string, string];
}

export const THEME_STORAGE_KEY = "letterpress_lock_theme_v1";

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: "parchment",
    name: "Antique Parchment",
    description: "Warm cotton paper, vermilion ink & brass rivets.",
    swatches: ["#f4ede2", "#9e3b24", "#d49a3a"],
  },
  {
    id: "midnight",
    name: "Midnight Press",
    description: "Deep cast-iron dark mode with warm lamp-lit ink.",
    swatches: ["#181513", "#c85338", "#e3ab44"],
  },
  {
    id: "blueprint",
    name: "Architect Blueprint",
    description: "Crisp drafting blue paper with cobalt & copper accents.",
    swatches: ["#ebf2f8", "#1f5382", "#c46d2d"],
  },
  {
    id: "botanical",
    name: "Botanical Folio",
    description: "Soft sage stock with forest green ink & antique gold.",
    swatches: ["#ecf3ec", "#245943", "#b8862d"],
  },
] as const;

export function isValidThemeId(value: string | null | undefined): value is ThemeId {
  return (
    value === "parchment" ||
    value === "midnight" ||
    value === "blueprint" ||
    value === "botanical"
  );
}

export function loadSavedTheme(): ThemeId {
  if (typeof window === "undefined") return "parchment";
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemeId(saved) ? saved : "parchment";
  } catch {
    return "parchment";
  }
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }
}
