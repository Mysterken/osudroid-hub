import { describe, expect, it } from 'vitest';
import { groupByPlace, placeColor, placeLabel } from './standingsGroups.ts';
import type { CurrentStanding } from './tournamentCurrentStandings.ts';

const entry = (username: string, rest: Partial<CurrentStanding>) =>
	({ players: [{ username }], placement: '', ...rest }) as CurrentStanding;
const names = (entries: CurrentStanding[]) => entries.map((e) => e.players[0].username);

describe('groupByPlace', () => {
	it('puts neighbours with the same place together, in their order', () => {
		const groups = groupByPlace([
			entry('a', { placement: '1st', placementRank: 1 }),
			entry('b', { placement: 'Top 6', placementRank: 5 }),
			entry('c', { placement: 'Top 6', placementRank: 5 }),
			entry('d', { placement: 'Top 8', placementRank: 7 })
		]);
		expect(groups.map((g) => [g.label, names(g.entries)])).toEqual([
			['1st', ['a']],
			['Top 6', ['b', 'c']],
			['Top 8', ['d']]
		]);
	});

	it('starts a running event with who is still in, whatever their placement says', () => {
		const groups = groupByPlace([
			entry('a', { placement: 'Participant', current: { group: 0, stillIn: true, place: 1 } }),
			entry('b', { placement: 'QL', current: { group: 0, stillIn: true, place: 1 } }),
			entry('c', {
				placement: 'FF',
				current: { group: 9, stillIn: false, place: 999, label: 'FF' }
			})
		]);
		expect(groups.map((g) => [g.label, g.entries.length])).toEqual([
			['Still in', 2],
			['FF', 1]
		]);
	});

	it('has no group without entries', () => {
		expect(groupByPlace([])).toEqual([]);
	});
});

it('colours the first three places and who is still in', () => {
	const color = (rest: Partial<CurrentStanding>) => placeColor(entry('a', rest));
	expect(color({ placementRank: 1 })).toContain('yellow');
	expect(color({ placementRank: 4 })).toBe('text-gray-100');
	expect(color({})).toBe('text-gray-100');
	expect(color({ current: { stillIn: true } as CurrentStanding['current'] })).toContain('emerald');
	expect(placeLabel(entry('a', { placement: '4th' }))).toBe('4th');
});
