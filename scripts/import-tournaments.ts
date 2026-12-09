import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';

interface ArchiveSpec {
	edition: number;
	slug: string;
	shortName: string;
	name: string;
	year: number;
	startDate: string;
	endDate: string;
	sheetId: string;
	format?: '1v1' | '2v2' | '3v3' | '4v4' | 'team' | 'country';
}

const ARCHIVE_TOURNAMENTS: ArchiveSpec[] = [
	{
		edition: 1,
		slug: 'oddt-1',
		shortName: 'ODDT 1',
		name: 'osu!droid 1st Discord Tournament',
		year: 2017,
		startDate: '2017-06-20',
		endDate: '2017-06-25',
		sheetId: '1lcPpcsdDS19l7Q1sy4iseRxisn6OQcNli7dBLf6i5fI'
	},
	{
		edition: 2,
		slug: 'oddt-2',
		shortName: 'ODDT 2',
		name: 'osu!droid 2nd Discord Tournament',
		year: 2017,
		startDate: '2017-07-07',
		endDate: '2017-07-29',
		sheetId: '1UqQFqBtINwmQS1ijwfNsOnFmxMtLpOc-gCopRgXDJnA'
	},
	{
		edition: 3,
		slug: 'oddt-3',
		shortName: 'ODDT 3',
		name: 'osu!droid 3rd Discord Tournament',
		year: 2017,
		startDate: '2017-08-12',
		endDate: '2017-09-10',
		sheetId: '1sPBVCKJ4EcxrO21fcdAuOp4LclDQeB77sKMrWmoXNfA'
	},
	{
		edition: 4,
		slug: 'oddt-4',
		shortName: 'ODDT 4',
		name: 'osu!droid 4th Discord Tournament',
		year: 2018,
		startDate: '2017-12-12',
		endDate: '2018-01-20',
		sheetId: '1ld2bpmQEfBJv7Vxl7ude75J9VLzU6mo8r_XGncrHfqw'
	},
	{
		edition: 5,
		slug: 'oddt-5',
		shortName: 'ODDT 5',
		name: 'osu!droid 5th Discord Tournament',
		year: 2018,
		startDate: '2018-07-13',
		endDate: '2018-09-02',
		sheetId: '1-fQBqqQrMrgk2egvshD9tp6Mpbq-gE6hpgdkum0h2fM'
	},
	{
		edition: 6,
		slug: 'oddt-6',
		shortName: 'ODDT 6',
		name: 'osu!droid 6th Discord Tournament',
		year: 2019,
		startDate: '2018-12-15',
		endDate: '2019-02-23',
		sheetId: '14xEpNe_J36h6-un5hJ2ZAH0eiRV7HhsF9Dx-xT49J7U'
	},
	{
		edition: 7,
		slug: 'oddt-7',
		shortName: 'ODDT 7',
		name: 'osu!droid 7th Discord Tournament',
		year: 2019,
		startDate: '2019-07-13',
		endDate: '2019-08-24',
		sheetId: '1M29thizNPpFgojVbCznQ9zo2Yvug7WRtRJWOvZ6jnn4'
	},
	{
		edition: 8,
		slug: 'oddt-8',
		shortName: 'ODDT 8',
		name: 'osu!droid 8th Discord Tournament',
		year: 2020,
		startDate: '2019-12-28',
		endDate: '2020-02-22',
		sheetId: '1e6lsGpHfp57EIKRyWxQJ-AhabVrDmVJk--QTL85iw3c',
		format: 'team'
	},
	{
		edition: 9,
		slug: 'oddt-9',
		shortName: 'ODDT 9',
		name: 'osu!droid 9th Discord Tournament',
		year: 2020,
		startDate: '2020-08-01',
		endDate: '2020-09-27',
		sheetId: '1q9GPo2Hp3L3mshhBFY9KiljWY8WLvMWqbpbPI4VYOnk'
	},
	{
		edition: 10,
		slug: 'oddt-10',
		shortName: 'ODDT 10',
		name: 'osu!droid 10th Discord Tournament',
		year: 2021,
		startDate: '2020-12-26',
		endDate: '2021-02-21',
		sheetId: '1XK92k4IkVPDwQjR2fIMPSt9_B0mQeILMrA8_k-5Vtw4',
		format: 'country'
	},
	{
		edition: 11,
		slug: 'oddt-11',
		shortName: 'ODDT 11',
		name: 'osu!droid 11th Discord Tournament',
		year: 2021,
		startDate: '2021-07-24',
		endDate: '2021-09-12',
		sheetId: '1rs-Cm1rQp7fW_C0MyeEKiUGS1raJGzJmiz6Py29N3pg'
	},
	{
		edition: 12,
		slug: 'oddt-12',
		shortName: 'ODDT 12',
		name: 'osu!droid 12th Discord Tournament',
		year: 2022,
		startDate: '2022-01-01',
		endDate: '2022-02-23',
		sheetId: '1CEZ5U8jDBGxgYqJQwtP-bhxLb4lmjEI0wHmFg00WOvA'
	},
	{
		edition: 13,
		slug: 'oddt-13',
		shortName: 'ODDT 13',
		name: 'osu!droid 13th Discord Tournament',
		year: 2022,
		startDate: '2022-07-18',
		endDate: '2022-09-25',
		sheetId: '1Qj61EUvCYytP5sk5SIvTdoc3-cudi0KOaFooqrDXdCc'
	},
	{
		edition: 14,
		slug: 'oddt-14',
		shortName: 'ODDT 14',
		name: 'osu!droid 14th Discord Tournament',
		year: 2023,
		startDate: '2022-12-24',
		endDate: '2023-02-05',
		sheetId: '1CujcrIMry8XI0kJKay8UDaakT93jkRpXbV3wkUoPPGs'
	},
	{
		edition: 15,
		slug: 'oddt-15',
		shortName: 'ODDT 15',
		name: 'osu!droid 15th Discord Tournament',
		year: 2024,
		startDate: '2023-12-23',
		endDate: '2024-02-04',
		sheetId: '1Q5tEK9NEsyqSYlimj2eF8K2jc2yFBS0uL-IPfa4NgvM'
	},
	{
		edition: 16,
		slug: 'oddt-16',
		shortName: 'ODDT 16',
		name: 'osu!droid 16th Discord Tournament',
		year: 2025,
		startDate: '2025-01-04',
		endDate: '2025-02-16',
		sheetId: '1SZP36vA9gOaNAd5nC25-N0zyTPME6vFVwhlJFgSgtLw'
	},
	{
		edition: 17,
		slug: 'oddt-17',
		shortName: 'ODDT 17',
		name: 'osu!droid 17th Discord Tournament',
		year: 2025,
		startDate: '2025-08-22',
		endDate: '2025-10-12',
		sheetId: '1n6vx6A-qqyiRR8V6UuWzqaOUkCRTjZzVSwkgpcUIsqw'
	},
	{
		edition: 18,
		slug: 'oddt-18',
		shortName: 'ODDT 18',
		name: 'osu!droid 18th Discord Tournament',
		year: 2026,
		startDate: '2026-05-15',
		endDate: '2026-06-28',
		sheetId: '1FzrA8nZI3WvmQtqaxQ7dA1Wt0H_gDDxq0SLQUP29GjI'
	}
];

