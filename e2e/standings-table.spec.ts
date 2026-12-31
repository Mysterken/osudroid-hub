import { expect, test, type Page } from '@playwright/test';

// Served from e2e/fixtures/tournaments: 30 players, of whom 5 to 8 share a place, then 9 to 16...
test.use({ baseURL: 'http://127.0.0.1:4174', viewport: { width: 1280, height: 600 } });

const CUP = '/tournaments/url-cup';
const table = (page: Page) => page.getByRole('table', { name: 'Final Standings' });
const rows = (page: Page) => table(page).locator('tbody tr');
const places = (page: Page) => table(page).locator('td[rowspan]');

test('each place is written once, and every row names it for screen readers', async ({ page }) => {
	await page.goto(CUP);

	await expect(rows(page)).toHaveCount(30);
	await expect(places(page)).toContainText(['1', '2', '3', '4th', 'Top 8', 'Top 16', 'Top 32']);
	await expect(places(page)).toHaveCount(7);
	await expect(rows(page).nth(0)).toContainText(/1st.*Player1/s);
	for (const [index, place] of [
		[4, 'Top 8'],
		[7, 'Top 8'],
		[29, 'Top 32']
	] as const) {
		await expect(rows(page).nth(index)).toContainText(
			new RegExp(`${place}.*Player${index + 1}`, 's')
		);
	}
	// The top 3 are rows of the table, larger than the others, and no cards above it
	const height = async (row: number) => (await rows(page).nth(row).boundingBox())!.height;
	expect(await height(0)).toBeGreaterThan(await height(3));
	await expect(page.getByText('Player1', { exact: true }).filter({ visible: true })).toHaveCount(1);
});

test('the place of a long group stays in view while it scrolls by', async ({ page }) => {
	await page.goto(CUP);
	await rows(page)
		.nth(28)
		.evaluate((row) => row.scrollIntoView({ block: 'center' }));

	await expect(rows(page).nth(16)).not.toBeInViewport();
	const place = places(page).filter({ hasText: 'Top 32' }).locator('span').last();
	await expect(place).toBeInViewport({ ratio: 1 });
	const bar = (await page.getByRole('banner').boundingBox())!;
	expect((await place.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
});

test('another order and a search write the place on every row', async ({ page }) => {
	await page.goto(CUP);

	await page.locator('#standings-sort').selectOption({ label: 'Player' });
	await expect(places(page)).toHaveCount(30);
	await expect(rows(page).nth(1)).toContainText(/Top 16.*Player10/s);

	await page.locator('#standings-sort').selectOption({ label: 'Placement' });
	await expect(places(page)).toHaveCount(7);
	await page.getByRole('searchbox', { name: 'Filter standings' }).fill('top 8');
	await expect(places(page)).toHaveText(Array(4).fill(/^\s*Top 8\s*$/));
	await expect(rows(page)).toHaveCount(4);
});

test('a phone keeps the top 3 cards and the list, a tablet has the table', async ({ page }) => {
	const text = page.getByText('Player5', { exact: true });

	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto(CUP);
	await expect(table(page)).toBeHidden();
	await expect(page.getByRole('listitem').filter({ hasText: '1st Place Champion' })).toBeVisible();

	await page.setViewportSize({ width: 768, height: 800 });
	await expect(table(page)).toBeVisible();
	await expect(page.getByText('1st Place Champion')).toBeHidden();
	await expect(text.filter({ visible: true })).toHaveCount(1);
});
