import { expect, test, type Page } from '@playwright/test';

// Served from e2e/fixtures/tournaments, so these pages are server-rendered with real data
test.use({ baseURL: 'http://127.0.0.1:4174' });

const CUP = '/tournaments/url-cup';

const currentPath = (page: Page) => {
	const url = new URL(page.url());
	return url.pathname + url.search + url.hash;
};
const expectPath = (page: Page, path: string) => expect.poll(() => currentPath(page)).toBe(path);
const tab = (page: Page, name: string) =>
	page.getByRole('navigation', { name: 'Tournament sections' }).getByRole('link', { name });
const expectTab = (page: Page, name: string) =>
	expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
const openMatch = (page: Page, id: string) =>
	page.locator('button:visible', { hasText: id }).first().click();

const SECTIONS = [
	{ query: '', tab: 'Standings', text: 'Final Standings' },
	{ query: '?tab=matches', tab: 'Matches', text: 'Losers' },
	{ query: '?tab=matches&view=list', tab: 'Matches', text: 'All rounds' },
	{ query: '?tab=mappools', tab: 'Maps', text: 'All rounds' },
	{ query: '?tab=mappools&round=round-of-32', tab: 'Maps', text: 'Round of 32 Song' },
	{ query: '?tab=qualifiers', tab: 'Qualifiers', text: 'SoloSeed' },
	{ query: '?tab=qualifiers&view=team', tab: 'Qualifiers', text: 'Team Seed' },
	{ query: '?tab=staff', tab: 'Staff', text: 'RefOne' }
];

for (const section of SECTIONS) {
	test(`direct load and reload of "${section.query}" is server-rendered`, async ({
		page,
		request
	}) => {
		const html = await (await request.get(CUP + section.query)).text();
		expect(html).toContain(section.text);
		if (section.tab !== 'Standings') expect(html).not.toContain('Final Standings');

		await page.goto(CUP + section.query);
		await expectTab(page, section.tab);
		await page.reload();
		await expectTab(page, section.tab);
		expect(currentPath(page)).toBe(CUP + section.query);
	});
}

test('switching tabs updates the URL, keeps scroll, and works with back and forward', async ({
	page
}) => {
	const dataRequests: string[] = [];
	page.on('request', (r) => {
		if (r.url().includes('__data.json')) dataRequests.push(r.url());
	});
	// Low enough for every tab to be longer than the window
	await page.setViewportSize({ width: 1280, height: 400 });
	await page.goto(CUP);
	await tab(page, 'Maps').scrollIntoViewIfNeeded();
	await page.evaluate(() => window.scrollTo(0, 120));

	await tab(page, 'Maps').click();
	await expectPath(page, `${CUP}?tab=mappools`);
	expect(await page.evaluate(() => window.scrollY)).toBe(120);
	await page.getByRole('link', { name: 'Round of 32' }).click();
	await expectPath(page, `${CUP}?tab=mappools&round=round-of-32`);
	await expect(page.getByText('Round of 32 Song')).toBeVisible();
	await tab(page, 'Qualifiers').click();
	await expectPath(page, `${CUP}?tab=qualifiers`);
	await page.getByRole('link', { name: 'Team (1)' }).click();
	await expectPath(page, `${CUP}?tab=qualifiers&view=team`);

	await page.goBack();
	await expect(page.getByText('SoloSeed').filter({ visible: true })).toBeVisible();
	await page.goBack();
	await expectTab(page, 'Maps');
	await expect(page.getByText('Round of 32 Song')).toBeVisible();
	await page.goForward();
	await expectTab(page, 'Qualifiers');
	await tab(page, 'Standings').click();
	await expectPath(page, CUP);
	await expectTab(page, 'Standings');
	expect(dataRequests).toEqual([]);
});

const CLOSERS: Record<string, (page: Page) => Promise<unknown>> = {
	'close button': (page) => page.getByRole('button', { name: 'Close match details' }).click(),
	Escape: (page) => page.keyboard.press('Escape'),
	backdrop: (page) => page.mouse.click(5, 5),
	'browser Back': (page) => page.goBack()
};

for (const [name, close] of Object.entries(CLOSERS)) {
	test(`closing a match with ${name} restores the previous URL in one step`, async ({ page }) => {
		await page.goto('/tournaments');
		await page.goto(CUP);
		await tab(page, 'Matches').click();
		await page.getByRole('link', { name: 'Match list' }).click();
		await openMatch(page, 'GF-1');
		await expect(page.getByRole('dialog')).toBeVisible();
		await expectPath(page, `${CUP}?tab=matches&view=list&match=GF-1`);
		await expect(page).toHaveTitle(/^GF-1/);

		await close(page);
		await expect(page.getByRole('dialog')).toBeHidden();
		await expectPath(page, `${CUP}?tab=matches&view=list`);
		await expect(page).toHaveTitle(/^URL Test Cup/);

		await page.goForward();
		await expect(page.getByRole('dialog')).toBeVisible();
		await close(page);
		await expectPath(page, `${CUP}?tab=matches&view=list`);
		await page.goBack();
		await expectPath(page, `${CUP}?tab=matches`);
		await page.goBack();
		await expectPath(page, CUP);
		await page.goBack();
		await expectPath(page, '/tournaments');
	});
}

for (const [link, afterClose] of [
	['?match=GF-1', '?tab=matches'],
	['?tab=mappools&match=GF-1', '?tab=mappools'],
	['#match=GF-1', '?tab=matches']
]) {
	test(`match opened from direct link ${link} closes in place`, async ({ page }) => {
		await page.goto('/changelog');
		await page.goto(CUP + link);
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toBeHidden();
		await expectPath(page, CUP + afterClose);
		await page.reload();
		await expect(page.getByRole('dialog')).toBeHidden();
		await page.goBack();
		await expectPath(page, '/changelog');
	});
}

