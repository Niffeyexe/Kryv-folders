export type ConsoleTheme = 'original' | 'moonlight';

const THEME_STORAGE_KEY = 'krynara_theme';

export function getSavedTheme(): ConsoleTheme {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  return savedTheme === 'moonlight' || savedTheme === 'moonlit-sky' ? 'moonlight' : 'original';
}

export function saveTheme(theme: ConsoleTheme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}
