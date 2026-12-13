import { expect, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  manifest,
  shot,
  whoKnew,
} from './support.ts';

const STEPS = [
  '1. The watcher found a move',
  /^2\. The agent made \d+ calls?$/,
  '3. The evidence was stored',
  '4. The language model wrote the note',
  '5. The note was graded',
];

test('the recorded run shows its five steps, read back from the stored note', async ({
  page,
}, testInfo) => {
  const response = await page.goto('/run');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Watch the agent work');
  await expect(page.getByText('Recorded run', { exact: true })).toBeVisible();
  await expect(
    page.getByText(/read back from the stored note, its sources and its grade/),
  ).toBeVisible();
  await expect(
    page.getByText('notes are written by fixed rules from the trades, with no model.'),
  ).toBeVisible();

  const steps = page.locator('main ol > li[aria-labelledby^="step-"]');
  await expect(steps).toHaveCount(STEPS.length);
  for (const [index, name] of STEPS.entries()) {
    await expect(steps.nth(index).getByRole('heading', { level: 2 })).toHaveText(name);
  }
  await expect(steps.nth(1).locator('code').first()).toContainText('/onchain/networks/');
  await expect(steps.nth(4)).toContainText('Graded at');
  await expect(
    steps
      .nth(4)
      .getByText(/^(hit|miss)$/)
      .first(),
  ).toBeVisible();

  await expectNoSidewaysScroll(page);
  await expectNoSeriousViolation(page);
  await shot(page, testInfo, 'run');
});

test('a run of a note that does not exist is not found', async ({ page }) => {
  const response = await page.goto('/run?note=missing');
  expect(response?.status()).toBe(404);
});

test('each kind of note says who writes it where it appears', async ({ page }) => {
  const rules = 'Written by fixed rules from the trades, no model';
  const model = /^Written by a model \(LLM\), grounded: every figure is checked/;
  for (const path of [`/who-knew/${whoKnew.id}`, '/who-knew']) {
    await page.goto(path);
    await expect(page.getByText(rules).first()).toBeVisible();
  }
  await page.goto(`/notes/${manifest.tokens[0]?.mint}`);
  await expect(page.getByText(model)).toBeVisible();
  await page.goto('/');
  await expect(page.getByText(rules).first()).toBeVisible();
  await expect(page.getByText(model).first()).toBeVisible();
  await page.goto('/run');
  await expect(page.getByText(model)).toBeVisible();
});
