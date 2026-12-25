import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureMedalsPath, getMedalSet, resolveIconPath } from './definitions.ts';
import { closeMedalsDb, configureMedalsDbPath, getStoredMedals } from './store.ts';
import { observeBeatmapScores, observeLeaderboard, observeProfile } from './observe.ts';
import { getMedalView } from './view.ts';
import { configureTournamentsDir } from '#lib/services/tournamentService.ts';

const EXAMPLE = path.resolve('examples/medals/medals.json');

describe('medal system', () => {
	let dir: string;
	let file: string;

	const write = (medals: unknown[]) => {
		fs.writeFileSync(
			file,
			JSON.stringify({ categories: [{ id: 'c', name: { en: 'Cat', fr: 'Cat' } }], medals })
		);
	};
	const def = (id: string, rule: unknown, extra: object = {}) => ({
		id,
		category: 'c',
		name: { en: `${id} en`, fr: `${id} fr` },
		description: { en: 'd', fr: 'd' },
		rule,
		...extra
	});
	const plays = (value: number) => ({
		type: 'player',
		all: [{ metric: 'playcount', op: '>=', value }]
	});
	const combo = (value: number) => ({
		type: 'score',
		all: [{ metric: 'combo', op: '>=', value }]
	});

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medals-'));
		file = path.join(dir, 'medals.json');
		configureMedalsPath(file);
		configureMedalsDbPath(path.join(dir, 'medals.db'));
		configureTournamentsDir(path.resolve('e2e/fixtures/tournaments'));
	});

	afterEach(() => {
		closeMedalsDb();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('ships a valid example set whose icons exist', () => {
		configureMedalsPath(EXAMPLE);
		const set = getMedalSet();
		expect(set?.medals.length).toBeGreaterThan(3);
		for (const medal of set!.medals) {
			if (medal.icon) expect(resolveIconPath(medal.icon)).not.toBeNull();
		}
	});

	it('is disabled without a file and writes no database', () => {
		observeLeaderboard(
			[{ UserId: 1, Username: 'a', OverallPlaycount: 5, OverallAccuracy: 1, Region: 'fr' }],
			{ type: 'pp', region: 'all', page: 1, limit: 50 }
		);
		expect(getMedalSet()).toBeNull();
		expect(fs.existsSync(path.join(dir, 'medals.db'))).toBe(false);
	});

	it('reloads the file when it changes and keeps the last good set if it breaks', () => {
		write([def('a', plays(1))]);
		expect(getMedalSet()?.medals).toHaveLength(1);
		write([def('a', plays(1)), def('b', plays(2))]);
		expect(getMedalSet()?.medals).toHaveLength(2);
		fs.writeFileSync(file, '{ nope');
		expect(getMedalSet()?.medals).toHaveLength(2);
	});

	it.each([
		['duplicate ids', [def('a', plays(1)), def('a', plays(2))]],
		['unknown category', [def('a', plays(1), { category: 'zzz' })]],
		[
			'unknown metric',
			[def('a', { type: 'player', all: [{ metric: 'nope', op: '>=', value: 1 }] })]
		],
		['unknown built-in', [def('a', { type: 'builtin', check: 'nope' })]],
		['icon with a path', [def('a', plays(1), { icon: '../secret.svg' })]]
	])('rejects %s', (_label, medals) => {
		write(medals);
		expect(getMedalSet()).toBeNull();
	});

	it('awards from a profile, keeping the earliest date across observations', () => {
		write([def('plays', plays(100)), def('combo', combo(500))]);
		const play = (id: number, PlayedDate: string) => ({
			ScoreId: id,
			MapCombo: 600,
			MapRank: 'A',
			MapMiss: 1,
			MapAccuracy: 0.9,
			MapPP: 10,
			MapScore: 5,
			PlayedDate,
			Mods: []
		});
		const profile = (date: string) => ({
			UserId: 7,
			OverallPlaycount: 150,
			OverallPP: 0,
			OverallScore: 1,
			OverallAccuracy: 1,
			GlobalRank: 0,
			CountryRank: 0,
			Top50Plays: [play(1, date)],
			Last50Scores: null
		});
		observeProfile(profile('2024-05-01T00:00:00Z'));
		observeProfile(profile('2023-01-01T00:00:00Z'));
		observeProfile(profile('2025-01-01T00:00:00Z'));

		const stored = new Map(getStoredMedals(7).map((s) => [s.medalId, s]));
		expect(stored.get('plays')?.achievedAt).toBeNull();
		expect(stored.get('combo')?.achievedAt).toBe(Date.parse('2023-01-01T00:00:00Z') / 1000);
	});

	it('awards every player on a beatmap page, with map rank only on the first score page', () => {
		write([
			def('first', { type: 'score', all: [{ metric: 'mapRank', op: '<=', value: 1 }] }),
			def('hd', { type: 'score', all: [{ metric: 'mods', op: 'includes', value: ['HD'] }] }),
			def('fast', { type: 'score', all: [{ metric: 'speed', op: '>=', value: 1.5 }] })
		]);
		const row = (uid: number, mods: unknown) => ({
			id: uid,
			uid,
			combo: 1,
			date: 100,
			mods,
			mark: 'A'
		});
		const rows = [
			row(1, [{ acronym: 'HD' }, { acronym: 'CS', settings: { rateMultiplier: 1.5 } }]),
			row(2, null)
		];
		observeBeatmapScores(rows as never, 'score', 0);
		expect(
			getStoredMedals(1)
				.map((s) => s.medalId)
				.sort()
		).toEqual(['fast', 'first', 'hd']);
		expect(getStoredMedals(2)).toEqual([]);

		observeBeatmapScores([row(3, null)] as never, 'date', 0);
		expect(getStoredMedals(3)).toEqual([]);
	});

	it('derives ranks from a main leaderboard page', () => {
		write([
			def('world', { type: 'player', all: [{ metric: 'globalRank', op: '<=', value: 51 }] }),
			def('home', { type: 'player', all: [{ metric: 'countryRank', op: '<=', value: 1 }] })
		]);
		const player = (UserId: number) => ({
			UserId,
			Username: 'x',
			OverallPP: 5,
			OverallPlaycount: 1,
			OverallAccuracy: 0.9,
			Region: 'fr'
		});
		observeLeaderboard([player(1), player(2)], {
			type: 'pp',
			region: 'all',
			page: 2,
			limit: 50
		});
		expect(getStoredMedals(1).map((s) => s.medalId)).toEqual(['world']);
		expect(getStoredMedals(2)).toEqual([]);

		observeLeaderboard([player(3)], { type: 'pp', region: 'FR', page: 1, limit: 50 });
		expect(getStoredMedals(3).map((s) => s.medalId)).toEqual(['home']);
	});

	it('remembers a collection between visits', () => {
		const maps = ['a'.repeat(32), 'b'.repeat(32)];
		write([
			def('both', {
				type: 'collect',
				all: [{ metric: 'map', op: 'in', value: maps }],
				count: 2
			})
		]);
		const row = (hash: string, date: number) => ({ id: date, uid: 9, date, hash, mods: null });

		observeBeatmapScores([row(maps[0], 100)] as never, 'score', 0);
		expect(getStoredMedals(9)).toEqual([]);
		observeBeatmapScores([row(maps[1], 200)] as never, 'score', 0);
		expect(getStoredMedals(9)).toMatchObject([{ medalId: 'both', achievedAt: 200 }]);
	});

	it('never sends the condition of a locked secret, hinted or not', () => {
		const hint = { en: 'a nudge', fr: 'un indice' };
		const secret = { secret: true, description: { en: 'CONDITION', fr: 'CONDITION' } };
		write([
			def('spoiler-teased', plays(999_999), { ...secret, hint }),
			def('spoiler-dark', plays(999_999), secret),
			def('spoiler-won', plays(1), { ...secret, hint })
		]);
		const locked = getMedalView(null, 'fr');
		const [teased, dark] = locked.categories[0].medals;
		expect(teased).toMatchObject({ name: 'spoiler-teased fr', hint: 'un indice' });
		expect(dark).toMatchObject({ name: null, hint: null });
		expect(JSON.stringify(locked)).not.toContain('CONDITION');
		expect(JSON.stringify(locked)).not.toContain('"spoiler-teased"');
		expect(new Set(locked.categories[0].medals.map((m) => m.id)).size).toBe(3);

		observeProfile({ UserId: 4, OverallPlaycount: 5 } as never);
		const [other, , won] = getMedalView(4, 'en').categories[0].medals;
		expect(other.description).toBeNull();
		expect(won).toMatchObject({ id: 'spoiler-won', earned: true, description: 'CONDITION' });
	});

	it('passes profile facts to built-in checks', () => {
		write([def('dated', { type: 'builtin', check: 'registration-anniversary' })]);
		observeProfile({
			UserId: 8,
			Registered: '2019-06-01T10:00:00.000Z',
			Top50Plays: [{ ScoreId: 1, PlayedDate: '2024-06-01T08:00:00.000Z' }],
			Last50Scores: []
		});
		expect(getStoredMedals(8).map((s) => s.medalId)).toEqual(['dated']);
	});

	it('never throws into the caller', () => {
		write([def('a', plays(1))]);
		configureMedalsDbPath(dir); // a directory cannot be opened as a database
		expect(() => observeProfile({ UserId: 1, OverallPlaycount: 5 })).not.toThrow();
		expect(() => observeProfile(null as never)).not.toThrow();
		expect(getMedalView(1, 'en').enabled).toBe(true);
	});

	it('builds a localized view with tournament medals and hidden secrets', () => {
		write([
			def('played', {
				type: 'tournament',
				all: [{ metric: 'editions', op: '>=', value: 1 }]
			}),
			def('hush', plays(999_999), { secret: true })
		]);
		const fixture = JSON.parse(
			fs.readFileSync('e2e/fixtures/tournaments/oddt-17.json', 'utf-8')
		) as { standings: Array<{ players: Array<{ uid?: number }> }> };
		const uid = fixture.standings.flatMap((s) => s.players).find((p) => p.uid)!.uid!;

		const view = getMedalView(uid, 'fr');
		const [played, hush] = view.categories[0].medals;
		expect(played).toMatchObject({ name: 'played fr', earned: true });
		expect(played.achievedAt).toBeGreaterThan(0);
		expect(hush).toMatchObject({ name: null, description: null, earned: false });
		expect(view.earnedCount).toBe(1);
		expect(view.total).toBe(2);
		expect(getMedalView(null, 'en').categories[0].medals[0].earned).toBe(false);
	});
});
