/**
 * Confirms `sets` medals from upstream after a deep scan.
 *
 * A scan uploaded by a browser is untrusted: it only says which page of the player's history, newest
 * first, should hold a score. The server reads that page itself, and only what upstream returns
 * counts (every row is observed, so one page can confirm many sets). Anyone can upload, so the work
 * is bounded: jobs per caller and per player, a queue of fixed length, one request at a time at a
 * slow pace shared in turn by all jobs, never more requests than sets claimed, and a job which keeps
 * finding nothing is dropped. All of it is in memory, and lost on restart.
 */
import { fetchUserScoresByDate } from '#lib/services/osudroidApi.ts';
import logger from '#lib/utils/logger.ts';
import { backgroundWait } from '#lib/utils/upstreamBudget.ts';
import { getMedalSet } from './definitions.ts';
import { setDates } from './evaluate.ts';
import { getSightings, getStoredMedals } from './store.ts';

const PAGE_SIZE = 100;
/** Upstream allows 20 a minute, and pages need most of them. */
export const REQUEST_EVERY_MS = 12_000;
const BACKOFF_MS = 60_000;
export const MAX_QUEUED = 50;
export const MAX_QUEUED_PER_CLIENT = 2;
export const JOBS_PER_CLIENT_PER_HOUR = 6;
export const PLAYER_COOLDOWN_MS = 10 * 60_000;
/** Requests in a row which confirm nothing before a job is given up: its hints are wrong. */
export const MAX_MISSES = 3;

interface Wanted {
	maps: string[];
	/** Unix seconds the scan claims for one of them. */
	date: number;
	/** Where it sat among the scanned scores, newest first. */
	index: number;
	/** Pages to add to what `index` says, after looking there. */
	step: number;
	tried: Set<number>;
}

interface Job {
	uid: number;
	client: string;
	wanted: Wanted[];
	budget: number;
	/** How far down upstream's history a found score sat from where the scan had it. */
	shift: number;
	requests: number;
	confirmed: number;
	misses: number;
	queuedAt: number;
}

let queue: Job[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let running: number | undefined;
let lastRequestAt = 0;
let started: Array<{ client: string; time: number }> = [];
const finishedAt = new Map<number, number>();

export function resetSetChecks(): void {
	clearTimeout(timer);
	timer = undefined;
	running = undefined;
	lastRequestAt = 0;
	queue = [];
	started = [];
	finishedAt.clear();
}

/** The sets of every unearned `sets` medal which upstream has not yet confirmed for `uid`. */
function unconfirmed(uid: number): string[][] {
	const medals = (getMedalSet()?.medals ?? []).flatMap(({ id, rule }) =>
		rule.type === 'sets' ? [{ id, sets: rule.sets }] : []
	);
	if (!medals.length) return [];
	const earned = new Set(getStoredMedals(uid).map((medal) => medal.medalId));
	return medals
		.filter(({ id }) => !earned.has(id))
		.flatMap(({ id, sets }) => {
			const dates = setDates(sets, getSightings(uid, id));
			return sets.filter((_, i) => dates[i] === undefined);
		});
}

/** Where in the history, newest first, the scan says each unconfirmed set has a score. */
function locate(uid: number, scores: Record<string, { date?: number }>): Wanted[] {
	// Medals may share a set
	const sets = [...new Map(unconfirmed(uid).map((maps) => [maps.join(), maps])).values()];
	if (!sets.length) return [];
	const now = Date.now() / 1000;
	const claims = new Map<string, number>();
	for (const [hash, { date }] of Object.entries(scores)) {
		if (Number.isInteger(date) && date! > 0 && date! <= now) claims.set(hash.toLowerCase(), date!);
	}
	const dates = [...claims.values()].sort((a, b) => a - b);
	/** How many claimed scores are newer. */
	const newer = (date: number) => {
		let low = 0;
		let high = dates.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (dates[middle] <= date) low = middle + 1;
			else high = middle;
		}
		return dates.length - low;
	};
	return sets.flatMap((maps) => {
		const claimed = maps.flatMap((map) => claims.get(map) ?? []);
		if (!claimed.length) return [];
		const date = Math.max(...claimed);
		return [{ maps, date, index: newer(date), step: 0, tried: new Set<number>() }];
	});
}

