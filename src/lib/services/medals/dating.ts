/**
 * "Reached by" dates for play count and ranked score medals.
 *
 * A player's `score-search` history holds one row per map, the current best, newest first, in pages
 * of 100. Play count counts those maps, so by the date of the row at index `playcount - n` the player
 * had reached `n` plays. That is one page per threshold, asked by the server itself.
 *
 * Ranked score needs every row, so it can only come from the history a browser scan uploads. Such a
 * date is untrusted: it is checked against the profile and can only move an earned medal earlier.
 */
import type { MedalDefinition } from '#lib/models/medal.ts';
import { fetchUserFromApi, fetchUserScoresByDate } from '#lib/services/osudroidApi.ts';
import logger from '#lib/utils/logger.ts';
import { backgroundWait } from '#lib/utils/upstreamBudget.ts';
import { getMedalSet } from './definitions.ts';
import { yearsAfter } from './evaluate.ts';
import { getStoredMedals, isDateChecked, saveScannerDate, saveServerDate } from './store.ts';

const PAGE_SIZE = 100;
/** Upstream requests for dating, per minute, for the whole server. */
export const LOOKUPS_PER_MINUTE = 5;
const RETRY_AFTER_MS = 10 * 60_000;
const SCAN_EVERY_MS = 60_000;

/** A scan is believed only when it dates this much of the profile's play count. */
const ROW_SHARE = 0.95;
/** Rows a scan may hold beyond the profile's play count, and score beyond its ranked score. */
const ROW_SLACK = 1.1;
const SCORE_SLACK = 1.25;

export type Milestone = { id: string; metric: 'playcount' | 'rankedScore'; value: number };

export interface ScannedScore {
	score: number;
	date?: number;
}

/** The threshold of a medal asking for a play count or a ranked score and nothing else. */
export function milestoneOf({ id, rule }: MedalDefinition): Milestone | undefined {
	if (rule.type !== 'player' || rule.all.length !== 1) return;
	const [{ metric, op, value }] = rule.all;
	if (op !== '>=' || typeof value !== 'number') return;
	if (metric === 'playcount' || metric === 'rankedScore') return { id, metric, value };
}

let requests: number[] = [];
const failedAt = new Map<string, number>();
const scannedAt = new Map<number, number>();

export function resetDatingLimits(): void {
	requests = [];
	failedAt.clear();
	scannedAt.clear();
}

function takeRequest(): boolean {
	const now = Date.now();
	requests = requests.filter((time) => now - time < 60_000);
	if (requests.length >= LOOKUPS_PER_MINUTE) return false;
	requests.push(now);
	return true;
}

function earnedMilestones(uid: number): Milestone[] {
	const all = (getMedalSet()?.medals ?? []).flatMap((medal) => milestoneOf(medal) ?? []);
	if (!all.length) return [];
	const earned = new Set(getStoredMedals(uid).map((medal) => medal.medalId));
	return all.filter((m) => earned.has(m.id));
}

function tenureMedals() {
	return (getMedalSet()?.medals ?? []).flatMap(({ id, rule }) =>
		rule.type === 'tenure' ? [{ id, years: rule.years }] : []
	);
}

/** Unix seconds, when `date` is a possible time for something this account did. */
function plausible(date: unknown, registered: number): date is number {
	return Number.isInteger(date) && (date as number) >= registered && (date as number) <= now();
}

const now = () => Math.floor(Date.now() / 1000);

async function profileOf(uid: number) {
	const profile = await fetchUserFromApi(String(uid));
	const registered = Math.floor(Date.parse(profile.Registered) / 1000);
	if (!Number.isFinite(registered)) throw new Error('Profile has no registration date');
	return { playcount: profile.OverallPlaycount, rankedScore: profile.OverallScore, registered };
}

/**
 * Look up the play count medals of `uid` which have never been looked up. Returns the ids for which
 * upstream could not answer, so that only those may fall back on a scanned date. Never throws.
 */
export async function datePlaycountMedals(uid: number): Promise<Set<string>> {
	const failed = new Set<string>();
	try {
		const waiting = earnedMilestones(uid).filter(
			(m) => m.metric === 'playcount' && !isDateChecked(uid, m.id)
		);
		if (!waiting.length) return failed;
		const pages = new Map<number, Awaited<ReturnType<typeof fetchUserScoresByDate>>>();
		let profile: Awaited<ReturnType<typeof profileOf>> | undefined;

		for (const { id, value } of waiting) {
			const key = `${uid}:${id}`;
			if (Date.now() - (failedAt.get(key) ?? 0) < RETRY_AFTER_MS) {
				failed.add(id);
				continue;
			}
			try {
				profile ??= await profileOf(uid);
				const index = profile.playcount - value;
				if (index < 0) continue;
				const page = Math.floor(index / PAGE_SIZE);
				let rows = pages.get(page);
				if (!rows) {
					// Over budget is not a failure: a later visit asks again
					// Nor is a busy upstream: pages go first
					if (backgroundWait() > 0 || !takeRequest()) break;
					rows = await fetchUserScoresByDate(uid, page);
					pages.set(page, rows);
				}
				const date = rows[index % PAGE_SIZE]?.date;
				if (!plausible(date, profile.registered)) throw new Error('No usable row');
				saveServerDate(uid, id, date);
				failedAt.delete(key);
			} catch (err) {
				logger.warn({ err, uid, id }, '⚠️ Could not date a play count medal');
				failedAt.set(key, Date.now());
				failed.add(id);
			}
		}
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not date play count medals');
	}
	return failed;
}

/**
 * Date earned medals from the best scores of a browser scan. The whole scan is refused unless it
 * dates about as many maps as the profile has, and no more maps or score than it allows. Never
 * throws.
 */
export async function dateFromScan(uid: number, scores: ScannedScore[]): Promise<void> {
	try {
		if (!earnedMilestones(uid).length) return;
		if (Date.now() - (scannedAt.get(uid) ?? 0) < SCAN_EVERY_MS) return;
		const profile = await profileOf(uid);
		const total = scores.reduce((sum, s) => sum + s.score, 0);
		if (
			scores.length > profile.playcount * ROW_SLACK + 5 ||
			total > profile.rankedScore * SCORE_SLACK
		) {
			logger.warn({ uid }, '⚠️ Scan does not fit the profile, not used for medal dates');
			return;
		}
		const rows = scores
			.filter((s): s is Required<ScannedScore> => plausible(s.date, profile.registered))
			.sort((a, b) => a.date - b.date);
		if (rows.length < profile.playcount * ROW_SHARE) {
			logger.warn({ uid }, '⚠️ Scan is too partial to date medals from');
			return;
		}
		// Only now, so that a refused scan does not get in the way of the real one
		scannedAt.set(uid, Date.now());
		const failed = await datePlaycountMedals(uid);
		// Maps beyond the play count may all be old ones, so count that many further
		const extra = Math.max(0, scores.length - profile.playcount);

		for (const { id, metric, value } of earnedMilestones(uid)) {
			let date: number | undefined;
			if (metric === 'rankedScore') {
				let sum = 0;
				date = rows.find((row) => (sum += row.score) >= value)?.date;
			} else if (failed.has(id)) {
				date = rows[value + extra - 1]?.date;
			}
			if (date !== undefined) saveScannerDate(uid, id, date);
		}
		// Only moves those already earned: see `saveScannerDate`
		for (const { id, years } of tenureMedals()) {
			const from = yearsAfter(profile.registered, years);
			const date = rows.find((row) => row.date >= from)?.date;
			if (date !== undefined) saveScannerDate(uid, id, date);
		}
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not date medals from a scan');
	}
}
