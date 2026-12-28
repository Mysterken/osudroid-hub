import * as v from 'valibot';
import {
	TournamentLinksSchema,
	TournamentMatchMapScoreSchema,
	TournamentRulesSchema,
	type Tournament,
	type TournamentMappoolMap,
	type TournamentMappoolRound,
	type TournamentPlayer
} from './tournament.ts';

export const PlayerEntityOverrideSchema = v.object({
	uid: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	username: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
	country: v.optional(v.pipe(v.string(), v.trim())),
	countryCode: v.optional(v.pipe(v.string(), v.trim())),
	aliases: v.optional(v.array(v.pipe(v.string(), v.trim(), v.minLength(1)))),
	/** Ids an edition's sheet lists for this player by mistake. */
	replacesUids: v.optional(v.array(v.pipe(v.number(), v.integer(), v.minValue(1))))
});

export const BeatmapEntityOverrideSchema = v.object({
	beatmapId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	beatmapsetId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	url: v.optional(v.string()),
	coverUrl: v.optional(v.string()),
	sr: v.optional(v.pipe(v.number(), v.minValue(0))),
	ar: v.optional(v.number()),
	od: v.optional(v.number()),
	cs: v.optional(v.number()),
	hp: v.optional(v.number()),
	bpm: v.optional(v.number()),
	length: v.optional(v.string()),
	mapper: v.optional(v.string()),
	confidence: v.optional(v.picklist(['exact', 'high', 'manual', 'review']))
});

export const BeatmapCandidateSchema = v.object({
	beatmapId: v.number(),
	beatmapsetId: v.number(),
	label: v.string(),
	score: v.number()
});

export const TournamentEntitiesOverrideSchema = v.object({
	players: v.optional(v.record(v.string(), PlayerEntityOverrideSchema), {}),
	beatmaps: v.optional(v.record(v.string(), BeatmapEntityOverrideSchema), {}),
	review: v.optional(
		v.object({
			unresolvedPlayers: v.optional(v.array(v.string()), []),
			unresolvedBeatmaps: v.optional(
				v.array(
					v.object({
						key: v.string(),
						title: v.string(),
						candidates: v.optional(v.array(BeatmapCandidateSchema), [])
					})
				),
				[]
			)
		})
	)
});

export const MatchPatchSchema = v.object({
	poolRound: v.optional(v.string()),
	scoreA: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	scoreB: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	winner: v.optional(v.picklist(['A', 'B'])),
	vodUrl: v.optional(v.string()),
	mpLink: v.optional(v.string()),
	referee: v.optional(v.string()),
	streamer: v.optional(v.string()),
	commentator: v.optional(v.string()),
	bansA: v.optional(v.array(v.string())),
	bansB: v.optional(v.array(v.string())),
	picksA: v.optional(v.array(v.string())),
	picksB: v.optional(v.array(v.string())),
	maps: v.optional(v.array(TournamentMatchMapScoreSchema)),
	resultType: v.optional(v.picklist(['normal', 'wbd', 'forfeit', 'dq'])),
	note: v.optional(v.string())
});

/** Who a name is in one edition, when the shared player list means someone else by it. */
export const EditionPlayerSchema = v.object({
	uid: v.pipe(v.number(), v.integer(), v.minValue(1)),
	username: v.pipe(v.string(), v.trim(), v.minLength(1)),
	/** Used where the edition's source gives no country. */
	countryCode: v.optional(v.pipe(v.string(), v.trim()))
});

export const TournamentEditionOverrideSchema = v.object({
	/** By the name the edition's sheet or match rooms use. Wins over the shared player list. */
	players: v.optional(v.record(v.string(), EditionPlayerSchema)),
	description: v.optional(v.string()),
	bannerUrl: v.optional(v.string()),
	tiebreakerSetId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	accentColor: v.optional(v.string()),
	links: v.optional(TournamentLinksSchema),
	rules: v.optional(TournamentRulesSchema),
	matchPatches: v.optional(v.record(v.string(), MatchPatchSchema)),
	mappoolPatches: v.optional(
		v.record(
			v.string(),
			v.object({
				packUrl: v.optional(v.string())
			})
		)
	)
});

