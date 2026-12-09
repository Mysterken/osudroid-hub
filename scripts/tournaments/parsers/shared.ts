import type {
	TournamentMappoolRound,
	TournamentMatch
} from '../../../src/lib/models/tournament.ts';
import type { Grid, TournamentMappoolMap, TournamentQualifierEntry } from '../types.ts';

export const ROUND_HEADINGS = [
	'GRAND FINALS',
	'FINALS',
	'SEMIFINALS',
	'SEMI-FINALS',
	'SEMI FINAL',
	'QUARTERFINALS',
	'QUARTER-FINALS',
	'QUARTER FINAL',
	'ROUND OF 16',
	'ROUND OF 32',
	'GROUP STAGE',
	'PLAY-OFF',
	'PLAYOFF',
	'QUALIFIERS',
	'QUALIFY ROUND'
];

export function stripRankPrefix(raw: string): string {
	return raw.replace(/^\d+\.\s*/, '').trim();
}

export function normalizePlacement(raw: string): string {
	const cleaned = stripRankPrefix(raw);
	if (!cleaned) return 'Participant';

	const forfeitMatch = cleaned.match(/forfeited\s*\(([^)]+)\)/i);
	const core = forfeitMatch ? forfeitMatch[1].trim() : cleaned;

	const upper = core.toUpperCase();
	if (/^#?1(ST)?(\s+PLACE)?$/i.test(core) || upper === 'WINNER' || upper === 'CHAMPION') {
		return '1st';
	}
	if (/^#?2(ND)?(\s+PLACE)?$/i.test(core)) return '2nd';
	if (/^#?3(RD)?(\s+PLACE)?$/i.test(core)) return '3rd';
	if (/^#?4(TH)?(\s+PLACE)?$/i.test(core)) return '4th';

	const placeNum = core.match(/^#?(\d+)(?:st|nd|rd|th)?(?:\s+Place)?$/i);
	if (placeNum) {
		const n = Number(placeNum[1]);
		if (n === 1) return '1st';
		if (n === 2) return '2nd';
		if (n === 3) return '3rd';
		return `${n}th`;
	}

	const topMatch = core.match(/^Top\s+(\d+)/i);
	if (topMatch) return `Top ${topMatch[1]}`;

	return core;
}

export function placementToRank(raw: string): number {
	const norm = normalizePlacement(raw);
	const upper = norm.toUpperCase();

	if (norm === '1st') return 1;
	if (norm === '2nd') return 2;
	if (norm === '3rd') return 3;
	const numMatch = norm.match(/^(\d+)(?:st|nd|rd|th)$/i);
	if (numMatch) return Number(numMatch[1]);
	const topMatch = norm.match(/^Top\s+(\d+)/i);
	if (topMatch) return Number(topMatch[1]);

	if (upper === 'F') return 4;
	if (upper === 'SF') return 5;
	if (upper === 'QF') return 7;
	if (upper === 'RO16') return 16;
	if (upper === 'RO32') return 32;
	if (upper === 'QLF' || upper === 'QUALIFIED') return 48;
	if (upper === 'QL' || upper === 'QUALIFIER' || upper === 'QUALIFIERS') return 64;
	if (upper === 'ELIMINATED') return 128;
	if (upper === 'FF' || upper === 'DQ') return 500;
	return 900;
}

export function extractOsuBeatmapInfo(inputs: Array<string | undefined>): {
	beatmapsetId?: number;
	beatmapId?: number;
	url?: string;
	coverUrl?: string;
} {
	for (const input of inputs) {
		if (!input) continue;
		const setMatch = input.match(
			/https?:\/\/osu\.ppy\.sh\/beatmapsets\/(\d+)(?:#(?:osu|taiko|fruits|mania)\/(\d+))?/i
		);
		if (setMatch) {
			const beatmapsetId = Number(setMatch[1]);
			const beatmapId = setMatch[2] ? Number(setMatch[2]) : undefined;
			return {
				beatmapsetId,
				beatmapId,
				url: setMatch[0],
				coverUrl: `https://assets.ppy.sh/beatmaps/${beatmapsetId}/covers/cover.jpg`
			};
		}
		const mapMatch = input.match(/https?:\/\/osu\.ppy\.sh\/(?:b|beatmaps)\/(\d+)/i);
		if (mapMatch) {
			return {
				beatmapId: Number(mapMatch[1]),
				url: mapMatch[0]
			};
		}
	}
	return {};
}

function isPackUrl(url?: string): boolean {
	if (!url) return false;
	return /(?:mediafire\.com|drive\.google\.com|mega\.nz|dropbox\.com|\.zip\b|beatconnect)/i.test(
		url
	);
}

const SLOT_REGEX = /^(NM|HD|HR|DT|FM|PR|EZ|TB)\d*$/i;

function formatRoundTitle(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function parseMappoolGrid(grid: Grid): {
	mappools: TournamentMappoolRound[];
	tiebreakerSetId?: number;
} {
	const roundsOrder: string[] = [];
	const roundMaps = new Map<string, TournamentMappoolMap[]>();
	const roundPacks = new Map<string, string>();
	let currentRound = 'Mappool';

	let colIdx = {
		slot: 1,
		title: 3,
		desc: 8,
		sr: 9,
		droidSr: 10,
		ar: 11,
		od: 12,
		cs: 13,
		hp: 14,
		length: 15,
		bpm: 16,
		beatmapId: 17,
		mapper: 18,
		nominator: 19
	};

	const ensureRound = (name: string) => {
		if (!roundMaps.has(name)) {
			roundMaps.set(name, []);
			roundsOrder.push(name);
		}
	};

	for (const row of grid) {
		const texts = row.map((c) => c.text);
		const joinedUpper = texts.join(' ').toUpperCase();

		// Capture pack download hyperlinks within the current round header zone
		for (const cell of row) {
			if (isPackUrl(cell.href)) {
				ensureRound(currentRound);
				if (!roundPacks.has(currentRound)) {
					roundPacks.set(currentRound, cell.href!);
				}
			} else if (isPackUrl(cell.text)) {
				const urlMatch = cell.text.match(/https?:\/\/\S+/);
				if (urlMatch) {
					ensureRound(currentRound);
					if (!roundPacks.has(currentRound)) {
						roundPacks.set(currentRound, urlMatch[0]);
					}
				}
			}
		}

		// Detect round headings
		const matchedRound = ROUND_HEADINGS.find(
			(heading) =>
				texts.slice(0, 6).some((t) => t.trim().toUpperCase() === heading) ||
				(joinedUpper.includes(heading) && !texts.some((t) => SLOT_REGEX.test(t.trim())))
		);
		if (matchedRound) {
			currentRound = formatRoundTitle(matchedRound);
			ensureRound(currentRound);
			// Re-check row for a pack link on the same line
			for (const cell of row) {
				if (isPackUrl(cell.href)) {
					roundPacks.set(currentRound, cell.href!);
				}
			}
			continue;
		}

		// Dynamic header calibration
		const lower = texts.map((t) => t.toLowerCase().trim());
		const slotHeader = lower.findIndex((c) => c === 'mods' || c === 'mod' || c === 'slot');
		const nameHeader = lower.findIndex(
			(c) => c.includes('beatmap name') || c === 'beatmap' || c === 'song' || c === 'map'
		);
		if (slotHeader !== -1 && nameHeader !== -1) {
			colIdx = {
				slot: slotHeader,
				title: nameHeader,
				desc: lower.findIndex((c) => c === 'description' || c === 'skillset'),
				sr: lower.findIndex((c) => c === 'star rating' || c === 'sr' || c === 'pc sr'),
				droidSr: lower.findIndex((c) => c === 'droid sr'),
				ar: lower.findIndex((c) => c === 'ar'),
				od: lower.findIndex((c) => c === 'od'),
				cs: lower.findIndex((c) => c === 'cs'),
				hp: lower.findIndex((c) => c === 'hp'),
				length: lower.findIndex((c) => c === 'length' || c === 'duration'),
				bpm: lower.findIndex((c) => c === 'bpm'),
				beatmapId: lower.findIndex((c) => c === 'beatmap id' || c === 'id'),
				mapper: lower.findIndex((c) => c === 'creator' || c === 'mapper'),
				nominator: lower.findIndex((c) => c === 'nominator')
			};
			continue;
		}

		const slotCellIdx = texts.findIndex((t, idx) => idx <= 4 && SLOT_REGEX.test(t.trim()));
		if (slotCellIdx === -1) continue;

		const slot = texts[slotCellIdx].trim().toUpperCase();
		const titleCell = row[colIdx.title];
		const fallbackTitleCell = row
			.slice(slotCellIdx + 1, slotCellIdx + 7)
			.find((c) => c.text.includes(' - ') || Boolean(c.href && c.text));
		const title = (titleCell?.text || fallbackTitleCell?.text || '').trim();
		if (!title) continue;

		const osuInfo = extractOsuBeatmapInfo([
			titleCell?.href,
			fallbackTitleCell?.href,
			...row.map((c) => c.href),
			...texts
		]);

		let beatmapId = osuInfo.beatmapId;
		if (!beatmapId && colIdx.beatmapId >= 0) {
			const rawId = (texts[colIdx.beatmapId] ?? '').replace(/[^\d]/g, '');
			if (rawId) beatmapId = Number(rawId);
		}

		const numAt = (idx: number) => {
			if (idx < 0) return undefined;
			const val = Number.parseFloat((texts[idx] ?? '').replace(/[^\d.]/g, ''));
			return Number.isFinite(val) && val > 0 ? val : undefined;
		};
		const strAt = (idx: number) => (idx >= 0 ? texts[idx]?.trim() || undefined : undefined);

		const mapEntry: TournamentMappoolMap = {
			slot,
			title,
			...(strAt(colIdx.desc) ? { description: strAt(colIdx.desc) } : {}),
			...(osuInfo.beatmapsetId ? { beatmapsetId: osuInfo.beatmapsetId } : {}),
			...(beatmapId ? { beatmapId } : {}),
			...(numAt(colIdx.sr) !== undefined ? { sr: numAt(colIdx.sr) } : {}),
			...(numAt(colIdx.droidSr) !== undefined ? { droidSr: numAt(colIdx.droidSr) } : {}),
			...(numAt(colIdx.ar) !== undefined ? { ar: numAt(colIdx.ar) } : {}),
			...(numAt(colIdx.od) !== undefined ? { od: numAt(colIdx.od) } : {}),
			...(numAt(colIdx.cs) !== undefined ? { cs: numAt(colIdx.cs) } : {}),
			...(numAt(colIdx.hp) !== undefined ? { hp: numAt(colIdx.hp) } : {}),
			...(numAt(colIdx.bpm) !== undefined ? { bpm: numAt(colIdx.bpm) } : {}),
			...(strAt(colIdx.length) ? { length: strAt(colIdx.length) } : {}),
			...(strAt(colIdx.mapper) ? { mapper: strAt(colIdx.mapper) } : {}),
			...(strAt(colIdx.nominator) ? { nominator: strAt(colIdx.nominator) } : {}),
			...(osuInfo.coverUrl ? { coverUrl: osuInfo.coverUrl } : {}),
			...(osuInfo.url ? { url: osuInfo.url } : {})
		};

		ensureRound(currentRound);
		roundMaps.get(currentRound)!.push(mapEntry);
	}

	const mappools: TournamentMappoolRound[] = [];
	for (const round of roundsOrder) {
		const maps = roundMaps.get(round) ?? [];
		if (maps.length > 0) {
			const packUrl = roundPacks.get(round);
			mappools.push({
				round,
				...(packUrl ? { packUrl } : {}),
				maps
			});
		}
	}

	// Pick tiebreakerSetId for the auto-generated tournament banner:
	// Priority 1: Grand Finals TB, Priority 2: Finals TB, Priority 3: any TB, Priority 4: first Grand Finals map
	const tiebreakerSetId = findTiebreakerSetId(mappools);

	return { mappools, tiebreakerSetId };
}

export function findTiebreakerSetId(mappools: TournamentMappoolRound[]): number | undefined {
	const gf = mappools.filter((r) => /grand\s*finals/i.test(r.round));
	const finals = mappools.filter((r) => /\bfinals\b/i.test(r.round));

	for (const pool of [gf, finals, mappools]) {
		for (const round of pool) {
			const tb = round.maps.find((m) => m.slot.startsWith('TB') && m.beatmapsetId);
			if (tb?.beatmapsetId) return tb.beatmapsetId;
		}
	}

	for (const round of [...gf, ...finals, ...mappools]) {
		const withCover = round.maps.find((m) => m.beatmapsetId);
		if (withCover?.beatmapsetId) return withCover.beatmapsetId;
	}

	return undefined;
}

export function parseInfoGrid(grid: Grid, sheetUrl: string) {
	const links: { sheet: string; bracket?: string; discord?: string; stream?: string } = {
		sheet: sheetUrl
	};
	const rules: {
		format?: string;
		scoring?: string;
		elimination?: string;
		winCondition?: string;
		notes?: string;
	} = {};

	for (const row of grid) {
		const texts = row.map((c) => c.text.trim()).filter(Boolean);
		const rowJoined = texts.join(' ');

		for (const cell of row) {
			const candidates = [
				cell.href,
				...Array.from(cell.text.matchAll(/https?:\/\/\S+/g), (m) => m[0])
			];
			for (const url of candidates) {
				if (!url || !/^https?:\/\//i.test(url)) continue;
				if (/challonge\.com/i.test(url) && !links.bracket) {
					links.bracket = url;
				} else if (/discord\.(gg|com\/invite)/i.test(url) && !links.discord) {
					links.discord = url;
				} else if (
					(/youtube\.com|youtu\.be|twitch\.tv/i.test(url) || /livestream/i.test(rowJoined)) &&
					!links.stream
				) {
					links.stream = url;
				}
			}
		}

		// Extract rule sections: find key column and value in later cells
		const nonEmptyCells = row
			.map((c, idx) => ({ idx, text: c.text.trim() }))
			.filter((c) => c.text.length > 0);
		if (nonEmptyCells.length >= 2) {
			const label = nonEmptyCells[0].text.toLowerCase();
			const value = nonEmptyCells[nonEmptyCells.length - 1].text;
			if (value && value !== nonEmptyCells[0].text && !/^https?:\/\//i.test(value)) {
				if (label === 'format' && !rules.format) {
					rules.format = value;
				} else if (label === 'scoring' && !rules.scoring) {
					rules.scoring = value;
				} else if (label === 'elimination' && !rules.elimination) {
					rules.elimination = value;
				} else if ((label === 'win condition' || label === 'best of') && !rules.winCondition) {
					rules.winCondition = value;
				}
			}
		}
	}

	const hasRules = Object.values(rules).some(Boolean);
	return {
		links,
		rules: hasRules ? rules : undefined
	};
}

export function parseStaffGrid(grid: Grid) {
	let roleCol = -1;
	let nameCol = -1;
	let headerRow = -1;

	for (let r = 0; r < Math.min(grid.length, 10); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const foundRole = lower.findIndex((c) => c === 'role' || c.includes('position'));
		const foundName = lower.findIndex(
			(c) =>
				c.includes('osu!droid username') || c.includes('username') || c === 'player' || c === 'name'
		);
		if (foundRole !== -1 && foundName !== -1) {
			headerRow = r;
			roleCol = foundRole;
			nameCol = foundName;
			break;
		}
	}

	// Fallback layout for Streamers & Commentators tabs in Era 3 without explicit 'Role' column
	if (headerRow === -1) {
		const groups = new Map<string, Set<string>>();
		let currentRole = 'Staff';
		for (const row of grid) {
			const joined = row.map((c) => c.text.trim()).filter(Boolean);
			if (joined.length === 0) continue;
			if (/streamers?/i.test(joined[0]) && joined.length <= 2) {
				currentRole = 'Streamer';
				continue;
			}
			if (/commentators?/i.test(joined[0]) && joined.length <= 2) {
				currentRole = 'Commentator';
				continue;
			}
			if (/referees?/i.test(joined[0]) && joined.length <= 2) {
				currentRole = 'Referee';
				continue;
			}
			const candidate = (
				joined[1] && !/discord|time|id/i.test(joined[1]) ? joined[1] : joined[0]
			).trim();
			if (candidate && !/^(username|player|name|n\/a|-)$/i.test(candidate)) {
				const set = groups.get(currentRole) ?? new Set<string>();
				set.add(candidate);
				groups.set(currentRole, set);
			}
		}
		return groups.size > 0
			? [...groups.entries()].map(([role, names]) => ({
					role,
					grantsBadge: true,
					players: [...names].map((username) => ({ username }))
				}))
			: [];
	}

	const grouped = new Map<string, Map<string, { username: string }>>();
	for (let r = headerRow + 1; r < grid.length; r++) {
		const role = (grid[r][roleCol]?.text ?? '').trim();
		const username = (grid[r][nameCol]?.text ?? '').trim();
		if (!role || !username || /^(n\/a|none|-)$/i.test(username)) continue;
		if (!grouped.has(role)) grouped.set(role, new Map());
		grouped.get(role)!.set(username.toLowerCase(), { username });
	}

	return [...grouped.entries()].map(([role, playersMap]) => ({
		role,
		grantsBadge: true,
		players: [...playersMap.values()]
	}));
}

export function inferBracketAndRound(
	matchId?: string,
	sectionHeading?: string
): { round: string; bracket: TournamentMatch['bracket'] } {
	const id = (matchId ?? '').trim().toUpperCase();
	const heading = (sectionHeading ?? '').trim();

	if (id.startsWith('GF')) return { round: 'Grand Finals', bracket: 'grand_finals' };
	if (id.startsWith('FL')) return { round: 'Losers Finals', bracket: 'lower' };
	if (id.startsWith('F-')) return { round: 'Finals', bracket: 'upper' };
	if (id.startsWith('SFL') || id.startsWith('LSF')) {
		return { round: 'Losers Semifinals', bracket: 'lower' };
	}
	if (id.startsWith('SF')) return { round: 'Semifinals', bracket: 'upper' };
	if (id.startsWith('QFL') || id.startsWith('LQF')) {
		return { round: 'Losers Quarterfinals', bracket: 'lower' };
	}
	if (id.startsWith('QF')) return { round: 'Quarterfinals', bracket: 'upper' };
	if (/^(R16L|LR16|L16)/.test(id)) return { round: 'Losers Round of 16', bracket: 'lower' };
	if (/^(R16|RO16)/.test(id)) return { round: 'Round of 16', bracket: 'upper' };
	if (/^(R32L|LR32|L32)/.test(id)) return { round: 'Losers Round of 32', bracket: 'lower' };
	if (/^(R32|RO32)/.test(id)) return { round: 'Round of 32', bracket: 'upper' };
	if (/^(PO|PLAYOFF)/.test(id)) return { round: 'Play-Off', bracket: 'upper' };

	if (/grand\s*final/i.test(heading)) return { round: 'Grand Finals', bracket: 'grand_finals' };
	if (/lower|loser/i.test(heading)) {
		return { round: formatRoundTitle(heading), bracket: 'lower' };
	}
	if (/group/i.test(heading)) return { round: formatRoundTitle(heading), bracket: 'group' };

	return {
		round: heading ? formatRoundTitle(heading) : 'Tournament Match',
		bracket: 'upper'
	};
}

export function parseQualifiersGrid(grid: Grid): TournamentQualifierEntry[] {
	let headerRow = -1;
	let rankCol = -1;
	let nameCol = -1;
	let totalCol = -1;
	let zSumCol = -1;
	const slotCols: Array<{ slot: string; col: number }> = [];

	for (let r = 0; r < Math.min(grid.length, 15); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const rIdx = lower.findIndex((c) => c === '#' || c === 'rank' || c === 'seed');
		const nIdx = lower.findIndex(
			(c) => c.includes('player name') || c === 'player' || c === 'team'
		);
		if (rIdx !== -1 && nIdx !== -1) {
			headerRow = r;
			rankCol = rIdx;
			nameCol = nIdx;
			totalCol = lower.findIndex((c) => c.includes('total') || c === 'avg');
			zSumCol = lower.findIndex((c) => c.includes('z-sum') || c.includes('zsum'));

			// Look at the row above or current row for slot headers (NM1, HD1...)
			for (const checkRow of [r - 1, r]) {
				if (checkRow < 0) continue;
				grid[checkRow].forEach((cell, col) => {
					const token = cell.text.trim().toUpperCase();
					if (SLOT_REGEX.test(token)) {
						slotCols.push({ slot: token, col });
					}
				});
			}
			break;
		}
	}

	if (headerRow === -1) return [];

	const entries: TournamentQualifierEntry[] = [];
	let currentGroup: string | undefined;

	for (let r = headerRow + 1; r < grid.length; r++) {
		const row = grid[r];
		const maybeGroup = (row[0]?.text ?? '').trim();
		if (maybeGroup && /^(RO\d+|PLAYOFF|TOP\s*\d+|DNQ|ELIMINATED)/i.test(maybeGroup)) {
			currentGroup = maybeGroup;
		}

		const username = (row[nameCol]?.text ?? '').trim();
		if (!username || /^player/i.test(username)) continue;

		const rawRank = (row[rankCol]?.text ?? '').replace(/[^\d]/g, '');
		const rank = rawRank ? Number(rawRank) : entries.length + 1;

		const rawTotal =
			totalCol >= 0 ? Number((row[totalCol]?.text ?? '').replace(/[^\d.]/g, '')) : Number.NaN;
		const rawZSum =
			zSumCol >= 0 ? Number((row[zSumCol]?.text ?? '').replace(/[^\d.-]/g, '')) : Number.NaN;

		const mapScores: Record<string, { rank?: number; score?: number }> = {};
		for (const { slot, col } of slotCols) {
			const cellA = (row[col]?.text ?? '').trim();
			const cellB = (row[col + 1]?.text ?? '').trim();
			let slotRank: number | undefined;
			let slotScore: number | undefined;
			if (cellA.startsWith('#')) {
				slotRank = Number(cellA.replace(/[^\d]/g, '')) || undefined;
				slotScore = Number(cellB.replace(/[^\d]/g, '')) || undefined;
			} else {
				slotScore = Number(cellA.replace(/[^\d]/g, '')) || undefined;
			}
			if (slotRank !== undefined || slotScore !== undefined) {
				mapScores[slot] = {
					...(slotRank !== undefined ? { rank: slotRank } : {}),
					...(slotScore !== undefined ? { score: slotScore } : {})
				};
			}
		}

		entries.push({
			rank,
			...(currentGroup ? { group: currentGroup } : {}),
			username,
			...(Number.isFinite(rawTotal) && rawTotal > 0 ? { totalScore: rawTotal } : {}),
			...(Number.isFinite(rawZSum) ? { zSum: rawZSum } : {}),
			...(Object.keys(mapScores).length > 0 ? { mapScores } : {})
		});
	}

	return entries;
}
