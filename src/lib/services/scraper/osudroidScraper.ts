import { httpGetText } from '#lib/utils/httpClient.ts';
import { parse, type HTMLElement } from 'node-html-parser';
import { parsePlayerFromScraper } from '#lib/models/player.ts';
import { NotFoundError, ScraperError } from '#lib/services/errors/userErrors.ts';
import { wrapCache } from '#lib/services/cache.ts';
import logger from '#lib/utils/logger.ts';

const OSUDROID_PROFILE_URL = 'https://osudroid.moe/profile.php';
const SCRAPER_CACHE_TTL_MS = 2 * 60 * 1000;

export async function scrapeUserData(uid: string) {
	return wrapCache(`osudroid:scraper:uid:${uid}`, SCRAPER_CACHE_TTL_MS, async () => {
		try {
			const html = await httpGetText(OSUDROID_PROFILE_URL, { params: { uid } });
			const root = parse(html);
			const textOf = (nodes: Array<HTMLElement | null | undefined>) =>
				nodes.map((node) => node?.text ?? '').join('');
			const select = (selector: string) => root.querySelectorAll(selector);

			// Check if user does not exist
			// The not-found page has stray closing tags that make node-html-parser drop <main>, so check the whole document
			if (root.text.includes('User not found.')) {
				logger.warn(`🔍 User ${uid} not found in scraper.`);
				throw new NotFoundError(`User ${uid} not found in scraper`);
			}

			const slideshows = select('#slideshow');
			const tablesTr = select('table tr');

			const playsAfter = (slideshow: HTMLElement | undefined) =>
				slideshow?.parentNode?.nextElementSibling?.querySelectorAll('li') ?? [];
			const topPlays = playsAfter(slideshows[0]);
			const recentPlays = playsAfter(slideshows[1]);

			const getMapRank = (imageSource: string | undefined): string => {
				const match = imageSource?.match(/ranking-(\w+)\.png/);
				if (match && match[1]) {
					return match[1];
				}
				throw new Error('Invalid map rank image source');
			};

			const getHashValue = (hashString: string): string => {
				const match = hashString.match(/^{""hash":([a-zA-Z0-9]+)}/);
				if (match && match[1]) {
					return match[1];
				}
				throw new Error('Invalid hash string format');
			};

			const parsePlays = (plays: HTMLElement[]) =>
				plays.map((el) => {
					const smalls = el.querySelectorAll('small');
					const fields = textOf(smalls).split(' / ');
					return {
						rank: getMapRank(el.querySelector('img')?.getAttribute('src')),
						title: textOf(el.querySelectorAll('strong')),
						date: fields[0].trim(),
						pp: parseInt(fields[1].replace('pp: ', '').trim()),
						score: parseInt(fields[2].replace('score: ', '').replace(/,/g, '').trim()),
						mod: fields[3].replace('mod: ', '').trim(),
						combo: parseInt(fields[4].replace('combo: ', '').replace(' x', '').trim()),
						accuracy: parseFloat(fields[5].replace('accuracy: ', '').replace('%', '').trim()),
						miss: parseInt(
							textOf(smalls.map((small) => small.nextElementSibling))
								.replace('miss: ', '')
								.trim()
						),
						hash: getHashValue(textOf(el.querySelectorAll('span#statics')))
					};
				});

			const topPlaysData = parsePlays(topPlays);
			const recentPlaysData = parsePlays(recentPlays);

			const cell = (row: number) => textOf([tablesTr[row]?.querySelectorAll('td')[1]]);

			const returnData = {
				uid: parseInt(uid),
				username: textOf([select('.topnav a')[0]]),
				location: textOf(select('p:contains("Location:") a')).trim(),
				scoreRank: parseInt(
					textOf(select('.topnav p:contains("Score Rank:") a')).replace('#', '').trim()
				),
				ppRank: parseInt(
					textOf(select('.topnav p:contains("PP Rank:") a')).replace('#', '').trim()
				),
				rankedScore: parseInt(cell(0).replace(/,/g, '').trim()),
				performancePoints: parseInt(cell(1).replace(/,/g, '').trim()),
				hitAccuracy: parseFloat(cell(2).replace('%', '').trim()),
				playcount: parseInt(cell(3).replace(/,/g, '').trim()),
				topPlays: topPlaysData,
				recentPlays: recentPlaysData
			};

			return parsePlayerFromScraper(returnData);
		} catch (error) {
			if (error instanceof NotFoundError) {
				throw error;
			}
			logger.error(`❌ Error scraping user ${uid}: ${error}`);
			throw new ScraperError(`Failed to fetch user data from scraper`);
		}
	});
}
