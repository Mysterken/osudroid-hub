import { expect, test } from '@playwright/test';

// Served from e2e/fixtures/tournaments, so these pages are server-rendered with real data
test.use({ baseURL: 'http://127.0.0.1:4174' });

const PAGES = [
	{ path: '', text: 'Meilleurs joueurs', title: 'osu!droid Hub' },
	{ path: '/leaderboard', text: 'Performance', title: 'Classement - osu!droid Hub' },
	{ path: '/tournaments', text: 'Non officiels', title: 'Archives des tournois' },
	{ path: '/tournaments/oddt-17', text: '1re place', title: 'ODDT 17' },
	{
		path: '/changelog',
		text: 'Ce qui a changé dans chaque version',
		title: 'Journal des modifications'
	},
	{ path: '/users/not-found', text: 'Joueur introuvable', title: 'Joueur introuvable' },
	{ path: '/nope', text: 'Page introuvable', title: 'Page introuvable' },
	{ path: '/tournaments/nope', text: 'Tournoi introuvable', title: 'Page introuvable' }
];

test('pages are server-rendered in French and link to French pages only', async ({ request }) => {
	for (const { path, text, title } of PAGES) {
		const html = await (await request.get(`/fr${path}`)).text();
		expect(html, path).toContain('<html lang="fr"');
		expect(html, path).toContain(text);
		expect(/<title>(.*?)<\/title>/.exec(html)?.[1], path).toContain(title);

		const links = [...html.matchAll(/<a\s[^>]*>/g)]
			.map(([tag]) => tag)
			.filter((tag) => !tag.includes('hreflang="en"'))
			.map((tag) => /href="([^"]*)"/.exec(tag)?.[1] ?? '')
			.filter((href) => !href.startsWith('http') && !href.startsWith('#'));
		expect(links.length, path).toBeGreaterThan(3);
		for (const href of links) expect(href, path).toMatch(/^\/fr(\/|$)/);
	}
});

test('both languages point to each other in the head', async ({ request }) => {
	for (const prefix of ['', '/fr']) {
		const html = await (await request.get(`${prefix}/tournaments/oddt-17?tab=mappools`)).text();
		const href = (rel: string) =>
			new RegExp(`<link ${rel} href="https?://[^/"]+([^"]*)"`).exec(html);
		expect(href('rel="canonical"')?.[1]).toBe(`${prefix}/tournaments/oddt-17`);
		expect(href('rel="alternate" hreflang="en"')?.[1]).toBe('/tournaments/oddt-17');
		expect(href('rel="alternate" hreflang="fr"')?.[1]).toBe('/fr/tournaments/oddt-17');
		expect(href('rel="alternate" hreflang="x-default"')?.[1]).toBe('/tournaments/oddt-17');
	}
});

test('the language can be switched on the current page and stays while browsing', async ({
	page
}) => {
	const problems: string[] = [];
	page.on('pageerror', (error) => problems.push(error.message));
	page.on('console', (message) => {
		if (/hydration/i.test(message.text())) problems.push(message.text());
	});

	await page.goto('/tournaments/oddt-17?tab=qualifiers');
	await expect(page.getByText('10,134,022').filter({ visible: true })).toBeVisible();
	await page.getByRole('link', { name: 'Français' }).click();
	await expect(page).toHaveURL(/\/fr\/tournaments\/oddt-17\?tab=qualifiers$/);
	await expect(page.getByRole('heading', { name: 'Résultats des qualifiers' })).toBeVisible();
	await expect(page.getByText(/^10\s134\s022/).filter({ visible: true })).toBeVisible();

	await page.getByRole('link', { name: 'Tous les tournois' }).click();
	await expect(page).toHaveURL(/\/fr\/tournaments$/);
	await page.locator('#tournament-search').fill('Seasons');
	await page.getByRole('link', { name: /^Map\s:/ }).click();
	await expect(page).toHaveURL(/\/fr\/tournaments\/oddt-17\?tab=mappools#mappools=/);
	await expect(page.getByRole('link', { name: 'Maps' })).toHaveAttribute('aria-current', 'page');

	await page.getByRole('link', { name: 'Accueil' }).click();
	await expect(page).toHaveURL(/\/fr$/);
	await page.getByRole('link', { name: 'English' }).click();
	await expect(page).toHaveURL(/4174\/$/);
	await expect(page.getByRole('link', { name: 'Full leaderboard' })).toBeVisible();
	expect(problems).toEqual([]);
});

test('French pages fit on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const paths = ['', '/leaderboard', '/tournaments', '/tournaments/oddt-18'];
	for (const query of ['matches', 'mappools', 'qualifiers', 'staff']) {
		paths.push(`/tournaments/oddt-17?tab=${query}`);
	}
	for (const path of paths) {
		await page.goto(`/fr${path}`);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, path).toBeLessThanOrEqual(0);
	}
});

test.describe('in a time zone behind UTC', () => {
	test.use({ timezoneId: 'America/Los_Angeles' });

	test('tournament dates are readable and keep their day', async ({ page }) => {
		for (const [path, dates, summary] of [
			['/tournaments/oddt-17', 'Aug 22 – Oct 12, 2025', 'Aug 22, 2025 to Oct 12, 2025'],
			['/fr/tournaments/oddt-17', '22 août – 12 oct. 2025', 'du 22 août 2025 au 12 oct. 2025']
		] as const) {
			await page.goto(path);
			await page.waitForLoadState('networkidle');
			await expect(page.getByText(dates)).toBeVisible();
			const description = page.locator('meta[property="og:description"]');
			await expect(description).toHaveAttribute('content', new RegExp(summary));
		}
	});
});
