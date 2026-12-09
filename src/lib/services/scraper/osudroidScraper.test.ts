import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '#lib/services/cache.ts';
import { NotFoundError, ScraperError } from '#lib/services/errors/userErrors.ts';

const httpMock = vi.hoisted(() => ({
	httpGetText: vi.fn()
}));

vi.mock('#lib/utils/httpClient.ts', () => httpMock);

import { scrapeUserData } from './osudroidScraper.ts';

const PROFILE_HTML = `
<html>
  <body>
    <main class="content-wrapper">
      <div class="topnav">
        <a href="#">TestPlayer</a>
        <p>Location: <a href="#">FR</a></p>
        <p>Score Rank: <a href="#">#12</a></p>
        <p>PP Rank: <a href="#">#5</a></p>
      </div>
      <table>
        <tr><td>Ranked Score</td><td>1,234,567</td></tr>
        <tr><td>Performance</td><td>4,321</td></tr>
        <tr><td>Accuracy</td><td>98.76%</td></tr>
        <tr><td>Playcount</td><td>450</td></tr>
      </table>
      <div><div id="slideshow"></div></div>
      <div>
        <ul>
          <li>
            <img src="/assets/img/ranking-SH.png" />
            <strong>Artist - Song [Insane]</strong>
            <small>2025-05-01 / pp: 310 / score: 900,000 / mod: Hidden, DoubleTime / combo: 512 x / accuracy: 99.10%</small>
            <small>miss: 1</small>
            <span id="statics">{""hash":deadbeef1234567890abcdef12345678}</span>
          </li>
        </ul>
      </div>
      <div><div id="slideshow"></div></div>
      <div><ul></ul></div>
    </main>
  </body>
</html>
`;

describe('osudroidScraper', () => {
	beforeEach(() => {
		clearCache();
		httpMock.httpGetText.mockReset();
	});

	afterEach(() => {
		clearCache();
	});

	it('parses profile stats and top plays from profile HTML and caches by UID', async () => {
		httpMock.httpGetText.mockResolvedValueOnce(PROFILE_HTML);

		const player = await scrapeUserData('42');
		const cached = await scrapeUserData('42');

		expect(cached).toBe(player);
		expect(httpMock.httpGetText).toHaveBeenCalledTimes(1);

		expect(httpMock.httpGetText).toHaveBeenCalledWith('https://osudroid.moe/profile.php', {
			params: { uid: '42' }
		});
		expect(player.Source).toBe('scraper');
		expect(player.UserId).toBe(42);
		expect(player.Username).toBe('TestPlayer');
		expect(player.ScoreRank).toBe(12);
		expect(player.PPRank).toBe(5);
		expect(player.OverallScore).toBe(1234567);
		expect(player.OverallPP).toBe(4321);
		expect(player.OverallAccuracy).toBeCloseTo(98.76);
		expect(player.OverallPlaycount).toBe(450);
		expect(player.Top50Plays).toHaveLength(1);
		expect(player.Top50Plays[0]).toMatchObject({
			Filename: 'Artist - Song [Insane]',
			MapRank: 'SH',
			MapPP: 310,
			MapScore: 900000,
			MapCombo: 512,
			MapAccuracy: 0.991,
			MapMiss: 1,
			Hash: 'deadbeef1234567890abcdef12345678'
		});
	});

	it('throws NotFoundError instead of ScraperError when profile says User not found.', async () => {
		httpMock.httpGetText.mockResolvedValueOnce(
			'<main class="content-wrapper">User not found.</main>'
		);

		await expect(scrapeUserData('999999')).rejects.toBeInstanceOf(NotFoundError);
	});

	it('throws ScraperError on upstream network failures', async () => {
		httpMock.httpGetText.mockRejectedValueOnce(new Error('network timeout'));

		await expect(scrapeUserData('42')).rejects.toBeInstanceOf(ScraperError);
	});
});
