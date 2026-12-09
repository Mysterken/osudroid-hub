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
	nonEmptyArr,
	normalizePlacement,
	placementToRank,
	ROUND_HEADINGS,
	SLOT_REGEX
} from './shared.ts';

function detectModPrefix(raw: string): string {
	const t = raw.toLowerCase();
	if (t.includes('hard rock') || t.includes('(hr)')) return 'HR';
	if (t.includes('hidden') || t.includes('(hd)')) return 'HD';
	if (t.includes('double time') || t.includes('(dt)')) return 'DT';
	if (t.includes('free mod') || t.includes('(fm)')) return 'FM';
	if (t.includes('tie') || t.includes('(tb)')) return 'TB';
	return 'NM';
}

function isRoundLabel(raw: string): string | undefined {
	const t = raw.trim();
	if (!t) return undefined;
	if (
		/^(round\s*\d+|qualify\s*round|1st\s*round|2nd\s*round|quarter[\s-]*finals?|semi[\s-]*finals?|finals?)$/i.test(
			t
		)
	) {
		return formatRoundTitle(t);
	}
	return undefined;
}

const MOD_LABEL_REGEX =
	/(no mod|\(nm\)|hard rock|\(hr\)|hidden|\(hd\)|double time|\(dt\)|free mod|\(fm\)|tie-?breaker|\(tb\))/i;

function recordOddt12Col0(
	p0: string,
	inMainParticipantList: boolean,
	refs: Set<string>,
	players: Map<string, TournamentStanding>
): void {
	if (!p0) return;
	if (/\(ref\)/i.test(p0)) {
		refs.add(p0.replace(/\(ref\)/gi, '').trim());
		return;
	}
	if (
		!inMainParticipantList ||
		/^(participant|qualifiers|finalist|round|semi|final|note)/i.test(p0) ||
		p0.length > 40
	) {
		return;
	}
	const key = p0.toLowerCase();
	if (!players.has(key)) {
		players.set(key, {
			placement: 'Participant',
			placementRank: 64,
			players: [{ username: p0 }]
		});
	}
}

function collectOddt12SlotRange(texts: string[], start: number, end: number): string[] {
	const result: string[] = [];
	for (let mc = start; mc < end; mc++) {
		const tok = (texts[mc] ?? '').trim().toUpperCase();
		if (SLOT_REGEX.test(tok)) result.push(tok);
	}
	return result;
}

function collectOddt12BanTokens(grid: Grid, r: number, p2Idx: number, resIdx: number): string[] {
	const banTokens: string[] = [];
	for (let dr = 0; dr <= 2; dr++) {
		const candRow = grid[r + dr];
		if (!candRow) break;
		const c6Text = (candRow[6]?.text ?? '').trim();
		const p2Text = (candRow[p2Idx]?.text ?? '').trim();
		if (dr > 0 && c6Text && p2Text && !SLOT_REGEX.test(c6Text)) break;

		for (let bc = resIdx; bc < candRow.length; bc++) {
			const raw = (candRow[bc]?.text ?? '').trim();
			if (/^\d+\s*-\s*\d+$/.test(raw)) continue;
			const tokens = raw
				.replace(/ban/gi, '')
				.split(/[\s,-]+/)
				.map((s) => s.trim().toUpperCase())
				.filter((s) => SLOT_REGEX.test(s));
			for (const tok of tokens) {
				if (!banTokens.includes(tok)) banTokens.push(tok);
			}
		}
	}
	return banTokens;
}

function scanOddt12ScoreWindow(
	grid: Grid,
	r: number,
	p2Idx: number
): { scoreStr: string; scoreRow: Grid[number]; scoreRowIdx: number; mapWinRow: Grid[number] } {
	let scoreRow = grid[r];
	let scoreRowIdx = r;
	let mapWinRow = grid[r + 1] ?? [];
	let scoreStr = '';

	for (let dr = 0; dr <= 2; dr++) {
		const candRow = grid[r + dr];
		if (!candRow) break;
		const candTexts = candRow.map((c) => c.text.trim());
		if (dr > 0 && candTexts[6] && candTexts[p2Idx] && !SLOT_REGEX.test(candTexts[6])) break;

		const hitIdx = candTexts.findIndex(
			(t, idx) => idx >= 12 && /^(\d+\s*-\s*\d+|win by default)$/i.test(t)
		);
		if (hitIdx !== -1 && !scoreStr) {
			scoreStr = candTexts[hitIdx];
			scoreRow = candRow;
			scoreRowIdx = r + dr;
		}
		if (
			dr > 0 &&
			candTexts.slice(6, Math.min(candTexts.length, p2Idx + 5)).some((t) => SLOT_REGEX.test(t))
		) {
			mapWinRow = candRow;
		}
	}

	return { scoreStr, scoreRow, scoreRowIdx, mapWinRow };
}

