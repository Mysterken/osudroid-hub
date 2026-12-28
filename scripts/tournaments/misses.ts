/**
 * Ties recorded miss counts to the match scores a tournament edition already holds. Nothing here
 * changes a score, a name or a result: a miss count is added, or the row of a 1v1 map written out.
 */
import {
	applyTournamentOverrides,
	editionPlayersByName,
	normalizeEntityKey,
	type TournamentEditionOverride,
	type TournamentEntitiesOverride
} from '../../src/lib/models/tournamentOverrides.ts';
import type {
	Tournament,
	TournamentMatch,
	TournamentMatchMapScore
} from '../../src/lib/models/tournament.ts';

export type Side = 'A' | 'B';
export type ProofSource = 'discord' | 'rooms' | 'lookup';

/** One player's score on one map of a match. */
export interface MatchRow {
	matchKey: string;
	map: number;
	side: Side;
	uid?: number;
	username: string;
	score: number;
	slot?: string;
	round: string;
	date?: string;
}

export interface Proof {
	slug: string;
	matchKey: string;
	map: number;
	side: Side;
	uid?: number;
	username: string;
	score: number;
	miss: number;
	source: ProofSource;
	/** Where it was read, so that it can be checked by hand. */
	evidence: string;
}

export const matchKeyOf = (m: TournamentMatch) => m.id ?? `${m.round}::${m.teamA}::${m.teamB}`;

export function normalizeName(name: string): string {
	const letters = name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
	return letters || name.trim().toLowerCase();
}

/** A 1v1 map's score is the player's own, so it has a row even when none is written out. */
function sideRows(match: TournamentMatch, map: TournamentMatchMapScore, side: Side) {
	const written = side === 'A' ? map.playerScoresA : map.playerScoresB;
	if (written?.length) return written;

	const [mine, theirs] =
		side === 'A' ? [match.playersA, match.playersB] : [match.playersB, match.playersA];
	const score = side === 'A' ? map.scoreA : map.scoreB;
	if (mine?.length !== 1 || theirs?.length !== 1) return [];
	return [{ uid: mine[0].uid, username: mine[0].username, score: score ?? 0 }];
}

export function matchRows(tournament: Tournament): MatchRow[] {
	return (tournament.matches ?? []).flatMap((match) =>
		(match.maps ?? []).flatMap((map, index) =>
			(['A', 'B'] as const).flatMap((side) =>
				sideRows(match, map, side)
					.filter((row) => row.score > 0)
					.map((row) => ({
						matchKey: matchKeyOf(match),
						map: index,
						side,
						uid: row.uid,
						username: row.username,
						score: row.score,
						slot: map.slot,
						round: match.round,
						date: match.date
					}))
			)
		)
	);
}

export function toProof(
	slug: string,
	row: MatchRow,
	miss: number,
	source: ProofSource,
	evidence: string
): Proof {
	const { matchKey, map, side, uid, username, score } = row;
	return { slug, matchKey, map, side, uid, username, score, miss, source, evidence };
}

/** Every spelling a row's player is known under. */
export function namesOf(row: MatchRow, aliases: Map<number, string[]>): Set<string> {
	const names = [row.username, ...(row.uid ? (aliases.get(row.uid) ?? []) : [])];
	return new Set(names.map(normalizeName));
}

export interface BotResult {
	day: string;
	name: string;
	score: number;
	miss: number;
	rank?: string;
	messageId: string;
}

const PLAIN_LINE =
	/^(.*?)\s*-?\s*\(([^()]*)\)\s*:\s*\**\s*([\d,]+)\**\s*-\s*(?:\**(?::ranking(\w+):|SS|SH|XH|S|X|A|B|C|D)\**\s*-\s*)?\**[\d.]+%?\**\s*-\s*(\d+)\s*(?:❌|miss)/i;
const RANKED_BLOCK =
	/#\d+\s+(.+?)\s+-\s+[^\n]*?:\s*__([\d,]+)__[^\n]*\n\s*[\d,]+\s*-\s*:ranking(\w+):\s*-\s*\d+x\s*-\s*[\d.]+%\s*-\s*(\d+)\s*❌/g;
const FLAGS = /[\u{1F1E6}-\u{1F1FF}]/gu;

const toNumber = (text: string) => Number(text.replaceAll(',', ''));

export interface BotMessage {
	id: string;
	timestamp: string;
	author: { isBot?: boolean };
	embeds?: { fields?: { name?: string; value?: string }[] }[];
}

