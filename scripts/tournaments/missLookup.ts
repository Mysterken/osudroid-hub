/**
 * Finds match plays without a miss among the scores osu!droid still holds. Tournament maps were
 * edited, so each has its own hash: the hashes are read from players' histories, then one list
 * per map gives every player's best play on it. All replies are kept, so a rerun costs nothing.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Tournament } from '../../src/lib/models/tournament.ts';
import { toProof, type MatchRow, type Proof } from './misses.ts';

const SEARCH_URL = 'https://new.osudroid.moe/api2/frontend/score-search';
/** osu!droid allows 20 requests a minute. */
const SPACING_MS = 3_200;
const MAX_ERRORS = 5;
const PAGE_SIZE = 100;
const DAY = 86_400;
/** Scores above this are from before ScoreV2 and are the very numbers osu!droid stores. */
const OLD_SCORING = 1_300_000;

export interface StoredScore {
	uid: number;
	hash: string;
	filename: string;
	date: number;
	score: number;
	combo: number;
	accuracy: number;
	miss: number;
	mods?: { acronym: string }[] | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createSearch(cacheDir: string) {
	let lastRequest = 0;
	let errors = 0;
	const stats = { requests: 0, cached: 0 };

	async function request(url: string): Promise<StoredScore[]> {
		while (true) {
			await sleep(Math.max(0, lastRequest + SPACING_MS - Date.now()));
			lastRequest = Date.now();
			stats.requests++;
			const res = await fetch(url, {
				headers: { 'User-Agent': 'osudroid-hub-import' },
				signal: AbortSignal.timeout(40_000)
			}).catch(() => null);
			if (res?.ok) {
				errors = 0;
				return (await res.json()) as StoredScore[];
			}
			if (++errors >= MAX_ERRORS) throw new Error(`Stopping after ${errors} errors in a row`);
			await sleep((Number(res?.headers.get('retry-after')) || 60) * 1000);
		}
	}

	async function search(query: string): Promise<StoredScore[]> {
		const file = path.join(cacheDir, `${createHash('sha1').update(query).digest('hex')}.json`);
		if (fs.existsSync(file)) {
			stats.cached++;
			return JSON.parse(fs.readFileSync(file, 'utf-8')) as StoredScore[];
		}
		const rows = await request(`${SEARCH_URL}?${query}`);
		if (!Array.isArray(rows)) throw new Error(`Unexpected reply for ${query}`);
		fs.mkdirSync(cacheDir, { recursive: true });
		fs.writeFileSync(file, JSON.stringify(rows));
		return rows;
	}

	return { search, stats };
}

type Search = ReturnType<typeof createSearch>['search'];

const middleDate = (rows: StoredScore[]) =>
	rows.map((r) => r.date).sort((a, b) => a - b)[Math.floor(rows.length / 2)];

/** A player's scores around a period. Pages are oldest first, so the period is bisected to. */
async function historyBetween(
	search: Search,
	uid: number,
	from: number,
	to: number
): Promise<StoredScore[]> {
	const page = (n: number) => search(`uid=${uid}&order=sid&page=${n}`);
	const isBefore = async (n: number) => {
		const rows = await page(n);
		return rows.length === PAGE_SIZE && middleDate(rows) < from;
	};

	let low = -1;
	let high = 0;
	while (await isBefore(high)) [low, high] = [high, high * 2 || 4];
	while (high - low > 1) {
		const middle = Math.floor((low + high) / 2);
		if (await isBefore(middle)) low = middle;
		else high = middle;
	}

	const rows = high > 0 ? await page(high - 1) : [];
	for (let n = high; n < high + 6; n++) {
		const next = await page(n);
		rows.push(...next);
		if (next.length < PAGE_SIZE || middleDate(next) > to) break;
	}
	return rows.filter((r) => r.date >= from && r.date <= to);
}

async function mapScores(search: Search, hash: string): Promise<StoredScore[]> {
	const rows: StoredScore[] = [];
	for (let page = 0; page < 5; page++) {
		const next = await search(`hash=${encodeURIComponent(hash)}&order=score&page=${page}`);
		rows.push(...next);
		if (next.length < PAGE_SIZE) break;
	}
	return rows;
}

const flatten = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** "Artist - Title (Mapper) [Diff]" without the mapper and difficulty, as pack files name it. */
export const songOf = (poolTitle: string) =>
	flatten(poolTitle.replace(/\s*\([^()]*\)\s*(\[.*\])?\s*$/, '').replace(/\s*\[.*\]\s*$/, ''));

const isTournamentMap = (filename: string) => /tournament|oddt/i.test(filename);

/** The day of a match as unix time, from "20/6 - 14:30", "7:00 UTC 8/1" and the like. */
export function matchDay(date: string | undefined, startDate: string): number | undefined {
	const found = /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/.exec(date ?? '');
	if (!found) return undefined;
	const [, day, month, year] = found.map(Number);
	const start = new Date(startDate);
	// An edition can run over the new year
	const guessed = start.getUTCFullYear() + (month < start.getUTCMonth() ? 1 : 0);
	return Date.UTC(year || guessed, month - 1, day) / 1000;
}

interface Edition {
	tournament: Tournament;
	rows: MatchRow[];
	from: number;
	to: number;
	/** Song of each pool slot, by "round|slot". */
	songs: Map<string, string>;
}

function toEdition(tournament: Tournament, rows: MatchRow[]): Edition {
	const start = Date.parse(tournament.startDate) / 1000;
	const end = Date.parse(tournament.endDate ?? tournament.startDate) / 1000;
	const songs = new Map<string, string>();
	for (const pool of tournament.mappools ?? []) {
		for (const map of pool.maps) songs.set(`${pool.round}|${map.slot}`, songOf(map.title));
	}
	return { tournament, rows, songs, from: start - 3 * DAY, to: end + 8 * DAY };
}

/** Whether a stored score was set on the day its match was played. */
function inMatchWindow(edition: Edition, row: MatchRow, date: number): boolean {
	const day = matchDay(row.date, edition.tournament.startDate);
	if (day === undefined) return date >= edition.from && date <= edition.to;
	return date >= day - DAY && date < day + 2 * DAY;
}

interface Candidate {
	score: StoredScore;
	rows: MatchRow[];
	/** Whether the file is the song of the rows' pool slot. */
	sameSong: boolean;
}

/** The match rows a stored score could be: same player, same days, same song when it is known. */
function candidatesFor(edition: Edition, scores: StoredScore[]): Candidate[] {
	const byPlayer = Map.groupBy(edition.rows, (r) => r.uid);
	return scores.flatMap((score) => {
		const near = (byPlayer.get(score.uid) ?? []).filter((r) =>
			inMatchWindow(edition, r, score.date)
		);
		const file = flatten(score.filename);
		const sameSong = near.filter((r) => {
			const song = edition.songs.get(`${r.round}|${r.slot}`);
			return song && file.includes(song);
		});
		if (!near.length) return [];
		return [{ score, rows: sameSong.length ? sameSong : near, sameSong: sameSong.length > 0 }];
	});
}

/** The sheet's ScoreV2 for a stored play, before any mod multiplier. */
export const scoreV2 = (combo: number, maxCombo: number, accuracy: number) =>
	700_000 * Math.min(combo / maxCombo, 1) + 300_000 * accuracy ** 7;

const modsKey = (score: StoredScore) =>
	(score.mods ?? [])
		.map((m) => m.acronym)
		.filter((m) => !m.startsWith('RV'))
		.sort()
		.join('');

/**
 * The multipliers the sheet is seen to use on one map: none, or one that at least three players
 * agree on.
 */
export function multipliers(ratios: { uid: number; ratio: number }[]): number[] {
	const found: number[] = ratios.some((r) => Math.abs(r.ratio - 1) <= 0.005) ? [1] : [];
	for (const { ratio } of ratios) {
		const agreeing = ratios.filter((r) => Math.abs(r.ratio / ratio - 1) <= 0.0025);
		const isNew = found.every((m) => Math.abs(ratio / m - 1) > 0.01);
		if (isNew && new Set(agreeing.map((r) => r.uid)).size >= 3) found.push(ratio);
	}
	return found;
}

export interface Doubt {
	row: MatchRow;
	reason: string;
}

type Verdict = { proof: Proof } | { doubt: Doubt };

function judge(
	slug: string,
	{ score, rows, sameSong }: Candidate,
	maxCombo: number,
	known: number[]
): Verdict {
	const played = new Date(score.date * 1000).toISOString().slice(0, 10);
	const evidence = `map ${score.hash.slice(0, 8)}, played ${played}, stored score ${score.score}`;
	const predicted = scoreV2(score.combo, maxCombo, score.accuracy);
	// Among unrelated rows some ratio always agrees, so only a matching song vouches for one
	const usable = sameSong ? known : known.filter((m) => m === 1);
	const fits = (row: MatchRow) =>
		row.score > OLD_SCORING
			? row.score === score.score
			: usable.some((m) => Math.abs(row.score / (predicted * m) - 1) <= 0.01);

	const row = rows.find(fits);
	if (row) return { proof: toProof(slug, row, 0, 'lookup', evidence) };

	const comparable = rows[0].score > OLD_SCORING || usable.length > 0;
	const reason = comparable ? 'the sheet score does not fit' : 'the score cannot be compared';
	return { doubt: { row: rows[0], reason: `${reason} (${evidence})` } };
}

/** What one map's list proves. The map must be one that several match players played then. */
export function judgeMap(edition: Edition, scores: StoredScore[]) {
	const candidates = candidatesFor(edition, scores);
	const proofs: Proof[] = [];
	const doubts: Doubt[] = [];
	if (new Set(candidates.map((c) => c.score.uid)).size < 2) return { proofs, doubts };

	const maxCombo = Math.max(1, ...scores.map((s) => s.combo));
	const clean = candidates.filter((c) => c.score.miss === 0);
	const byMods = Map.groupBy(clean, (c) => modsKey(c.score));
	for (const group of byMods.values()) {
		const ratios = group.flatMap(({ score, rows }) =>
			rows.map((r) => ({
				uid: score.uid,
				ratio: r.score / scoreV2(score.combo, maxCombo, score.accuracy)
			}))
		);
		const known = multipliers(ratios);
		for (const candidate of group) {
			const verdict = judge(edition.tournament.slug, candidate, maxCombo, known);
			if ('proof' in verdict) proofs.push(verdict.proof);
			else doubts.push(verdict.doubt);
		}
	}
	return { proofs, doubts };
}

export interface LookupResult {
	proofs: Proof[];
	doubts: Doubt[];
	histories: number;
	maps: number;
	/** Tournament maps seen in the histories, on a match day. */
	found: number;
}

/**
 * Looks up one edition. `needs` says whether a player still lacks a proof from this edition or an
 * older one; `limit` caps the histories read, for a trial.
 */
export async function lookupEdition(
	search: Search,
	tournament: Tournament,
	rows: MatchRow[],
	needs: (uid: number) => boolean,
	limit = Number.POSITIVE_INFINITY
): Promise<LookupResult> {
	const edition = toEdition(tournament, rows);
	const slug = tournament.slug;
	const result: LookupResult = { proofs: [], doubts: [], histories: 0, maps: 0, found: 0 };
	const lists = new Map<string, string>(); // hash -> file name
	const proven = new Set<number>();
	const wanted = (uid: number | undefined): uid is number =>
		uid !== undefined && needs(uid) && !proven.has(uid);
	const byPlayer = [...Map.groupBy(rows, (r) => r.uid)].sort((a, b) => b[1].length - a[1].length);

	const hasUnknownMap = (own: MatchRow[]) =>
		own.some((r) => {
			const song = edition.songs.get(`${r.round}|${r.slot}`);
			return !song || ![...lists.values()].some((file) => flatten(file).includes(song));
		});

	for (const [uid, own] of byPlayer) {
		if (result.histories >= limit) break;
		if (!wanted(uid) || !hasUnknownMap(own)) continue;

		result.histories++;
		const history = await historyBetween(search, uid, edition.from, edition.to);
		const played = candidatesFor(edition, history).filter((c) => isTournamentMap(c.score.filename));
		result.found += played.length;

		for (const { score } of played) {
			if (lists.has(score.hash)) continue;
			lists.set(score.hash, score.filename);
			const list = await mapScores(search, score.hash);
			result.maps++;
			const judged = judgeMap(edition, list);
			for (const proof of judged.proofs) {
				if (!wanted(proof.uid)) continue;
				proven.add(proof.uid);
				result.proofs.push(proof);
			}
			result.doubts.push(...judged.doubts.map((d) => ({ ...d, slug })));
		}
	}

	// A player proven by another map needs no second look
	result.doubts = result.doubts.filter((d) => wanted(d.row.uid));
	return result;
}
