import { expect, test, type Page } from '@playwright/test';

// Served from e2e/fixtures/tournaments, so these pages are server-rendered with real data
test.use({ baseURL: 'http://127.0.0.1:4174' });

const CUP = '/tournaments/ladder-cup';
const sections = (page: Page) => page.getByRole('navigation', { name: 'Tournament sections' });

for (const viewport of [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 844 }
]) {
	test(`a score ranking renders without matches on ${viewport.name}`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.goto(CUP);

		await expect(sections(page).getByRole('link', { name: 'Ranking' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		await expect(
			sections(page).getByRole('link', { name: /Standings|Bracket|Matches|Qualifiers/ })
		).toHaveCount(0);
		await expect(page.getByText('Showing the top 5 of 64 players.')).toBeVisible();
		await expect(page.locator('table tbody tr')).toHaveCount(5);
		await expect(page.locator('table tbody')).toContainText('9.50');
		await expect(page.locator('table tbody tr .fi-ca')).toHaveCount(1);
		await expect(page.locator('table tbody .fi')).toHaveCount(2);
		await expect(page.getByRole('link', { name: 'Elm' })).toHaveAttribute('href', '/users/900005');
		await expect(page.getByRole('link', { name: 'Dogwood' })).toHaveCount(0);
		await expect(page.getByRole('main')).not.toContainText(/0 matches/i);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(0);

		await expect(page.locator('table tbody tr').first()).toContainText('Summit');
		// The table itself must not scroll sideways either, flags and grades included
		expect(
			await page.locator('table').evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth)
		).toBeLessThanOrEqual(0);

		await sections(page).getByRole('link', { name: 'Maps' }).click();
		await expect(page.getByRole('heading', { name: 'Invented Song' })).toBeVisible();
	});
}

test('adds nothing for a ranking without grades', async ({ page }) => {
	await page.goto('/tournaments/plain-ladder');

	await expect(page.locator('table thead th')).toHaveText(['#', 'Player', 'Score']);
	await expect(page.locator('table tbody td')).toHaveText(['1', 'Fir', '7.50']);
});

test('is described by its field in the page preview and highlights a linked player', async ({
	page,
	request
}) => {
	const html = await (await request.get(CUP)).text();
	expect(html).toContain('64 participants, 1 mappool maps. Ranking of the top 5.');
	expect(html).not.toMatch(/0 matches/i);

	await page.goto(`${CUP}#standings=Elm`);
	await expect(page.locator('tr[data-highlight="true"]')).toContainText('Elm');
});

test('is listed and searchable as an unofficial event only', async ({ page }) => {
	await page.goto('/tournaments');
	await expect(page.locator(`a[href="${CUP}"]`)).toHaveCount(0);
	await page.getByRole('button', { name: /^Unofficial/ }).click();
	await expect(page.locator(`a[href="${CUP}"]`).first()).toBeVisible();
	await expect(page.getByRole('main')).not.toContainText(/0 matches/i);
	await page.locator('#tournament-search').fill('Elm');
	await expect(page.locator(`a[href="${CUP}"]`).first()).toBeVisible();
});

test('labels the ranking in French', async ({ page }) => {
	await page.goto(`/fr${CUP}`);
	await expect(
		page
			.getByRole('navigation', { name: 'Sections du tournoi' })
			.getByRole('link', { name: 'Classement' })
	).toBeVisible();
	await expect(page.getByText(/Les 5 premiers .* 64 joueurs/)).toBeVisible();
});

test.describe('tournament history of a ranked player', () => {
	// Headless Chrome counts as a crawler, for which the server itself fetches the profile upstream
	test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/140.0' });

	async function mockProfile(page: Page, uid: number, username: string) {
		await page.route(`**/api/users/${uid}`, (route) =>
			route.fulfill({
				json: {
					Source: 'api',
					UserId: uid,
					Username: username,
					Region: 'FR',
					OverallPP: 1,
					OverallScore: 1,
					OverallAccuracy: 0.9,
					OverallPlaycount: 1,
					Top50Plays: [],
					Last50Scores: []
				}
			})
		);
		await page.route('https://new.osudroid.moe/**', (route) => route.abort());
	}

	const history = (page: Page) => page.getByRole('tab', { name: /^(Tournaments|Tournois)$/ });
	const summary = (page: Page) => page.getByRole('tabpanel').filter({ visible: true });

	test('shows the place out of the field, without a podium, and links to it', async ({ page }) => {
		// A current name that the ranking does not know still highlights the right row
		await mockProfile(page, 900005, 'NewName');
		await page.goto('/users/900005');

		await history(page).click();
		await expect(summary(page)).toContainText('1 played');
		await expect(summary(page)).not.toContainText(/title|podium/);
		const entry = page.getByRole('link', { name: /5th of 64/ });
		await expect(entry).toContainText('Invented Ladder Cup');
		await expect(entry).toContainText('Foothill');
		await entry.click();
		await expect(page.locator('tr[data-highlight="true"]')).toContainText('Elm');
	});

	test('lists a winner once, with the title', async ({ page }) => {
		await mockProfile(page, 900001, 'Alder');
		await page.goto('/users/900001');

		await history(page).click();
		await expect(summary(page)).toContainText('1 played');
		await expect(summary(page)).toContainText('1 title');
		await expect(page.getByRole('link', { name: /1st of 64/ })).toHaveCount(1);
	});

	test('writes the place in French', async ({ page }) => {
		await mockProfile(page, 900005, 'Elm');
		await page.goto('/fr/users/900005');

		await history(page).click();
		await expect(page.getByRole('link', { name: /5e .* 64/ })).toBeVisible();
	});
});
