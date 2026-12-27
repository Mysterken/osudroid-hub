import { describe, expect, it } from 'vitest';
import { getRankingProfileUid } from './tournamentRanking.ts';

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
