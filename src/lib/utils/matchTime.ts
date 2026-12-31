import type { TournamentMatch } from '#lib/models/tournament.ts';
import { getLocale } from '#lib/paraglide/runtime.js';
import { getMatchWinner } from '#lib/utils/tournamentFlags.ts';
import { EMPTY_PLACE } from '#lib/utils/tournamentPlayers.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a match starts, in ms. The sheets write `27/12/2026 20:00`, in UTC. */
export function matchStart({
	date,
	timestamp
}: Pick<TournamentMatch, 'date' | 'timestamp'>): number | undefined {
	if (timestamp) return timestamp * 1000;
	const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})(?: UTC)?$/.exec(
		date?.trim() ?? ''
	);
	if (!parts) return undefined;
	const [day, month, year, hour, minute] = parts.slice(1).map(Number);
	return Date.UTC(year, month - 1, day, hour, minute);
}

/** Whether a match is still to come: a known time ahead, both sides named, nothing played. */
export function isScheduled(match: TournamentMatch, now: number): boolean {
	const start = matchStart(match);
	return (
		start !== undefined &&
		start > now &&
		!getMatchWinner(match) &&
		(match.resultType ?? 'normal') === 'normal' &&
		![match.teamA, match.teamB].some((name) => EMPTY_PLACE.test(name.trim()))
	);
}

/** "Today 20:00", "Tomorrow 13:00" or "Sat, Jan 3, 15:00", in the visitor's time zone. */
export function formatSchedule(start: number, now: number, locale: string = getLocale()): string {
	const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(start);
	const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(start) - midnight(now)) / DAY_MS);
	const day =
		days === 0 || days === 1
			? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day')
			: new Intl.DateTimeFormat(locale, {
					weekday: 'short',
					month: 'short',
					day: 'numeric'
				}).format(start);
	return `${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)} ${time}`;
}

/** The day of a match, such as "Dec 27", or its date as the sheet wrote it when that is unclear. */
export function formatMatchDay(
	match: Pick<TournamentMatch, 'date' | 'timestamp'>,
	locale: string = getLocale()
): string | undefined {
	const start = matchStart(match);
	if (start === undefined) return match.date;
	return new Intl.DateTimeFormat(locale, {
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	}).format(start);
}
