/**
 * How much of osu!droid's allowance (20 requests a minute) is left to background work. Pages are
 * never held back: this only tells the jobs which can wait to do so.
 *
 * The server counts its own requests, and also heeds what upstream says about them: its headers are
 * not consistent enough from one answer to the next to be the only measure.
 */
const WINDOW_MS = 60_000;
/** Background requests only start while fewer than this were made in the last minute. */
export const BUSY_AT = 10;
/** Or while upstream says more than this remain. */
export const RESERVE = 10;

let sent: number[] = [];
let pausedUntil = 0;

export function resetUpstreamBudget(): void {
	sent = [];
	pausedUntil = 0;
}

export function noteUpstreamRequest(): void {
	const now = Date.now();
	sent = [...sent.filter((time) => now - time < WINDOW_MS), now];
}

export function noteUpstreamResponse({ status, headers }: Response): void {
	const header = (name: string) => {
		const value = headers.get(name);
		return value === null ? NaN : Number(value);
	};
	const refused = status === 429;
	if (!refused && !(header('ratelimit-remaining') <= RESERVE)) return;
	const seconds = header('retry-after') || header('ratelimit-reset') || 60;
	pausedUntil = Math.max(pausedUntil, Date.now() + seconds * 1000);
}

/** Milliseconds a background job should wait before its next request; 0 when it may go. */
export function backgroundWait(): number {
	const now = Date.now();
	sent = sent.filter((time) => now - time < WINDOW_MS);
	const busy = sent.length >= BUSY_AT ? sent[sent.length - BUSY_AT] + WINDOW_MS - now : 0;
	return Math.max(0, busy, pausedUntil - now);
}
