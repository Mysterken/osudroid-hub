import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import {
	TournamentFormatSchema,
	TournamentSchema,
	type Tournament,
	type TournamentFormat
} from '../src/lib/models/tournament.ts';

const UNOFFICIAL_DIR = path.resolve('data/tournaments/unofficial');

function printUsage(): void {
	console.log(`Usage:
  pnpm run tournament:init <slug> [--name "Tournament Name"] [--format 1v1|2v2|3v3|4v4|team|country|ranking] [--force]
  pnpm run tournament:validate [file-or-dir]`);
}

function getArgValue(args: string[], flag: string): string | undefined {
	const eq = args.find((a) => a.startsWith(`${flag}=`));
	if (eq) return eq.slice(flag.length + 1);
	const idx = args.indexOf(flag);
	if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
	return undefined;
}

function cmdInit(args: string[]): void {
	const slug = args.find((a) => !a.startsWith('-'));
	if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
		console.error('Error: Provide a valid lowercase slug matching /^[a-z0-9-]+$/.');
		printUsage();
		process.exit(1);
	}

	const force = args.includes('--force');
	const name =
		getArgValue(args, '--name') ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
	const shortName =
		getArgValue(args, '--short') ??
		slug
			.split('-')
			.map((w) => w.slice(0, 3).toUpperCase())
			.join(' ')
			.slice(0, 14);
	const rawFormat = getArgValue(args, '--format') ?? '1v1';
	const parsedFormat = v.safeParse(TournamentFormatSchema, rawFormat);
	if (!parsedFormat.success) {
		console.error(
			`Error: Invalid format "${rawFormat}". Expected one of 1v1, 2v2, 3v3, 4v4, team, country, ranking.`
		);
		process.exit(1);
	}
	const format: TournamentFormat = parsedFormat.output;

	fs.mkdirSync(UNOFFICIAL_DIR, { recursive: true });
	const outPath = path.join(UNOFFICIAL_DIR, `${slug}.json`);
	if (fs.existsSync(outPath) && !force) {
		console.error(`Error: File already exists at ${outPath}. Pass --force to overwrite.`);
		process.exit(1);
	}

	const today = new Date().toISOString().slice(0, 10);
	const year = Number(today.slice(0, 4));
	const starter: Tournament = {
		slug,
		name,
		shortName,
		year,
		startDate: today,
		endDate: today,
		format,
		status: 'completed',
		category: 'unofficial',
		description: 'Community / unofficial osu!droid tournament.',
		accentColor: '#ec4899',
		rules: {
			format: `${format.toUpperCase()} double elimination`,
			scoring: 'ScoreV2',
			elimination: 'Best of 9 / 11 / 13'
		},
		links: {},
		standings: [
			{
				placement: '1st',
				placementRank: 1,
				...(format !== '1v1' ? { teamName: 'Champion Team' } : {}),
				players: [{ username: 'WinnerPlayer', countryCode: 'US', seed: 1 }]
			},
			{
				placement: '2nd',
				placementRank: 2,
				...(format !== '1v1' ? { teamName: 'Runner-Up Team' } : {}),
				players: [{ username: 'FinalistPlayer', countryCode: 'JP', seed: 2 }]
			}
		],
		staff: [
			{
				role: 'Host',
				players: [{ username: 'HostPlayer' }],
				grantsBadge: false
			}
		],
		mappools: [
			{
				round: 'Grand Finals',
				maps: [
					{
						slot: 'NM1',
						title: 'Artist - Sample Beatmap [Diff]',
						sr: 6.5
					}
				]
			}
		],
		matches: [
			{
				id: 'GF-1',
				round: 'Grand Finals',
				bracket: 'grand_finals',
				teamA: format !== '1v1' ? 'Champion Team' : 'WinnerPlayer',
				teamB: format !== '1v1' ? 'Runner-Up Team' : 'FinalistPlayer',
				scoreA: 7,
				scoreB: 4
			}
		],
		qualifiers: []
	};

	const validation = v.safeParse(TournamentSchema, starter);
	if (!validation.success) {
		console.error('Internal template validation failed:', validation.issues);
		process.exit(1);
	}

	fs.writeFileSync(outPath, `${JSON.stringify(validation.output, null, '\t')}\n`, 'utf-8');
	console.log(`Created unofficial tournament starter at ${path.relative(process.cwd(), outPath)}`);
}

function validateFile(filePath: string): boolean {
	try {
		const raw = fs.readFileSync(filePath, 'utf-8');
		const json: unknown = JSON.parse(raw);
		const result = v.safeParse(TournamentSchema, json);
		if (!result.success) {
			console.error(`✗ ${filePath}:`);
			for (const issue of result.issues) {
				const dotPath = issue.path?.map((p) => String(p.key)).join('.') || '<root>';
				console.error(`    - ${dotPath}: ${issue.message}`);
			}
			return false;
		}
		console.log(
			`✓ ${filePath} (${result.output.slug}, category=${result.output.category ?? 'unofficial'}, ` +
				`${result.output.standings.length} standings, ${result.output.matches?.length ?? 0} matches)`
		);
		return true;
	} catch (err) {
		console.error(`✗ ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
		return false;
	}
}

function cmdValidate(args: string[]): void {
	const targetArg = args.find((a) => !a.startsWith('-'));
	const targetPath = targetArg ? path.resolve(targetArg) : UNOFFICIAL_DIR;

	if (!fs.existsSync(targetPath)) {
		if (!targetArg) {
			console.log(
				`No unofficial tournament directory at ${UNOFFICIAL_DIR} yet (nothing to validate).`
			);
			return;
		}
		console.error(`Error: Path not found: ${targetPath}`);
		process.exit(1);
	}

	const stat = fs.statSync(targetPath);
	const files = stat.isDirectory()
		? fs
				.readdirSync(targetPath, { withFileTypes: true })
				.filter((e) => e.isFile() && e.name.endsWith('.json') && !e.name.startsWith('.'))
				.map((e) => path.join(targetPath, e.name))
				.sort()
		: [targetPath];

	if (files.length === 0) {
		console.log(`No JSON files found in ${targetPath}.`);
		return;
	}

	let ok = true;
	for (const file of files) {
		if (!validateFile(file)) ok = false;
	}

	if (!ok) {
		process.exit(1);
	}
}

function main(): void {
	const [subcommand, ...rest] = process.argv.slice(2);
	if (subcommand === 'init') {
		cmdInit(rest);
		return;
	}
	if (subcommand === 'validate') {
		cmdValidate(rest);
		return;
	}
	printUsage();
	process.exit(1);
}

main();
