import { getLocale } from '#lib/paraglide/runtime.js';

// The page's language is used rather than the browser's, so server and client render the same text.

/** `1234567` as "1,234,567" in English and "1 234 567" in French. */
export function formatNumber(value: number): string {
	return new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 }).format(value);
}

/** `7.5` as "7.50" in English and "7,50" in French. */
export function formatDecimal(value: number, digits = 2): string {
	return new Intl.NumberFormat(getLocale(), {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits
	}).format(value);
}

/** `98.765` as "98.77%" in English and "98,77 %" in French. */
export function formatPercent(value: number, digits = 2): string {
	return new Intl.NumberFormat(getLocale(), {
		style: 'percent',
		minimumFractionDigits: digits,
		maximumFractionDigits: digits
	}).format(value / 100);
}

/** `2026-12-01` as "Dec 1, 2026" in English and "1 déc. 2026" in French. */
export function formatDate(date: string | number | Date): string {
	// A date without a time is a calendar day, parsed as midnight UTC: in the visitor's time zone
	// it could fall on the day before
	const isDay = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
	return format(date, { dateStyle: 'medium', ...(isDay ? { timeZone: 'UTC' } : {}) });
}

/** "May 15 – Jun 28, 2026", or the first day alone while the end is not known. */
export function formatDateRange(start: string, end?: string): string {
	const [from, to] = [new Date(start), new Date(end ?? start)];
	if (!end || isNaN(from.getTime()) || isNaN(to.getTime())) return formatDate(start);
	return new Intl.DateTimeFormat(getLocale(), {
		dateStyle: 'medium',
		timeZone: 'UTC'
	}).formatRange(from, to);
}

export function formatDateTime(date: string | number | Date): string {
	return format(date, { dateStyle: 'medium', timeStyle: 'short' });
}

function format(date: string | number | Date, options: Intl.DateTimeFormatOptions): string {
	const parsed = new Date(date);
	// Upstream dates are not always valid; show them as they are rather than fail
	if (Number.isNaN(parsed.getTime())) return String(date);
	return new Intl.DateTimeFormat(getLocale(), options).format(parsed);
}

/** `17234574134` as "17.23B" in English and "17,23 Md" in French. */
export function formatCompact(value: number): string {
	return new Intl.NumberFormat(getLocale(), {
		notation: 'compact',
		maximumFractionDigits: 2
	}).format(value);
}