export type PlayerEntityOverride = v.InferOutput<typeof PlayerEntityOverrideSchema>;
export type BeatmapEntityOverride = v.InferOutput<typeof BeatmapEntityOverrideSchema>;
export type TournamentEntitiesOverride = v.InferOutput<typeof TournamentEntitiesOverrideSchema>;
export type TournamentEditionOverride = v.InferOutput<typeof TournamentEditionOverrideSchema>;

export function normalizeEntityKey(raw: string): string {
	return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeBeatmapKey(title: string): string {
	return title.trim().replace(/\s+/g, ' ').replace(/[“”]/g, '"').replace(/[’]/g, "'").toLowerCase();
}

type EditionPlayer = v.InferOutput<typeof EditionPlayerSchema>;

export function editionPlayersByName(
	edition?: TournamentEditionOverride
): Map<string, EditionPlayer> {
	return new Map(
		Object.entries(edition?.players ?? {}).map(([name, player]) => [
			normalizeEntityKey(name),
			player
		])
	);
}

type MatchMaps = NonNullable<MatchRecord['maps']>;

function correctMapPlayers(maps: MatchMaps, players: Map<string, EditionPlayer>): MatchMaps {
	const correct = (scores?: MatchMapPlayerScores) =>
		scores?.map((row) => {
			const known = players.get(normalizeEntityKey(row.username));
			return known ? { ...row, uid: known.uid, username: known.username } : row;
		});
	return maps.map((map) => ({
		...map,
		...(map.playerScoresA ? { playerScoresA: correct(map.playerScoresA) } : {}),
		...(map.playerScoresB ? { playerScoresB: correct(map.playerScoresB) } : {})
	}));
}

/**
 * Puts the edition's own players in place of the names it gives them. The import does this before
 * anything looks a name up, so an id or a country of the other account never gets in. Match patches
 * keyed by team names use the corrected ones.
 */
export function correctEditionPlayers(
	tournament: Tournament,
	edition?: TournamentEditionOverride
): Tournament {
	const players = editionPlayersByName(edition);
	if (!players.size) return tournament;

	const correct = <T extends { uid?: number; username: string; countryCode?: string }>(
		row: T
	): T => {
		const known = players.get(normalizeEntityKey(row.username));
		if (!known) return row;
		const countryCode = row.countryCode ?? known.countryCode;
		return {
			...row,
			uid: known.uid,
			username: known.username,
			...(countryCode ? { countryCode } : {})
		};
	};

	const teamNames = new Set(
		tournament.standings.flatMap((s) => (s.teamName ? [normalizeEntityKey(s.teamName)] : []))
	);
	const correctSide = (name: string, uid?: number) => {
		if (teamNames.has(normalizeEntityKey(name))) return { name, uid };
		const known = players.get(normalizeEntityKey(name));
		if (known) return { name: known.username, uid: known.uid };
		const pair = name.split(' & ');
		const names = pair.map((n) => players.get(normalizeEntityKey(n))?.username ?? n);
		return { name: names.join(' & '), uid };
	};

	return {
		...tournament,
		standings: tournament.standings.map((s) => ({ ...s, players: s.players.map(correct) })),
		staff: tournament.staff.map((group) => ({ ...group, players: group.players.map(correct) })),
		qualifiers: tournament.qualifiers.map(correct),
		matches: tournament.matches.map((match) => {
			const sideA = correctSide(match.teamA, match.uidA);
			const sideB = correctSide(match.teamB, match.uidB);
			return {
				...match,
				teamA: sideA.name,
				teamB: sideB.name,
				...(sideA.uid ? { uidA: sideA.uid } : {}),
				...(sideB.uid ? { uidB: sideB.uid } : {}),
				...(match.playersA ? { playersA: match.playersA.map(correct) } : {}),
				...(match.playersB ? { playersB: match.playersB.map(correct) } : {}),
				...(match.maps ? { maps: correctMapPlayers(match.maps, players) } : {})
			};
		})
	};
}

function buildPlayerLookup(
	entities?: TournamentEntitiesOverride,
	edition?: TournamentEditionOverride
): Map<string, PlayerEntityOverride> {
	const map = new Map<string, PlayerEntityOverride>();

	for (const [rawKey, entry] of Object.entries(entities?.players ?? {})) {
		const normKey = normalizeEntityKey(rawKey);
		if (normKey) map.set(normKey, entry);
		if (entry.username) {
			map.set(normalizeEntityKey(entry.username), entry);
		}
		for (const alias of entry.aliases ?? []) {
			const normAlias = normalizeEntityKey(alias);
			if (normAlias) map.set(normAlias, entry);
		}
	}
	for (const [name, player] of editionPlayersByName(edition)) {
		map.set(name, player);
		map.set(normalizeEntityKey(player.username), player);
	}

	return map;
}

function enrichPlayer(
	player: TournamentPlayer,
	playerLookup: Map<string, PlayerEntityOverride>,
	localByName: Map<string, TournamentPlayer>
): TournamentPlayer {
	const key = normalizeEntityKey(player.username);
	const override = playerLookup.get(key);
	const local = localByName.get(key);

	const uid = player.uid ?? override?.uid ?? local?.uid;
	const countryCode = player.countryCode ?? override?.countryCode ?? local?.countryCode;
	const country = player.country ?? override?.country ?? local?.country;

	// Only assign override.uid if an alias/username explicitly specifies one and differs from missing
	const finalUid = override?.uid && (!player.uid || override.aliases?.length) ? override.uid : uid;

	return {
		...player,
		...(finalUid ? { uid: finalUid } : {}),
		...(country ? { country } : {}),
		...(countryCode ? { countryCode } : {})
	};
}

function resolveTiebreakerSetId(mappools: TournamentMappoolRound[]): number | undefined {
	const gf = mappools.filter((r) => /grand\s*finals/i.test(r.round));
	const finals = mappools.filter((r) => /^finals$/i.test(r.round));

	for (const group of [gf, finals, mappools]) {
		for (const round of group) {
			const tb = round.maps.find((m) => /^TB\d*$/i.test(m.slot) && m.beatmapsetId);
			if (tb?.beatmapsetId) return tb.beatmapsetId;
		}
	}

	for (const round of [...gf, ...finals, ...mappools]) {
		const firstCover = round.maps.find((m) => m.beatmapsetId);
		if (firstCover?.beatmapsetId) return firstCover.beatmapsetId;
	}

	return undefined;
}

function buildTeamRosterLookup(
	standings: Tournament['standings']
): Map<string, { players: TournamentPlayer[]; countryCode?: string }> {
	const lookup = new Map<string, { players: TournamentPlayer[]; countryCode?: string }>();
	for (const s of standings) {
		const code = s.countryCode ?? s.players[0]?.countryCode;
		const payload = { players: s.players, ...(code ? { countryCode: code } : {}) };
		if (s.teamName) {
			lookup.set(normalizeEntityKey(s.teamName), payload);
		}
		if (s.players.length === 1) {
			lookup.set(normalizeEntityKey(s.players[0].username), payload);
		} else if (s.players.length === 2) {
			lookup.set(
				normalizeEntityKey(`${s.players[0].username} & ${s.players[1].username}`),
				payload
			);
			lookup.set(
				normalizeEntityKey(`${s.players[1].username} & ${s.players[0].username}`),
				payload
			);
		}
	}
	return lookup;
}

export function buildBeatmapLookup(
	entities?: TournamentEntitiesOverride
): Map<string, BeatmapEntityOverride> {
	const lookup = new Map<string, BeatmapEntityOverride>();
	if (!entities?.beatmaps) return lookup;
	for (const [k, val] of Object.entries(entities.beatmaps)) {
		lookup.set(k.startsWith('b:') ? k : normalizeBeatmapKey(k), val);
	}
	return lookup;
}

function indexLocalPlayers(
	standings: Tournament['standings'],
	target: Map<string, TournamentPlayer>
): void {
	for (const s of standings) {
		for (const p of s.players) {
			if (p.uid || p.countryCode) {
				target.set(normalizeEntityKey(p.username), p);
			}
		}
	}
}

function resolveBeatmapUrl(
	m: TournamentMappoolMap,
	ov: BeatmapEntityOverride,
	beatmapId?: number,
	beatmapsetId?: number
): string | undefined {
	if (m.url ?? ov.url) return m.url ?? ov.url;
	if (beatmapsetId && beatmapId) {
		return `https://osu.ppy.sh/beatmapsets/${beatmapsetId}#osu/${beatmapId}`;
	}
	return beatmapsetId ? `https://osu.ppy.sh/beatmapsets/${beatmapsetId}` : undefined;
}

const BEATMAP_OPTIONAL_FIELDS = ['sr', 'ar', 'od', 'cs', 'hp', 'bpm', 'length', 'mapper'] as const;

export function findBeatmap(
	m: Pick<TournamentMappoolMap, 'title' | 'beatmapId'>,
	beatmapLookup: Map<string, BeatmapEntityOverride>
): BeatmapEntityOverride | undefined {
	return (
		beatmapLookup.get(normalizeBeatmapKey(m.title)) ??
		(m.beatmapId ? beatmapLookup.get(`b:${m.beatmapId}`) : undefined)
	);
}

function enrichMappoolMap(
	m: TournamentMappoolMap,
	beatmapLookup: Map<string, BeatmapEntityOverride>
): TournamentMappoolMap {
	const ov = findBeatmap(m, beatmapLookup);
	if (!ov) return m;

	const beatmapId = m.beatmapId ?? ov.beatmapId;
	const beatmapsetId = m.beatmapsetId ?? ov.beatmapsetId;
	const coverUrl =
		m.coverUrl ??
		ov.coverUrl ??
		(beatmapsetId ? `https://assets.ppy.sh/beatmaps/${beatmapsetId}/covers/cover.jpg` : undefined);
	const url = resolveBeatmapUrl(m, ov, beatmapId, beatmapsetId);

	const merged: TournamentMappoolMap = {
		...m,
		...(beatmapId ? { beatmapId } : {}),
		...(beatmapsetId ? { beatmapsetId } : {}),
		...(url ? { url } : {}),
		...(coverUrl ? { coverUrl } : {})
	};

	const target = merged as Record<string, unknown>;
	const source = ov as Record<string, unknown>;
	for (const field of BEATMAP_OPTIONAL_FIELDS) {
		if (target[field] === undefined && source[field] !== undefined) {
			target[field] = source[field];
		}
	}
	return merged;
}

type MatchRecord = NonNullable<Tournament['matches']>[number];
type MatchMapPlayerScores = NonNullable<NonNullable<MatchRecord['maps']>[number]['playerScoresA']>;

function enrichMatchSide(
	teamName: string,
	rawUid: number | undefined,
	rawCountry: string | undefined,
	rawPlayers: TournamentPlayer[] | undefined,
	roster: { players: TournamentPlayer[]; countryCode?: string } | undefined,
	enrichSidePlayer: (p: TournamentPlayer) => TournamentPlayer
): { uid?: number; country?: string; players?: TournamentPlayer[] } {
	const players = (rawPlayers ?? roster?.players)?.map(enrichSidePlayer);
	const ent = enrichSidePlayer({ username: teamName, uid: rawUid, countryCode: rawCountry });
	const uid = rawUid ?? (players?.length === 1 ? players[0].uid : undefined) ?? ent.uid;
	const country = rawCountry ?? roster?.countryCode ?? players?.[0]?.countryCode ?? ent.countryCode;
	return { uid, country, players };
}

function enrichPlayerScoresList(
	scores: MatchMapPlayerScores | undefined,
	enrichSidePlayer: (p: TournamentPlayer) => TournamentPlayer
): MatchMapPlayerScores | undefined {
	if (!scores) return undefined;
	return scores.map((ps) => {
		const enriched = enrichSidePlayer({ username: ps.username, uid: ps.uid });
		return { ...ps, ...(enriched.uid ? { uid: enriched.uid } : {}) };
	});
}

const MATCH_PATCH_FIELDS = [
	'poolRound',
	'scoreA',
	'scoreB',
	'winner',
	'vodUrl',
	'mpLink',
	'referee',
	'streamer',
	'commentator',
	'bansA',
	'bansB',
	'picksA',
	'picksB',
	'resultType',
	'note'
] as const;

type MatchPatch = NonNullable<TournamentEditionOverride['matchPatches']>[string];

function applyMatchPatchFields(match: MatchRecord, patch?: MatchPatch): MatchRecord {
	if (!patch) return { ...match };
	const result: Record<string, unknown> = { ...match };
	const src = patch as Record<string, unknown>;
	for (const field of MATCH_PATCH_FIELDS) {
		if (src[field] !== undefined && src[field] !== '') {
			result[field] = src[field];
		}
	}
	return result as MatchRecord;
}

function enrichMatchRecord(
	match: MatchRecord,
	edition: TournamentEditionOverride | undefined,
	rosterLookup: ReturnType<typeof buildTeamRosterLookup>,
	enrichSidePlayer: (p: TournamentPlayer) => TournamentPlayer
): MatchRecord {
	const idKey = match.id ?? '';
	const compositeKey = `${match.round}::${match.teamA}::${match.teamB}`;
	const patch = edition?.matchPatches?.[idKey] ?? edition?.matchPatches?.[compositeKey];

	const sideA = enrichMatchSide(
		match.teamA,
		match.uidA,
		match.countryA,
		match.playersA,
		rosterLookup.get(normalizeEntityKey(match.teamA)),
		enrichSidePlayer
	);
	const sideB = enrichMatchSide(
		match.teamB,
		match.uidB,
		match.countryB,
		match.playersB,
		rosterLookup.get(normalizeEntityKey(match.teamB)),
		enrichSidePlayer
	);

	const maps = patch?.maps
		? correctMapPlayers(patch.maps, editionPlayersByName(edition))
		: match.maps;
	const updatedMaps = maps?.map((mp) => {
		const playerScoresA = enrichPlayerScoresList(mp.playerScoresA, enrichSidePlayer);
		const playerScoresB = enrichPlayerScoresList(mp.playerScoresB, enrichSidePlayer);
		return {
			...mp,
			...(playerScoresA ? { playerScoresA } : {}),
			...(playerScoresB ? { playerScoresB } : {})
		};
	});

	return {
		...applyMatchPatchFields(match, patch),
		...(sideA.uid ? { uidA: sideA.uid } : {}),
		...(sideB.uid ? { uidB: sideB.uid } : {}),
		...(sideA.players?.length ? { playersA: sideA.players } : {}),
		...(sideB.players?.length ? { playersB: sideB.players } : {}),
		...(sideA.country ? { countryA: sideA.country } : {}),
		...(sideB.country ? { countryB: sideB.country } : {}),
		...(updatedMaps ? { maps: updatedMaps } : {})
	};
}

function mergeEditionMeta(
	tournament: Tournament,
	edition: TournamentEditionOverride | undefined,
	tiebreakerSetId: number | undefined
): Partial<Tournament> {
	return {
		...(edition?.description ? { description: edition.description } : {}),
		...(edition?.bannerUrl ? { bannerUrl: edition.bannerUrl } : {}),
		...(edition?.accentColor ? { accentColor: edition.accentColor } : {}),
		...(tiebreakerSetId ? { tiebreakerSetId } : {}),
		...(edition?.links ? { links: { ...tournament.links, ...edition.links } } : {}),
		...(edition?.rules ? { rules: { ...tournament.rules, ...edition.rules } } : {})
	};
}

/** Swaps every mistaken id for the right one, so that a new import cannot bring one back. */
function replaceUids<T>(value: T, replaced: Map<number, number>): T {
	if (Array.isArray(value)) return value.map((item) => replaceUids(item, replaced)) as T;
	if (!value || typeof value !== 'object') return value;
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [
			key,
			/^uid[AB]?$/.test(key) ? (replaced.get(item) ?? item) : replaceUids(item, replaced)
		])
	) as T;
}

