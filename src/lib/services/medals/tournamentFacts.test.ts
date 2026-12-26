import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { configureTournamentsDir } from '../tournamentService.ts';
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
configureTournamentsDir(dir);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('tournament match facts', () => {
	const totals = (uid: number) => tournamentTotals(getTournamentFacts(uid));

	it('does not count a qualifiers map as played without a miss', () => {
		expect(totals(1)).toMatchObject({ matchScores: 1, flawlessMatchScores: 0 });
	});

	it('counts an S rank in a match, and no map with misses', () => {
		expect(totals(2)).toMatchObject({ matchScores: 1, flawlessMatchScores: 1 });
		expect(totals(3)).toMatchObject({ matchScores: 1, flawlessMatchScores: 0 });
	});
});
