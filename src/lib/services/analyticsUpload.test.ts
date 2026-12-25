import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PART_BYTES, uploadSnapshot } from '#lib/utils/snapshotUpload.ts';
import { POST } from '../../routes/api/users/[id]/analytics/+server.ts';
import {
	closeAnalyticsDb,
	configureAnalyticsDbPath,
	getSharedPlayerAnalytics
} from './analyticsStore.ts';
import {
	addPart,
	clientKey,
	IDLE_MS,
	LIFETIME_MS,
	MAX_PARTS,
	MAX_PENDING_UPLOADS,
	resetUploads,
	UPLOADS_PER_CLIENT_PER_MINUTE
} from './analyticsUpload.ts';
import { clearCache } from './cache.ts';
import { resetDatingLimits } from './medals/dating.ts';
import { configureMedalsPath } from './medals/definitions.ts';
import {
	closeMedalsDb,
	configureMedalsDbPath,
	getStoredMedals,
	saveAwards
} from './medals/store.ts';

/** The adapter's default body limit, which the upload has to fit. */
const BODY_LIMIT = 512 * 1024;
const REGISTERED = Date.parse('2020-01-01T00:00:00Z') / 1000;
const MAPS = 20_000;

const hash = (i: number) => i.toString(16).padStart(32, '0');

/** A deep scan of `maps` maps, one a minute, each scoring 100. */
function snapshot(maps: number, scorePerMap = 100) {
	const ids = Array.from({ length: maps }, (_, i) => i);
	return {
		mode: 'deep',
		stats: {
			playCount: maps,
			maxCombo: 1,
			maxComboPlay: null,
			highestScore: null,
			grades: {},
			hits: { perfect: 0, geki: 0, good: 0, katu: 0, bad: 0, miss: 0 },
			mods: {},
			timeline: {},
			ppTimeline: [],
			mappers: {},
			artists: {},
			firstPlaces: [],
			duplicateHashes: 0
		},
		lastScoreId: maps,
		pagesFetched: Math.ceil(maps / 100),
		hashesTotal: maps,
		hashesChecked: maps,
		checkedHashes: ids.map(hash),
		rawPpPlays: ids.map((i) => ({ hash: hash(i), date: REGISTERED + i * 60, pp: 123.456 })),
		bestScores: Object.fromEntries(
			ids.map((i) => [
				hash(i),
				{
					score: scorePerMap,
					pp: 123.456,
					mark: 'SH',
					id: i,
					filename: `アーティスト - A fairly long song title ${i} (mapper) [Insane]`,
					date: REGISTERED + i * 60,
					accuracy: 0.98765,
					combo: 1234,
					mods: 'HDDT'
				}
			])
		),
		lastUpdated: REGISTERED
	};
}