function parseBlock(block: string, day: string, messageId: string): BotResult[] {
	const results: BotResult[] = [];
	for (const [, name, score, rank, miss] of block.matchAll(RANKED_BLOCK)) {
		results.push({ day, name, score: toNumber(score), rank, miss: Number(miss), messageId });
	}
	for (const line of block.split('\n')) {
		const found = PLAIN_LINE.exec(line.replace(FLAGS, '').replaceAll('\t', ' '));
		if (!found) continue;
		const [, name, , score, rank, miss] = found;
		results.push({
			day,
			name: name.trim(),
			score: toNumber(score),
			rank,
			miss: Number(miss),
			messageId
		});
	}
	return results;
}

/** Per-player lines of the referee bot's match results, in both of the layouts it used. */
export function parseBotMessage(message: BotMessage): BotResult[] {
	if (!message.author.isBot) return [];
	const day = message.timestamp.slice(0, 10);
	return (message.embeds ?? []).flatMap((embed) =>
		(embed.fields ?? []).flatMap((field) =>
			parseBlock(`${field.name ?? ''}\n${field.value ?? ''}`, day, message.id)
		)
	);
}

export interface Tied {
	proofs: Proof[];
	/** Same score but another name, or results that disagree: left for a person to look at. */
	doubtful: { row: MatchRow; reason: string }[];
}

/** A result belongs to a row when score, player name and the edition's dates all agree. */
export function tieBotResults(
	slug: string,
	rows: MatchRow[],
	results: BotResult[],
	window: { from: string; to: string },
	aliases: Map<number, string[]>
): Tied {
	const byScore = Map.groupBy(
		results.filter((r) => r.day >= window.from && r.day <= window.to),
		(r) => r.score
	);
	const tied: Tied = { proofs: [], doubtful: [] };

	for (const row of rows) {
		const sameScore = byScore.get(row.score) ?? [];
		if (!sameScore.length) continue;
		const names = namesOf(row, aliases);
		const mine = sameScore.filter((r) => names.has(normalizeName(r.name)));
		const misses = new Set(mine.map((r) => r.miss));

		if (misses.size === 1) {
			const evidence = `message ${mine[0].messageId}, ${mine[0].day}`;
			tied.proofs.push(toProof(slug, row, mine[0].miss, 'discord', evidence));
		} else if (misses.size > 1) {
			tied.doubtful.push({ row, reason: 'the bot gave two different miss counts' });
		} else if (sameScore.some((r) => r.miss === 0)) {
			const others = [...new Set(sameScore.map((r) => r.name))].join(', ');
			tied.doubtful.push({ row, reason: `same score with 0 misses under the name ${others}` });
		}
	}
	return tied;
}

export interface RoomScore {
	userId: number;
	userName: string;
	score: number;
	/** Nothing for a player who did not finish the map. */
	miss?: number;
}

const judgedObjects = (raw: Record<string, unknown>) =>
	['hit300', 'hit100', 'hit50', 'hit0'].reduce((sum, key) => sum + Number(raw[key] ?? 0), 0);

const isTeamTotal = (raw: Record<string, unknown>) =>
	/^(red|blue) team$/i.test(String(raw.userName ?? raw.user_name ?? '').trim());

/**
 * A player's misses on a map, or nothing when the room does not say or the player judged fewer
 * objects than the others: leaving early is not playing without a miss.
 */
export function finishedMisses(
	raw: Record<string, unknown>,
	all: Record<string, unknown>[]
): number | undefined {
	if (raw.hit0 === undefined) return undefined;
	const most = Math.max(0, ...all.filter((r) => !isTeamTotal(r)).map(judgedObjects));
	return judgedObjects(raw) >= most ? Number(raw.hit0) : undefined;
}

/**
 * Player ids by name: the edition's own players, its roster, then the player registry. Match room
 * servers number players their own way, so their ids are never used.
 */
export function rosterIds(
	tournament: Tournament,
	entities?: TournamentEntitiesOverride,
	edition?: TournamentEditionOverride
): (name: string) => number | undefined {
	const merged = applyTournamentOverrides(tournament, entities, edition);
	const own = [...editionPlayersByName(edition).values()];
	const roster = [
		...merged.standings.flatMap((s) => s.players),
		...(merged.matches ?? []).flatMap((m) => [...(m.playersA ?? []), ...(m.playersB ?? [])])
	];
	const registry = Object.entries(entities?.players ?? {}).flatMap(([key, entry]) =>
		[key, entry.username, ...(entry.aliases ?? [])].map((username) => ({
			username,
			uid: entry.uid
		}))
	);
	const ids = new Map<string, number>();
	for (const { username, uid } of [...own, ...roster, ...registry]) {
		const name = username && normalizeEntityKey(username);
		if (name && uid && !ids.has(name)) ids.set(name, uid);
	}
	return (name) => ids.get(normalizeEntityKey(name));
}

