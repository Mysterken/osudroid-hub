import type { Play } from '#lib/models/play.ts';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';

/**
 * Function to calculate raw PP
 * Formula: Total PP = p * 0.95^(n-1)
 */
function calculateRawPP(pp: number | null, index: number): number {
	if (!pp) return 0;
	return pp * Math.pow(0.95, index - 1);
}

/**
 * Extracts play details from a string.
 * Matches values for date, score, mods, combo, and accuracy.
 */
function convertStringIntoPlayDetails(text: string) {
	const dateMatch = text.match(/\d{4}-\d{2}-\d{2} ([\d:])+/);
	const scoreMatch = text.match(/(?<=score: )([\d,]+)/);
	const longModsMatch = text.match(/(?<=mod: )([\w., ]+)/);
	const comboMatch = text.match(/(?<=combo: )(\d+)/);
	const accuracyMatch = text.match(/(?<=accuracy: )([\d.]+)/);

	// Extract values, ensuring defaults in case of missing data
	const date = dateMatch ? dateMatch[0] : null;
	const score = scoreMatch ? parseInt(scoreMatch[0].replace(/,/g, ''), 10) : 0;
	const combo = comboMatch ? parseInt(comboMatch[0], 10) : 0;
	const accuracy = accuracyMatch ? parseFloat(accuracyMatch[0]) : 0.0;

	let mods: string[] = ['NM']; // Default to "NM" if no mods are found
	if (longModsMatch) {
		mods = longModsMatch[0]
			.split(', ')
			.filter(Boolean) // Remove empty values
			.map(convertLongModNameToAlias);
	}

	return {
		date,
		score,
		mods,
		combo,
		accuracy
	};
}

const modMapping: Record<string, string> = {
	Precise: 'PR',
	NoFail: 'NF',
	Easy: 'EZ',
	Hidden: 'HD',
	HardRock: 'HR',
	DoubleTime: 'DT',
	HalfTime: 'HT',
	NightCore: 'NC',
	Flashlight: 'FL',
	Relax: 'RX',
	Autopilot: 'AP',
	SpunOut: 'SO',
	Perfect: 'PF',
	SuddenDeath: 'SD'
};

/**
 * Converts long mod names to their alias.
 * Example: "NoFail" → "NF"
 */
function convertLongModNameToAlias(mod: string): string {
	if (mod === 'None') return 'NM';
	if (mod.startsWith('x')) return mod;

	return modMapping[mod] || mod;
}

/**
 * Converts mod alias to their long name.
 * Example: "NF" → "NoFail"
 */
function convertAliasToLongModName(alias: string): string {
	if (alias === 'NM') return 'None';
	if (alias === 'HF') return 'HalfTime';
	if (alias.startsWith('x')) return alias;

	const reverseMapping = Object.fromEntries(
		Object.entries(modMapping).map(([key, value]) => [value, key])
	);

	return reverseMapping[alias] || alias;
}

/**
 * Parses a beatmap filename into its metadata components.
 *
 * Extracts artist, title, mapper, and difficulty from a beatmap filename
 * by parsing its standardized format: "Artist - Title (Mapper) [Difficulty]".
 * Handles edge cases like underscores replacing spaces and .osu extensions.
 *
 * @param title - The beatmap filename to parse
 * @returns An object containing parsed metadata
 * @returns {string} songArtist - The artist/creator of the song
 * @returns {string} songTitle - The title of the song
 * @returns {string} mapper - The username of the beatmap creator
 * @returns {string} difficulty - The difficulty name/version of the beatmap
 *
 * @example
 * // Standard format
 * convertTitleToBeatmapMetadata("EGOIST - Ame, Kimi o Tsurete(Speed up ver.) (xAsuna) [Pedri]")
 * // Returns: { songArtist: "EGOIST", songTitle: "Ame, Kimi o Tsurete(Speed up ver.)", mapper: "xAsuna", difficulty: "Pedri" }
 *
 * @example
 * // With .osu extension
 * convertTitleToBeatmapMetadata("Artist - Song (Mapper) [Diff].osu")
 * // Returns: { songArtist: "Artist", songTitle: "Song", mapper: "Mapper", difficulty: "Diff" }
 */
