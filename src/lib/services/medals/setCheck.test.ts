import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '#lib/services/cache.ts';
import { noteUpstreamRequest, resetUpstreamBudget } from '#lib/utils/upstreamBudget.ts';
import { configureMedalsPath } from './definitions.ts';
import {
	JOBS_PER_CLIENT_PER_HOUR,
	MAX_MISSES,
	MAX_QUEUED,
	PLAYER_COOLDOWN_MS,
	queueSetCheck,
	REQUEST_EVERY_MS,
	resetSetChecks
} from './setCheck.ts';
import { closeMedalsDb, configureMedalsDbPath, getStoredMedals } from './store.ts';
import { getMedalView } from './view.ts';

const hash = (n: number) => n.toString(16).padStart(32, '0');
const START = Date.parse('2022-01-01T00:00:00Z') / 1000;
/** Row `n` of the history was played `n` minutes after the start. */
const row = (n: number) => ({
	id: n + 1,
	uid: 0,
	hash: hash(n),
	date: START + n * 60,
	mods: null
});

describe('set checks', () => {
	let dir: string;
	let uid = 500;
	let history: ReturnType<typeof row>[];
	let pages: number[];
	let down: boolean;

	const medal = (id: string, sets: string[][]) => ({
		id,
		category: 'c',
		name: { en: id, fr: id },
		description: { en: 'd', fr: 'd' },
		rule: { type: 'sets', sets }
	});

	const write = (medals: unknown[]) => {
		const file = path.join(dir, 'medals.json');
		const categories = [{ id: 'c', name: { en: 'Cat', fr: 'Cat' } }];
		fs.writeFileSync(file, JSON.stringify({ categories, medals }));
		configureMedalsPath(file);
	};

	/** What a scan of `rows` claims. */
	const scan = (rows: Array<{ hash: string; date: number }>) =>
		Object.fromEntries(rows.map(({ hash, date }) => [hash, { date }]));
	const view = () => getMedalView(uid, 'en').categories[0].medals;
	const run = () => vi.advanceTimersByTimeAsync(REQUEST_EVERY_MS * 20);

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sets-'));
		// Sets of one or two difficulties, at both ends of a history of 250 plays
		write([
			medal('one', [[hash(240), hash(9000)], [hash(230)], [hash(10)]]),
			medal('two', [[hash(230)], [hash(8000)]])
		]);
		configureMedalsDbPath(path.join(dir, 'medals.db'));
		resetSetChecks();
		clearCache();
		resetUpstreamBudget();
		uid++;
		history = Array.from({ length: 250 }, (_, i) => row(i));
		pages = [];
		down = false;
		vi.useFakeTimers();
		vi.stubGlobal('fetch', async (input: string) => {
			const page = Number(new URL(input).searchParams.get('page'));
			pages.push(page);
			if (down) return new Response('', { status: 429 });
			const newestFirst = [...history].sort((a, b) => b.date - a.date);
			return Response.json(newestFirst.slice(page * 100, (page + 1) * 100));
		});
	});

	afterEach(() => {
		resetSetChecks();
		vi.useRealTimers();
		vi.unstubAllGlobals();
		closeMedalsDb();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('confirms from upstream, one page for many sets, and shows progress', async () => {
		expect(queueSetCheck(uid, 'a', scan(history))).toBe(true);
		await run();
		expect(pages).toEqual([0, 2]);
		expect(getStoredMedals(uid).map((m) => m.medalId)).toEqual(['one']);
		expect(view().map((m) => [m.id, m.progress, m.milestone])).toEqual([
			['one', null, true],
			['two', { current: 1, target: 2 }, false]
		]);
		// Dated by the last set completed
		expect(view()[0].achievedAt).toBe(START + 240 * 60);
	});

	it('follows scores which new plays have pushed to a later page', async () => {
		const claimed = scan(history);
		history.push(...Array.from({ length: 95 }, (_, i) => row(1000 + i)));
		queueSetCheck(uid, 'a', claimed);
		await run();
		expect(getStoredMedals(uid).map((m) => m.medalId)).toEqual(['one']);
		expect(pages.length).toBeLessThanOrEqual(3);
	});

	it('awards nothing on the word of a scan', async () => {
		queueSetCheck(uid, 'a', scan([...history, { hash: hash(8000), date: START + 5 }]));
		await run();
		expect(view()[1].progress).toEqual({ current: 1, target: 2 });
	});

	it('never asks more than the sets claimed, and gives up on wrong hints', async () => {
		const sets = Array.from({ length: 40 }, (_, i) => [hash(5000 + i)]);
		write([medal('many', sets)]);
		// Claims spread one to a page
		const forged = Array.from({ length: 4000 }, (_, i) => ({
			hash: i % 100 ? hash(100_000 + i) : hash(5000 + i / 100),
			date: START - i
		}));
		queueSetCheck(uid, 'a', scan(forged));
		await run();
		expect(pages.length).toBe(MAX_MISSES);

		pages = [];
		uid++;
		queueSetCheck(uid, 'a', scan([{ hash: hash(5000), date: START }]));
		await run();
		expect(pages.length).toBe(1);
	});

	it('limits jobs per caller, per player and in all', async () => {
		const claim = scan([history[10]]);
		expect(queueSetCheck(uid, 'a', claim)).toBe(true);
		// Same player again, by anyone
		expect(queueSetCheck(uid, 'b', claim)).toBe(false);
		expect(queueSetCheck(uid + 1, 'a', claim)).toBe(true);
		expect(queueSetCheck(uid + 2, 'a', claim)).toBe(false);
		let accepted = 2;
		for (let i = 0; i < 100; i++) {
			if (queueSetCheck(uid + 10 + i, `c${i}`, claim)) accepted++;
		}
		expect(accepted).toBe(MAX_QUEUED);

		resetSetChecks();
		for (let i = 0; i < JOBS_PER_CLIENT_PER_HOUR; i++) {
			expect(queueSetCheck(++uid, 'd', claim)).toBe(true);
			await run();
		}
		expect(queueSetCheck(++uid, 'd', claim)).toBe(false);
	});

	it('makes one request at a time, at a slow pace', async () => {
		queueSetCheck(uid, 'a', scan(history));
		await vi.advanceTimersByTimeAsync(0);
		queueSetCheck(uid + 1, 'b', scan(history));
		expect(pages).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(REQUEST_EVERY_MS - 1);
		expect(pages).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(pages).toHaveLength(2);
	});

	it('does not ask again for what is confirmed, nor soon for the same player', async () => {
		queueSetCheck(uid, 'a', scan(history));
		await run();
		expect(queueSetCheck(uid, 'a', scan(history))).toBe(false);
		await vi.advanceTimersByTimeAsync(PLAYER_COOLDOWN_MS);
		pages = [];
		// Only the set which has no score claimed is left
		expect(queueSetCheck(uid, 'a', scan(history))).toBe(false);
		expect(pages).toEqual([]);
	});

	it('lets pages go first', async () => {
		for (let i = 0; i < 10; i++) noteUpstreamRequest();
		queueSetCheck(uid, 'a', scan(history));
		await vi.advanceTimersByTimeAsync(59_000);
		expect(pages).toEqual([]);
		await run();
		expect(getStoredMedals(uid).map((m) => m.medalId)).toEqual(['one']);
	});

	it('backs off and gives up when upstream refuses', async () => {
		down = true;
		queueSetCheck(uid, 'a', scan(history));
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(pages).toHaveLength(MAX_MISSES);
		expect(getStoredMedals(uid)).toEqual([]);
	});
});
