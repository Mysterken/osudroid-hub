import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as HttpClientModule from '#lib/utils/httpClient.ts';
import { HttpError } from '#lib/utils/httpClient.ts';
import { clearCache } from '#lib/services/cache.ts';
import { ApiError, MissingError, NotFoundError } from '#lib/services/errors/osuApiError.ts';

const envMock = vi.hoisted(() => ({
	OSU_CLIENT_ID: 'client-id',
	OSU_CLIENT_SECRET: 'client-secret'
}));

const httpMock = vi.hoisted(() => ({
	httpGetJson: vi.fn(),
	httpPostForm: vi.fn()
}));

vi.mock('$app/env/private', () => envMock);
vi.mock('#lib/utils/httpClient.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof HttpClientModule>();
	return {
		...actual,
		...httpMock
	};
});

import {
	getBeatmaps,
	getBeatmapset,
	lookupBeatmap,
	refreshTokenIfNeeded,
	resetOsuTokenCache
} from './osuApi.ts';

describe('osuApi service', () => {
	beforeEach(() => {
		clearCache();
		resetOsuTokenCache();
		envMock.OSU_CLIENT_ID = 'client-id';
		envMock.OSU_CLIENT_SECRET = 'client-secret';
		httpMock.httpGetJson.mockReset();
		httpMock.httpPostForm.mockReset();
	});

	afterEach(() => {
		clearCache();
		resetOsuTokenCache();
	});

	it('coalesces concurrent token refreshes into a single OAuth request', async () => {
		httpMock.httpPostForm.mockResolvedValue({ access_token: 'tok-123', expires_in: 3600 });

		const [t1, t2, t3] = await Promise.all([
			refreshTokenIfNeeded(),
			refreshTokenIfNeeded(),
			refreshTokenIfNeeded()
		]);

		expect(t1).toBe('tok-123');
		expect(t2).toBe('tok-123');
		expect(t3).toBe('tok-123');
		expect(httpMock.httpPostForm).toHaveBeenCalledTimes(1);
	});

	it('throws ApiError when OAuth credentials are missing', async () => {
		envMock.OSU_CLIENT_ID = '';
		envMock.OSU_CLIENT_SECRET = '';

		await expect(refreshTokenIfNeeded()).rejects.toBeInstanceOf(ApiError);
		expect(httpMock.httpPostForm).not.toHaveBeenCalled();
	});

	it('looks up beatmap by hash or filename, caches results, and maps HTTP errors', async () => {
		httpMock.httpPostForm.mockResolvedValue({ access_token: 'tok', expires_in: 3600 });
		httpMock.httpGetJson.mockResolvedValueOnce({ id: 99, beatmapset_id: 10 });

		const map = await lookupBeatmap(undefined, 'a'.repeat(32));
		expect(map).toEqual({ id: 99, beatmapset_id: 10 });
		// Cached on second call
		await lookupBeatmap(undefined, 'A'.repeat(32));
		expect(httpMock.httpGetJson).toHaveBeenCalledTimes(1);

		await expect(lookupBeatmap()).rejects.toBeInstanceOf(MissingError);

		httpMock.httpGetJson.mockRejectedValueOnce(
			new HttpError(404, 'Not Found', 'https://osu.ppy.sh/api/v2/beatmaps/lookup')
		);
		await expect(lookupBeatmap('Artist & Song #1')).rejects.toBeInstanceOf(NotFoundError);
		const calledUrl = httpMock.httpGetJson.mock.calls[1][0] as string;
		expect(calledUrl).toContain('filename=Artist+%26+Song+%231.osu');

		httpMock.httpGetJson.mockRejectedValueOnce(
			new HttpError(500, 'Server Error', 'https://osu.ppy.sh/api/v2/beatmaps/lookup')
		);
		await expect(lookupBeatmap('Other Map')).rejects.toBeInstanceOf(ApiError);
	});

	it('validates getBeatmaps batch bounds and caches getBeatmapset', async () => {
		await expect(getBeatmaps([])).rejects.toBeInstanceOf(MissingError);
		await expect(getBeatmaps(Array.from({ length: 51 }, (_, i) => i + 1))).rejects.toBeInstanceOf(
			ApiError
		);

		httpMock.httpPostForm.mockResolvedValue({ access_token: 'tok', expires_in: 3600 });
		httpMock.httpGetJson.mockResolvedValueOnce({ id: 555, title: 'Test Set' });

		const first = await getBeatmapset(555);
		const second = await getBeatmapset(555);
		expect(first).toEqual({ id: 555, title: 'Test Set' });
		expect(second).toEqual({ id: 555, title: 'Test Set' });
		expect(httpMock.httpGetJson).toHaveBeenCalledTimes(1);
	});
});
