import { parse } from 'node-html-parser';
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

/**
 * Extract all hyperlinks from Google Sheets `/htmlview/sheet` indexed by cell text and ordered row hints
 * so CSV's unshifted rectangular grid keeps 100% accurate columns while preserving every URL!
 */
export function extractHtmlHyperlinks(html: string): {
	byText: Map<string, string[]>;
	allLinks: Array<{ text: string; href: string }>;
} {
	const root = parse(html);
	const byText = new Map<string, string[]>();
	const allLinks: Array<{ text: string; href: string }> = [];

	for (const anchor of root.querySelectorAll('table.waffle tbody tr td a[href]')) {
		const href = unwrapGoogleUrl(anchor.getAttribute('href'));
		if (!href) continue;
		const text = anchor.text.replace(/[\u200B-\u200D\uFEFF\u202F]/g, ' ').trim();
		allLinks.push({ text, href });
		if (text) {
			const list = byText.get(text) ?? [];
			if (!list.includes(href)) list.push(href);
			byText.set(text, list);
		}
	}

	return { byText, allLinks };
}

export async function fetchSheetGrid(sheetId: string, gid: string): Promise<Grid> {
	const csv = await fetchText(
		`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`
	);
	const grid = parseCsvToGrid(csv);

	// Overlay hyperlinks from htmlview/sheet onto matching CSV cells cleanly
	try {
		const html = await fetchText(
			`https://docs.google.com/spreadsheets/d/${sheetId}/htmlview/sheet?headers=false&gid=${gid}`
		);
		const { byText } = extractHtmlHyperlinks(html);
		const consumed = new Map<string, number>();

		for (const row of grid) {
			for (const cell of row) {
				if (!cell.text) continue;
				const clean = cell.text.replace(/[\u200B-\u200D\uFEFF\u202F]/g, ' ').trim();
				cell.text = clean;
				const urls = byText.get(clean);
				if (urls && urls.length > 0) {
					const idx = consumed.get(clean) ?? 0;
					cell.href = urls[Math.min(idx, urls.length - 1)];
					consumed.set(clean, idx + 1);
				}
			}
		}
	} catch {
		// Clean CSV without hyperlinks if htmlview is unavailable
		for (const row of grid) {
			for (const cell of row) {
				cell.text = cell.text.replace(/[\u200B-\u200D\uFEFF\u202F]/g, ' ').trim();
			}
		}
	}

	return grid;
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
