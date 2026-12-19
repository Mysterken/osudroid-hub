import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import { parseStandardTabsEdition } from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter, Grid } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 19,
	slug: 'oddt-19',
	shortName: 'ODDT 19',
	name: 'osu!droid 19th Discord Tournament',
	year: 2026,
	startDate: '2026-12-01',
	sheetId: '12WGhcifAkiZa5lUZd0vw9c76iYvWj-QMS81gk1NYVGs',
	format: '1v1',
	statusOverride: 'ongoing'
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

function parseScheduledPlayoffMatches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let inPlayoffSection = false;
	let player1Col = -1;
	let player2Col = -1;

	for (const row of grid) {
		const texts = row.map((c) => c.text.trim());
		const lower = texts.map((t) => t.toLowerCase());

		if (texts.some((t) => /^play-?off$/i.test(t))) {
			inPlayoffSection = true;
			player1Col = -1;
			player2Col = -1;
			continue;
		}
		if (!inPlayoffSection) continue;

		const p1Idx = lower.indexOf('player 1');
		const p2Idx = lower.indexOf('player 2');
		if (p1Idx !== -1 && p2Idx !== -1) {
			player1Col = p1Idx;
			player2Col = p2Idx;
			continue;
		}
		if (player1Col === -1 || player2Col === -1) continue;

		const teamA = texts[player1Col] ?? '';
		const teamB = texts[player2Col] ?? '';
		if (!teamA || !teamB || /^tbd$/i.test(teamA) || /^tbd$/i.test(teamB)) continue;

		const id = `PO-${String(matches.length + 1).padStart(2, '0')}`;
		matches.push({
			id,
			round: 'Play-Off',
			bracket: 'upper',
			teamA,
			teamB,
			scoreA: 0,
			scoreB: 0
		});
	}

	return matches;
}

export const oddt19: EditionImporter = {
	meta,
	async parse() {
		const parsed = await parseStandardTabsEdition(meta, { isTeam: false });
		const parsedMatches = parsed.matches ?? [];

		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const scheduleTab = tabs.find((t) => /^match schedule$/i.test(t.name));
		const scheduledPlayoffs = scheduleTab
			? parseScheduledPlayoffMatches(await fetchSheetGrid(meta.sheetId, scheduleTab.gid))
			: [];

		// Matches with results/details parsed from the sheet replace the schedule/bracket
		// placeholders that share the same pairing; the rest of the bracket stays as TBD slots.
		const pairKey = (a: string, b: string) => `${a.toLowerCase()}|${b.toLowerCase()}`;
		const parsedByPair = new Map(parsedMatches.map((m) => [pairKey(m.teamA, m.teamB), m]));
		const usedParsed = new Set<TournamentMatch>();
		const playoffMatches = scheduledPlayoffs.map((slot) => {
			const found = parsedByPair.get(pairKey(slot.teamA, slot.teamB));
			if (!found) return slot;
			usedParsed.add(found);
			return { ...found, id: slot.id };
		});
		const extraParsed = parsedMatches.filter((m) => !usedParsed.has(m));
		const parsedIds = new Set(extraParsed.map((m) => m.id));
		const bracket = buildEmptyOddt19Bracket().filter((slot) => !parsedIds.has(slot.id));

		return {
			...parsed,
			matches: [...playoffMatches, ...extraParsed, ...bracket]
		};
	}
};
