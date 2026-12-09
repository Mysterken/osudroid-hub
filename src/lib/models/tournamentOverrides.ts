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
	aliases: v.optional(v.array(v.pipe(v.string(), v.trim(), v.minLength(1))))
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
	scoreA: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	scoreB: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	vodUrl: v.optional(v.string()),
	mpLink: v.optional(v.string()),
	referee: v.optional(v.string()),
	streamer: v.optional(v.string()),
	commentator: v.optional(v.string()),
	maps: v.optional(v.array(TournamentMatchMapScoreSchema)),
	resultType: v.optional(v.picklist(['normal', 'wbd', 'forfeit', 'dq'])),
	note: v.optional(v.string())
});

export const TournamentEditionOverrideSchema = v.object({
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

function buildPlayerLookup(
	entities?: TournamentEntitiesOverride
): Map<string, PlayerEntityOverride> {
	const map = new Map<string, PlayerEntityOverride>();
	if (!entities?.players) return map;

	for (const [rawKey, entry] of Object.entries(entities.players)) {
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

export function applyTournamentOverrides(
	tournament: Tournament,
	entities?: TournamentEntitiesOverride,
	edition?: TournamentEditionOverride
): Tournament {
	const playerLookup = buildPlayerLookup(entities);
	const beatmapLookup = new Map<string, BeatmapEntityOverride>();
	if (entities?.beatmaps) {
		for (const [k, val] of Object.entries(entities.beatmaps)) {
			beatmapLookup.set(k.startsWith('b:') ? k : normalizeBeatmapKey(k), val);
		}
	}

	// Build a per-tournament player fallback map from populated standings
	const localPlayers = new Map<string, TournamentPlayer>();
	for (const s of tournament.standings) {
		for (const p of s.players) {
			const k = normalizeEntityKey(p.username);
			if (p.uid || p.countryCode) {
				localPlayers.set(k, p);
			}
		}
	}

	const standings = tournament.standings.map((s) => {
		const players = s.players.map((p) => enrichPlayer(p, playerLookup, localPlayers));
		const countryCode = s.countryCode ?? players[0]?.countryCode;
		const country = s.country ?? players[0]?.country;
		return {
			...s,
			...(country ? { country } : {}),
			...(countryCode ? { countryCode } : {}),
			players
		};
	});

	// Refresh local players after entity pass so staff/qualifiers/matches inherit entity updates too
	for (const s of standings) {
		for (const p of s.players) {
			if (p.uid || p.countryCode) {
				localPlayers.set(normalizeEntityKey(p.username), p);
			}
		}
	}

	const staff = (tournament.staff ?? []).map((group) => ({
		...group,
		players: group.players.map((p) => enrichPlayer(p, playerLookup, localPlayers))
	}));

	const enrichQualList = (list: Tournament['qualifiers']) =>
		(list ?? []).map((q) => {
			const matched = enrichPlayer(
				{ username: q.username, uid: q.uid, countryCode: q.countryCode },
				playerLookup,
				localPlayers
			);
			return {
				...q,
				...(matched.uid ? { uid: matched.uid } : {}),
				...(matched.countryCode ? { countryCode: matched.countryCode } : {})
			};
		});

	const qualifiers = enrichQualList(tournament.qualifiers);
	const teamQualifiers = enrichQualList(tournament.teamQualifiers);

	const mappools = (tournament.mappools ?? []).map((round) => {
		const roundPatch = edition?.mappoolPatches?.[round.round];
		const maps: TournamentMappoolMap[] = round.maps.map((m) => {
			const byTitle = beatmapLookup.get(normalizeBeatmapKey(m.title));
			const byId = m.beatmapId ? beatmapLookup.get(`b:${m.beatmapId}`) : undefined;
			const ov = byTitle ?? byId;
			if (!ov) return m;

			const beatmapId = m.beatmapId ?? ov.beatmapId;
			const beatmapsetId = m.beatmapsetId ?? ov.beatmapsetId;
			const coverUrl =
				m.coverUrl ??
				ov.coverUrl ??
				(beatmapsetId
					? `https://assets.ppy.sh/beatmaps/${beatmapsetId}/covers/cover.jpg`
					: undefined);
			const url =
				m.url ??
				ov.url ??
				(beatmapsetId && beatmapId
					? `https://osu.ppy.sh/beatmapsets/${beatmapsetId}#osu/${beatmapId}`
					: beatmapsetId
						? `https://osu.ppy.sh/beatmapsets/${beatmapsetId}`
						: undefined);

			return {
				...m,
				...(beatmapId ? { beatmapId } : {}),
				...(beatmapsetId ? { beatmapsetId } : {}),
				...(url ? { url } : {}),
				...(coverUrl ? { coverUrl } : {}),
				...(m.sr === undefined && ov.sr !== undefined ? { sr: ov.sr } : {}),
				...(m.ar === undefined && ov.ar !== undefined ? { ar: ov.ar } : {}),
				...(m.od === undefined && ov.od !== undefined ? { od: ov.od } : {}),
				...(m.cs === undefined && ov.cs !== undefined ? { cs: ov.cs } : {}),
				...(m.hp === undefined && ov.hp !== undefined ? { hp: ov.hp } : {}),
				...(m.bpm === undefined && ov.bpm !== undefined ? { bpm: ov.bpm } : {}),
				...(m.length === undefined && ov.length !== undefined ? { length: ov.length } : {}),
				...(m.mapper === undefined && ov.mapper !== undefined ? { mapper: ov.mapper } : {})
			};
		});

		return {
			...round,
			...(roundPatch?.packUrl ? { packUrl: roundPatch.packUrl } : {}),
			maps
		};
	});

	const rosterLookup = buildTeamRosterLookup(standings);
	const enrichSidePlayer = (p: TournamentPlayer) => enrichPlayer(p, playerLookup, localPlayers);

	const matches = (tournament.matches ?? []).map((match) => {
		const idKey = match.id ?? '';
		const compositeKey = `${match.round}::${match.teamA}::${match.teamB}`;
		const patch = edition?.matchPatches?.[idKey] ?? edition?.matchPatches?.[compositeKey];

		const rosterA = rosterLookup.get(normalizeEntityKey(match.teamA));
		const rosterB = rosterLookup.get(normalizeEntityKey(match.teamB));

		const rawPlayersA = match.playersA ?? rosterA?.players;
		const rawPlayersB = match.playersB ?? rosterB?.players;
		const playersA = rawPlayersA?.map(enrichSidePlayer);
		const playersB = rawPlayersB?.map(enrichSidePlayer);

		const entA = enrichSidePlayer({
			username: match.teamA,
			uid: match.uidA,
			countryCode: match.countryA
		});
		const entB = enrichSidePlayer({
			username: match.teamB,
			uid: match.uidB,
			countryCode: match.countryB
		});

		const uidA = match.uidA ?? (playersA?.length === 1 ? playersA[0].uid : undefined) ?? entA.uid;
		const uidB = match.uidB ?? (playersB?.length === 1 ? playersB[0].uid : undefined) ?? entB.uid;
		const countryA =
			match.countryA ?? rosterA?.countryCode ?? playersA?.[0]?.countryCode ?? entA.countryCode;
		const countryB =
			match.countryB ?? rosterB?.countryCode ?? playersB?.[0]?.countryCode ?? entB.countryCode;

		const updatedMaps = (patch?.maps ?? match.maps)?.map((mp) => ({
			...mp,
			...(mp.playerScoresA
				? {
						playerScoresA: mp.playerScoresA.map((ps) => {
							const enriched = enrichSidePlayer({ username: ps.username, uid: ps.uid });
							return { ...ps, ...(enriched.uid ? { uid: enriched.uid } : {}) };
						})
					}
				: {}),
			...(mp.playerScoresB
				? {
						playerScoresB: mp.playerScoresB.map((ps) => {
							const enriched = enrichSidePlayer({ username: ps.username, uid: ps.uid });
							return { ...ps, ...(enriched.uid ? { uid: enriched.uid } : {}) };
						})
					}
				: {})
		}));

		return {
			...match,
			...(patch?.scoreA !== undefined ? { scoreA: patch.scoreA } : {}),
			...(patch?.scoreB !== undefined ? { scoreB: patch.scoreB } : {}),
			...(patch?.vodUrl ? { vodUrl: patch.vodUrl } : {}),
			...(patch?.mpLink ? { mpLink: patch.mpLink } : {}),
			...(patch?.referee ? { referee: patch.referee } : {}),
			...(patch?.streamer ? { streamer: patch.streamer } : {}),
			...(patch?.commentator ? { commentator: patch.commentator } : {}),
			...(patch?.resultType ? { resultType: patch.resultType } : {}),
			...(patch?.note ? { note: patch.note } : {}),
			...(uidA ? { uidA } : {}),
			...(uidB ? { uidB } : {}),
			...(playersA?.length ? { playersA } : {}),
			...(playersB?.length ? { playersB } : {}),
			...(countryA ? { countryA } : {}),
			...(countryB ? { countryB } : {}),
			...(updatedMaps ? { maps: updatedMaps } : {})
		};
	});

	const derivedTb = resolveTiebreakerSetId(mappools);
	const tiebreakerSetId = edition?.tiebreakerSetId ?? tournament.tiebreakerSetId ?? derivedTb;

	return {
		...tournament,
		...(edition?.description ? { description: edition.description } : {}),
		...(edition?.bannerUrl ? { bannerUrl: edition.bannerUrl } : {}),
		...(edition?.accentColor ? { accentColor: edition.accentColor } : {}),
		...(tiebreakerSetId ? { tiebreakerSetId } : {}),
		...(edition?.links ? { links: { ...tournament.links, ...edition.links } } : {}),
		...(edition?.rules ? { rules: { ...tournament.rules, ...edition.rules } } : {}),
		standings,
		staff,
		mappools,
		matches,
		qualifiers,
		teamQualifiers
	};
}
