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

		await expect(sections(page).getByRole('link', { name: 'Ranking (top 5)' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		await expect(
			sections(page).getByRole('link', { name: /Standings|Bracket|Matches|Qualifiers/ })
		).toHaveCount(0);
		await expect(page.getByText('Showing the top 5 of 64 players.')).toBeVisible();
		await expect(page.locator('table tbody tr')).toHaveCount(5);
		await expect(page.locator('table tbody')).toContainText('9.50');
		await expect(page.getByRole('link', { name: 'Elm' })).toHaveAttribute('href', '/users/900005');
		await expect(page.getByRole('link', { name: 'Dogwood' })).toHaveCount(0);
		await expect(page.getByRole('main')).not.toContainText(/0 matches/i);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(0);

		await sections(page)
			.getByRole('link', { name: /Mappools/ })
			.click();
		await expect(page.getByText('Invented Artist - Invented Song [Easy]')).toBeVisible();
	});
}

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
	await expect(page.getByRole('link', { name: 'Classement (top 5)' })).toBeVisible();
	await expect(page.getByText(/Les 5 premiers .* 64 joueurs/)).toBeVisible();
});
