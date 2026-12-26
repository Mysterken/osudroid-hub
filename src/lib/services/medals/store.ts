import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Award, Sighting } from './evaluate.ts';

/** The last totals upstream reported for a player; a missing one was never seen. */
export interface PlayerTotals {
	playcount?: number;
	rankedScore?: number;
	pp?: number;
}

export interface StoredMedal {
	medalId: string;
	achievedAt: number | null;
	firstSeenAt: number;
}

let dbPath = path.resolve(process.env.MEDALS_DB || 'data/medals.db');
let db: DatabaseSync | null = null;

/** Override the database path and close any open handle (primarily for tests). */
export function configureMedalsDbPath(customPath: string): void {
	closeMedalsDb();
	dbPath = customPath;
}

export function closeMedalsDb(): void {
	try {
		db?.close();
	} finally {
		db = null;
	}
}

function getDb(): DatabaseSync {
	if (db) return db;

	fs.mkdirSync(path.dirname(dbPath), { recursive: true });
	const opened = new DatabaseSync(dbPath, { timeout: 2000 });
	// Earned medals cannot be rebuilt: later schema changes must only add to this
	opened.exec(`
		PRAGMA journal_mode = WAL;
		CREATE TABLE IF NOT EXISTS player_medals (
			uid INTEGER NOT NULL,
			medal_id TEXT NOT NULL,
			achieved_at INTEGER,
			first_seen_at INTEGER NOT NULL,
			score_id INTEGER,
			PRIMARY KEY (uid, medal_id)
		) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS medal_progress (
			uid INTEGER NOT NULL,
			medal_id TEXT NOT NULL,
			map TEXT NOT NULL,
			value INTEGER NOT NULL,
			date INTEGER NOT NULL,
			score_id INTEGER NOT NULL,
			PRIMARY KEY (uid, medal_id, map, value)
		) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS medal_date_checks (
			uid INTEGER NOT NULL,
			medal_id TEXT NOT NULL,
			checked_at INTEGER NOT NULL,
			PRIMARY KEY (uid, medal_id)
		) WITHOUT ROWID;
		-- Dates a browser scan claims: untrusted, so kept apart and safe to delete
		CREATE TABLE IF NOT EXISTS medal_scan_dates (
			uid INTEGER NOT NULL,
			medal_id TEXT NOT NULL,
			achieved_at INTEGER NOT NULL,
			saved_at INTEGER NOT NULL,
			PRIMARY KEY (uid, medal_id)
		) WITHOUT ROWID;
		-- Maps already read to confirm a claimed first place, so that none is read again for a while
		CREATE TABLE IF NOT EXISTS medal_first_checks (
			uid INTEGER NOT NULL,
			map TEXT NOT NULL,
			checked_at INTEGER NOT NULL,
			PRIMARY KEY (uid, map)
		) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS player_registrations (
			uid INTEGER PRIMARY KEY,
			registered_at INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS player_totals (
			uid INTEGER PRIMARY KEY,
			playcount INTEGER,
			ranked_score INTEGER,
			pp REAL
		);
	`);
	db = opened;
	return db;
}

/** Record awards in one transaction. Nothing is removed, and a date only ever moves earlier. */
export function saveAwards(entries: Array<{ uid: number; awards: Award[] }>): void {
	if (!entries.some((e) => e.awards.length)) return;

	const database = getDb();
	const insert = database.prepare(
		`INSERT INTO player_medals (uid, medal_id, achieved_at, first_seen_at, score_id)
		 VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (uid, medal_id) DO UPDATE SET
			achieved_at = excluded.achieved_at, score_id = excluded.score_id
		 WHERE excluded.achieved_at IS NOT NULL
			AND (player_medals.achieved_at IS NULL OR excluded.achieved_at < player_medals.achieved_at)`
	);
	const now = Math.floor(Date.now() / 1000);

	database.exec('BEGIN');
	try {
		for (const { uid, awards } of entries) {
			for (const award of awards) {
				insert.run(uid, award.id, award.achievedAt ?? null, now, award.scoreId ?? null);
			}
		}
		database.exec('COMMIT');
	} catch (error) {
		database.exec('ROLLBACK');
		throw error;
	}
}

/** Remember sightings and return everything seen so far for the medals they concern. */
export function saveSightings(uid: number, sightings: Sighting[]): Sighting[] {
	const database = getDb();
	const insert = database.prepare(
		`INSERT INTO medal_progress (uid, medal_id, map, value, date, score_id)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (uid, medal_id, map, value) DO UPDATE SET
			date = excluded.date, score_id = excluded.score_id
		 WHERE excluded.date < medal_progress.date`
	);
	for (const { id, map, value, date, scoreId } of sightings) {
		insert.run(uid, id, map, value, date, scoreId);
	}
	const select = database.prepare(
		`SELECT medal_id AS id, map, value, date, score_id AS scoreId
		 FROM medal_progress WHERE uid = ? AND medal_id = ?`
	);
	return [...new Set(sightings.map((s) => s.id))].flatMap(
		(id) => select.all(uid, id) as unknown as Sighting[]
	);
}

export function getSightings(uid: number, medalId: string): Array<{ map: string; date: number }> {
	return getDb()
		.prepare('SELECT map, date FROM medal_progress WHERE uid = ? AND medal_id = ?')
		.all(uid, medalId) as unknown as Array<{ map: string; date: number }>;
}

