import type { TournamentMappoolRound } from '../../src/lib/models/tournament.ts';
import {
	buildBeatmapLookup,
	findBeatmap,
	type TournamentEntitiesOverride
} from '../../src/lib/models/tournamentOverrides.ts';
import type { TournamentMappoolMap } from './types.ts';

/** Gives a map whose sheet lists a BPM range the known BPM of its beatmap, if that fits the range. */
export function resolveBpmRanges(
	mappools: TournamentMappoolRound[],
	entities?: TournamentEntitiesOverride
): void {
	const lookup = buildBeatmapLookup(entities);
	for (const map of mappools.flatMap((round) => round.maps as TournamentMappoolMap[])) {
		if (!map.bpmRange) continue;
		const [low, high] = map.bpmRange;
		delete map.bpmRange;

		const known = findBeatmap(map, lookup)?.bpm;
		if (known === undefined) continue;
		const bpm = /^DT/i.test(map.slot) ? Number((known * 1.5).toFixed(2)) : known;
		if (bpm >= low && bpm <= high) map.bpm = bpm;
	}
}