interface SheetTab {
	name: string;
	gid: string;
}

interface ParsedPlayer {
	uid?: number;
	username: string;
	country?: string;
	rank?: number;
}

interface ParsedStanding {
	placement: string;
	placementRank: number;
	seed?: string;
	teamName?: string;
	country?: string;
	players: ParsedPlayer[];
}

interface ParsedMap {
	slot: string;
	title: string;
	description?: string;
	beatmapsetId?: number;
	beatmapId?: number;
	sr?: number;
	droidSr?: number;
	mapper?: string;
	nominator?: string;
	url?: string;
}

interface ParsedRound {
	round: string;
	maps: ParsedMap[];
}

const ImportTournamentSchema = v.object({
	slug: v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/)),
	name: v.pipe(v.string(), v.minLength(1)),
	shortName: v.pipe(v.string(), v.minLength(1)),
	edition: v.number(),
	year: v.number(),
	startDate: v.string(),
	endDate: v.optional(v.string()),
	format: v.picklist(['1v1', '2v2', '3v3', '4v4', 'team', 'country']),
	status: v.picklist(['completed', 'ongoing', 'upcoming']),
	description: v.optional(v.string()),
	accentColor: v.optional(v.string()),
	links: v.object({
		sheet: v.optional(v.string()),
		bracket: v.optional(v.string()),
		discord: v.optional(v.string()),
		stream: v.optional(v.string())
	}),
	standings: v.array(v.unknown()),
	mappools: v.array(v.unknown())
});