describe('snapshot upload', () => {
	let dir: string;
	let sizes: number[];
	let uid = 500;
	let address = '203.0.113.1';

	/** Send requests of this app to the route, and answer the profile as upstream would. */
	const fetchStub = async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(String(input), 'http://localhost');
		if (url.host !== 'localhost') {
			return Response.json({
				UserId: uid,
				Username: 'p',
				OverallPlaycount: MAPS,
				OverallScore: MAPS * 100,
				Registered: new Date(REGISTERED * 1000).toISOString(),
				Top50Plays: [],
				Last50Scores: []
			});
		}
		const request = new Request(url, init);
		sizes.push((await request.clone().arrayBuffer()).byteLength);
		const getClientAddress = () => address;
		return POST({ params: { id: String(uid) }, request, url, getClientAddress } as never);
	};

	const upload = (data: unknown) =>
		uploadSnapshot(`/api/users/${uid}/analytics`, JSON.stringify(data));

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-'));
		const medals = path.join(dir, 'medals.json');
		fs.writeFileSync(
			medals,
			JSON.stringify({
				categories: [{ id: 'c', name: { en: 'C', fr: 'C' } }],
				medals: [
					{
						id: 'score',
						category: 'c',
						name: { en: 's', fr: 's' },
						description: { en: 'd', fr: 'd' },
						rule: {
							type: 'player',
							all: [{ metric: 'rankedScore', op: '>=', value: 1_500_000 }]
						}
					}
				]
			})
		);
		configureMedalsPath(medals);
		configureMedalsDbPath(path.join(dir, 'medals.db'));
		configureAnalyticsDbPath(path.join(dir, 'analytics.db'));
		resetUploads();
		address = '203.0.113.1';
		resetDatingLimits();
		clearCache();
		uid++;
		sizes = [];
		saveAwards([{ uid, awards: [{ id: 'score' }] }]);
		vi.stubGlobal('fetch', fetchStub);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		closeAnalyticsDb();
		closeMedalsDb();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	const date = () => getStoredMedals(uid)[0].achievedAt;

	it('stores a 20,000 map scan in parts under the body limit and dates from all of it', async () => {
		expect(await upload(snapshot(MAPS))).toBe(true);

		expect(sizes.length).toBeGreaterThan(10);
		expect(Math.max(...sizes)).toBeLessThanOrEqual(PART_BYTES);
		expect(PART_BYTES).toBeLessThan(BODY_LIMIT);
		const stored = getSharedPlayerAnalytics(uid);
		expect(Object.keys(stored!.bestScores)).toHaveLength(MAPS);
		expect(stored!.bestScores[hash(7)].filename).toContain('アーティスト');
		// The 15,000th map crosses 1,500,000: it is in a late part
		await vi.waitFor(() => expect(date()).toBe(REGISTERED + 14_999 * 60));
	});

	it('dates nothing from more score than the profile has', async () => {
		// Stored as sent, like any snapshot, but too much score for the profile to date from
		expect(await upload(snapshot(MAPS, 200))).toBe(true);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(date()).toBeNull();
	});

	it('leaves the stored snapshot alone when an upload stops or is invalid', async () => {
		await upload(snapshot(10));
		const bytes = new TextEncoder().encode(JSON.stringify(snapshot(3000)));
		expect(addPart('c', uid, 'a', 0, 3, bytes.slice(0, PART_BYTES))).toEqual({ done: false });
		expect(await upload({ ...snapshot(MAPS), lastUpdated: 'no' })).toBe(false);

		expect(Object.keys(getSharedPlayerAnalytics(uid)!.bestScores)).toHaveLength(10);
	});

	it('holds stored totals to the content, and says when nothing is stored', async () => {
		const skewed = { ...snapshot(1), lastScoreId: 100, hashesChecked: 100 };
		expect(await upload(skewed)).toBe(true);
		expect(await upload(snapshot(10))).toBe(true);
		expect(getSharedPlayerAnalytics(uid)!.lastScoreId).toBe(9);

		expect(await upload(snapshot(5))).toBe(false);
		expect(Object.keys(getSharedPlayerAnalytics(uid)!.bestScores)).toHaveLength(10);
	});

	it.each([
		['list entries', JSON.stringify({ checkedHashes: Array(800_002).fill(0) })],
		['objects', JSON.stringify({ ...snapshot(1), extra: Array(200_001).fill({}) })]
	])('refuses a document with too many %s', async (_label, json) => {
		expect(await uploadSnapshot(`/api/users/${uid}/analytics`, json)).toBe(false);
		expect(getSharedPlayerAnalytics(uid)).toBeNull();
	});

	it('drops unknown keys and refuses oversized records', async () => {
		const extra = snapshot(1) as unknown as { stats: Record<string, unknown> };
		extra.stats.x = [{}];
		expect(await upload(extra)).toBe(true);
		expect(getSharedPlayerAnalytics(uid)!.stats).not.toHaveProperty('x');

		resetUploads();
		const timeline = Object.fromEntries(Array.from({ length: 1_001 }, (_, i) => [i, 1]));
		const big = snapshot(1);
		expect(await upload({ ...big, stats: { ...big.stats, timeline } })).toBe(false);
	});

	it('bounds parts, size and pending uploads', async () => {
		const byte = new Uint8Array(1);
		expect(addPart('a', uid, 'a', 1, 2, byte)).toMatchObject({ status: 409 });
		expect(addPart('a', uid, 'b', 0, 3, byte)).toEqual({ done: false });
		expect(addPart('a', uid, 'b', 2, 3, byte)).toMatchObject({ status: 409 });
		const huge = new Uint8Array(13_000_000);
		expect(addPart('a', uid, 'c', 0, 2, huge)).toMatchObject({ status: 413 });

		resetUploads();
		for (let i = 0; i < MAX_PENDING_UPLOADS; i++) addPart(`client-${i}`, uid, `x${i}`, 0, 2, byte);
		expect(addPart('late', uid, 'x', 0, 2, byte)).toMatchObject({ status: 429 });

		const bad = await fetchStub(`/api/users/${uid}/analytics?upload=zz&part=0&parts=999`, {
			method: 'POST',
			body: byte
		});
		expect(bad.status).toBe(400);
		expect(MAX_PARTS).toBeGreaterThanOrEqual(30);
	});

	it('limits the caller, not the player named in the request', async () => {
		address = '198.51.100.7';
		for (let i = 0; i < UPLOADS_PER_CLIENT_PER_MINUTE; i++) {
			expect(await upload({})).toBe(false);
		}
		const flooded = await fetchStub(`/api/users/${uid}/analytics`, { method: 'POST', body: '{}' });
		expect(flooded.status).toBe(429);

		// Someone else can still share that very player
		address = '203.0.113.2';
		expect(await upload(snapshot(10))).toBe(true);
	});

	it('lets one address hold only two slots, and no upload forever', () => {
		vi.useFakeTimers();
		const byte = new Uint8Array(1);
		const add = (id: string, part: number) => addPart('a', uid, id, part, MAX_PARTS, byte);
		expect(add('1', 0)).toEqual({ done: false });
		expect(add('2', 0)).toEqual({ done: false });
		expect(add('3', 0)).toMatchObject({ status: 429 });

		// Fed often enough never to be idle, dropped all the same
		let part = 1;
		for (; part * (IDLE_MS - 1_000) <= LIFETIME_MS; part++) {
			vi.advanceTimersByTime(IDLE_MS - 1_000);
			expect(add('1', part)).toEqual({ done: false });
		}
		vi.advanceTimersByTime(IDLE_MS - 1_000);
		expect(add('1', part)).toMatchObject({ status: 409 });
		vi.useRealTimers();
	});

	it('keeps an upload together when the address changes between parts', () => {
		const byte = new Uint8Array(1);
		expect(addPart('a', uid, 'x', 0, 2, byte)).toEqual({ done: false });
		expect(addPart('b', uid, 'x', 1, 2, byte)).toMatchObject({ done: true });
	});

	it('believes the visitor address only from Cloudflare', () => {
		const named = (peer: string, header: string) =>
			clientKey(() => peer, new Headers({ 'CF-Connecting-IP': header }));
		expect(named('172.64.1.1', '198.51.100.7')).toBe('198.51.100.7');
		expect(named('::ffff:104.16.0.9', '198.51.100.7')).toBe('198.51.100.7');
		expect(named('2606:4700::1', '2001:db8:1:2::9')).toBe('2001:db8:1:2');
		// Anyone who reaches the server directly can send the header
		expect(named('203.0.113.2', '198.51.100.7')).toBe('203.0.113.2');
		expect(named('2001:db8:5:6::1', '198.51.100.7')).toBe('2001:db8:5:6');
		expect(named('172.64.1.1', 'not an address')).toBe('172.64.1.1');
		expect(clientKey(() => '172.64.1.1', new Headers())).toBe('172.64.1.1');
	});

	it('counts IPv6 addresses by subscriber and survives a missing header', () => {
		const of = (address: string) => clientKey(() => address);
		expect(of('2001:db8:1:2:aaaa::1')).toBe(of('2001:0db8:0001:0002:ffff:1:2:3'));
		expect(of('2001:db8:1:3::1')).not.toBe(of('2001:db8:1:2::1'));
		expect(of('::ffff:192.0.2.9')).toBe('192.0.2.9');
		expect(
			clientKey(() => {
				throw new Error('header absent');
			})
		).toBe('unknown');
	});
});
