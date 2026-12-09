import type {
	TournamentMappoolRound,
	TournamentMatch,
	TournamentStanding
} from '../../../src/lib/models/tournament.ts';
import { normalizeCountry } from '../countryUtils.ts';
import { fetchSheetGrid, fetchSpreadsheetTabs } from '../sheetClient.ts';
import type {
	ArchiveManifestEntry,
	Grid,
	TournamentMappoolMap,
	TournamentQualifierEntry
} from '../types.ts';

// Ordered strictly longest-first so QUARTERFINALS / SEMIFINALS never match FINALS
export const ROUND_HEADINGS = [
	'GRAND FINALS',
	'GRANDFINALS',
	'GRAND FINAL',
	'QUARTERFINALS',
	'QUARTER-FINALS',
	'QUARTER FINALS',
	'QUARTER FINAL',
	'SEMIFINALS',
	'SEMI-FINALS',
	'SEMI FINALS',
	'SEMI FINAL',
	'ROUND OF 64',
	'ROUND OF 32',
	'ROUND OF 16',
	'GROUP STAGE',
	'2ND ROUND',
	'1ST ROUND',
	'PLAY-OFF',
	'PLAYOFF',
	'QUALIFIERS',
	'QUALIFY ROUND',
	'FINALS',
	'FINAL'
];

export const SLOT_REGEX = /^(NM|HD|HR|DT|FM|PR|EZ|TB)(\d+|S)?$/i;

export function inferMatchResultType(opts: {
	scoreA: number;
	scoreB: number;
	mapsCount: number;
	rawTexts?: (string | undefined)[];
}): 'wbd' | 'forfeit' | 'dq' | undefined {
	const haystack = (opts.rawTexts ?? []).filter(Boolean).join(' ');
	if (/\b(dq|disqualif\w*)\b/i.test(haystack)) return 'dq';
	if (/\b(ff|forfeit\w*|walkover)\b/i.test(haystack)) return 'forfeit';
	if (/\b(wbd|win by default)\b/i.test(haystack)) return 'wbd';
	if (
		opts.mapsCount === 0 &&
		(opts.scoreA + opts.scoreB === 1 || (opts.scoreA === 0 && opts.scoreB === 0))
	) {
		return 'wbd';
	}
	return undefined;
}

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
	if (/^#?2(ND)?(\s+PLACE)?$/i.test(core) || upper === 'RUNNER-UP' || upper === 'RUNNER UP') {
		return '2nd';
	}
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

	const topMatch = core.match(/^Top\s*(\d+)/i);
	if (topMatch) return `Top ${topMatch[1]}`;

	return core;
}

const PLACEMENT_RANK_MAP: Record<string, number> = {
	'1ST': 1,
	'2ND': 2,
	'3RD': 3,
	F: 4,
	SF: 6,
	QF: 8,
	R16: 16,
	RO16: 16,
	R32: 32,
	RO32: 32,
	R64: 64,
	RO64: 64,
	QLF: 48,
	QUALIFIED: 48,
	Q: 48,
	QL: 64,
	QUALIFY: 64,
	QUALIFIER: 64,
	QUALIFIERS: 64,
	P: 100,
	PARTICIPANT: 100,
	REGISTERED: 100,
	ELIMINATED: 128,
	UNQUALIFIED: 128,
	FF: 500,
	DQ: 500,
	DISQUALIFIED: 500,
	UNREGISTERED: 500
};

export function placementToRank(raw: string): number {
	const norm = normalizePlacement(raw);
	const exact = PLACEMENT_RANK_MAP[norm.toUpperCase()];
	if (exact !== undefined) return exact;

	const numMatch = norm.match(/^(\d+)(?:st|nd|rd|th)$/i);
	if (numMatch) return Number(numMatch[1]);
	const topMatch = norm.match(/^Top\s+(\d+)/i);
	if (topMatch) return Number(topMatch[1]);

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
	return /(?:mediafire\.com|drive\.google\.com|mega\.nz|dropbox\.com|onedrive\.live\.com|1drv\.ms|cdn\.discordapp\.com\/attachments|\.zip\b|beatconnect)/i.test(
		url
	);
}