function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		const next = text[i + 1];

		if (inQuotes) {
			if (ch === '"' && next === '"') {
				cell += '"';
				i++;
			} else if (ch === '"') {
				inQuotes = false;
			} else {
				cell += ch;
			}
			continue;
		}

		if (ch === '"') {
			inQuotes = true;
		} else if (ch === ',') {
			row.push(cell.trim());
			cell = '';
		} else if (ch === '\r' && next === '\n') {
			row.push(cell.trim());
			rows.push(row);
			row = [];
			cell = '';
			i++;
		} else if (ch === '\n' || ch === '\r') {
			row.push(cell.trim());
			rows.push(row);
			row = [];
			cell = '';
		} else {
			cell += ch;
		}
	}

	if (cell.length > 0 || row.length > 0) {
		row.push(cell.trim());
		rows.push(row);
	}

	return rows;
}

async function fetchText(url: string): Promise<string> {
	const res = await fetch(url, {
		headers: { 'User-Agent': 'osudroid-hub-importer/1.0' },
		signal: AbortSignal.timeout(20_000)
	});
	if (!res.ok) {
		throw new Error(`HTTP ${res.status} for ${url}`);
	}
	return res.text();
}

function discoverTabs(html: string): SheetTab[] {
	const tabs: SheetTab[] = [];
	const regex = /items\.push\(\{name:\s*"((?:[^"\\]|\\.)*)".*?gid:\s*"(\d+)"/g;
	for (const match of html.matchAll(regex)) {
		const rawName = match[1].replace(/\\\//g, '/').replace(/\\"/g, '"');
		tabs.push({ name: rawName, gid: match[2] });
	}
	return tabs;
}

