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
	derivePlacementsFromMatches,
	extractOsuBeatmapInfo,
	findTiebreakerSetId,
	formatRoundTitle,
	inferBracketAndRound,
	normalizePlacement,
	placementToRank,
	ROUND_HEADINGS,
	SLOT_REGEX
} from './shared.ts';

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

	const detectMod = (s: string): string => {
		const lower = s.toLowerCase();
		if (lower === 'hr' || lower.includes('hard rock') || lower.includes('(hr)')) return 'HR';
		if (lower === 'hd' || lower.includes('hidden') || lower.includes('(hd)')) return 'HD';
		if (lower === 'dt' || lower.includes('double time') || lower.includes('(dt)')) return 'DT';
		if (lower === 'fm' || lower.includes('free mod') || lower.includes('(fm)')) return 'FM';
		if (lower === 'tb' || lower.includes('tiebreaker') || lower.includes('(tb)')) return 'TB';
		return 'NM';
	};

	for (const row of grid) {
		const c7 = (row[7]?.text ?? '').trim();
		const c8 = (row[8]?.text ?? '').trim();
		const c9 = (row[9]?.text ?? '').trim();

		// Round detection in col 7 or col 8
		const headingCand =
			ROUND_HEADINGS.find((h) => c7.toUpperCase() === h) ??
			ROUND_HEADINGS.find((h) => c8.toUpperCase() === h) ??
			(/final special/i.test(c8) ? 'Final Special' : undefined);
		if (headingCand) {
			currentRound =
				headingCand === 'Final Special' ? 'Final Special' : formatRoundTitle(headingCand);
			currentMod = 'NM';
			ensureRound(currentRound);
			continue;
		}

		// Pack URL in col 8 or href in col 7/8
		const packHref = row[8]?.href || row[7]?.href;
		const isPackRow = /google drive|dropbox|mediafire|mega|download/i.test(`${c7} ${c8}`);
		if (isPackRow && (packHref || /^https?:\/\//i.test(c8))) {
			ensureRound(currentRound);
			const url = packHref ?? c8.match(/https?:\/\/\S+/)?.[0];
			if (url && !roundPacks.has(currentRound)) {
				roundPacks.set(currentRound, url);
			}
			continue;
		}

		if (
			c7 &&
			/^(nm|hr|hd|dt|fm|tb|no mod|hard rock|hidden|double time|free mod|tiebreaker|\([a-z]{2}\))$/i.test(
				c7.replace(/\s+/g, ' ')
			)
		) {
			currentMod = detectMod(c7);
		}

		if (c9 && c9.includes(' - ') && !/https?:/i.test(c9) && !/^note:/i.test(c9)) {
			const cleanTitle = c9.replace(/^\(TB\)\s*/i, '').trim();
			const slot =
				currentMod === 'TB' || /^\(TB\)/i.test(c9)
					? 'TB'
					: `${currentMod}${/^[0-9S]+$/i.test(c8) ? c8 : roundMaps.get(currentRound)?.length ? roundMaps.get(currentRound)!.length + 1 : 1}`;
			const osuInfo = extractOsuBeatmapInfo([row[9]?.href]);
			ensureRound(currentRound);
			roundMaps.get(currentRound)!.push({
				slot,
				title: cleanTitle,
				...osuInfo
			});
		}
	}

	const mappools: TournamentMappoolRound[] = [];
	for (const r of roundsOrder) {
		const maps = roundMaps.get(r) ?? [];
		if (maps.length > 0) {
			const packUrl = roundPacks.get(r);
			mappools.push({ round: r, ...(packUrl ? { packUrl } : {}), maps });
		}
	}

	return { mappools, tiebreakerSetId: findTiebreakerSetId(mappools) };
}

