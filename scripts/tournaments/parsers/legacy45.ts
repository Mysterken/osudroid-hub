import type {
	Tournament,
	TournamentMappoolRound,
	TournamentMatch,
	TournamentStanding
} from '../../../src/lib/models/tournament.ts';
import { normalizeCountry } from '../countryUtils.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, Grid, TournamentMappoolMap } from '../types.ts';
import {
	compact,
	derivePlacementsFromMatches,
	extractOsuBeatmapInfo,
	findTiebreakerSetId,
	formatRoundTitle,
	inferBracketAndRound,
	nonEmptyArr,
	normalizePlacement,
	placementToRank,
	ROUND_HEADINGS,
	SLOT_REGEX
} from './shared.ts';

function detectCols789Mod(s: string): string {
	const lower = s.toLowerCase();
	if (lower === 'hr' || lower.includes('hard rock') || lower.includes('(hr)')) return 'HR';
	if (lower === 'hd' || lower.includes('hidden') || lower.includes('(hd)')) return 'HD';
	if (lower === 'dt' || lower.includes('double time') || lower.includes('(dt)')) return 'DT';
	if (lower === 'fm' || lower.includes('free mod') || lower.includes('(fm)')) return 'FM';
	if (lower === 'tb' || lower.includes('tiebreaker') || lower.includes('(tb)')) return 'TB';
	return 'NM';
}

function detectCols789Heading(c7: string, c8: string): string | null {
	const match =
		ROUND_HEADINGS.find((h) => c7.toUpperCase() === h) ??
		ROUND_HEADINGS.find((h) => c8.toUpperCase() === h);
	if (match) return formatRoundTitle(match);
	return /final special/i.test(c8) ? 'Final Special' : null;
}

const COL7_MOD_REGEX =
	/^(nm|hr|hd|dt|fm|tb|no mod|hard rock|hidden|double time|free mod|tiebreaker|\([a-z]{2}\))$/i;

function extractPackUrl789(row: Grid[number], c7: string, c8: string): string | undefined {
	if (!/google drive|dropbox|mediafire|mega|download/i.test(`${c7} ${c8}`)) return undefined;
	return row[8]?.href || row[7]?.href || c8.match(/https?:\/\/\S+/)?.[0];
}

function parseCols789Map(
	row: Grid[number],
	c8: string,
	c9: string,
	currentMod: string,
	existingCount: number
): TournamentMappoolMap | null {
	if (!c9.includes(' - ') || /https?:/i.test(c9) || /^note:/i.test(c9)) return null;
	const slot =
		currentMod === 'TB' || /^\(TB\)/i.test(c9)
			? 'TB'
			: `${currentMod}${/^[0-9S]+$/i.test(c8) ? c8 : existingCount + 1}`;
	return {
		slot,
		title: c9.replace(/^\(TB\)\s*/i, '').trim(),
		...extractOsuBeatmapInfo([row[9]?.href])
	};
}

function extractMappoolsCols789(grid: Grid): {
	mappools: TournamentMappoolRound[];
	tiebreakerSetId?: number;
} {
	const roundsOrder: string[] = [];
	const roundMaps = new Map<string, TournamentMappoolMap[]>();
	const roundPacks = new Map<string, string>();
	let currentRound = 'Qualifiers';
	let currentMod = 'NM';

	const ensureRound = (r: string) => {
		if (!roundMaps.has(r)) {
			roundMaps.set(r, []);
			roundsOrder.push(r);
		}
	};

	for (const row of grid) {
		const c7 = (row[7]?.text ?? '').trim();
		const c8 = (row[8]?.text ?? '').trim();
		const c9 = (row[9]?.text ?? '').trim();

		const heading = detectCols789Heading(c7, c8);
		if (heading) {
			currentRound = heading;
			currentMod = 'NM';
			ensureRound(currentRound);
			continue;
		}

		const packUrl = extractPackUrl789(row, c7, c8);
		if (packUrl) {
			ensureRound(currentRound);
			if (!roundPacks.has(currentRound)) roundPacks.set(currentRound, packUrl);
			continue;
		}

		if (c7 && COL7_MOD_REGEX.test(c7.replace(/\s+/g, ' '))) currentMod = detectCols789Mod(c7);

		const map = parseCols789Map(
			row,
			c8,
			c9,
			currentMod,
			(roundMaps.get(currentRound) ?? []).length
		);
		if (map) {
			ensureRound(currentRound);
			roundMaps.get(currentRound)!.push(map);
		}
	}

	const mappools: TournamentMappoolRound[] = roundsOrder
		.map((r) => compact({ round: r, packUrl: roundPacks.get(r), maps: roundMaps.get(r) ?? [] }))
		.filter((r) => r.maps.length > 0);

	return { mappools, tiebreakerSetId: findTiebreakerSetId(mappools) };
}

