import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	configureTournamentsDir,
	getPlayerTournamentHistory,
	getTournamentBySlug,
	listTournaments
} from './tournamentService.ts';

describe('tournamentService', () => {
	let tempDir: string;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'osudroid-tournaments-'));
		configureTournamentsDir(tempDir);

		fs.writeFileSync(
			path.join(tempDir, 'oddt-17.json'),
			JSON.stringify({
				slug: 'oddt-17',
				name: 'osu!droid 17th Discord Tournament',
				shortName: 'ODDT 17',
				edition: 17,
				year: 2025,
				startDate: '2025-08-22',
				endDate: '2025-10-12',
				format: '1v1',
				status: 'completed',
				links: { sheet: 'https://example.com/sheet17' },
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						players: [{ uid: 406407, username: 'Asore', country: 'Russia', rank: 4 }]
					},
					{
						placement: '2nd',
						placementRank: 2,
						players: [{ uid: 177086, username: 'MG_hypervisk' }]
					}
				],
				staff: [
					{
						role: 'Host',
						players: [{ uid: 42, username: 'Mysterken' }],
						grantsBadge: true
					}
				],
				mappools: [
					{
						round: 'Grand Finals',
						maps: [{ slot: 'NM1', title: 'Test Map', beatmapsetId: 100, beatmapId: 200, sr: 7.2 }]
					}
				]
			})
		);

		fs.writeFileSync(
			path.join(tempDir, 'oddt-8.json'),
			JSON.stringify({
				slug: 'oddt-8',
				name: 'osu!droid 8th Discord Tournament',
				shortName: 'ODDT 8',
				edition: 8,
				year: 2020,
				startDate: '2019-12-28',
				endDate: '2020-02-22',
				format: 'team',
				status: 'completed',
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						teamName: 'Legacy Team',
						players: [{ username: 'LegacyWinner' }]
					}
				]
			})
		);

		// Invalid JSON should be skipped gracefully without crashing
		fs.writeFileSync(path.join(tempDir, 'invalid.json'), '{not valid');
	});

	afterEach(() => {
		configureTournamentsDir(path.resolve('data/tournaments'));
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('lists tournaments sorted newest edition first and supports filters', () => {
		const all = listTournaments();
		expect(all.tournaments.map((t) => t.slug)).toEqual(['oddt-17', 'oddt-8']);
		expect(all.years).toEqual([2025, 2020]);
		expect(all.formats).toEqual(['1v1', 'team']);
		expect(all.tournaments[0].podium).toHaveLength(2);
		expect(all.tournaments[0].mappoolCount).toBe(1);

		const byYear = listTournaments({ year: 2020 });
		expect(byYear.tournaments.map((t) => t.slug)).toEqual(['oddt-8']);

		const byPlayer = listTournaments({ q: 'asore' });
		expect(byPlayer.tournaments.map((t) => t.slug)).toEqual(['oddt-17']);
	});

	it('gets tournament details by slug case-insensitively', () => {
		expect(getTournamentBySlug('ODDT-17')?.name).toBe('osu!droid 17th Discord Tournament');
		expect(getTournamentBySlug('does-not-exist')).toBeNull();
	});

	it('resolves player history by UID, staff membership, and username fallback', () => {
		const uidHistory = getPlayerTournamentHistory(406407);
		expect(uidHistory).toHaveLength(1);
		expect(uidHistory[0]).toMatchObject({ slug: 'oddt-17', kind: 'player', placement: '1st' });

		const staffHistory = getPlayerTournamentHistory(42);
		expect(staffHistory).toHaveLength(1);
		expect(staffHistory[0]).toMatchObject({
			slug: 'oddt-17',
			kind: 'staff',
			staffRole: 'Host',
			grantsBadge: true
		});

		const legacyFallback = getPlayerTournamentHistory(999999, 'legacywinner');
		expect(legacyFallback).toHaveLength(1);
		expect(legacyFallback[0].slug).toBe('oddt-8');
	});
});