function parseOddt12MatchBlock(
	grid: Grid,
	r: number,
	texts: string[],
	currentRound: string,
	nextMatchNum: number
): { match: TournamentMatch; endRow: number } | null {
	const c6 = texts[6] ?? '';
	const p2Idx = texts.findIndex(
		(t, idx) =>
			idx >= 9 &&
			idx <= 13 &&
			Boolean(t) &&
			!SLOT_REGEX.test(t) &&
			!/^(map|result|win|ban|\d|-)/i.test(t)
	);
	if (
		!c6 ||
		p2Idx === -1 ||
		SLOT_REGEX.test(c6) ||
		/^(player\s*1|schedule|mappool|map|result|win\s*by\s*default|win|-)/i.test(c6)
	) {
		return null;
	}

	const { scoreStr, scoreRow, scoreRowIdx, mapWinRow } = scanOddt12ScoreWindow(grid, r, p2Idx);
	if (!scoreStr) return null;

	const sp = scoreStr.match(/(\d+)\s*-\s*(\d+)/);
	const scoreA = sp ? Number(sp[1]) : 1;
	const scoreB = sp ? Number(sp[2]) : 0;

	const winTexts = mapWinRow.map((c) => c.text.trim());
	const scoreRowTexts = scoreRow.map((c) => c.text.trim());
	const resIdx = Math.max(
		12,
		scoreRowTexts.findIndex((t, idx) => idx >= 12 && /^(\d+\s*-\s*\d+|win by default)$/i.test(t))
	);

	const picksA = collectOddt12SlotRange(winTexts, 6, p2Idx);
	const picksB = collectOddt12SlotRange(winTexts, p2Idx, resIdx);
	const banTokens = collectOddt12BanTokens(grid, r, p2Idx, resIdx);
	const nextTexts = (grid[r + 1] ?? []).map((c) => c.text.trim());
	const isWbd = /win by default/i.test(scoreStr) || scoreA + scoreB === 1;

	return {
		endRow: scoreRowIdx,
		match: {
			id: `R${nextMatchNum}`,
			round: currentRound,
			bracket: 'upper',
			date: texts[5] && nextTexts[5] ? `${texts[5]} ${nextTexts[5]}` : texts[5] || undefined,
			teamA: c6,
			teamB: texts[p2Idx],
			scoreA,
			scoreB,
			...(isWbd ? { resultType: 'wbd' as const } : {}),
			...(picksA.length > 0 ? { picksA } : {}),
			...(picksB.length > 0 ? { picksB } : {}),
			...(banTokens.length > 0 ? { bansA: banTokens.slice(0, 1), bansB: banTokens.slice(1) } : {})
		}
	};
}

function addMissingMatchPlayers(
	matches: TournamentMatch[],
	players: Map<string, TournamentStanding>
): void {
	for (const m of matches) {
		for (const name of [m.teamA, m.teamB]) {
			const key = name.toLowerCase();
			if (!players.has(key)) {
				players.set(key, {
					placement: 'Participant',
					placementRank: 64,
					players: [{ username: name }]
				});
			}
		}
	}
}

function parseLegacyPoolMapRow(
	modPrefix: string,
	numText: string,
	titleText: string,
	href: string | undefined,
	mapCount: number
): TournamentMappoolMap | null {
	if (!titleText.includes(' - ') || /https?:/i.test(titleText)) return null;
	const slot =
		modPrefix === 'TB' ? 'TB' : `${modPrefix}${/^\d+$/.test(numText) ? numText : mapCount + 1}`;
	return { slot, title: titleText, ...extractOsuBeatmapInfo([href]) };
}

function flushLegacyPoolRound(
	mappools: TournamentMappoolRound[],
	round: string,
	maps: TournamentMappoolMap[],
	packUrl?: string
): void {
	if (maps.length > 0) {
		mappools.push(compact({ round, packUrl, maps }));
	}
}

