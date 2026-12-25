import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../routes/api/users/[id]/analytics/+server.ts';
import type { AnalyticsStats } from '#lib/models/analytics.ts';
import {
	CHUNK_BYTES,
	forgetSnapshot,
	heldBytes,
	LIFETIME_MS,
	MAX_DOWNLOADS_PER_CLIENT,
	MAX_LARGE_HELD_BYTES,
	openDownload,
	STALL_MS
} from './analyticsDownload.ts';
import {
	closeAnalyticsDb,
	configureAnalyticsDbPath,
	getSharedPlayerAnalytics,
	saveSharedPlayerAnalytics
} from './analyticsStore.ts';

const LARGE = 11_000_000;

function store(uid: number, size: number, lastUpdated = 1) {
	saveSharedPlayerAnalytics({
		uid,
		mode: 'deep',
		stats: { playCount: 1, artists: { 'é "quoted"': 1 } } as unknown as AnalyticsStats,
		lastScoreId: 1,
		pagesFetched: 1,
		hashesTotal: 1,
		hashesChecked: 1,
		checkedHashes: ['x'.repeat(size)],
		rawPpPlays: [],
		bestScores: {},
		lastUpdated
	});
}

describe('snapshot downloads', () => {
	let dir: string;
	const open: ReadableStream[] = [];

	const download = (uid: number, client: string, abort?: () => void) => {
		const result = openDownload(uid, client, abort);
		if (result.status === 200) open.push(result.body);
		return result;
	};

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osudroid-download-'));
		configureAnalyticsDbPath(path.join(dir, 'analytics.db'));
		forgetSnapshot(1);
	});

	afterEach(async () => {
		await Promise.all(open.splice(0).map((body) => body.cancel().catch(() => {})));
		vi.useRealTimers();
		closeAnalyticsDb();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	const get = (uid: number, method = 'GET') =>
		GET({
			params: { id: String(uid) },
			request: new Request('http://localhost', { method }),
			getClientAddress: () => '198.51.100.1'
		} as never) as Promise<Response>;

	it('sends what is stored', async () => {
		store(1, 3 * CHUNK_BYTES);
		const response = await get(1);
		const text = await response.text();
		expect(response.headers.get('content-length')).toBe(String(Buffer.byteLength(text)));
		expect(JSON.parse(text)).toEqual(getSharedPlayerAnalytics(1));
		expect((await get(2)).status).toBe(404);
		expect((await get(1, 'HEAD')).body).toBeNull();
		expect(heldBytes()).toBe(0);
	});

	it('holds one copy however many are reading, until the last is done', async () => {
		store(1, LARGE);
		for (let i = 0; i < 40; i++) expect(download(1, `client-${i}`).status).toBe(200);
		expect(heldBytes()).toBeGreaterThan(LARGE);
		expect(heldBytes()).toBeLessThan(LARGE + 1000);
		await Promise.all(open.splice(0).map((body) => body.cancel()));
		expect(heldBytes()).toBe(0);
	});

	it('refuses more large snapshots than fit, but still sends small ones', () => {
		const fit = Math.floor(MAX_LARGE_HELD_BYTES / (LARGE + 1000));
		for (let uid = 1; uid <= fit + 1; uid++) store(uid, LARGE);
		store(100, 1000);
		for (let uid = 1; uid <= fit; uid++) expect(download(uid, 'a').status).toBe(200);
		expect(download(fit + 1, 'b').status).toBe(503);
		expect(download(1, 'b').status).toBe(200);
		expect(download(100, 'b').status).toBe(200);
	});

	it('limits one client', () => {
		store(1, 100);
		for (let i = 0; i < MAX_DOWNLOADS_PER_CLIENT; i++) download(1, 'a');
		expect(download(1, 'a').status).toBe(429);
		expect(download(1, 'b').status).toBe(200);
	});

	it('drops an idle reader', async () => {
		store(1, LARGE);
		vi.useFakeTimers();
		const abort = vi.fn();
		download(1, 'a', abort);
		await vi.advanceTimersByTimeAsync(STALL_MS + 1);
		expect(abort).toHaveBeenCalledOnce();
		expect(heldBytes()).toBe(0);
		await expect(open[0].getReader().read()).rejects.toThrow('abandoned');
	});

	it('drops a slow reader', async () => {
		store(1, LARGE);
		vi.useFakeTimers();
		const abort = vi.fn();
		download(1, 'a', abort);
		const reader = (open.pop() as ReadableStream).getReader();
		for (let t = 0; t < LIFETIME_MS - STALL_MS; t += STALL_MS - 1000) {
			await reader.read();
			await vi.advanceTimersByTimeAsync(STALL_MS - 1000);
		}
		expect(abort).not.toHaveBeenCalled();
		await reader.read();
		await vi.advanceTimersByTimeAsync(STALL_MS);
		await reader.read().catch(() => {});
		await vi.advanceTimersByTimeAsync(STALL_MS);
		expect(abort).toHaveBeenCalledOnce();
		expect(heldBytes()).toBe(0);
	});

	it('serves a newly stored snapshot to later readers', async () => {
		store(1, 10, 1);
		download(1, 'a');
		store(1, 20, 2);
		forgetSnapshot(1);
		const response = await get(1);
		expect((await response.json()).lastUpdated).toBe(2);
	});
});
