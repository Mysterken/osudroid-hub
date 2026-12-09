import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import { TournamentSchema, type Tournament } from '../src/lib/models/tournament.ts';
import { ARCHIVE_TOURNAMENTS } from './tournaments/manifest.ts';
import { parseEra1 } from './tournaments/parsers/era1Legacy.ts';
import { parseEra2 } from './tournaments/parsers/era2Mid.ts';
import { parseEra3 } from './tournaments/parsers/era3Classic.ts';
import { parseEra4 } from './tournaments/parsers/era4Modern.ts';
import { PlayerEnricher } from './tournaments/playerEnricher.ts';
import type { ArchiveManifestEntry } from './tournaments/types.ts';

function inferStatus(spec: ArchiveManifestEntry): 'completed' | 'ongoing' | 'upcoming' {
	if (spec.statusOverride) return spec.statusOverride;
	const today = new Date().toISOString().slice(0, 10);
	if (!spec.endDate || spec.endDate >= today) return 'ongoing';
	return 'completed';
}

async function importSingleTournament(
	spec: ArchiveManifestEntry,
	outDir: string,
	enricher: PlayerEnricher,
	fetchMissingPlayers: boolean
): Promise<void> {
	let parsed: Partial<Tournament>;
	switch (spec.era) {
		case 'era1':
			parsed = await parseEra1(spec);
			break;
		case 'era2':
			parsed = await parseEra2(spec);
			break;
		case 'era3':
			parsed = await parseEra3(spec);
			break;
		case 'era4':
			parsed = await parseEra4(spec);
			break;
	}

	const rawTournament: Tournament = {
		slug: spec.slug,
		name: spec.name,
		shortName: spec.shortName,
		edition: spec.edition,
		year: spec.year,
		startDate: spec.startDate,
		...(spec.endDate ? { endDate: spec.endDate } : {}),
		format: spec.format,
		status: inferStatus(spec),
		accentColor: '#ec4899',
		...(parsed.tiebreakerSetId ? { tiebreakerSetId: parsed.tiebreakerSetId } : {}),
		...(parsed.rules ? { rules: parsed.rules } : {}),
		links: parsed.links ?? {
			sheet: `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`
		},
		standings: parsed.standings ?? [],
		staff: parsed.staff ?? [],
		mappools: parsed.mappools ?? [],
		matches: parsed.matches ?? [],
		qualifiers: parsed.qualifiers ?? []
	};

	await enricher.enrichTournament(rawTournament, fetchMissingPlayers);

	const validated = v.parse(TournamentSchema, rawTournament);
	const outPath = path.join(outDir, `${spec.slug}.json`);
	const tmpPath = `${outPath}.tmp`;
	fs.writeFileSync(tmpPath, `${JSON.stringify(validated, null, '\t')}\n`, 'utf-8');
	fs.renameSync(tmpPath, outPath);

	const mapCount = (validated.mappools ?? []).reduce((n, r) => n + r.maps.length, 0);
	const packCount = (validated.mappools ?? []).filter((r) => Boolean(r.packUrl)).length;
	const staffCount = (validated.staff ?? []).reduce((n, g) => n + g.players.length, 0);

	console.log(
		`✓ ${spec.shortName.padEnd(7)} (${validated.status.padEnd(9)}) | ` +
			`${String(validated.standings.length).padStart(3)} standings | ` +
			`${String(validated.matches?.length ?? 0).padStart(2)} matches | ` +
			`${String(mapCount).padStart(3)} maps (${packCount} packs) | ` +
			`${String(validated.qualifiers?.length ?? 0).padStart(3)} quals | ` +
			`${String(staffCount).padStart(2)} staff` +
			(validated.tiebreakerSetId ? ` | TB ${validated.tiebreakerSetId}` : '')
	);
}

async function main() {
	const outDir = path.resolve('data/tournaments');
	fs.mkdirSync(outDir, { recursive: true });

	const args = process.argv.slice(2);
	const onlyIdx = args.indexOf('--only');
	const filterSlug = onlyIdx !== -1 ? args[onlyIdx + 1] : null;
	const fetchMissingPlayers = args.includes('--enrich-players');

	const targets = filterSlug
		? ARCHIVE_TOURNAMENTS.filter((t) => t.slug === filterSlug || String(t.edition) === filterSlug)
		: ARCHIVE_TOURNAMENTS;

	const enricher = new PlayerEnricher(outDir);
	console.log(
		`Importing ${targets.length} tournament(s) into ${outDir}${fetchMissingPlayers ? ' (with player profile enrichment)' : ''}...`
	);

	for (const spec of targets) {
		try {
			await importSingleTournament(spec, outDir, enricher, fetchMissingPlayers);
		} catch (err) {
			console.error(`✗ Failed ${spec.slug}:`, err instanceof Error ? err.message : err);
		}
	}
}

main();