/** Queue a check of what an uploaded scan claims, unless there is nothing to do or too much. */
export function queueSetCheck(
	uid: number,
	client: string,
	scores: Record<string, { date?: number }>
): boolean {
	try {
		const now = Date.now();
		started = started.filter((s) => now - s.time < 3_600_000);
		for (const [player, time] of finishedAt) {
			if (now - time >= PLAYER_COOLDOWN_MS) finishedAt.delete(player);
		}
		if (
			queue.length >= MAX_QUEUED ||
			running === uid ||
			finishedAt.has(uid) ||
			queue.some((job) => job.uid === uid) ||
			queue.filter((job) => job.client === client).length >= MAX_QUEUED_PER_CLIENT ||
			started.filter((s) => s.client === client).length >= JOBS_PER_CLIENT_PER_HOUR
		) {
			return false;
		}
		const wanted = locate(uid, scores);
		if (!wanted.length) return false;
		started.push({ client, time: now });
		queue.push({
			uid,
			client,
			wanted: wanted.sort((a, b) => a.index - b.index),
			budget: wanted.length,
			shift: 0,
			requests: 0,
			confirmed: 0,
			misses: 0,
			queuedAt: now
		});
		schedule(Math.max(0, lastRequestAt + REQUEST_EVERY_MS - now));
		return true;
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not queue a set check');
		return false;
	}
}

function schedule(delay: number): void {
	if (timer || running !== undefined || !queue.length) return;
	timer = setTimeout(() => void step(), delay);
	timer.unref?.();
}

/** One request for the job at the head of the queue, which then goes to the back. */
async function step(): Promise<void> {
	timer = undefined;
	// Pages go first
	const wait = backgroundWait();
	if (wait > 0) return schedule(wait);
	const job = queue.shift();
	if (!job) return;
	running = job.uid;
	lastRequestAt = Date.now();
	let delay = REQUEST_EVERY_MS;
	try {
		// Another visit may have confirmed some meanwhile
		const open = new Set(unconfirmed(job.uid).map((maps) => maps.join()));
		job.wanted = job.wanted.filter((w) => open.has(w.maps.join()));
		if (job.wanted.length) await request(job);
	} catch (err) {
		logger.warn({ err, uid: job.uid }, '⚠️ Set check request failed');
		job.misses++;
		delay = BACKOFF_MS;
	}
	running = undefined;
	if (job.wanted.length && job.budget > 0 && job.misses < MAX_MISSES) {
		queue.push(job);
	} else {
		finishedAt.set(job.uid, Date.now());
		const { uid, requests, confirmed, queuedAt } = job;
		const seconds = Math.round((Date.now() - queuedAt) / 1000);
		logger.info({ uid, requests, confirmed, seconds }, '🎖️ Set check done');
	}
	schedule(delay);
}

const pageOf = (job: Job, w: Wanted) =>
	Math.max(0, Math.floor((w.index + job.shift) / PAGE_SIZE) + w.step);

async function request(job: Job): Promise<void> {
	const page = pageOf(job, job.wanted[0]);
	const aimed = new Set(job.wanted.filter((w) => pageOf(job, w) === page));
	job.budget--;
	job.requests++;
	// Also records every row which belongs to a set
	const rows = await fetchUserScoresByDate(job.uid, page);
	const places = new Map(rows.map((row, i) => [row.hash?.toLowerCase(), page * PAGE_SIZE + i]));
	const before = job.wanted.length;
	let shift: number | undefined;
	job.wanted = job.wanted.filter((w) => {
		const place = w.maps.flatMap((map) => places.get(map) ?? [])[0];
		if (place !== undefined) shift = place - w.index;
		return place === undefined;
	});
	job.confirmed += before - job.wanted.length;
	job.misses = before > job.wanted.length ? 0 : job.misses + 1;
	if (shift !== undefined) {
		job.shift = shift;
		for (const w of job.wanted) w.step = 0;
	}

	const newest = rows[0]?.date ?? 0;
	const oldest = rows.at(-1)?.date ?? 0;
	// New plays push old ones to later pages: follow by date, and drop what should be here and is not
	job.wanted = job.wanted.filter((w) => {
		if (w.date < newest && w.date > oldest) return false;
		if (!aimed.has(w)) return true;
		w.tried.add(page);
		if (pageOf(job, w) === page) {
			if (!rows.length || w.date > newest) w.step--;
			else if (rows.length === PAGE_SIZE) w.step++;
			else return false;
		}
		return !w.tried.has(pageOf(job, w));
	});
}
