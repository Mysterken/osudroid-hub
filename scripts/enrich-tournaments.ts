import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	TournamentSchema,
	type Tournament,
	type TournamentMappoolMap
} from '../src/lib/models/tournament.ts';
import {
	normalizeBeatmapKey,
	normalizeEntityKey,
	TournamentEntitiesOverrideSchema,
	type BeatmapEntityOverride,
	type PlayerEntityOverride,
	type TournamentEntitiesOverride
} from '../src/lib/models/tournamentOverrides.ts';
import { PlayerEnricher } from './tournaments/playerEnricher.ts';

interface CliOptions {
	only?: string;
	playersOnly: boolean;
	mapsOnly: boolean;
	force: boolean;
}

interface OsuApiBeatmap {
	id: number;
	beatmapset_id: number;
	mode: string;
	version: string;
	difficulty_rating: number;
	ar: number;
	accuracy: number;
	cs: number;
	drain: number;
	bpm: number;
	total_length: number;
	url?: string;
	beatmapset?: {
		id: number;
		artist: string;
		artist_unicode?: string;
		title: string;
		title_unicode?: string;
		creator: string;
		covers?: {
			cover?: string;
			'cover@2x'?: string;
		};
	};
}

interface OsuApiBeatmapsetSearchItem {
	id: number;
	artist: string;
	artist_unicode?: string;
	title: string;
	title_unicode?: string;
	creator: string;
	covers?: {
		cover?: string;
		'cover@2x'?: string;
	};
	beatmaps?: OsuApiBeatmap[];
}

function parseCliArgs(argv: string[]): CliOptions {
	const opts: CliOptions = {
		playersOnly: false,
		mapsOnly: false,
		force: false
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--only' && argv[i + 1]) {
			opts.only = argv[++i];
		} else if (arg === '--players-only') {
			opts.playersOnly = true;
		} else if (arg === '--maps-only') {
			opts.mapsOnly = true;
		} else if (arg === '--force') {
			opts.force = true;
		}
	}
	return opts;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatLength(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const mins = Math.floor(total / 60);
	const secs = total % 60;
	return `${mins}:${String(secs).padStart(2, '0')}`;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	const tmp = `${filePath}.tmp`;
	fs.writeFileSync(tmp, `${JSON.stringify(data, null, '\t')}\n`, 'utf-8');
	fs.renameSync(tmp, filePath);
}

function loadEntitiesFile(filePath: string): TournamentEntitiesOverride {
	if (!fs.existsSync(filePath)) {
		return {
			players: {},
			beatmaps: {},
			review: { unresolvedPlayers: [], unresolvedBeatmaps: [] }
		};
	}
	try {
		const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
		const parsed = v.parse(TournamentEntitiesOverrideSchema, raw);
		return {
			players: parsed.players ?? {},
			beatmaps: parsed.beatmaps ?? {},
			review: {
				unresolvedPlayers: parsed.review?.unresolvedPlayers ?? [],
				unresolvedBeatmaps: parsed.review?.unresolvedBeatmaps ?? []
			}
		};
	} catch (err) {
		console.warn(`Failed to parse existing ${filePath}; starting fresh:`, err);
		return {
			players: {},
			beatmaps: {},
			review: { unresolvedPlayers: [], unresolvedBeatmaps: [] }
		};
	}
}

async function fetchOsuAccessToken(clientId: string, clientSecret: string): Promise<string> {
	const res = await fetch('https://osu.ppy.sh/oauth/token', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json'
		},
		body: JSON.stringify({
			client_id: Number(clientId) || clientId,
			client_secret: clientSecret,
			grant_type: 'client_credentials',
			scope: 'public'
		}),
		signal: AbortSignal.timeout(15_000)
	});
	if (!res.ok) {
		throw new Error(`osu! OAuth token request failed with HTTP ${res.status}`);
	}
	const json = (await res.json()) as { access_token?: string };
	if (!json.access_token) {
		throw new Error('osu! OAuth response missing access_token');
	}
	return json.access_token;
}