export function getStoredMedals(uid: number): StoredMedal[] {
	return getDb()
		.prepare(
			`SELECT m.medal_id AS medalId, m.first_seen_at AS firstSeenAt,
				CASE WHEN s.achieved_at < COALESCE(m.achieved_at, m.first_seen_at)
					THEN s.achieved_at ELSE m.achieved_at END AS achievedAt
			 FROM player_medals m
			 LEFT JOIN medal_scan_dates s ON s.uid = m.uid AND s.medal_id = m.medal_id
			 WHERE m.uid = ?`
		)
		.all(uid) as unknown as StoredMedal[];
}

/** Whether upstream has already been asked when this medal was reached. */
export function isDateChecked(uid: number, medalId: string): boolean {
	return Boolean(
		getDb()
			.prepare('SELECT 1 FROM medal_date_checks WHERE uid = ? AND medal_id = ?')
			.get(uid, medalId)
	);
}

/**
 * A date read from upstream by the server, which replaces a scanned one. It is kept only when it says
 * more than the day the medal was first seen.
 */
export function saveServerDate(uid: number, medalId: string, date: number): void {
	const database = getDb();
	database
		.prepare(
			`UPDATE player_medals SET achieved_at = ?, score_id = NULL
			 WHERE uid = ? AND medal_id = ? AND ? < first_seen_at`
		)
		.run(date, uid, medalId, date);
	database
		.prepare('INSERT OR REPLACE INTO medal_date_checks VALUES (?, ?, ?)')
		.run(uid, medalId, Math.floor(Date.now() / 1000));
	database.prepare('DELETE FROM medal_scan_dates WHERE uid = ? AND medal_id = ?').run(uid, medalId);
}

/**
 * An untrusted date, shown only for an already earned medal it moves earlier. It never touches what
 * the hub saw itself, so deleting the rows of `medal_scan_dates` undoes it.
 */
export function saveScannerDate(uid: number, medalId: string, date: number): void {
	getDb()
		.prepare(
			`INSERT INTO medal_scan_dates (uid, medal_id, achieved_at, saved_at)
			 SELECT uid, medal_id, ?, ? FROM player_medals
			 WHERE uid = ? AND medal_id = ? AND ? < COALESCE(achieved_at, first_seen_at)
			 ON CONFLICT (uid, medal_id) DO UPDATE SET
				achieved_at = excluded.achieved_at, saved_at = excluded.saved_at
			 WHERE excluded.achieved_at < medal_scan_dates.achieved_at`
		)
		.run(date, Math.floor(Date.now() / 1000), uid, medalId, date);
}

export function saveFirstCheck(uid: number, map: string): void {
	getDb()
		.prepare('INSERT OR REPLACE INTO medal_first_checks VALUES (?, ?, ?)')
		.run(uid, map, Math.floor(Date.now() / 1000));
}

/** The maps read for `uid` since `since` (Unix seconds), with when. */
export function getFirstChecks(uid: number, since: number): Array<{ map: string; at: number }> {
	return getDb()
		.prepare(
			`SELECT map, checked_at AS at FROM medal_first_checks WHERE uid = ? AND checked_at > ?`
		)
		.all(uid, since) as unknown as Array<{ map: string; at: number }>;
}

/** Only profiles say when a player registered; other data is judged against what they said. */
export function saveRegistration(uid: number, registeredAt: number): void {
	getDb()
		.prepare('INSERT OR REPLACE INTO player_registrations VALUES (?, ?)')
		.run(uid, registeredAt);
}

export function getRegistration(uid: number): number | undefined {
	const row = getDb()
		.prepare('SELECT registered_at AS at FROM player_registrations WHERE uid = ?')
		.get(uid) as { at: number } | undefined;
	return row?.at;
}

/** Keep the newest totals; one a response did not carry stays as it was. */
export function saveTotals(entries: Array<{ uid: number; totals: PlayerTotals }>): void {
	const known = entries.filter(({ totals }) => Object.values(totals).some((v) => v !== undefined));
	if (!known.length) return;

	const database = getDb();
	const upsert = database.prepare(
		`INSERT INTO player_totals (uid, playcount, ranked_score, pp) VALUES (?, ?, ?, ?)
		 ON CONFLICT (uid) DO UPDATE SET
			playcount = COALESCE(excluded.playcount, playcount),
			ranked_score = COALESCE(excluded.ranked_score, ranked_score),
			pp = COALESCE(excluded.pp, pp)`
	);
	database.exec('BEGIN');
	try {
		for (const { uid, totals } of known) {
			upsert.run(uid, totals.playcount ?? null, totals.rankedScore ?? null, totals.pp ?? null);
		}
		database.exec('COMMIT');
	} catch (error) {
		database.exec('ROLLBACK');
		throw error;
	}
}

export function getTotals(uid: number): PlayerTotals {
	const row = getDb()
		.prepare(`SELECT playcount, ranked_score AS rankedScore, pp FROM player_totals WHERE uid = ?`)
		.get(uid) as Record<keyof PlayerTotals, number | null> | undefined;
	return {
		playcount: row?.playcount ?? undefined,
		rankedScore: row?.rankedScore ?? undefined,
		pp: row?.pp ?? undefined
	};
}
