import type { TournamentStanding } from '../../../src/lib/models/tournament.ts';
import { normalizeCountry } from '../countryUtils.ts';
import {
	normalizePlacement,
	parseInfoGrid,
	parseMappoolGrid,
	parseStackedMatchesGrid,
	placementToRank
} from '../parsers/shared.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, EditionImporter } from '../types.ts';

const meta: ArchiveManifestEntry = {
	edition: 10,
	slug: 'oddt-10',
	shortName: 'ODDT 10',
	name: 'osu!droid 10th Discord Tournament',
	year: 2021,
	startDate: '2020-12-26',
	endDate: '2021-02-21',
	sheetId: '1XK92k4IkVPDwQjR2fIMPSt9_B0mQeILMrA8_k-5Vtw4',
	format: 'country'
};

export const oddt10: EditionImporter = {
	meta,
	async parse() {
		const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
		const tabs = await fetchSpreadsheetTabs(meta.sheetId);
		const infoTab = tabs.find((t) => /info/i.test(t.name)) ?? tabs[0];
		const playerTab = tabs.find((t) => /^players$/i.test(t.name));
		const poolTab = tabs.find((t) => /map\s*pool/i.test(t.name));
		const matchTab = tabs.find((t) => /schedule\s*\+\s*result/i.test(t.name));

		const info = parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl);
		const playerGrid = playerTab ? await fetchSheetGrid(meta.sheetId, playerTab.gid) : [];

		// Group players into Regional Teams (`KR Team A`, `CN Team A`, ...)
		const teamMap = new Map<string, TournamentStanding>();
		for (let r = 1; r < playerGrid.length; r++) {
			const row = playerGrid[r];
			const region = (row[0]?.text ?? '').trim();
			const rawRes = (row[1]?.text ?? '').trim();
			const teamLetter = (row[2]?.text ?? '').trim();
			const username = (row[3]?.text ?? '').trim();
			if (!region || !username || /^player name$/i.test(username)) continue;

			const rawCountry = (row[4]?.text ?? '').replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').trim();
			const { country, countryCode } = normalizeCountry(rawCountry || region);
			const rankNum = /^\d+$/.test(row[7]?.text ?? '') ? Number(row[7].text) : undefined;
			const uidNum = /^\d+$/.test(row[8]?.text ?? '') ? Number(row[8].text) : undefined;
			const teamName = teamLetter ? `${region} Team ${teamLetter}` : `${region} (Tryouts)`;
			const teamKey = teamName.toLowerCase();

			const playerObj = {
				...(uidNum && uidNum > 0 ? { uid: uidNum } : {}),
				username,
				...(country ? { country } : {}),
				...(countryCode ? { countryCode } : {}),
				...(rankNum ? { rank: rankNum } : {})
			};

			if (!teamMap.has(teamKey)) {
				const placement = rawRes ? normalizePlacement(rawRes) : 'Participant';
				teamMap.set(teamKey, {
					placement,
					placementRank: rawRes ? placementToRank(placement) : 100,
					teamName,
					...(country ? { country } : {}),
					...(countryCode ? { countryCode } : {}),
					players: [playerObj]
				});
			} else {
				teamMap.get(teamKey)!.players.push(playerObj);
			}
		}

		const standings = [...teamMap.values()].sort(
			(a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999)
		);
		const pool = poolTab
			? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, poolTab.gid))
			: { mappools: [], tiebreakerSetId: undefined };
		const matches = matchTab
			? parseStackedMatchesGrid(await fetchSheetGrid(meta.sheetId, matchTab.gid), {
					rowsPerSide: 4
				})
			: [];

		return {
			links: info.links,
			rules: info.rules,
			staff: info.infoStaff,
			standings,
			mappools: pool.mappools,
			...(pool.tiebreakerSetId ? { tiebreakerSetId: pool.tiebreakerSetId } : {}),
			matches
		};
	}
};
