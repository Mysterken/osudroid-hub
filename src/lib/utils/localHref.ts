import { getLocale, localizeHref, type Locale } from '#lib/paraglide/runtime.js';

/**
 * Link to a page of this app in the current language: `/users/1` stays as is in English and
 * becomes `/fr/users/1` in French. Use it for every internal link and `goto()`: SvelteKit's own
 * `resolve()` knows nothing about languages and would send French visitors back to English.
 */
export function localHref(path: `/${string}`, locale: Locale = getLocale()): string {
	// `/fr/` would only redirect to `/fr`
	return localizeHref(path, { locale }).replace(/(?<=.)\/(?=$|[?#])/, '');
}