function extractOddt12PackUrl(row: Grid[number], texts: string[]): string | undefined {
	const c1 = texts[1] ?? '';
	const c3 = texts[3] ?? '';
	if (!/download link/i.test(c1) && !/https?:\/\/drive\.google/i.test(c3)) return undefined;
	return row[3]?.href || c3.match(/https?:\/\/\S+/)?.[0];
}

export async function parseOddt12(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);
	const grid = await fetchSheetGrid(spec.sheetId, (tabs[0] ?? { gid: '0' }).gid);

	const players = new Map<string, TournamentStanding>();
	const refs = new Set<string>();
	const mappools: TournamentMappoolRound[] = [];
	const matches: TournamentMatch[] = [];

	let currentRound = 'Round 1';
	let currentMaps: TournamentMappoolMap[] = [];
	let currentPackUrl: string | undefined;
	let currentModPrefix = 'NM';
	let inMainParticipantList = false;

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const texts = row.map((c) => c.text.trim());
		const c1 = texts[1] ?? '';

		const roundCandidate = isRoundLabel(c1);
		if (roundCandidate) {
			flushLegacyPoolRound(mappools, currentRound, currentMaps, currentPackUrl);
			currentRound = roundCandidate;
			currentMaps = [];
			currentPackUrl = undefined;
			inMainParticipantList = /^participant$/i.test(texts[0] ?? '');
			continue;
		}

		recordOddt12Col0(texts[0] ?? '', inMainParticipantList, refs, players);
		if (/tournament rules/i.test(c1)) inMainParticipantList = false;
		currentPackUrl ??= extractOddt12PackUrl(row, texts);
		if (MOD_LABEL_REGEX.test(c1)) currentModPrefix = detectModPrefix(c1);

		const mapEntry = parseLegacyPoolMapRow(
			currentModPrefix,
			texts[2] ?? '',
			texts[3] ?? '',
			row[3]?.href,
			currentMaps.length
		);
		if (mapEntry) currentMaps.push(mapEntry);

		const parsedMatch = parseOddt12MatchBlock(grid, r, texts, currentRound, matches.length + 1);
		if (parsedMatch) {
			matches.push(parsedMatch.match);
			r = Math.max(r, parsedMatch.endRow);
		}
	}

	flushLegacyPoolRound(mappools, currentRound, currentMaps, currentPackUrl);
	addMissingMatchPlayers(matches, players);

	const standings = derivePlacementsFromMatches([...players.values()], matches);
	const staff =
		refs.size > 0
			? [
					{
						role: 'Referee',
						grantsBadge: true,
						players: [...refs].map((username) => ({ username }))
					}
				]
			: [];

	return compact({
		links: { sheet: sheetUrl },
		standings,
		staff,
		mappools,
		tiebreakerSetId: findTiebreakerSetId(mappools),
		matches
	});
}

function parseOddt3ParticipantRow(
	texts: string[],
	seenPlayers: Set<string>
): TournamentStanding | null {
	if (!/^\d+$/.test(texts[0] ?? '') || !texts[2] || seenPlayers.has(texts[2].toLowerCase())) {
		return null;
	}
	const ign = texts[2];
	seenPlayers.add(ign.toLowerCase());
	const { country, countryCode } = normalizeCountry(texts[1]);
	const rankNum = /^\d+$/.test(texts[3] ?? '') ? Number(texts[3]) : undefined;
	const placement = normalizePlacement(texts[4] || 'Participant');

	return {
		placement,
		placementRank: placementToRank(placement),
		...(country ? { country } : {}),
		...(countryCode ? { countryCode } : {}),
		players: [
			{
				username: ign,
				...(country ? { country } : {}),
				...(countryCode ? { countryCode } : {}),
				...(rankNum ? { rank: rankNum } : {})
			}
		]
	};
}

function extractOddt3SlotTokens(rowTexts: string[]): string[] {
	return rowTexts
		.slice(14, 20)
		.map((t) => t.toUpperCase())
		.filter((t) => SLOT_REGEX.test(t));
}

function parseOddt3SingleBan(cellText?: string): string[] | undefined {
	const upper = (cellText ?? '').toUpperCase();
	return SLOT_REGEX.test(upper) ? [upper] : undefined;
}

