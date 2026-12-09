import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import { parseStandardTabsEdition } from '../parsers/shared.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 19,
	slug: 'oddt-19',
	shortName: 'ODDT 19',
	name: 'osu!droid 19th Discord Tournament',
	year: 2026,
	startDate: '2026-12-01',
	sheetId: '12WGhcifAkiZa5lUZd0vw9c76iYvWj-QMS81gk1NYVGs',
	format: '1v1',
	statusOverride: 'upcoming'
};

function makeEmptySlot(
	id: string,
	round: string,
	bracket: TournamentMatch['bracket']
): TournamentMatch {
	return {
		id,
		round,
		bracket,
		teamA: 'TBD',
		teamB: 'TBD',
		scoreA: 0,
		scoreB: 0
	};
}

function buildEmptyOddt19Bracket(): TournamentMatch[] {
	const matches: TournamentMatch[] = [];

	for (let i = 1; i <= 16; i++) {
		matches.push(makeEmptySlot(`RO32-${String(i).padStart(2, '0')}`, 'Round of 32', 'upper'));
	}
	for (let i = 1; i <= 8; i++) {
		matches.push(makeEmptySlot(`RO16-${String(i).padStart(2, '0')}`, 'Round of 16', 'upper'));
	}
	for (let i = 1; i <= 4; i++) {
		matches.push(makeEmptySlot(`QF-${i}`, 'Quarterfinals', 'upper'));
	}
	for (let i = 1; i <= 2; i++) {
		matches.push(makeEmptySlot(`SF-${i}`, 'Semifinals', 'upper'));
	}
	matches.push(makeEmptySlot('F-1', 'Finals', 'upper'));

	// Double Elimination from Round of 16
	for (let i = 1; i <= 4; i++) {
		matches.push(makeEmptySlot(`QFL-${i}`, 'Losers Round 1', 'lower'));
	}
	for (let i = 1; i <= 4; i++) {
		matches.push(makeEmptySlot(`SFL-${i}`, 'Losers Round 2', 'lower'));
	}
	for (let i = 5; i <= 6; i++) {
		matches.push(makeEmptySlot(`SFL-${i}`, 'Losers Round 3', 'lower'));
	}
	for (let i = 1; i <= 2; i++) {
		matches.push(makeEmptySlot(`FL-${i}`, 'Losers Round 4', 'lower'));
	}
	matches.push(makeEmptySlot('FL-3', 'Losers Semifinals', 'lower'));
	matches.push(makeEmptySlot('CBF', 'Losers Finals', 'lower'));

	matches.push(makeEmptySlot('GF-1', 'Grand Finals', 'grand_finals'));
	return matches;
}

export const oddt19: EditionImporter = {
	meta,
	async parse() {
		const parsed = await parseStandardTabsEdition(meta, { isTeam: false });
		return {
			...parsed,
			matches:
				parsed.matches && parsed.matches.length > 0 ? parsed.matches : buildEmptyOddt19Bracket()
		};
	}
};
