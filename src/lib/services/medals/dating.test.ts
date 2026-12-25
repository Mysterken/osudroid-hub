import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '#lib/services/cache.ts';
import { noteUpstreamRequest, resetUpstreamBudget } from '#lib/utils/upstreamBudget.ts';
import { POST } from '../../../routes/api/users/[id]/analytics/+server.ts';
import {
	dateFromScan,
	datePlaycountMedals,
	LOOKUPS_PER_MINUTE,
	resetDatingLimits
} from './dating.ts';
import { configureMedalsPath } from './definitions.ts';
import { closeMedalsDb, configureMedalsDbPath, getStoredMedals, saveAwards } from './store.ts';
import { getMedalView } from './view.ts';

const at = (iso: string) => Date.parse(iso) / 1000;
const REGISTERED = at('2020-01-01T00:00:00Z');
const day = (n: number) => REGISTERED + n * 86400;

describe('reached-by dates', () => {
	let dir: string;
	let uid = 100;
	let pages: number[];
	let historyDown: boolean;

	/** A player with 250 maps, one a day, so the nth was set on day n. */
	const history = Array.from({ length: 250 }, (_, i) => ({ date: day(250 - i), score: 100 }));
	const scan = history.map((row) => ({ ...row }));

	const def = (id: string, metric: string, value: number) => ({
		id,
		category: 'c',
		name: { en: id, fr: id },
		description: { en: 'd', fr: 'd' },
		rule: { type: 'player', all: [{ metric, op: '>=', value }] }
	});

	const write = (medals: unknown[]) => {
		const file = path.join(dir, 'medals.json');
		const categories = [{ id: 'c', name: { en: 'Cat', fr: 'Cat' } }];
		fs.writeFileSync(file, JSON.stringify({ categories, medals }));
		configureMedalsPath(file);
	};

	const stored = (id: string) => getStoredMedals(uid).find((m) => m.medalId === id);
	const earn = (...ids: string[]) => saveAwards([{ uid, awards: ids.map((id) => ({ id })) }]);

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dating-'));
		write([
			def('plays-10', 'playcount', 10),
			def('plays-200', 'playcount', 200),
			def('score-5000', 'rankedScore', 5000)
		]);
		configureMedalsDbPath(path.join(dir, 'medals.db'));
		resetDatingLimits();
		clearCache();
		resetUpstreamBudget();
		uid++;
		pages = [];
		historyDown = false;
		vi.stubGlobal('fetch', async (input: string) => {
			const url = new URL(input);
			if (url.pathname.includes('profile-uid')) {
				return Response.json({
					UserId: uid,
					Username: 'p',
					OverallPlaycount: 250,
					OverallScore: 25_000,
					Registered: new Date(REGISTERED * 1000).toISOString(),
					Top50Plays: [],
					Last50Scores: []
				});
			}
			if (historyDown) return new Response('', { status: 500 });
			const page = Number(url.searchParams.get('page'));
			pages.push(page);
			return Response.json(history.slice(page * 100, (page + 1) * 100));
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		closeMedalsDb();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('reads one page per threshold, once, and says "reached by"', async () => {
		earn('plays-10', 'plays-200');
		await datePlaycountMedals(uid);
		expect(stored('plays-10')?.achievedAt).toBe(day(10));
		expect(stored('plays-200')?.achievedAt).toBe(day(200));
		expect(pages).toEqual([2, 0]);

		clearCache();
		await datePlaycountMedals(uid);
		expect(pages).toHaveLength(2);
		const medals = getMedalView(uid, 'en').categories[0].medals;
		expect(medals.find((m) => m.id === 'plays-10')?.milestone).toBe(true);
	});

	it('never dates a medal that was not earned', async () => {
		await datePlaycountMedals(uid);
		await dateFromScan(uid, scan);
		expect(getStoredMedals(uid)).toEqual([]);
		expect(pages).toEqual([]);
	});

	it('asks nothing while pages are using the allowance', async () => {
		earn('plays-10');
		for (let i = 0; i < 10; i++) noteUpstreamRequest();
		await datePlaycountMedals(uid);
		expect(pages).toEqual([]);
		resetUpstreamBudget();
		await datePlaycountMedals(uid);
		expect(stored('plays-10')?.achievedAt).toBe(day(10));
	});

	it('stays within the upstream budget', async () => {
		write(Array.from({ length: 7 }, (_, i) => def(`far-${i}`, 'playcount', i * 30 + 20)));
		earn(...Array.from({ length: 7 }, (_, i) => `far-${i}`));
		await datePlaycountMedals(uid);
		// Thresholds sharing a page cost one request
		expect(pages.length).toBeLessThanOrEqual(LOOKUPS_PER_MINUTE);
		expect(new Set(pages).size).toBe(pages.length);
	});

	it('prefers the server date to a scanned one', async () => {
		earn('plays-10');
		await dateFromScan(
			uid,
			scan.map((row) => ({ ...row, date: day(1) }))
		);
		expect(stored('plays-10')?.achievedAt).toBe(day(10));
	});

	it('dates ranked score from a scan, and only ever earlier', async () => {
		earn('score-5000');
		await dateFromScan(uid, scan);
		expect(stored('score-5000')?.achievedAt).toBe(day(50));
		resetDatingLimits();
		await dateFromScan(
			uid,
			scan.map((row) => ({ ...row, date: row.date + 30 * 86400 }))
		);
		expect(stored('score-5000')?.achievedAt).toBe(day(50));
	});

	it('moves a tenure medal earlier from a scan, and never awards one', async () => {
		const tenure = { ...def('tenured', 'playcount', 1), rule: { type: 'tenure', years: 1 } };
		write([def('plays-10', 'playcount', 10), tenure]);
		const later = scan.map((row) => ({ ...row, date: row.date + 300 * 86400 }));
		earn('plays-10');
		await dateFromScan(uid, later);
		expect(stored('tenured')).toBeUndefined();

		earn('tenured');
		resetDatingLimits();
		await dateFromScan(uid, later);
		// The first row a year or more after registering, 2020 being a leap year
		expect(stored('tenured')?.achievedAt).toBe(day(366));
	});

	it('takes a play count date from a scan only when the lookup fails', async () => {
		historyDown = true;
		earn('plays-10');
		await dateFromScan(uid, scan);
		expect(stored('plays-10')?.achievedAt).toBe(day(10));

		// The server has its say once upstream answers again
		historyDown = false;
		resetDatingLimits();
		clearCache();
		await datePlaycountMedals(uid);
		expect(stored('plays-10')?.achievedAt).toBe(day(10));
		// plays-10 sits on the last page of the history
		expect(pages).toContain(2);
	});

	it('ignores a partial scan, which does not use up the turn of a real one', async () => {
		earn('score-5000');
		await dateFromScan(uid, [{ score: 20_000, date: day(1) }]);
		await dateFromScan(uid, scan.slice(0, 200));
		expect(stored('score-5000')?.achievedAt).toBeNull();

		await dateFromScan(uid, scan);
		expect(stored('score-5000')?.achievedAt).toBe(day(50));
	});

	it('keeps scanned dates apart, so that deleting them undoes them', async () => {
		earn('score-5000');
		await dateFromScan(uid, scan);
		closeMedalsDb();
		const database = new DatabaseSync(path.join(dir, 'medals.db'));
		expect(
			database
				.prepare("SELECT achieved_at AS at FROM player_medals WHERE medal_id = 'score-5000'")
				.get()
		).toEqual({
			at: null
		});
		database.exec('DELETE FROM medal_scan_dates');
		database.close();
		expect(stored('score-5000')?.achievedAt).toBeNull();
	});

	it.each([
		['more score than the profile', scan.map((r) => ({ ...r, score: 1_000 }))],
		['more maps than the play count', [...scan, ...scan]],
		['dates before registration', scan.map((r) => ({ ...r, date: REGISTERED - 1 }))],
		['dates in the future', scan.map((r) => ({ ...r, date: day(100_000) }))],
		['no dates', scan.map((r) => ({ score: r.score }))]
	])('ignores a scan with %s', async (_label, forged) => {
		earn('score-5000');
		await dateFromScan(uid, forged);
		expect(stored('score-5000')?.achievedAt).toBeNull();
	});

	it('refuses malformed scanner uploads', async () => {
		for (const best of [{ score: -1, date: day(1) }, { score: 1, date: 'yesterday' }, null]) {
			const response = await POST({
				params: { id: String(uid) },
				request: new Request('http://localhost', {
					method: 'POST',
					body: JSON.stringify({ bestScores: { a: best } })
				})
			} as never);
			expect(response.status).toBe(400);
		}
	});
});
