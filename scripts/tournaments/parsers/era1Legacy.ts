import type {
	Tournament,
	TournamentMatch,
	TournamentStanding
} from '../../../src/lib/models/tournament.ts';
import { normalizeCountry } from '../countryUtils.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type { ArchiveManifestEntry, Grid } from '../types.ts';
import {
	extractOsuBeatmapInfo,
	findTiebreakerSetId,
	normalizePlacement,
	parseInfoGrid,
	parseMappoolGrid,
	placementToRank
} from './shared.ts';

function parseLegacy123(
	spec: ArchiveManifestEntry,
	grid: Grid,
	sheetUrl: string
): Partial<Tournament> {
	const standings: TournamentStanding[] = [];
	const referees: string[] = [];
	const maps: NonNullable<Tournament['mappools']>[number]['maps'] = [];
	let packUrl: string | undefined;
	const matches: TournamentMatch[] = [];

	const activeSection = 'Round 1';
	const seenPlayers = new Set<string>();
	const seenMaps = new Set<string>();

	const parseScorePair = (text: string): [number, number] | null => {
		const m = text.match(/(\d+)\s*-\s*(\d+)/);
		if (!m) return null;
		return [Number(m[1]), Number(m[2])];
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const texts = row.map((c) => c.text.trim());

		// Extract Drive/MediaFire pack link
		for (const cell of row) {
			if (cell.href && /drive\.google|mediafire/i.test(cell.href) && !packUrl) {
				packUrl = cell.href;
			} else if (/https?:\/\/drive\.google\.com\/\S+/i.test(cell.text) && !packUrl) {
				packUrl = cell.text.match(/https?:\/\/\S+/)?.[0];
			}
		}

		// Edition #01/#02 have column 0 participants, OR Edition #03 has No., Country, In-Game Name, Rank, Result at cols 0..4
		if (spec.edition === 3) {
			const ign = texts[2];
			const resultRaw = texts[4];
			if (ign && !/in-game name/i.test(ign) && !seenPlayers.has(ign.toLowerCase())) {
				seenPlayers.add(ign.toLowerCase());
				const { country, countryCode } = normalizeCountry(texts[1]);
				const rankNum = Number((texts[3] ?? '').replace(/[^\d]/g, '')) || undefined;
				const placement = normalizePlacement(resultRaw || 'Participant');
				standings.push({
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
				});
			}

			// Mappool sits around cols 6..8 on #03
			const modCategory = texts[6];
			const slotNum = texts[7];
			const mapTitle = texts[8];
			if (mapTitle && /\w+\s*-\s*\w+/.test(mapTitle) && !seenMaps.has(mapTitle)) {
				seenMaps.add(mapTitle);
				const modPrefix = /hard\s*rock|\(HR\)/i.test(modCategory)
					? 'HR'
					: /hidden|\(HD\)/i.test(modCategory)
						? 'HD'
						: /double\s*time|\(DT\)/i.test(modCategory)
							? 'DT'
							: /free\s*mod|\(FM\)/i.test(modCategory)
								? 'FM'
								: /tiebreaker|\(TB\)/i.test(modCategory)
									? 'TB'
									: 'NM';
				const slot = modPrefix === 'TB' ? 'TB' : `${modPrefix}${slotNum || maps.length + 1}`;
				const osuInfo = extractOsuBeatmapInfo([row[8]?.href]);
				maps.push({ slot, title: mapTitle, ...osuInfo });
			}
			continue;
		}

		// #01 and #02 participant column 0
		const p0 = texts[0];
		if (
			p0 &&
			!/^(participant|osu!droid|note|legend)/i.test(p0) &&
			p0.length <= 40 &&
			!seenPlayers.has(p0.toLowerCase())
		) {
			seenPlayers.add(p0.toLowerCase());
			if (/\(ref\)/i.test(p0)) {
				const cleanRef = p0.replace(/\(ref\)/i, '').trim();
				referees.push(cleanRef);
			} else {
				standings.push({
					placement: 'Participant',
					placementRank: 64,
					players: [{ username: p0 }]
				});
			}
		}

		// #01/#02 mappool at cols 1..3
		const c1 = texts[1];
		const c2 = texts[2];
		const c3 = texts[3];
		if (c3 && c3.includes(' - ') && !/https?:/i.test(c3) && !seenMaps.has(c3)) {
			seenMaps.add(c3);
			const modPrefix = /hard\s*rock|\(HR\)/i.test(c1)
				? 'HR'
				: /hidden|\(HD\)/i.test(c1)
					? 'HD'
					: /double\s*time|\(DT\)/i.test(c1)
						? 'DT'
						: /free\s*mod|\(FM\)/i.test(c1)
							? 'FM'
							: /tiebreaker|\(TB\)/i.test(c1)
								? 'TB'
								: 'NM';
			const slot = modPrefix === 'TB' ? 'TB' : `${modPrefix}${c2 || maps.length + 1}`;
			const osuInfo = extractOsuBeatmapInfo([row[3]?.href]);
			maps.push({ slot, title: c3, ...osuInfo });
		}

		// Check if this row looks like a match row in #01/#02 (two player names + X - Y result)
		for (let c = 4; c < texts.length; c++) {
			const sp = parseScorePair(texts[c]);
			if (sp) {
				const candidates = texts
					.slice(4, c)
					.filter((t) => t && !/^\d/.test(t) && !/^(NM|HD|HR|DT|FM|TB)/i.test(t));
				if (candidates.length >= 2) {
					matches.push({
						round: activeSection,
						bracket: 'upper',
						teamA: candidates[0],
						teamB: candidates[candidates.length - 1],
						scoreA: sp[0],
						scoreB: sp[1]
					});
				}
				break;
			}
		}
	}

	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));

	const mappools =
		maps.length > 0 ? [{ round: activeSection, ...(packUrl ? { packUrl } : {}), maps }] : [];
	return {
		links: { sheet: sheetUrl },
		standings,
		staff:
			referees.length > 0
				? [
						{
							role: 'Referee',
							grantsBadge: true,
							players: referees.map((username) => ({ username }))
						}
					]
				: [],
		mappools,
		tiebreakerSetId: findTiebreakerSetId(mappools),
		matches
	};
}