function parseRightHandMatches(
	grid: Grid,
	defaultRound: string,
	mode: '4row' | '2row'
): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	let currentSection = defaultRound;
	let totalCol = 25;
	let banCol = 28;
	let resCol = 29;

	const cleanScore = (s?: string): number | undefined => {
		const raw = (s ?? '').replace(/,/g, '').trim();
		if (!raw) return undefined;
		if (/^failed$/i.test(raw)) return 0;
		if (/^\d+$/.test(raw)) return Number(raw);
		return undefined;
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const c11 = (row[11]?.text ?? '').trim();
		const headingMatch = ROUND_HEADINGS.find((h) => c11.toUpperCase().includes(h));
		if (headingMatch && !/^match\s+/i.test(c11)) {
			currentSection = c11.replace(/\//g, ' - ');
		} else if (/third\s*place\s*playoff/i.test(c11)) {
			currentSection = 'Third place Playoff';
		}

		// Track dynamic Total / Ban / Result column indices per round section
		const foundTotal = row.findIndex((c, idx) => idx >= 20 && /^total$/i.test(c.text.trim()));
		if (foundTotal !== -1) totalCol = foundTotal + 1;
		const foundBan = row.findIndex(
			(c, idx) => idx >= 24 && /^(?:ban|banned)$/i.test(c.text.trim())
		);
		if (foundBan !== -1) banCol = foundBan;
		const foundRes = row.findIndex((c, idx) => idx >= 24 && /^result$/i.test(c.text.trim()));
		if (foundRes !== -1) resCol = foundRes;

		const matchHeader = c11.match(/^Match\s+([A-Za-z0-9]+)$/i);

		if (mode === '4row' && matchHeader) {
			const sideRows: Grid = [];
			for (let dr = 1; dr <= 4; dr++) {
				if (grid[r + dr] && (grid[r + dr][13]?.text ?? '').trim()) {
					sideRows.push(grid[r + dr]);
				}
			}
			if (sideRows.length === 4) {
				const p1 = (sideRows[0][13]?.text ?? '').trim();
				const p2 = (sideRows[1][13]?.text ?? '').trim();
				const p3 = (sideRows[2][13]?.text ?? '').trim();
				const p4 = (sideRows[3][13]?.text ?? '').trim();

				// Verify totalCol alignment for rows without a shifted 'Total' header row
				const effectiveTotalCol =
					cleanScore(sideRows[0][totalCol]?.text) !== undefined
						? totalCol
						: foundTotal !== -1
							? foundTotal
							: totalCol;
				const scoreColCandidates = [effectiveTotalCol, effectiveTotalCol - 1].filter(
					(idx) => idx >= 20
				);
				let pickedCol = effectiveTotalCol;
				for (const cand of scoreColCandidates) {
					if (cleanScore(sideRows[0][cand]?.text) !== undefined) {
						pickedCol = cand;
						break;
					}
				}

				const totalA =
					(cleanScore(sideRows[0][pickedCol]?.text) ?? 0) +
					(cleanScore(sideRows[1][pickedCol]?.text) ?? 0);
				const totalB =
					(cleanScore(sideRows[2][pickedCol]?.text) ?? 0) +
					(cleanScore(sideRows[3][pickedCol]?.text) ?? 0);

				const maps: NonNullable<TournamentMatch['maps']> = [];
				for (let c = 14; c < pickedCol - 2; c += 2) {
					const rawA = (sideRows[0][c]?.text ?? '')
						.trim()
						.replace(/[\s/]+/g, '')
						.toUpperCase();
					const rawB = (sideRows[2][c]?.text ?? '')
						.trim()
						.replace(/[\s/]+/g, '')
						.toUpperCase();
					const rawSlot = rawA || rawB;
					const a1 = cleanScore(sideRows[0][c + 1]?.text);
					const a2 = cleanScore(sideRows[1][c + 1]?.text);
					const b1 = cleanScore(sideRows[2][c + 1]?.text);
					const b2 = cleanScore(sideRows[3][c + 1]?.text);
					if (SLOT_REGEX.test(rawSlot) || (a1 !== undefined && b1 !== undefined)) {
						const mapA = (a1 ?? 0) + (a2 ?? 0);
						const mapB = (b1 ?? 0) + (b2 ?? 0);
						if (mapA === 0 && mapB === 0) continue;
						const pickedBy =
							rawSlot === 'TB'
								? ('TB' as const)
								: SLOT_REGEX.test(rawA) && !SLOT_REGEX.test(rawB)
									? ('A' as const)
									: SLOT_REGEX.test(rawB) && !SLOT_REGEX.test(rawA)
										? ('B' as const)
										: undefined;
						const playerScoresA = [
							{ username: p1, score: a1 },
							{ username: p2, score: a2 }
						].filter(
							(e): e is { username: string; score: number } =>
								Boolean(e.username) && e.score !== undefined
						);
						const playerScoresB = [
							{ username: p3, score: b1 },
							{ username: p4, score: b2 }
						].filter(
							(e): e is { username: string; score: number } =>
								Boolean(e.username) && e.score !== undefined
						);
						maps.push({
							...(SLOT_REGEX.test(rawSlot) ? { slot: rawSlot } : {}),
							...(pickedBy ? { pickedBy } : {}),
							scoreA: mapA,
							scoreB: mapB,
							...(mapA !== mapB ? { winner: mapA > mapB ? 'A' : 'B' } : {}),
							...(playerScoresA.length > 0 ? { playerScoresA } : {}),
							...(playerScoresB.length > 0 ? { playerScoresB } : {})
						});
					}
				}

				const bCol = pickedCol - 1;
				const banA = SLOT_REGEX.test((sideRows[0][bCol]?.text ?? '').trim().toUpperCase())
					? [sideRows[0][bCol].text.trim().toUpperCase()]
					: [];
				const banB = SLOT_REGEX.test((sideRows[2][bCol]?.text ?? '').trim().toUpperCase())
					? [sideRows[2][bCol].text.trim().toUpperCase()]
					: [];

				const isThird =
					/bronze|third\s*place/i.test(currentSection) || matchHeader[1].toLowerCase() === 'bronze';
				const info = isThird
					? { round: '3rd Place Match', bracket: 'lower' as const }
					: inferBracketAndRound(undefined, currentSection, matchHeader[1]);

				let finalA = totalA;
				let finalB = totalB;
				if (maps.length > 0 && maps.some((m) => (m.scoreA ?? 0) > 0 || (m.scoreB ?? 0) > 0)) {
					finalA = maps.filter((m) => m.winner === 'A').length;
					finalB = maps.filter((m) => m.winner === 'B').length;
					// Cumulative ScoreV2 formats (e.g. ODDT 4) decide ties and total-score upsets by totalA vs totalB
					if (
						(totalA > 0 || totalB > 0) &&
						totalA !== totalB &&
						(finalA === finalB || totalA > totalB !== finalA > finalB)
					) {
						finalA = totalA;
						finalB = totalB;
					}
				} else if (finalA > 0 || finalB > 0) {
					finalA = totalA > totalB ? 1 : 0;
					finalB = totalB > totalA ? 1 : 0;
				}

				const resultType =
					maps.length === 0 && (finalA + finalB === 1 || (finalA === 0 && finalB === 0))
						? ('wbd' as const)
						: undefined;

				matches.push({
					id: matchHeader[1],
					round: info.round,
					bracket: info.bracket,
					date: sideRows[1][11]?.text.trim() || sideRows[0][11]?.text.trim() || undefined,
					teamA: `${p1} & ${p2}`,
					teamB: `${p3} & ${p4}`,
					scoreA: finalA,
					scoreB: finalB,
					...(banA.length > 0 ? { bansA: banA } : {}),
					...(banB.length > 0 ? { bansB: banB } : {}),
					...(maps.length > 0 ? { maps } : {}),
					...(resultType ? { resultType } : {})
				});
			}
			continue;
		}

		// 2-row 1v1 stacked match blocks (#05, including blank-date WBD rows like HiroXTaka vs aio12)
		const isTimeStart = /^\d{1,2}\/\d{1,2}/.test(c11);
		const col13A = (row[13]?.text ?? '').trim();
		const col13B = (grid[r + 1]?.[13]?.text ?? '').trim();
		const isBlankDateWbdBlock =
			!c11 &&
			col13A &&
			col13B &&
			!/^player$/i.test(col13A) &&
			!/^player$/i.test(col13B) &&
			[resCol, 45, 41, 37, 33, 29].some(
				(rc) =>
					/^\d+$/.test((row[rc]?.text ?? '').trim()) &&
					/^\d+$/.test((grid[r + 1]?.[rc]?.text ?? '').trim())
			);
		if (
			mode === '2row' &&
			(isTimeStart || isBlankDateWbdBlock) &&
			grid[r + 1] &&
			col13A &&
			col13B
		) {
			const rowA = row;
			const rowB = grid[r + 1];
			const teamA = col13A;
			const teamB = col13B;
			if (/^player$/i.test(teamA) || /^player$/i.test(teamB)) continue;

			const resCandidates = [resCol, 45, 41, 37, 33, 29];
			let scoreA = Number.NaN;
			let scoreB = Number.NaN;
			let effectiveBanCol = banCol;
			for (const rc of resCandidates) {
				const a = (rowA[rc]?.text ?? '').trim();
				const b = (rowB[rc]?.text ?? '').trim();
				if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
					scoreA = Number(a);
					scoreB = Number(b);
					effectiveBanCol = rc - 1;
					break;
				}
			}
			if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) continue;

			const maps: NonNullable<TournamentMatch['maps']> = [];
			for (let c = 14; c < effectiveBanCol; c += 2) {
				const slotA = (rowA[c]?.text ?? '').trim().replace(/\s+/g, '').toUpperCase();
				const slotB = (rowB[c]?.text ?? '').trim().replace(/\s+/g, '').toUpperCase();
				const slotCand = slotA || slotB;
				const valA = cleanScore(rowA[c + 1]?.text);
				const valB = cleanScore(rowB[c + 1]?.text);
				if (SLOT_REGEX.test(slotCand) || (valA !== undefined && valB !== undefined)) {
					const pickedBy =
						slotCand === 'TB'
							? ('TB' as const)
							: SLOT_REGEX.test(slotA) && !SLOT_REGEX.test(slotB)
								? ('A' as const)
								: SLOT_REGEX.test(slotB) && !SLOT_REGEX.test(slotA)
									? ('B' as const)
									: undefined;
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
			}

			const banA = SLOT_REGEX.test((rowA[effectiveBanCol]?.text ?? '').trim().toUpperCase())
				? [rowA[effectiveBanCol].text.trim().toUpperCase()]
				: [];
			const banB = SLOT_REGEX.test((rowB[effectiveBanCol]?.text ?? '').trim().toUpperCase())
				? [rowB[effectiveBanCol].text.trim().toUpperCase()]
				: [];

			const isGrand = /grand\s*final/i.test(currentSection);
			const info = isGrand
				? { round: 'Grand Finals', bracket: 'grand_finals' as const }
				: inferBracketAndRound(undefined, currentSection);
			const resultType =
				maps.length === 0 && (scoreA + scoreB === 1 || (scoreA === 0 && scoreB === 0))
					? ('wbd' as const)
					: undefined;
			matches.push({
				id: `M-${matches.length + 1}`,
				round: info.round,
				bracket: info.bracket,
				...(c11 ? { date: c11 } : {}),
				teamA,
				teamB,
				scoreA,
				scoreB,
				...(banA.length > 0 ? { bansA: banA } : {}),
				...(banB.length > 0 ? { bansB: banB } : {}),
				...(maps.length > 0 ? { maps } : {}),
				...(resultType ? { resultType } : {})
			});
			r += 1;
		}
	}

	return matches;
}

