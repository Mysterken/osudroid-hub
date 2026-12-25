import fs from 'node:fs';
import path from 'node:path';
import * as v from 'valibot';
import { medalFileSchema, type MedalFile } from '#lib/models/medal.ts';
import logger from '#lib/utils/logger.ts';

let medalsPath = path.resolve(process.env.MEDALS_FILE || 'data/medals/medals.json');
let signature = '';
let current: MedalFile | null = null;

/** Override the medal file path and forget what was loaded (primarily for tests). */
export function configureMedalsPath(customPath: string): void {
	medalsPath = path.resolve(customPath);
	signature = '';
	current = null;
}

/**
 * The medal set, reloaded when the file changes. `null` when there is no file. A file that fails
 * to load is reported once and the previous set stays in use.
 */
export function getMedalSet(): MedalFile | null {
	let stat: fs.Stats;
	try {
		stat = fs.statSync(medalsPath);
	} catch {
		signature = '';
		current = null;
		return current;
	}

	// ctime too: fixing the permissions or owner of an unreadable file changes only that
	const next = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
	if (next === signature) return current;
	signature = next;

	try {
		const json: unknown = JSON.parse(fs.readFileSync(medalsPath, 'utf-8'));
		const result = v.safeParse(medalFileSchema, json);
		if (result.success) {
			current = result.output;
		} else {
			logger.warn(
				{ issues: result.issues.map((i) => `${v.getDotPath(i) ?? ''}: ${i.message}`) },
				'Invalid medal file; keeping the previous medal set'
			);
		}
	} catch (err) {
		logger.warn({ err }, 'Failed to read the medal file; keeping the previous medal set');
	}
	return current;
}

/** Path of an icon named by the medal file, or `null` when there is no such icon. */
export function resolveIconPath(name: string): string | null {
	if (!/^[a-z0-9-]+\.svg$/.test(name)) return null;
	const file = path.join(path.dirname(medalsPath), 'icons', name);
	return fs.existsSync(file) ? file : null;
}
