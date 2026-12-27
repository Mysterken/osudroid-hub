import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
	configureTournamentsDir,
	getPlayerTournamentHistory,
	listTournaments
} from '../tournamentService.ts';
import { tournamentTotals } from './evaluate.ts';
import { getTournamentFacts } from './tournamentFacts.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'facts-'));

const match = (round: string, uid: number, extra: object = {}) => ({
	round,
	teamA: 'Alpha',
	teamB: 'Beta',
	scoreA: 1,
	scoreB: 0,
	maps: [{ playerScoresA: [{ uid, username: 'Alpha', score: 1, ...extra }] }]
});

fs.writeFileSync(
	path.join(dir, 'oddt-1.json'),
	JSON.stringify({
		slug: 'oddt-1',
		name: 'Test',
		shortName: 'T1',
		edition: 1,
		year: 2030,
		startDate: '2030-01-01',
		format: '1v1',
		status: 'completed',
		links: {},
		standings: [],
		matches: [
			match('Qualifiers', 1, { miss: 0 }),
			match('Finals', 2, { rank: 'S' }),
			match('Finals', 3, { miss: 2 })
		]
	})
);
// A score ranking is always unofficial: even its podium must stay out of the medals
fs.mkdirSync(path.join(dir, 'unofficial'));
fs.writeFileSync(
	path.join(dir, 'unofficial', 'ladder.json'),
	JSON.stringify({
		slug: 'ladder',
		name: 'Ladder',
		shortName: 'LD',
		year: 2030,
		startDate: '2030-02-01',
		format: 'ranking',
		status: 'completed',
		standings: [
			{ placement: '1st', placementRank: 1, players: [{ uid: 500, username: 'Ladder' }] }
		],
		// Twenty ranked players: only the first is on a podium
		ranking: Array.from({ length: 20 }, (_, i) => ({
			rank: i + 1,
			uid: 500 + i,
			username: `Ladder${i}`,
			score: 9 - i / 10
		}))
	})
);
configureTournamentsDir(dir);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('tournament match facts', () => {
	const totals = (uid: number) => tournamentTotals(getTournamentFacts(uid));

	it('gives nothing for an unofficial score ranking, to its winner or anyone ranked', () => {
		expect(listTournaments().hallOfFame.map((e) => e.username)).not.toContain('Ladder');
		for (let uid = 500; uid < 520; uid++) {
			// The profile history has it, so the medals must be the ones leaving it out
			expect(getPlayerTournamentHistory(uid)).toHaveLength(1);
			expect(getTournamentFacts(uid)).toEqual([]);
		}
		expect(totals(512)).toMatchObject({ editions: 0, wins: 0, podiums: 0, matchScores: 0 });
		expect(totals(512).bestPlacement).toBeUndefined();
	});

	it('does not count a qualifiers map as played without a miss', () => {
		expect(totals(1)).toMatchObject({ matchScores: 1, flawlessMatchScores: 0 });
	});

	it('counts an S rank in a match, and no map with misses', () => {
		expect(totals(2)).toMatchObject({ matchScores: 1, flawlessMatchScores: 1 });
		expect(totals(3)).toMatchObject({ matchScores: 1, flawlessMatchScores: 0 });
	});
});
