/**
 * Adds recorded miss counts to the official tournament data, from three sources: the referee
 * bot's messages (Discord exports), match room histories and, for older editions, the scores
 * osu!droid still holds. The website never does any of this.
 *
 *   node scripts/import-match-misses.ts offline          Discord exports and saved rooms
 *   node scripts/import-match-misses.ts lookup 8 5 4 3   osu!droid lookups, in this order
 *   node scripts/import-match-misses.ts lookup 7 --limit 3
 *   node scripts/import-match-misses.ts apply            write data/tournaments/overrides
 *
 * Work files stay in data/tournaments/miss-cache (not committed).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import { TournamentSchema, type Tournament } from '../src/lib/models/tournament.ts';
import {
	applyTournamentOverrides,
	TournamentEditionOverrideSchema,
	TournamentEntitiesOverrideSchema,
	type TournamentEditionOverride,
	type TournamentEntitiesOverride
} from '../src/lib/models/tournamentOverrides.ts';
import {
	applyProofs,
	matchKeyOf,
	matchRows,
	parseBotMessage,
	parseRoom,
	tieBotResults,
	tieRoom,
	type BotMessage,
	type BotResult,
	type Proof,
	type Tied
} from './tournaments/misses.ts';
import { createSearch, lookupEdition, type Doubt } from './tournaments/missLookup.ts';

const DATA = path.resolve(process.env.TOURNAMENTS_DIR ?? 'data/tournaments');
const CACHE = path.join(DATA, 'miss-cache');
/** 1 and 2 were mostly overwritten since; 15 and 16 hold no match scores. */
const EDITIONS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, 18];

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf-8'));
const readIfAny = <T>(file: string, fallback: T): T =>
	fs.existsSync(file) ? (readJson(file) as T) : fallback;

