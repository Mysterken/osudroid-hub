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
				tiebreakerSetId: 2314646,
				links: { sheet: 'https://example.com/sheet17' },
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						country: 'Russia',
						countryCode: 'RU',
						players: [
							{ uid: 406407, username: 'Asore', country: 'Russia', countryCode: 'RU', rank: 4 }
						]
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
						packUrl: 'https://mediafire.com/file/pack.zip',
						maps: [{ slot: 'NM1', title: 'Test Map', beatmapsetId: 100, beatmapId: 200, sr: 7.2 }]
					}
				],
				matches: [
					{
						id: 'GF-1',
						round: 'Grand Finals',
						bracket: 'grand_finals',
						teamA: 'Asore',
						teamB: 'MG_hypervisk',
						scoreA: 8,
						scoreB: 5,
						referee: 'Mysterken'
					}
				],
				qualifiers: [{ rank: 1, uid: 406407, username: 'Asore', totalScore: 10134022 }]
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
						players: [{ username: 'LegacyWinner' }, { uid: 406407, username: 'Asore' }]
					}
				]
			})
		);

		fs.writeFileSync(
			path.join(tempDir, 'oddt-19.json'),
			JSON.stringify({
				slug: 'oddt-19',
				name: 'osu!droid 19th Discord Tournament',
				shortName: 'ODDT 19',
				edition: 19,
				year: 2026,
				startDate: '2026-12-01',
				format: '1v1',
				status: 'upcoming',
				standings: [
					{
						placement: 'Registered',
						placementRank: 900,
						players: [{ uid: 406407, username: 'Asore' }]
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

	it('lists tournaments sorted newest edition first, derives TB banners, and builds Hall of Fame', () => {
		const all = listTournaments();
		expect(all.tournaments.map((t) => t.slug)).toEqual(['oddt-19', 'oddt-17', 'oddt-8']);
		expect(all.years).toEqual([2026, 2025, 2020]);
		expect(all.formats).toEqual(['1v1', 'team']);
		expect(all.tournaments[1].bannerUrl).toBe(
			'https://assets.ppy.sh/beatmaps/2314646/covers/cover@2x.jpg'
		);
		expect(all.tournaments[1]).toMatchObject({
			mappoolCount: 1,
			matchCount: 1,
			staffCount: 1,
			hasQualifiers: true,
			hasBracket: true
		});

		// Upcoming tournaments must not inflate Hall of Fame appearances
		expect(all.hallOfFame[0]).toMatchObject({
			uid: 406407,
			username: 'Asore',
			titles: 2,
			podiums: 2,
			appearances: 2
		});

		const byYear = listTournaments({ year: 2020 });
		expect(byYear.tournaments.map((t) => t.slug)).toEqual(['oddt-8']);

		const byPlayer = listTournaments({ q: 'asore' });
		expect(byPlayer.tournaments.map((t) => t.slug)).toEqual(['oddt-19', 'oddt-17', 'oddt-8']);
	});

	it('gets tournament details by slug with derived bannerUrl', () => {
		const found = getTournamentBySlug('ODDT-17');
		expect(found?.name).toBe('osu!droid 17th Discord Tournament');
		expect(found?.bannerUrl).toBe('https://assets.ppy.sh/beatmaps/2314646/covers/cover@2x.jpg');
		expect(getTournamentBySlug('does-not-exist')).toBeNull();
	});

	it('resolves player history by UID, staff membership, and username fallback', () => {
		const uidHistory = getPlayerTournamentHistory(406407);
		expect(uidHistory).toHaveLength(3);
		expect(uidHistory[1]).toMatchObject({ slug: 'oddt-17', kind: 'player', placement: '1st' });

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