function parseLegacy45(
	spec: ArchiveManifestEntry,
	grid: Grid,
	sheetUrl: string
): Partial<Tournament> {
	const standings: TournamentStanding[] = [];
	const seen = new Set<string>();

	// Find column headers for Participant / Country / Rank / Result
	let nameCol = -1;
	let countryCol = -1;
	let rankCol = -1;
	let resultCol = -1;
	let startRow = 0;

	for (let r = 0; r < Math.min(grid.length, 10); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const nIdx = lower.findIndex((c) => c === 'participant' || c === 'participants');
		const cIdx = lower.findIndex((c) => c.includes('country'));
		if (nIdx !== -1 && cIdx !== -1) {
			nameCol = nIdx;
			countryCol = cIdx;
			rankCol = lower.findIndex((c) => c === 'rank');
			resultCol = lower.findIndex((c) => c === 'result' || c === 'placement' || c === 'seed');
			startRow = r + 1;
			break;
		}
	}

	// Edition #05 stores final placement in column index 5 ("1st", "2nd") under Discord header or unlabeled column!
	if (spec.edition === 5 && nameCol !== -1) {
		resultCol = 5;
	}

	if (nameCol !== -1) {
		for (let r = startRow; r < grid.length; r++) {
			const row = grid[r];
			const username = (row[nameCol]?.text ?? '').trim();
			if (!username || /^(participant|seed|group)/i.test(username)) continue;
			if (seen.has(username.toLowerCase())) continue;
			seen.add(username.toLowerCase());

			const { country, countryCode } = normalizeCountry(
				countryCol >= 0 ? row[countryCol]?.text : undefined
			);
			const rankVal =
				rankCol >= 0
					? Number((row[rankCol]?.text ?? '').replace(/[^\d]/g, '')) || undefined
					: undefined;
			const rawRes = resultCol >= 0 ? (row[resultCol]?.text ?? '').trim() : '';
			const placement = normalizePlacement(
				rawRes && !rawRes.startsWith('@') ? rawRes : 'Participant'
			);

			standings.push({
				placement,
				placementRank: placementToRank(placement),
				...(country ? { country } : {}),
				...(countryCode ? { countryCode } : {}),
				players: [
					{
						username,
						...(country ? { country } : {}),
						...(countryCode ? { countryCode } : {}),
						...(rankVal ? { rank: rankVal } : {})
					}
				]
			});
		}
	}

	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));

	const { mappools, tiebreakerSetId } = parseMappoolGrid(grid);
	const info = parseInfoGrid(grid, sheetUrl);

	return {
		links: info.links,
		rules: info.rules,
		standings,
		mappools,
		...(tiebreakerSetId ? { tiebreakerSetId } : {})
	};
}

export async function parseEra1(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);
	const mainTab = tabs[0] ?? { name: 'Sheet1', gid: '0' };
	const grid = await fetchSheetGrid(spec.sheetId, mainTab.gid);

	if (spec.edition <= 3) {
		return parseLegacy123(spec, grid, sheetUrl);
	}
	return parseLegacy45(spec, grid, sheetUrl);
}