test('closing after a reload still returns to the entry before the match', async ({ page }) => {
	await page.goto(CUP);
	await tab(page, 'Matches').click();
	await openMatch(page, 'GF-1');
	await expectPath(page, `${CUP}?tab=matches&match=GF-1`);
	await page.reload();
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.keyboard.press('Escape');
	await expectPath(page, `${CUP}?tab=matches`);
	await expect(page.getByRole('dialog')).toBeHidden();
	await page.goBack();
	await expectPath(page, CUP);
});

test('matches in the list can be opened with the keyboard', async ({ page }) => {
	await page.goto(`${CUP}?tab=matches&view=list`);
	const match = page.getByRole('button', { name: /^GF-1/ });
	await match.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.keyboard.press('Escape');
	await expectPath(page, `${CUP}?tab=matches&view=list`);
	await expect(match).toBeFocused();
});

test('a localized path is kept when switching tabs and closing a match', async ({ page }) => {
	await page.goto(`/fr${CUP}`);
	await page
		.getByRole('navigation', { name: 'Sections du tournoi' })
		.getByRole('link', { name: /^Matc/ })
		.click();
	await expectPath(page, `/fr${CUP}?tab=matches`);
	await openMatch(page, 'GF-1');
	await expectPath(page, `/fr${CUP}?tab=matches&match=GF-1`);
	await page.getByRole('button', { name: 'Fermer les détails du match' }).click();
	await expectPath(page, `/fr${CUP}?tab=matches`);
});

test('older fragment links still select and highlight', async ({ page }) => {
	await page.goto(`${CUP}#staff=RefOne`);
	await expectTab(page, 'Staff');
	await expect(page.locator('[data-highlight="true"]')).toHaveText(/RefOne/);
	await tab(page, 'Standings').click();
	await expectPath(page, CUP);
	await expectTab(page, 'Standings');

	await page.goto('about:blank');
	await page.goto(`${CUP}#standings=Player28`);
	await expect(page.locator('[data-highlight="true"]').filter({ visible: true })).toBeInViewport();
});

test('search fields are labelled and pages have one main landmark', async ({ page }) => {
	for (const [query, label] of [
		['', 'Filter standings'],
		['?tab=matches', 'Search matches'],
		['?tab=qualifiers', 'Filter qualifiers']
	]) {
		await page.goto(CUP + query);
		await expect(page.getByRole('main').getByRole('searchbox', { name: label })).toBeVisible();
	}
	for (const path of ['/', '/leaderboard', '/tournaments', '/changelog', '/nope']) {
		await page.goto(path);
		await expect(page.getByRole('main')).toHaveCount(1);
	}
});

for (const width of [390, 1280]) {
	test(`the bracket only scrolls sideways at ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto(`${CUP}?tab=matches`);
		const overflow = () =>
			page
				.locator('[data-round-col="0"]')
				.locator('..')
				.evaluate((panel) => panel.scrollHeight - panel.clientHeight);

		await expect(page.locator('[data-round-col] ~ div svg path').first()).toBeAttached();
		expect(await overflow()).toBe(0);
		await page.getByRole('button', { name: 'Losers', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Losers', exact: true })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		expect(await overflow()).toBe(0);
	});
}

test('the bracket is rendered once and desktop scrolling leaves the URL alone', async ({
	page,
	request
}) => {
	const html = await (await request.get(`${CUP}?tab=matches`)).text();
	expect(html.match(/>GF-1</g)).toHaveLength(1);

	await page.setViewportSize({ width: 800, height: 900 });
	await page.goto(`${CUP}?tab=matches&round=grand-finals`);
	const upper = page.locator('[data-round-col]').first().locator('..');
	const scrollLeft = () => upper.evaluate((el) => el.scrollLeft);
	await expect.poll(scrollLeft).toBeGreaterThan(0);
	await upper.evaluate((el) => el.scrollTo({ left: 0 }));
	await expect.poll(scrollLeft).toBe(0);
	await page.waitForTimeout(400); // longer than the settle delay used on phones
	await expectPath(page, `${CUP}?tab=matches&round=grand-finals`);
});

test.describe('mobile', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('bracket rounds are addressable and back closes the match', async ({ page }) => {
		await page.goto(`${CUP}?tab=matches&round=grand-finals`);
		const round = (name: string) => page.getByRole('button', { name, exact: true });
		await expect(round('Grand Finals')).toHaveAttribute('aria-current', 'true');
		// The bracket sits below the fold, so only its horizontal position matters here
		const card = page.locator('button:visible', { hasText: 'GF-1' }).first();
		await expect
			.poll(async () => {
				const box = await card.boundingBox();
				return box !== null && box.x >= 0 && box.x + box.width <= 390;
			})
			.toBe(true);

		await round('Losers').click();
		await round('L. Finals').click();
		await expectPath(page, `${CUP}?tab=matches&round=losers-finals`);
		await round('Winners').click();
		await round('Semi Finals').click();
		await expectPath(page, `${CUP}?tab=matches&round=semifinals`);
		await expect(round('Semi Finals')).toHaveAttribute('aria-current', 'true');

		await openMatch(page, 'SF-1');
		await expectPath(page, `${CUP}?tab=matches&round=semifinals&match=SF-1`);
		await page.goBack();
		await expect(page.getByRole('dialog')).toBeHidden();
		await expectPath(page, `${CUP}?tab=matches&round=semifinals`);
	});
});
