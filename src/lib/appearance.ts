export type AppTheme = "dark" | "light";
export type AppDensity = "normal" | "compact";

const THEME_KEY = "basalt-desktop-theme";
const DENSITY_KEY = "basalt-desktop-density";

export function readAppearance(): { theme: AppTheme; density: AppDensity } {
  try {
    const theme = window.localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
    const density = window.localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "normal";
    return { theme, density };
  } catch {
    return { theme: "dark", density: "normal" };
  }
}

export function applyAppearance(theme: AppTheme, density: AppDensity): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("light", theme === "light");
  root.classList.toggle("dark", theme !== "light");
  root.classList.toggle("compact", density === "compact");
  try {
    window.localStorage.setItem(THEME_KEY, theme);
    window.localStorage.setItem(DENSITY_KEY, density);
  } catch {
    // Ignorar errores de localStorage.
  }
}
