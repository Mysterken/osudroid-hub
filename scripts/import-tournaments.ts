import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import { TournamentSchema, type Tournament } from '../src/lib/models/tournament.ts';
import {
	applyTournamentOverrides,
	correctEditionPlayers,
	TournamentEditionOverrideSchema,
	TournamentEntitiesOverrideSchema
} from '../src/lib/models/tournamentOverrides.ts';
import { lastRoundFirst } from '../src/lib/utils/tournamentPools.ts';
import { resolveBpmRanges } from './tournaments/bpmRanges.ts';
import { EDITION_IMPORTERS } from './tournaments/editions/index.ts';
import { PlayerEnricher } from './tournaments/playerEnricher.ts';
import type { ArchiveManifestEntry, EditionImporter } from './tournaments/types.ts';

function inferStatus(spec: ArchiveManifestEntry): 'completed' | 'ongoing' | 'upcoming' {
	if (spec.statusOverride) return spec.statusOverride;
	const today = new Date().toISOString().slice(0, 10);
	if (!spec.endDate || spec.endDate >= today) return 'ongoing';
	return 'completed';
}

function collectWarnings(t: Tournament): string[] {
	const warnings: string[] = [];
	if (t.standings.length === 0) warnings.push('0 standings');
	if (t.format === '2v2' && t.slug !== 'oddt-4') {
		const singleMemberTeams = t.standings.filter((s) => s.players.length < 2);
		if (singleMemberTeams.length > t.standings.length / 2) {
			warnings.push(`${singleMemberTeams.length}/${t.standings.length} single-player 2v2 rows`);
		}
	}
	if (t.status === 'completed' && !t.standings.some((s) => (s.placementRank ?? 999) === 1)) {
		warnings.push('missing 1st');
	}
	if (
		t.standings.some((s) =>
			/https?:\/\/|mappool|not participated/i.test(s.players[0]?.username ?? '')
		)
	) {
		warnings.push('suspect standing username');
	}
	return warnings;
}

function loadOptionalOverride<TSchema extends v.GenericSchema>(
	filePath: string,
	schema: TSchema
): v.InferOutput<TSchema> | undefined {
	if (!fs.existsSync(filePath)) return undefined;
	const parsedJson = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
	return v.parse(schema, parsedJson);
}

function buildRawTournament(
	spec: EditionImporter['meta'],
	parsed: Awaited<ReturnType<EditionImporter['parse']>>
): Tournament {
	return {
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
		mappools: lastRoundFirst(parsed.mappools ?? []),
		matches: parsed.matches ?? [],
		qualifiers: parsed.qualifiers ?? [],
		...(parsed.teamQualifiers?.length ? { teamQualifiers: parsed.teamQualifiers } : {})
	};
}

function logEditionImportSummary(spec: EditionImporter['meta'], validated: Tournament): void {
	const mapCount = (validated.mappools ?? []).reduce((n, r) => n + r.maps.length, 0);
	const packCount = (validated.mappools ?? []).filter((r) => Boolean(r.packUrl)).length;
	const staffCount = (validated.staff ?? []).reduce((n, g) => n + g.players.length, 0);
	const warnings = collectWarnings(validated);
	const tbPart = validated.tiebreakerSetId ? ` | TB ${validated.tiebreakerSetId}` : '';
	const warnPart = warnings.length > 0 ? ` | ⚠ ${warnings.join(', ')}` : '';

	console.log(
		`✓ ${spec.shortName.padEnd(7)} (${validated.format.padEnd(7)}, ${validated.status.padEnd(9)}) | ` +
			`${String(validated.standings.length).padStart(3)} st | ` +
			`${String(validated.matches?.length ?? 0).padStart(2)} mt | ` +
			`${String(mapCount).padStart(3)} mp (${packCount} pk) | ` +
			`${String(validated.qualifiers?.length ?? 0).padStart(3)} ql | ` +
			`${String(staffCount).padStart(2)} sf${tbPart}${warnPart}`
	);
}

async function importSingleEdition(
	importer: EditionImporter,
	outDir: string,
	enricher: PlayerEnricher,
	fetchMissingPlayers: boolean
): Promise<void> {
	const spec = importer.meta;
	const parsed = await importer.parse();
	const overridesDir = path.join(outDir, 'overrides');
	const entitiesOverride = loadOptionalOverride(
		path.join(overridesDir, 'entities.json'),
		TournamentEntitiesOverrideSchema
	);
	const editionOverride = loadOptionalOverride(
		path.join(overridesDir, `${spec.slug}.json`),
		TournamentEditionOverrideSchema
	);
	const rawTournament = correctEditionPlayers(buildRawTournament(spec, parsed), editionOverride);

	resolveBpmRanges(rawTournament.mappools ?? [], entitiesOverride);
	await enricher.enrichTournament(rawTournament, fetchMissingPlayers);

	const mergedTournament = applyTournamentOverrides(
		rawTournament,
		entitiesOverride,
		editionOverride
	);

	const validated = v.parse(TournamentSchema, mergedTournament);
	const outPath = path.join(outDir, `${spec.slug}.json`);
	const tmpPath = `${outPath}.tmp`;
	fs.writeFileSync(tmpPath, `${JSON.stringify(validated, null, '\t')}\n`, 'utf-8');
	fs.renameSync(tmpPath, outPath);

	logEditionImportSummary(spec, validated);
}

async function main() {
	const outDir = path.resolve('data/tournaments');
	fs.mkdirSync(outDir, { recursive: true });

	const args = process.argv.slice(2);
	const onlyIdx = args.indexOf('--only');
	const filterSlug = onlyIdx !== -1 ? args[onlyIdx + 1] : null;
	const fetchMissingPlayers = args.includes('--enrich-players');

	const targets = filterSlug
		? EDITION_IMPORTERS.filter(
				(e) => e.meta.slug === filterSlug || String(e.meta.edition) === filterSlug
			)
		: EDITION_IMPORTERS;

	const enricher = new PlayerEnricher(outDir);
	console.log(
		`Importing ${targets.length} edition(s) into ${outDir}${fetchMissingPlayers ? ' (with player profile enrichment)' : ''}...`
	);

	for (const importer of targets) {
		try {
			await importSingleEdition(importer, outDir, enricher, fetchMissingPlayers);
		} catch (err) {
			console.error(`✗ Failed ${importer.meta.slug}:`, err instanceof Error ? err.message : err);
		}
	}
}

main();
