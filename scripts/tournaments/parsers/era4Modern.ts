import type {
	Tournament,
	TournamentMatch,
	TournamentStanding
} from '../../../src/lib/models/tournament.ts';
import { normalizeCountry } from '../countryUtils.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, Grid } from '../types.ts';
import {
	inferBracketAndRound,
	normalizePlacement,
	parseInfoGrid,
	parseMappoolGrid,
	parseQualifiersGrid,
	parseStaffGrid,
	placementToRank,
	ROUND_HEADINGS
} from './shared.ts';

function parseEra4Standings(grid: Grid, defaultPlacement = 'Participant'): TournamentStanding[] {
	let headerRow = -1;
	let seedCol = -1;
	let nameCol = -1;
	let uidCol = -1;
	let rankCol = -1;
	let resultCol = -1;
	let countryCol = -1;

	for (let r = 0; r < Math.min(grid.length, 10); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const nIdx = lower.findIndex((c) => c === 'player name' || c === 'player');
		const uIdx = lower.findIndex((c) => c === 'uid' || c === 'user id');
		if (nIdx !== -1 && uIdx !== -1) {
			headerRow = r;
			seedCol = lower.findIndex((c) => c === 'seed');
			nameCol = nIdx;
			uidCol = uIdx;
			rankCol = lower.findIndex((c) => c === 'rank');
			resultCol = lower.findIndex((c) => c === 'result' || c === 'placement');
			countryCol = lower.findIndex((c) => c.includes('country'));
			break;
		}
	}

	if (headerRow === -1) return [];

	const standings: TournamentStanding[] = [];
	const seen = new Set<string>();

	for (let r = headerRow + 1; r < grid.length; r++) {
		const row = grid[r];
		const rawName = (row[nameCol]?.text ?? '').trim();
		if (!rawName || /^player\s*name$/i.test(rawName)) continue;

		const rawUid = (row[uidCol]?.text ?? '').replace(/[^\d]/g, '');
		const uid = rawUid ? Number(rawUid) : undefined;
		const key = uid ? `uid:${uid}` : `name:${rawName.toLowerCase()}`;
		if (seen.has(key)) continue;
		seen.add(key);

		const rawRes = resultCol >= 0 ? (row[resultCol]?.text ?? '').trim() : '';
		const placement = rawRes ? normalizePlacement(rawRes) : defaultPlacement;
		const placementRank = rawRes ? placementToRank(placement) : 900;
		const seed = seedCol >= 0 ? (row[seedCol]?.text ?? '').trim() || undefined : undefined;
		const rawRank = rankCol >= 0 ? (row[rankCol]?.text ?? '').replace(/[^\d]/g, '') : '';
		const rank = rawRank ? Number(rawRank) : undefined;
		const rawCountry =
			countryCol >= 0
				? (row[countryCol]?.text ?? '').trim() || (row[countryCol + 1]?.text ?? '').trim()
				: '';
		const { country, countryCode } = normalizeCountry(rawCountry);

		standings.push({
			placement,
			placementRank,
			...(seed ? { seed } : {}),
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			players: [
				{
					...(uid && uid > 0 ? { uid } : {}),
					username: rawName,
					...(country ? { country } : {}),
					...(countryCode ? { countryCode } : {}),
					...(rank && rank > 0 ? { rank } : {})
				}
			]
		});
	}

	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));
	return standings;
}