function resolveOddt3MatchScores(
	texts: string[],
	nextTexts: string[],
	picksA: string[],
	picksB: string[],
	isWbd: boolean
): { scoreA: number; scoreB: number } {
	const resA = (texts[21] ?? '').trim();
	const resB = (nextTexts[21] ?? '').trim();
	if (/^\d+$/.test(resA) && /^\d+$/.test(resB)) {
		return { scoreA: Number(resA), scoreB: Number(resB) };
	}
	if (isWbd) return { scoreA: 1, scoreB: 0 };
	return { scoreA: picksA.length, scoreB: picksB.length };
}

function parseOddt3MatchRow(
	texts: string[],
	nextTexts: string[],
	currentRound: string
): TournamentMatch | null {
	const matchLetter = texts[10] ?? '';
	const playerA = texts[13] ?? '';
	const playerB = nextTexts[13] ?? '';
	if (!/^[A-Z]$/.test(matchLetter) || !playerA || !playerB || /^player$/i.test(playerA)) {
		return null;
	}

	const picksA = extractOddt3SlotTokens(texts);
	const picksB = extractOddt3SlotTokens(nextTexts);
	const isWbd = /win by default/i.test(texts[14] ?? '');
	const { scoreA, scoreB } = resolveOddt3MatchScores(texts, nextTexts, picksA, picksB, isWbd);

	return compact({
		id: matchLetter,
		round: currentRound,
		bracket: 'upper' as const,
		date: texts[11] ? `${texts[11]} ${nextTexts[11] ?? ''}`.trim() : undefined,
		teamA: playerA,
		teamB: playerB,
		scoreA,
		scoreB,
		resultType: isWbd || scoreA + scoreB === 1 ? ('wbd' as const) : undefined,
		picksA: nonEmptyArr(picksA),
		picksB: nonEmptyArr(picksB),
		bansA: parseOddt3SingleBan(texts[20]),
		bansB: parseOddt3SingleBan(nextTexts[20])
	});
}

function processOddt3MappoolRow(
	row: Grid[number],
	texts: string[],
	state: { modPrefix: string; maps: TournamentMappoolMap[]; packUrl?: string }
): void {
	const c6 = texts[6] ?? '';
	if (/download link/i.test(c6)) {
		state.packUrl ??= row[8]?.href || texts[8]?.match(/https?:\/\/\S+/)?.[0];
		return;
	}
	if (MOD_LABEL_REGEX.test(c6)) state.modPrefix = detectModPrefix(c6);
	const mapEntry = parseLegacyPoolMapRow(
		state.modPrefix,
		texts[7] ?? '',
		texts[8] ?? '',
		row[8]?.href,
		state.maps.length
	);
	if (mapEntry) state.maps.push(mapEntry);
}

export async function parseOddt3(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);
	const grid: Grid = await fetchSheetGrid(spec.sheetId, (tabs[0] ?? { gid: '0' }).gid);

	const standings: TournamentStanding[] = [];
	const seenPlayers = new Set<string>();
	const mappools: TournamentMappoolRound[] = [];
	const matches: TournamentMatch[] = [];

	let currentRound = 'Qualifiers';
	const poolState: { modPrefix: string; maps: TournamentMappoolMap[]; packUrl?: string } = {
		modPrefix: 'NM',
		maps: []
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const texts = row.map((c) => c.text.trim());

		const standing = parseOddt3ParticipantRow(texts, seenPlayers);
		if (standing) standings.push(standing);

		const headingMatch = ROUND_HEADINGS.find((h) => (texts[6] ?? '').toUpperCase() === h);
		if (headingMatch) {
			flushLegacyPoolRound(mappools, currentRound, poolState.maps, poolState.packUrl);
			currentRound = formatRoundTitle(headingMatch);
			poolState.maps = [];
			poolState.packUrl = undefined;
			continue;
		}
		processOddt3MappoolRow(row, texts, poolState);

		const nextTexts = (grid[r + 1] ?? []).map((c) => c.text.trim());
		const match = parseOddt3MatchRow(texts, nextTexts, currentRound);
		if (match) matches.push(match);
	}

	flushLegacyPoolRound(mappools, currentRound, poolState.maps, poolState.packUrl);
	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));

	return compact({
		links: { sheet: sheetUrl },
		standings,
		mappools,
		tiebreakerSetId: findTiebreakerSetId(mappools),
		matches
	});
}
