import type {
	Tournament,
	TournamentMatch,
	TournamentStanding
} from '../../../src/lib/models/tournament.ts';
import { normalizeCountry } from '../countryUtils.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, Grid, TournamentQualifierEntry } from '../types.ts';
import {
	inferBracketAndRound,
	normalizePlacement,
	parseInfoGrid,
	parseMappoolGrid,
	parseQualifiersGrid,
	placementToRank
} from './shared.ts';

function parseEra2Standings(spec: ArchiveManifestEntry, grid: Grid): TournamentStanding[] {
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
			['player name', 'team member', 'player', 'username', 'players'].some(
				(k) => c === k || c.includes(k)
			)
		);
		const uIdx = lower.findIndex((c) => c === 'uid' || c === 'user id' || c === 'id');
		const resIdx = lower.findIndex((c) =>
			['result', 'placement', 'placing', 'final result'].some((k) => c === k || c.includes(k))
		);

		if (nIdx !== -1 && (uIdx !== -1 || resIdx !== -1)) {
			headerRow = r;
			nameCol = nIdx;
			uidCol = uIdx;
			resultCol = resIdx;
			countryCol = lower.findIndex((c) => c.includes('country') || c === 'region');
			seedCol = lower.findIndex((c) => c === 'seed' || c.includes('seed'));
			rankCol = lower.findIndex((c) => c === 'rank' || c === 'global rank');
			teamCol = lower.findIndex((c) => c === 'team' || c === 'team name' || c === 'squad');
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
		if (!rawName || /^(player\s*name|team\s*member|legend)$/i.test(rawName)) continue;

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

		// Team continuation row (#06 Team + Standing, #08 Teams)
		if ((spec.format === '2v2' || spec.format === 'team') && !teamName && !rawRes && lastTeam) {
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

function parseEra2Matches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = 'Bracket Match';
	let matchNum = 1;

	// #07/#09/#10 often use Match ID + Player/Team 1 + Score vs Score + Player/Team 2; #06/#08 use stacked 2-block rows ending in Result column
	let headerRow = -1;
	let cols = { id: -1, time: -1, p1: -1, res: -1, p2: -1, ref: -1 };

	for (let r = 0; r < Math.min(grid.length, 25); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const resIdx = lower.findIndex((c) => c === 'result' || c === 'score' || c === 'final result');
		const p1Idx = lower.findIndex((c) => c === 'team 1' || c === 'player 1' || c === 'team');
		if (p1Idx !== -1 && resIdx !== -1) {
			headerRow = r;
			cols = {
				id: lower.findIndex((c) => c === 'match id' || c === 'match' || c === 'number'),
				time: lower.findIndex((c) => c.includes('time') || c === 'date'),
				p1: p1Idx,
				res: resIdx,
				p2: lower.findIndex((c) => c === 'team 2' || c === 'player 2'),
				ref: lower.findIndex((c) => c === 'referee' || c === 'ref')
			};
			break;
		}
	}

	if (headerRow === -1) return matches;

	if (cols.p2 !== -1) {
		for (let r = headerRow + 1; r < grid.length; r++) {
			const row = grid[r];
			const firstNonEmpty = row.find((c) => c.text.trim())?.text.trim() ?? '';
			if (
				firstNonEmpty &&
				/^(round|quarter|semi|final|grand|group|play)/i.test(firstNonEmpty) &&
				!row[cols.p2]?.text.trim()
			) {
				currentSection = firstNonEmpty;
				continue;
			}

			const teamA = (row[cols.p1]?.text ?? '').trim();
			const teamB = (row[cols.p2]?.text ?? '').trim();
			if (!teamA || !teamB || /^(team|player)\s*[12]$/i.test(teamA)) continue;

			const resA = (row[cols.res]?.text ?? '').trim();
			const resNext = (row[cols.res + 1]?.text ?? '').trim();
			const resNext2 = (row[cols.res + 2]?.text ?? '').trim();

			let scoreA = Number.NaN;
			let scoreB = Number.NaN;
			if (/^\d+$/.test(resA) && /^\d+$/.test(resNext)) {
				scoreA = Number(resA);
				scoreB = Number(resNext);
			} else if (/^\d+$/.test(resA) && /^vs\.?|-$/i.test(resNext) && /^\d+$/.test(resNext2)) {
				scoreA = Number(resA);
				scoreB = Number(resNext2);
			} else if (/^\d+\s*-\s*\d+$/.test(resA)) {
				const parts = resA.split('-').map((x) => Number(x.trim()));
				[scoreA, scoreB] = parts;
			}
			if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) continue;

			const matchId = cols.id >= 0 ? row[cols.id]?.text.trim() || `M-${matchNum}` : `M-${matchNum}`;
			matchNum++;
			const info = inferBracketAndRound(matchId, currentSection);

			matches.push({
				id: matchId,
				round: info.round,
				bracket: info.bracket,
				date: cols.time >= 0 ? row[cols.time]?.text.trim() || undefined : undefined,
				teamA,
				teamB,
				scoreA,
				scoreB,
				referee: cols.ref >= 0 ? row[cols.ref]?.text.trim() || undefined : undefined
			});
		}
	}

	return matches;
}

export async function parseEra2(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);

	const infoTab = tabs.find((t) => /info|rules/i.test(t.name)) ?? tabs[0];
	const standingsTab =
		tabs.find((t) => /^(registered player|players|teams|team \+ standing)$/i.test(t.name)) ??
		tabs.find(
			(t) => /player|team|standing/i.test(t.name) && !/match|tryout|schedule/i.test(t.name)
		);
	const mappoolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
	const matchesTab = tabs.find((t) => /schedule\s*\+\s*result/i.test(t.name));
	const qualsTab = tabs.find((t) => /qualifier result/i.test(t.name));

	const info = infoTab
		? parseInfoGrid(await fetchSheetGrid(spec.sheetId, infoTab.gid), sheetUrl)
		: { links: { sheet: sheetUrl }, rules: undefined };
	const standings = standingsTab
		? parseEra2Standings(spec, await fetchSheetGrid(spec.sheetId, standingsTab.gid))
		: [];
	const poolResult = mappoolTab
		? parseMappoolGrid(await fetchSheetGrid(spec.sheetId, mappoolTab.gid))
		: { mappools: [], tiebreakerSetId: undefined };
	const matches = matchesTab
		? parseEra2Matches(await fetchSheetGrid(spec.sheetId, matchesTab.gid))
		: [];
	const qualifiers: TournamentQualifierEntry[] = qualsTab
		? parseQualifiersGrid(await fetchSheetGrid(spec.sheetId, qualsTab.gid))
		: [];

	return {
		links: info.links,
		rules: info.rules,
		standings,
		mappools: poolResult.mappools,
		...(poolResult.tiebreakerSetId ? { tiebreakerSetId: poolResult.tiebreakerSetId } : {}),
		matches,
		qualifiers
	};
}
