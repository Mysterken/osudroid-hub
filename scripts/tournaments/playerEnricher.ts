import fs from 'node:fs';
import path from 'node:path';
import type { Tournament } from '../../src/lib/models/tournament.ts';
import type { PlayerCacheEntry, PlayerCacheFile } from './types.ts';

const API_BASE_URL = 'https://new.osudroid.moe/api2/frontend';

export class PlayerEnricher {
	private cachePath: string;
	private cache: PlayerCacheFile;
	private dirty = false;

	constructor(cacheDir: string) {
		this.cachePath = path.join(cacheDir, '.player-cache.json');
		this.cache = this.load();
	}

	private load(): PlayerCacheFile {
		try {
			if (fs.existsSync(this.cachePath)) {
				const raw = fs.readFileSync(this.cachePath, 'utf-8');
				const parsed = JSON.parse(raw) as Partial<PlayerCacheFile>;
				return {
					byUid: parsed.byUid ?? {},
					byUsername: parsed.byUsername ?? {}
				};
			}
		} catch {
			// Start with fresh cache if file cannot be read
		}
		return { byUid: {}, byUsername: {} };
	}

	save(): void {
		if (!this.dirty) return;
		fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
		const tmp = `${this.cachePath}.tmp`;
		fs.writeFileSync(tmp, `${JSON.stringify(this.cache, null, '\t')}\n`, 'utf-8');
		fs.renameSync(tmp, this.cachePath);
		this.dirty = false;
	}

	recordKnownPlayer(uid?: number, username?: string, countryCode?: string): void {
		if (!uid || !username || !countryCode) return;
		const normalizedCode = countryCode.toUpperCase();
		if (normalizedCode === 'XX') return;
		const keyUid = String(uid);
		const keyName = username.trim().toLowerCase();
		const existingCode = this.cache.byUid[keyUid]?.countryCode?.toUpperCase();
		if (existingCode && existingCode !== 'XX') return;

		const entry: PlayerCacheEntry = {
			uid,
			username: username.trim(),
			countryCode: normalizedCode,
			fetchedAt: Date.now()
		};
		this.cache.byUid[keyUid] = entry;
		this.cache.byUsername[keyName] = entry;
		this.dirty = true;
	}

	lookupCached(uid?: number, username?: string): PlayerCacheEntry | undefined {
		if (uid && this.cache.byUid[String(uid)]) {
			return this.cache.byUid[String(uid)];
		}
		if (username) {
			return this.cache.byUsername[username.trim().toLowerCase()];
		}
		return undefined;
	}

	async fetchProfile(
		uid?: number,
		username?: string,
		bypassCache = false
	): Promise<PlayerCacheEntry | null> {
		if (!bypassCache) {
			const cached = this.lookupCached(uid, username);
			if (cached) return cached;
		}

		const url = uid
			? `${API_BASE_URL}/profile-uid/${uid}`
			: username
				? `${API_BASE_URL}/profile-username/${encodeURIComponent(username.trim())}`
				: null;
		if (!url) return null;

		try {
			const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
			if (!res.ok) return null;
			const data = (await res.json()) as {
				UserId?: number;
				Username?: string;
				Region?: string;
			};
			if (!data.UserId || !data.Username) return null;

			const region = data.Region ? data.Region.toUpperCase() : undefined;
			const entry: PlayerCacheEntry = {
				uid: data.UserId,
				username: data.Username,
				countryCode: region && region !== 'XX' ? region : undefined,
				fetchedAt: Date.now()
			};
			this.cache.byUid[String(entry.uid)] = entry;
			this.cache.byUsername[entry.username.toLowerCase()] = entry;
			if (username) {
				this.cache.byUsername[username.trim().toLowerCase()] = entry;
			}
			this.dirty = true;
			return entry;
		} catch {
			return null;
		}
	}

	private seedKnownPlayers(tournament: Tournament): void {
		for (const standing of tournament.standings) {
			for (const p of standing.players) {
				this.recordKnownPlayer(p.uid, p.username, p.countryCode);
			}
		}
	}

	private async resolvePlayerRecord(
		uid: number | undefined,
		username: string,
		fetchMissing: boolean
	): Promise<{ uid: number; countryCode?: string } | null> {
		return fetchMissing
			? this.fetchProfile(uid, username)
			: (this.lookupCached(uid, username) ?? null);
	}

	private async applyToPlayer(
		p: { uid?: number; username: string; countryCode?: string },
		fetchMissing: boolean
	): Promise<void> {
		if (p.uid && p.countryCode) return;
		const found = await this.resolvePlayerRecord(p.uid, p.username, fetchMissing);
		if (!found) return;
		if (!p.uid && found.uid) p.uid = found.uid;
		if (!p.countryCode && found.countryCode && found.countryCode !== 'XX') {
			p.countryCode = found.countryCode;
		}
		if (fetchMissing) {
			await new Promise((r) => setTimeout(r, 150));
		}
	}

	private async enrichMatchSide(
		match: NonNullable<Tournament['matches']>[number],
		side: 'A' | 'B',
		fetchMissing: boolean
	): Promise<void> {
		const uidKey = side === 'A' ? 'uidA' : 'uidB';
		const countryKey = side === 'A' ? 'countryA' : 'countryB';
		const teamName = side === 'A' ? match.teamA : match.teamB;
		if (match[uidKey] && match[countryKey]) return;

		const found = await this.resolvePlayerRecord(match[uidKey], teamName, fetchMissing);
		if (!found) return;
		if (!match[uidKey]) match[uidKey] = found.uid;
		if (!match[countryKey] && found.countryCode && found.countryCode !== 'XX') {
			match[countryKey] = found.countryCode;
		}
	}

	async enrichTournament(tournament: Tournament, fetchMissing: boolean): Promise<void> {
		this.seedKnownPlayers(tournament);

		for (const standing of tournament.standings) {
			for (const p of standing.players) {
				await this.applyToPlayer(p, fetchMissing);
			}
			if (!standing.countryCode && standing.players[0]?.countryCode) {
				standing.countryCode = standing.players[0].countryCode;
			}
		}

		for (const group of tournament.staff ?? []) {
			for (const p of group.players) {
				await this.applyToPlayer(p, fetchMissing);
			}
		}

		for (const list of [tournament.qualifiers ?? [], tournament.teamQualifiers ?? []]) {
			// A name lookup must not give one account a second row in the same ranking
			const listed = new Set(list.map((q) => q.uid));
			for (const q of list) {
				const found = { ...q };
				await this.applyToPlayer(found, fetchMissing);
				if (q.uid || !listed.has(found.uid)) Object.assign(q, found);
			}
		}

		for (const match of tournament.matches ?? []) {
			await this.enrichMatchSide(match, 'A', fetchMissing);
			await this.enrichMatchSide(match, 'B', fetchMissing);
		}

		this.save();
	}
}
