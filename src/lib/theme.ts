/* Light/dark theme (item 34). The mode lives on the <html>
   element as data-theme="light" | "dark"; global.css keys its
   dark token set and surface overrides off that attribute. The
   choice is per-device (localStorage), like the other device
   preferences — it is not account data and never syncs. */

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "roznamcha:theme";

export function getStoredTheme(): ThemeMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  if (root.dataset.theme !== mode) root.dataset.theme = mode;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* storage unavailable (private mode): the attribute alone
       still themes this session */
  }
}

/* Called once from main.tsx before the app renders, so the
   first paint already uses the stored mode. */
export function initTheme(): void {
  document.documentElement.dataset.theme = getStoredTheme();
}
