import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpGetJson } from './httpClient.ts';
import {
	backgroundWait,
	BUSY_AT,
	noteUpstreamRequest,
	noteUpstreamResponse,
	resetUpstreamBudget
} from './upstreamBudget.ts';

const answer = (status: number, headers: Record<string, string> = {}) =>
	new Response('{}', { status, headers });

describe('upstream budget', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		resetUpstreamBudget();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('makes background work wait while the server itself is busy', () => {
		for (let i = 1; i < BUSY_AT; i++) noteUpstreamRequest();
		expect(backgroundWait()).toBe(0);
		vi.advanceTimersByTime(20_000);
		noteUpstreamRequest();
		expect(backgroundWait()).toBe(40_000);
		vi.advanceTimersByTime(40_000);
		expect(backgroundWait()).toBe(0);
	});

	it('heeds a low remaining count and a refusal', () => {
		noteUpstreamResponse(answer(200, { 'ratelimit-remaining': '15', 'ratelimit-reset': '30' }));
		noteUpstreamResponse(answer(200));
		expect(backgroundWait()).toBe(0);
		noteUpstreamResponse(answer(200, { 'ratelimit-remaining': '4', 'ratelimit-reset': '30' }));
		expect(backgroundWait()).toBe(30_000);
		noteUpstreamResponse(answer(429, { 'retry-after': '90' }));
		expect(backgroundWait()).toBe(90_000);
	});

	it('counts requests to osu!droid only', async () => {
		vi.stubGlobal('fetch', async () => answer(200));
		for (let i = 0; i < BUSY_AT; i++) await httpGetJson('https://osu.ppy.sh/api/v2/x');
		expect(backgroundWait()).toBe(0);
		for (let i = 0; i < BUSY_AT; i++) {
			await httpGetJson('https://new.osudroid.moe/api2/frontend/score-search');
		}
		expect(backgroundWait()).toBeGreaterThan(0);
	});
});
