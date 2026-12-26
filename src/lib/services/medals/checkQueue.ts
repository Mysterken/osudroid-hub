/**
 * The one queue of background checks which ask upstream to confirm what a browser claimed. Anyone
 * can claim anything, so the work is bounded: jobs per caller and per player, a queue of fixed
 * length, and one request at a time at a slow pace shared in turn by all jobs, which also gives way
 * to pages. All of it is in memory, and lost on restart.
 */
import logger from '#lib/utils/logger.ts';
import { backgroundWait } from '#lib/utils/upstreamBudget.ts';

/** Upstream allows 20 a minute, and pages need most of them. */
export const REQUEST_EVERY_MS = 12_000;
const BACKOFF_MS = 60_000;
export const MAX_QUEUED = 50;
/** Of one kind. */
export const MAX_QUEUED_PER_CLIENT = 2;
export const JOBS_PER_CLIENT_PER_HOUR = 6;
export const PLAYER_COOLDOWN_MS = 10 * 60_000;

export interface CheckJob {
	kind: string;
	uid: number;
	client: string;
	/** Make at most one upstream request, then say whether there is more to do. */
	run(): Promise<boolean>;
	/** The request failed: whether to try again. */
	failed(): boolean;
	finished(): void;
}

let queue: CheckJob[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let running: string | undefined;
let lastRequestAt = 0;
let started: Array<{ kind: string; client: string; time: number }> = [];
const finishedAt = new Map<string, number>();

const keyOf = (kind: string, uid: number) => `${kind}:${uid}`;

export function resetCheckQueue(): void {
	clearTimeout(timer);
	timer = undefined;
	running = undefined;
	lastRequestAt = 0;
	queue = [];
	started = [];
	finishedAt.clear();
}

/** Whether a job of this kind would be taken now, to be asked before working out what it is. */
export function canQueue(kind: string, uid: number, client: string): boolean {
	const now = Date.now();
	started = started.filter((s) => now - s.time < 3_600_000);
	for (const [key, time] of finishedAt) {
		if (now - time >= PLAYER_COOLDOWN_MS) finishedAt.delete(key);
	}
	const key = keyOf(kind, uid);
	const mine = (job: { kind: string; client: string }) =>
		job.kind === kind && job.client === client;
	return !(
		queue.length >= MAX_QUEUED ||
		running === key ||
		finishedAt.has(key) ||
		queue.some((job) => keyOf(job.kind, job.uid) === key) ||
		queue.filter(mine).length >= MAX_QUEUED_PER_CLIENT ||
		started.filter(mine).length >= JOBS_PER_CLIENT_PER_HOUR
	);
}

/** Add a job which `canQueue` has just allowed. */
export function addCheck(job: CheckJob): void {
	const now = Date.now();
	started.push({ kind: job.kind, client: job.client, time: now });
	queue.push(job);
	schedule(Math.max(0, lastRequestAt + REQUEST_EVERY_MS - now));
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
	running = keyOf(job.kind, job.uid);
	lastRequestAt = Date.now();
	let delay = REQUEST_EVERY_MS;
	let more: boolean;
	try {
		more = await job.run();
	} catch (err) {
		logger.warn({ err, uid: job.uid, kind: job.kind }, '⚠️ Background check request failed');
		more = job.failed();
		delay = BACKOFF_MS;
	}
	running = undefined;
	if (more) {
		queue.push(job);
	} else {
		finishedAt.set(keyOf(job.kind, job.uid), Date.now());
		job.finished();
	}
	schedule(delay);
}