export async function parseOddt4(spec: ArchiveManifestEntry): Promise<Partial<Tournament>> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(spec.sheetId);
	const grid = await fetchSheetGrid(spec.sheetId, (tabs[0] ?? { gid: '0' }).gid);

	const regPlayers = new Map<
		string,
		{ username: string; country?: string; countryCode?: string; rank?: number }
	>();
	const teamStandings: TournamentStanding[] = [];
	const usedPlayers = new Set<string>();
	let inTeamsSection = false;

	const regKey = (s: string) => s.replace(/\s+/g, '').toLowerCase();

	for (let r = 3; r < grid.length; r++) {
		const row = grid[r];
		const c0 = (row[0]?.text ?? '').trim();
		const c2 = (row[2]?.text ?? '').trim();
		const c3 = (row[3]?.text ?? '').trim();
		const c4 = (row[4]?.text ?? '').trim();
		const c5 = (row[5]?.text ?? '').trim();

		if (/^team$/i.test(c0) && /^player$/i.test(c2)) {
			inTeamsSection = true;
			continue;
		}

		if (!inTeamsSection) {
			if (!c2 || /^(participant|player|seed|no)$/i.test(c2) || /^\d+$/.test(c2)) continue;
			const { country, countryCode } = normalizeCountry(c3);
			const rankNum = /^\d+$/.test(c4) ? Number(c4) : undefined;
			if (!regPlayers.has(regKey(c2))) {
				regPlayers.set(regKey(c2), {
					username: c2,
					...(country ? { country } : {}),
					...(countryCode ? { countryCode } : {}),
					...(rankNum ? { rank: rankNum } : {})
				});
			}
			continue;
		}

		// Teams section: 2 consecutive rows per team (`Team` num in col 0, Player 1 at row r, Player 2 at row r+1)
		if (/^\d+$/.test(c0) && c2) {
			const next = grid[r + 1];
			const p2Name = (next?.[2]?.text ?? '').trim();
			const { country: ctry1, countryCode: code1 } = normalizeCountry(c3);
			const { country: ctry2, countryCode: code2 } = normalizeCountry(next?.[3]?.text);
			const rank1 = /^\d+$/.test(c4) ? Number(c4) : undefined;
			const rank2 = /^\d+$/.test(next?.[4]?.text ?? '') ? Number(next[4].text) : undefined;
			const placement = normalizePlacement(c5 || 'Top 16');

			usedPlayers.add(regKey(c2));
			if (p2Name) usedPlayers.add(regKey(p2Name));

			const teamPlayers = [
				{
					username: c2,
					...(ctry1 ? { country: ctry1 } : {}),
					...(code1 ? { countryCode: code1 } : {}),
					...(rank1 ? { rank: rank1 } : {})
				},
				...(p2Name
					? [
							{
								username: p2Name,
								...(ctry2 ? { country: ctry2 } : {}),
								...(code2 ? { countryCode: code2 } : {}),
								...(rank2 ? { rank: rank2 } : {})
							}
						]
					: [])
			];

			teamStandings.push({
				placement,
				placementRank: placementToRank(placement),
				teamName: p2Name ? `${c2} & ${p2Name}` : c2,
				...(ctry1 ? { country: ctry1 } : {}),
				...(code1 ? { countryCode: code1 } : {}),
				players: teamPlayers
			});
			r += 1;
		}
	}

	// Add non-team qualifier participants cleanly
	const standings: TournamentStanding[] = [...teamStandings];
	for (const p of regPlayers.values()) {
		if (!usedPlayers.has(regKey(p.username))) {
			standings.push({
				placement: 'Qualifiers',
				placementRank: 64,
				...(p.country ? { country: p.country } : {}),
				...(p.countryCode ? { countryCode: p.countryCode } : {}),
				players: [p]
			});
		}
	}
	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));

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
		const c2 = (row[2]?.text ?? '').trim();
		const c3 = (row[3]?.text ?? '').trim();
		const c4 = (row[4]?.text ?? '').trim();
		const c6 = (row[6]?.text ?? '').trim();

		if (/tournament rules/i.test(c0)) {
			rulesNote = c0.replace(/^TOURNAMENT RULES\s*/i, '').trim();
		}
		if (/^tournament staff$/i.test(c0)) {
			inStaffTable = true;
			continue;
		}
		if (inStaffTable) {
			if (/^thank you/i.test(c0)) {
				inStaffTable = false;
				continue;
			}
			if (!c0) continue;
			const bucket =
				staffGroups.get(c0) ?? new Map<string, { username: string; countryCode?: string }>();
			for (let sc = 2; sc <= 5; sc++) {
				const cellVal = (row[sc]?.text ?? '').trim();
				const m = cellVal.match(/^\(([A-Z]{2})\)\s*(.+)$/);
				const username = (m ? m[2] : cellVal).trim();
				if (username && !seen.has(`staff:${c0}:${username.toLowerCase()}`)) {
					seen.add(`staff:${c0}:${username.toLowerCase()}`);
					bucket.set(username.toLowerCase(), {
						username,
						...(m?.[1] ? { countryCode: m[1] } : {})
					});
				}
			}
			if (bucket.size > 0) staffGroups.set(c0, bucket);
			continue;
		}

		if (!c2 || /^(participants?|player)$/i.test(c2) || /^\d+$/.test(c2)) continue;
		if (seen.has(c2.toLowerCase())) continue;
		seen.add(c2.toLowerCase());

		const { country, countryCode } = normalizeCountry(c3);
		const rankNum = /^\d+$/.test(c4) ? Number(c4) : undefined;
		if (!country && !rankNum) continue;

		const rawPlacement = c6 ? normalizePlacement(c6) : 'Participant';
		standings.push({
			placement: rawPlacement,
			placementRank: placementToRank(rawPlacement),
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			players: [
				{
					username: c2,
					...(country ? { country } : {}),
					...(countryCode ? { countryCode } : {}),
					...(rankNum ? { rank: rankNum } : {})
				}
			]
		});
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
