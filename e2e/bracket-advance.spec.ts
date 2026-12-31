import { expect, test } from '@playwright/test';

// Served from e2e/fixtures/tournaments, where the Round of 16 is still TBD
test.use({ baseURL: 'http://127.0.0.1:4174' });

const CUP = '/tournaments/oddt-19?tab=matches';

for (const [screen, viewport] of [
	['desktop', { width: 1280, height: 800 }],
	['phone', { width: 390, height: 844 }]
] as const) {
	test(`winners show in the next match on ${screen}`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.goto(CUP);
		const card = page.getByRole('button', { name: /RO16-2/ });
		await expect(card).toContainText('AnnOne');
		await expect(card).toContainText('DanTwo');
		await expect(card.locator('.fi-fr')).toBeAttached();
		await expect(card.locator('.fi-id')).toBeAttached();
		// A match still being played moves nobody
		await expect(page.getByRole('button', { name: /RO16-1/ })).toContainText('To be decided');

		await card.click();
		const popup = page.getByRole('dialog');
		await expect(popup.getByRole('link', { name: 'AnnOne' })).toHaveAttribute(
			'href',
			/\/users\/900001$/
		);
		await expect(popup.getByRole('link', { name: 'DanTwo' })).toHaveAttribute(
			'href',
			/\/users\/900004$/
		);
	});
}

test('the match list shows the advanced players', async ({ page }) => {
	await page.goto(`${CUP}&view=list&round=all`);
	const row = page.getByRole('button', { name: /RO16-2/ });
	await expect(row).toContainText('AnnOne');
	await expect(row).toContainText('DanTwo');
});

test('the standings of a running event start with who is still in', async ({ page, request }) => {
	const cup = '/tournaments/oddt-19?tab=standings';
	const html = await (await request.get(cup)).text();
	expect(html).toContain('Current Standings');
	expect(html).not.toContain('Final Standings');

	await page.goto(cup);
	const rows = page.getByRole('main').locator('section li');
	await expect(rows).toHaveText([
		/Still in.*(AnnOne|DanTwo)/s,
		/Still in.*(AnnOne|DanTwo)/s,
		/Round of 32.*BobTwo/s,
		/QL.*QuinnOut/s,
		/FF.*FredGone/s
	]);

	const filter = page.getByRole('searchbox', { name: 'Filter standings' });
	await filter.fill('still in');
	await expect(rows).toHaveCount(2);
	await filter.fill('');
	await page.getByRole('button', { name: 'Reverse the order' }).click();
	await expect(rows.first()).toContainText('FredGone');

	await page.locator('#standings-sort').selectOption({ label: 'Player' });
	await expect(rows).toContainText(['AnnOne', 'BobTwo', 'DanTwo', 'FredGone', 'QuinnOut']);

	await page.goto(`/fr${cup}`);
	await expect(page.getByRole('heading', { name: 'Classement actuel' })).toBeVisible();
	await expect(rows.first()).toContainText('En lice');
});
