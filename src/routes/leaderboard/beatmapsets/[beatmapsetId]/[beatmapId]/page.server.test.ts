import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NotFoundError } from '#lib/services/errors/osuApiError.ts';
import { getBeatmapset, lookupBeatmap } from '#lib/services/osuApi.ts';
import { load } from './+page.server.ts';

vi.mock('#lib/services/osuApi.ts', () => ({ getBeatmapset: vi.fn(), lookupBeatmap: vi.fn() }));

const HASH = 'a'.repeat(32);
const beatmap = { id: 200, version: 'Insane' };
const beatmapset = {
	id: 100,
	title: 'Song',
	artist: 'Artist',
	creator: 'Mapper',
	covers: { 'cover@2x': 'https://assets.ppy.sh/cover@2x.jpg' }
};
const preview = {
	title: 'Song',
	artist: 'Artist',
	creator: 'Mapper',
	version: 'Insane',
	cover: 'https://assets.ppy.sh/cover@2x.jpg',
	path: '/leaderboard/beatmapsets/100/200'
};

const run = (beatmapsetId: string, beatmapId: string, userAgent = 'Discordbot/2.0') =>
	load({
		params: { beatmapsetId, beatmapId },
		request: new Request('http://localhost/', { headers: { 'user-agent': userAgent } })
	} as Parameters<typeof load>[0]);

describe('beatmap page link preview', () => {
	beforeEach(() => {
		vi.mocked(getBeatmapset)
			.mockReset()
			.mockResolvedValue({ ...beatmapset, beatmaps: [beatmap] } as never);
		vi.mocked(lookupBeatmap)
			.mockReset()
			.mockResolvedValue({ ...beatmap, beatmapset } as never);
	});

	it('looks nothing up for ordinary visitors', async () => {
		expect(await run('100', '200', 'Mozilla/5.0 Firefox/140.0')).toEqual({ preview: null });
		expect(getBeatmapset).not.toHaveBeenCalled();
	});

	it('describes the beatmap for crawlers, by ID and by hash', async () => {
		expect(await run('100', '200')).toEqual({ preview });
		expect(await run('0', HASH)).toEqual({ preview });
	});

	it('answers 404 when the beatmap does not exist', async () => {
		await expect(run('100', '999')).rejects.toMatchObject({ status: 404 });
		vi.mocked(getBeatmapset).mockRejectedValue(new NotFoundError('missing'));
		await expect(run('101', '200')).rejects.toMatchObject({ status: 404 });
	});

	it('still serves the page when the osu! API fails', async () => {
		vi.mocked(getBeatmapset).mockRejectedValue(new ApiError('down'));
		expect(await run('100', '200')).toEqual({ preview: null });
	});
});
