import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearCache,
	configureCache,
	getCache,
	setCache,
	sweepExpired,
	wrapCache
} from './cache.ts';

describe('in-memory LRU cache', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		clearCache();
		configureCache({ maxEntries: 3, sweepIntervalMs: 60_000 });
	});

	afterEach(() => {
		clearCache();
		configureCache({ maxEntries: 1000, sweepIntervalMs: 60_000 });
		vi.useRealTimers();
	});

	it('stores and expires entries based on TTL', () => {
		setCache('key', { value: 42 }, 1000);
		expect(getCache<{ value: number }>('key')).toEqual({ value: 42 });

		vi.advanceTimersByTime(1000);
		expect(getCache('key')).toBeUndefined();
	});

	it('evicts the least-recently-used entry when maxEntries is exceeded', () => {
		setCache('a', 1, 10_000);
		setCache('b', 2, 10_000);
		setCache('c', 3, 10_000);

		// Touch 'a' so 'b' becomes the oldest
		expect(getCache('a')).toBe(1);

		setCache('d', 4, 10_000);

		expect(getCache('b')).toBeUndefined();
		expect(getCache('a')).toBe(1);
		expect(getCache('c')).toBe(3);
		expect(getCache('d')).toBe(4);
	});

	it('sweeps expired entries without evicting valid ones', () => {
		setCache('short', 'gone', 500);
		setCache('long', 'stays', 5000);

		vi.advanceTimersByTime(1000);
		sweepExpired();

		expect(getCache('short')).toBeUndefined();
		expect(getCache('long')).toBe('stays');
	});

	it('deduplicates concurrent wrapCache calls and does not cache rejections', async () => {
		let calls = 0;
		const fetcher = vi.fn(async () => {
			calls += 1;
			return `result-${calls}`;
		});

		const [first, second] = await Promise.all([
			wrapCache('shared', 5000, fetcher),
			wrapCache('shared', 5000, fetcher)
		]);

		expect(first).toBe('result-1');
		expect(second).toBe('result-1');
		expect(fetcher).toHaveBeenCalledTimes(1);

		// Subsequent call hits cache
		expect(await wrapCache('shared', 5000, fetcher)).toBe('result-1');
		expect(fetcher).toHaveBeenCalledTimes(1);

		// Rejected fetcher must not poison cache
		const failing = vi
			.fn()
			.mockRejectedValueOnce(new Error('boom'))
			.mockResolvedValueOnce('recovered');

		await expect(wrapCache('retry', 5000, failing)).rejects.toThrow('boom');
		expect(await wrapCache('retry', 5000, failing)).toBe('recovered');
		expect(failing).toHaveBeenCalledTimes(2);
	});
});
