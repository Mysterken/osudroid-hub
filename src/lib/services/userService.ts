import { fetchUserFromApi, fetchUserFromApiByUsername } from '#lib/services/osudroidApi.ts';
import { scrapeUserData } from '#lib/services/scraper/osudroidScraper.ts';
import {
	type ApiPlayer,
	type MergedPlayer,
	mergePlayers,
	type ScraperPlayer
} from '#lib/models/player.ts';
import { NotFoundError } from '#lib/services/errors/userErrors.ts';

export async function getUserProfile(
	uid: string
): Promise<ApiPlayer | ScraperPlayer | MergedPlayer> {
	const [apiResult, scraperResult] = await Promise.allSettled([
		fetchUserFromApi(uid),
		scrapeUserData(uid)
	]);

	const api = apiResult.status === 'fulfilled' ? apiResult.value : null;
	const scraper = scraperResult.status === 'fulfilled' ? scraperResult.value : null;

	if (!api && !scraper) throw new NotFoundError(`User ${uid} not found in API or scraper`);

	if (api && !scraper) return api;
	if (!api && scraper) return scraper;

	return mergePlayers(api as ApiPlayer, scraper as ScraperPlayer);
}

export async function searchUserByUsername(
	username: string
): Promise<ApiPlayer | ScraperPlayer | MergedPlayer> {
	const apiUser = await fetchUserFromApiByUsername(username);

	const [apiResult, scraperResult] = await Promise.allSettled([
		Promise.resolve(apiUser),
		scrapeUserData(apiUser.UserId.toString())
	]);

	const api = apiResult.status === 'fulfilled' ? apiResult.value : null;
	const scraper = scraperResult.status === 'fulfilled' ? scraperResult.value : null;

	if (!api && !scraper) throw new NotFoundError(`User ${username} not found in API or scraper`);

	if (api && !scraper) return api;
	if (!api && scraper) return scraper;

	return mergePlayers(api as ApiPlayer, scraper as ScraperPlayer);
}
