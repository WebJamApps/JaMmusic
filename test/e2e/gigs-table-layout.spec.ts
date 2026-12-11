import { test, expect, type Page } from '@playwright/test';
import { fixture } from './helpers/gig-fixture';

// Realistically long content, so a width regression has something to overflow with.
const venue = {
  _id: 'existing',
  name: 'Durty Bull Brewing Company and Neighborhood Listening Room',
  website: 'https://venue.example.com',
  address: '1234 North Franklin Boulevard',
  city: 'Gastonia',
  usState: 'North Carolina',
  status: 'active',
};
const photo = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const gigs = [
  {
    _id: 'gig1', datetime: '2099-10-20T19:00:00.000Z', duration: 2, tickets: 'Free', venueId: venue, promoImageUrl: photo,
    announcedAt: '2099-10-10T12:00:00.000Z',
  },
  {
    _id: 'gig2', datetime: '2099-10-27T19:00:00.000Z', duration: 3, tickets: '$10 at the door', venueId: venue, promoImageUrl: photo,
  },
];

// The page's own panels hide horizontal overflow rather than scrolling it, so the
// document alone would look fine while content is cut off. Measure each of them.
async function expectNoHorizontalScroll(page: Page) {
  await expect.poll(() => page.evaluate(() => Array.from(
    document.querySelectorAll('html, .main-panel, .content-block, .gigsDiv, .MuiDataGrid-virtualScroller'),
  )
    .map((el) => ({ element: el.className || el.tagName, overflow: el.scrollWidth - el.clientWidth }))
    .filter(({ overflow }) => overflow > 1))).toEqual([]);
}

const cardSizes = [
  { width: 360, height: 800, columns: 1 },
  { width: 390, height: 844, columns: 1 },
  { width: 768, height: 1024, columns: 2 },
];

for (const { width, height, columns } of cardSizes) {
  test.describe(`gigs layout at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test(`shows cards in ${columns} column(s) with no horizontal scroll`, async ({ page }) => {
      await fixture(page, { gigs });

      const cards = page.locator('.gigsDiv .gig-card');
      await expect(cards).toHaveCount(gigs.length);
      await expect(page.locator('.gigsDiv .MuiDataGrid-root')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Announce', exact: true })).toHaveCount(gigs.length);

      const first = (await cards.nth(0).boundingBox())!;
      const second = (await cards.nth(1).boundingBox())!;
      if (columns === 1) {
        expect(second.x).toBeCloseTo(first.x, 0);
        expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
      } else {
        expect(second.y).toBeCloseTo(first.y, 0);
        expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
      }
      for (const box of [first, second]) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }

      await expectNoHorizontalScroll(page);
    });
  });
}

const tableSizes = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];

for (const { width, height } of tableSizes) {
  test.describe(`gigs layout at ${width}x${height}`, () => {
    // The project emulates a phone; these sizes are a desktop browser.
    test.use({
      viewport: { width, height }, isMobile: false, hasTouch: false, deviceScaleFactor: 1,
    });

    test('shows a table with Announce first and no horizontal scroll', async ({ page }) => {
      await fixture(page, { gigs });

      const grid = page.locator('.gigsDiv .MuiDataGrid-root');
      await expect(grid).toBeVisible();
      await expect(page.locator('.gigsDiv .gig-card')).toHaveCount(0);
      await expect(grid.getByRole('columnheader')).toHaveText(
        ['Announce', 'Date', 'Time', 'Venue', 'Location', 'Tickets', 'Photo'],
      );

      const announceButtons = grid.getByRole('button', { name: 'Announce', exact: true });
      await expect(announceButtons).toHaveCount(gigs.length);
      // Reachable without scrolling sideways (the table itself is below the fold).
      const button = (await announceButtons.first().boundingBox())!;
      expect(button.x).toBeGreaterThanOrEqual(0);
      expect(button.x + button.width).toBeLessThanOrEqual(width);

      await expectNoHorizontalScroll(page);
    });
  });
}