function placementToRank(placement: string): number {
	const clean = placement.trim();
	const upper = clean.toUpperCase();
	if (/^#?1(ST)?$/i.test(clean) || upper === 'WINNER' || upper === 'CHAMPION') return 1;
	if (/^#?2(ND)?$/i.test(clean)) return 2;
	if (/^#?3(RD)?$/i.test(clean)) return 3;
	if (/^#?(\d+)(st|nd|rd|th)?$/i.test(clean)) {
		const m = clean.match(/^#?(\d+)/);
		if (m) return Number(m[1]);
	}
	if (upper === 'F') return 4;
	if (upper === 'SF') return 5;
	if (upper === 'QF') return 7;
	const topMatch = clean.match(/^Top\s+(\d+)/i);
	if (topMatch) return Number(topMatch[1]);
	if (upper === 'QLF' || upper === 'QUALIFIED') return 48;
	if (upper === 'QL' || upper === 'QUALIFIERS') return 64;
	if (upper === 'ELIMINATED') return 128;
	if (upper === 'FF' || upper === 'DQ') return 500;
	return 900;
}

function normalizePlacement(raw: string): string {
	const clean = raw.trim();
	if (!clean) return 'Participant';
	if (clean === '1' || clean === '#1') return '1st';
	if (clean === '2' || clean === '#2') return '2nd';
	if (clean === '3' || clean === '#3') return '3rd';
	if (/^#\d+$/.test(clean)) return `${clean.slice(1)}th`;
	return clean;
}

function parseStandingsCsv(rows: string[][]): ParsedStanding[] {
	if (rows.length < 2) return [];

	let headerIdx = -1;
	let cols = {
		seed: -1,
		name: -1,
		uid: -1,
		rank: -1,
		result: -1,
		country: -1,
		team: -1
	};

	for (let r = 0; r < Math.min(rows.length, 15); r++) {
		const cells = rows[r].map((c) => c.toLowerCase().trim());
		const nameIdx = cells.findIndex((c) =>
			['player name', 'team member', 'player', 'username', 'players', 'player 1'].some(
				(k) => c === k || c.includes(k)
			)
		);
		const uidIdx = cells.findIndex((c) => ['uid', 'user id', 'id'].includes(c));
		const resultIdx = cells.findIndex((c) =>
			['result', 'placement', 'placing', 'final result'].some((k) => c === k || c.includes(k))
		);

		if (nameIdx !== -1 && (uidIdx !== -1 || resultIdx !== -1)) {
			headerIdx = r;
			cols = {
				seed: cells.findIndex((c) => c === 'seed' || c.includes('seed')),
				name: nameIdx,
				uid: uidIdx,
				rank: cells.findIndex((c) => c === 'rank' || c === 'global rank'),
				result: resultIdx,
				country: cells.findIndex(
					(c) => c.includes('country') || c === 'region' || c === 'nationality'
				),
				team: cells.findIndex((c) => c === 'team' || c === 'team name' || c === 'squad')
			};
			break;
		}
	}

	if (headerIdx === -1) return [];

	const standings: ParsedStanding[] = [];
	const seen = new Set<string>();
	let lastTeamStanding: ParsedStanding | null = null;

	for (let r = headerIdx + 1; r < rows.length; r++) {
		const row = rows[r];
		const rawName = (row[cols.name] ?? '').trim();
		if (!rawName || /^(player\s*name|team\s*member)$/i.test(rawName)) continue;

		const rawUid = cols.uid >= 0 ? (row[cols.uid] ?? '').replace(/[^\d]/g, '') : '';
		const uid = rawUid ? Number(rawUid) : undefined;
		const key = uid ? `uid:${uid}` : `name:${rawName.toLowerCase()}`;
		if (seen.has(key)) continue;
		seen.add(key);

		const rawResult = cols.result >= 0 ? (row[cols.result] ?? '').trim() : '';
		const teamName = cols.team >= 0 ? (row[cols.team] ?? '').trim() || undefined : undefined;
		// Merged cells in Google Sheets sometimes leave col[country] blank and put value in col[country + 1]
		const country =
			cols.country >= 0
				? (row[cols.country] ?? '').trim() || (row[cols.country + 1] ?? '').trim() || undefined
				: undefined;
		const rawRank = cols.rank >= 0 ? (row[cols.rank] ?? '').replace(/[^\d]/g, '') : '';
		const rank = rawRank ? Number(rawRank) : undefined;

		const playerObj: ParsedPlayer = {
			...(uid && uid > 0 ? { uid } : {}),
			username: rawName,
			...(country ? { country } : {}),
			...(rank && rank > 0 ? { rank } : {})
		};

		// Teammate continuation row in team tournaments (blank Team Name & Result beneath previous team)
		if (cols.team >= 0 && !teamName && !rawResult && lastTeamStanding) {
			lastTeamStanding.players.push(playerObj);
			continue;
		}

		const placement = normalizePlacement(rawResult);
		const placementRank = placementToRank(placement);
		const seed = cols.seed >= 0 ? (row[cols.seed] ?? '').trim() || undefined : undefined;

		const entry: ParsedStanding = {
			placement,
			placementRank,
			...(seed ? { seed } : {}),
			...(teamName ? { teamName } : {}),
			...(country ? { country } : {}),
			players: [playerObj]
		};

		standings.push(entry);
		lastTeamStanding = teamName ? entry : null;
	}

	standings.sort((a, b) => a.placementRank - b.placementRank);
	return standings;
}

const SLOT_REGEX = /^(NM|HD|HR|DT|FM|TB)\d*$/i;
const ROUND_HEADINGS = [
	'QUALIFIERS',
	'GROUP STAGE',
	'PLAY-OFF',
	'PLAYOFF',
	'ROUND OF 32',
	'ROUND OF 16',
	'QUARTERFINALS',
	'QUARTER-FINALS',
	'SEMIFINALS',
	'SEMI-FINALS',
	'FINALS',
	'GRAND FINALS'
];

function parseMappoolCsv(rows: string[][]): ParsedRound[] {
	const rounds: ParsedRound[] = [];
	let currentRound = 'Mappool';
	const roundMap = new Map<string, ParsedMap[]>();

	let colIdx = {
		slot: 1,
		title: 3,
		desc: 8,
		sr: 9,
		droidSr: 10,
		beatmapId: 17,
		mapper: 18,
		url: 20
	};

	for (const row of rows) {
		const joinedUpper = row.join(' ').toUpperCase();

		// Detect round banner rows (skip rows that also look like data or legends)
		const matchedRound = ROUND_HEADINGS.find(
			(heading) =>
				row.slice(0, 6).some((cell) => cell.trim().toUpperCase() === heading) ||
				(joinedUpper.includes(heading) && !row.some((c) => SLOT_REGEX.test(c.trim())))
		);
		if (matchedRound) {
			currentRound = matchedRound.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
			continue;
		}

		// Detect header row to calibrate column indices dynamically
		const lowerCells = row.map((c) => c.toLowerCase().trim());
		const modsCol = lowerCells.findIndex((c) => c === 'mods' || c === 'mod' || c === 'slot');
		const nameCol = lowerCells.findIndex(
			(c) => c.includes('beatmap name') || c === 'song' || c === 'beatmap'
		);
		if (modsCol !== -1 && nameCol !== -1) {
			colIdx = {
				slot: modsCol,
				title: nameCol,
				desc: lowerCells.findIndex((c) => c === 'description' || c === 'skillset'),
				sr: lowerCells.findIndex((c) => c === 'star rating' || c === 'sr'),
				droidSr: lowerCells.findIndex((c) => c === 'droid sr'),
				beatmapId: lowerCells.findIndex((c) => c === 'beatmap id' || c === 'id'),
				mapper: lowerCells.findIndex((c) => c === 'creator' || c === 'mapper'),
				url: lowerCells.findIndex((c) => c.includes('link') || c.includes('url'))
			};
			continue;
		}

		const slotCellIdx = row.findIndex((c, idx) => idx <= 4 && SLOT_REGEX.test(c.trim()));
		if (slotCellIdx === -1) continue;

		const slot = row[slotCellIdx].trim().toUpperCase();
		const title =
			(row[colIdx.title] ?? '').trim() ||
			row.slice(slotCellIdx + 1, slotCellIdx + 6).find((c) => c.includes(' - ')) ||
			'';
		if (!title) continue;

		let beatmapsetId: number | undefined;
		let beatmapId: number | undefined;
		let osuUrl: string | undefined;

		for (const cell of row) {
			const urlMatch = cell.match(
				/https?:\/\/osu\.ppy\.sh\/beatmapsets\/(\d+)(?:#(?:osu|taiko|fruits|mania)\/(\d+))?/i
			);
			if (urlMatch) {
				beatmapsetId = Number(urlMatch[1]);
				if (urlMatch[2]) beatmapId = Number(urlMatch[2]);
				osuUrl = urlMatch[0];
				break;
			}
		}

		if (!beatmapId && colIdx.beatmapId >= 0) {
			const rawId = (row[colIdx.beatmapId] ?? '').replace(/[^\d]/g, '');
			if (rawId) beatmapId = Number(rawId);
		}

		const srVal = colIdx.sr >= 0 ? Number.parseFloat(row[colIdx.sr] ?? '') : Number.NaN;
		const droidSrVal =
			colIdx.droidSr >= 0 ? Number.parseFloat(row[colIdx.droidSr] ?? '') : Number.NaN;
		const desc = colIdx.desc >= 0 ? (row[colIdx.desc] ?? '').trim() || undefined : undefined;
		const mapper = colIdx.mapper >= 0 ? (row[colIdx.mapper] ?? '').trim() || undefined : undefined;

		const mapEntry: ParsedMap = {
			slot,
			title,
			...(desc ? { description: desc } : {}),
			...(beatmapsetId ? { beatmapsetId } : {}),
			...(beatmapId ? { beatmapId } : {}),
			...(Number.isFinite(srVal) && srVal > 0 ? { sr: srVal } : {}),
			...(Number.isFinite(droidSrVal) && droidSrVal > 0 ? { droidSr: droidSrVal } : {}),
			...(mapper ? { mapper } : {}),
			...(osuUrl ? { url: osuUrl } : {})
		};

		const existing = roundMap.get(currentRound) ?? [];
		existing.push(mapEntry);
		roundMap.set(currentRound, existing);
	}

	for (const [round, maps] of roundMap.entries()) {
		if (maps.length > 0) {
			rounds.push({ round, maps });
		}
	}

	return rounds;
}

function extractLinksFromInfoCsv(rows: string[][], sheetUrl: string) {
	const links: { sheet: string; bracket?: string; discord?: string; stream?: string } = {
		sheet: sheetUrl
	};

	for (const row of rows) {
		const rowText = row.join(' ');
		for (const cell of row) {
			const urlMatch = cell.match(/https?:\/\/[^\s,"]+/);
			if (!urlMatch) continue;
			const url = urlMatch[0];
			if (/challonge\.com/i.test(url) && !links.bracket) {
				links.bracket = url;
			} else if (/discord\.(gg|com\/invite)/i.test(url) && !links.discord) {
				links.discord = url;
			} else if (
				(/youtube\.com|twitch\.tv/i.test(url) || /livestream/i.test(rowText)) &&
				!links.stream
			) {
				links.stream = url;
			}
		}
	}

	return links;
}

function inferStatus(endDate: string): 'completed' | 'ongoing' | 'upcoming' {
	const today = new Date().toISOString().slice(0, 10);
	if (endDate < today) return 'completed';
	return 'ongoing';
}

async function importSingleSheet(spec: ArchiveSpec, outDir: string): Promise<void> {
	const sheetUrl = `https://docs.google.com/spreadsheets/d/${spec.sheetId}/edit?usp=sharing`;
	const html = await fetchText(`https://docs.google.com/spreadsheets/d/${spec.sheetId}/htmlview`);
	const tabs = discoverTabs(html);

	const infoTab = tabs.find((t) => /info|rules/i.test(t.name)) ?? tabs[0];
	const participantTab =
		tabs.find(
			(t) => /participant|player|teams/i.test(t.name) && !/tryout|schedule/i.test(t.name)
		) ?? tabs.find((t) => t.gid === '0');
	const mappoolTab = tabs.find((t) => /map\s*pool/i.test(t.name));

	let links: { sheet: string; bracket?: string; discord?: string; stream?: string } = {
		sheet: sheetUrl
	};
	if (infoTab) {
		try {
			const infoCsv = await fetchText(
				`https://docs.google.com/spreadsheets/d/${spec.sheetId}/export?format=csv&gid=${infoTab.gid}`
			);
			links = extractLinksFromInfoCsv(parseCsv(infoCsv), sheetUrl);
		} catch {
			// keep sheet link
		}
	}

	let standings: ParsedStanding[] = [];
	if (participantTab) {
		try {
			const partCsv = await fetchText(
				`https://docs.google.com/spreadsheets/d/${spec.sheetId}/export?format=csv&gid=${participantTab.gid}`
			);
			standings = parseStandingsCsv(parseCsv(partCsv));
		} catch {
			// empty standings
		}
	}

	let mappools: ParsedRound[] = [];
	if (mappoolTab) {
		try {
			const poolCsv = await fetchText(
				`https://docs.google.com/spreadsheets/d/${spec.sheetId}/export?format=csv&gid=${mappoolTab.gid}`
			);
			mappools = parseMappoolCsv(parseCsv(poolCsv));
		} catch {
			// empty mappools
		}
	}

	const payload = {
		slug: spec.slug,
		name: spec.name,
		shortName: spec.shortName,
		edition: spec.edition,
		year: spec.year,
		startDate: spec.startDate,
		endDate: spec.endDate,
		format: spec.format ?? '1v1',
		status: inferStatus(spec.endDate),
		accentColor: '#ec4899',
		links,
		standings,
		mappools
	};

	const validated = v.parse(ImportTournamentSchema, payload);
	const outPath = path.join(outDir, `${spec.slug}.json`);
	fs.writeFileSync(outPath, `${JSON.stringify(validated, null, '\t')}\n`, 'utf-8');
	console.log(
		`✓ ${spec.shortName.padEnd(8)} (${spec.slug}) -> ${standings.length} standings, ${mappools.reduce((n, r) => n + r.maps.length, 0)} maps`
	);
}

async function main() {
	const outDir = path.resolve('data/tournaments');
	fs.mkdirSync(outDir, { recursive: true });

	const args = process.argv.slice(2);
	const onlyIdx = args.indexOf('--only');
	const filterSlug = onlyIdx !== -1 ? args[onlyIdx + 1] : null;

	const targets = filterSlug
		? ARCHIVE_TOURNAMENTS.filter((t) => t.slug === filterSlug || String(t.edition) === filterSlug)
		: ARCHIVE_TOURNAMENTS;

	console.log(`Importing ${targets.length} tournament(s) into ${outDir}...`);
	for (const spec of targets) {
		try {
			await importSingleSheet(spec, outDir);
		} catch (err) {
			console.error(`✗ Failed ${spec.slug}:`, err instanceof Error ? err.message : err);
		}
	}
}

main();
