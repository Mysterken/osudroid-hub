import * as cheerio from 'cheerio';
import type { Cell, Grid, SheetTab } from './types.ts';

export async function fetchText(url: string): Promise<string> {
	const res = await fetch(url, {
		headers: { 'User-Agent': 'osudroid-hub-importer/2.0' },
		signal: AbortSignal.timeout(25_000)
	});
	if (!res.ok) {
		throw new Error(`HTTP ${res.status} for ${url}`);
	}
	return res.text();
}

export async function fetchSpreadsheetTabs(sheetId: string): Promise<SheetTab[]> {
	const html = await fetchText(`https://docs.google.com/spreadsheets/d/${sheetId}/htmlview`);
	const tabs: SheetTab[] = [];
	const regex = /items\.push\(\{name:\s*"((?:[^"\\]|\\.)*)".*?gid:\s*"(\d+)"/g;
	for (const match of html.matchAll(regex)) {
		const name = match[1].replace(/\\\//g, '/').replace(/\\"/g, '"');
		tabs.push({ name, gid: match[2] });
	}
	return tabs;
}

export function unwrapGoogleUrl(rawHref?: string): string | undefined {
	if (!rawHref) return undefined;
	const trimmed = rawHref.trim();
	if (!trimmed || trimmed.startsWith('#')) return undefined;
	try {
		const parsed = new URL(trimmed);
		if (parsed.hostname === 'www.google.com' && parsed.pathname === '/url') {
			const q = parsed.searchParams.get('q') || parsed.searchParams.get('url');
			if (q) return q;
		}
		return trimmed;
	} catch {
		return trimmed;
	}
}

export function parseHtmlSheetToGrid(html: string): Grid {
	const $ = cheerio.load(html);
	const rows = $('table.waffle tbody tr').toArray();
	const grid: Grid = [];
	const occupied = new Map<number, Set<number>>();

	for (let r = 0; r < rows.length; r++) {
		const rowEl = rows[r];
		const cells = $(rowEl).children('td').toArray();
		if (cells.length === 0) continue;

		const targetRowIdx = grid.length;
		if (!grid[targetRowIdx]) grid[targetRowIdx] = [];
		const rowOccupied = occupied.get(targetRowIdx) ?? new Set<number>();

		let colCursor = 0;
		for (const tdEl of cells) {
			while (rowOccupied.has(colCursor)) {
				colCursor++;
			}

			const $td = $(tdEl);
			$td.find('br').replaceWith('\n');
			const colspan = Math.max(1, Number.parseInt($td.attr('colspan') ?? '1', 10) || 1);
			const rowspan = Math.max(1, Number.parseInt($td.attr('rowspan') ?? '1', 10) || 1);

			const text = $td
				.text()
				.replace(/[\u200B-\u200D\uFEFF\u202F]/g, ' ')
				.replace(/\r/g, '')
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean)
				.join('\n')
				.trim();

			const anchor = $td.find('a[href]').first();
			const href = unwrapGoogleUrl(anchor.attr('href'));
			const cellValue: Cell = href ? { text, href } : { text };

			for (let dr = 0; dr < rowspan; dr++) {
				const rr = targetRowIdx + dr;
				if (!grid[rr]) grid[rr] = [];
				if (!occupied.has(rr)) occupied.set(rr, new Set<number>());
				const occ = occupied.get(rr)!;

				for (let dc = 0; dc < colspan; dc++) {
					const cc = colCursor + dc;
					occ.add(cc);
					// Populate origin cell with text+href; fill spanned cells cleanly with empty filler so column indices stay exact
					grid[rr][cc] = dr === 0 && dc === 0 ? cellValue : { text: '' };
				}
			}

			colCursor += colspan;
		}
	}

	// Ensure contiguous arrays with empty cells instead of sparse holes
	for (const row of grid) {
		for (let c = 0; c < row.length; c++) {
			if (!row[c]) row[c] = { text: '' };
		}
	}

	return grid;
}

export async function fetchSheetGrid(sheetId: string, gid: string): Promise<Grid> {
	try {
		const html = await fetchText(
			`https://docs.google.com/spreadsheets/d/${sheetId}/htmlview/sheet?headers=false&gid=${gid}`
		);
		const grid = parseHtmlSheetToGrid(html);
		if (grid.length > 0) return grid;
	} catch {
		// Fall back to CSV export if htmlview/sheet fails
	}

	const csv = await fetchText(
		`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`
	);
	return parseCsvToGrid(csv);
}

export function parseCsvToGrid(text: string): Grid {
	const grid: Grid = [];
	let row: Cell[] = [];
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
			row.push({ text: cell.trim() });
			cell = '';
		} else if (ch === '\r' && next === '\n') {
			row.push({ text: cell.trim() });
			grid.push(row);
			row = [];
			cell = '';
			i++;
		} else if (ch === '\n' || ch === '\r') {
			row.push({ text: cell.trim() });
			grid.push(row);
			row = [];
			cell = '';
		} else {
			cell += ch;
		}
	}

	if (cell.length > 0 || row.length > 0) {
		row.push({ text: cell.trim() });
		grid.push(row);
	}

	return grid;
}
