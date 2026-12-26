import type { TournamentMatch } from '../../../src/lib/models/tournament.ts';
import {
	compact,
	inferBracketAndRound,
	matchHeadingInRow,
	parseStandardTabsEdition
} from '../parsers/shared.ts';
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
		matches.push(makeEmptySlot(`RO32-${i}`, 'Round of 32', 'upper'));
	}
	for (let i = 1; i <= 8; i++) {
		matches.push(makeEmptySlot(`RO16-${i}`, 'Round of 16', 'upper'));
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

export function canonicalMatchId(id?: string): string {
	if (!id) return '';
	return id
		.trim()
		.toUpperCase()
		.replace(/^([A-Z0-9]+?-)0+(\d+)$/, '$1$2');
}

interface ScheduledMatchCols {
	no: number;
	id: number;
	room: number;
	time: number;
	p1: number;
	p2: number;
	ref: number;
	streamer: number;
	comm: number;
	vod: number;
}

function cleanScheduleText(raw?: string): string | undefined {
	const t = raw?.trim();
	if (!t || /^(n\/a|none|-|tba)$/i.test(t)) return undefined;
	return t;
}

function readScheduleHref(row: Grid[number], col: number): string | undefined {
	const href = col >= 0 ? row[col]?.href : undefined;
	return href && /^https?:\/\//i.test(href) ? href : undefined;
}

export function parseScheduledOddt19Matches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentHeading = '';
	let cols: ScheduledMatchCols | null = null;
	const sectionCounts = new Map<string, number>();

	for (const row of grid) {
		const texts = row.map((c) => c.text.trim());
		const lower = texts.map((t) => t.toLowerCase());

		const heading = matchHeadingInRow(texts.slice(0, 5));
		if (heading && !lower.some((c) => c === 'player 1' || c === 'team 1')) {
			currentHeading = texts.find(Boolean) ?? heading;
			continue;
		}

		const p1Idx = lower.findIndex((c) => c === 'player 1' || c === 'team 1');
		const p2Idx = lower.findIndex((c) => c === 'player 2' || c === 'team 2');
		if (p1Idx !== -1 && p2Idx !== -1) {
			cols = {
				no: lower.findIndex((c) => c === 'no.' || c === 'number'),
				id: lower.findIndex((c) => c === 'match id'),
				room: lower.findIndex((c) => c === 'room id'),
				time: lower.findIndex((c) => c.includes('time')),
				p1: p1Idx,
				p2: p2Idx,
				ref: lower.findIndex((c) => c === 'referee'),
				streamer: lower.findIndex((c) => c === 'streamer'),
				comm: lower.findIndex((c) => c.startsWith('commentator')),
				vod: lower.findIndex((c) => c.includes('stream link') || c === 'vod')
			};
			continue;
		}
		if (!cols) continue;

		// A row naming one player is kept: what the sheet lists must show over what the bracket implies
		const named = (name = '') => (/^tbd$/i.test(name) ? '' : name);
		const listedA = named(texts[cols.p1]);
		const listedB = named(texts[cols.p2]);
		if ((!listedA && !listedB) || /^(player|team)\s*[12]$/i.test(listedA)) continue;
		const teamA = listedA || 'TBD';
		const teamB = listedB || 'TBD';

		const noText = cols.no >= 0 ? cleanScheduleText(texts[cols.no]) : undefined;
		const explicitId = cols.id >= 0 ? cleanScheduleText(texts[cols.id]) : undefined;
		const info = inferBracketAndRound(explicitId, currentHeading, noText);
		const seq = (sectionCounts.get(info.round) ?? 0) + 1;
		sectionCounts.set(info.round, seq);
		const fallbackPrefix =
			info.round === 'Play-Off'
				? 'PO'
				: info.round
						.replace(/[^A-Z0-9]/gi, '')
						.slice(0, 4)
						.toUpperCase();
		const id = explicitId ?? `${fallbackPrefix}-${seq}`;

		matches.push(
			compact({
				id,
				round: info.round,
				bracket: info.bracket,
				roomId: cols.room >= 0 ? cleanScheduleText(texts[cols.room]) : undefined,
				date: cols.time >= 0 ? cleanScheduleText(texts[cols.time]) : undefined,
				teamA,
				teamB,
				scoreA: 0,
				scoreB: 0,
				referee: cols.ref >= 0 ? cleanScheduleText(texts[cols.ref]) : undefined,
				streamer: cols.streamer >= 0 ? cleanScheduleText(texts[cols.streamer]) : undefined,
				commentator: cols.comm >= 0 ? cleanScheduleText(texts[cols.comm]) : undefined,
				vodUrl: readScheduleHref(row, cols.vod),
				mpLink: readScheduleHref(row, cols.room)
			})
		);
	}

	return matches;
}

export function mergeOddt19Matches(
	parsedMatches: TournamentMatch[],
	scheduledMatches: TournamentMatch[]
): TournamentMatch[] {
	const pairKey = (m: Pick<TournamentMatch, 'round' | 'teamA' | 'teamB'>) =>
		`${m.round.toLowerCase()}|${m.teamA.trim().toLowerCase()}|${m.teamB.trim().toLowerCase()}`;

	const parsedById = new Map<string, TournamentMatch>();
	const parsedByPair = new Map<string, TournamentMatch>();
	for (const m of parsedMatches) {
		const cid = canonicalMatchId(m.id);
		if (cid) parsedById.set(cid, m);
		parsedByPair.set(pairKey(m), m);
	}

	const usedParsed = new Set<TournamentMatch>();
	const resolvedScheduled = scheduledMatches.map((slot) => {
		const cid = canonicalMatchId(slot.id);
		const found = (cid ? parsedById.get(cid) : undefined) ?? parsedByPair.get(pairKey(slot));
		if (!found) return slot;
		usedParsed.add(found);
		return { ...found, id: slot.id ?? found.id };
	});

	const extraParsed = parsedMatches.filter((m) => !usedParsed.has(m));
	const allResolved = [...resolvedScheduled, ...extraParsed];

	const compareById = (a: TournamentMatch, b: TournamentMatch) =>
		(a.id ?? '').localeCompare(b.id ?? '', undefined, { numeric: true });

	const playoffMatches = allResolved.filter((m) => m.round === 'Play-Off').sort(compareById);
	const bracketMatches = allResolved.filter((m) => m.round !== 'Play-Off');

	const bracketById = new Map<string, TournamentMatch>();
	for (const m of bracketMatches) {
		const cid = canonicalMatchId(m.id);
		if (cid) bracketById.set(cid, m);
	}

	const placedInBracket = new Set<TournamentMatch>();
	const bracket = buildEmptyOddt19Bracket().map((slot) => {
		const found = bracketById.get(canonicalMatchId(slot.id));
		if (!found) return slot;
		placedInBracket.add(found);
		return found;
	});

	const overflowBracket = bracketMatches.filter((m) => !placedInBracket.has(m)).sort(compareById);

	return [...playoffMatches, ...bracket, ...overflowBracket];
}

export const oddt19: EditionImporter = {
	meta,
	async parse() {
		const parsed = await parseStandardTabsEdition(meta, { isTeam: false });
		const parsedMatches = parsed.matches ?? [];

		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const scheduleTab = tabs.find((t) => /^match schedule$/i.test(t.name));
		const scheduledMatches = scheduleTab
			? parseScheduledOddt19Matches(await fetchSheetGrid(meta.sheetId, scheduleTab.gid))
			: [];

		return {
			...parsed,
			matches: mergeOddt19Matches(parsedMatches, scheduledMatches)
		};
	}
};
