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
	placementToRank
} from './shared.ts';

function parseEra3Standings(spec: ArchiveManifestEntry, grid: Grid): TournamentStanding[] {
	let headerRow = -1;
	let nameCol = -1;
	let uidCol = -1;
	let resultCol = -1;
	let countryCol = -1;
	let seedCol = -1;
	let rankCol = -1;
	let teamCol = -1;

	for (let r = 0; r < Math.min(grid.length, 15); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const nIdx = lower.findIndex((c) =>
			['player name', 'player', 'username', 'players'].some((k) => c === k || c.includes(k))
		);
		const uIdx = lower.findIndex((c) => c === 'uid' || c === 'user id' || c === 'id');
		const resIdx = lower.findIndex((c) =>
			['result', 'placement', 'final result'].some((k) => c === k || c.includes(k))
		);

		if (nIdx !== -1 && (uIdx !== -1 || resIdx !== -1)) {
			headerRow = r;
			nameCol = nIdx;
			uidCol = uIdx;
			resultCol = resIdx;
			countryCol = lower.findIndex((c) => c.includes('country') || c === 'region');
			seedCol = lower.findIndex((c) => c === 'seed' || c.includes('seed'));
			rankCol = lower.findIndex((c) => c === 'rank' || c === 'global rank');
			teamCol = lower.findIndex((c) => c === 'team' || c === 'team name');
			break;
		}
	}

	if (headerRow === -1) return [];

	const standings: TournamentStanding[] = [];
	const seen = new Set<string>();
	let lastTeam: TournamentStanding | null = null;

	for (let r = headerRow + 1; r < grid.length; r++) {
		const row = grid[r];
		const rawName = (row[nameCol]?.text ?? '').trim();
		if (!rawName || /^(player\s*name|result\s*legend)$/i.test(rawName)) continue;

		const rawUid = uidCol >= 0 ? (row[uidCol]?.text ?? '').replace(/[^\d]/g, '') : '';
		const uid = rawUid ? Number(rawUid) : undefined;
		const key = uid ? `uid:${uid}` : `name:${rawName.toLowerCase()}`;
		if (seen.has(key)) continue;
		seen.add(key);

		const rawRes = resultCol >= 0 ? (row[resultCol]?.text ?? '').trim() : '';
		const rawTeam = teamCol >= 0 ? (row[teamCol]?.text ?? '').trim() : '';
		const teamName = rawTeam && !/^\d+$/.test(rawTeam) ? rawTeam : undefined;

		const rawCountry =
			countryCol >= 0
				? (row[countryCol]?.text ?? '').trim() || (row[countryCol + 1]?.text ?? '').trim()
				: '';
		const { country, countryCode } = normalizeCountry(rawCountry);
		const rawRank = rankCol >= 0 ? (row[rankCol]?.text ?? '').replace(/[^\d]/g, '') : '';
		const rank = rawRank ? Number(rawRank) : undefined;

		const player = {
			...(uid && uid > 0 ? { uid } : {}),
			username: rawName,
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			...(rank && rank > 0 ? { rank } : {})
		};

		if (spec.format === '2v2' && !teamName && !rawRes && lastTeam) {
			lastTeam.players.push(player);
			continue;
		}

		const placement = normalizePlacement(rawRes);
		const placementRank = placementToRank(placement);
		const seed = seedCol >= 0 ? (row[seedCol]?.text ?? '').trim() || undefined : undefined;

		const entry: TournamentStanding = {
			placement,
			placementRank,
			...(seed ? { seed } : {}),
			...(teamName ? { teamName } : {}),
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			players: [player]
		};

		standings.push(entry);
		lastTeam = teamName ? entry : null;
	}

	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));
	return standings;
}