function cleanLegacyScore(s?: string): number | undefined {
	const raw = (s ?? '').replace(/,/g, '').trim();
	if (!raw) return undefined;
	if (/^failed$/i.test(raw)) return 0;
	return /^\d+$/.test(raw) ? Number(raw) : undefined;
}

function resolvePickedBySide(
	slot: string,
	rawA: string,
	rawB: string
): 'A' | 'B' | 'TB' | undefined {
	if (slot === 'TB') return 'TB';
	if (SLOT_REGEX.test(rawA) && !SLOT_REGEX.test(rawB)) return 'A';
	if (SLOT_REGEX.test(rawB) && !SLOT_REGEX.test(rawA)) return 'B';
	return undefined;
}

function parseBanSlot(cell?: string): string[] {
	const val = (cell ?? '').trim().toUpperCase();
	return SLOT_REGEX.test(val) ? [val] : [];
}

function collectLegacySideScores(
	p1: string,
	s1: number | undefined,
	p2: string,
	s2: number | undefined
): Array<{ username: string; score: number }> {
	return [
		{ username: p1, score: s1 },
		{ username: p2, score: s2 }
	].filter(
		(e): e is { username: string; score: number } => Boolean(e.username) && e.score !== undefined
	);
}

function resolve4RowPickedCol(sideRows: Grid, totalCol: number, foundTotal: number): number {
	const effectiveTotalCol =
		cleanLegacyScore(sideRows[0][totalCol]?.text) !== undefined
			? totalCol
			: foundTotal !== -1
				? foundTotal
				: totalCol;
	for (const cand of [effectiveTotalCol, effectiveTotalCol - 1].filter((idx) => idx >= 20)) {
		if (cleanLegacyScore(sideRows[0][cand]?.text) !== undefined) return cand;
	}
	return effectiveTotalCol;
}

function parse4RowMapSlot(
	sideRows: Grid,
	c: number,
	players: [string, string, string, string]
): NonNullable<TournamentMatch['maps']>[number] | null {
	const rawA = (sideRows[0][c]?.text ?? '')
		.trim()
		.replace(/[\s/]+/g, '')
		.toUpperCase();
	const rawB = (sideRows[2][c]?.text ?? '')
		.trim()
		.replace(/[\s/]+/g, '')
		.toUpperCase();
	const rawSlot = rawA || rawB;
	const a1 = cleanLegacyScore(sideRows[0][c + 1]?.text);
	const b1 = cleanLegacyScore(sideRows[2][c + 1]?.text);
	if (!SLOT_REGEX.test(rawSlot) && (a1 === undefined || b1 === undefined)) return null;

	const a2 = cleanLegacyScore(sideRows[1][c + 1]?.text);
	const b2 = cleanLegacyScore(sideRows[3][c + 1]?.text);
	const scoreA = (a1 ?? 0) + (a2 ?? 0);
	const scoreB = (b1 ?? 0) + (b2 ?? 0);
	if (scoreA === 0 && scoreB === 0) return null;

	const winner =
		scoreA !== scoreB ? (scoreA > scoreB ? ('A' as const) : ('B' as const)) : undefined;
	return compact({
		slot: SLOT_REGEX.test(rawSlot) ? rawSlot : undefined,
		pickedBy: resolvePickedBySide(rawSlot, rawA, rawB),
		scoreA,
		scoreB,
		winner,
		playerScoresA: nonEmptyArr(collectLegacySideScores(players[0], a1, players[1], a2)),
		playerScoresB: nonEmptyArr(collectLegacySideScores(players[2], b1, players[3], b2))
	});
}

