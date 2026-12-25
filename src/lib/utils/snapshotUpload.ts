/** Below the server's default request body limit of 512 KB, which stays as it is. */
export const PART_BYTES = 400_000;

/** Random enough to keep two uploads apart; `randomUUID` needs HTTPS, this does not. */
const uploadId = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('');

/**
 * Post a scan snapshot, in several requests when it is too big for one. The server acts on it only
 * once every part has arrived. Returns whether it was saved.
 */
export async function uploadSnapshot(url: string, json: string): Promise<boolean> {
	const bytes = new TextEncoder().encode(json);
	try {
		if (bytes.length <= PART_BYTES) {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: json
			});
			return response.ok;
		}
		const id = uploadId();
		const parts = Math.ceil(bytes.length / PART_BYTES);
		for (let part = 0; part < parts; part++) {
			const response = await fetch(`${url}?upload=${id}&part=${part}&parts=${parts}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/octet-stream' },
				body: bytes.slice(part * PART_BYTES, (part + 1) * PART_BYTES)
			});
			if (!response.ok) return false;
		}
		return true;
	} catch {
		return false;
	}
}
