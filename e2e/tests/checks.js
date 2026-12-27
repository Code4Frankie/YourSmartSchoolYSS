import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Set SHOTS to a folder to keep a picture of every page checked.
const picture = (page, name) => process.env.SHOTS && page.screenshot({
  fullPage: true, path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png`,
});

/** Accessible, and nothing wider than the screen. */
export async function checkPage(page, title) {
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${title}: ${v.id} ${v.nodes[0].html}`)).toEqual([]);
  const tooWide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(tooWide, `${title} scrolls sideways`).toBeLessThanOrEqual(0);
  await picture(page, title.replace(/\W+/g, '-'));
}