function parse4RowMaps(
	sideRows: Grid,
	mapsEnd: number,
	players: [string, string, string, string]
): NonNullable<TournamentMatch['maps']> {
	const maps: NonNullable<TournamentMatch['maps']> = [];
	for (let c = 14; c < mapsEnd; c += 2) {
		const map = parse4RowMapSlot(sideRows, c, players);
		if (map) maps.push(map);
	}
	return maps;
}

function compute4RowFinalScore(
	maps: NonNullable<TournamentMatch['maps']>,
	totalA: number,
	totalB: number
): { finalA: number; finalB: number; winner?: 'A' | 'B' } {
	if (maps.some((m) => (m.scoreA ?? 0) > 0 || (m.scoreB ?? 0) > 0)) {
		const winsA = maps.filter((m) => m.winner === 'A').length;
		const winsB = maps.filter((m) => m.winner === 'B').length;
		const hasCumulativeTieOrUpset =
			(totalA > 0 || totalB > 0) &&
			totalA !== totalB &&
			(winsA === winsB || totalA > totalB !== winsA > winsB);
		return {
			finalA: winsA,
			finalB: winsB,
			...(hasCumulativeTieOrUpset ? { winner: totalA > totalB ? 'A' : 'B' } : {})
		};
	}
	if (totalA > 0 || totalB > 0) {
		return { finalA: totalA > totalB ? 1 : 0, finalB: totalB > totalA ? 1 : 0 };
	}
	return { finalA: totalA, finalB: totalB };
}

function isWbdMatch(mapsCount: number, scoreA: number, scoreB: number): boolean {
	return mapsCount === 0 && (scoreA + scoreB === 1 || (scoreA === 0 && scoreB === 0));
}

/** The draw of the ODDT 4 first round misspells two registered players. */
const MISSPELT_NAMES: Record<string, string> = {
	Zendonioo: 'Zendunioo',
	Restartzi: 'Restratzi'
};

function registeredName(name: string): string {
	return MISSPELT_NAMES[name] ?? name;
}

function parse4RowMatchBlock(
	grid: Grid,
	r: number,
	matchId: string,
	currentSection: string,
	totalCol: number,
	foundTotal: number,
	isDraw: boolean
): TournamentMatch | null {
	const sideRows = [1, 2, 3, 4]
		.map((dr) => grid[r + dr])
		.filter((row): row is Grid[number] => Boolean(row && (row[13]?.text ?? '').trim()));
	if (sideRows.length !== 4) return null;

	const players = sideRows.map((row) => registeredName(row[13].text.trim())) as [
		string,
		string,
		string,
		string
	];
	const pickedCol = resolve4RowPickedCol(sideRows, totalCol, foundTotal);
	const totalA =
		(cleanLegacyScore(sideRows[0][pickedCol]?.text) ?? 0) +
		(cleanLegacyScore(sideRows[1][pickedCol]?.text) ?? 0);
	const totalB =
		(cleanLegacyScore(sideRows[2][pickedCol]?.text) ?? 0) +
		(cleanLegacyScore(sideRows[3][pickedCol]?.text) ?? 0);

	// A first round block has no ban column: its last map sits right before the totals
	const maps = parse4RowMaps(sideRows, isDraw ? pickedCol : pickedCol - 2, players);
	// A drawn pair that never played has no score to say who went through
	if (isDraw && maps.length === 0) return null;
	const isThird =
		/bronze|third\s*place/i.test(currentSection) || matchId.toLowerCase() === 'bronze';
	const info = isThird
		? { round: '3rd Place Match', bracket: 'lower' as const }
		: inferBracketAndRound(undefined, currentSection, matchId);
	const { finalA, finalB, winner } = compute4RowFinalScore(maps, totalA, totalB);

	return compact({
		id: matchId,
		round: info.round,
		bracket: info.bracket,
		date: sideRows[1][11]?.text.trim() || sideRows[0][11]?.text.trim() || undefined,
		teamA: `${players[0]} & ${players[1]}`,
		teamB: `${players[2]} & ${players[3]}`,
		scoreA: finalA,
		scoreB: finalB,
		...(winner ? { winner } : {}),
		// These pairs are only drawn for the round, so no standing lists them as a team
		...(isDraw
			? {
					playersA: [{ username: players[0] }, { username: players[1] }],
					playersB: [{ username: players[2] }, { username: players[3] }]
				}
			: {}),
		bansA: nonEmptyArr(parseBanSlot(sideRows[0][pickedCol - 1]?.text)),
		bansB: nonEmptyArr(parseBanSlot(sideRows[2][pickedCol - 1]?.text)),
		maps: nonEmptyArr(maps),
		resultType: isWbdMatch(maps.length, finalA, finalB) ? ('wbd' as const) : undefined
	});
}

