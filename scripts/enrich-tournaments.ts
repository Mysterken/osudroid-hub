import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	TournamentSchema,
	type Tournament,
	type TournamentMatch,
	type TournamentMatchMapScore,
	type TournamentMappoolMap
} from '../src/lib/models/tournament.ts';
import {
	correctEditionPlayers,
	normalizeBeatmapKey,
	normalizeEntityKey,
	TournamentEditionOverrideSchema,
	TournamentEntitiesOverrideSchema,
	type BeatmapEntityOverride,
	type PlayerEntityOverride,
	type TournamentEditionOverride,
	type TournamentEntitiesOverride
} from '../src/lib/models/tournamentOverrides.ts';
import {
	correctRoomNames,
	finishedMisses,
	roomPlayerRow,
	rosterIds
} from './tournaments/misses.ts';
import { PlayerEnricher } from './tournaments/playerEnricher.ts';

interface CliOptions {
	only?: string;
	playersOnly: boolean;
	mapsOnly: boolean;
	matchesOnly: boolean;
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
		matchesOnly: false,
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
		} else if (arg === '--matches-only') {
			opts.matchesOnly = true;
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

function computeDiffScore(
	source: TournamentMappoolMap,
	parsed: { artist?: string; title: string; diff?: string },
	bm: OsuApiBeatmap
): number {
	if (parsed.diff) return tokenSimilarity(parsed.diff, bm.version) * 0.22;
	if (source.sr !== undefined && source.sr > 0) {
		const srDiff = Math.abs(bm.difficulty_rating - source.sr);
		if (srDiff <= 0.25) return 0.22;
		return srDiff <= 0.6 ? 0.12 : 0;
	}
	return bm.difficulty_rating >= 4 ? 0.08 : 0.02;
}

function computeSrAdjustment(
	source: TournamentMappoolMap,
	parsed: { diff?: string },
	bm: OsuApiBeatmap
): number {
	if (source.sr === undefined || source.sr <= 0 || !parsed.diff) return 0;
	const srDiff = Math.abs(bm.difficulty_rating - source.sr);
	if (srDiff <= 0.3) return 0.06;
	return srDiff > 1.5 ? -0.1 : 0;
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

	const artistScore = parsed.artist
		? Math.max(
				tokenSimilarity(parsed.artist, set.artist),
				set.artist_unicode ? tokenSimilarity(parsed.artist, set.artist_unicode) : 0
			) * 0.25
		: 0.12;

	const mapperScore = source.mapper ? tokenSimilarity(source.mapper, set.creator) * 0.12 : 0;
	const score =
		titleScore * 0.45 +
		artistScore +
		computeDiffScore(source, parsed, bm) +
		mapperScore +
		computeSrAdjustment(source, parsed, bm);

	return Math.max(0, Math.min(1, Number(score.toFixed(3))));
}

function buildExistingPlayerLookup(
	existingPlayers: Record<string, PlayerEntityOverride>
): Map<string, { key: string; entry: PlayerEntityOverride }> {
	const lookupByKey = new Map<string, { key: string; entry: PlayerEntityOverride }>();
	for (const [k, entry] of Object.entries(existingPlayers)) {
		lookupByKey.set(normalizeEntityKey(k), { key: k, entry });
		if (entry.username) {
			lookupByKey.set(normalizeEntityKey(entry.username), { key: k, entry });
		}
		for (const alias of entry.aliases ?? []) {
			lookupByKey.set(normalizeEntityKey(alias), { key: k, entry });
		}
	}
	return lookupByKey;
}

function seedEnricherFromTournaments(tournaments: Tournament[], enricher: PlayerEnricher): void {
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
}

interface MissingPlayerCandidate {
	username: string;
	uid?: number;
	countryCode?: string;
}

function collectMissingPlayers(tournaments: Tournament[]): Map<string, MissingPlayerCandidate> {
	const toResolve = new Map<string, MissingPlayerCandidate>();

	const recordMissing = (username: string, uid?: number, countryCode?: string) => {
		const trimmed = username.trim();
		if (!trimmed || /^(tbd|bye|-|n\/a|\?+)$/i.test(trimmed)) return;
		const key = normalizeEntityKey(trimmed);
		const existing = toResolve.get(key);
		if (!existing) {
			toResolve.set(key, { username: trimmed, uid, countryCode });
			return;
		}
		if (!existing.uid && uid) existing.uid = uid;
		if (!existing.countryCode && countryCode) existing.countryCode = countryCode;
	};

	const scanPlayers = (
		players: Array<{ username: string; uid?: number; countryCode?: string }>
	) => {
		for (const p of players) {
			if (!p.uid || !p.countryCode) recordMissing(p.username, p.uid, p.countryCode);
		}
	};

	for (const t of tournaments) {
		const teamNames = new Set(
			t.standings.map((s) => (s.teamName ? normalizeEntityKey(s.teamName) : '')).filter(Boolean)
		);
		for (const s of t.standings) scanPlayers(s.players);
		for (const g of t.staff ?? []) scanPlayers(g.players);
		for (const q of t.qualifiers ?? []) {
			if (teamNames.has(normalizeEntityKey(q.username))) continue;
			if (!q.uid || !q.countryCode) recordMissing(q.username, q.uid, q.countryCode);
		}
	}

	return toResolve;
}

async function fetchProfileWithRateLimit(
	enricher: PlayerEnricher,
	uid: number | undefined,
	username: string,
	force: boolean
): Promise<{ profile: Awaited<ReturnType<PlayerEnricher['fetchProfile']>>; calledApi: boolean }> {
	const cachedBefore = !force ? enricher.lookupCached(uid, username) : undefined;
	const profile = await enricher.fetchProfile(uid, username, force);
	if (!cachedBefore) {
		await sleep(125);
		return { profile, calledApi: true };
	}
	return { profile, calledApi: false };
}

function buildMergedPlayerOverride(
	normKey: string,
	candidate: MissingPlayerCandidate,
	existingRec: { key: string; entry: PlayerEntityOverride } | undefined,
	profile: NonNullable<Awaited<ReturnType<PlayerEnricher['fetchProfile']>>>
): { targetKey: string; merged: PlayerEntityOverride } {
	const existingEntry = existingRec?.entry;
	const targetKey = existingRec?.key ?? normKey;
	const countryCode = existingEntry?.countryCode ?? profile.countryCode;
	const aliases = existingEntry?.aliases?.length
		? existingEntry.aliases
		: targetKey !== normalizeEntityKey(profile.username)
			? [candidate.username]
			: undefined;

	return {
		targetKey,
		merged: {
			...existingEntry,
			uid: existingEntry?.uid ?? profile.uid,
			username: existingEntry?.username ?? profile.username ?? candidate.username,
			...(countryCode ? { countryCode } : {}),
			...(aliases ? { aliases } : {})
		}
	};
}

async function resolvePlayerCandidate(
	normKey: string,
	candidate: MissingPlayerCandidate,
	existingRec: { key: string; entry: PlayerEntityOverride } | undefined,
	enricher: PlayerEnricher,
	force: boolean
): Promise<{
	targetKey?: string;
	merged?: PlayerEntityOverride;
	apiCalls: number;
	unresolved?: string;
}> {
	const existingEntry = existingRec?.entry;
	if (!force && existingEntry?.uid && existingEntry?.countryCode) {
		return { apiCalls: 0 };
	}

	const targetUid = candidate.uid ?? existingEntry?.uid;
	const targetName = existingEntry?.username ?? candidate.username;
	const initial = await fetchProfileWithRateLimit(enricher, targetUid, targetName, force);
	let profile = initial.profile;
	let apiCalls = initial.calledApi ? 1 : 0;

	if (!profile && !targetUid && /[()[\]]/.test(targetName)) {
		const stripped = targetName.replace(/\s*[([][^\])]*[\])]\s*/g, ' ').trim();
		if (stripped && stripped !== targetName) {
			const alt = await fetchProfileWithRateLimit(enricher, undefined, stripped, force);
			profile = alt.profile;
			if (alt.calledApi) apiCalls++;
		}
	}

	if (!profile?.uid && !profile?.countryCode) {
		return { apiCalls, unresolved: existingEntry?.uid ? undefined : candidate.username };
	}

	return { apiCalls, ...buildMergedPlayerOverride(normKey, candidate, existingRec, profile) };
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
	const lookupByKey = buildExistingPlayerLookup(existingPlayers);
	seedEnricherFromTournaments(tournaments, enricher);
	const toResolve = collectMissingPlayers(tournaments);

	let resolvedCount = 0;
	let apiCalls = 0;
	const unresolved: string[] = [];

	for (const [normKey, candidate] of toResolve) {
		const result = await resolvePlayerCandidate(
			normKey,
			candidate,
			lookupByKey.get(normKey),
			enricher,
			force
		);
		apiCalls += result.apiCalls;
		if (result.targetKey && result.merged) {
			existingPlayers[result.targetKey] = result.merged;
			resolvedCount++;
		} else if (result.unresolved) {
			unresolved.push(result.unresolved);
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

function collectBeatmapWorklists(
	tournaments: Tournament[],
	existingBeatmaps: Record<string, BeatmapEntityOverride>,
	force: boolean
): {
	mapsById: Map<number, TournamentMappoolMap[]>;
	linklessByTitle: Map<string, TournamentMappoolMap>;
} {
	const mapsById = new Map<number, TournamentMappoolMap[]>();
	const linklessByTitle = new Map<string, TournamentMappoolMap>();

	for (const t of tournaments) {
		for (const round of t.mappools ?? []) {
			for (const m of round.maps) {
				const titleKey = normalizeBeatmapKey(m.title);
				const byTitle = existingBeatmaps[titleKey];
				if (m.beatmapId) {
					const byId = existingBeatmaps[`b:${m.beatmapId}`];
					const alreadyFull =
						!force && hasCompleteBeatmapMetadata(m) && hasCompleteBeatmapMetadata(byId ?? byTitle);
					if (!alreadyFull) {
						const arr = mapsById.get(m.beatmapId) ?? [];
						arr.push(m);
						mapsById.set(m.beatmapId, arr);
					}
				} else if (
					m.title.trim() &&
					(force || (!byTitle?.beatmapId && byTitle?.confidence !== 'manual')) &&
					!linklessByTitle.has(titleKey)
				) {
					linklessByTitle.set(titleKey, m);
				}
			}
		}
	}

	return { mapsById, linklessByTitle };
}

async function enrichBeatmapsById(
	mapsById: Map<number, TournamentMappoolMap[]>,
	existingBeatmaps: Record<string, BeatmapEntityOverride>,
	headers: Record<string, string>,
	force: boolean
): Promise<number> {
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
			const ov = toBeatmapOverride(bm, bm.beatmapset ?? { id: bm.beatmapset_id }, 'exact');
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

	return idEnriched;
}

type UnresolvedBeatmapList = NonNullable<
	NonNullable<TournamentEntitiesOverride['review']>['unresolvedBeatmaps']
>;

async function searchSingleBeatmap(
	srcMap: TournamentMappoolMap,
	headers: Record<string, string>
): Promise<Array<{ score: number; set: OsuApiBeatmapsetSearchItem; bm: OsuApiBeatmap }> | null> {
	const parsed = parseMapTitle(srcMap.title);
	const queryText = parsed.artist ? `${parsed.artist} ${parsed.title}` : parsed.title;
	const searchUrl = `https://osu.ppy.sh/api/v2/beatmapsets/search?q=${encodeURIComponent(queryText)}&s=any&m=0`;

	const res = await fetch(searchUrl, { headers, signal: AbortSignal.timeout(15_000) });
	await sleep(260);
	if (!res.ok) return null;

	const data = (await res.json()) as { beatmapsets?: OsuApiBeatmapsetSearchItem[] };
	const candidates: Array<{ score: number; set: OsuApiBeatmapsetSearchItem; bm: OsuApiBeatmap }> =
		[];

	for (const set of (data.beatmapsets ?? []).slice(0, 10)) {
		for (const bm of (set.beatmaps ?? []).filter((b) => b.mode === 'osu')) {
			candidates.push({ score: scoreBeatmapCandidate(srcMap, parsed, set, bm), set, bm });
		}
	}

	return candidates.sort((a, b) => b.score - a.score);
}

async function enrichBeatmapsBySearch(
	linklessByTitle: Map<string, TournamentMappoolMap>,
	existingBeatmaps: Record<string, BeatmapEntityOverride>,
	headers: Record<string, string>,
	force: boolean
): Promise<{ searchMatched: number; unresolved: UnresolvedBeatmapList }> {
	let searchMatched = 0;
	const unresolved: UnresolvedBeatmapList = [];

	for (const [titleKey, srcMap] of linklessByTitle) {
		const trimmedTitle = srcMap.title.trim();
		if (!trimmedTitle || /^(tbd|n\/a|-+|\?+)$/i.test(trimmedTitle)) continue;

		const candidates = await searchSingleBeatmap(srcMap, headers);
		if (!candidates) {
			unresolved.push({ key: titleKey, title: srcMap.title, candidates: [] });
			continue;
		}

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

	return { searchMatched, unresolved };
}

async function enrichBeatmapsPass(
	tournaments: Tournament[],
	entities: TournamentEntitiesOverride,
	token: string,
	force: boolean
): Promise<{
	idEnriched: number;
	searchMatched: number;
	unresolved: UnresolvedBeatmapList;
}> {
	const existingBeatmaps = entities.beatmaps ?? {};
	const headers = { Accept: 'application/json', Authorization: `Bearer ${token}` };
	const { mapsById, linklessByTitle } = collectBeatmapWorklists(
		tournaments,
		existingBeatmaps,
		force
	);

	const idEnriched = await enrichBeatmapsById(mapsById, existingBeatmaps, headers, force);
	const { searchMatched, unresolved } = await enrichBeatmapsBySearch(
		linklessByTitle,
		existingBeatmaps,
		headers,
		force
	);

	entities.beatmaps = Object.fromEntries(
		Object.entries(existingBeatmaps).sort(([a], [b]) => a.localeCompare(b))
	);

	return { idEnriched, searchMatched, unresolved };
}

interface NormalizedHistoryScore {
	userId: number;
	userName: string;
	score: number;
	miss?: number;
	team: string | null;
}

interface NormalizedHistorySession {
	id: number;
	mapName: string;
	scores: NormalizedHistoryScore[];
}

interface NormalizedMatchHistoryRoom {
	roomName?: string;
	sessions: NormalizedHistorySession[];
}

function loadEditionOverrideFile(filePath: string): TournamentEditionOverride {
	if (!fs.existsSync(filePath)) return {};
	try {
		const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
		return v.parse(TournamentEditionOverrideSchema, raw);
	} catch (err) {
		console.warn(`Failed to parse existing ${filePath}; starting fresh:`, err);
		return {};
	}
}

function resolveMatchHistoryApiUrl(mpLink?: string): string | null {
	if (!mpLink) return null;
	const kansenMatch = mpLink.match(
		/osudroid\.kansenindex\.dev\/spectator\/match_history\?id=(\d+)/i
	);
	if (kansenMatch) {
		return `https://osudroid.kansenindex.dev/api/tournament/getrooms_history?id=${kansenMatch[1]}`;
	}
	const droidppMatch = mpLink.match(/droidpp\.osudroid\.moe\/match_history\/(\d+)/i);
	if (droidppMatch) {
		return `https://droidpp.osudroid.moe/api/tournament/getrooms_history?id=${droidppMatch[1]}`;
	}
	return null;
}

async function fetchMatchHistoryRoom(apiUrl: string): Promise<NormalizedMatchHistoryRoom | null> {
	const retryDelays = [5000, 10000, 20000];
	for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
		const res = await fetch(apiUrl, { signal: AbortSignal.timeout(12_000) });
		if (res.status === 429 && attempt < retryDelays.length) {
			const waitMs = retryDelays[attempt];
			console.warn(`Rate limited (429) on ${apiUrl}; retrying in ${waitMs / 1000}s...`);
			await sleep(waitMs);
			continue;
		}
		if (!res.ok) {
			console.warn(`Match history fetch failed HTTP ${res.status}: ${apiUrl}`);
			return null;
		}

		const payload = (await res.json()) as unknown;
		const normalizeSessionList = (rawSessions: unknown[]): NormalizedHistorySession[] =>
			rawSessions
				.map((s) => {
					const obj = s as Record<string, unknown>;
					const rawScores = Array.isArray(obj.scores) ? obj.scores : [];
					return {
						id: Number(obj.id ?? 0),
						mapName: String(obj.mapName ?? obj.map_name ?? '').trim(),
						scores: rawScores.map((sc) => {
							const r = sc as Record<string, unknown>;
							const teamVal = r.team;
							return {
								userId: Number(r.userId ?? r.user_id ?? 0),
								userName: String(r.userName ?? r.user_name ?? '').trim(),
								score: Number(r.score ?? 0),
								miss: finishedMisses(r, rawScores as Record<string, unknown>[]),
								team: teamVal === null || teamVal === undefined ? null : String(teamVal)
							};
						})
					};
				})
				.sort((a, b) => a.id - b.id);

		if (Array.isArray(payload)) {
			return { sessions: normalizeSessionList(payload) };
		}
		if (payload && typeof payload === 'object') {
			const obj = payload as Record<string, unknown>;
			const sessions = Array.isArray(obj.sessions) ? normalizeSessionList(obj.sessions) : [];
			return {
				roomName: typeof obj.name === 'string' ? obj.name : undefined,
				sessions
			};
		}
		return null;
	}
	return null;
}

function parseSessionMapName(mapName: string): {
	artist?: string;
	title: string;
	mapper?: string;
	diff?: string;
} {
	let working = mapName.trim();
	let diff: string | undefined;
	const diffMatch = working.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
	if (diffMatch) {
		working = diffMatch[1].trim();
		diff = diffMatch[2].trim();
	}
	let mapper: string | undefined;
	const mapperMatch = working.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
	if (mapperMatch) {
		working = mapperMatch[1].trim();
		mapper = mapperMatch[2].trim();
	}
	const sepMatch = working.match(/^(.+?)\s+[-–—]\s+(.+)$/);
	if (sepMatch) {
		return { artist: sepMatch[1].trim(), title: sepMatch[2].trim(), mapper, diff };
	}
	return { title: working, mapper, diff };
}

function matchSessionToPoolSlot(
	mapName: string,
	tournament: Tournament,
	matchRound: string
): string | undefined {
	const pools = tournament.mappools ?? [];
	if (!mapName || pools.length === 0) return undefined;

	const sessionParsed = parseSessionMapName(mapName);
	const normRound = matchRound
		.toLowerCase()
		.replace(/^(winners|losers)\s+/i, '')
		.trim();

	const roundPools = pools.filter((r) => {
		const rr = r.round.toLowerCase().trim();
		return rr === normRound || normRound.includes(rr) || rr.includes(normRound);
	});
	const searchPools = roundPools.length > 0 ? roundPools : pools;

	const scorePools = (candidatePools: typeof pools) => {
		let bestSlot: string | undefined;
		let bestScore = 0;

		for (const round of candidatePools) {
			for (const poolMap of round.maps) {
				const poolParsed = parseMapTitle(poolMap.title);
				const titleScore = tokenSimilarity(sessionParsed.title, poolParsed.title);
				let score = titleScore * 0.52;

				if (sessionParsed.artist && poolParsed.artist) {
					score += tokenSimilarity(sessionParsed.artist, poolParsed.artist) * 0.23;
				} else {
					score += 0.1;
				}

				if (sessionParsed.diff && poolParsed.diff) {
					score += tokenSimilarity(sessionParsed.diff, poolParsed.diff) * 0.18;
				} else if (!poolParsed.diff) {
					score += 0.08;
				}

				if (sessionParsed.mapper && poolMap.mapper) {
					score += tokenSimilarity(sessionParsed.mapper, poolMap.mapper) * 0.07;
				}

				if (score > bestScore) {
					bestScore = score;
					bestSlot = poolMap.slot;
				}
			}
		}

		return bestScore >= 0.58 ? bestSlot : undefined;
	};

	return scorePools(searchPools) ?? (searchPools !== pools ? scorePools(pools) : undefined);
}

interface BuiltSession {
	id: number;
	mapName: string;
	slot?: string;
	scoreA: number;
	scoreB: number;
	winner?: 'A' | 'B';
	playerScoresA: ReturnType<typeof roomPlayerRow>[];
	playerScoresB: ReturnType<typeof roomPlayerRow>[];
}

interface RoomMatchers {
	toRow: (sc: NormalizedHistoryScore) => ReturnType<typeof roomPlayerRow>;
	isRefRow: (sc: NormalizedHistoryScore) => boolean;
	matchesSide: (sc: NormalizedHistoryScore) => 'A' | 'B' | null;
}

function buildSideIdentitySets(
	teamName: string,
	uid: number | undefined,
	players?: TournamentMatch['playersA']
): { names: Set<string>; uids: Set<number> } {
	const names = new Set<string>([normalizeEntityKey(teamName)]);
	const uids = new Set<number>(uid ? [uid] : []);
	for (const p of players ?? []) {
		names.add(normalizeEntityKey(p.username));
		if (p.uid) uids.add(p.uid);
	}
	return { names, uids };
}

function buildRoomMatchers(
	match: TournamentMatch,
	room: NormalizedMatchHistoryRoom,
	idOf: ReturnType<typeof rosterIds>
): RoomMatchers {
	const refNames = new Set(
		(match.referee ?? '')
			.split(/[,/&]+/)
			.map((r) => normalizeEntityKey(r))
			.filter(Boolean)
	);
	const refUidMatch = room.roomName?.match(/Ref:(\d+)/i);
	const refUid = refUidMatch ? Number(refUidMatch[1]) : undefined;
	const sideA = buildSideIdentitySets(match.teamA, match.uidA, match.playersA);
	const sideB = buildSideIdentitySets(match.teamB, match.uidB, match.playersB);

	return {
		toRow: (sc) => roomPlayerRow(sc, idOf),
		isRefRow: (sc) =>
			sc.score === 0 &&
			((refUid !== undefined && sc.userId === refUid) ||
				refNames.has(normalizeEntityKey(sc.userName))),
		matchesSide: (sc) => {
			const norm = normalizeEntityKey(sc.userName);
			if (sideA.uids.has(sc.userId) || sideA.names.has(norm)) return 'A';
			if (sideB.uids.has(sc.userId) || sideB.names.has(norm)) return 'B';
			return null;
		}
	};
}

function countTeamAlignmentVotes(
	nonEmpty: NormalizedMatchHistoryRoom['sessions'],
	matchers: RoomMatchers
): { directScore: number; swappedScore: number } {
	let directScore = 0;
	let swappedScore = 0;
	for (const s of nonEmpty) {
		for (const sc of s.scores) {
			if (sc.userId <= 1 || matchers.isRefRow(sc)) continue;
			const side = matchers.matchesSide(sc);
			if (!side) continue;
			const isDirect = (sc.team === '0' && side === 'A') || (sc.team === '1' && side === 'B');
			if (isDirect) directScore++;
			else if (sc.team === '0' || sc.team === '1') swappedScore++;
		}
	}
	return { directScore, swappedScore };
}

function isRedBlueSwappedByFinalScore(
	nonEmpty: NormalizedMatchHistoryRoom['sessions'],
	match: TournamentMatch
): boolean {
	if (match.scoreA === match.scoreB) return false;
	let redWins = 0;
	let blueWins = 0;
	for (const s of nonEmpty) {
		const r = s.scores.find((x) => x.userId === 0)?.score ?? 0;
		const b = s.scores.find((x) => x.userId === 1)?.score ?? 0;
		if (r > b) redWins++;
		else if (b > r) blueWins++;
	}
	return redWins === match.scoreB && blueWins === match.scoreA;
}

function resolveTeamSideMapping(
	nonEmpty: NormalizedMatchHistoryRoom['sessions'],
	match: TournamentMatch,
	matchers: RoomMatchers
): { teamZeroSide: 'A' | 'B'; teamOneSide: 'A' | 'B' } {
	const { directScore, swappedScore } = countTeamAlignmentVotes(nonEmpty, matchers);
	const swapped =
		swappedScore > directScore ||
		(directScore === 0 && swappedScore === 0 && isRedBlueSwappedByFinalScore(nonEmpty, match));
	return swapped
		? { teamZeroSide: 'B', teamOneSide: 'A' }
		: { teamZeroSide: 'A', teamOneSide: 'B' };
}

function toBuiltSession(
	s: NormalizedMatchHistoryRoom['sessions'][number],
	slot: string | undefined,
	scoreA: number,
	scoreB: number,
	playerScoresA: BuiltSession['playerScoresA'],
	playerScoresB: BuiltSession['playerScoresB']
): BuiltSession | null {
	if (scoreA === 0 && scoreB === 0) return null;
	const winner =
		scoreA !== scoreB ? (scoreA > scoreB ? ('A' as const) : ('B' as const)) : undefined;
	return {
		id: s.id,
		mapName: s.mapName,
		...(slot ? { slot } : {}),
		scoreA,
		scoreB,
		...(winner ? { winner } : {}),
		playerScoresA,
		playerScoresB
	};
}

function buildTeamModeSession(
	s: NormalizedMatchHistoryRoom['sessions'][number],
	slot: string | undefined,
	teamZeroSide: 'A' | 'B',
	teamOneSide: 'A' | 'B',
	matchers: RoomMatchers
): BuiltSession | null {
	const playersA: BuiltSession['playerScoresA'] = [];
	const playersB: BuiltSession['playerScoresB'] = [];

	for (const sc of s.scores) {
		if (sc.userId <= 1 || matchers.isRefRow(sc)) continue;
		const side =
			sc.team === '0' ? teamZeroSide : sc.team === '1' ? teamOneSide : matchers.matchesSide(sc);
		const entry = matchers.toRow(sc);
		if (side === 'A') playersA.push(entry);
		else if (side === 'B') playersB.push(entry);
	}

	const sumA = playersA.reduce((sum, p) => sum + p.score, 0);
	const sumB = playersB.reduce((sum, p) => sum + p.score, 0);
	const rawZero = s.scores.find((x) => x.userId === 0)?.score;
	const rawOne = s.scores.find((x) => x.userId === 1)?.score;
	const scoreA = teamZeroSide === 'A' ? (rawZero ?? sumA) : (rawOne ?? sumA);
	const scoreB = teamZeroSide === 'B' ? (rawZero ?? sumB) : (rawOne ?? sumB);

	return toBuiltSession(s, slot, scoreA, scoreB, playersA, playersB);
}

function buildHeadToHeadSession(
	s: NormalizedMatchHistoryRoom['sessions'][number],
	slot: string | undefined,
	matchers: RoomMatchers
): BuiltSession | null {
	const playersA: BuiltSession['playerScoresA'] = [];
	const playersB: BuiltSession['playerScoresB'] = [];
	const unknownPlayers: NormalizedHistoryScore[] = [];

	for (const sc of s.scores) {
		if (sc.userId <= 1 || matchers.isRefRow(sc)) continue;
		const side = matchers.matchesSide(sc);
		const entry = matchers.toRow(sc);
		if (side === 'A') playersA.push(entry);
		else if (side === 'B') playersB.push(entry);
		else unknownPlayers.push(sc);
	}

	if (unknownPlayers.length === 1) {
		const u = unknownPlayers[0];
		const entry = matchers.toRow(u);
		if (playersA.length === 1 && playersB.length === 0) playersB.push(entry);
		else if (playersB.length === 1 && playersA.length === 0) playersA.push(entry);
	}

	const scoreA = playersA.reduce((sum, p) => sum + p.score, 0);
	const scoreB = playersB.reduce((sum, p) => sum + p.score, 0);
	return toBuiltSession(s, slot, scoreA, scoreB, playersA, playersB);
}

function filterExtraSessions(built: BuiltSession[], expectedCount: number): BuiltSession[] {
	let filtered = built;

	if (filtered.length > expectedCount) {
		const collapsed = filtered.filter((curr, i) => {
			const next = filtered[i + 1];
			return !next || next.mapName.toLowerCase() !== curr.mapName.toLowerCase();
		});
		if (collapsed.length >= expectedCount) filtered = collapsed;
	}

	if (filtered.length > expectedCount) {
		const poolOnly = filtered.filter((s) => Boolean(s.slot));
		if (poolOnly.length >= expectedCount) filtered = poolOnly;
	}

	return filtered;
}

function convertHistoryRoomToMaps(
	match: TournamentMatch,
	room: NormalizedMatchHistoryRoom,
	tournament: Tournament,
	idOf: ReturnType<typeof rosterIds>
): TournamentMatchMapScore[] {
	const nonEmpty = room.sessions.filter((s) => s.scores.some((sc) => sc.score > 0));
	if (nonEmpty.length === 0) return [];

	const matchers = buildRoomMatchers(match, room, idOf);
	const hasTeamMode = nonEmpty.some(
		(s) =>
			s.scores.some((sc) => sc.userId === 0 || sc.userId === 1) ||
			s.scores.some((sc) => sc.userId > 1 && (sc.team === '0' || sc.team === '1'))
	);
	const { teamZeroSide, teamOneSide } = hasTeamMode
		? resolveTeamSideMapping(nonEmpty, match, matchers)
		: { teamZeroSide: 'A' as const, teamOneSide: 'B' as const };

	const built: BuiltSession[] = [];
	for (const s of nonEmpty) {
		const slot = matchSessionToPoolSlot(s.mapName, tournament, match.round);
		const session = hasTeamMode
			? buildTeamModeSession(s, slot, teamZeroSide, teamOneSide, matchers)
			: buildHeadToHeadSession(s, slot, matchers);
		if (session) built.push(session);
	}

	return filterExtraSessions(built, match.scoreA + match.scoreB).map((s) => ({
		...(s.slot ? { slot: s.slot } : {}),
		scoreA: s.scoreA,
		scoreB: s.scoreB,
		...(s.winner ? { winner: s.winner } : {}),
		...(s.playerScoresA.length > 0 ? { playerScoresA: s.playerScoresA } : {}),
		...(s.playerScoresB.length > 0 ? { playerScoresB: s.playerScoresB } : {})
	}));
}

function verifyMatchMapsAgainstSheet(
	key: string,
	m: TournamentMatch,
	maps: TournamentMatchMapScore[]
): string | null {
	const wA = maps.filter((x) => x.winner === 'A').length;
	const wB = maps.filter((x) => x.winner === 'B').length;
	if (wA === m.scoreA && wB === m.scoreB && maps.length === m.scoreA + m.scoreB) {
		return null;
	}
	return `${key} (${m.teamA} ${m.scoreA}-${m.scoreB} ${m.teamB}: online=${wA}-${wB}, maps=${maps.length})`;
}

async function enrichEditionMatches(
	t: Tournament,
	dataDir: string,
	entities: TournamentEntitiesOverride,
	force: boolean
): Promise<void> {
	const linkedMatches = (t.matches ?? []).filter((m) => resolveMatchHistoryApiUrl(m.mpLink));
	if (linkedMatches.length === 0) return;

	const editionPath = path.join(dataDir, 'overrides', `${t.slug}.json`);
	const editionOverride = loadEditionOverrideFile(editionPath);
	const matchPatches = { ...editionOverride.matchPatches };

	const idOf = rosterIds(t, entities, editionOverride);
	let fetched = 0;
	let populated = 0;
	let exactMatches = 0;
	const mismatches: string[] = [];

	const recordVerification = (key: string, m: TournamentMatch, maps: TournamentMatchMapScore[]) => {
		const mismatch = verifyMatchMapsAgainstSheet(key, m, maps);
		if (mismatch) mismatches.push(mismatch);
		else exactMatches++;
	};

	for (const m of linkedMatches) {
		const apiUrl = resolveMatchHistoryApiUrl(m.mpLink);
		if (!apiUrl) continue;

		const key = m.id ?? `${m.round}::${m.teamA}::${m.teamB}`;
		const existingPatch = matchPatches[key];
		if (!force && existingPatch?.maps?.length) {
			recordVerification(key, m, existingPatch.maps);
			continue;
		}

		const room = await fetchMatchHistoryRoom(apiUrl);
		fetched++;
		await sleep(1200);
		if (!room) continue;

		const maps = convertHistoryRoomToMaps(m, correctRoomNames(room, editionOverride), t, idOf);
		if (maps.length === 0) continue;

		matchPatches[key] = { ...existingPatch, maps };
		populated++;
		recordVerification(key, m, maps);
	}

	if (populated > 0) {
		const sortedPatches = Object.fromEntries(
			Object.entries(matchPatches).sort(([a], [b]) =>
				a.localeCompare(b, undefined, { numeric: true })
			)
		);
		const nextOverride: TournamentEditionOverride = v.parse(TournamentEditionOverrideSchema, {
			...editionOverride,
			matchPatches: sortedPatches
		});
		writeJsonAtomic(editionPath, nextOverride);
	}

	const mismatchSuffix = mismatches.length > 0 ? `, ${mismatches.length} mismatch(es)` : '';
	console.log(
		`Matches (${t.shortName}): ${linkedMatches.length} linked, ${fetched} fetched, ${populated} updated, ${exactMatches} exact vs sheet${mismatchSuffix}`
	);
	for (const line of mismatches) console.log(`  ⚠ ${line}`);
}

async function enrichMatchesPass(
	tournaments: Tournament[],
	dataDir: string,
	entities: TournamentEntitiesOverride,
	force: boolean
): Promise<void> {
	for (const t of tournaments) {
		await enrichEditionMatches(t, dataDir, entities, force);
	}
}

function loadTargetTournaments(dataDir: string, only?: string): Tournament[] {
	const files = fs
		.readdirSync(dataDir)
		.filter((f) => /^oddt-\d+\.json$/i.test(f))
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

	const tournaments: Tournament[] = [];
	for (const file of files) {
		const slug = file.replace(/\.json$/i, '');
		if (only && slug !== only) continue;
		const raw = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf-8'));
		const edition = loadEditionOverrideFile(path.join(dataDir, 'overrides', file));
		tournaments.push(correctEditionPlayers(v.parse(TournamentSchema, raw), edition));
	}
	return tournaments;
}

async function runBeatmapEnrichmentPass(
	tournaments: Tournament[],
	entities: TournamentEntitiesOverride,
	force: boolean
): Promise<void> {
	const clientId = process.env.OSU_CLIENT_ID;
	const clientSecret = process.env.OSU_CLIENT_SECRET;
	if (!clientId || !clientSecret) {
		console.warn('Skipping beatmap enrichment: OSU_CLIENT_ID / OSU_CLIENT_SECRET missing.');
		return;
	}
	const token = await fetchOsuAccessToken(clientId, clientSecret);
	const bStats = await enrichBeatmapsPass(tournaments, entities, token, force);
	entities.review = { ...entities.review, unresolvedBeatmaps: bStats.unresolved };
	console.log(
		`Beatmaps: ${bStats.idEnriched} ID-enriched, ${bStats.searchMatched} search-matched, ${bStats.unresolved.length} in review`
	);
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

	const tournaments = loadTargetTournaments(dataDir, opts.only);
	if (tournaments.length === 0) {
		console.error(
			opts.only ? `No tournament matched --only ${opts.only}` : 'No tournament JSONs found.'
		);
		process.exitCode = 1;
		return;
	}

	const entities = loadEntitiesFile(entitiesPath);
	const enricher = new PlayerEnricher(dataDir);

	if (!opts.mapsOnly && !opts.matchesOnly) {
		const pStats = await enrichPlayersPass(tournaments, entities, enricher, opts.force);
		entities.review = { ...entities.review, unresolvedPlayers: pStats.unresolved };
		console.log(
			`Players: ${pStats.resolvedCount}/${pStats.totalCandidates} resolved (${pStats.apiCalls} API calls, ${pStats.unresolved.length} unresolved)`
		);
	}

	if (!opts.playersOnly && !opts.matchesOnly) {
		await runBeatmapEnrichmentPass(tournaments, entities, opts.force);
	}

	if (!opts.mapsOnly && !opts.playersOnly) {
		await enrichMatchesPass(tournaments, dataDir, entities, opts.force);
	}

	if (!opts.matchesOnly) {
		const validatedEntities = v.parse(TournamentEntitiesOverrideSchema, entities);
		writeJsonAtomic(entitiesPath, validatedEntities);
		console.log(`Saved overrides to ${path.relative(rootDir, entitiesPath)}`);
	}
}

main().catch((err) => {
	console.error(err);
	process.exitCode = 1;
});
