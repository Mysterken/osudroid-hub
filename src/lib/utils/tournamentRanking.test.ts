import { describe, expect, it } from 'vitest';
import { getRankingGrades, getRankingProfileUid, ordinal } from './tournamentRanking.ts';

const entry = { rank: 1, username: 'A', score: 8.5 };

describe('getRankingProfileUid', () => {
	it('links the account that played, unless another one or none is given', () => {
		expect(getRankingProfileUid({ ...entry, uid: 1 })).toBe(1);
		expect(getRankingProfileUid({ ...entry, uid: 1, profileUid: 2 })).toBe(2);
		expect(getRankingProfileUid({ ...entry, profileUid: 2 })).toBe(2);
		expect(getRankingProfileUid({ ...entry, uid: 1, profileUid: null })).toBeUndefined();
		expect(getRankingProfileUid(entry)).toBeUndefined();
	});
});

describe('ordinal', () => {
	it('writes ranking positions', () => {
		expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 111].map(ordinal)).toEqual(
			'1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 111th'.split(' ')
		);
	});
});

describe('getRankingGrades', () => {
	it('lists each grade once, best first, and none for an ungraded ranking', () => {
		const graded = ['Gold', 'Silver', 'Silver'].map((grade) => ({ ...entry, grade }));
		expect(getRankingGrades([...graded, entry])).toEqual(['Gold', 'Silver']);
		expect(getRankingGrades([entry])).toEqual([]);
	});
});