/** Gives a room's scores the names the edition's own players go by. */
export function correctRoomNames<T extends { sessions: { scores: { userName: string }[] }[] }>(
	room: T,
	edition?: TournamentEditionOverride
): T {
	const players = editionPlayersByName(edition);
	for (const score of room.sessions.flatMap((s) => s.scores)) {
		score.userName = players.get(normalizeEntityKey(score.userName))?.username ?? score.userName;
	}
	return room;
}

/** The row written for a room score. A player the roster does not know gets no id. */
export function roomPlayerRow(
	{ userName, score, miss }: { userName: string; score: number; miss?: number },
	idOf: (name: string) => number | undefined
) {
	const uid = idOf(userName);
	return {
		...(uid ? { uid } : {}),
		username: userName,
		score,
		...(miss === undefined ? {} : { miss })
	};
}

export interface RoomSession {
	id: string;
	scores: RoomScore[];
}

/** Both room servers answer this shape, one in snake case and one in camel case. */
export function parseRoom(payload: unknown): RoomSession[] {
	const list = Array.isArray(payload)
		? payload
		: ((payload as { sessions?: unknown[] } | null)?.sessions ?? []);

	return (list as Record<string, unknown>[]).map((session) => {
		// The team totals are listed as players too
		const all = ((session.scores ?? []) as Record<string, unknown>[]).filter(
			(r) => !isTeamTotal(r)
		);
		return {
			id: String(session.id ?? ''),
			scores: all.map((raw) => ({
				userId: Number(raw.userId ?? raw.user_id ?? 0),
				userName: String(raw.userName ?? raw.user_name ?? '').trim(),
				score: Number(raw.score ?? 0),
				miss: finishedMisses(raw, all)
			}))
		};
	});
}

export function tieRoom(
	slug: string,
	rows: MatchRow[],
	sessions: RoomSession[],
	aliases: Map<number, string[]>,
	roomLabel: string
): Tied {
	const tied: Tied = { proofs: [], doubtful: [] };

	for (const row of rows) {
		const names = namesOf(row, aliases);
		const found = sessions.flatMap((session) =>
			session.scores
				.filter(
					(s) =>
						s.score === row.score && (s.userId === row.uid || names.has(normalizeName(s.userName)))
				)
				.map((s) => ({ miss: s.miss, session: session.id }))
		);
		if (!found.length) continue;

		const [first] = found;
		if (new Set(found.map((s) => s.miss)).size > 1) {
			tied.doubtful.push({ row, reason: 'the room holds two different miss counts' });
		} else if (first.miss === undefined) {
			tied.doubtful.push({ row, reason: `did not finish the map (${roomLabel})` });
		} else {
			const evidence = `${roomLabel}, session ${first.session}`;
			tied.proofs.push(toProof(slug, row, first.miss, 'rooms', evidence));
		}
	}
	return tied;
}

const samePlayer = (a: { uid?: number; username: string }, proof: Proof) =>
	(a.uid !== undefined && a.uid === proof.uid) ||
	normalizeEntityKey(a.username) === normalizeEntityKey(proof.username);

/**
 * Writes the miss counts of one match into a copy of its maps. A map with no rows for that side
 * gets the player's row; an existing row only ever gains a miss count.
 */
export function applyProofs(
	maps: TournamentMatchMapScore[],
	proofs: Proof[]
): { maps: TournamentMatchMapScore[]; conflicts: string[] } {
	const result = structuredClone(maps);
	const conflicts: string[] = [];

	for (const proof of proofs) {
		const field = proof.side === 'A' ? 'playerScoresA' : 'playerScoresB';
		const map = result[proof.map];
		const rows = (map[field] ??= []);
		const row = rows.find((r) => r.score === proof.score && samePlayer(r, proof));
		const label = `${proof.matchKey} map ${proof.map} ${proof.username}`;

		if (row) {
			if (row.miss === undefined) row.miss = proof.miss;
			else if (row.miss !== proof.miss) conflicts.push(`${label}: already ${row.miss} misses`);
		} else if (rows.length === 0) {
			const { uid, username, score, miss } = proof;
			rows.push({ ...(uid ? { uid } : {}), username, score, miss });
		} else {
			conflicts.push(`${label}: no row with this score`);
		}
	}
	return { maps: result, conflicts };
}
