/**
 * Limits on the unauthenticated snapshot upload, and the parts of those sent in several requests.
 * Everything is held in memory with a fixed ceiling, and lost on restart: the browser sends again.
 */
export const MAX_PARTS = 30;
/** A player with 20,000 maps and thousands of first places needs about 10 MB. */
export const MAX_UPLOAD_BYTES = 12_000_000;
/** All unfinished uploads together. */
export const MAX_BUFFERED_BYTES = 30_000_000;
const MAX_CONTAINERS = 200_000;
const MAX_SEPARATORS = 800_000;
export const MAX_PENDING_UPLOADS = 8;
export const UPLOADS_PER_PLAYER_PER_MINUTE = 6;
export const UPLOADS_PER_MINUTE = 30;
/** An upload whose next part does not come is dropped. */
const IDLE_MS = 30_000;

interface Pending {
	total: number;
	parts: Uint8Array[];
	size: number;
	touched: number;
}

const pending = new Map<string, Pending>();
let starts: Array<{ uid: number; time: number }> = [];

/**
 * Whether `json` holds far more values than a real snapshot. Counted before parsing; brackets and
 * commas inside strings count too.
 */
export function tooComplex(json: string): boolean {
	let containers = 0;
	let separators = 0;
	for (let i = 0; i < json.length; i++) {
		const code = json.charCodeAt(i);
		if (code === 123 /* { */ || code === 91 /* [ */) containers++;
		else if (code === 44 /* , */) separators++;
	}
	return containers > MAX_CONTAINERS || separators > MAX_SEPARATORS;
}

export function resetUploads(): void {
	pending.clear();
	starts = [];
}

/** Count one more upload, unless this player or everyone has sent too many. */
export function takeUpload(uid: number): boolean {
	const now = Date.now();
	starts = starts.filter((s) => now - s.time < 60_000);
	if (
		starts.length >= UPLOADS_PER_MINUTE ||
		starts.filter((s) => s.uid === uid).length >= UPLOADS_PER_PLAYER_PER_MINUTE
	) {
		return false;
	}
	starts.push({ uid, time: now });
	return true;
}

export type PartResult =
	{ done: false } | { done: true; json: string } | { error: string; status: number };

/** Add the next part of an upload. Parts come in order; the last one returns the whole text. */
export function addPart(
	uid: number,
	id: string,
	part: number,
	total: number,
	bytes: Uint8Array
): PartResult {
	const now = Date.now();
	for (const [key, upload] of pending) {
		if (now - upload.touched > IDLE_MS) pending.delete(key);
	}

	const key = `${uid}:${id}`;
	let upload = pending.get(key);
	if (!upload) {
		if (part !== 0) return { error: 'Unknown upload', status: 409 };
		if (pending.size >= MAX_PENDING_UPLOADS || !takeUpload(uid)) {
			return { error: 'Too many uploads', status: 429 };
		}
		upload = { total, parts: [], size: 0, touched: now };
		pending.set(key, upload);
	}
	if (part !== upload.parts.length || total !== upload.total) {
		pending.delete(key);
		return { error: 'Parts out of order', status: 409 };
	}

	const buffered = [...pending.values()].reduce((sum, other) => sum + other.size, 0);
	if (
		upload.size + bytes.length > MAX_UPLOAD_BYTES ||
		buffered + bytes.length > MAX_BUFFERED_BYTES
	) {
		pending.delete(key);
		return { error: 'Upload too large', status: 413 };
	}
	upload.parts.push(bytes);
	upload.size += bytes.length;
	upload.touched = now;
	if (upload.parts.length < total) return { done: false };

	pending.delete(key);
	return { done: true, json: Buffer.concat(upload.parts).toString('utf8') };
}