export function convertTitleToBeatmapMetadata(title: string): {
	songArtist: string;
	songTitle: string;
	mapper: string;
	difficulty: string;
} {
	// Remove .osu file extension and trim whitespace
	let current = title.replace(/\.osu$/, '').trim();
	let songArtist = '';
	let mapper = '';
	let difficulty = '';

	// Extract difficulty from the rightmost bracket pair: [Difficulty]
	const diffMatch = current.match(/\[([^\]]*)][\s_]*$/);
	if (diffMatch?.index !== undefined) {
		difficulty = diffMatch[1];
		// Remove the difficulty part from current string
		current = current.substring(0, diffMatch.index).replace(/[\s_]+$/, '');
	}

	// Extract mapper from the rightmost parentheses: (Mapper)
	const mapperMatch = current.match(/\(([^)]*)\)[\s_]*$/);
	if (mapperMatch?.index !== undefined) {
		mapper = mapperMatch[1];
		// Remove the mapper part from current string
		current = current.substring(0, mapperMatch.index).replace(/[\s_]+$/, '');
	}

	// Extract artist and title by splitting on the separator: " - " or "_-_"
	const separatorMatch = current.match(/([\s_]+-[\s_]+)/);
	let songTitle: string;
	if (separatorMatch?.index !== undefined) {
		// Split on the separator found
		songArtist = current.substring(0, separatorMatch.index).trim();
		songTitle = current.substring(separatorMatch.index + separatorMatch[0].length).trim();

		// replace underscores with spaces in all fields (e.g., "Artist_-_Title")
		if (separatorMatch[0] === '_-_') {
			songArtist = songArtist.replace(/_/g, ' ');
			songTitle = songTitle.replace(/_/g, ' ');
			mapper = mapper.replace(/_/g, ' ');
			difficulty = difficulty.replace(/_/g, ' ');
		}
	} else {
		// No separator found; treat entire remaining string as title
		songTitle = current;
	}

	return { songArtist, songTitle, mapper, difficulty };
}