function parseEra3Matches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = 'Round of 32';

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const lower = row.map((c) => c.text.toLowerCase().trim());

		const t1Idx = lower.findIndex((c) => c === 'team 1' || c === 'player 1');
		const resIdx = lower.findIndex((c) => c === 'result' || c === 'score');
		const t2Idx = lower.findIndex((c) => c === 'team 2' || c === 'player 2');
		if (t1Idx !== -1 && resIdx !== -1 && t2Idx !== -1) {
			const timeIdx = lower.findIndex((c) => c.includes('time'));
			const refIdx = lower.findIndex((c) => c === 'referee');
			const idIdx = lower.findIndex((c) => c === 'match id' || c === 'id');

			for (let rr = r + 1; rr < grid.length; rr++) {
				const mRow = grid[rr];
				const col1 = (mRow[1]?.text ?? '').trim();
				if (
					col1 &&
					/^(1st|2nd|quarter|semi|final|grand|round)/i.test(col1) &&
					!mRow[t2Idx]?.text.trim()
				) {
					currentSection = col1;
					continue;
				}
				const teamA = (mRow[t1Idx]?.text ?? '').trim();
				const teamB = (mRow[t2Idx]?.text ?? '').trim();
				if (!teamA || !teamB || /^(team|player)\s*[12]$/i.test(teamA)) continue;

				const aStr = (mRow[resIdx]?.text ?? '').trim();
				const midStr = (mRow[resIdx + 1]?.text ?? '').trim();
				const bStr = (mRow[resIdx + 2]?.text ?? '').trim();

				let scoreA = Number.NaN;
				let scoreB = Number.NaN;
				if (/^\d+$/.test(aStr) && /^vs\.?|-$/i.test(midStr) && /^\d+$/.test(bStr)) {
					scoreA = Number(aStr);
					scoreB = Number(bStr);
				} else if (/^\d+$/.test(aStr) && /^\d+$/.test(midStr)) {
					scoreA = Number(aStr);
					scoreB = Number(midStr);
				}
				if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) continue;

				const matchId =
					idIdx >= 0
						? mRow[idIdx]?.text.trim() || `M-${matches.length + 1}`
						: `M-${matches.length + 1}`;
				const info = inferBracketAndRound(matchId, currentSection);
				matches.push({
					id: matchId,
					round: info.round,
					bracket: info.bracket,
					date: timeIdx >= 0 ? mRow[timeIdx]?.text.trim() || undefined : undefined,
					teamA,
					teamB,
					scoreA,
					scoreB,
					referee: refIdx >= 0 ? mRow[refIdx]?.text.trim() || undefined : undefined
				});
			}
			break;
		}
	}

	return matches;
}

export async function parseEra3(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);

	const infoTab = tabs.find((t) => /info/i.test(t.name)) ?? tabs[0];
	const participantTab = tabs.find((t) => /^participant/i.test(t.name));
	const mappoolTab = tabs.find((t) => /mappool/i.test(t.name));
	const scheduleTab =
		tabs.find((t) => /match\s*result/i.test(t.name)) ??
		tabs.find((t) => /match\s*schedule|^schedule$/i.test(t.name));
	const staffTab = tabs.find((t) => /streamers|commentators|referees/i.test(t.name));
	const qualsTab = tabs.find((t) => /qualifier result/i.test(t.name));

	const info = infoTab
		? parseInfoGrid(await fetchSheetGrid(spec.sheetId, infoTab.gid), sheetUrl)
		: { links: { sheet: sheetUrl }, rules: undefined };
	const standings = participantTab
		? parseEra3Standings(spec, await fetchSheetGrid(spec.sheetId, participantTab.gid))
		: [];
	const poolResult = mappoolTab
		? parseMappoolGrid(await fetchSheetGrid(spec.sheetId, mappoolTab.gid))
		: { mappools: [], tiebreakerSetId: undefined };
	const matches = scheduleTab
		? parseEra3Matches(await fetchSheetGrid(spec.sheetId, scheduleTab.gid))
		: [];
	const staff = staffTab ? parseStaffGrid(await fetchSheetGrid(spec.sheetId, staffTab.gid)) : [];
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
