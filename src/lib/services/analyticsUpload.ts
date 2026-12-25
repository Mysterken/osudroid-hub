import { isIP } from 'node:net';
import { isCloudflare } from './cloudflare.ts';

/**
 * Limits on the unauthenticated snapshot upload, and the parts of those sent in several requests.
 * They are counted per client address, never per player: the player in the URL is whoever the
 * caller says. An unfinished upload is known by its player and its random id only: behind a CDN,
 * one visitor's parts can come from different addresses. Everything is held in memory with a fixed ceiling, and lost on restart.
 */
export const MAX_PARTS = 30;
/** A player with 20,000 maps and thousands of first places needs about 10 MB. */
export const MAX_UPLOAD_BYTES = 12_000_000;
/** All unfinished uploads together. */
export const MAX_BUFFERED_BYTES = 30_000_000;
export const MAX_PENDING_UPLOADS = 8;
export const MAX_PENDING_PER_CLIENT = 2;
export const UPLOADS_PER_CLIENT_PER_MINUTE = 10;
/** A backstop against many addresses at once. */
export const UPLOADS_PER_MINUTE = 120;
/** An upload whose next part does not come is dropped. */
export const IDLE_MS = 30_000;
/** However steadily its parts come. */
export const LIFETIME_MS = 120_000;
const MAX_CONTAINERS = 200_000;
const MAX_SEPARATORS = 800_000;

interface Pending {
	client: string;
	total: number;
	parts: Uint8Array[];
	size: number;
	started: number;
	touched: number;
}

const pending = new Map<string, Pending>();
let starts: Array<{ client: string; time: number }> = [];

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

/** The visitor's address as Cloudflare names it, believed only when Cloudflare is what connected. */
function visitor(peer: string, headers?: Headers): string {
	const named = headers?.get('cf-connecting-ip')?.trim();
	return named && isIP(named) && isCloudflare(peer) ? named : peer;
}

/**
 * What the limits count an address as: IPv6 by its /64, the block one subscriber holds. The
 * address comes from the adapter, which reads a proxy header only when told to (`ADDRESS_HEADER`).
 */
export function clientKey(getAddress: (() => string) | undefined, headers?: Headers): string {
	let address: string;
	try {
		address = visitor(getAddress?.() || 'unknown', headers);
	} catch {
		// The configured header is missing: the request did not come through the proxy
		return 'unknown';
	}
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
	if (mapped) return mapped[1];
	if (!address.includes(':')) return address;
	const [head, tail = ''] = address.split('%')[0].split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const zeros = address.includes('::') ? Math.max(0, 8 - left.length - right.length) : 0;
	const groups = [...left, ...Array<string>(zeros).fill('0'), ...right];
	return groups
		.slice(0, 4)
		.map((group) => parseInt(group, 16).toString(16))
		.join(':');
}

export function resetUploads(): void {
	pending.clear();
	starts = [];
}

/** Count one more upload, unless this address or everyone has sent too many. */
export function takeUpload(client: string): boolean {
	const now = Date.now();
	starts = starts.filter((s) => now - s.time < 60_000);
	if (
		starts.length >= UPLOADS_PER_MINUTE ||
		starts.filter((s) => s.client === client).length >= UPLOADS_PER_CLIENT_PER_MINUTE
	) {
		return false;
	}
	starts.push({ client, time: now });
	return true;
}

export type PartResult =
	{ done: false } | { done: true; json: string } | { error: string; status: number };

/** Add the next part of an upload. Parts come in order; the last one returns the whole text. */
export function addPart(
	client: string,
	uid: number,
	id: string,
	part: number,
	total: number,
	bytes: Uint8Array
): PartResult {
	const now = Date.now();
	for (const [key, upload] of pending) {
		if (now - upload.touched > IDLE_MS || now - upload.started > LIFETIME_MS) pending.delete(key);
	}

	const key = `${uid}|${id}`;
	let upload = pending.get(key);
	if (!upload) {
		if (part !== 0) return { error: 'Unknown upload', status: 409 };
		const mine = [...pending.values()].filter((other) => other.client === client).length;
		if (
			pending.size >= MAX_PENDING_UPLOADS ||
			mine >= MAX_PENDING_PER_CLIENT ||
			!takeUpload(client)
		) {
			return { error: 'Too many uploads', status: 429 };
		}
		upload = { client, total, parts: [], size: 0, started: now, touched: now };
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
