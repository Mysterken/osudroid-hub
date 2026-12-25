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

test('every control gets the same pink outline from the keyboard, and only that', async ({
	page
}) => {
	for (const path of PAGES.filter((p) => !p.startsWith('http')).concat(
		'/tournaments',
		'/leaderboard'
	)) {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
		for (let i = 0; i < 25; i++) {
			await page.keyboard.press('Tab');
			const ring = await page.evaluate(() => {
				const focused = document.activeElement as HTMLElement;
				if (focused === document.body) return null;
				// A grouped or hidden input shows the outline on what stands for it
				const shown =
					focused.closest<HTMLElement>('.focus-group:has(input:focus)') ??
					focused.closest<HTMLElement>('[data-focus-visible]') ??
					focused;
				const style = getComputedStyle(shown);
				return {
					what: focused.outerHTML.slice(0, 120),
					outline: `${style.outlineStyle} ${style.outlineWidth}`,
					shadow: getComputedStyle(focused).boxShadow
				};
			});
			if (!ring) continue;
			expect(ring.outline, `${path}: ${ring.what}`).toBe('solid 2px');
			expect(ring.shadow, `${path}: ${ring.what}`).not.toMatch(/ 0px 0px 0px [1-9]px/);
		}
	}
});