export function formatRoundTitle(raw: string): string {
	const clean = raw.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
	const upper = clean.toUpperCase();
	if (upper === 'GRAND FINAL' || upper === 'GRAND FINALS' || upper === 'GRANDFINALS') {
		return 'Grand Finals';
	}
	if (/^(?:FINAL|FINALS)\s*-\s*WINNER/.test(upper)) return 'Finals';
	if (/1ST\s+FINAL\s*-\s*LOSER/.test(upper)) return 'Losers Semifinals';
	if (/2ND\s+FINAL\s*-\s*LOSER/.test(upper)) return 'Losers Finals';
	if (upper === 'FINAL' || upper === 'FINALS') return 'Finals';
	if (upper.includes('SEMI')) return 'Semifinals';
	if (upper.includes('QUARTER')) return 'Quarterfinals';
	if (upper.includes('ROUND OF 16')) return 'Round of 16';
	if (upper.includes('ROUND OF 32')) return 'Round of 32';
	if (upper.includes('ROUND OF 64')) return 'Round of 64';
	if (upper.includes('PLAYOFF') || upper.includes('PLAY-OFF')) return 'Play-Off';
	if (upper.includes('QUALIF')) return 'Qualifiers';
	return clean.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function matchHeadingInRow(texts: string[]): string | undefined {
	// Never mistake a beatmap row (contains osu.ppy.sh URL or decimal SR/AR values) for a round header
	if (
		texts.some((t) => /osu\.ppy\.sh/i.test(t)) ||
		texts.slice(3).some((t) => /^\d+\.\d{2}$/.test(t.trim()))
	) {
		return undefined;
	}
	// Exact cell match in early/header columns first
	for (const heading of ROUND_HEADINGS) {
		if (texts.slice(0, 6).some((t) => t.trim().toUpperCase() === heading)) {
			return heading;
		}
	}
	// Skip subtitle notes under round headings (e.g. "Losers Bracket Round 4 and Finals Pool", "Cross Bracket Finals Pool")
	const firstText = texts.find((t) => t.trim().length > 0)?.trim() ?? '';
	if (/^(losers?\s*bracket|cross\s*bracket|\*)/i.test(firstText)) {
		return undefined;
	}
	// Word-boundary match only if row contains no slot codes
	if (!texts.some((t) => SLOT_REGEX.test(t.trim()))) {
		const joinedUpper = texts.slice(0, 6).join(' ').toUpperCase();
		for (const heading of ROUND_HEADINGS) {
			const escaped = heading.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
			const regex = new RegExp(`(?:^|[^A-Z])${escaped}(?:$|[^A-Z])`);
			if (regex.test(joinedUpper)) {
				return heading;
			}
		}
	}
	return undefined;
}

interface MappoolColIndices {
	slot: number;
	title: number;
	desc: number;
	sr: number;
	droidSr: number;
	ar: number;
	od: number;
	cs: number;
	hp: number;
	length: number;
	bpm: number;
	lengthBpm: number;
	beatmapId: number;
	mapper: number;
	nominator: number;
}

const DEFAULT_MAPPOOL_COLS: MappoolColIndices = {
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
	lengthBpm: -1,
	beatmapId: 17,
	mapper: 18,
	nominator: 19
};

function detectMappoolPackUrl(row: Grid[number]): string | undefined {
	for (const cell of row) {
		if (isPackUrl(cell.href)) return cell.href;
		if (isPackUrl(cell.text)) {
			const match = cell.text.match(/https?:\/\/\S+/);
			if (match) return match[0];
		}
	}
	return undefined;
}

function detectMappoolHeaderCols(lower: string[]): MappoolColIndices | null {
	const slotHeader = lower.findIndex(
		(c) =>
			c === 'mods' || c === 'mod' || c === 'mod bracket' || c === 'slot' || c === 'mod required'
	);
	const nameHeader = lower.findIndex(
		(c) =>
			c.includes('beatmap name') ||
			c.includes('artist - song') ||
			c === 'map name' ||
			c === 'beatmap' ||
			c === 'song' ||
			c === 'map'
	);
	if (slotHeader === -1 || nameHeader === -1) return null;

	return {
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
		lengthBpm: lower.findIndex((c) => c.includes('length') && c.includes('bpm')),
		beatmapId: lower.findIndex((c) => c === 'beatmap id' || c === 'id'),
		mapper: lower.findIndex((c) => c === 'creator' || c === 'mapper'),
		nominator: lower.findIndex((c) => c === 'nominator')
	};
}

const MOD_BUCKET_RULES: Array<[RegExp, string]> = [
	[/^NM$|no\s*mod|\(NM\)/i, 'NM'],
	[/^HD$|hidden|\(HD\)/i, 'HD'],
	[/^HR$|hard\s*rock|\(HR\)/i, 'HR'],
	[/^DT$|double\s*time|\(DT\)/i, 'DT'],
	[/^FM$|free\s*mod|\(FM\)/i, 'FM'],
	[/^TB$|tie\s*breaker|\(TB\)/i, 'TB'],
	[/^PR$/i, 'PR'],
	[/^EZ$/i, 'EZ']
];

function detectModBucket(text: string): string | null {
	for (const [pattern, bucket] of MOD_BUCKET_RULES) {
		if (pattern.test(text)) return bucket;
	}
	return null;
}

function resolveMappoolRowSlot(
	row: Grid[number],
	texts: string[],
	colIdx: MappoolColIndices,
	currentModBucket: string,
	modCounters: Map<string, number>
): { slot: string; directSlotIdx: number; nextModBucket: string } | null {
	const directSlotIdx = texts.findIndex((t, idx) => idx <= 4 && SLOT_REGEX.test(t));
	if (directSlotIdx !== -1) {
		const matchedToken = texts[directSlotIdx].toUpperCase();
		const nextToken = (texts[directSlotIdx + 1] ?? '').trim();
		if (!/^(NM|HD|HR|DT|FM|TB|PR|EZ)$/i.test(matchedToken)) {
			return { slot: matchedToken, directSlotIdx, nextModBucket: currentModBucket };
		}
		if (/^[0-9S]+$/i.test(nextToken) && colIdx.title !== directSlotIdx + 1) {
			const slot = matchedToken === 'TB' ? 'TB' : `${matchedToken}${nextToken.toUpperCase()}`;
			return { slot, directSlotIdx, nextModBucket: matchedToken };
		}
		if (colIdx.title === directSlotIdx + 1) {
			const nextNum = (modCounters.get(matchedToken) ?? 0) + 1;
			modCounters.set(matchedToken, nextNum);
			const slot = matchedToken === 'TB' ? 'TB' : `${matchedToken}${nextNum}`;
			return { slot, directSlotIdx, nextModBucket: matchedToken };
		}
		return { slot: matchedToken, directSlotIdx, nextModBucket: matchedToken };
	}

	const modCellText = texts[colIdx.slot] ?? '';
	const hasImplicitMapRow =
		Boolean(texts[colIdx.title]) &&
		(texts[colIdx.title].includes(' - ') || Boolean(row[colIdx.title]?.href)) &&
		(/^\d+$/.test(texts[0] ?? '') ||
			(!modCellText &&
				(colIdx.title === colIdx.slot + 1 || /^[0-9S]+$/i.test(texts[colIdx.slot + 1] ?? ''))));
	if (!hasImplicitMapRow) return null;

	const explicitNum =
		colIdx.title > colIdx.slot + 1 && /^[0-9S]+$/i.test(texts[colIdx.slot + 1] ?? '')
			? texts[colIdx.slot + 1].trim().toUpperCase()
			: undefined;
	const nextNum = (modCounters.get(currentModBucket) ?? 0) + 1;
	modCounters.set(currentModBucket, nextNum);
	const slot = currentModBucket === 'TB' ? 'TB' : `${currentModBucket}${explicitNum ?? nextNum}`;
	return { slot, directSlotIdx: -1, nextModBucket: currentModBucket };
}

function buildMappoolEntry(
	row: Grid[number],
	texts: string[],
	colIdx: MappoolColIndices,
	slot: string,
	directSlotIdx: number
): TournamentMappoolMap | null {
	const titleCell = row[colIdx.title];
	const fallbackTitleCell = row
		.slice(Math.max(0, directSlotIdx) + 1, Math.max(0, directSlotIdx) + 7)
		.find((c) => c.text.includes(' - ') || Boolean(c.href && c.text));
	const title = (titleCell?.text || fallbackTitleCell?.text || '').trim();
	if (!title) return null;

	const osuInfo = extractOsuBeatmapInfo([
		titleCell?.href,
		fallbackTitleCell?.href,
		...row.map((c) => c.href),
		...texts
	]);
	const rawId =
		!osuInfo.beatmapId && colIdx.beatmapId >= 0
			? (texts[colIdx.beatmapId] ?? '').replace(/[^\d]/g, '')
			: '';
	const beatmapId = osuInfo.beatmapId ?? (rawId ? Number(rawId) : undefined);

	const numAt = (idx: number) => {
		if (idx < 0) return undefined;
		const val = Number.parseFloat((texts[idx] ?? '').replace(/[^\d.]/g, ''));
		return Number.isFinite(val) && val > 0 ? val : undefined;
	};
	const strAt = (idx: number) => (idx >= 0 ? texts[idx]?.trim() || undefined : undefined);

	let length = strAt(colIdx.length);
	let bpm = numAt(colIdx.bpm);
	if (colIdx.lengthBpm >= 0 && texts[colIdx.lengthBpm]) {
		const lb = texts[colIdx.lengthBpm];
		if (!length) length = lb.match(/(\d+(?::\d+|\s*s))/i)?.[1].trim();
		if (!bpm) {
			const bpmMatch = lb.match(/(\d+(?:\.\d+)?)\s*bpm/i);
			if (bpmMatch) bpm = Number(bpmMatch[1]);
		}
	}

	const sr = numAt(colIdx.sr);
	const droidSr = numAt(colIdx.droidSr);
	const ar = numAt(colIdx.ar);
	const od = numAt(colIdx.od);
	const cs = numAt(colIdx.cs);
	const hp = numAt(colIdx.hp);
	const desc = strAt(colIdx.desc);
	const mapper = strAt(colIdx.mapper);
	const nominator = strAt(colIdx.nominator);

	return {
		slot,
		title,
		...(desc ? { description: desc } : {}),
		...(osuInfo.beatmapsetId ? { beatmapsetId: osuInfo.beatmapsetId } : {}),
		...(beatmapId ? { beatmapId } : {}),
		...(sr !== undefined ? { sr } : {}),
		...(droidSr !== undefined ? { droidSr } : {}),
		...(ar !== undefined ? { ar } : {}),
		...(od !== undefined ? { od } : {}),
		...(cs !== undefined ? { cs } : {}),
		...(hp !== undefined ? { hp } : {}),
		...(bpm !== undefined ? { bpm } : {}),
		...(length ? { length } : {}),
		...(mapper ? { mapper } : {}),
		...(nominator ? { nominator } : {}),
		...(osuInfo.coverUrl ? { coverUrl: osuInfo.coverUrl } : {}),
		...(osuInfo.url ? { url: osuInfo.url } : {})
	};
}

export function parseMappoolGrid(grid: Grid): {
	mappools: TournamentMappoolRound[];
	tiebreakerSetId?: number;
} {
	const roundsOrder: string[] = [];
	const roundMaps = new Map<string, TournamentMappoolMap[]>();
	const roundPacks = new Map<string, string>();
	let currentRound = 'Mappool';
	let currentModBucket = 'NM';
	let modCounters = new Map<string, number>();
	let colIdx: MappoolColIndices = { ...DEFAULT_MAPPOOL_COLS };

	const ensureRound = (name: string) => {
		if (!roundMaps.has(name)) {
			roundMaps.set(name, []);
			roundsOrder.push(name);
		}
	};

	const switchRound = (name: string, row: Grid[number]) => {
		currentRound = name;
		modCounters = new Map<string, number>();
		currentModBucket = 'NM';
		ensureRound(name);
		const packUrl = detectMappoolPackUrl(row);
		if (packUrl) roundPacks.set(name, packUrl);
	};

	for (const row of grid) {
		const texts = row.map((c) => c.text.trim());
		const packUrl = detectMappoolPackUrl(row);
		if (packUrl) {
			ensureRound(currentRound);
			if (!roundPacks.has(currentRound)) roundPacks.set(currentRound, packUrl);
		}

		const matchedHeading = matchHeadingInRow(texts);
		if (matchedHeading) {
			switchRound(formatRoundTitle(matchedHeading), row);
			continue;
		}
		const tierMatch = texts
			.slice(0, 4)
			.join(' ')
			.match(/tier\s*[12](?=\s*pool)/i);
		if (tierMatch) {
			const label = tierMatch[0].replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
			switchRound(`Tryouts ${label}`, row);
			continue;
		}

		const headerCols = detectMappoolHeaderCols(texts.map((t) => t.toLowerCase()));
		if (headerCols) {
			colIdx = headerCols;
			continue;
		}

		const bucket = detectModBucket(texts[colIdx.slot] ?? '');
		if (bucket) currentModBucket = bucket;

		const resolvedSlot = resolveMappoolRowSlot(row, texts, colIdx, currentModBucket, modCounters);
		if (!resolvedSlot) continue;
		currentModBucket = resolvedSlot.nextModBucket;

		const mapEntry = buildMappoolEntry(
			row,
			texts,
			colIdx,
			resolvedSlot.slot,
			resolvedSlot.directSlotIdx
		);
		if (!mapEntry) continue;

		ensureRound(currentRound);
		roundMaps.get(currentRound)!.push(mapEntry);
	}

	const mappools: TournamentMappoolRound[] = roundsOrder
		.map((round) => ({ round, maps: roundMaps.get(round) ?? [], packUrl: roundPacks.get(round) }))
		.filter((r) => r.maps.length > 0)
		.map(({ round, maps, packUrl }) => ({ round, ...(packUrl ? { packUrl } : {}), maps }));

	return { mappools, tiebreakerSetId: findTiebreakerSetId(mappools) };
}

export function findTiebreakerSetId(mappools: TournamentMappoolRound[]): number | undefined {
	const gf = mappools.filter((r) => /grand\s*finals/i.test(r.round));
	const finals = mappools.filter((r) => r.round === 'Finals');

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

function collectInfoRowLinks(
	row: Grid[number],
	rowJoined: string,
	links: { sheet: string; bracket?: string; discord?: string; stream?: string }
): void {
	for (const cell of row) {
		const candidates = [
			cell.href,
			...Array.from(cell.text.matchAll(/https?:\/\/\S+/g), (m) => m[0])
		];
		for (const url of candidates) {
			if (!url || !/^https?:\/\//i.test(url)) continue;
			if (/challonge\.com/i.test(url) && !links.bracket) links.bracket = url;
			else if (/discord\.(gg|com\/invite)/i.test(url) && !links.discord) links.discord = url;
			else if (
				(/youtube\.com|youtu\.be|twitch\.tv/i.test(url) || /livestream/i.test(rowJoined)) &&
				!links.stream
			) {
				links.stream = url;
			}
		}
	}
}

function addInfoStaffMembers(
	staffGroups: Map<string, Map<string, { username: string }>>,
	roleName: string,
	rawVal: string
): void {
	const cleanVal = rawVal.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '');
	const names = cleanVal
		.split(/[/,&]|\s+-\s+|\band\b/i)
		.map((n) => n.replace(/\(.*?\)/g, '').trim())
		.filter((n) => n && !/^(n\/a|none|-|tba)$/i.test(n) && n.length <= 36);
	if (names.length === 0) return;

	const cleanRole = roleName.replace(/:$/, '').replace(/\s+/g, ' ').trim();
	if (!staffGroups.has(cleanRole)) staffGroups.set(cleanRole, new Map());
	for (const username of names) {
		staffGroups.get(cleanRole)!.set(username.toLowerCase(), { username });
	}
}

function applyInfoRuleField(
	rules: { format?: string; scoring?: string; elimination?: string; winCondition?: string },
	lowerLabel: string,
	value: string
): void {
	if (lowerLabel === 'format' && !rules.format) rules.format = value;
	else if (lowerLabel === 'scoring' && !rules.scoring) rules.scoring = value;
	else if (lowerLabel === 'elimination' && !rules.elimination) rules.elimination = value;
	else if ((lowerLabel === 'win condition' || lowerLabel === 'best of') && !rules.winCondition) {
		rules.winCondition = value;
	}
}

function parseSideStaffTable(
	nonEmpty: Array<{ idx: number; text: string }>,
	lastRightStaffRole: string,
	staffGroups: Map<string, Map<string, { username: string }>>
): { sideStaffLabel?: { idx: number; text: string }; nextRole: string } {
	const sideStaffLabel = nonEmpty.find(
		(c) =>
			c.idx >= 6 &&
			/^(host|co-?host|map\s*pool\s*selector|referee|streamer|commentator|sponsor|gfx)/i.test(
				c.text
			)
	);
	if (sideStaffLabel) {
		const nextRole = sideStaffLabel.text.split('/')[0].replace(/:$/, '').trim();
		const valText = nonEmpty
			.filter((c) => c.idx > sideStaffLabel.idx)
			.map((c) => c.text)
			.join(', ');
		if (valText) addInfoStaffMembers(staffGroups, nextRole, valText);
		return { sideStaffLabel, nextRole };
	}

	if (
		lastRightStaffRole &&
		nonEmpty.some((c) => c.idx >= 9) &&
		!nonEmpty.some((c) => c.idx >= 6 && c.idx <= 8)
	) {
		const contText = nonEmpty
			.filter((c) => c.idx >= 9)
			.map((c) => c.text)
			.join(', ');
		if (contText && !/^(mapset|in-match|registration|\d+\/)/i.test(contText)) {
			addInfoStaffMembers(staffGroups, lastRightStaffRole, contText);
			return { nextRole: lastRightStaffRole };
		}
		return { nextRole: '' };
	}

	return { nextRole: nonEmpty.some((c) => c.idx >= 8) ? lastRightStaffRole : '' };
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
	const staffGroups = new Map<string, Map<string, { username: string }>>();
	let inStaffSection = false;
	let lastRightStaffRole = '';

	for (const row of grid) {
		const nonEmpty = row
			.map((c, idx) => ({ idx, text: c.text.trim() }))
			.filter((c) => c.text.length > 0);
		collectInfoRowLinks(row, nonEmpty.map((c) => c.text).join(' '), links);

		const side = parseSideStaffTable(nonEmpty, lastRightStaffRole, staffGroups);
		lastRightStaffRole = side.nextRole;

		const firstNonEmpty = nonEmpty[0];
		if (firstNonEmpty && /^staff(\s*team)?$/i.test(firstNonEmpty.text)) {
			inStaffSection = true;
			if (nonEmpty.length >= 3) {
				const roleLabel = nonEmpty[1].text.replace(/:$/, '').trim();
				const valueText = nonEmpty
					.slice(2)
					.map((c) => c.text)
					.join(' ');
				if (roleLabel && valueText) addInfoStaffMembers(staffGroups, roleLabel, valueText);
			}
			continue;
		}
		if (
			firstNonEmpty &&
			(firstNonEmpty.idx === 0 || nonEmpty.length === 1) &&
			/^(rules|prize|schedule|mappool|general|format|link|media|information)/i.test(
				firstNonEmpty.text
			)
		) {
			inStaffSection = false;
			if (nonEmpty.length === 1) continue;
		}

		if (nonEmpty.length < 2) continue;
		const label = nonEmpty[0].text.replace(/:$/, '').trim();
		const value = nonEmpty
			.slice(1)
			.filter((c) => !side.sideStaffLabel || c.idx < side.sideStaffLabel.idx)
			.map((c) => c.text)
			.join(' / ');
		if (!value || value === label || /^https?:\/\//i.test(value)) continue;

		if (inStaffSection) addInfoStaffMembers(staffGroups, label, value);
		else applyInfoRuleField(rules, label.toLowerCase(), value);
	}

	const hasRules = Object.values(rules).some(Boolean);
	const infoStaff = [...staffGroups.entries()].map(([role, map]) => ({
		role,
		grantsBadge: true,
		players: [...map.values()]
	}));

	return { links, rules: hasRules ? rules : undefined, infoStaff };
}

function cleanStaffUsername(raw: string): string {
	return raw.replace(/#\d{4}$/, '').trim();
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
		const fallbackTag = lower.findIndex((c) => c.includes('discord name') || c === 'discord tag');
		if (foundRole !== -1 && (foundName !== -1 || fallbackTag !== -1)) {
			headerRow = r;
			roleCol = foundRole;
			nameCol = foundName !== -1 ? foundName : fallbackTag;
			break;
		}
	}

	if (headerRow === -1) return [];

	const grouped = new Map<string, Map<string, { username: string }>>();
	for (let r = headerRow + 1; r < grid.length; r++) {
		const rawRole = (grid[r][roleCol]?.text ?? '').trim();
		const username = cleanStaffUsername(grid[r][nameCol]?.text ?? '');
		if (!rawRole || !username || /^(n\/a|none|-)$/i.test(username)) continue;

		const roles = rawRole
			.split(/[/,]/)
			.map((part) => part.trim())
			.filter(Boolean);
		for (const role of roles) {
			if (!grouped.has(role)) grouped.set(role, new Map());
			grouped.get(role)!.set(username.toLowerCase(), { username });
		}
	}

	return [...grouped.entries()].map(([role, playersMap]) => ({
		role,
		grantsBadge: true,
		players: [...playersMap.values()]
	}));
}

export function mergeStaffGroups(
	...lists: Array<
		Array<{
			role: string;
			grantsBadge?: boolean;
			players: Array<{ uid?: number; username: string }>;
		}>
	>
) {
	const byRole = new Map<
		string,
		{ role: string; grantsBadge: boolean; players: Map<string, { uid?: number; username: string }> }
	>();

	for (const list of lists) {
		for (const group of list) {
			const normRole = group.role.trim();
			const roleKey = normRole.toLowerCase();
			if (!byRole.has(roleKey)) {
				byRole.set(roleKey, {
					role: normRole,
					grantsBadge: group.grantsBadge ?? true,
					players: new Map()
				});
			}
			const bucket = byRole.get(roleKey)!;
			for (const p of group.players) {
				const pk = p.username.trim().toLowerCase();
				if (pk && !bucket.players.has(pk)) {
					bucket.players.set(pk, p);
				}
			}
		}
	}

	return [...byRole.values()].map((g) => ({
		role: g.role,
		grantsBadge: g.grantsBadge,
		players: [...g.players.values()]
	}));
}

function inferLosersSubRound(id: string, noUpper: string, baseRound?: string): string | undefined {
	if (/^(CBF|GF-?L|GF-AN|T\d+GFL)/.test(id)) return 'Losers Finals';
	if (/^(FL-3|F-L3|F-AM|T\d+FL2)/.test(id)) return 'Losers Semifinals';
	if (/^(FL-[12]|F-L[12]|F-A[KL]|T\d+FL\.)/.test(id)) return 'Losers Round 4';
	if (/^(SFL-[56]|SF-L[56]|SF-A[IJ]|T\d+SFL2)/.test(id)) return 'Losers Round 3';
	if (/^(SFL-[1-4]|SF-L[1-4]|SF-A[E-H]|T\d+SFL\.)/.test(id)) return 'Losers Round 2';
	if (/^(QFL-|QF-?L|T\d+QFL)/.test(id)) return 'Losers Round 1';

	const isSecondSub = /\(L\.?2\b/i.test(noUpper);
	if (baseRound === 'Quarterfinals') return 'Losers Round 1';
	if (baseRound === 'Semifinals') return isSecondSub ? 'Losers Round 3' : 'Losers Round 2';
	if (baseRound === 'Finals') return isSecondSub ? 'Losers Semifinals' : 'Losers Round 4';
	if (baseRound === 'Grand Finals') return 'Losers Finals';
	return undefined;
}

const MATCH_ID_BRACKET_RULES: Array<[RegExp, string, TournamentMatch['bracket']]> = [
	[/^GF/, 'Grand Finals', 'grand_finals'],
	[/^FL/, 'Losers Finals', 'lower'],
	[/^F-/, 'Finals', 'upper'],
	[/^(?:SFL|LSF)/, 'Losers Semifinals', 'lower'],
	[/^SF/, 'Semifinals', 'upper'],
	[/^(?:QFL|LQF)/, 'Losers Round 1', 'lower'],
	[/^QF/, 'Quarterfinals', 'upper'],
	[/^(?:R16L|LR16|L16)/, 'Losers Round of 16', 'lower'],
	[/^(?:R16|RO16|T\d+RO16)/, 'Round of 16', 'upper'],
	[/^(?:R32L|LR32|L32)/, 'Losers Round of 32', 'lower'],
	[/^(?:R32|RO32|T\d+R1)/, 'Round of 32', 'upper'],
	[/^(?:PO|PLAYOFF)/, 'Play-Off', 'upper']
];

function inferBracketFromHeading(
	heading: string,
	id: string,
	noUpper: string,
	isLoserMarker: boolean
): { round: string; bracket: TournamentMatch['bracket'] } {
	const baseRound = formatRoundTitle(heading);
	if (/cross\s*bracket/i.test(heading)) {
		return { round: 'Cross Bracket Finals', bracket: 'lower' };
	}
	if (isLoserMarker || /lower|loser/i.test(heading)) {
		const subRound = inferLosersSubRound(id, noUpper, baseRound);
		if (subRound) return { round: subRound, bracket: 'lower' };
		const loserRound =
			baseRound === 'Grand Finals'
				? 'Losers Finals'
				: baseRound.startsWith('Losers')
					? baseRound
					: `Losers ${baseRound}`;
		return { round: loserRound, bracket: 'lower' };
	}
	if (baseRound === 'Grand Finals') return { round: 'Grand Finals', bracket: 'grand_finals' };
	if (/group/i.test(heading)) return { round: baseRound, bracket: 'group' };
	return { round: baseRound, bracket: 'upper' };
}

export function inferBracketAndRound(
	matchId?: string,
	sectionHeading?: string,
	noText?: string
): { round: string; bracket: TournamentMatch['bracket'] } {
	const id = (matchId ?? '').trim().toUpperCase();
	const heading = (sectionHeading ?? '').trim();
	const noUpper = (noText ?? '').trim().toUpperCase();
	const isLoserMarker =
		/^L[-\s.]*\d+/i.test(noUpper) ||
		/\(L\.?\d/i.test(noUpper) ||
		/^(GF-?L|CBF|GF-AN|F-?L\d*|FL-|SF-?L|SFL-|QF-?L|QFL-|LR\d|LQF|LSF|R16-?L|R32-?L|T\d+(GFL|FL|SFL|QFL))/.test(
			id
		);

	if (heading) return inferBracketFromHeading(heading, id, noUpper, isLoserMarker);

	const subRound = inferLosersSubRound(id, noUpper);
	if (subRound) return { round: subRound, bracket: 'lower' };

	for (const [pattern, round, bracket] of MATCH_ID_BRACKET_RULES) {
		if (pattern.test(id)) return { round, bracket };
	}
	return { round: 'Tournament Match', bracket: 'upper' };
}

interface QualifiersHeaderLayout {
	headerRow: number;
	rankCol: number;
	nameCol: number;
	totalCol: number;
	zSumCol: number;
	slotCols: Array<{ slot: string; col: number }>;
}

function detectQualifiersHeader(grid: Grid): QualifiersHeaderLayout | null {
	for (let r = 0; r < Math.min(grid.length, 15); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const rIdx = lower.findIndex((c) => c === '#' || c === 'rank' || c === 'seed');
		const nIdx = lower.findIndex(
			(c) =>
				c.includes('player name') ||
				c === 'players' ||
				c === 'player' ||
				c === 'team' ||
				c === 'team name'
		);
		if (nIdx === -1 || (rIdx === -1 && !lower.some((c) => c === 'total' || c === 'time slot'))) {
			continue;
		}

		const slotCols: Array<{ slot: string; col: number }> = [];
		const seenCols = new Set<number>();
		for (const checkRow of [r - 2, r - 1, r]) {
			if (checkRow < 0) continue;
			grid[checkRow].forEach((cell, col) => {
				const token = cell.text.trim().toUpperCase();
				if (!seenCols.has(col) && SLOT_REGEX.test(token)) {
					seenCols.add(col);
					slotCols.push({ slot: token, col });
				}
			});
		}

		return {
			headerRow: r,
			rankCol: rIdx,
			nameCol: nIdx,
			totalCol: lower.findIndex((c) => c.includes('total') || c === 'avg'),
			zSumCol: lower.findIndex((c) => c.includes('z-sum') || c.includes('zsum')),
			slotCols
		};
	}
	return null;
}

function parseQualifierMapScores(
	row: Grid[number],
	slotCols: Array<{ slot: string; col: number }>
): Record<string, { rank?: number; score?: number }> {
	const mapScores: Record<string, { rank?: number; score?: number }> = {};
	for (const { slot, col } of slotCols) {
		const cellA = (row[col]?.text ?? '').trim();
		const cellB = (row[col + 1]?.text ?? '').trim();
		const slotRank = cellA.startsWith('#')
			? Number(cellA.replace(/[^\d]/g, '')) || undefined
			: undefined;
		const scoreRaw = cellA.startsWith('#') ? cellB : cellA;
		const slotScore = Number(scoreRaw.replace(/[^\d]/g, '')) || undefined;
		if (slotRank !== undefined || slotScore !== undefined) {
			mapScores[slot] = {
				...(slotRank !== undefined ? { rank: slotRank } : {}),
				...(slotScore !== undefined ? { score: slotScore } : {})
			};
		}
	}
	return mapScores;
}

export function parseQualifiersGrid(grid: Grid): TournamentQualifierEntry[] {
	const layout = detectQualifiersHeader(grid);
	if (!layout) return [];

	const entries: TournamentQualifierEntry[] = [];
	let currentGroup: string | undefined;

	for (let r = layout.headerRow + 1; r < grid.length; r++) {
		const row = grid[r];
		const maybeGroup = (row[0]?.text ?? '').trim();
		if (maybeGroup && /^(RO\d+|PLAYOFF|TOP\s*\d+|DNQ|ELIMINATED)/i.test(maybeGroup)) {
			currentGroup = maybeGroup;
		}

		const username = (row[layout.nameCol]?.text ?? '').trim();
		if (!username || /^(player|players|team|avg|average|note)$/i.test(username)) continue;

		const rawRank =
			layout.rankCol >= 0 ? (row[layout.rankCol]?.text ?? '').replace(/[^\d]/g, '') : '';
		const rank = rawRank ? Number(rawRank) : entries.length + 1;
		const rawTotal =
			layout.totalCol >= 0
				? Number((row[layout.totalCol]?.text ?? '').replace(/[^\d.]/g, ''))
				: Number.NaN;
		const rawZSum =
			layout.zSumCol >= 0
				? Number((row[layout.zSumCol]?.text ?? '').replace(/[^\d.-]/g, ''))
				: Number.NaN;
		const mapScores = parseQualifierMapScores(row, layout.slotCols);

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

interface StandingsHeaderLayout {
	headerRow: number;
	seedCol: number;
	teamCol: number;
	nameCol: number;
	uidCol: number;
	rankCol: number;
	resultCol: number;
	countryCol: number;
}

function detectStandingsHeader(grid: Grid): StandingsHeaderLayout | null {
	for (let r = 0; r < Math.min(grid.length, 15); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const nIdx = lower.findIndex((c) =>
			['player name', 'team member', 'player', 'username'].some((k) => c === k || c.includes(k))
		);
		const uIdx = lower.findIndex((c) => c === 'uid' || c === 'user id' || c === 'id');
		const resIdx = lower.findIndex((c) =>
			['result', 'placement', 'placing', 'final result'].some((k) => c === k || c.includes(k))
		);
		if (nIdx === -1 || (uIdx === -1 && resIdx === -1)) continue;

		return {
			headerRow: r,
			seedCol: lower.findIndex((c) => c === 'seed' || c === 'seed num' || c.includes('seed')),
			teamCol: lower.findIndex((c) => c === 'team' || c === 'team name' || c === 'squad'),
			nameCol: nIdx,
			uidCol: uIdx,
			rankCol: lower.findIndex((c) => c === 'rank' || c === 'global rank' || c === 'rank*'),
			resultCol: resIdx,
			countryCol: lower.findIndex((c) => c.includes('country') || c === 'region')
		};
	}
	return null;
}

function parseStandingsRowFields(row: Grid[number], layout: StandingsHeaderLayout) {
	const rawName = (row[layout.nameCol]?.text ?? '').trim();
	const rawUid = layout.uidCol >= 0 ? (row[layout.uidCol]?.text ?? '').replace(/[^\d]/g, '') : '';
	const uid = rawUid ? Number(rawUid) : undefined;
	const rawSeed = layout.seedCol >= 0 ? (row[layout.seedCol]?.text ?? '').trim() : '';
	const rawTeam = layout.teamCol >= 0 ? (row[layout.teamCol]?.text ?? '').trim() : '';
	const rawRes = layout.resultCol >= 0 ? (row[layout.resultCol]?.text ?? '').trim() : '';
	const rawRank =
		layout.rankCol >= 0 ? (row[layout.rankCol]?.text ?? '').replace(/[^\d]/g, '') : '';
	const rank = rawRank ? Number(rawRank) : undefined;
	const rawCountry =
		layout.countryCol >= 0
			? (row[layout.countryCol]?.text ?? '').trim() ||
				(row[layout.countryCol + 1]?.text ?? '').trim()
			: '';
	const { country, countryCode } = normalizeCountry(rawCountry);

	return {
		rawName,
		uid,
		rawSeed,
		rawTeam,
		rawRes,
		country,
		countryCode,
		player: {
			...(uid && uid > 0 ? { uid } : {}),
			username: rawName,
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			...(rank && rank > 0 ? { rank } : {})
		}
	};
}

export function parseTeamStandingsGrid(grid: Grid, isTeam = true): TournamentStanding[] {
	const layout = detectStandingsHeader(grid);
	if (!layout) return [];

	const standings: TournamentStanding[] = [];
	const seenPlayers = new Set<string>();
	let lastTeam: TournamentStanding | null = null;

	for (let r = layout.headerRow + 1; r < grid.length; r++) {
		const fields = parseStandingsRowFields(grid[r], layout);
		if (
			!fields.rawName ||
			/^(player\s*name|team\s*member|result\s*legend|not\s*participated|advanced)$/i.test(
				fields.rawName
			)
		) {
			continue;
		}

		const playerKey = fields.uid ? `uid:${fields.uid}` : `name:${fields.rawName.toLowerCase()}`;
		if (seenPlayers.has(playerKey)) continue;
		seenPlayers.add(playerKey);

		const isNumericTeamCell = /^\d+$/.test(fields.rawTeam);
		const isContinuation =
			isTeam &&
			lastTeam !== null &&
			lastTeam.players.length < 2 &&
			!fields.rawSeed &&
			(!fields.rawTeam || isNumericTeamCell);

		if (isContinuation && lastTeam) {
			lastTeam.players.push(fields.player);
			if (
				fields.rawRes &&
				(lastTeam.placement === 'Participant' ||
					placementToRank(fields.rawRes) < (lastTeam.placementRank ?? 900))
			) {
				const better = normalizePlacement(fields.rawRes);
				lastTeam.placement = better;
				lastTeam.placementRank = placementToRank(better);
			}
			continue;
		}

		const teamName = fields.rawTeam && !isNumericTeamCell ? fields.rawTeam : undefined;
		const placement = fields.rawRes ? normalizePlacement(fields.rawRes) : 'Participant';
		const entry: TournamentStanding = {
			placement,
			placementRank: fields.rawRes ? placementToRank(placement) : 100,
			...(fields.rawSeed ? { seed: fields.rawSeed } : {}),
			...(teamName ? { teamName } : {}),
			...(fields.country ? { country: fields.country } : {}),
			...(fields.countryCode ? { countryCode: fields.countryCode } : {}),
			players: [fields.player]
		};

		standings.push(entry);
		lastTeam = isTeam && teamName ? entry : null;
	}

	return standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));
}

interface ScheduleCols {
	no: number;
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
}

function cleanOptionalText(s?: string): string | undefined {
	const t = s?.trim();
	if (!t || /^(n\/a|none|-|tba)$/i.test(t)) return undefined;
	return t;
}

function detectScheduleHeaderCols(lower: string[]): ScheduleCols | null {
	const t1 = lower.findIndex((c) => c === 'team 1' || c === 'player 1');
	const res = lower.findIndex((c) => c === 'result' || c === 'score');
	const t2 = lower.findIndex((c) => c === 'team 2' || c === 'player 2');
	if (t1 === -1 || res === -1 || t2 === -1) return null;

	return {
		no: lower.findIndex((c) => c === 'no.' || c === 'number'),
		id: lower.findIndex((c) => c === 'match id'),
		room: lower.findIndex((c) => c === 'room id'),
		time: lower.findIndex((c) => c.includes('time')),
		t1,
		res,
		t2,
		ref: lower.findIndex((c) => c === 'referee'),
		streamer: lower.findIndex((c) => c === 'streamer'),
		comm: lower.findIndex((c) => c.startsWith('commentator')),
		vod: lower.findIndex((c) => c.includes('stream link') || c === 'vod')
	};
}

function parseScheduleScorePair(
	s0: string,
	s1: string,
	s2: string
): { scoreA: number; scoreB: number } | null {
	if (/^\d+$/.test(s0) && /^vs\.?|-$/i.test(s1) && /^\d+$/.test(s2)) {
		return { scoreA: Number(s0), scoreB: Number(s2) };
	}
	if (/^\d+$/.test(s0) && /^\d+$/.test(s1)) {
		return { scoreA: Number(s0), scoreB: Number(s1) };
	}
	if (/^\d+$/.test(s0) && /^(ff|dq)$/i.test(s2)) {
		return { scoreA: Number(s0) || 1, scoreB: 0 };
	}
	if (/^(ff|dq)$/i.test(s0) && /^\d+$/.test(s2)) {
		return { scoreA: 0, scoreB: Number(s2) || 1 };
	}
	return null;
}

function allocateUniqueMatchId(baseId: string, usedIds: Set<string>): string {
	let matchId = baseId;
	if (usedIds.has(matchId)) {
		let seq = 2;
		while (usedIds.has(`${matchId}-${seq}`)) seq++;
		matchId = `${matchId}-${seq}`;
	}
	usedIds.add(matchId);
	return matchId;
}

function findRowUnixTimestamp(row: Grid[number], startCol: number): number | undefined {
	if (startCol < 0) return undefined;
	for (const cell of row.slice(startCol + 1)) {
		const n = Number(cell.text.trim());
		if (Number.isInteger(n) && n > 1_500_000_000 && n < 2_500_000_000) return n;
	}
	return undefined;
}

function parseScheduleMatchRow(
	row: Grid[number],
	cols: ScheduleCols,
	currentHeading: string,
	usedIds: Set<string>,
	nextIndex: number
): TournamentMatch | null {
	const teamA = (row[cols.t1]?.text ?? '').trim();
	const teamB = (row[cols.t2]?.text ?? '').trim();
	if (!teamA || !teamB || /^(team|player)\s*[12]$/i.test(teamA)) return null;

	const s0 = (row[cols.res]?.text ?? '').trim();
	const s1 = (row[cols.res + 1]?.text ?? '').trim();
	const s2 = (row[cols.res + 2]?.text ?? '').trim();
	const scores = parseScheduleScorePair(s0, s1, s2);
	if (!scores) return null;

	const noText = cols.no >= 0 ? (row[cols.no]?.text ?? '').trim() : undefined;
	const explicitId = cols.id >= 0 ? cleanOptionalText(row[cols.id]?.text) : undefined;
	const info = inferBracketAndRound(explicitId, currentHeading, noText);
	const roundSlug = (info.round ?? 'M')
		.replace(/[^A-Z0-9]/gi, '')
		.slice(0, 4)
		.toUpperCase();
	const matchId = allocateUniqueMatchId(
		explicitId ?? (noText ? `${roundSlug}-${noText}` : `${roundSlug}-${nextIndex}`),
		usedIds
	);

	const timestamp = findRowUnixTimestamp(row, cols.vod);
	const vodHref = cols.vod >= 0 ? row[cols.vod]?.href : undefined;
	const vodUrl = vodHref && /^https?:\/\//i.test(vodHref) ? vodHref : undefined;
	const roomHref = cols.room >= 0 ? row[cols.room]?.href : undefined;
	const mpLink = roomHref && /^https?:\/\//i.test(roomHref) ? roomHref : undefined;
	const roomId = cols.room >= 0 ? cleanOptionalText(row[cols.room]?.text) : undefined;
	const date = cols.time >= 0 ? cleanOptionalText(row[cols.time]?.text) : undefined;
	const referee = cols.ref >= 0 ? cleanOptionalText(row[cols.ref]?.text) : undefined;
	const streamer = cols.streamer >= 0 ? cleanOptionalText(row[cols.streamer]?.text) : undefined;
	const commentator = cols.comm >= 0 ? cleanOptionalText(row[cols.comm]?.text) : undefined;
	const resultType = inferMatchResultType({
		scoreA: scores.scoreA,
		scoreB: scores.scoreB,
		mapsCount: 0,
		rawTexts: [s0, s1, s2, date, roomId, referee]
	});

	return {
		id: matchId,
		round: info.round,
		bracket: info.bracket,
		...(roomId ? { roomId } : {}),
		...(date ? { date } : {}),
		...(timestamp ? { timestamp } : {}),
		teamA,
		teamB,
		scoreA: scores.scoreA,
		scoreB: scores.scoreB,
		...(referee ? { referee } : {}),
		...(streamer ? { streamer } : {}),
		...(commentator ? { commentator } : {}),
		...(vodUrl ? { vodUrl } : {}),
		...(mpLink ? { mpLink } : {}),
		...(resultType ? { resultType } : {})
	};
}

export function parseMultiSectionScheduleMatches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	const usedIds = new Set<string>();
	let currentHeading = '';
	let cols: ScheduleCols | null = null;

	for (const row of grid) {
		const lower = row.map((c) => c.text.toLowerCase().trim());

		const heading = matchHeadingInRow(row.slice(0, 5).map((c) => c.text));
		if (heading && !lower.some((c) => c === 'team 1' || c === 'player 1')) {
			currentHeading = row.find((c) => c.text.trim())?.text.trim() ?? heading;
			if (!cols || !row[cols.t1]?.text.trim() || !row[cols.t2]?.text.trim()) continue;
		}

		const detectedCols = detectScheduleHeaderCols(lower);
		if (detectedCols) {
			cols = detectedCols;
			continue;
		}
		if (!cols) continue;

		const match = parseScheduleMatchRow(row, cols, currentHeading, usedIds, matches.length + 1);
		if (match) matches.push(match);
	}

	return matches;
}

interface StackedCols {
	match: number;
	team: number;
	player: number;
	ref: number;
	time: number;
	mapStart: number;
	mapStep: number;
	ban: number;
	result: number;
}

interface StackedSectionState {
	currentSection: string;
	isLosersSubSection: boolean;
	justSawLosersLabel: boolean;
	isCrossBracket: boolean;
	seenHeaderInSection: boolean;
	losersSubCount: number;
}

function cleanStackedScore(s?: string): number | undefined {
	const raw = (s ?? '').replace(/,/g, '').trim();
	if (!raw) return undefined;
	if (/^failed$/i.test(raw)) return 0;
	return /^\d+$/.test(raw) ? Number(raw) : undefined;
}

function updateStackedSectionState(
	row: Grid[number],
	lower: string[],
	state: StackedSectionState
): boolean {
	const earlyCells = row.slice(0, 4).map((c) => c.text.trim());
	const hasTableHeader = lower.some((c) => c === 'match' || c === 'result' || c === 'final result');

	if (
		earlyCells.some((c) => /^(losers?'?s?\s*bracket|finals?\s*losers?\s*bracket)$/i.test(c)) &&
		!hasTableHeader
	) {
		state.isLosersSubSection = true;
		state.justSawLosersLabel = true;
		state.isCrossBracket = false;
		if (state.seenHeaderInSection) {
			state.losersSubCount++;
			state.seenHeaderInSection = false;
		}
		return true;
	}
	if (earlyCells.some((c) => /^cross\s*bracket$/i.test(c))) {
		Object.assign(state, {
			currentSection: 'Cross Bracket Finals',
			isLosersSubSection: true,
			justSawLosersLabel: true,
			isCrossBracket: true,
			seenHeaderInSection: false,
			losersSubCount: 0
		});
		return true;
	}
	if (earlyCells.some((c) => /^winners?\s*bracket$/i.test(c))) {
		Object.assign(state, {
			isLosersSubSection: false,
			justSawLosersLabel: false,
			isCrossBracket: false,
			seenHeaderInSection: false,
			losersSubCount: 0
		});
		return true;
	}
	if (earlyCells.some((c) => /^bracket\s*reset$/i.test(c))) {
		Object.assign(state, {
			currentSection: 'Grand Finals',
			isLosersSubSection: false,
			justSawLosersLabel: false,
			isCrossBracket: false,
			seenHeaderInSection: false,
			losersSubCount: 0
		});
		return true;
	}

	const firstNonEmpty = earlyCells.find(Boolean) ?? '';
	if (
		state.justSawLosersLabel &&
		firstNonEmpty &&
		!hasTableHeader &&
		/^(round\s*\d+|finals?|semifinals?|quarterfinals?)$/i.test(firstNonEmpty)
	) {
		state.currentSection = state.isCrossBracket
			? 'Cross Bracket Finals'
			: `Losers ${firstNonEmpty}`;
		state.justSawLosersLabel = false;
		state.seenHeaderInSection = false;
		return true;
	}

	const heading = matchHeadingInRow(row.slice(0, 6).map((c) => c.text));
	if (heading && !hasTableHeader && !lower.includes('1st map')) {
		state.currentSection = row.find((c) => c.text.trim())?.text.trim() ?? heading;
		if (state.justSawLosersLabel || /loser/i.test(state.currentSection)) {
			if (state.isCrossBracket) state.currentSection = 'Cross Bracket Finals';
			state.isLosersSubSection = true;
		} else {
			state.isLosersSubSection = false;
			state.losersSubCount = 0;
		}
		state.justSawLosersLabel = false;
		state.isCrossBracket = false;
		state.seenHeaderInSection = false;
		return true;
	}

	return false;
}

function detectStackedHeaderCols(lower: string[], rowsPerSide: 1 | 2 | 4): StackedCols | null {
	const matchCol = lower.findIndex((c) => c === 'match');
	const resCol = lower.findIndex((c) => c === 'result' || c === 'final result');
	if (matchCol === -1 || resCol === -1) return null;

	const teamCol = lower.findIndex((c) => c === 'team' || c === 'team name');
	const foundPlayerCol = lower.findIndex((c) => c.includes('player'));
	const mapStart = lower.findIndex((c) => c === '1st map' || c === 'pick' || c === 'map 1');
	const mapSecond =
		mapStart >= 0
			? lower.findIndex((c, idx) => idx > mapStart && (c === '2nd map' || c === 'map 2'))
			: -1;
	const mapStep =
		mapStart >= 0 && mapSecond > mapStart ? mapSecond - mapStart : rowsPerSide > 1 ? 3 : 2;

	return {
		match: matchCol,
		team: teamCol,
		player: foundPlayerCol !== -1 || teamCol !== -1 ? foundPlayerCol : matchCol + 1,
		ref: lower.findIndex((c) => c === 'referee' || c === 'ref'),
		time: lower.findIndex((c) => c.includes('schedule') || c.includes('time')),
		mapStart: mapStart >= 0 ? mapStart : 4,
		mapStep,
		ban: lower.findIndex((c) => c === 'ban'),
		result: resCol
	};
}

function findStackedSideScore(rows: Grid, resultCol: number): number {
	for (const sr of rows) {
		for (let sc = resultCol; sc < Math.min(sr.length, resultCol + 3); sc++) {
			const val = (sr[sc]?.text ?? '').trim();
			if (/^\d+$/.test(val)) return Number(val);
		}
	}
	return Number.NaN;
}

function findSlotInSide(rows: Grid, col: number): string {
	for (const sr of rows) {
		const maybeSlot = (sr[col]?.text ?? '').trim();
		if (SLOT_REGEX.test(maybeSlot)) return maybeSlot.toUpperCase();
	}
	return '';
}

function extractStackedSidePlayerScores(
	rows: Grid,
	rowsPerSide: number,
	playerCol: number,
	col: number,
	step: number
): Array<{ username: string; score: number }> {
	if (rowsPerSide <= 1 || playerCol < 0) return [];
	const list = rows
		.map((sr) => ({
			username: (sr[playerCol]?.text ?? '').trim(),
			score: cleanStackedScore(sr[col + 1]?.text)
		}))
		.filter(
			(entry): entry is { username: string; score: number } =>
				Boolean(entry.username) && entry.score !== undefined
		);
	return step === 2 && rowsPerSide === 2 && list.length < 2 ? [] : list;
}

function extractStackedMaps(
	sideA: Grid,
	sideB: Grid,
	cols: StackedCols,
	rowsPerSide: number
): NonNullable<TournamentMatch['maps']> {
	const maps: NonNullable<TournamentMatch['maps']> = [];
	const endMapCol = cols.ban > cols.mapStart ? cols.ban : cols.result;
	const step = cols.mapStep;

	for (let c = cols.mapStart; c < endMapCol - 1; c += step) {
		const slotA = findSlotInSide(sideA, c);
		const slotB = slotA ? '' : findSlotInSide(sideB, c);
		const slot = slotA || slotB;
		const pickedBy =
			slot === 'TB' ? ('TB' as const) : slotA ? ('A' as const) : slotB ? ('B' as const) : undefined;
		const scoreCol = step === 3 ? c + 2 : c + 1;
		const valA = cleanStackedScore(sideA[0][scoreCol]?.text ?? sideA[0][c + 1]?.text);
		const valB = cleanStackedScore(sideB[0][scoreCol]?.text ?? sideB[0][c + 1]?.text);
		if (!slot && (valA === undefined || valB === undefined || (valA === 0 && valB === 0))) continue;

		const playerScoresA = extractStackedSidePlayerScores(sideA, rowsPerSide, cols.player, c, step);
		const playerScoresB = extractStackedSidePlayerScores(sideB, rowsPerSide, cols.player, c, step);
		maps.push({
			...(slot ? { slot } : {}),
			...(pickedBy ? { pickedBy } : {}),
			...(valA !== undefined ? { scoreA: valA } : {}),
			...(valB !== undefined ? { scoreB: valB } : {}),
			...(valA !== undefined && valB !== undefined && valA !== valB
				? { winner: valA > valB ? 'A' : 'B' }
				: {}),
			...(playerScoresA.length > 0 ? { playerScoresA } : {}),
			...(playerScoresB.length > 0 ? { playerScoresB } : {})
		});
	}

	return maps;
}

function extractStackedBans(rows: Grid, cols: StackedCols): string[] {
	if (cols.ban < 0) return [];
	const found: string[] = [];
	for (const sr of rows) {
		for (const cell of sr.slice(cols.ban, cols.result)) {
			const t = cell.text.trim().toUpperCase();
			if (SLOT_REGEX.test(t) && !found.includes(t)) found.push(t);
		}
	}
	return found;
}

function buildStackedMatch(
	block: Grid,
	matchIdRaw: string,
	cols: StackedCols,
	rowsPerSide: number,
	state: StackedSectionState,
	usedIds: Set<string>
): TournamentMatch | null {
	const sideA = block.slice(0, rowsPerSide);
	const sideB = block.slice(rowsPerSide, rowsPerSide * 2);
	const nameCol = cols.team >= 0 ? cols.team : cols.player;
	const teamA = (sideA[0][nameCol]?.text ?? '').trim();
	const teamB = (sideB[0][nameCol]?.text ?? '').trim();
	if (!teamA || !teamB) return null;

	const scoreA = findStackedSideScore(sideA, cols.result);
	const scoreB = findStackedSideScore(sideB, cols.result);
	if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) return null;

	const maps = extractStackedMaps(sideA, sideB, cols, rowsPerSide);
	const bansA = extractStackedBans(sideA, cols);
	const bansB = extractStackedBans(sideB, cols);
	const ref = cols.ref >= 0 ? (sideA[0][cols.ref]?.text ?? '').trim() || undefined : undefined;
	const date = cols.time >= 0 ? (sideA[0][cols.time]?.text ?? '').trim() || undefined : undefined;

	const sectionForInfer =
		state.isLosersSubSection && !/loser|cross\s*bracket/i.test(state.currentSection)
			? `Losers ${state.currentSection}${state.losersSubCount > 0 ? ` R${state.losersSubCount + 1}` : ''}`
			: state.currentSection;
	const info = inferBracketAndRound(undefined, sectionForInfer, matchIdRaw);
	const resultType = inferMatchResultType({
		scoreA,
		scoreB,
		mapsCount: maps.length,
		rawTexts: [date, ref, ...block.flat().map((c) => c.text)]
	});

	const basePrefix = state.currentSection
		.replace(/[^A-Z0-9]/gi, '')
		.slice(0, 4)
		.toUpperCase();
	const bracketPrefix = state.isLosersSubSection
		? state.losersSubCount > 0
			? `L${state.losersSubCount + 1}-`
			: 'L-'
		: '';
	const matchId = allocateUniqueMatchId(`${bracketPrefix}${basePrefix}-${matchIdRaw}`, usedIds);

	return {
		id: matchId,
		round: info.round,
		bracket: info.bracket,
		...(date ? { date } : {}),
		teamA,
		teamB,
		scoreA,
		scoreB,
		...(ref ? { referee: ref } : {}),
		...(bansA.length > 0 ? { bansA } : {}),
		...(bansB.length > 0 ? { bansB } : {}),
		...(maps.length > 0 ? { maps } : {}),
		...(resultType ? { resultType } : {})
	};
}

export function parseStackedMatchesGrid(
	grid: Grid,
	opts: { rowsPerSide: 1 | 2 | 4 }
): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	const rowsPerSide = opts.rowsPerSide;
	const usedIds = new Set<string>();
	const state: StackedSectionState = {
		currentSection: 'Tournament Match',
		isLosersSubSection: false,
		justSawLosersLabel: false,
		isCrossBracket: false,
		seenHeaderInSection: false,
		losersSubCount: 0
	};
	let cols: StackedCols | null = null;

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const lower = row.map((c) => c.text.toLowerCase().trim());

		if (updateStackedSectionState(row, lower, state)) continue;

		const detectedCols = detectStackedHeaderCols(lower, rowsPerSide);
		if (detectedCols) {
			if (state.isLosersSubSection && state.seenHeaderInSection) state.losersSubCount++;
			state.seenHeaderInSection = true;
			state.justSawLosersLabel = false;
			cols = detectedCols;
			continue;
		}
		if (!cols) continue;

		const matchIdRaw = (row[cols.match]?.text ?? '').trim();
		if (!/^\d+$/.test(matchIdRaw)) continue;

		const block = grid.slice(r, Math.min(grid.length, r + rowsPerSide * 2));
		if (block.length < rowsPerSide * 2) continue;

		const match = buildStackedMatch(block, matchIdRaw, cols, rowsPerSide, state, usedIds);
		if (match) {
			matches.push(match);
			r += rowsPerSide * 2 - 1;
		}
	}

	return matches;
}

const LOSER_ROUND_PLACEMENTS: Record<string, { placement: string; rank: number }> = {
	'3rd Place Match': { placement: '3rd', rank: 3 },
	'Losers Finals': { placement: '3rd', rank: 3 },
	Finals: { placement: '3rd', rank: 3 },
	'Losers Semifinals': { placement: '4th', rank: 4 },
	Semifinals: { placement: 'Top 4', rank: 4 },
	Quarterfinals: { placement: 'Top 8', rank: 8 },
	'Losers Quarterfinals': { placement: 'Top 8', rank: 8 },
	'Round of 16': { placement: 'Top 16', rank: 16 },
	'Losers Round of 16': { placement: 'Top 16', rank: 16 },
	'Round of 32': { placement: 'Top 32', rank: 32 },
	'Round 1': { placement: 'Top 32', rank: 32 }
};

export function derivePlacementsFromMatches(
	standings: TournamentStanding[],
	matches: TournamentMatch[]
): TournamentStanding[] {
	const rankMap = new Map<string, { placement: string; rank: number }>();
	const setBest = (name: string, placement: string, rank: number) => {
		const key = name.trim().toLowerCase();
		const prev = rankMap.get(key);
		if (!prev || rank < prev.rank) rankMap.set(key, { placement, rank });
	};

	const gf = matches.filter((m) => m.bracket === 'grand_finals' || m.round === 'Grand Finals');
	const finals = matches.filter((m) => m.round === 'Finals' && m.bracket !== 'lower');
	const topMatches = gf.length > 0 ? [gf[gf.length - 1]] : finals;

	for (const m of topMatches) {
		const winner = m.scoreA >= m.scoreB ? m.teamA : m.teamB;
		const loser = m.scoreA >= m.scoreB ? m.teamB : m.teamA;
		setBest(winner, '1st', 1);
		setBest(loser, '2nd', 2);
	}

	for (const m of matches) {
		const loserPlacement = LOSER_ROUND_PLACEMENTS[m.round];
		if (!loserPlacement) continue;
		const loser = m.scoreA >= m.scoreB ? m.teamB : m.teamA;
		setBest(loser, loserPlacement.placement, loserPlacement.rank);
	}

	return standings
		.map((s) => {
			const keys = [
				...(s.teamName ? [s.teamName.toLowerCase()] : []),
				...s.players.map((p) => p.username.toLowerCase())
			];
			const best = keys
				.map((k) => rankMap.get(k))
				.filter((c): c is { placement: string; rank: number } => Boolean(c))
				.sort((a, b) => a.rank - b.rank)[0];
			if (!best || (s.placementRank ?? 900) <= best.rank) return s;
			return { ...s, placement: best.placement, placementRank: best.rank };
		})
		.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));
}

export async function parseStandardTabsEdition(
	meta: ArchiveManifestEntry,
	opts: { isTeam: boolean; derivePlacements?: boolean }
) {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit?usp=sharing`;
	const tabs = await fetchSpreadsheetTabs(meta.sheetId);

	const infoTab = tabs.find((t) => /info/i.test(t.name)) ?? tabs[0];
	const participantTab = tabs.find((t) => /^participant/i.test(t.name));
	const mappoolTab = tabs.find((t) => /^mappool/i.test(t.name));
	const staffTab = tabs.find((t) => /referees|streamers|commentators/i.test(t.name));
	const scheduleTab =
		tabs.find((t) => /^match schedule$/i.test(t.name)) ??
		tabs.find((t) => /^schedule$/i.test(t.name));
	const indvQualsTab = tabs.find(
		(t) => /qualifiers? results? \(indv/i.test(t.name) || /individual/i.test(t.name)
	);
	const teamQualsTab = tabs.find((t) => /^qualifiers? results?$/i.test(t.name));
	const primaryQualsTab = indvQualsTab ?? teamQualsTab;

	const info = infoTab
		? parseInfoGrid(await fetchSheetGrid(meta.sheetId, infoTab.gid), sheetUrl)
		: { links: { sheet: sheetUrl }, rules: undefined, infoStaff: [] };

	let standings = participantTab
		? parseTeamStandingsGrid(await fetchSheetGrid(meta.sheetId, participantTab.gid), opts.isTeam)
		: [];

	if (meta.statusOverride === 'upcoming') {
		standings = standings.map((s) =>
			s.placement === 'Participant' ? { ...s, placement: 'Registered', placementRank: 900 } : s
		);
	}

	const pool = mappoolTab
		? parseMappoolGrid(await fetchSheetGrid(meta.sheetId, mappoolTab.gid))
		: { mappools: [], tiebreakerSetId: undefined };

	const tabStaff = staffTab ? parseStaffGrid(await fetchSheetGrid(meta.sheetId, staffTab.gid)) : [];
	const staff = mergeStaffGroups(tabStaff, info.infoStaff);

	const matches = scheduleTab
		? parseMultiSectionScheduleMatches(await fetchSheetGrid(meta.sheetId, scheduleTab.gid))
		: [];

	if (opts.derivePlacements) {
		standings = derivePlacementsFromMatches(standings, matches);
	}

	const qualifiers = primaryQualsTab
		? parseQualifiersGrid(await fetchSheetGrid(meta.sheetId, primaryQualsTab.gid))
		: [];
	const teamQualifiers =
		indvQualsTab && teamQualsTab && teamQualsTab.gid !== indvQualsTab.gid
			? parseQualifiersGrid(await fetchSheetGrid(meta.sheetId, teamQualsTab.gid))
			: [];

	return {
		links: info.links,
		rules: info.rules,
		standings,
		staff,
		mappools: pool.mappools,
		...(pool.tiebreakerSetId ? { tiebreakerSetId: pool.tiebreakerSetId } : {}),
		matches,
		qualifiers,
		...(teamQualifiers.length > 0 ? { teamQualifiers } : {})
	};
}
