import { m } from '#lib/paraglide/messages.js';
import { getRankColor } from '#lib/utils/leaderboard.ts';
import type { CurrentStanding } from '#lib/utils/tournamentCurrentStandings.ts';
import { formatPlacement } from '#lib/utils/tournamentLabels.ts';

export interface StandingsGroup {
	/** The place its entries share. */
	label: string;
	entries: CurrentStanding[];
}

export function placeLabel({ current, placement }: CurrentStanding): string {
	if (current?.stillIn) return m.standings_still_in();
	return formatPlacement(current?.label ?? placement);
}

export function placeColor({ current, placementRank }: CurrentStanding): string {
	if (current?.stillIn) return 'text-emerald-400';
	const rank = current?.place ?? placementRank ?? 999;
	return rank <= 3 ? getRankColor(rank) : 'text-gray-100';
}

/** Neighbours with the same place, together. Expects the entries in the order of their place. */
export function groupByPlace(entries: CurrentStanding[]): StandingsGroup[] {
	const groups: StandingsGroup[] = [];
	for (const entry of entries) {
		const label = placeLabel(entry);
		if (groups.at(-1)?.label !== label) groups.push({ label, entries: [] });
		groups.at(-1)!.entries.push(entry);
	}
	return groups;
}