function writeJson(file: string, value: unknown): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, '\t')}\n`);
	fs.renameSync(`${file}.tmp`, file);
}

const entitiesPath = path.join(DATA, 'overrides', 'entities.json');
const entities: TournamentEntitiesOverride = v.parse(
	TournamentEntitiesOverrideSchema,
	readIfAny(entitiesPath, {})
);

const overridePath = (slug: string) => path.join(DATA, 'overrides', `${slug}.json`);

interface Loaded {
	base: Tournament;
	override: TournamentEditionOverride;
	/** As the website sees it. */
	merged: Tournament;
}

function load(edition: number): Loaded {
	const slug = `oddt-${edition}`;
	const base = v.parse(TournamentSchema, readJson(path.join(DATA, `${slug}.json`)));
	const override = v.parse(TournamentEditionOverrideSchema, readIfAny(overridePath(slug), {}));
	return { base, override, merged: applyTournamentOverrides(base, entities, override) };
}

function aliasesByUid(): Map<number, string[]> {
	const aliases = new Map<number, string[]>();
	for (const [key, entry] of Object.entries(entities.players ?? {})) {
		if (!entry.uid) continue;
		const names = [key, entry.username, ...(entry.aliases ?? [])].filter((n) => n !== undefined);
		aliases.set(entry.uid, [...(aliases.get(entry.uid) ?? []), ...names]);
	}
	return aliases;
}

function botResults(): BotResult[] {
	const dir = path.join(DATA, 'discord-exports');
	const found = new Map<string, BotResult>();
	for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
		const { messages } = readJson(path.join(dir, name)) as { messages: BotMessage[] };
		for (const result of messages.flatMap(parseBotMessage)) {
			found.set(`${result.messageId}|${result.name}|${result.score}`, result);
		}
	}
	return [...found.values()];
}

const shiftDays = (date: string, days: number) =>
	new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

function tieEditionRooms(edition: number, merged: Tournament, aliases: Map<number, string[]>) {
	const rows = matchRows(merged);
	const dir = path.join(CACHE, 'rooms', `oddt-${edition}`);
	return (merged.matches ?? []).map((match): Tied => {
		const key = matchKeyOf(match);
		const file = path.join(dir, `${key.replaceAll('/', '_')}.json`);
		if (!fs.existsSync(file)) return { proofs: [], doubtful: [] };
		const own = rows.filter((r) => r.matchKey === key);
		return tieRoom(
			`oddt-${edition}`,
			own,
			parseRoom(readJson(file)),
			aliases,
			`room ${match.mpLink}`
		);
	});
}

function offline(): void {
	const results = botResults();
	const aliases = aliasesByUid();
	const proofs: Proof[] = [];
	const doubts: (Doubt & { slug: string })[] = [];

	for (const edition of EDITIONS) {
		const { merged } = load(edition);
		const slug = merged.slug;
		const window = {
			from: shiftDays(merged.startDate, -20),
			to: shiftDays(merged.startDate, 100)
		};
		const tied = [
			tieBotResults(slug, matchRows(merged), results, window, aliases),
			...tieEditionRooms(edition, merged, aliases)
		];
		const found = tied.flatMap((t) => t.proofs);
		proofs.push(...found);
		doubts.push(...tied.flatMap((t) => t.doubtful).map((d) => ({ ...d, slug })));
		console.log(`${slug}: ${found.length} scores with a recorded miss count`);
	}

	writeJson(path.join(CACHE, 'offline.json'), { proofs, doubts });
}

/** Proofs of 0 misses already in the data, so those players are not looked up. */
function recordedProofs(edition: number): number[] {
	const { merged } = load(edition);
	return (merged.matches ?? []).flatMap((match) =>
		(match.maps ?? []).flatMap((map) =>
			[...(map.playerScoresA ?? []), ...(map.playerScoresB ?? [])].flatMap((s) =>
				s.miss === 0 && s.uid ? [s.uid] : []
			)
		)
	);
}

const editionOf = (slug: string) => Number(slug.replace('oddt-', ''));

function allProofs(): Proof[] {
	const offlineProofs = readIfAny<{ proofs: Proof[] }>(path.join(CACHE, 'offline.json'), {
		proofs: []
	}).proofs;
	const lookups = EDITIONS.flatMap(
		(n) =>
			readIfAny<{ proofs: Proof[] }>(path.join(CACHE, 'lookup', `oddt-${n}.json`), { proofs: [] })
				.proofs
	);
	return [...offlineProofs, ...lookups];
}

async function lookup(editions: number[], limit: number): Promise<void> {
	const { search, stats } = createSearch(path.join(CACHE, 'api'));
	for (const edition of editions) {
		const { merged } = load(edition);
		const file = path.join(CACHE, 'lookup', `oddt-${edition}.json`);
		fs.rmSync(file, { force: true });

		// Proven here or earlier: an older proof is what dates the medal
		const earlier = new Set([
			...allProofs()
				.filter((p) => p.miss === 0 && editionOf(p.slug) <= edition)
				.map((p) => p.uid),
			...recordedProofs(edition)
		]);
		const result = await lookupEdition(
			search,
			merged,
			matchRows(merged),
			(uid) => !earlier.has(uid),
			limit
		);
		writeJson(file, result);
		console.log(
			`${merged.slug}: ${result.proofs.length} players proven, ${result.doubts.length} doubtful plays; ` +
				`${result.histories} histories, ${result.maps} maps, ${result.found} match-day tournament plays ` +
				`(${stats.requests} requests, ${stats.cached} from cache so far)`
		);
	}
}

function apply(): void {
	const proofs = Map.groupBy(allProofs(), (p) => p.slug);
	for (const [slug, own] of proofs) {
		const { base, override, merged } = load(editionOf(slug));
		const patches = { ...override.matchPatches };
		const conflicts: string[] = [];

		for (const [key, found] of Map.groupBy(own, (p) => p.matchKey)) {
			const match = merged.matches?.find((m) => matchKeyOf(m) === key);
			const source = base.matches?.find((m) => matchKeyOf(m) === key);
			if (!match || !source) continue;
			const patchKey = patches[key] ? key : `${source.round}::${source.teamA}::${source.teamB}`;
			const writeKey = patches[patchKey] ? patchKey : key;
			const applied = applyProofs(patches[writeKey]?.maps ?? source.maps ?? [], found);
			patches[writeKey] = { ...patches[writeKey], maps: applied.maps };
			conflicts.push(...applied.conflicts);
		}

		writeJson(
			overridePath(slug),
			v.parse(TournamentEditionOverrideSchema, { ...override, matchPatches: patches })
		);
		console.log(`${slug}: ${own.length} miss counts written, ${conflicts.length} conflicts`);
		for (const conflict of conflicts) console.log(`  ${conflict}`);
	}
}

const [command, ...args] = process.argv.slice(2);
const limitAt = args.indexOf('--limit');
const limit = limitAt === -1 ? Number.POSITIVE_INFINITY : Number(args[limitAt + 1]);
const editions = args.slice(0, limitAt === -1 ? undefined : limitAt).map(Number);

if (command === 'offline') offline();
else if (command === 'lookup' && editions.length) await lookup(editions, limit);
else if (command === 'apply') apply();
else {
	console.error('Usage: import-match-misses.ts offline | lookup <edition...> [--limit n] | apply');
	process.exitCode = 1;
}
