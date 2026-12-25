/**
 * How far a player is from a locked medal. Only for counts the hub knows in full: the totals
 * upstream reports for a player, and what the published tournament files add up to. Counts that
 * depend on which plays the hub happened to see would understate the player, so they have none.
 *
 * A secret medal never has one: the target alone would give its condition away.
 */
import type { MedalDefinition, MedalView } from '#lib/models/medal.ts';
import { tournamentTotals, type TournamentFact } from './evaluate.ts';
import type { PlayerTotals } from './store.ts';

export function progressOf(
	{ rule, secret }: MedalDefinition,
	totals: PlayerTotals,
	tournament: TournamentFact[]
): MedalView['progress'] {
	if (secret || (rule.type !== 'player' && rule.type !== 'tournament')) return null;
	if (rule.all.length !== 1) return null;
	const [{ metric, op, value: target }] = rule.all;
	// "1 of 1" says nothing
	if (op !== '>=' || typeof target !== 'number' || target <= 1) return null;

	let current: number | undefined;
	if (rule.type === 'tournament') {
		const counts = tournamentTotals(tournament);
		current = counts[metric as keyof typeof counts];
	} else if (metric === 'playcount' || metric === 'rankedScore' || metric === 'pp') {
		current = totals[metric];
	}
	// At or past the target without the award: nothing sensible to show
	if (current === undefined || current >= target) return null;
	return { current: Math.floor(current), target };
}
