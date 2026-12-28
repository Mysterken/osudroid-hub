import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	configureTournamentsDir,
	getPlayerTournamentHistory,
	getTournamentBySlug,
	getTournamentUidAliases,
	listTournaments
} from './tournamentService.ts';
import { getPlayerBadges } from './badgeService.ts';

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

	it('merges runtime entity and edition overrides and auto-links 2v2 match rosters', () => {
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
				format: '2v2',
				status: 'completed',
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						teamName: 'Legacy Team',
						players: [{ username: 'LegacyWinner' }, { uid: 406407, username: 'Asore' }]
					},
					{
						placement: '2nd',
						placementRank: 2,
						teamName: 'Second Team',
						players: [{ username: 'OldNick' }, { uid: 177086, username: 'MG_hypervisk' }]
					}
				],
				mappools: [
					{
						round: 'Grand Finals',
						maps: [{ slot: 'TB', title: 'xi - Ascension to Heaven [Death]' }]
					}
				],
				matches: [
					{
						id: 'GF-1',
						round: 'Grand Finals',
						bracket: 'grand_finals',
						teamA: 'Legacy Team',
						teamB: 'Second Team',
						scoreA: 6,
						scoreB: 4
					}
				]
			})
		);

		const beforeOverride = getTournamentBySlug('oddt-8');
		expect(beforeOverride?.tiebreakerSetId).toBeUndefined();
		expect(beforeOverride?.matches?.[0].playersA).toBeUndefined();

		const overridesDir = path.join(tempDir, 'overrides');
		fs.mkdirSync(overridesDir, { recursive: true });
		fs.writeFileSync(
			path.join(overridesDir, 'entities.json'),
			JSON.stringify({
				players: {
					legacywinner: { uid: 77777, username: 'LegacyWinner', countryCode: 'JP' },
					newname: { uid: 88888, username: 'NewName', countryCode: 'KR', aliases: ['OldNick'] },
					asore: { uid: 406407, username: 'Asore', countryCode: 'RU' }
				},
				beatmaps: {
					'xi - ascension to heaven [death]': {
						beatmapId: 111222,
						beatmapsetId: 555666,
						sr: 6.42,
						confidence: 'high'
					}
				}
			})
		);
		fs.writeFileSync(
			path.join(overridesDir, 'oddt-8.json'),
			JSON.stringify({
				description: 'Custom overridden edition note',
				mappoolPatches: {
					'Grand Finals': { packUrl: 'https://example.com/gf-pack.zip' }
				}
			})
		);

		const merged = getTournamentBySlug('oddt-8');
		expect(merged?.description).toBe('Custom overridden edition note');
		expect(merged?.tiebreakerSetId).toBe(555666);
		expect(merged?.bannerUrl).toBe('https://assets.ppy.sh/beatmaps/555666/covers/cover@2x.jpg');
		expect(merged?.mappools?.[0].packUrl).toBe('https://example.com/gf-pack.zip');
		expect(merged?.mappools?.[0].maps[0]).toMatchObject({
			beatmapId: 111222,
			beatmapsetId: 555666,
			sr: 6.42,
			url: 'https://osu.ppy.sh/beatmapsets/555666#osu/111222'
		});
		expect(merged?.standings[0].countryCode).toBe('JP');
		expect(merged?.standings[1].players[0].uid).toBe(88888);
		expect(merged?.matches?.[0].playersA?.map((p) => p.uid)).toEqual([77777, 406407]);
		expect(merged?.matches?.[0].playersB?.map((p) => p.uid)).toEqual([88888, 177086]);
		expect(merged?.matches?.[0].countryA).toBe('JP');
	});

	it('discovers unofficial/ tournaments, tags category, and excludes them from official Hall of Fame', () => {
		const unofficialDir = path.join(tempDir, 'unofficial');
		fs.mkdirSync(unofficialDir, { recursive: true });
		fs.writeFileSync(
			path.join(unofficialDir, 'community-cup.json'),
			JSON.stringify({
				slug: 'community-cup',
				name: 'Community Spring Cup',
				shortName: 'CSC',
				year: 2026,
				startDate: '2026-04-01',
				format: '1v1',
				status: 'completed',
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						players: [{ uid: 99999, username: 'CommunityChamp', countryCode: 'FR' }]
					}
				],
				matches: [
					{
						id: 'GF-1',
						round: 'Grand Finals',
						bracket: 'grand_finals',
						teamA: 'CommunityChamp',
						teamB: 'Challenger',
						scoreA: 7,
						scoreB: 5
					}
				]
			})
		);

		const all = listTournaments();
		const cupSummary = all.tournaments.find((t) => t.slug === 'community-cup');
		expect(cupSummary?.category).toBe('unofficial');
		expect(all.tournaments.find((t) => t.slug === 'oddt-17')?.category).toBe('official');
		expect(all.hallOfFame.some((e) => e.username === 'CommunityChamp')).toBe(false);

		const onlyUnofficial = listTournaments({ category: 'unofficial' });
		expect(onlyUnofficial.tournaments.map((t) => t.slug)).toEqual(['community-cup']);

		const fullCup = getTournamentBySlug('community-cup');
		expect(fullCup?.category).toBe('unofficial');
	});

	it('serves a score ranking: field size, search, profile history and Hall of Fame', () => {
		const unofficialDir = path.join(tempDir, 'unofficial');
		fs.mkdirSync(unofficialDir, { recursive: true });
		fs.writeFileSync(
			path.join(unofficialDir, 'score-ladder.json'),
			JSON.stringify({
				slug: 'score-ladder',
				name: 'Score Ladder',
				shortName: 'LADDER',
				year: 2024,
				startDate: '2024-01-01',
				format: 'ranking',
				status: 'completed',
				participantCount: 57,
				standings: [
					{ placement: '1st', placementRank: 1, players: [{ uid: 501, username: 'LadderTop' }] }
				],
				ranking: [
					{ rank: 1, uid: 501, username: 'LadderTop', score: 9.1, grade: 'Gold' },
					{ rank: 2, uid: 502, profileUid: null, username: 'GoneAccount', score: 8.4 },
					{ rank: 3, profileUid: 503, username: 'OldName', score: 8.2 },
					{
						rank: 13,
						uid: 504,
						profileUid: 505,
						username: 'Thirteenth',
						score: 7.1,
						grade: 'Silver'
					}
				]
			})
		);

		const all = listTournaments();
		const summary = all.tournaments.find((t) => t.slug === 'score-ladder');
		expect(summary).toMatchObject({
			category: 'unofficial',
			format: 'ranking',
			participantCount: 57,
			matchCount: 0,
			hasBracket: false,
			hasQualifiers: false
		});
		expect(all.hallOfFame.some((e) => e.username === 'LadderTop')).toBe(false);
		expect(listTournaments({ q: 'oldname' }).tournaments.map((t) => t.slug)).toEqual([
			'score-ladder'
		]);
		expect(getPlayerTournamentHistory(501)[0]).toMatchObject({ grade: 'Gold', gradeTier: 0 });
		expect(getPlayerTournamentHistory(504)[0]).toMatchObject({ grade: 'Silver', gradeTier: 1 });
		expect(getPlayerTournamentHistory(503)[0]).not.toHaveProperty('grade');
		// On the podium and in the ranking, but listed once
		expect(getPlayerTournamentHistory(501)).toMatchObject([
			{ slug: 'score-ladder', placement: '1st', placementRank: 1, participantCount: 57 }
		]);
		expect(getPlayerBadges(501).map((b) => b.id)).toEqual(['tournament-score-ladder-1st']);
		expect(getPlayerBadges(504)).toEqual([]);
		// The account that played and the one used now both find the place
		for (const uid of [504, 505]) {
			expect(getPlayerTournamentHistory(uid)).toMatchObject([
				{
					kind: 'player',
					placement: '13th',
					placementRank: 13,
					participantCount: 57,
					highlightName: 'Thirteenth'
				}
			]);
		}
		// Matched by uid only: a name alone claims nothing
		expect(getPlayerTournamentHistory(999, 'Thirteenth')).toEqual([]);
		expect(getTournamentBySlug('score-ladder')?.ranking).toHaveLength(4);
	});

	it('indexes canonical usernames and aliases from entities.json for archive search', () => {
		const overridesDir = path.join(tempDir, 'overrides');
		fs.mkdirSync(overridesDir, { recursive: true });
		fs.writeFileSync(
			path.join(overridesDir, 'entities.json'),
			JSON.stringify({
				players: {
					epreuwus: {
						uid: 20346,
						username: 'epreuwus',
						aliases: ['apllous']
					}
				}
			})
		);
		fs.writeFileSync(
			path.join(tempDir, 'oddt-1.json'),
			JSON.stringify({
				slug: 'oddt-1',
				name: 'osu!droid 1st Discord Tournament',
				shortName: 'ODDT 1',
				edition: 1,
				year: 2017,
				startDate: '2017-06-20',
				format: '1v1',
				status: 'completed',
				standings: [
					{
						placement: '1st',
						placementRank: 1,
						players: [{ username: 'apllous' }]
					}
				]
			})
		);

		const byCurrentName = listTournaments({ q: 'epreuwus' });
		expect(byCurrentName.tournaments.map((t) => t.slug)).toEqual(['oddt-1']);

		const byOldName = listTournaments({ q: 'apllous' });
		expect(byOldName.tournaments.map((t) => t.slug)).toEqual(['oddt-1']);

		const loaded = getTournamentBySlug('oddt-1');
		expect(loaded).not.toBeNull();
		expect(getTournamentUidAliases(loaded!)).toEqual({
			20346: ['epreuwus']
		});
	});
});

describe('unofficial tournaments', () => {
	let dir: string;
	const event = {
		slug: 'side-event',
		name: 'Side Event',
		shortName: 'Side',
		year: 2019,
		startDate: '2019-01-01',
		format: '1v1',
		status: 'completed',
		standings: [{ placement: '1st', placementRank: 1, players: [{ username: 'Nick' }] }]
	};

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osudroid-unofficial-'));
		fs.mkdirSync(path.join(dir, 'unofficial'));
		fs.mkdirSync(path.join(dir, 'overrides'));
		fs.writeFileSync(path.join(dir, 'unofficial', 'side-event.json'), JSON.stringify(event));
		fs.writeFileSync(
			path.join(dir, 'overrides', 'entities.json'),
			JSON.stringify({ players: { nick: { uid: 7, username: 'Nick' } } })
		);
		configureTournamentsDir(dir);
	});

	afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

	it('does not link a player to a profile by name alone', () => {
		expect(getTournamentBySlug('side-event')?.standings[0]?.players[0]?.uid).toBeUndefined();
		expect(getPlayerTournamentHistory(7, 'Nick')).toEqual([]);
	});
});
