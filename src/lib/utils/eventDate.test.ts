import { describe, expect, it } from 'vitest';
import { byNewestEvent } from './eventDate.ts';

const event = (name: string, year: number, startDate = '', endDate?: string) => ({
	name,
	year,
	startDate,
	endDate
});

describe('byNewestEvent', () => {
	it('puts the newest first, by end date or else start date', () => {
		const events = [
			event('a', 2020, '2020-01-01', '2020-02-01'),
			event('b', 2019, '2019-12-01', '2020-03-01'),
			event('c', 2020, '2020-02-15')
		];
		expect(events.sort(byNewestEvent).map((e) => e.name)).toEqual(['b', 'c', 'a']);
	});

	it('puts an event with only a year after the dated ones of that year, then by name', () => {
		const events = [
			event('z', 2020),
			event('y', 2020, '2020'),
			event('old', 2019, '2019-12-31'),
			event('dated', 2020, '2020-01-01')
		];
		expect(events.sort(byNewestEvent).map((e) => e.name)).toEqual(['dated', 'y', 'z', 'old']);
	});
});