function find2RowResultScores(
	rowA: Grid[number],
	rowB: Grid[number],
	resCol: number
): { scoreA: number; scoreB: number; banCol: number } | null {
	for (const rc of [resCol, 45, 41, 37, 33, 29]) {
		const a = (rowA[rc]?.text ?? '').trim();
		const b = (rowB[rc]?.text ?? '').trim();
		if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
			return { scoreA: Number(a), scoreB: Number(b), banCol: rc - 1 };
		}
	}
	return null;
}

function parse2RowMaps(
	rowA: Grid[number],
	rowB: Grid[number],
	effectiveBanCol: number
): NonNullable<TournamentMatch['maps']> {
	const maps: NonNullable<TournamentMatch['maps']> = [];
	for (let c = 14; c < effectiveBanCol; c += 2) {
		const slotA = (rowA[c]?.text ?? '').trim().replace(/\s+/g, '').toUpperCase();
		const slotB = (rowB[c]?.text ?? '').trim().replace(/\s+/g, '').toUpperCase();
		const slotCand = slotA || slotB;
		const valA = cleanLegacyScore(rowA[c + 1]?.text);
		const valB = cleanLegacyScore(rowB[c + 1]?.text);
		if (!SLOT_REGEX.test(slotCand) && (valA === undefined || valB === undefined)) continue;

		const pickedBy = resolvePickedBySide(slotCand, slotA, slotB);
		maps.push({
			...(SLOT_REGEX.test(slotCand) ? { slot: slotCand } : {}),
			...(pickedBy ? { pickedBy } : {}),
			...(valA !== undefined ? { scoreA: valA } : {}),
			...(valB !== undefined ? { scoreB: valB } : {}),
			...(valA !== undefined && valB !== undefined && valA !== valB
				? { winner: valA > valB ? 'A' : 'B' }
				: {})
		});
	}
	return maps;
}

function parse2RowMatchBlock(
	rowA: Grid[number],
	rowB: Grid[number],
	c11: string,
	currentSection: string,
	resCol: number,
	nextMatchNum: number
): TournamentMatch | null {
	const teamA = (rowA[13]?.text ?? '').trim();
	const teamB = (rowB[13]?.text ?? '').trim();
	if (!teamA || !teamB || /^player$/i.test(teamA) || /^player$/i.test(teamB)) return null;

	const result = find2RowResultScores(rowA, rowB, resCol);
	if (!result || (c11 && !/^\d{1,2}\/\d{1,2}/.test(c11))) return null;

	const maps = parse2RowMaps(rowA, rowB, result.banCol);
	const info = /grand\s*final/i.test(currentSection)
		? { round: 'Grand Finals', bracket: 'grand_finals' as const }
		: inferBracketAndRound(undefined, currentSection);

	return compact({
		id: `M-${nextMatchNum}`,
		round: info.round,
		bracket: info.bracket,
		date: c11 || undefined,
		teamA,
		teamB,
		scoreA: result.scoreA,
		scoreB: result.scoreB,
		bansA: nonEmptyArr(parseBanSlot(rowA[result.banCol]?.text)),
		bansB: nonEmptyArr(parseBanSlot(rowB[result.banCol]?.text)),
		maps: nonEmptyArr(maps),
		resultType: isWbdMatch(maps.length, result.scoreA, result.scoreB) ? ('wbd' as const) : undefined
	});
}

