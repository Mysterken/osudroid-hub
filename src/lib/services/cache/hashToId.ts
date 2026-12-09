import fs from 'fs/promises';
import path from 'path';
import logger from '#lib/utils/logger.ts';

const WRITE_DEBOUNCE_MS = 5000; // 5 seconds

let cachePath = path.resolve('data/hashToIdCache.json');
let memoryCache: Map<string, number> | null = null;
let loadPromise: Promise<Map<string, number>> | null = null;
let writeTimeout: NodeJS.Timeout | null = null;
let isDirty = false;

/**
 * Override the hash-to-ID cache file path and reset in-memory state (primarily for tests).
 */
export function configureHashCachePath(customPath: string): void {
	if (writeTimeout) {
		clearTimeout(writeTimeout);
		writeTimeout = null;
	}
	cachePath = customPath;
	memoryCache = null;
	loadPromise = null;
	isDirty = false;
}

async function writeCacheAtomically(targetPath: string, cache: Map<string, number>): Promise<void> {
	const dir = path.dirname(targetPath);
	await fs.mkdir(dir, { recursive: true });
	const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
	const obj = Object.fromEntries(cache.entries());
	await fs.writeFile(tmpPath, JSON.stringify(obj, null, 2), 'utf-8');
	await fs.rename(tmpPath, targetPath);
}

export async function loadHashCache(): Promise<Map<string, number>> {
	if (memoryCache) {
		return memoryCache;
	}

	if (!loadPromise) {
		loadPromise = (async () => {
			try {
				const raw = await fs.readFile(cachePath, 'utf-8');
				const json = JSON.parse(raw) as Record<string, number>;
				memoryCache = new Map(Object.entries(json));
				logger.info(`✅ Loaded ${memoryCache.size} hash mappings from cache`);
			} catch (error) {
				logger.warn({ error }, '⚠️ No hash cache found, starting fresh.');
				memoryCache = new Map();
			}
			return memoryCache;
		})().finally(() => {
			loadPromise = null;
		});
	}

	return loadPromise;
}

export async function saveHashCache(cache: Map<string, number>) {
	memoryCache = cache;
	isDirty = true;

	if (writeTimeout) {
		clearTimeout(writeTimeout);
	}

	const targetPath = cachePath;
	writeTimeout = setTimeout(async () => {
		if (!isDirty) return;

		try {
			await writeCacheAtomically(targetPath, cache);
			isDirty = false;
			logger.debug(`💾 Saved ${cache.size} hash mappings to disk`);
		} catch (err) {
			logger.error({ err }, '❌ Failed to write hash cache to disk');
		}
	}, WRITE_DEBOUNCE_MS);
}

export async function flushHashCache() {
	if (writeTimeout) {
		clearTimeout(writeTimeout);
		writeTimeout = null;
	}

	if (!isDirty || !memoryCache) return;

	try {
		await writeCacheAtomically(cachePath, memoryCache);
		isDirty = false;
		logger.info('💾 Flushed hash cache to disk');
	} catch (err) {
		logger.error({ err }, '❌ Failed to flush hash cache');
	}
}