function buildReplacedUids(entities?: TournamentEntitiesOverride): Map<number, number> {
	return new Map(
		Object.values(entities?.players ?? {}).flatMap(({ uid, replacesUids }) =>
			uid ? (replacesUids ?? []).map((wrong) => [wrong, uid] as const) : []
		)
	);
}

export function applyTournamentOverrides(
	source: Tournament,
	entities?: TournamentEntitiesOverride,
	edition?: TournamentEditionOverride
): Tournament {
	const tournament = correctEditionPlayers(source, edition);
	const playerLookup = buildPlayerLookup(entities, edition);
	const beatmapLookup = buildBeatmapLookup(entities);
	const localPlayers = new Map<string, TournamentPlayer>();
	indexLocalPlayers(tournament.standings, localPlayers);

	const enrichSidePlayer = (p: TournamentPlayer) => enrichPlayer(p, playerLookup, localPlayers);

	const standings = tournament.standings.map((s) => {
		const players = s.players.map(enrichSidePlayer);
		const countryCode = s.countryCode ?? players[0]?.countryCode;
		const country = s.country ?? players[0]?.country;
		return {
			...s,
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			players
		};
	});

	indexLocalPlayers(standings, localPlayers);

	const staff = (tournament.staff ?? []).map((group) => ({
		...group,
		players: group.players.map(enrichSidePlayer)
	}));

	const enrichQualList = (list: Tournament['qualifiers']) => {
		// A name lookup must not give one account a second row in the same ranking
		const listed = new Set((list ?? []).map((q) => q.uid));
		return (list ?? []).map((q) => {
			const matched = enrichSidePlayer({
				username: q.username,
				uid: q.uid,
				countryCode: q.countryCode
			});
			if (!q.uid && matched.uid && listed.has(matched.uid)) return q;
			return {
				...q,
				...(matched.uid ? { uid: matched.uid } : {}),
				...(matched.countryCode ? { countryCode: matched.countryCode } : {})
			};
		});
	};

	const mappools = (tournament.mappools ?? []).map((round) => {
		const roundPatch = edition?.mappoolPatches?.[round.round];
		return {
			...round,
			...(roundPatch?.packUrl ? { packUrl: roundPatch.packUrl } : {}),
			maps: round.maps.map((m) => enrichMappoolMap(m, beatmapLookup))
		};
	});

	const rosterLookup = buildTeamRosterLookup(standings);
	const matches = (tournament.matches ?? []).map((match) =>
		enrichMatchRecord(match, edition, rosterLookup, enrichSidePlayer)
	);

	const tiebreakerSetId =
		edition?.tiebreakerSetId ?? tournament.tiebreakerSetId ?? resolveTiebreakerSetId(mappools);

	const merged = {
		...tournament,
		...mergeEditionMeta(tournament, edition, tiebreakerSetId),
		standings,
		staff,
		mappools,
		matches,
		qualifiers: enrichQualList(tournament.qualifiers),
		teamQualifiers: enrichQualList(tournament.teamQualifiers)
	};
	const replaced = buildReplacedUids(entities);
	return replaced.size ? replaceUids(merged, replaced) : merged;
}
