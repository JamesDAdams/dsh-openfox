/**
 * UI language resolution for the plugin's own surfaces.
 *
 * The client ships an `en` and a `fr` dictionary. `auto` — the default — means
 * "follow the DSH UI language", which the client reads from the locale service
 * (Settings → General → Language); `en`/`fr` pin OpenFox's own copy instead.
 */
export const LANGUAGES = ['en', 'fr']

/** Normalise the configured value: a shipped code, otherwise 'auto'. */
export function resolveLanguage(configured) {
  const value = String(configured ?? '').trim().toLowerCase()
  return LANGUAGES.includes(value) ? value : 'auto'
}
