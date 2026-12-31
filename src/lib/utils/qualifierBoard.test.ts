import { describe, expect, it } from 'vitest';
import { createQualifierBoard, modOfSlot, type QualifierEntry } from './qualifierBoard.ts';

function entry(
	rank: number,
	username: string,
	scores: Record<string, number | undefined>,
	rest: Partial<QualifierEntry> = {}
): QualifierEntry {
	const known = Object.values(scores).filter((score) => score !== undefined);
	return {
		rank,
		username,
		totalScore: known.reduce((sum, score) => sum + score, 0) || undefined,
		mapScores: Object.fromEntries(Object.entries(scores).map(([slot, score]) => [slot, { score }])),
		...rest
	};
}
const names = (list: QualifierEntry[]) => list.map((e) => e.username);

const ann = entry(1, 'ann', { NM1: 900, NM2: 700, HD: 500 });
const ben = entry(2, 'ben', { NM1: 800, NM2: 750, HD: 500 });
const cat = entry(3, 'cat', { NM1: 800, NM2: undefined, HD: 400 });
const dan = entry(4, 'dan', { NM1: 100, HD: 600 });
const eve = entry(5, 'eve', {});
const field = [ann, ben, cat, dan, eve];

describe('qualifier board', () => {
	const board = createQualifierBoard(field);

	it('reads the mods and their maps from the scores', () => {
		expect(board.mods).toEqual([
			{ mod: 'NM', slots: ['NM1', 'NM2'] },
			{ mod: 'HD', slots: ['HD'] }
		]);
		expect(modOfSlot('BR10')).toBe('BR');
		expect(modOfSlot('NM 2')).toBe('NM');
	});

	it('orders the maps of a mod by number and keeps them together', () => {
		const { mods } = createQualifierBoard([
			entry(1, 'a', { NM1: 1, HD: 1, NM10: 1 }),
			entry(2, 'b', { NM2: 1 })
		]);
		expect(mods).toEqual([
			{ mod: 'NM', slots: ['NM1', 'NM2', 'NM10'] },
			{ mod: 'HD', slots: ['HD'] }
		]);
	});

	it('sorts by total, by a whole mod and by one map', () => {
		expect(names(board.sort(field, 'total'))).toEqual(['ann', 'ben', 'cat', 'dan', 'eve']);
		expect(names(board.sort(field, 'mod:NM'))).toEqual(['ann', 'ben', 'cat', 'dan', 'eve']);
		expect(names(board.sort(field, 'slot:NM2'))).toEqual(['ben', 'ann', 'cat', 'dan', 'eve']);
		expect(board.valueOf(ben, 'mod:NM')).toBe(1550);
	});

	it('keeps those without a score at the end in both directions', () => {
		expect(names(board.sort(field, 'slot:NM2', true))).toEqual(['ann', 'ben', 'cat', 'dan', 'eve']);
		expect(board.valueOf(eve, 'mod:NM')).toBeUndefined();
		expect(board.rankOf(cat, 'slot:NM2')).toBeUndefined();
	});

	it('gives ties the same rank and skips the next one', () => {
		expect(field.map((e) => board.rankOf(e, 'slot:NM1'))).toEqual([1, 2, 2, 4, undefined]);
		expect(field.map((e) => board.rankOf(e, 'slot:HD'))).toEqual([2, 2, 4, 1, undefined]);
	});

	it('ranks a mod with one map like that map', () => {
		for (const e of field) {
			expect(board.valueOf(e, 'mod:HD')).toBe(board.valueOf(e, 'slot:HD'));
			expect(board.rankOf(e, 'mod:HD')).toBe(board.rankOf(e, 'slot:HD'));
		}
	});

	it('lists the top 3 maps of an entrant, best first', () => {
		expect(board.topSlots(ann)).toEqual([
			{ slot: 'NM1', rank: 1 },
			{ slot: 'NM2', rank: 2 },
			{ slot: 'HD', rank: 2 }
		]);
		expect(board.topSlots(eve)).toEqual([]);
	});

	it('counts a rank whose score the sheet has lost', () => {
		const a = entry(1, 'a', { NM1: 50 }, { mapScores: { NM1: { score: 50, rank: 2 } } });
		const b = entry(2, 'b', {}, { mapScores: { NM1: { rank: 1 } } });
		const lost = createQualifierBoard([a, b]);
		expect(lost.rankOf(a, 'slot:NM1')).toBe(2);
		expect(lost.rankOf(b, 'slot:NM1')).toBeUndefined();
	});

	it('puts the lowest sum first where places are added up', () => {
		const places = [1, 2, 3].map((rank) => entry(rank, `p${rank}`, {}, { zSum: rank * 10 }));
		const byPlaces = createQualifierBoard(places);
		expect(names(byPlaces.sort(places, 'total'))).toEqual(['p1', 'p2', 'p3']);
		expect(byPlaces.rankOf(places[0], 'total')).toBe(1);

		const sums = [1, 2, 3].map((rank) => entry(rank, `s${rank}`, {}, { zSum: 5 - 3 * rank }));
		const bySums = createQualifierBoard(sums);
		expect(names(bySums.sort(sums, 'total'))).toEqual(['s1', 's2', 's3']);
	});

	it('knows when the seeds do not follow the total', () => {
		expect(board.isSeededByTotal).toBe(true);
		expect(
			createQualifierBoard([entry(1, 'a', { NM1: 1 }), entry(2, 'b', { NM1: 2 })])
		).toHaveProperty('isSeededByTotal', false);
	});

	it('works without any map score', () => {
		const bare = createQualifierBoard([{ rank: 1, username: 'a' }]);
		expect(bare.mods).toEqual([]);
		expect(bare.rankOf({ rank: 1, username: 'a' }, 'total')).toBeUndefined();
	});
});
