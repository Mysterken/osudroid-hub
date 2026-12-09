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

	const flushRound = () => {
		if (currentMaps.length > 0) {
			mappools.push({
				round: currentRound,
				...(currentPackUrl ? { packUrl: currentPackUrl } : {}),
				maps: currentMaps
			});
		}
		currentMaps = [];
		currentPackUrl = undefined;
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const texts = row.map((c) => c.text.trim());

		// Round transitions sit in column 1 (e.g., "Round 1", "Semi-final", "Final")
		const roundCandidate = isRoundLabel(texts[1] ?? '');
		if (roundCandidate) {
			flushRound();
			currentRound = roundCandidate;
			inMainParticipantList = /^participant$/i.test(texts[0] ?? '');
			continue;
		}

		// Column 0 participants only during top block + track (ref) anywhere in col 0
		const p0 = texts[0] ?? '';
		if (p0) {
			if (/\(ref\)/i.test(p0)) {
				refs.add(p0.replace(/\(ref\)/gi, '').trim());
			} else if (
				inMainParticipantList &&
				!/^(participant|qualifiers|finalist|round|semi|final|note)/i.test(p0) &&
				p0.length <= 40
			) {
				const key = p0.toLowerCase();
				if (!players.has(key)) {
					players.set(key, {
						placement: 'Participant',
						placementRank: 64,
						players: [{ username: p0 }]
					});
				}
			}
		}

		// Stop adding participants once TOURNAMENT RULES or blank break below Round 1 starts
		if (/tournament rules/i.test(texts[1] ?? '')) {
			inMainParticipantList = false;
		}

		// Pack URL detection in cols 1..4
		if (/download link/i.test(texts[1] ?? '') || /https?:\/\/drive\.google/i.test(texts[3] ?? '')) {
			const url = row[3]?.href || texts[3]?.match(/https?:\/\/\S+/)?.[0];
			if (url && !currentPackUrl) currentPackUrl = url;
		}

		// Mappool rows at cols 1..3
		const c1 = texts[1] ?? '';
		if (
			c1 &&
			/(no mod|\(nm\)|hard rock|\(hr\)|hidden|\(hd\)|double time|\(dt\)|free mod|\(fm\)|tiebreaker|\(tb\))/i.test(
				c1
			)
		) {
			currentModPrefix = detectModPrefix(c1);
		}
		const c2 = texts[2] ?? '';
		const c3 = texts[3] ?? '';
		if (c3 && c3.includes(' - ') && !/https?:/i.test(c3)) {
			const slot =
				currentModPrefix === 'TB'
					? 'TB'
					: `${currentModPrefix}${/^\d+$/.test(c2) ? c2 : currentMaps.length + 1}`;
			const osuInfo = extractOsuBeatmapInfo([row[3]?.href]);
			currentMaps.push({ slot, title: c3, ...osuInfo });
		}

		// Stacked 2-row matches starting at col 5 (Schedule date/time) & col 6 (Player 1)
		const c6 = texts[6] ?? '';
		const p2Idx = texts.findIndex(
			(t, idx) =>
				idx >= 9 &&
				idx <= 13 &&
				Boolean(t) &&
				!SLOT_REGEX.test(t) &&
				!/^(map|result|win|ban|\d|-)/i.test(t)
		);
		const isPlayerCandidate =
			Boolean(c6) &&
			p2Idx !== -1 &&
			!SLOT_REGEX.test(c6) &&
			!/^(player\s*1|schedule|mappool|map|result|win\s*by\s*default|win|-)/i.test(c6);

		if (isPlayerCandidate) {
			const teamA = c6;
			const teamB = texts[p2Idx];
			let scoreRow = row;
			let scoreRowIdx = r;
			let mapWinRow = grid[r + 1] ?? [];
			let scoreStr = '';

			for (let dr = 0; dr <= 2; dr++) {
				const candRow = grid[r + dr];
				if (!candRow) break;
				const candTexts = candRow.map((c) => c.text.trim());
				// Stop looking if we hit the next match's player row
				if (dr > 0 && candTexts[6] && candTexts[p2Idx] && !SLOT_REGEX.test(candTexts[6])) {
					break;
				}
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

			if (!scoreStr) continue;

			let scoreA = 1;
			let scoreB = 0;
			const sp = scoreStr.match(/(\d+)\s*-\s*(\d+)/);
			if (sp) {
				scoreA = Number(sp[1]);
				scoreB = Number(sp[2]);
			}

			const winTexts = mapWinRow.map((c) => c.text.trim());
			const scoreRowTexts = scoreRow.map((c) => c.text.trim());
			const resIdx = Math.max(
				12,
				scoreRowTexts.findIndex(
					(t, idx) => idx >= 12 && /^(\d+\s*-\s*\d+|win by default)$/i.test(t)
				)
			);

			const picksA: string[] = [];
			const picksB: string[] = [];
			for (let mc = 6; mc < p2Idx; mc++) {
				const tok = (winTexts[mc] ?? '').trim().toUpperCase();
				if (SLOT_REGEX.test(tok)) picksA.push(tok);
			}
			for (let mc = p2Idx; mc < resIdx; mc++) {
				const tok = (winTexts[mc] ?? '').trim().toUpperCase();
				if (SLOT_REGEX.test(tok)) picksB.push(tok);
			}

			const banTokens: string[] = [];
			for (let dr = 0; dr <= 2; dr++) {
				const candRow = grid[r + dr];
				if (!candRow) break;
				if (
					dr > 0 &&
					(candRow[6]?.text ?? '').trim() &&
					(candRow[p2Idx]?.text ?? '').trim() &&
					!SLOT_REGEX.test(candRow[6].text.trim())
				) {
					break;
				}
				for (let bc = resIdx; bc < candRow.length; bc++) {
					const raw = (candRow[bc]?.text ?? '').trim();
					if (/^\d+\s*-\s*\d+$/.test(raw)) continue;
					for (const tok of raw
						.replace(/ban/gi, '')
						.split(/[\s,-]+/)
						.map((s) => s.trim().toUpperCase())
						.filter((s) => SLOT_REGEX.test(s))) {
						if (!banTokens.includes(tok)) banTokens.push(tok);
					}
				}
			}

			const nextTexts = (grid[r + 1] ?? []).map((c) => c.text.trim());
			const isWbd = /win by default/i.test(scoreStr);
			matches.push({
				id: `R${matches.length + 1}`,
				round: currentRound,
				bracket: 'upper',
				date: texts[5] && nextTexts[5] ? `${texts[5]} ${nextTexts[5]}` : texts[5] || undefined,
				teamA,
				teamB,
				scoreA,
				scoreB,
				...(isWbd || scoreA + scoreB === 1 ? { resultType: 'wbd' as const } : {}),
				...(picksA.length > 0 ? { picksA } : {}),
				...(picksB.length > 0 ? { picksB } : {}),
				...(banTokens.length > 0 ? { bansA: banTokens.slice(0, 1), bansB: banTokens.slice(1) } : {})
			});
			r = Math.max(r, scoreRowIdx);
		}
	}

	flushRound();

	// Also mark any finalist explicitly named in matches or Finalist rows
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

	const standings = derivePlacementsFromMatches([...players.values()], matches);
	return {
		links: { sheet: sheetUrl },
		standings,
		staff:
			refs.size > 0
				? [
						{
							role: 'Referee',
							grantsBadge: true,
							players: [...refs].map((username) => ({ username }))
						}
					]
				: [],
		mappools,
		...(findTiebreakerSetId(mappools) ? { tiebreakerSetId: findTiebreakerSetId(mappools) } : {}),
		matches
	};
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
	let currentMaps: TournamentMappoolMap[] = [];
	let currentPackUrl: string | undefined;
	let currentModPrefix = 'NM';

	const flushRound = () => {
		if (currentMaps.length > 0) {
			mappools.push({
				round: currentRound,
				...(currentPackUrl ? { packUrl: currentPackUrl } : {}),
				maps: currentMaps
			});
		}
		currentMaps = [];
		currentPackUrl = undefined;
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const texts = row.map((c) => c.text.trim());

		// Left participant table rows 1..36 ONLY when col 0 is numeric (prevents mappool leaks!)
		if (/^\d+$/.test(texts[0] ?? '') && texts[2] && !seenPlayers.has(texts[2].toLowerCase())) {
			const ign = texts[2];
			seenPlayers.add(ign.toLowerCase());
			const { country, countryCode } = normalizeCountry(texts[1]);
			const rankNum = /^\d+$/.test(texts[3] ?? '') ? Number(texts[3]) : undefined;
			const placement = normalizePlacement(texts[4] || 'Participant');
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

		// Mappool sits in cols 6..8 across multiple rounds
		const c6 = texts[6] ?? '';
		const headingMatch = ROUND_HEADINGS.find((h) => c6.toUpperCase() === h);
		if (headingMatch) {
			flushRound();
			currentRound = formatRoundTitle(headingMatch);
			continue;
		}
		if (/download link/i.test(c6)) {
			const url = row[8]?.href || texts[8]?.match(/https?:\/\/\S+/)?.[0];
			if (url && !currentPackUrl) currentPackUrl = url;
		} else {
			if (
				c6 &&
				/(no mod|\(nm\)|hard rock|\(hr\)|hidden|\(hd\)|double time|\(dt\)|free mod|\(fm\)|tie-?breaker|\(tb\))/i.test(
					c6
				)
			) {
				currentModPrefix = detectModPrefix(c6);
			}
			const c7 = texts[7] ?? '';
			const c8 = texts[8] ?? '';
			if (c8 && c8.includes(' - ') && !/https?:/i.test(c8)) {
				const slot =
					currentModPrefix === 'TB'
						? 'TB'
						: `${currentModPrefix}${/^\d+$/.test(c7) ? c7 : currentMaps.length + 1}`;
				const osuInfo = extractOsuBeatmapInfo([row[8]?.href]);
				currentMaps.push({ slot, title: c8, ...osuInfo });
			}
		}

		// Right-hand match blocks: col 10 holds single-letter Match ID ("A", "B", ... "Q", "R", "S", "T", "U")
		const matchLetter = texts[10] ?? '';
		const playerA = texts[13] ?? '';
		const nextRow = grid[r + 1];
		const nextTexts = nextRow ? nextRow.map((c) => c.text.trim()) : [];
		const playerB = nextTexts[13] ?? '';
		if (/^[A-Z]$/.test(matchLetter) && playerA && playerB && !/^player$/i.test(playerA)) {
			const resA = (texts[21] ?? '').trim();
			const resB = (nextTexts[21] ?? '').trim();
			let scoreA = /^\d+$/.test(resA) ? Number(resA) : Number.NaN;
			let scoreB = /^\d+$/.test(resB) ? Number(resB) : Number.NaN;

			const picksA = texts
				.slice(14, 20)
				.map((t) => t.toUpperCase())
				.filter((t) => SLOT_REGEX.test(t));
			const picksB = nextTexts
				.slice(14, 20)
				.map((t) => t.toUpperCase())
				.filter((t) => SLOT_REGEX.test(t));
			const isWbd = /win by default/i.test(texts[14] ?? '');
			if (isWbd && !Number.isFinite(scoreA)) {
				scoreA = 1;
				scoreB = 0;
			}
			if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) {
				scoreA = picksA.length;
				scoreB = picksB.length;
			}

			const banA = SLOT_REGEX.test((texts[20] ?? '').toUpperCase())
				? [(texts[20] ?? '').toUpperCase()]
				: [];
			const banB = SLOT_REGEX.test((nextTexts[20] ?? '').toUpperCase())
				? [(nextTexts[20] ?? '').toUpperCase()]
				: [];

			matches.push({
				id: matchLetter,
				round: currentRound,
				bracket: 'upper',
				date: texts[11] ? `${texts[11]} ${nextTexts[11] ?? ''}`.trim() : undefined,
				teamA: playerA,
				teamB: playerB,
				scoreA,
				scoreB,
				...(isWbd || scoreA + scoreB === 1 ? { resultType: 'wbd' as const } : {}),
				...(picksA.length > 0 ? { picksA } : {}),
				...(picksB.length > 0 ? { picksB } : {}),
				...(banA.length > 0 ? { bansA: banA } : {}),
				...(banB.length > 0 ? { bansB: banB } : {})
			});
		}
	}

	flushRound();
	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));

	return {
		links: { sheet: sheetUrl },
		standings,
		mappools,
		...(findTiebreakerSetId(mappools) ? { tiebreakerSetId: findTiebreakerSetId(mappools) } : {}),
		matches
	};
}