function parseRightHandMatches(
	grid: Grid,
	defaultRound: string,
	mode: '4row' | '2row'
): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = defaultRound;
	let totalCol = 25;
	let resCol = 29;

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const c11 = (row[11]?.text ?? '').trim();
		const headingMatch = ROUND_HEADINGS.find((h) => c11.toUpperCase().includes(h));
		if (headingMatch && !/^match\s+/i.test(c11)) currentSection = c11.replace(/\//g, ' - ');
		else if (/third\s*place\s*playoff/i.test(c11)) currentSection = 'Third place Playoff';

		const foundTotal = row.findIndex((c, idx) => idx >= 20 && /^total$/i.test(c.text.trim()));
		if (foundTotal !== -1) totalCol = foundTotal + 1;
		const foundRes = row.findIndex((c, idx) => idx >= 24 && /^result$/i.test(c.text.trim()));
		if (foundRes !== -1) resCol = foundRes;

		const matchHeader = c11.match(/^(Match|Bracket)\s+([A-Za-z0-9]+)$/i);
		if (mode === '4row' && matchHeader) {
			const match = parse4RowMatchBlock(
				grid,
				r,
				matchHeader[2],
				currentSection,
				totalCol,
				foundTotal,
				/^bracket$/i.test(matchHeader[1])
			);
			if (match) matches.push(match);
			continue;
		}

		if (mode === '2row' && grid[r + 1]) {
			const match = parse2RowMatchBlock(
				row,
				grid[r + 1],
				c11,
				currentSection,
				resCol,
				matches.length + 1
			);
			if (match) {
				matches.push(match);
				r += 1;
			}
		}
	}

	return matches;
}

function buildLegacyPlayer(
	username: string,
	rawCountry?: string,
	rawRank?: string
): { username: string; country?: string; countryCode?: string; rank?: number } {
	const { country, countryCode } = normalizeCountry(rawCountry);
	const rankNum = rawRank && /^\d+$/.test(rawRank) ? Number(rawRank) : undefined;
	return {
		username,
		...(country ? { country } : {}),
		...(countryCode ? { countryCode } : {}),
		...(rankNum ? { rank: rankNum } : {})
	};
}

function regKey4(s: string): string {
	return s.replace(/\s+/g, '').toLowerCase();
}

function parseOddt4TeamPair(
	row: Grid[number],
	next: Grid[number] | undefined,
	usedPlayers: Set<string>
): TournamentStanding | null {
	const c0 = (row[0]?.text ?? '').trim();
	const c2 = (row[2]?.text ?? '').trim();
	if (!/^\d+$/.test(c0) || !c2) return null;

	const p2Name = (next?.[2]?.text ?? '').trim();
	const player1 = buildLegacyPlayer(c2, row[3]?.text, row[4]?.text?.trim());
	const teamPlayers = [player1];
	usedPlayers.add(regKey4(c2));

	if (p2Name) {
		teamPlayers.push(buildLegacyPlayer(p2Name, next?.[3]?.text, next?.[4]?.text?.trim()));
		usedPlayers.add(regKey4(p2Name));
	}

	const placement = normalizePlacement((row[5]?.text ?? '').trim() || 'Top 16');
	return compact({
		placement,
		placementRank: placementToRank(placement),
		teamName: p2Name ? `${c2} & ${p2Name}` : c2,
		country: player1.country,
		countryCode: player1.countryCode,
		players: teamPlayers
	});
}

function parseOddt4Standings(grid: Grid): TournamentStanding[] {
	const regPlayers = new Map<string, ReturnType<typeof buildLegacyPlayer>>();
	const teamStandings: TournamentStanding[] = [];
	const usedPlayers = new Set<string>();
	let inTeamsSection = false;

	for (let r = 3; r < grid.length; r++) {
		const row = grid[r];
		const c0 = (row[0]?.text ?? '').trim();
		const c2 = (row[2]?.text ?? '').trim();

		if (/^team$/i.test(c0) && /^player$/i.test(c2)) {
			inTeamsSection = true;
			continue;
		}
		if (!inTeamsSection) {
			if (c2 && !/^(participant|player|seed|no)$/i.test(c2) && !/^\d+$/.test(c2)) {
				const k = regKey4(c2);
				if (!regPlayers.has(k)) {
					regPlayers.set(k, buildLegacyPlayer(c2, row[3]?.text, row[4]?.text?.trim()));
				}
			}
			continue;
		}
		const standing = parseOddt4TeamPair(row, grid[r + 1], usedPlayers);
		if (standing) {
			teamStandings.push(standing);
			r += 1;
		}
	}

	const qualStandings = [...regPlayers.values()]
		.filter((p) => !usedPlayers.has(regKey4(p.username)))
		.map((p) =>
			compact({
				placement: 'Qualifiers',
				placementRank: 64,
				country: p.country,
				countryCode: p.countryCode,
				players: [p]
			})
		);

	return [...teamStandings, ...qualStandings].sort(
		(a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999)
	);
}

