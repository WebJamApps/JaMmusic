import { expect, test } from '@playwright/test';
import { assertSiteIdentity, installMockBackend } from './fixtures';
import { SITES } from './sites';

test('web-jam.com origin serves Web Jam homepage and Music link', async ({ page }) => {
  const recorder = await installMockBackend(page);
  await assertSiteIdentity(page, SITES.webJam);
  expect(recorder.attemptedWrites).toEqual([]);
  expect(recorder.unexpectedRequests).toEqual([]);
});

test('joshandmariamusic.com origin serves Music homepage and Songs link', async ({ page }) => {
  const recorder = await installMockBackend(page);
  await assertSiteIdentity(page, SITES.music);
  expect(recorder.attemptedWrites).toEqual([]);
  expect(recorder.unexpectedRequests).toEqual([]);
});

test('site identity check rejects the wrong build', async ({ page }) => {
  await installMockBackend(page);
  await expect(assertSiteIdentity(page, {
    ...SITES.music,
    origin: SITES.webJam.origin,
  }, 3_000)).rejects.toThrow();
});
