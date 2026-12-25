import { test, expect } from '@playwright/test';

// Pages with little on them, where a footer could stop short of the bottom of the window
const PAGES = ['/', '/medals', '/medals?uid=1', '/changelog', '/users/not-found', '/no-such-page'];
const SIZES = {
	desktop: { width: 1440, height: 900 },
	tall: { width: 1920, height: 3000 },
	phone: { width: 390, height: 844 }
};

for (const [name, viewport] of Object.entries(SIZES)) {
	test(`the footer ends at or below the bottom of the window on a ${name} screen`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		for (const path of PAGES) {
			await page.goto(path);
			await page.locator('details').evaluateAll((all) => {
				for (const details of all) details.removeAttribute('open');
			});
			const { bottom, height, scroll } = await page.locator('footer').evaluate((footer) => ({
				bottom: footer.getBoundingClientRect().bottom + scrollY,
				height: innerHeight,
				scroll: document.documentElement.scrollHeight
			}));
			expect(Math.abs(bottom - Math.max(height, scroll)), path).toBeLessThan(1);
		}
	});
}

test('the home and error pages do not scroll when their content fits', async ({ page }) => {
	await page.setViewportSize(SIZES.desktop);
	for (const path of ['/', '/no-such-page']) {
		await page.goto(path);
		const overflow = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
		expect(overflow, path).toBe(0);
	}
});

test('the header search looks like one control, with a focus ring for the keyboard', async ({
	page
}) => {
	await page.goto('/changelog');
	const input = page.getByRole('searchbox');
	await input.focus();
	await expect(input).toHaveCSS('border-top-width', '0px');
	// Every part of a ring that is not there is fully transparent
	expect(await input.evaluate((el) => getComputedStyle(el).boxShadow)).not.toMatch(
		/ 0px 0px 0px [1-9]px/
	);
	expect(await input.evaluate((el) => getComputedStyle(el.parentElement!).boxShadow)).toMatch(
		/ 0px 0px 0px 2px/
	);
});