export async function parseOddt4(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);
	const grid = await fetchSheetGrid(spec.sheetId, (tabs[0] ?? { gid: '0' }).gid);

	const standings = parseOddt4Standings(grid);
	const matches = parseRightHandMatches(grid, '1st Round', '4row');
	const { mappools, tiebreakerSetId } = extractMappoolsCols789(grid);

	return {
		links: { sheet: sheetUrl },
		standings,
		mappools,
		...(tiebreakerSetId ? { tiebreakerSetId } : {}),
		matches
	};
}

function parseOddt5StaffRow(
	row: Grid[number],
	role: string,
	staffGroups: Map<string, Map<string, { username: string; countryCode?: string }>>,
	seen: Set<string>
): void {
	if (!role) return;
	const bucket =
		staffGroups.get(role) ?? new Map<string, { username: string; countryCode?: string }>();
	for (let sc = 2; sc <= 5; sc++) {
		const cellVal = (row[sc]?.text ?? '').trim();
		const m = cellVal.match(/^\(([A-Z]{2})\)\s*(.+)$/);
		const username = (m ? m[2] : cellVal).trim();
		const dedupKey = `staff:${role}:${username.toLowerCase()}`;
		if (username && !seen.has(dedupKey)) {
			seen.add(dedupKey);
			bucket.set(username.toLowerCase(), {
				username,
				...(m?.[1] ? { countryCode: m[1] } : {})
			});
		}
	}
	if (bucket.size > 0) staffGroups.set(role, bucket);
}

function parseOddt5StandingRow(row: Grid[number], seen: Set<string>): TournamentStanding | null {
	const c2 = (row[2]?.text ?? '').trim();
	if (
		!c2 ||
		/^(participants?|player)$/i.test(c2) ||
		/^\d+$/.test(c2) ||
		seen.has(c2.toLowerCase())
	) {
		return null;
	}
	seen.add(c2.toLowerCase());

	const player = buildLegacyPlayer(c2, row[3]?.text, row[4]?.text?.trim());
	if (!player.country && !player.rank) return null;

	const c6 = (row[6]?.text ?? '').trim();
	const rawPlacement = c6 ? normalizePlacement(c6) : 'Participant';
	return {
		placement: rawPlacement,
		placementRank: placementToRank(rawPlacement),
		...(player.country ? { country: player.country } : {}),
		...(player.countryCode ? { countryCode: player.countryCode } : {}),
		players: [player]
	};
}

export async function parseOddt5(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);
	const grid = await fetchSheetGrid(spec.sheetId, (tabs[0] ?? { gid: '0' }).gid);

	const standings: TournamentStanding[] = [];
	const staffGroups = new Map<string, Map<string, { username: string; countryCode?: string }>>();
	const seen = new Set<string>();
	let rulesNote = '';
	let inStaffTable = false;

	for (let r = 1; r < grid.length; r++) {
		const row = grid[r];
		const c0 = (row[0]?.text ?? '').trim();

		if (/tournament rules/i.test(c0)) rulesNote = c0.replace(/^TOURNAMENT RULES\s*/i, '').trim();
		if (/^tournament staff$/i.test(c0)) {
			inStaffTable = true;
			continue;
		}
		if (inStaffTable) {
			if (/^thank you/i.test(c0)) inStaffTable = false;
			else parseOddt5StaffRow(row, c0, staffGroups, seen);
			continue;
		}

		const standing = parseOddt5StandingRow(row, seen);
		if (standing) standings.push(standing);
	}

	const matches = parseRightHandMatches(grid, 'Qualify Round', '2row');
	const finalStandings = derivePlacementsFromMatches(standings, matches);
	const { mappools, tiebreakerSetId } = extractMappoolsCols789(grid);
	const staff = [...staffGroups.entries()].map(([role, map]) => ({
		role,
		grantsBadge: true,
		players: [...map.values()]
	}));

	return {
		links: { sheet: sheetUrl },
		...(rulesNote ? { rules: { notes: rulesNote } } : {}),
		standings: finalStandings,
		...(staff.length > 0 ? { staff } : {}),
		mappools,
		...(tiebreakerSetId ? { tiebreakerSetId } : {}),
		matches
	};
}
