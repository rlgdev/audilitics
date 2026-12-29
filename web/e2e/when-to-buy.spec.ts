import { expect, test } from '@playwright/test';

// "When to buy" on synthetic data. "Marks shown" assumes the offer count and the price differ between runs.

test('when to buy: all vehicles shows both marks in the calendar and the table', async ({ page }) => {
  await page.goto('/#/when-to-buy?price=median');
  await expect(page.locator('.cal-month')).toHaveCount(12);
  await expect(page.locator('.cal-day.run .mark-low').first()).toBeVisible();
  await expect(page.locator('.cal-day.run .mark-high').first()).toBeVisible();
  await page.getByRole('button', { name: 'Show data' }).click();
  await expect(page.locator('.dt tbody')).toContainText('lowest price');
  await expect(page.locator('.dt tbody')).toContainText('highest availability');
});

test('when to buy: model and engine choice live in the URL and survive a reload', async ({ page }) => {
  await page.goto('/#/when-to-buy');
  await page.getByRole('button', { name: 'One model' }).click();
  await expect(page.getByText('Pick a model to see its calendar.')).toBeVisible();
  await page.getByLabel('Model', { exact: true }).selectOption('q5');
  await page.getByLabel('Engine group').selectOption({ index: 1 });
  await expect(page).toHaveURL(/scope=model/);
  await expect(page).toHaveURL(/model=q5/);
  await expect(page).toHaveURL(/engine=/);
  const engine = await page.getByLabel('Engine group').inputValue();
  await page.reload();
  await expect(page.getByRole('button', { name: 'One model' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue('q5');
  await expect(page.getByLabel('Engine group')).toHaveValue(engine);
  await page.goBack();
  await expect(page.getByLabel('Engine group')).toHaveValue('');
});

test('when to buy: a run day is selected from the keyboard', async ({ page }) => {
  await page.goto('/#/when-to-buy');
  const day = page.locator('button.cal-day.run').first();
  await day.focus();
  await page.keyboard.press('Enter');
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cal-detail')).toContainText('offers, median');
});

test('when to buy: fits 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/when-to-buy?scope=model&model=q5');
  await expect(page.locator('.cal-month')).toHaveCount(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
