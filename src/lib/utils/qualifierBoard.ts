import type { Tournament } from '#lib/models/tournament.ts';
import { compareSeeds } from '#lib/utils/tournamentRanking.ts';

export type QualifierEntry = NonNullable<Tournament['qualifiers']>[number];

/** What a qualifier table is sorted by: the seed, the total, all maps of a mod, or one map. */
export type QualifierKey = 'seed' | 'total' | `mod:${string}` | `slot:${string}`;

export interface QualifierMod {
	mod: string;
	slots: string[];
}

export const modOfSlot = (slot: string): string => slot.replace(/[\s\d]+$/, '').toUpperCase();

/** The maps of the event by mod, both read from the scores: events name and count them freely. */
function readMods(entries: QualifierEntry[]): QualifierMod[] {
	const mods = new Map<string, Set<string>>();
	for (const { mapScores } of entries) {
		for (const slot of Object.keys(mapScores ?? {})) {
			const mod = modOfSlot(slot);
			mods.set(mod, (mods.get(mod) ?? new Set()).add(slot));
		}
	}
	return [...mods].map(([mod, slots]) => ({
		mod,
		slots: [...slots].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
	}));
}

/** Everything a qualifier table shows and sorts by. Scores and ranks cover the whole field. */
export function createQualifierBoard(entries: QualifierEntry[]) {
	const mods = readMods(entries);
	const slotsOf = new Map(mods.map(({ mod, slots }) => [mod, slots]));
	const bySeed = compareSeeds(entries);

	// Some events add up places instead of scores: there the first seed has the lowest sum
	const seeded = entries
		.filter((entry) => !entry.totalScore && entry.zSum !== undefined)
		.toSorted(bySeed);
	const lowestTotalWins =
		seeded.length > 1 &&
		!entries.some((entry) => entry.totalScore) &&
		seeded[0].zSum! < seeded.at(-1)!.zSum!;

	const scoreOf = (entry: QualifierEntry, slot: string) =>
		entry.mapScores?.[slot]?.score || undefined;

	function valueOf(entry: QualifierEntry, key: QualifierKey): number | undefined {
		if (key === 'seed') return entry.rank;
		if (key === 'total') return entry.totalScore || entry.zSum;
		if (key.startsWith('slot:')) return scoreOf(entry, key.slice(5));
		const scores = (slotsOf.get(key.slice(4)) ?? []).flatMap((slot) => scoreOf(entry, slot) ?? []);
		return scores.length ? scores.reduce((sum, score) => sum + score, 0) : undefined;
	}

	const isBetter = (key: QualifierKey, a: number, b: number) =>
		key === 'seed' || (key === 'total' && lowestTotalWins) ? a < b : a > b;

	const ranks = new Map<QualifierKey, Map<QualifierEntry, number>>();
	function ranksFor(key: QualifierKey): Map<QualifierEntry, number> {
		const known = ranks.get(key);
		if (known) return known;
		const slot = key.startsWith('slot:') ? key.slice(5) : undefined;
		const result = new Map<QualifierEntry, number>();
		for (const entry of entries) {
			const value = valueOf(entry, key);
			if (value === undefined) continue;
			const listed = slot ? entry.mapScores?.[slot]?.rank : undefined;
			const ahead = entries.filter((other) => {
				const theirs = valueOf(other, key);
				if (theirs !== undefined) return isBetter(key, theirs, value);
				// A few sheets lost a score but kept the rank it had
				const theirRank = slot ? other.mapScores?.[slot]?.rank : undefined;
				return listed !== undefined && theirRank !== undefined && theirRank < listed;
			});
			result.set(entry, ahead.length + 1);
		}
		ranks.set(key, result);
		return result;
	}

	/** Place in the whole field by this value. Ties share a rank; without a score there is none. */
	const rankOf = (entry: QualifierEntry, key: QualifierKey): number | undefined =>
		key === 'seed' ? entry.rank : ranksFor(key).get(entry);

	/** Best first, or last when reversed. Those without a score stay at the end either way. */
	function sort(list: QualifierEntry[], key: QualifierKey, reversed = false): QualifierEntry[] {
		const sign = reversed ? -1 : 1;
		if (key === 'seed') return list.toSorted((a, b) => sign * bySeed(a, b));
		return list.toSorted((a, b) => {
			const [valueA, valueB] = [valueOf(a, key), valueOf(b, key)];
			if (valueA === valueB) return bySeed(a, b);
			if (valueA === undefined) return 1;
			if (valueB === undefined) return -1;
			return isBetter(key, valueA, valueB) ? -sign : sign;
		});
	}

	/** Whether the seeds simply follow the total, so that sorting by either gives the same list. */
	const total = sort(entries, 'total');
	const isSeededByTotal = sort(entries, 'seed').every((entry, i) => entry === total[i]);

	/** The maps an entrant has a top 3 score on, best first. */
	const topSlots = (entry: QualifierEntry): { slot: string; rank: number }[] =>
		mods
			.flatMap(({ slots }) =>
				slots.map((slot) => ({ slot, rank: rankOf(entry, `slot:${slot}`) ?? Infinity }))
			)
			.filter(({ rank }) => rank <= 3)
			.toSorted((a, b) => a.rank - b.rank);

	return { mods, valueOf, rankOf, sort, isSeededByTotal, topSlots };
}

/** A z-sum has decimals that matter; scores are whole. */
export const isZSum = (entry: QualifierEntry): boolean =>
	!entry.totalScore && entry.zSum !== undefined;
