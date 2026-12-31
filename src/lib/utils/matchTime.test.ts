import { describe, expect, test } from 'vitest';
import type { TournamentMatch } from '#lib/models/tournament.ts';
import { formatMatchDay, formatSchedule, isScheduled, matchStart } from '#lib/utils/matchTime.ts';

const NOW = Date.UTC(2026, 0, 2, 10);
const match = (over: Partial<TournamentMatch> = {}) =>
	({
		id: 'm1',
		round: 'Final',
		teamA: 'One',
		teamB: 'Two',
		date: '02/01/2026 20:00',
		...over
	}) as TournamentMatch;

describe('matchStart', () => {
	test('reads the day first, in UTC, and prefers the timestamp', () => {
		expect(matchStart({ date: '27/12/2026 20:05' })).toBe(Date.UTC(2026, 11, 27, 20, 5));
		expect(matchStart({ date: '27/12/2026 20:05', timestamp: 1000 })).toBe(1_000_000);
	});

	test('knows no start without a time', () => {
		for (const date of [undefined, '', 'TBD', '27/12/2026']) {
			expect(matchStart({ date })).toBeUndefined();
		}
	});
});

describe('isScheduled', () => {
	test('needs a time ahead, two names and no result', () => {
		expect(isScheduled(match(), NOW)).toBe(true);
		expect(isScheduled(match(), Date.UTC(2026, 0, 3))).toBe(false);
		expect(isScheduled(match({ date: undefined }), NOW)).toBe(false);
		expect(isScheduled(match({ teamB: 'TBD' }), NOW)).toBe(false);
		expect(isScheduled(match({ scoreA: 5, scoreB: 2 }), NOW)).toBe(false);
	});
});

describe('formatSchedule', () => {
	const at = (day: number) => new Date(2026, 0, day, 20).getTime();
	const now = new Date(2026, 0, 2, 23).getTime();

	test('names today and tomorrow, and dates the rest', () => {
		expect(formatSchedule(at(2), now, 'en')).toMatch(/^Today 8:00/);
		expect(formatSchedule(at(3), now, 'en')).toMatch(/^Tomorrow 8:00/);
		expect(formatSchedule(at(5), now, 'en')).toMatch(/^Mon, Jan 5 8:00/);
		expect(formatSchedule(at(3), now, 'fr')).toBe('Demain 20:00');
	});
});

describe('formatMatchDay', () => {
	test('names the day in UTC, whatever the time zone', () => {
		expect(formatMatchDay({ date: '27/12/2026 23:30' }, 'en')).toBe('Dec 27');
		expect(formatMatchDay({ date: '27/12/2026 23:30' }, 'fr')).toBe('27 déc.');
	});

	test('leaves a date it cannot read as the sheet wrote it', () => {
		expect(formatMatchDay({ date: '3/4 SAT 13:00 UTC' }, 'en')).toBe('3/4 SAT 13:00 UTC');
		expect(formatMatchDay({}, 'en')).toBeUndefined();
	});
});
