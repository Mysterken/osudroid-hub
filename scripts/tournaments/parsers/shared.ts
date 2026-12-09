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
	if (upper === 'SF') return 6;
	if (upper === 'QF') return 8;
	if (upper === 'R16' || upper === 'RO16') return 16;
	if (upper === 'R32' || upper === 'RO32') return 32;
	if (upper === 'R64' || upper === 'RO64') return 64;
	if (upper === 'QLF' || upper === 'QUALIFIED' || upper === 'Q') return 48;
	if (upper === 'QL' || upper === 'QUALIFY' || upper === 'QUALIFIER' || upper === 'QUALIFIERS') {
		return 64;
	}
	if (upper === 'P' || upper === 'PARTICIPANT' || upper === 'REGISTERED') return 100;
	if (upper === 'ELIMINATED' || upper === 'UNQUALIFIED') return 128;
	if (upper === 'FF' || upper === 'DQ' || upper === 'DISQUALIFIED' || upper === 'UNREGISTERED') {
		return 500;
	}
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
		lengthBpm: -1,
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
		const texts = row.map((c) => c.text.trim());

		for (const cell of row) {
			if (isPackUrl(cell.href)) {
				ensureRound(currentRound);
				if (!roundPacks.has(currentRound)) roundPacks.set(currentRound, cell.href!);
			} else if (isPackUrl(cell.text)) {
				const urlMatch = cell.text.match(/https?:\/\/\S+/);
				if (urlMatch) {
					ensureRound(currentRound);
					if (!roundPacks.has(currentRound)) roundPacks.set(currentRound, urlMatch[0]);
				}
			}
		}

		const matchedHeading = matchHeadingInRow(texts);
		if (matchedHeading) {
			currentRound = formatRoundTitle(matchedHeading);
			modCounters = new Map<string, number>();
			currentModBucket = 'NM';
			ensureRound(currentRound);
			for (const cell of row) {
				if (isPackUrl(cell.href)) roundPacks.set(currentRound, cell.href!);
			}
			continue;
		}
		if (!matchedHeading && /tier\s*[12]\s*pool/i.test(texts.slice(0, 4).join(' '))) {
			const tierMatch = texts
				.slice(0, 4)
				.join(' ')
				.match(/tier\s*[12]/i);
			if (tierMatch) {
				currentRound = `Tryouts ${tierMatch[0].replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`;
				modCounters = new Map<string, number>();
				currentModBucket = 'NM';
				ensureRound(currentRound);
				continue;
			}
		}

		const lower = texts.map((t) => t.toLowerCase().trim());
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
				lengthBpm: lower.findIndex((c) => c.includes('length') && c.includes('bpm')),
				beatmapId: lower.findIndex((c) => c === 'beatmap id' || c === 'id'),
				mapper: lower.findIndex((c) => c === 'creator' || c === 'mapper'),
				nominator: lower.findIndex((c) => c === 'nominator')
			};
			continue;
		}

		// Track mod buckets for #06..#12 layouts ("NM", "NoMod", "(NM)", ...)
		const modCellText = texts[colIdx.slot] ?? '';
		if (/^NM$|no\s*mod|\(NM\)/i.test(modCellText)) currentModBucket = 'NM';
		else if (/^HD$|hidden|\(HD\)/i.test(modCellText)) currentModBucket = 'HD';
		else if (/^HR$|hard\s*rock|\(HR\)/i.test(modCellText)) currentModBucket = 'HR';
		else if (/^DT$|double\s*time|\(DT\)/i.test(modCellText)) currentModBucket = 'DT';
		else if (/^FM$|free\s*mod|\(FM\)/i.test(modCellText)) currentModBucket = 'FM';
		else if (/^TB$|tie\s*breaker|\(TB\)/i.test(modCellText)) currentModBucket = 'TB';
		else if (/^PR$/i.test(modCellText)) currentModBucket = 'PR';
		else if (/^EZ$/i.test(modCellText)) currentModBucket = 'EZ';

		let slot: string;
		const directSlotIdx = texts.findIndex((t, idx) => idx <= 4 && SLOT_REGEX.test(t));
		if (directSlotIdx !== -1) {
			const matchedToken = texts[directSlotIdx].toUpperCase();
			const nextToken = (texts[directSlotIdx + 1] ?? '').trim();
			if (/^(NM|HD|HR|DT|FM|TB|PR|EZ)$/i.test(matchedToken)) {
				currentModBucket = matchedToken;
				if (/^[0-9S]+$/i.test(nextToken) && colIdx.title !== directSlotIdx + 1) {
					slot = matchedToken === 'TB' ? 'TB' : `${matchedToken}${nextToken.toUpperCase()}`;
				} else if (colIdx.title === directSlotIdx + 1) {
					const nextNum = (modCounters.get(matchedToken) ?? 0) + 1;
					modCounters.set(matchedToken, nextNum);
					slot = matchedToken === 'TB' ? 'TB' : `${matchedToken}${nextNum}`;
				} else {
					slot = matchedToken;
				}
			} else {
				slot = matchedToken;
			}
		} else if (
			texts[colIdx.title] &&
			(texts[colIdx.title].includes(' - ') || Boolean(row[colIdx.title]?.href)) &&
			(/^\d+$/.test(texts[0] ?? '') ||
				(!modCellText &&
					(colIdx.title === colIdx.slot + 1 || /^[0-9S]+$/i.test(texts[colIdx.slot + 1] ?? ''))))
		) {
			const explicitNum =
				colIdx.title > colIdx.slot + 1 && /^[0-9S]+$/i.test(texts[colIdx.slot + 1] ?? '')
					? texts[colIdx.slot + 1].trim().toUpperCase()
					: undefined;
			const nextNum = (modCounters.get(currentModBucket) ?? 0) + 1;
			modCounters.set(currentModBucket, nextNum);
			slot = currentModBucket === 'TB' ? 'TB' : `${currentModBucket}${explicitNum ?? nextNum}`;
		} else {
			continue;
		}

		const titleCell = row[colIdx.title];
		const fallbackTitleCell = row
			.slice(Math.max(0, directSlotIdx) + 1, Math.max(0, directSlotIdx) + 7)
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

		let length = strAt(colIdx.length);
		let bpm = numAt(colIdx.bpm);
		if (colIdx.lengthBpm >= 0 && texts[colIdx.lengthBpm]) {
			const lb = texts[colIdx.lengthBpm];
			const lenMatch = lb.match(/(\d+(?::\d+|\s*s))/i);
			const bpmMatch = lb.match(/(\d+(?:\.\d+)?)\s*bpm/i);
			if (lenMatch && !length) length = lenMatch[1].trim();
			if (bpmMatch && !bpm) bpm = Number(bpmMatch[1]);
		}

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
			...(bpm !== undefined ? { bpm } : {}),
			...(length ? { length } : {}),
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

	const addStaffMembers = (roleName: string, rawVal: string) => {
		const cleanVal = rawVal.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '');
		const names = cleanVal
			.split(/[/,&]|\s+-\s+|\band\b/i)
			.map((n) => n.replace(/\(.*?\)/g, '').trim())
			.filter((n) => n && !/^(n\/a|none|-|tba)$/i.test(n) && n.length <= 36);
		if (names.length > 0) {
			const cleanRole = roleName.replace(/:$/, '').replace(/\s+/g, ' ').trim();
			if (!staffGroups.has(cleanRole)) staffGroups.set(cleanRole, new Map());
			for (const username of names) {
				staffGroups.get(cleanRole)!.set(username.toLowerCase(), { username });
			}
		}
	};

	for (const row of grid) {
		const nonEmpty = row
			.map((c, idx) => ({ idx, text: c.text.trim() }))
			.filter((c) => c.text.length > 0);
		const rowJoined = nonEmpty.map((c) => c.text).join(' ');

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

		// Side-table staff in ODDT-13 Info tab (`col >= 7`: Host / Map Pool Selector / Referee / Sponsor)
		const sideStaffLabel = nonEmpty.find(
			(c) =>
				c.idx >= 6 &&
				/^(host|co-?host|map\s*pool\s*selector|referee|streamer|commentator|sponsor|gfx)/i.test(
					c.text
				)
		);
		if (sideStaffLabel) {
			lastRightStaffRole = sideStaffLabel.text.split('/')[0].replace(/:$/, '').trim();
			const valText = nonEmpty
				.filter((c) => c.idx > sideStaffLabel.idx)
				.map((c) => c.text)
				.join(', ');
			if (valText) addStaffMembers(lastRightStaffRole, valText);
		} else if (
			lastRightStaffRole &&
			nonEmpty.some((c) => c.idx >= 9) &&
			!nonEmpty.some((c) => c.idx >= 6 && c.idx <= 8)
		) {
			// Continuation row (e.g., R7/R9 in ODDT-13 Info)
			const contText = nonEmpty
				.filter((c) => c.idx >= 9)
				.map((c) => c.text)
				.join(', ');
			if (contText && !/^(mapset|in-match|registration|\d+\/)/i.test(contText)) {
				addStaffMembers(lastRightStaffRole, contText);
			} else {
				lastRightStaffRole = '';
			}
		} else if (!nonEmpty.some((c) => c.idx >= 8)) {
			lastRightStaffRole = '';
		}

		const firstNonEmpty = nonEmpty[0];
		if (firstNonEmpty && /^staff(\s*team)?$/i.test(firstNonEmpty.text)) {
			inStaffSection = true;
			if (nonEmpty.length >= 3) {
				const roleLabel = nonEmpty[1].text.replace(/:$/, '').trim();
				const valueText = nonEmpty
					.slice(2)
					.map((c) => c.text)
					.join(' ');
				if (roleLabel && valueText) addStaffMembers(roleLabel, valueText);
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

		if (nonEmpty.length >= 2) {
			const label = nonEmpty[0].text.replace(/:$/, '').trim();
			const lowerLabel = label.toLowerCase();
			const value = nonEmpty
				.slice(1)
				.filter((c) => !sideStaffLabel || c.idx < sideStaffLabel.idx)
				.map((c) => c.text)
				.join(' / ');

			if (inStaffSection && value && value !== label && !/^https?:\/\//i.test(value)) {
				addStaffMembers(label, value);
				continue;
			}

			if (value && value !== label && !/^https?:\/\//i.test(value)) {
				if (lowerLabel === 'format' && !rules.format) {
					rules.format = value;
				} else if (lowerLabel === 'scoring' && !rules.scoring) {
					rules.scoring = value;
				} else if (lowerLabel === 'elimination' && !rules.elimination) {
					rules.elimination = value;
				} else if (
					(lowerLabel === 'win condition' || lowerLabel === 'best of') &&
					!rules.winCondition
				) {
					rules.winCondition = value;
				}
			}
		}
	}

	const hasRules = Object.values(rules).some(Boolean);
	const infoStaff = [...staffGroups.entries()].map(([role, map]) => ({
		role,
		grantsBadge: true,
		players: [...map.values()]
	}));

	return {
		links,
		rules: hasRules ? rules : undefined,
		infoStaff
	};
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

	if (heading) {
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
		if (baseRound === 'Grand Finals') {
			return { round: 'Grand Finals', bracket: 'grand_finals' };
		}
		if (/group/i.test(heading)) {
			return { round: baseRound, bracket: 'group' };
		}
		return { round: baseRound, bracket: 'upper' };
	}

	const subRound = inferLosersSubRound(id, noUpper);
	if (subRound) return { round: subRound, bracket: 'lower' };
	if (id.startsWith('GF')) return { round: 'Grand Finals', bracket: 'grand_finals' };
	if (id.startsWith('FL')) return { round: 'Losers Finals', bracket: 'lower' };
	if (id.startsWith('F-')) return { round: 'Finals', bracket: 'upper' };
	if (id.startsWith('SFL') || id.startsWith('LSF'))
		return { round: 'Losers Semifinals', bracket: 'lower' };
	if (id.startsWith('SF')) return { round: 'Semifinals', bracket: 'upper' };
	if (id.startsWith('QFL') || id.startsWith('LQF')) {
		return { round: 'Losers Round 1', bracket: 'lower' };
	}
	if (id.startsWith('QF')) return { round: 'Quarterfinals', bracket: 'upper' };
	if (/^(R16L|LR16|L16)/.test(id)) return { round: 'Losers Round of 16', bracket: 'lower' };
	if (/^(R16|RO16|T\d+RO16)/.test(id)) return { round: 'Round of 16', bracket: 'upper' };
	if (/^(R32L|LR32|L32)/.test(id)) return { round: 'Losers Round of 32', bracket: 'lower' };
	if (/^(R32|RO32|T\d+R1)/.test(id)) return { round: 'Round of 32', bracket: 'upper' };
	if (/^(PO|PLAYOFF)/.test(id)) return { round: 'Play-Off', bracket: 'upper' };

	return { round: 'Tournament Match', bracket: 'upper' };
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
			(c) =>
				c.includes('player name') ||
				c === 'players' ||
				c === 'player' ||
				c === 'team' ||
				c === 'team name'
		);
		if (nIdx !== -1 && (rIdx !== -1 || lower.some((c) => c === 'total' || c === 'time slot'))) {
			headerRow = r;
			rankCol = rIdx;
			nameCol = nIdx;
			totalCol = lower.findIndex((c) => c.includes('total') || c === 'avg');
			zSumCol = lower.findIndex((c) => c.includes('z-sum') || c.includes('zsum'));

			const seenCols = new Set<number>();
			for (const checkRow of [r - 2, r - 1, r]) {
				if (checkRow < 0) continue;
				grid[checkRow].forEach((cell, col) => {
					if (seenCols.has(col)) return;
					const token = cell.text.trim().toUpperCase();
					if (SLOT_REGEX.test(token)) {
						seenCols.add(col);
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
		if (!username || /^(player|players|team|avg|average|note)$/i.test(username)) continue;

		const rawRank = rankCol >= 0 ? (row[rankCol]?.text ?? '').replace(/[^\d]/g, '') : '';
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

export function parseTeamStandingsGrid(grid: Grid, isTeam = true): TournamentStanding[] {
	let headerRow = -1;
	let seedCol = -1;
	let teamCol = -1;
	let nameCol = -1;
	let uidCol = -1;
	let rankCol = -1;
	let resultCol = -1;
	let countryCol = -1;

	for (let r = 0; r < Math.min(grid.length, 15); r++) {
		const lower = grid[r].map((c) => c.text.toLowerCase().trim());
		const nIdx = lower.findIndex((c) =>
			['player name', 'team member', 'player', 'username'].some((k) => c === k || c.includes(k))
		);
		const uIdx = lower.findIndex((c) => c === 'uid' || c === 'user id' || c === 'id');
		const resIdx = lower.findIndex((c) =>
			['result', 'placement', 'placing', 'final result'].some((k) => c === k || c.includes(k))
		);
		if (nIdx !== -1 && (uIdx !== -1 || resIdx !== -1)) {
			headerRow = r;
			seedCol = lower.findIndex((c) => c === 'seed' || c === 'seed num' || c.includes('seed'));
			teamCol = lower.findIndex((c) => c === 'team' || c === 'team name' || c === 'squad');
			nameCol = nIdx;
			uidCol = uIdx;
			rankCol = lower.findIndex((c) => c === 'rank' || c === 'global rank' || c === 'rank*');
			resultCol = resIdx;
			countryCol = lower.findIndex((c) => c.includes('country') || c === 'region');
			break;
		}
	}

	if (headerRow === -1) return [];

	const standings: TournamentStanding[] = [];
	const seenPlayers = new Set<string>();
	let lastTeam: TournamentStanding | null = null;

	for (let r = headerRow + 1; r < grid.length; r++) {
		const row = grid[r];
		const rawName = (row[nameCol]?.text ?? '').trim();
		if (
			!rawName ||
			/^(player\s*name|team\s*member|result\s*legend|not\s*participated|advanced)$/i.test(rawName)
		) {
			continue;
		}

		const rawUid = uidCol >= 0 ? (row[uidCol]?.text ?? '').replace(/[^\d]/g, '') : '';
		const uid = rawUid ? Number(rawUid) : undefined;
		const playerKey = uid ? `uid:${uid}` : `name:${rawName.toLowerCase()}`;
		if (seenPlayers.has(playerKey)) continue;
		seenPlayers.add(playerKey);

		const rawSeed = seedCol >= 0 ? (row[seedCol]?.text ?? '').trim() : '';
		const rawTeam = teamCol >= 0 ? (row[teamCol]?.text ?? '').trim() : '';
		const rawRes = resultCol >= 0 ? (row[resultCol]?.text ?? '').trim() : '';
		const rawRank = rankCol >= 0 ? (row[rankCol]?.text ?? '').replace(/[^\d]/g, '') : '';
		const rank = rawRank ? Number(rawRank) : undefined;

		const rawCountry =
			countryCol >= 0
				? (row[countryCol]?.text ?? '').trim() || (row[countryCol + 1]?.text ?? '').trim()
				: '';
		const { country, countryCode } = normalizeCountry(rawCountry);

		const player = {
			...(uid && uid > 0 ? { uid } : {}),
			username: rawName,
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			...(rank && rank > 0 ? { rank } : {})
		};

		// Detect teammate continuation row in 2v2 sheets (#06, #08, #12, #14, #16, #18):
		// Seed & Team columns on row 1 are empty (or col[teamCol] holds a numeric team rank sum)
		const isNumericTeamCell = /^\d+$/.test(rawTeam);
		const isContinuation =
			isTeam &&
			lastTeam !== null &&
			lastTeam.players.length < 2 &&
			!rawSeed &&
			(!rawTeam || isNumericTeamCell);

		if (isContinuation && lastTeam) {
			lastTeam.players.push(player);
			if (
				rawRes &&
				(lastTeam.placement === 'Participant' ||
					placementToRank(rawRes) < (lastTeam.placementRank ?? 900))
			) {
				const better = normalizePlacement(rawRes);
				lastTeam.placement = better;
				lastTeam.placementRank = placementToRank(better);
			}
			continue;
		}

		const teamName = rawTeam && !isNumericTeamCell ? rawTeam : undefined;
		const placement = rawRes ? normalizePlacement(rawRes) : 'Participant';
		const placementRank = rawRes ? placementToRank(placement) : 100;

		const entry: TournamentStanding = {
			placement,
			placementRank,
			...(rawSeed ? { seed: rawSeed } : {}),
			...(teamName ? { teamName } : {}),
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			players: [player]
		};

		standings.push(entry);
		lastTeam = isTeam && teamName ? entry : null;
	}

	standings.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));
	return standings;
}

export function parseMultiSectionScheduleMatches(grid: Grid): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	const usedIds = new Set<string>();
	let currentHeading = '';
	let cols: {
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
	} | null = null;

	const cleanOpt = (s?: string) => {
		const t = s?.trim();
		if (!t || /^(n\/a|none|-|tba)$/i.test(t)) return undefined;
		return t;
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const lower = row.map((c) => c.text.toLowerCase().trim());

		const heading = matchHeadingInRow(row.slice(0, 5).map((c) => c.text));
		if (heading && !lower.some((c) => c === 'team 1' || c === 'player 1')) {
			currentHeading = row.find((c) => c.text.trim())?.text.trim() ?? heading;
			if (!cols || !row[cols.t1]?.text.trim() || !row[cols.t2]?.text.trim()) {
				continue;
			}
		}

		const t1Idx = lower.findIndex((c) => c === 'team 1' || c === 'player 1');
		const resIdx = lower.findIndex((c) => c === 'result' || c === 'score');
		const t2Idx = lower.findIndex((c) => c === 'team 2' || c === 'player 2');
		if (t1Idx !== -1 && resIdx !== -1 && t2Idx !== -1) {
			cols = {
				no: lower.findIndex((c) => c === 'no.' || c === 'number'),
				id: lower.findIndex((c) => c === 'match id'),
				room: lower.findIndex((c) => c === 'room id'),
				time: lower.findIndex((c) => c.includes('time')),
				t1: t1Idx,
				res: resIdx,
				t2: t2Idx,
				ref: lower.findIndex((c) => c === 'referee'),
				streamer: lower.findIndex((c) => c === 'streamer'),
				comm: lower.findIndex((c) => c.startsWith('commentator')),
				vod: lower.findIndex((c) => c.includes('stream link') || c === 'vod')
			};
			continue;
		}

		if (!cols) continue;

		// Skip column-0 round labels while reading team/player columns
		const teamA = (row[cols.t1]?.text ?? '').trim();
		const teamB = (row[cols.t2]?.text ?? '').trim();
		if (!teamA || !teamB || /^(team|player)\s*[12]$/i.test(teamA)) continue;

		const s0 = (row[cols.res]?.text ?? '').trim();
		const s1 = (row[cols.res + 1]?.text ?? '').trim();
		const s2 = (row[cols.res + 2]?.text ?? '').trim();

		let scoreA = Number.NaN;
		let scoreB = Number.NaN;
		if (/^\d+$/.test(s0) && /^vs\.?|-$/i.test(s1) && /^\d+$/.test(s2)) {
			scoreA = Number(s0);
			scoreB = Number(s2);
		} else if (/^\d+$/.test(s0) && /^\d+$/.test(s1)) {
			scoreA = Number(s0);
			scoreB = Number(s1);
		} else if (/^\d+$/.test(s0) && /^(ff|dq)$/i.test(s2)) {
			scoreA = Number(s0) || 1;
			scoreB = 0;
		} else if (/^(ff|dq)$/i.test(s0) && /^\d+$/.test(s2)) {
			scoreA = 0;
			scoreB = Number(s2) || 1;
		}
		if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) continue;

		const noText = cols.no >= 0 ? (row[cols.no]?.text ?? '').trim() : undefined;
		const explicitId = cols.id >= 0 ? cleanOpt(row[cols.id]?.text) : undefined;
		const info = inferBracketAndRound(explicitId, currentHeading, noText);
		const roundSlug = (info.round ?? 'M')
			.replace(/[^A-Z0-9]/gi, '')
			.slice(0, 4)
			.toUpperCase();
		const fallbackId = noText ? `${roundSlug}-${noText}` : `${roundSlug}-${matches.length + 1}`;
		let matchId = explicitId ?? fallbackId;
		if (usedIds.has(matchId)) {
			let seq = 2;
			while (usedIds.has(`${matchId}-${seq}`)) seq++;
			matchId = `${matchId}-${seq}`;
		}
		usedIds.add(matchId);

		let timestamp: number | undefined;
		if (cols.vod >= 0) {
			for (const cell of row.slice(cols.vod + 1)) {
				const n = Number(cell.text.trim());
				if (Number.isInteger(n) && n > 1_500_000_000 && n < 2_500_000_000) {
					timestamp = n;
					break;
				}
			}
		}

		const vodCell = cols.vod >= 0 ? row[cols.vod] : undefined;
		const vodUrl = vodCell?.href && /^https?:\/\//i.test(vodCell.href) ? vodCell.href : undefined;
		const roomCell = cols.room >= 0 ? row[cols.room] : undefined;
		const mpLink =
			roomCell?.href && /^https?:\/\//i.test(roomCell.href) ? roomCell.href : undefined;
		const resultType = inferMatchResultType({
			scoreA,
			scoreB,
			mapsCount: 0,
			rawTexts: [
				s0,
				s1,
				s2,
				cols.time >= 0 ? row[cols.time]?.text : undefined,
				cols.room >= 0 ? row[cols.room]?.text : undefined,
				cols.ref >= 0 ? row[cols.ref]?.text : undefined
			]
		});

		matches.push({
			id: matchId,
			round: info.round,
			bracket: info.bracket,
			...(cols.room >= 0 && cleanOpt(row[cols.room]?.text)
				? { roomId: cleanOpt(row[cols.room]?.text) }
				: {}),
			...(cols.time >= 0 && cleanOpt(row[cols.time]?.text)
				? { date: cleanOpt(row[cols.time]?.text) }
				: {}),
			...(timestamp ? { timestamp } : {}),
			teamA,
			teamB,
			scoreA,
			scoreB,
			...(cols.ref >= 0 && cleanOpt(row[cols.ref]?.text)
				? { referee: cleanOpt(row[cols.ref]?.text) }
				: {}),
			...(cols.streamer >= 0 && cleanOpt(row[cols.streamer]?.text)
				? { streamer: cleanOpt(row[cols.streamer]?.text) }
				: {}),
			...(cols.comm >= 0 && cleanOpt(row[cols.comm]?.text)
				? { commentator: cleanOpt(row[cols.comm]?.text) }
				: {}),
			...(vodUrl ? { vodUrl } : {}),
			...(mpLink ? { mpLink } : {}),
			...(resultType ? { resultType } : {})
		});
	}

	return matches;
}

export function parseStackedMatchesGrid(
	grid: Grid,
	opts: { rowsPerSide: 1 | 2 | 4 }
): TournamentMatch[] {
	const matches: TournamentMatch[] = [];
	const rowsPerSide = opts.rowsPerSide;
	let currentSection = 'Tournament Match';
	let isLosersSubSection = false;
	let justSawLosersLabel = false;
	let isCrossBracket = false;
	let seenHeaderInSection = false;
	let losersSubCount = 0;
	const usedIds = new Set<string>();
	let cols: {
		match: number;
		team: number;
		player: number;
		ref: number;
		time: number;
		mapStart: number;
		mapStep: number;
		ban: number;
		result: number;
	} | null = null;

	const cleanScore = (s?: string): number | undefined => {
		const raw = (s ?? '').replace(/,/g, '').trim();
		if (!raw) return undefined;
		if (/^failed$/i.test(raw)) return 0;
		if (/^\d+$/.test(raw)) return Number(raw);
		return undefined;
	};

	for (let r = 0; r < grid.length; r++) {
		const row = grid[r];
		const lower = row.map((c) => c.text.toLowerCase().trim());
		const earlyCells = row.slice(0, 4).map((c) => c.text.trim());

		if (
			earlyCells.some((c) => /^(losers?'?s?\s*bracket|finals?\s*losers?\s*bracket)$/i.test(c)) &&
			!lower.some((c) => c === 'match' || c === 'result' || c === 'final result')
		) {
			isLosersSubSection = true;
			justSawLosersLabel = true;
			isCrossBracket = false;
			if (seenHeaderInSection) {
				losersSubCount++;
				seenHeaderInSection = false;
			}
			continue;
		}
		if (earlyCells.some((c) => /^cross\s*bracket$/i.test(c))) {
			currentSection = 'Cross Bracket Finals';
			isLosersSubSection = true;
			justSawLosersLabel = true;
			isCrossBracket = true;
			seenHeaderInSection = false;
			losersSubCount = 0;
			continue;
		}
		if (earlyCells.some((c) => /^winners?\s*bracket$/i.test(c))) {
			isLosersSubSection = false;
			justSawLosersLabel = false;
			isCrossBracket = false;
			seenHeaderInSection = false;
			losersSubCount = 0;
			continue;
		}
		if (earlyCells.some((c) => /^bracket\s*reset$/i.test(c))) {
			currentSection = 'Grand Finals';
			isLosersSubSection = false;
			justSawLosersLabel = false;
			isCrossBracket = false;
			seenHeaderInSection = false;
			losersSubCount = 0;
			continue;
		}

		// Handle oddt-10 sub-round rows immediately following "Losers Bracket" or "Cross Bracket"
		const firstNonEmpty = earlyCells.find(Boolean) ?? '';
		if (
			justSawLosersLabel &&
			firstNonEmpty &&
			!lower.some((c) => c === 'match' || c === 'result' || c === 'final result') &&
			/^(round\s*\d+|finals?|semifinals?|quarterfinals?)$/i.test(firstNonEmpty)
		) {
			currentSection = isCrossBracket ? 'Cross Bracket Finals' : `Losers ${firstNonEmpty}`;
			justSawLosersLabel = false;
			seenHeaderInSection = false;
			continue;
		}

		const heading = matchHeadingInRow(row.slice(0, 6).map((c) => c.text));
		if (
			heading &&
			!lower.some((c) => c === 'match' || c === '1st map' || c === 'result' || c === 'final result')
		) {
			currentSection = row.find((c) => c.text.trim())?.text.trim() ?? heading;
			if (justSawLosersLabel || /loser/i.test(currentSection)) {
				if (isCrossBracket) {
					currentSection = 'Cross Bracket Finals';
				}
				isLosersSubSection = true;
			} else {
				isLosersSubSection = false;
				losersSubCount = 0;
			}
			justSawLosersLabel = false;
			isCrossBracket = false;
			seenHeaderInSection = false;
			continue;
		}

		const matchCol = lower.findIndex((c) => c === 'match');
		const resCol = lower.findIndex((c) => c === 'result' || c === 'final result');
		if (matchCol !== -1 && resCol !== -1) {
			if (isLosersSubSection && seenHeaderInSection) {
				losersSubCount++;
			}
			seenHeaderInSection = true;
			justSawLosersLabel = false;
			const teamCol = lower.findIndex((c) => c === 'team' || c === 'team name');
			const foundPlayerCol = lower.findIndex((c) => c.includes('player'));
			const playerCol = foundPlayerCol !== -1 || teamCol !== -1 ? foundPlayerCol : matchCol + 1;
			const mapStart = lower.findIndex((c) => c === '1st map' || c === 'pick' || c === 'map 1');
			const mapSecond =
				mapStart >= 0
					? lower.findIndex((c, idx) => idx > mapStart && (c === '2nd map' || c === 'map 2'))
					: -1;
			const mapStep =
				mapStart >= 0 && mapSecond > mapStart ? mapSecond - mapStart : rowsPerSide > 1 ? 3 : 2;
			cols = {
				match: matchCol,
				team: teamCol,
				player: playerCol,
				ref: lower.findIndex((c) => c === 'referee' || c === 'ref'),
				time: lower.findIndex((c) => c.includes('schedule') || c.includes('time')),
				mapStart: mapStart >= 0 ? mapStart : 4,
				mapStep,
				ban: lower.findIndex((c) => c === 'ban'),
				result: resCol
			};
			continue;
		}

		if (!cols) continue;

		// Match starts whenever Match number cell is numeric
		const matchIdRaw = (row[cols.match]?.text ?? '').trim();
		if (!/^\d+$/.test(matchIdRaw)) continue;

		const blockEnd = Math.min(grid.length, r + rowsPerSide * 2);
		const block = grid.slice(r, blockEnd);
		if (block.length < rowsPerSide * 2) continue;

		const sideA = block.slice(0, rowsPerSide);
		const sideB = block.slice(rowsPerSide, rowsPerSide * 2);

		const nameCol = cols.team >= 0 ? cols.team : cols.player;
		const teamA = (sideA[0][nameCol]?.text ?? '').trim();
		const teamB = (sideB[0][nameCol]?.text ?? '').trim();
		if (!teamA || !teamB) continue;

		// Scan for final score columns (Result col or col+1/col+2)
		const findSideScore = (rows: Grid) => {
			for (const sr of rows) {
				for (let sc = cols!.result; sc < Math.min(sr.length, cols!.result + 3); sc++) {
					const val = (sr[sc]?.text ?? '').trim();
					if (/^\d+$/.test(val)) return Number(val);
				}
			}
			return Number.NaN;
		};

		const scoreA = findSideScore(sideA);
		const scoreB = findSideScore(sideB);
		if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) continue;

		// Extract per-map picks & scores across cols.mapStart .. cols.ban
		const maps: NonNullable<TournamentMatch['maps']> = [];
		const endMapCol = cols.ban > cols.mapStart ? cols.ban : cols.result;
		const step = cols.mapStep;

		for (let c = cols.mapStart; c < endMapCol - 1; c += step) {
			let slot = '';
			let pickedSide: 'A' | 'B' | undefined;
			for (const sr of sideA) {
				const maybeSlot = (sr[c]?.text ?? '').trim();
				if (SLOT_REGEX.test(maybeSlot)) {
					slot = maybeSlot.toUpperCase();
					pickedSide = 'A';
					break;
				}
			}
			if (!slot) {
				for (const sr of sideB) {
					const maybeSlot = (sr[c]?.text ?? '').trim();
					if (SLOT_REGEX.test(maybeSlot)) {
						slot = maybeSlot.toUpperCase();
						pickedSide = 'B';
						break;
					}
				}
			}
			const pickedBy = slot === 'TB' ? ('TB' as const) : pickedSide;
			const scoreCol = step === 3 ? c + 2 : c + 1;
			const valA = cleanScore(sideA[0][scoreCol]?.text ?? sideA[0][c + 1]?.text);
			const valB = cleanScore(sideB[0][scoreCol]?.text ?? sideB[0][c + 1]?.text);

			const extractSidePlayerScores = (rows: Grid) => {
				if (rowsPerSide <= 1 || cols!.player < 0) return [];
				const list = rows
					.map((sr) => ({
						username: (sr[cols!.player]?.text ?? '').trim(),
						score: cleanScore(sr[c + 1]?.text)
					}))
					.filter(
						(entry): entry is { username: string; score: number } =>
							Boolean(entry.username) && entry.score !== undefined
					);
				// In 2-row team layouts with stride 2 where only row 0 holds a team-total cell, omit misleading 1-player scores.
				if (step === 2 && rowsPerSide === 2 && list.length < 2) return [];
				return list;
			};

			const playerScoresA = extractSidePlayerScores(sideA);
			const playerScoresB = extractSidePlayerScores(sideB);

			if (slot || (valA !== undefined && valB !== undefined && (valA > 0 || valB > 0))) {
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
		}

		const extractBans = (rows: Grid) => {
			if (cols!.ban < 0) return [];
			const found: string[] = [];
			for (const sr of rows) {
				for (const cell of sr.slice(cols!.ban, cols!.result)) {
					const t = cell.text.trim().toUpperCase();
					if (SLOT_REGEX.test(t) && !found.includes(t)) found.push(t);
				}
			}
			return found;
		};

		const bansA = extractBans(sideA);
		const bansB = extractBans(sideB);
		const ref = cols.ref >= 0 ? (sideA[0][cols.ref]?.text ?? '').trim() || undefined : undefined;
		const date = cols.time >= 0 ? (sideA[0][cols.time]?.text ?? '').trim() || undefined : undefined;
		const sectionForInfer =
			isLosersSubSection && !/loser|cross\s*bracket/i.test(currentSection)
				? `Losers ${currentSection}${losersSubCount > 0 ? ` R${losersSubCount + 1}` : ''}`
				: currentSection;
		const info = inferBracketAndRound(undefined, sectionForInfer, matchIdRaw);
		const resultType = inferMatchResultType({
			scoreA,
			scoreB,
			mapsCount: maps.length,
			rawTexts: [date, ref, ...block.flat().map((c) => c.text)]
		});

		const basePrefix = currentSection
			.replace(/[^A-Z0-9]/gi, '')
			.slice(0, 4)
			.toUpperCase();
		const bracketPrefix = isLosersSubSection
			? losersSubCount > 0
				? `L${losersSubCount + 1}-`
				: 'L-'
			: '';
		let matchId = `${bracketPrefix}${basePrefix}-${matchIdRaw}`;
		if (usedIds.has(matchId)) {
			let seq = 2;
			while (usedIds.has(`${matchId}-${seq}`)) seq++;
			matchId = `${matchId}-${seq}`;
		}
		usedIds.add(matchId);

		matches.push({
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
		});

		r += rowsPerSide * 2 - 1;
	}

	return matches;
}

export function derivePlacementsFromMatches(
	standings: TournamentStanding[],
	matches: TournamentMatch[]
): TournamentStanding[] {
	const rankMap = new Map<string, { placement: string; rank: number }>();
	const setBest = (name: string, placement: string, rank: number) => {
		const key = name.trim().toLowerCase();
		const prev = rankMap.get(key);
		if (!prev || rank < prev.rank) {
			rankMap.set(key, { placement, rank });
		}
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
		const loser = m.scoreA >= m.scoreB ? m.teamB : m.teamA;
		if (m.round === '3rd Place Match' || m.round === 'Losers Finals' || m.round === 'Finals') {
			setBest(loser, '3rd', 3);
		} else if (m.round === 'Losers Semifinals') {
			setBest(loser, '4th', 4);
		} else if (m.round === 'Semifinals') {
			setBest(loser, 'Top 4', 4);
		} else if (m.round === 'Quarterfinals' || m.round === 'Losers Quarterfinals') {
			setBest(loser, 'Top 8', 8);
		} else if (m.round === 'Round of 16' || m.round === 'Losers Round of 16') {
			setBest(loser, 'Top 16', 16);
		} else if (m.round === 'Round of 32' || m.round === 'Round 1') {
			setBest(loser, 'Top 32', 32);
		}
	}

	const updated = standings.map((s) => {
		const keys = [
			...(s.teamName ? [s.teamName.toLowerCase()] : []),
			...s.players.map((p) => p.username.toLowerCase())
		];
		let best: { placement: string; rank: number } | undefined;
		for (const k of keys) {
			const cand = rankMap.get(k);
			if (cand && (!best || cand.rank < best.rank)) best = cand;
		}
		if (!best) return s;
		const currentRank = s.placementRank ?? 900;
		if (currentRank <= best.rank) return s;
		return {
			...s,
			placement: best.placement,
			placementRank: best.rank
		};
	});

	updated.sort((a, b) => (a.placementRank ?? 999) - (b.placementRank ?? 999));
	return updated;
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
