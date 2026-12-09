import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	configureHashCachePath,
	flushHashCache,
	loadHashCache,
	saveHashCache
} from './hashToId.ts';

describe('hashToId atomic disk cache', () => {
	let tempDir: string;
	let cacheFile: string;

	beforeEach(async () => {
		tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'osudroid-hash-cache-'));
		cacheFile = path.join(tempDir, 'nested', 'hashToIdCache.json');
		configureHashCachePath(cacheFile);
	});

	afterEach(async () => {
		configureHashCachePath(path.resolve('data/hashToIdCache.json'));
		await fs.rm(tempDir, { recursive: true, force: true });
	});

	it('starts empty when the cache file does not exist', async () => {
		const cache = await loadHashCache();
		expect(cache.size).toBe(0);
	});

	it('deduplicates concurrent loadHashCache calls', async () => {
		await fs.mkdir(path.dirname(cacheFile), { recursive: true });
		await fs.writeFile(cacheFile, JSON.stringify({ abc: 123 }), 'utf-8');

		const [first, second] = await Promise.all([loadHashCache(), loadHashCache()]);
		expect(first).toBe(second);
		expect(first.get('abc')).toBe(123);
	});

	it('persists entries atomically on flushHashCache and leaves no temp files', async () => {
		const map = new Map<string, number>([
			['deadbeefdeadbeefdeadbeefdeadbeef', 98765],
			['0123456789abcdef0123456789abcdef', 43210]
		]);

		await saveHashCache(map);
		await flushHashCache();

		const files = await fs.readdir(path.dirname(cacheFile));
		expect(files).toEqual(['hashToIdCache.json']);

		// Re-configure to clear memoryCache and verify reload from disk
		configureHashCachePath(cacheFile);
		const reloaded = await loadHashCache();
		expect(reloaded.get('deadbeefdeadbeefdeadbeefdeadbeef')).toBe(98765);
		expect(reloaded.get('0123456789abcdef0123456789abcdef')).toBe(43210);
	});
});