function parseEra4Matches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = 'Bracket Match';
	let cols: {
		id: number;
		room: number;
		time: number;
		t1: number;
		res: number;
		t2: number;
		ref: number;
		streamer: number;
		comm: number;
		vod: number;
	} | null = null;

	const cleanOpt = (s?: string) => {
		const t = s?.trim();
		if (!t || /^(n\/a|none|-|tba)$/i.test(t)) return undefined;
		return t;
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const lower = row.map((c) => c.text.toLowerCase().trim());

		const sectionMatch = ROUND_HEADINGS.find((h) =>
			row.slice(0, 4).some((c) => c.text.trim().toUpperCase() === h)
		);
		if (sectionMatch) {
			currentSection = sectionMatch;
			continue;
		}

		const idIdx = lower.findIndex((c) => c === 'match id');
		const t1Idx = lower.findIndex((c) => c === 'team 1' || c === 'player 1');
		const resIdx = lower.findIndex((c) => c === 'result');
		const t2Idx = lower.findIndex((c) => c === 'team 2' || c === 'player 2');
		if (idIdx !== -1 && t1Idx !== -1 && resIdx !== -1 && t2Idx !== -1) {
			cols = {
				id: idIdx,
				room: lower.findIndex((c) => c === 'room id'),
				time: lower.findIndex((c) => c.startsWith('time')),
				t1: t1Idx,
				res: resIdx,
				t2: t2Idx,
				ref: lower.findIndex((c) => c === 'referee'),
				streamer: lower.findIndex((c) => c === 'streamer'),
				comm: lower.findIndex((c) => c === 'commentator'),
				vod: lower.findIndex((c) => c.includes('stream link') || c === 'vod')
			};
			continue;
		}

		if (!cols) continue;
		const matchId = (row[cols.id]?.text ?? '').trim();
		const teamA = (row[cols.t1]?.text ?? '').trim();
		const teamB = (row[cols.t2]?.text ?? '').trim();
		if (!matchId || !teamA || !teamB) continue;

		const sA = (row[cols.res]?.text ?? '').trim();
		const sB = (row[cols.res + 1]?.text ?? '').trim();
		if (!/^\d+$/.test(sA) || !/^\d+$/.test(sB)) continue;

		const scoreA = Number(sA);
		const scoreB = Number(sB);

		// Epoch timestamp sometimes appears in a hidden/helper column after VOD column
		let timestamp: number | undefined;
		for (const cell of row.slice(cols.vod + 1)) {
			const n = Number(cell.text.trim());
			if (Number.isInteger(n) && n > 1_500_000_000 && n < 2_500_000_000) {
				timestamp = n;
				break;
			}
		}

		const vodCell = cols.vod >= 0 ? row[cols.vod] : undefined;
		const vodUrl = vodCell?.href && /^https?:\/\//i.test(vodCell.href) ? vodCell.href : undefined;
		const info = inferBracketAndRound(matchId, currentSection);

		matches.push({
			id: matchId,
			round: info.round,
			bracket: info.bracket,
			...(cleanOpt(row[cols.room]?.text) ? { roomId: cleanOpt(row[cols.room]?.text) } : {}),
			...(cleanOpt(row[cols.time]?.text) ? { date: cleanOpt(row[cols.time]?.text) } : {}),
			...(timestamp ? { timestamp } : {}),
			teamA,
			teamB,
			scoreA,
			scoreB,
			...(cleanOpt(row[cols.ref]?.text) ? { referee: cleanOpt(row[cols.ref]?.text) } : {}),
			...(cleanOpt(row[cols.streamer]?.text)
				? { streamer: cleanOpt(row[cols.streamer]?.text) }
				: {}),
			...(cleanOpt(row[cols.comm]?.text) ? { commentator: cleanOpt(row[cols.comm]?.text) } : {}),
			...(vodUrl ? { vodUrl } : {})
		});
	}

	return matches;
}

export async function parseEra4(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);

	const infoTab = tabs.find((t) => /info/i.test(t.name)) ?? tabs[0];
	const participantTab = tabs.find((t) => /^participant/i.test(t.name));
	const mappoolTab = tabs.find((t) => /^mappool/i.test(t.name));
	const staffTab = tabs.find((t) => /referees|streamers|commentators/i.test(t.name));
	const scheduleTab = tabs.find((t) => /^match schedule$/i.test(t.name));
	const qualsTab =
		tabs.find((t) => /qualifiers results \(indv/i.test(t.name) || /individual/i.test(t.name)) ??
		tabs.find((t) => /^qualifiers results$/i.test(t.name));

	const info = infoTab
		? parseInfoGrid(await fetchSheetGrid(spec.sheetId, infoTab.gid), sheetUrl)
		: { links: { sheet: sheetUrl }, rules: undefined };
	const defaultPlacement = spec.statusOverride === 'upcoming' ? 'Registered' : 'Participant';
	const standings = participantTab
		? parseEra4Standings(await fetchSheetGrid(spec.sheetId, participantTab.gid), defaultPlacement)
		: [];
	const poolResult = mappoolTab
		? parseMappoolGrid(await fetchSheetGrid(spec.sheetId, mappoolTab.gid))
		: { mappools: [], tiebreakerSetId: undefined };
	const staff = staffTab ? parseStaffGrid(await fetchSheetGrid(spec.sheetId, staffTab.gid)) : [];
	const matches = scheduleTab
		? parseEra4Matches(await fetchSheetGrid(spec.sheetId, scheduleTab.gid))
		: [];
	const qualifiers = qualsTab
		? parseQualifiersGrid(await fetchSheetGrid(spec.sheetId, qualsTab.gid))
		: [];

	return {
		links: info.links,
		rules: info.rules,
		standings,
		staff,
		mappools: poolResult.mappools,
		...(poolResult.tiebreakerSetId ? { tiebreakerSetId: poolResult.tiebreakerSetId } : {}),
		matches,
		qualifiers
	};
}
