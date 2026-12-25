/**
 * Sending stored snapshots. Downloads of a player share one copy, the copies held at once have a
 * ceiling, and idle or slow readers are dropped. Connections are also bounded outside the app: see
 * `sysctls` in compose.prod.yml.
 */
import { getSharedAnalyticsJson, getSharedAnalyticsSize } from './analyticsStore.ts';

export const CHUNK_BYTES = 64 * 1024;
/** Snapshots up to this size have their own room, so large ones cannot crowd them out. */
export const SMALL_BYTES = 1_000_000;
export const MAX_LARGE_HELD_BYTES = 48_000_000;
export const MAX_SMALL_HELD_BYTES = 16_000_000;
export const MAX_DOWNLOADS = 200;
export const MAX_DOWNLOADS_PER_CLIENT = 8;
/** An idle reader is dropped after this long. */
export const STALL_MS = 30_000;
/** However slowly it keeps reading. */
export const LIFETIME_MS = 300_000;

interface Copy {
	uid: number;
	bytes: Uint8Array;
	readers: number;
}

/** The copy new readers of a player get. */
const current = new Map<number, Copy>();
/** Every copy someone is still reading, the replaced ones too. */
const held = new Set<Copy>();
const clients = new Map<string, number>();
let downloads = 0;

export type Download =
	{ status: 200; length: number; body: ReadableStream<Uint8Array> } | { status: 404 | 429 | 503 };

/** A new snapshot was stored: later downloads must not get the old one. */
export function forgetSnapshot(uid: number): void {
	current.delete(uid);
}

export function heldBytes(): number {
	return [...held].reduce((sum, copy) => sum + copy.bytes.length, 0);
}

function hasRoom(size: number): boolean {
	const small = size <= SMALL_BYTES;
	let bytes = 0;
	for (const copy of held) {
		if (copy.bytes.length <= SMALL_BYTES === small) bytes += copy.bytes.length;
	}
	return bytes + size <= (small ? MAX_SMALL_HELD_BYTES : MAX_LARGE_HELD_BYTES);
}

/** `abort` closes the connection of a reader which is being dropped. */
export function openDownload(uid: number, client: string, abort?: () => void): Download {
	const mine = clients.get(client) ?? 0;
	if (mine >= MAX_DOWNLOADS_PER_CLIENT) return { status: 429 };
	if (downloads >= MAX_DOWNLOADS) return { status: 503 };

	let copy = current.get(uid);
	if (!copy) {
		const size = getSharedAnalyticsSize(uid);
		if (size === null) return { status: 404 };
		if (!hasRoom(size)) return { status: 503 };
		const bytes = getSharedAnalyticsJson(uid);
		if (!bytes) return { status: 404 };
		copy = { uid, bytes, readers: 0 };
		current.set(uid, copy);
		held.add(copy);
	}
	copy.readers++;
	downloads++;
	clients.set(client, mine + 1);

	let reading: Copy | null = copy;
	const length = copy.bytes.length;
	let offset = 0;
	let stall: ReturnType<typeof setTimeout>;
	let lifetime: ReturnType<typeof setTimeout>;

	const release = () => {
		if (!reading) return;
		clearTimeout(stall);
		clearTimeout(lifetime);
		downloads--;
		const left = (clients.get(client) ?? 1) - 1;
		if (left > 0) clients.set(client, left);
		else clients.delete(client);
		if (--reading.readers === 0) {
			held.delete(reading);
			if (current.get(reading.uid) === reading) current.delete(reading.uid);
		}
		reading = null;
	};

	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			const drop = () => {
				release();
				controller.error(new Error('Download abandoned'));
				abort?.();
			};
			stall = setTimeout(drop, STALL_MS);
			lifetime = setTimeout(drop, LIFETIME_MS);
		},
		pull(controller) {
			if (!reading) return;
			stall.refresh();
			// Copied, so that what a connection has yet to send does not keep the whole snapshot
			controller.enqueue(new Uint8Array(reading.bytes.subarray(offset, offset + CHUNK_BYTES)));
			offset += CHUNK_BYTES;
			if (offset >= length) {
				release();
				controller.close();
			}
		},
		cancel: release
	});

	return { status: 200, length, body };
}
