import { test, expect } from '@playwright/test';

const venue = {
  _id: 'venue-roanoke',
  name: 'Roanoke Taproom',
  city: 'Roanoke',
  usState: 'VA',
  venueType: 'PubFestivalBrewery',
  email: 'roanoke@example.com',
};

test('Find Eligible Venues says when the gig calendar cannot be loaded', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('auth', JSON.stringify({
      isAuthenticated: true, error: '',
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsImV4cCI6OTk5OTk5OTk5OX0.signature',
      user: { userType: 'Developer', email: 'admin@example.com' },
    }));
  });
  await page.routeWebSocket(/.*/, ws => ws.close());
  await page.route(/^https:\/\//, route => route.abort());

  await page.route('http://localhost:7000/**', async route => {
    const url = new URL(route.request().url());
    let body: unknown = [];

    if (url.pathname === '/user/user-123') {
      body = { userType: 'Developer', email: 'admin@example.com' };
    } else if (url.pathname === '/outreach/candidates') {
      body = { candidates: [venue], weekendGigs: [] };
    }

    const status = url.pathname === '/gig' ? 500 : 200;
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/admin/outreach', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('admin-outreach-page')).toBeVisible();

  const date = page.getByRole('group', { name: 'Weekend (eligibility)' });
  await date.getByRole('spinbutton', { name: 'Month' }).fill('08');
  await date.getByRole('spinbutton', { name: 'Day' }).fill('14');
  await date.getByRole('spinbutton', { name: 'Year' }).fill('2026');
  await page.getByTestId('outreach-load').click();

  await expect(page.getByTestId('outreach-calendar-unavailable')).toContainText('Could not load the gig calendar');
  await expect(page.getByTestId('outreach-candidates')).toContainText('1 of 1');
});

test('the calendar error stays when the first calendar request answers after the search', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('auth', JSON.stringify({
      isAuthenticated: true, error: '',
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsImV4cCI6OTk5OTk5OTk5OX0.signature',
      user: { userType: 'Developer', email: 'admin@example.com' },
    }));
  });
  await page.routeWebSocket(/.*/, ws => ws.close());
  await page.route(/^https:\/\//, route => route.abort());

  let searching = false;
  let answerFirst = () => { /* replaced below */ };
  const firstAnswer = new Promise<void>((resolve) => { answerFirst = resolve; });

  await page.route('http://localhost:7000/**', async route => {
    const url = new URL(route.request().url());
    let body: unknown = [];
    let status = 200;

    if (url.pathname === '/user/user-123') {
      body = { userType: 'Developer', email: 'admin@example.com' };
    } else if (url.pathname === '/outreach/candidates') {
      body = { candidates: [venue], weekendGigs: [] };
    } else if (url.pathname === '/gig') {
      if (searching) {
        status = 500;
      } else {
        await firstAnswer;
        body = [{ _id: 'gig-late', datetime: '2026-08-16T19:30:00.000Z', venue: venue.name }];
      }
    }

    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.setViewportSize({ width: 1200, height: 800 });
  const firstCalendarRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/gig');
  await page.goto('/admin/outreach', { waitUntil: 'domcontentloaded' });
  await firstCalendarRequest;
  await expect(page.getByTestId('admin-outreach-page')).toBeVisible();

  const date = page.getByRole('group', { name: 'Weekend (eligibility)' });
  await date.getByRole('spinbutton', { name: 'Month' }).fill('08');
  await date.getByRole('spinbutton', { name: 'Day' }).fill('14');
  await date.getByRole('spinbutton', { name: 'Year' }).fill('2026');
  searching = true;
  await page.getByTestId('outreach-load').click();
  await expect(page.getByTestId('outreach-calendar-unavailable')).toBeVisible();

  answerFirst();
  await expect(page.getByTestId('outreach-weekend-gigs')).toContainText(venue.name);
  await expect(page.getByTestId('outreach-calendar-unavailable')).toBeVisible();
});

test('Find Eligible Venues sends the weekend date range and warns about a gig already booked', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('auth', JSON.stringify({
      isAuthenticated: true, error: '',
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsImV4cCI6OTk5OTk5OTk5OX0.signature',
      user: { userType: 'Developer', email: 'admin@example.com' },
    }));
  });
  await page.routeWebSocket(/.*/, ws => ws.close());
  await page.route(/^https:\/\//, route => route.abort());

  const candidateQueries: string[] = [];
  const lastDayGig = { _id: 'gig-last-day', datetime: '2026-08-16T19:30:00.000Z', venue: 'Booked Hall' };

  await page.route('http://localhost:7000/**', async route => {
    const url = new URL(route.request().url());
    let body: unknown = [];

    if (url.pathname === '/user/user-123') {
      body = { userType: 'Developer', email: 'admin@example.com' };
    } else if (url.pathname === '/outreach/candidates') {
      candidateQueries.push(decodeURIComponent(url.search));
      body = {
        candidates: [venue, { ...venue, _id: 'venue-booked', name: 'Booked Hall' }],
        weekendGigs: [{ datetime: '2026-08-15T18:00:00.000Z', venue: '<a href="https://example.com">Second Stage</a>' }],
      };
    } else if (url.pathname === '/gig') {
      body = [lastDayGig];
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/admin/outreach', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('admin-outreach-page')).toBeVisible();

  const date = page.getByRole('group', { name: 'Weekend (eligibility)' });
  await date.getByRole('spinbutton', { name: 'Month' }).fill('08');
  await date.getByRole('spinbutton', { name: 'Day' }).fill('14');
  await date.getByRole('spinbutton', { name: 'Year' }).fill('2026');
  await page.getByTestId('outreach-load').click();

  await expect(page.getByTestId('outreach-weekend-gigs'))
    .toHaveText('Already booked this weekend: Sat, Aug 15, 2026 at Second Stage; Sun, Aug 16, 2026 at Booked Hall');
  await expect(page.getByTestId('outreach-candidates')).toContainText('1 of 1');
  await expect(page.getByTestId('outreach-open-dialog')).toBeEnabled();
  await expect(page.getByTestId('outreach-target-dates').locator('input')).toHaveValue('Aug 14-16');
  expect(candidateQueries).toEqual(['?targetDates=2026-08-14 to 2026-08-16']);
});
