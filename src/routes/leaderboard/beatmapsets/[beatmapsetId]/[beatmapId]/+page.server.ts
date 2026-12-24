import { error } from '@sveltejs/kit';
import * as v from 'valibot';
import type { PageServerLoad } from './$types';
import { m } from '#lib/paraglide/messages.js';
import { isCrawler } from '#lib/crawler/isCrawler.ts';
import { NotFoundError } from '#lib/services/errors/osuApiError.ts';
import { localHref } from '#lib/utils/localHref.ts';
import { getBeatmapset, lookupBeatmap } from '#lib/services/osuApi.ts';
import logger from '#lib/utils/logger.ts';
import { beatmapsetIdSchema } from '#lib/validation/apiSchemas.ts';

const MD5_REGEX = /^[a-f0-9]{32}$/i;

interface BeatmapPreview {
	title: string;
	artist: string;
	creator: string;
	version: string;
	cover?: string;
	/** Canonical path, which differs from the requested one for links made from a hash. */
	path: string;
}

async function getPreview(setParam: string, mapParam: string): Promise<BeatmapPreview | null> {
	if (MD5_REGEX.test(mapParam)) {
		const beatmap = await lookupBeatmap(undefined, mapParam);
		if (!beatmap.beatmapset) return null;
		return toPreview(beatmap.beatmapset, beatmap);
	}

	const setId = v.safeParse(beatmapsetIdSchema, setParam);
	if (!setId.success || setId.output === 0) return null;
	const beatmapset = await getBeatmapset(setId.output);
	const beatmap = beatmapset.beatmaps?.find((b) => String(b.id) === mapParam);
	if (!beatmap) throw new NotFoundError('Beatmap not found in beatmapset');
	return toPreview(beatmapset, beatmap);
}

function toPreview(
	set: Awaited<ReturnType<typeof getBeatmapset>>,
	beatmap: { id: number; version: string }
): BeatmapPreview {
	return {
		title: set.title,
		artist: set.artist,
		creator: set.creator,
		version: beatmap.version,
		cover: set.covers?.['cover@2x'],
		path: localHref(`/leaderboard/beatmapsets/${set.id}/${beatmap.id}`)
	};
}

// Visitors get the beatmap from the client-side request; only link previews need it in the HTML.
export const load: PageServerLoad = async ({ params, request }) => {
	if (!isCrawler(request)) return { preview: null };

	try {
		return { preview: await getPreview(params.beatmapsetId, params.beatmapId) };
	} catch (err) {
		if (err instanceof NotFoundError) error(404, m.beatmap_not_found_title());
		logger.error({ err }, '❌ Could not load beatmap metadata for a crawler');
		return { preview: null };
	}
};