function normTokens(value: string): string {
	return value
		.toLowerCase()
		.replace(/[“”"'`’()[\]{}:;,.!?~]/g, ' ')
		.replace(/[-–—_/\\]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function tokenSimilarity(a: string, b: string): number {
	const na = normTokens(a);
	const nb = normTokens(b);
	if (!na || !nb) return 0;
	if (na === nb) return 1;
	if (na.includes(nb) || nb.includes(na)) {
		const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
		return 0.72 + ratio * 0.25;
	}
	const setA = new Set(na.split(' '));
	const setB = new Set(nb.split(' '));
	let common = 0;
	for (const tok of setA) {
		if (setB.has(tok)) common++;
	}
	const union = new Set([...setA, ...setB]).size;
	return union === 0 ? 0 : common / union;
}

function parseMapTitle(rawTitle: string): { artist?: string; title: string; diff?: string } {
	let working = rawTitle.trim();
	let diff: string | undefined;
	const diffMatch = working.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
	if (diffMatch) {
		working = diffMatch[1].trim();
		diff = diffMatch[2].trim();
	}
	const sepMatch = working.match(/^(.+?)\s+[-–—]\s+(.+)$/);
	if (sepMatch) {
		return {
			artist: sepMatch[1].trim(),
			title: sepMatch[2].trim(),
			diff
		};
	}
	return { title: working, diff };
}

function toBeatmapOverride(
	bm: OsuApiBeatmap,
	setInfo: { id: number; creator?: string; covers?: { cover?: string; 'cover@2x'?: string } },
	confidence: 'exact' | 'high'
): BeatmapEntityOverride {
	const setId = bm.beatmapset_id || setInfo.id;
	const coverUrl =
		setInfo.covers?.cover ?? `https://assets.ppy.sh/beatmaps/${setId}/covers/cover.jpg`;
	return {
		beatmapId: bm.id,
		beatmapsetId: setId,
		url: bm.url ?? `https://osu.ppy.sh/beatmapsets/${setId}#osu/${bm.id}`,
		coverUrl,
		sr: Number(bm.difficulty_rating.toFixed(2)),
		ar: bm.ar,
		od: bm.accuracy,
		cs: bm.cs,
		hp: bm.drain,
		bpm: bm.bpm,
		length: formatLength(bm.total_length),
		...(setInfo.creator ? { mapper: setInfo.creator } : {}),
		confidence
	};
}

function hasCompleteBeatmapMetadata(entry?: BeatmapEntityOverride | TournamentMappoolMap): boolean {
	if (!entry) return false;
	return Boolean(
		entry.beatmapId &&
		entry.beatmapsetId &&
		entry.coverUrl &&
		entry.url &&
		entry.sr !== undefined &&
		entry.ar !== undefined &&
		entry.od !== undefined &&
		entry.cs !== undefined &&
		entry.hp !== undefined &&
		entry.bpm !== undefined &&
		entry.length
	);
}

function scoreBeatmapCandidate(
	source: TournamentMappoolMap,
	parsed: { artist?: string; title: string; diff?: string },
	set: OsuApiBeatmapsetSearchItem,
	bm: OsuApiBeatmap
): number {
	const titleScore = Math.max(
		tokenSimilarity(parsed.title, set.title),
		set.title_unicode ? tokenSimilarity(parsed.title, set.title_unicode) : 0
	);
	if (titleScore < 0.5) return titleScore * 0.4;

	let score = titleScore * 0.45;
	if (parsed.artist) {
		const artistScore = Math.max(
			tokenSimilarity(parsed.artist, set.artist),
			set.artist_unicode ? tokenSimilarity(parsed.artist, set.artist_unicode) : 0
		);
		score += artistScore * 0.25;
	} else {
		score += 0.12;
	}

	if (parsed.diff) {
		const diffScore = tokenSimilarity(parsed.diff, bm.version);
		score += diffScore * 0.22;
	} else if (source.sr !== undefined && source.sr > 0) {
		const srDiff = Math.abs(bm.difficulty_rating - source.sr);
		score += srDiff <= 0.25 ? 0.22 : srDiff <= 0.6 ? 0.12 : 0;
	} else {
		// Without diff name or SR hint, prefer harder std diffs instead of Easy/Normal
		score += bm.difficulty_rating >= 4 ? 0.08 : 0.02;
	}

	if (source.mapper) {
		const mapperScore = tokenSimilarity(source.mapper, set.creator);
		score += mapperScore * 0.12;
	}

	if (source.sr !== undefined && source.sr > 0 && parsed.diff) {
		const srDiff = Math.abs(bm.difficulty_rating - source.sr);
		if (srDiff <= 0.3) score += 0.06;
		else if (srDiff > 1.5) score -= 0.1;
	}

	return Math.max(0, Math.min(1, Number(score.toFixed(3))));
}

async function enrichPlayersPass(
	tournaments: Tournament[],
	entities: TournamentEntitiesOverride,
	enricher: PlayerEnricher,
	force: boolean
): Promise<{
	totalCandidates: number;
	resolvedCount: number;
	apiCalls: number;
	unresolved: string[];
}> {
	const existingPlayers = entities.players ?? {};
	const lookupByKey = new Map<string, { key: string; entry: PlayerEntityOverride }>();
	for (const [k, entry] of Object.entries(existingPlayers)) {
		const nk = normalizeEntityKey(k);
		lookupByKey.set(nk, { key: k, entry });
		if (entry.username) {
			lookupByKey.set(normalizeEntityKey(entry.username), { key: k, entry });
		}
		for (const alias of entry.aliases ?? []) {
			lookupByKey.set(normalizeEntityKey(alias), { key: k, entry });
		}
	}

	// Seed PlayerEnricher from all already-populated tournament entries first
	for (const t of tournaments) {
		for (const s of t.standings) {
			for (const p of s.players) {
				enricher.recordKnownPlayer(p.uid, p.username, p.countryCode);
			}
		}
		for (const g of t.staff ?? []) {
			for (const p of g.players) {
				enricher.recordKnownPlayer(p.uid, p.username, p.countryCode);
			}
		}
		for (const q of t.qualifiers ?? []) {
			enricher.recordKnownPlayer(q.uid, q.username, q.countryCode);
		}
	}

	// Collect unique players missing uid or countryCode
	const toResolve = new Map<string, { username: string; uid?: number; countryCode?: string }>();
	const recordMissing = (username: string, uid?: number, countryCode?: string) => {
		const trimmed = username.trim();
		if (!trimmed || /^(tbd|bye|-|n\/a|\?+)$/i.test(trimmed)) return;
		const key = normalizeEntityKey(trimmed);
		const existing = toResolve.get(key);
		if (!existing) {
			toResolve.set(key, { username: trimmed, uid, countryCode });
		} else {
			if (!existing.uid && uid) existing.uid = uid;
			if (!existing.countryCode && countryCode) existing.countryCode = countryCode;
		}
	};

	for (const t of tournaments) {
		const teamNames = new Set(
			t.standings.map((s) => (s.teamName ? normalizeEntityKey(s.teamName) : '')).filter(Boolean)
		);
		for (const s of t.standings) {
			for (const p of s.players) {
				if (!p.uid || !p.countryCode) {
					recordMissing(p.username, p.uid, p.countryCode);
				}
			}
		}
		for (const g of t.staff ?? []) {
			for (const p of g.players) {
				if (!p.uid || !p.countryCode) {
					recordMissing(p.username, p.uid, p.countryCode);
				}
			}
		}
		for (const q of t.qualifiers ?? []) {
			// Skip qualifier entries that represent whole teams rather than individual players
			if (teamNames.has(normalizeEntityKey(q.username))) continue;
			if (!q.uid || !q.countryCode) {
				recordMissing(q.username, q.uid, q.countryCode);
			}
		}
	}

	let resolvedCount = 0;
	let apiCalls = 0;
	const unresolved: string[] = [];

	for (const [normKey, candidate] of toResolve) {
		const existingRec = lookupByKey.get(normKey);
		const existingEntry = existingRec?.entry;

		// Preserve manual / already-complete entity overrides unless --force
		if (!force && existingEntry?.uid && existingEntry?.countryCode) {
			continue;
		}

		const targetUid = candidate.uid ?? existingEntry?.uid;
		const targetName = existingEntry?.username ?? candidate.username;
		const cachedBefore = !force ? enricher.lookupCached(targetUid, targetName) : undefined;

		let profile = await enricher.fetchProfile(targetUid, targetName, force);
		if (!cachedBefore) {
			apiCalls++;
			await sleep(125);
		}

		// If lookup by username failed and there's a different normalized name or trailing markers, try clean fallback
		if (!profile && !targetUid && /[()[\]]/.test(targetName)) {
			const stripped = targetName.replace(/\s*[([][^\])]*[\])]\s*/g, ' ').trim();
			if (stripped && stripped !== targetName) {
				const cachedAlt = !force ? enricher.lookupCached(undefined, stripped) : undefined;
				profile = await enricher.fetchProfile(undefined, stripped, force);
				if (!cachedAlt) {
					apiCalls++;
					await sleep(125);
				}
			}
		}

		if (profile?.uid || profile?.countryCode) {
			const targetKey = existingRec?.key ?? normKey;
			const merged: PlayerEntityOverride = {
				...(existingEntry ?? {}),
				uid: existingEntry?.uid ?? profile.uid,
				username: existingEntry?.username ?? profile.username ?? candidate.username,
				...((existingEntry?.countryCode ?? profile.countryCode)
					? { countryCode: existingEntry?.countryCode ?? profile.countryCode }
					: {}),
				...(existingEntry?.aliases?.length
					? { aliases: existingEntry.aliases }
					: targetKey !== normalizeEntityKey(profile.username)
						? { aliases: [candidate.username] }
						: {})
			};
			existingPlayers[targetKey] = merged;
			resolvedCount++;
		} else if (!existingEntry?.uid) {
			unresolved.push(candidate.username);
		}
	}

	entities.players = Object.fromEntries(
		Object.entries(existingPlayers).sort(([a], [b]) => a.localeCompare(b))
	);
	enricher.save();

	return {
		totalCandidates: toResolve.size,
		resolvedCount,
		apiCalls,
		unresolved: unresolved.sort((a, b) => a.localeCompare(b))
	};
}

async function enrichBeatmapsPass(
	tournaments: Tournament[],
	entities: TournamentEntitiesOverride,
	token: string,
	force: boolean
): Promise<{
	idEnriched: number;
	searchMatched: number;
	unresolved: NonNullable<NonNullable<TournamentEntitiesOverride['review']>['unresolvedBeatmaps']>;
}> {
	const existingBeatmaps = entities.beatmaps ?? {};
	const headers = {
		Accept: 'application/json',
		Authorization: `Bearer ${token}`
	};

	const mapsById = new Map<number, TournamentMappoolMap[]>();
	const linklessByTitle = new Map<string, TournamentMappoolMap>();

	for (const t of tournaments) {
		for (const round of t.mappools ?? []) {
			for (const m of round.maps) {
				const titleKey = normalizeBeatmapKey(m.title);
				const byTitle = existingBeatmaps[titleKey];
				const byId = m.beatmapId ? existingBeatmaps[`b:${m.beatmapId}`] : undefined;

				if (m.beatmapId) {
					const alreadyFull =
						!force && hasCompleteBeatmapMetadata(m) && hasCompleteBeatmapMetadata(byId ?? byTitle);
					if (!alreadyFull) {
						const arr = mapsById.get(m.beatmapId) ?? [];
						arr.push(m);
						mapsById.set(m.beatmapId, arr);
					}
				} else if (m.title.trim()) {
					if (!force && (byTitle?.beatmapId || byTitle?.confidence === 'manual')) {
						continue;
					}
					if (!linklessByTitle.has(titleKey)) {
						linklessByTitle.set(titleKey, m);
					}
				}
			}
		}
	}

	let idEnriched = 0;
	const ids = [...mapsById.keys()];
	for (let i = 0; i < ids.length; i += 50) {
		const chunk = ids.slice(i, i + 50);
		const qs = chunk.map((id) => `ids[]=${id}`).join('&');
		const res = await fetch(`https://osu.ppy.sh/api/v2/beatmaps?${qs}`, {
			headers,
			signal: AbortSignal.timeout(15_000)
		});
		if (!res.ok) {
			console.warn(`osu! API batch beatmaps failed: HTTP ${res.status}`);
			continue;
		}
		const payload = (await res.json()) as { beatmaps?: OsuApiBeatmap[] };
		for (const bm of payload.beatmaps ?? []) {
			const setInfo = bm.beatmapset ?? { id: bm.beatmapset_id };
			const ov = toBeatmapOverride(bm, setInfo, 'exact');

			const idKey = `b:${bm.id}`;
			if (existingBeatmaps[idKey]?.confidence !== 'manual' || force) {
				existingBeatmaps[idKey] = ov;
			}
			for (const srcMap of mapsById.get(bm.id) ?? []) {
				const tk = normalizeBeatmapKey(srcMap.title);
				if (existingBeatmaps[tk]?.confidence !== 'manual' || force) {
					existingBeatmaps[tk] = ov;
				}
			}
			idEnriched++;
		}
		if (i + 50 < ids.length) await sleep(200);
	}

	let searchMatched = 0;
	const unresolved: NonNullable<
		NonNullable<TournamentEntitiesOverride['review']>['unresolvedBeatmaps']
	> = [];

	for (const [titleKey, srcMap] of linklessByTitle) {
		if (!srcMap.title.trim() || /^(tbd|n\/a|-+|\?+)$/i.test(srcMap.title.trim())) continue;
		const parsed = parseMapTitle(srcMap.title);
		const queryText = parsed.artist ? `${parsed.artist} ${parsed.title}` : parsed.title;
		const searchUrl = `https://osu.ppy.sh/api/v2/beatmapsets/search?q=${encodeURIComponent(queryText)}&s=any&m=0`;

		const res = await fetch(searchUrl, {
			headers,
			signal: AbortSignal.timeout(15_000)
		});
		await sleep(260);

		if (!res.ok) {
			unresolved.push({ key: titleKey, title: srcMap.title, candidates: [] });
			continue;
		}

		const data = (await res.json()) as { beatmapsets?: OsuApiBeatmapsetSearchItem[] };
		const candidates: Array<{
			score: number;
			set: OsuApiBeatmapsetSearchItem;
			bm: OsuApiBeatmap;
		}> = [];

		for (const set of (data.beatmapsets ?? []).slice(0, 10)) {
			const stdMaps = (set.beatmaps ?? []).filter((b) => b.mode === 'osu');
			for (const bm of stdMaps) {
				const score = scoreBeatmapCandidate(srcMap, parsed, set, bm);
				candidates.push({ score, set, bm });
			}
		}

		candidates.sort((a, b) => b.score - a.score);
		const best = candidates[0];

		if (best && best.score >= 0.78) {
			if (existingBeatmaps[titleKey]?.confidence !== 'manual' || force) {
				existingBeatmaps[titleKey] = toBeatmapOverride(best.bm, best.set, 'high');
			}
			searchMatched++;
		} else {
			unresolved.push({
				key: titleKey,
				title: srcMap.title,
				candidates: candidates.slice(0, 3).map((c) => ({
					beatmapId: c.bm.id,
					beatmapsetId: c.set.id,
					label: `${c.set.artist} - ${c.set.title} [${c.bm.version}] (${c.set.creator})`,
					score: c.score
				}))
			});
		}
	}

	entities.beatmaps = Object.fromEntries(
		Object.entries(existingBeatmaps).sort(([a], [b]) => a.localeCompare(b))
	);

	return { idEnriched, searchMatched, unresolved };
}

async function main() {
	const opts = parseCliArgs(process.argv.slice(2));
	const rootDir = path.resolve(import.meta.dirname, '..');
	const dataDir = path.join(rootDir, 'data', 'tournaments');
	const entitiesPath = path.join(dataDir, 'overrides', 'entities.json');

	if (!fs.existsSync(dataDir)) {
		console.error(`Tournament data directory not found: ${dataDir}`);
		process.exitCode = 1;
		return;
	}

	const files = fs
		.readdirSync(dataDir)
		.filter((f) => /^oddt-\d+\.json$/i.test(f))
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

	const tournaments: Tournament[] = [];
	for (const file of files) {
		const slug = file.replace(/\.json$/i, '');
		if (opts.only && slug !== opts.only) continue;
		const raw = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf-8'));
		tournaments.push(v.parse(TournamentSchema, raw));
	}

	if (tournaments.length === 0) {
		console.error(
			opts.only ? `No tournament matched --only ${opts.only}` : 'No tournament JSONs found.'
		);
		process.exitCode = 1;
		return;
	}

	const entities = loadEntitiesFile(entitiesPath);
	const enricher = new PlayerEnricher(dataDir);

	if (!opts.mapsOnly) {
		const pStats = await enrichPlayersPass(tournaments, entities, enricher, opts.force);
		if (!entities.review) entities.review = {};
		entities.review.unresolvedPlayers = pStats.unresolved;
		console.log(
			`Players: ${pStats.resolvedCount}/${pStats.totalCandidates} resolved (${pStats.apiCalls} API calls, ${pStats.unresolved.length} unresolved)`
		);
	}

	if (!opts.playersOnly) {
		const clientId = process.env.OSU_CLIENT_ID;
		const clientSecret = process.env.OSU_CLIENT_SECRET;
		if (!clientId || !clientSecret) {
			console.warn('Skipping beatmap enrichment: OSU_CLIENT_ID / OSU_CLIENT_SECRET missing.');
		} else {
			const token = await fetchOsuAccessToken(clientId, clientSecret);
			const bStats = await enrichBeatmapsPass(tournaments, entities, token, opts.force);
			if (!entities.review) entities.review = {};
			entities.review.unresolvedBeatmaps = bStats.unresolved;
			console.log(
				`Beatmaps: ${bStats.idEnriched} ID-enriched, ${bStats.searchMatched} search-matched, ${bStats.unresolved.length} in review`
			);
		}
	}

	const validatedEntities = v.parse(TournamentEntitiesOverrideSchema, entities);
	writeJsonAtomic(entitiesPath, validatedEntities);
	console.log(`Saved overrides to ${path.relative(rootDir, entitiesPath)}`);
}

main().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
