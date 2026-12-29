import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
import type { Play, ScraperPlay } from '#lib/models/play.ts';

export const beatmapKey = (play: Play) => (play as ScraperPlay).Hash || play.Filename;

/** Keys already asked for, so that a list which grows asks only for what is new. */
const asked = new WeakMap<Map<string, BeatmapExtended | null>, Set<string>>();

/** Fills `beatmaps` for the plays it does not hold yet: the artwork of the rows. */
export async function loadBeatmaps(plays: Play[], beatmaps: Map<string, BeatmapExtended | null>) {
	const pending = asked.get(beatmaps) ?? new Set<string>();
	asked.set(beatmaps, pending);
	const missing = plays.filter((play) => {
		const key = beatmapKey(play);
		return !beatmaps.has(key) && !pending.has(key);
	});
	if (!missing.length) return;
	for (const play of missing) pending.add(beatmapKey(play));

	try {
		// The route takes a hundred at a time
		for (let start = 0; start < missing.length; start += 100) {
			const lookups = missing.slice(start, start + 100).map((play) => ({
				filename: play.Filename,
				hash: (play as ScraperPlay).Hash
			}));
			const response = await fetch('/api/beatmaps', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ lookups })
			});
			if (!response.ok) return;
			for (const item of await response.json()) beatmaps.set(item.key, item.beatmap ?? null);
		}
	} catch (error) {
		console.error('Error fetching beatmaps:', error);
	} finally {
		for (const play of missing) pending.delete(beatmapKey(play));
	}
}
