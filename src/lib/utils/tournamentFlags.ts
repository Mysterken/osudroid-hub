import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { getCountryName } from '#lib/utils/countries.ts';
import type { TournamentFormat, TournamentPlayer } from '#lib/models/tournament.ts';

export interface TeamCountryDisplay {
	codes: string[];
	label: string;
	isMixed: boolean;
	tooltip: string;
}

/** The archives name countries in English, so other languages go by the country code. */
function countryLabel(code: string | undefined, name: string | undefined): string | undefined {
	if (code && /^[A-Z]{2}$/.test(code) && getLocale() !== 'en') return getCountryName(code);
	return name?.trim() || code;
}

/**
 * Resolves the flag codes and display label for a player or team.
 * For non-country formats with players from multiple countries, returns all unique
 * player country codes and a "Mixed" label instead of arbitrarily picking one player's flag.
 */
export function resolveTeamCountryDisplay(
	players: Pick<TournamentPlayer, 'country' | 'countryCode'>[] | undefined,
	fallbackCode?: string,
	fallbackCountry?: string,
	format?: TournamentFormat
): TeamCountryDisplay {
	if (format === 'country') {
		const code = fallbackCode?.trim().toUpperCase();
		const label = countryLabel(code, fallbackCountry) || '—';
		return {
			codes: code ? [code] : [],
			label,
			isMixed: false,
			tooltip: label
		};
	}

	const uniqueCodes: string[] = [];
	const seenCodes = new Set<string>();
	const uniqueNames: string[] = [];
	const seenNames = new Set<string>();

	for (const player of players ?? []) {
		const code = player.countryCode?.trim().toUpperCase();
		if (code && !seenCodes.has(code)) {
			seenCodes.add(code);
			uniqueCodes.push(code);
		}
		const name = countryLabel(code, player.country);
		if (name && !seenNames.has(name)) {
			seenNames.add(name);
			uniqueNames.push(name);
		}
	}

	if (uniqueCodes.length > 1) {
		return {
			codes: uniqueCodes,
			label: m.mixed_countries(),
			isMixed: true,
			tooltip: uniqueNames.join(' / ')
		};
	}

	if (uniqueCodes.length === 1) {
		const code = uniqueCodes[0];
		const playerCountry = players
			?.find((p) => p.countryCode?.trim().toUpperCase() === code)
			?.country?.trim();
		const label = countryLabel(code, playerCountry || fallbackCountry) ?? code;
		return {
			codes: [code],
			label,
			isMixed: false,
			tooltip: label
		};
	}

	const code = fallbackCode?.trim().toUpperCase();
	const label = countryLabel(code, fallbackCountry) || '—';
	return {
		codes: code ? [code] : [],
		label,
		isMixed: false,
		tooltip: label
	};
}

/**
 * Returns the appropriate standings column header for a tournament format.
 */
export function getStandingsEntityLabel(format?: TournamentFormat): string {
	if (format === '1v1') return m.player();
	if (format === 'country') return m.country();
	return m.team();
}

/**
 * Resolves the match winner ('A' | 'B'), preferring an explicit `winner` field
 * (for cumulative-score ties/upsets) and falling back to `scoreA` vs `scoreB`.
 */
export function getMatchWinner(match: {
	scoreA: number;
	scoreB: number;
	winner?: 'A' | 'B';
}): 'A' | 'B' | undefined {
	if (match.winner) return match.winner;
	if (match.scoreA > match.scoreB) return 'A';
	if (match.scoreB > match.scoreA) return 'B';
	return undefined;
}

/** What to show for one side of a match: its score, or only who won when no score was kept. */
export function formatSideScore(
	match: { scoreA: number; scoreB: number; winner?: 'A' | 'B'; scoresUnknown?: boolean },
	side: 'A' | 'B'
): string {
	if (match.scoresUnknown) return match.winner === side ? '✓' : '–';
	return String(side === 'A' ? match.scoreA : match.scoreB);
}