function formatLength(length?: number): string {
	if (!length) return '0:00';

	const minutes = Math.floor(length / 60);
	const seconds = length % 60;
	return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

/**
 * Calculates the official osu!droid total PP from an array of unique PP values.
 * Applies the osu!droid weight formula (`sum_{i=0..99} pp_i * 0.95^i`) with no Bonus PP.
 * @param uniquePPs An array containing the highest PP value per beatmap.
 */
function calculateTotalPP(uniquePPs: number[]): number {
	if (!uniquePPs || uniquePPs.length === 0) return 0;

	// Sort Strictly Descending and cap at top 100 unique beatmap plays
	const top100 = [...uniquePPs].sort((a, b) => b - a).slice(0, 100);

	// Calculate Weighted Sum (p * 0.95^(n-1))
	return top100.reduce((total, pp, index) => {
		return total + calculateRawPP(pp, index + 1);
	}, 0);
}

/**
 * Calculates the simulated performance points (PP) of a set of plays.
 * Matches the osu!droid top-100 weighted PP formula.
 * @param plays The array of Play models.
 */
function getSimulatedPerformancePoints(plays: Play[]): number {
	if (!plays || plays.length === 0) return 0;

	const uniquePlaysMap = new Map<string, number>();

	for (const play of plays) {
		if (!play.Hash || play.MapPP == null) continue;

		const mapId = play.Hash;
		const currentBest = uniquePlaysMap.get(mapId) || 0;

		if (play.MapPP > currentBest) {
			uniquePlaysMap.set(mapId, play.MapPP);
		}
	}

	return calculateTotalPP(Array.from(uniquePlaysMap.values()));
}

/**
 * Parses a mod array into a clean array of strings.
 * Example: [{ acronym: 'HD' }, { acronym: 'DT', settings: { rateMultiplier: 1.5 } }]
 * Returns: ['HD', 'DT', 'x1.5']
 */
export function parseModsArray(mods: BeatmapScore['mods'] | null | undefined): string[] {
	// score-search often sends `null`, which is unknown rather than "no mod"
	if (!Array.isArray(mods)) return [];
	if (mods.length === 0) return ['NM'];

	const parsedMods: string[] = [];
	const multiplierMods: string[] = [];

	for (const mod of mods) {
		parsedMods.push(mod.acronym);

		// Safely handle custom speed multipliers
		if (mod.settings && typeof mod.settings.rateMultiplier === 'number') {
			multiplierMods.push(`x${mod.settings.rateMultiplier}`);
		}
	}

	return [...parsedMods, ...multiplierMods];
}

/**
 * The mods of a play as a badge shows them: "HRHD", or nothing for a play without mods.
 * Replay version markers such as `RV6` are left out. Display only.
 */
function formatModsLabel(mods: string | Array<string | { acronym: string }> | undefined): string {
	const names = Array.isArray(mods)
		? mods.map((mod) => (typeof mod === 'string' ? mod : mod.acronym))
		: [mods ?? ''];
	const label = names.join('').replace(/RV\d+/g, '');
	return label.startsWith('NM') ? '' : label;
}

export interface ModStats {
	count: number;
	ppCount: number;
	totalPp: number;
	avgPp: number;
}

/** The usual osu! order. Mods not listed follow alphabetically, then `CS` next to its speed. */
const MOD_ORDER = ['EZ', 'NF', 'HD', 'HT', 'DT', 'NC', 'HR', 'SD', 'PF', 'FL'];

function modRank(mod: string): number {
	if (mod === 'CS') return MOD_ORDER.length + 1;
	const rank = MOD_ORDER.indexOf(mod);
	return rank === -1 ? MOD_ORDER.length : rank;
}

/**
 * One spelling for each mod set, so that the order upstream happens to send does not matter.
 * Replay version markers such as `RV6` are not mods. Speed values (`x1.3`) are kept.
 * Also reads the keys saved by earlier scans. Example: "NCRV6HDCSx1.2" → "HDNCCSx1.2"
 */
function normalizeModKey(key: string): string {
	const tokens: string[] = key.match(/RV\d+|None|NM|x\d+(?:\.\d+)?|[A-Z][A-Z0-9]/g) ?? [];
	const mods = tokens
		.filter((token) => !token.startsWith('x') && !/^(RV\d+|None|NM)$/.test(token))
		.sort((a, b) => modRank(a) - modRank(b) || a.localeCompare(b));
	const speeds = tokens.filter((token) => token.startsWith('x')).sort();
	return [...mods, ...speeds].join('') || 'NM';
}

/** Adds together the buckets that stand for the same mod set. */
function mergeModStats(buckets: Array<[string, ModStats]>): Record<string, ModStats> {
	const merged: Record<string, ModStats> = {};
	for (const [key, { count, ppCount, totalPp }] of buckets) {
		const bucket = (merged[normalizeModKey(key)] ??= {
			count: 0,
			ppCount: 0,
			totalPp: 0,
			avgPp: 0
		});
		bucket.count += count;
		bucket.ppCount += ppCount;
		bucket.totalPp += totalPp;
		bucket.avgPp = bucket.ppCount ? bucket.totalPp / bucket.ppCount : 0;
	}
	return merged;
}

/** Scans saved while upstream left mods out count only some of the plays, or none. */
function isPartialModBreakdown(
	mods: Record<string, ModStats>,
	playCount: number,
	topPlays: Parameters<typeof isUnknownModBreakdown>[1]
): boolean {
	if (playCount === 0) return false;
	if (isUnknownModBreakdown(mods, topPlays)) return true;
	return Object.values(mods).reduce((sum, { count }) => sum + count, 0) < playCount;
}

/**
 * Older saved analytics counted every row without mods as `NM`. If that is the only bucket while
 * the player's top plays do use mods, the breakdown says nothing.
 */
function isUnknownModBreakdown(
	mods: Record<string, unknown>,
	topPlays: Array<{ Mods?: Array<string | { acronym: string }> }>
): boolean {
	const keys = Object.keys(mods);
	if (keys.length === 0) return true;
	if (keys.length > 1 || keys[0] !== 'NM') return false;
	return topPlays.some((play) =>
		play.Mods?.some((mod) => {
			const name = typeof mod === 'string' ? mod : mod.acronym;
			return !['NM', 'None', 'RV6'].includes(name);
		})
	);
}

export const playUtils = {
	isUnknownModBreakdown,
	isPartialModBreakdown,
	normalizeModKey,
	mergeModStats,
	calculateRawPP,
	calculateTotalPP,
	convertStringIntoPlayDetails,
	convertLongModNameToAlias,
	convertAliasToLongModName,
	convertTitleToBeatmapMetadata,
	formatLength,
	getSimulatedPerformancePoints,
	parseModsArray,
	formatModsLabel
};
