/**
 * Inicialización de tema visual — Modo Claro único (R11, R15).
 * Limpia cualquier clave antigua de tema en `localStorage` dentro de `try/catch`.
 */

const LEGACY_THEME_STORAGE_KEYS = [
  'contoso_theme',
  'theme',
  'color-theme',
] as const;

/**
 * Purga claves residuales de tema en `localStorage` al iniciar la aplicación (R11, R15).
 * Toda la interfaz opera exclusivamente en modo claro (`color-scheme: light`).
 */
export function initTheme(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    for (const key of LEGACY_THEME_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Acceso a localStorage bloqueado por políticas del navegador o iframe (R11)
  }
}
