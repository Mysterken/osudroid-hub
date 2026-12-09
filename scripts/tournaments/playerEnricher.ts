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
		const keyUid = String(uid);
		const keyName = username.trim().toLowerCase();
		if (this.cache.byUid[keyUid]?.countryCode) return;

		const entry: PlayerCacheEntry = {
			uid,
			username: username.trim(),
			countryCode: countryCode.toUpperCase(),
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

			const entry: PlayerCacheEntry = {
				uid: data.UserId,
				username: data.Username,
				countryCode: data.Region ? data.Region.toUpperCase() : undefined,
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

	async enrichTournament(tournament: Tournament, fetchMissing: boolean): Promise<void> {
		// 1. Seed cache from any complete entries already in standings/qualifiers
		for (const standing of tournament.standings) {
			for (const p of standing.players) {
				this.recordKnownPlayer(p.uid, p.username, p.countryCode);
			}
		}

		// 2. Apply cached UID / countryCode or fetch missing profiles when --enrich-players is active
		const applyToPlayer = async (p: { uid?: number; username: string; countryCode?: string }) => {
			if (p.uid && p.countryCode) return;
			const found = fetchMissing
				? await this.fetchProfile(p.uid, p.username)
				: this.lookupCached(p.uid, p.username);

			if (!found) return;
			if (!p.uid && found.uid) p.uid = found.uid;
			if (!p.countryCode && found.countryCode) p.countryCode = found.countryCode;

			if (fetchMissing) {
				await new Promise((r) => setTimeout(r, 150));
			}
		};

		for (const standing of tournament.standings) {
			for (const p of standing.players) {
				await applyToPlayer(p);
			}
			if (!standing.countryCode && standing.players[0]?.countryCode) {
				standing.countryCode = standing.players[0].countryCode;
			}
		}

		for (const group of tournament.staff ?? []) {
			for (const p of group.players) {
				await applyToPlayer(p);
			}
		}

		for (const q of tournament.qualifiers ?? []) {
			await applyToPlayer(q);
		}

		for (const q of tournament.teamQualifiers ?? []) {
			await applyToPlayer(q);
		}

		for (const match of tournament.matches ?? []) {
			if (!match.uidA || !match.countryA) {
				const foundA = fetchMissing
					? await this.fetchProfile(match.uidA, match.teamA)
					: this.lookupCached(match.uidA, match.teamA);
				if (foundA) {
					if (!match.uidA) match.uidA = foundA.uid;
					if (!match.countryA && foundA.countryCode) match.countryA = foundA.countryCode;
				}
			}
			if (!match.uidB || !match.countryB) {
				const foundB = fetchMissing
					? await this.fetchProfile(match.uidB, match.teamB)
					: this.lookupCached(match.uidB, match.teamB);
				if (foundB) {
					if (!match.uidB) match.uidB = foundB.uid;
					if (!match.countryB && foundB.countryCode) match.countryB = foundB.countryCode;
				}
			}
		}

		this.save();
	}
}
