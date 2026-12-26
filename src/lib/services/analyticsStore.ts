import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
	AnalyticsStats,
	BeatmapLeaderRecord,
	BestScoreSummary,
	PruneFirstsCandidate,
	PruneFirstsResponse,
	RawPpPlay,
	SavedAnalyticsState,
	ScanMode
} from '#lib/models/analytics.ts';

export type SharedAnalyticsRecord = Omit<SavedAnalyticsState, 'status'> & {
	uid: number;
};

let dbPath = path.resolve(process.env.ANALYTICS_DB || 'data/analytics.db');
let dbInstance: DatabaseSync | null = null;

/**
 * Override the SQLite database file path and close any existing handle (primarily for tests).
 */
export function configureAnalyticsDbPath(customPath: string): void {
	closeAnalyticsDb();
	dbPath = customPath;
}

/**
 * Close the SQLite database connection cleanly on shutdown or path reconfiguration.
 */
export function closeAnalyticsDb(): void {
	if (dbInstance) {
		try {
			dbInstance.close();
		} finally {
			dbInstance = null;
		}
	}
}

function getDb(): DatabaseSync {
	if (dbInstance) return dbInstance;

	fs.mkdirSync(path.dirname(dbPath), { recursive: true });
	const db = new DatabaseSync(dbPath, { timeout: 5000 });
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA busy_timeout = 5000;

		CREATE TABLE IF NOT EXISTS player_analytics (
			uid INTEGER PRIMARY KEY,
			mode TEXT NOT NULL,
			stats_json TEXT NOT NULL,
			last_score_id INTEGER NOT NULL DEFAULT 0,
			pages_fetched INTEGER NOT NULL DEFAULT 0,
			hashes_total INTEGER NOT NULL DEFAULT 0,
			hashes_checked INTEGER NOT NULL DEFAULT 0,
			checked_hashes_json TEXT NOT NULL DEFAULT '[]',
			raw_pp_plays_json TEXT NOT NULL DEFAULT '[]',
			best_scores_json TEXT NOT NULL DEFAULT '{}',
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS beatmap_leaders (
			hash TEXT PRIMARY KEY,
			top_uid INTEGER,
			top_username TEXT,
			top_score INTEGER NOT NULL,
			top_pp REAL,
			top_score_id INTEGER,
			checked_at INTEGER NOT NULL
		);

		CREATE INDEX IF NOT EXISTS idx_beatmap_leaders_checked_at ON beatmap_leaders(checked_at);
	`);

	dbInstance = db;
	return db;
}

interface PlayerAnalyticsRow {
	uid: number;
	mode: string;
	stats_json: string;
	last_score_id: number;
	pages_fetched: number;
	hashes_total: number;
	hashes_checked: number;
	checked_hashes_json: string;
	raw_pp_plays_json: string;
	best_scores_json: string;
	updated_at: number;
}

export function getSharedPlayerAnalytics(uid: number): SharedAnalyticsRecord | null {
	const db = getDb();
	const row = db
		.prepare(
			`SELECT uid, mode, stats_json, last_score_id, pages_fetched, hashes_total, hashes_checked,
			        checked_hashes_json, raw_pp_plays_json, best_scores_json, updated_at
			 FROM player_analytics
			 WHERE uid = ?`
		)
		.get(uid) as PlayerAnalyticsRow | undefined;

	if (!row) return null;

	return {
		uid: row.uid,
		mode: (row.mode === 'quick' ? 'quick' : 'deep') as ScanMode,
		stats: JSON.parse(row.stats_json) as AnalyticsStats,
		lastScoreId: row.last_score_id,
		pagesFetched: row.pages_fetched,
		hashesTotal: row.hashes_total,
		hashesChecked: row.hashes_checked,
		checkedHashes: JSON.parse(row.checked_hashes_json) as string[],
		rawPpPlays: JSON.parse(row.raw_pp_plays_json) as RawPpPlay[],
		bestScores: JSON.parse(row.best_scores_json) as Record<string, BestScoreSummary>,
		lastUpdated: row.updated_at
	};
}

/** Returns whether it was stored: an older or smaller snapshot than the one held is not. */
export function saveSharedPlayerAnalytics(record: SharedAnalyticsRecord): boolean {
	const db = getDb();
	const { changes } = db
		.prepare(
			`INSERT INTO player_analytics (
			uid, mode, stats_json, last_score_id, pages_fetched, hashes_total, hashes_checked,
			checked_hashes_json, raw_pp_plays_json, best_scores_json, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(uid) DO UPDATE SET
			mode = CASE
				WHEN player_analytics.mode = 'deep' AND excluded.hashes_checked >= player_analytics.hashes_checked THEN 'deep'
				ELSE excluded.mode
			END,
			stats_json = excluded.stats_json,
			last_score_id = CASE
				WHEN excluded.last_score_id > player_analytics.last_score_id THEN excluded.last_score_id
				ELSE player_analytics.last_score_id
			END,
			pages_fetched = excluded.pages_fetched,
			hashes_total = excluded.hashes_total,
			hashes_checked = excluded.hashes_checked,
			checked_hashes_json = excluded.checked_hashes_json,
			raw_pp_plays_json = excluded.raw_pp_plays_json,
			best_scores_json = excluded.best_scores_json,
			updated_at = excluded.updated_at
		WHERE excluded.last_score_id >= player_analytics.last_score_id
			OR excluded.hashes_checked >= player_analytics.hashes_checked`
		)
		.run(
			record.uid,
			record.mode,
			JSON.stringify(record.stats),
			record.lastScoreId,
			record.pagesFetched,
			record.hashesTotal,
			record.hashesChecked,
			JSON.stringify(record.checkedHashes),
			JSON.stringify(record.rawPpPlays),
			JSON.stringify(record.bestScores),
			record.lastUpdated
		);
	return Number(changes) > 0;
}

export function upsertBeatmapLeaders(leaders: BeatmapLeaderRecord[]): number {
	if (leaders.length === 0) return 0;

	const db = getDb();
	const stmt = db.prepare(
		`INSERT INTO beatmap_leaders (
			hash, top_uid, top_username, top_score, top_pp, top_score_id, checked_at
		) VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(hash) DO UPDATE SET
			top_uid = excluded.top_uid,
			top_username = excluded.top_username,
			top_score = excluded.top_score,
			top_pp = excluded.top_pp,
			top_score_id = excluded.top_score_id,
			checked_at = excluded.checked_at`
	);

	db.exec('BEGIN');
	try {
		for (const leader of leaders) {
			stmt.run(
				leader.hash.toLowerCase(),
				leader.topUid,
				leader.topUsername,
				leader.topScore,
				leader.topPp,
				leader.topScoreId,
				leader.checkedAt
			);
		}
		db.exec('COMMIT');
		return leaders.length;
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}

interface BeatmapLeaderRow {
	hash: string;
	top_uid: number | null;
	top_score: number;
	checked_at: number;
}

const DEFAULT_LEADER_MAX_AGE_SECONDS = 24 * 60 * 60;

export function pruneFirstPlaceCandidates(
	uid: number,
	candidates: PruneFirstsCandidate[],
	maxAgeSeconds = DEFAULT_LEADER_MAX_AGE_SECONDS
): PruneFirstsResponse {
	if (candidates.length === 0) {
		return { confirmed: [], skipped: [], toVerify: [] };
	}

	const db = getDb();
	const nowSeconds = Math.floor(Date.now() / 1000);
	const leaderMap = new Map<string, BeatmapLeaderRow>();
	const uniqueHashes = Array.from(new Set(candidates.map((c) => c.hash.toLowerCase())));

	// Query in chunks well below SQLite's parameter limit (999)
	const CHUNK_SIZE = 500;
	for (let i = 0; i < uniqueHashes.length; i += CHUNK_SIZE) {
		const chunk = uniqueHashes.slice(i, i + CHUNK_SIZE);
		const placeholders = chunk.map(() => '?').join(', ');
		const rows = db
			.prepare(
				`SELECT hash, top_uid, top_score, checked_at FROM beatmap_leaders WHERE hash IN (${placeholders})`
			)
			.all(...chunk) as unknown as BeatmapLeaderRow[];

		for (const row of rows) {
			leaderMap.set(row.hash, row);
		}
	}

	const confirmed: string[] = [];
	const skipped: string[] = [];
	const toVerify: string[] = [];

	for (const candidate of candidates) {
		const normalizedHash = candidate.hash.toLowerCase();
		const leader = leaderMap.get(normalizedHash);

		if (!leader || nowSeconds - leader.checked_at > maxAgeSeconds) {
			toVerify.push(normalizedHash);
			continue;
		}

		if (
			leader.top_uid !== null &&
			leader.top_uid === uid &&
			candidate.bestScore >= leader.top_score
		) {
			confirmed.push(normalizedHash);
		} else if (leader.top_score > candidate.bestScore && leader.top_uid !== uid) {
			skipped.push(normalizedHash);
		} else {
			toVerify.push(normalizedHash);
		}
	}

	return { confirmed, skipped, toVerify };
}

/**
 * The maps a player is said to be first on: by their shared scan, oldest play first, then by the
 * leader reports. All of it comes from browsers, so it only says where to look.
 */
export function getClaimedFirstPlaces(uid: number, limit: number): string[] {
	const db = getDb();
	const rows = db
		.prepare(
			`SELECT hash FROM (
			 SELECT lower(json_extract(first.value, '$.Hash')) AS hash, 0 AS source,
			        json_extract(first.value, '$.PlayedDate') AS played
			   FROM player_analytics, json_each(stats_json, '$.firstPlaces') AS first
			  WHERE uid = ?1
			 UNION ALL
			 SELECT hash, 1, NULL FROM beatmap_leaders WHERE top_uid = ?1)
			 ORDER BY source, played IS NULL, played
			 LIMIT ?2`
		)
		.all(uid, limit) as unknown as Array<{ hash: string | null }>;
	return [...new Set(rows.flatMap(({ hash }) => (/^[a-f0-9]{32}$/.test(hash ?? '') ? hash! : [])))];
}

/** The size of a stored snapshot, without loading it. */
export function getSharedAnalyticsSize(uid: number): number | null {
	const row = getDb()
		.prepare(
			`SELECT octet_length(stats_json) + octet_length(checked_hashes_json)
			   + octet_length(raw_pp_plays_json) + octet_length(best_scores_json) AS size
			 FROM player_analytics WHERE uid = ?`
		)
		.get(uid) as { size: number } | undefined;
	return row?.size ?? null;
}

/**
 * The JSON of `getSharedPlayerAnalytics`, put together by SQLite: nothing is parsed, and a large
 * snapshot is held once, outside the JavaScript heap.
 */
export function getSharedAnalyticsJson(uid: number): Uint8Array | null {
	const row = getDb()
		.prepare(
			`SELECT CAST('{"uid":' || uid
			   || ',"mode":"' || CASE mode WHEN 'quick' THEN 'quick' ELSE 'deep' END
			   || '","stats":' || stats_json
			   || ',"lastScoreId":' || last_score_id
			   || ',"pagesFetched":' || pages_fetched
			   || ',"hashesTotal":' || hashes_total
			   || ',"hashesChecked":' || hashes_checked
			   || ',"checkedHashes":' || checked_hashes_json
			   || ',"rawPpPlays":' || raw_pp_plays_json
			   || ',"bestScores":' || best_scores_json
			   || ',"lastUpdated":' || updated_at
			   || '}' AS BLOB) AS json
			 FROM player_analytics WHERE uid = ?`
		)
		.get(uid) as { json: Uint8Array } | undefined;
	return row?.json ?? null;
}
