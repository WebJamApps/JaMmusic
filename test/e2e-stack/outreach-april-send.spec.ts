import { createHash } from 'node:crypto';
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import {
  seedAprilOutreach, BATCH_ID, WEEKEND, type AprilFixture, type AprilVenue,
} from './outreach-april-fixture';

interface Draft { venueId: string; fingerprint: string }
interface Posted { path: string; url: string; body: Record<string, unknown> }
interface Shown { venueName: string; subject: string; body: string }

const ids = (venues: AprilVenue[]) => venues.map(venue => venue.id);
const names = (venues: { name: string }[]) => venues.map(venue => venue.name).sort();
const sorted = (values: unknown) => [...values as string[]].map(String).sort();
const sha256 = (draft: Shown) => createHash('sha256').update(`${draft.subject.trim()}\n\n${draft.body.trim()}`).digest('hex');
// How the backend writes a pitch date in an email.
const pitchDate = (date: Date) => date.toLocaleDateString('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York',
});

// Everything up to the dispatch id is the real backend. The delivery call is answered here, so the
// backend's send loop never starts, and no other service can be reached.
async function openOutreach(page: Page, context: BrowserContext, april: AprilFixture) {
  const posts: Posted[] = [];
  const deliveries: Posted[] = [];
  await context.addInitScript(({ token, email }) => {
    localStorage.setItem('auth', JSON.stringify({ isAuthenticated: true, error: '', token, user: { userType: 'Developer', email } }));
  }, { token: april.token, email: april.userEmail });
  await page.route(/^https:\/\//, route => route.abort());
  await page.route('**/outreach/batch', async (route) => {
    const request = route.request();
    deliveries.push({ path: '/outreach/batch', url: request.url(), body: request.postDataJSON() as Record<string, unknown> });
    await route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        sent: 0, skipped: [], records: [], remaining: 1, stopped: { venueId: '', venueName: 'Delivery', reason: 'intercepted by the test' },
      }),
    });
  });
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === 'POST' && pathname.startsWith('/outreach/') && pathname !== '/outreach/batch') {
      posts.push({ path: pathname, url: request.url(), body: request.postDataJSON() as Record<string, unknown> });
    }
  });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/admin/outreach', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('admin-outreach-page')).toBeVisible();
  const date = page.getByRole('group', { name: 'Weekend (eligibility)' });
  await date.getByRole('spinbutton', { name: 'Month' }).fill('04');
  await date.getByRole('spinbutton', { name: 'Day' }).fill('02');
  await date.getByRole('spinbutton', { name: 'Year' }).fill('2027');
  const lookup = page.waitForResponse(response => response.url().includes('/outreach/candidates'));
  await page.getByTestId('outreach-load').click();
  const { candidates } = await (await lookup).json() as { candidates: { _id: string }[] };
  return { posts, deliveries, candidateIds: candidates.map(candidate => candidate._id) };
}

// The emails as the dialog shows them: the subject line, and the frame's own document.
async function shownEmails(page: Page): Promise<Shown[]> {
  return page.locator('[data-testid^="preview-"]:has(iframe)').evaluateAll(boxes => boxes.map((box) => {
    const frame = box.querySelector('iframe')!;
    const subject = [...box.querySelectorAll('span')].find(span => span.textContent?.startsWith('Subject: '))!;
    return {
      venueName: frame.title.replace('Email for ', ''),
      subject: subject.textContent!.replace('Subject: ', ''),
      body: frame.srcdoc.slice(frame.srcdoc.indexOf('</style>') + '</style>'.length),
    };
  }));
}

test.describe('Sending the April eligible list past earlier approvals', () => {
  test.setTimeout(300_000);
  let april: AprilFixture;
  test.beforeEach(async () => { april = await seedAprilOutreach(`${test.info().project.name}-${Date.now()}`); });
  test.afterEach(async () => { await april.cleanUp(); });

  test('checks exactly the 208 eligible venues and their displayed emails, sending nothing', async ({ page, context, request }) => {
    const { followUps, firstPitches, dropped } = april;
    const eligible = [...followUps, ...firstPitches];
    const recordsBefore = await april.collection('outreaches').countDocuments();
    const { posts, deliveries, candidateIds } = await openOutreach(page, context, april);

    // The eligible list is named, not just counted.
    expect([followUps.length, firstPitches.length, dropped.length]).toEqual([193, 15, 18]);
    expect(sorted(candidateIds)).toEqual(sorted(ids(eligible)));
    await expect(page.getByTestId('outreach-candidates')).toContainText('208 of 208 venues selected');

    // The stored set is shown beside the new one, and nothing is recorded before confirmation.
    await page.getByTestId('outreach-open-dialog').click();
    const stored = page.getByTestId('stored-venue-approval');
    await expect(stored).toContainText('Previously approved venues (211):');
    await expect(stored).toContainText(dropped[0].name);
    await expect(page.getByTestId('venue-approval-summary')).toBeInViewport();
    await expect(page.getByTestId('venue-approval-summary')).toContainText('18 previously approved venues are not in this run');
    await expect(page.getByRole('dialog')).toContainText('208 venues selected:');
    await expect(page.getByTestId('outreach-dialog-send')).toBeDisabled();
    expect(posts).toHaveLength(0);

    const previewRequest = page.waitForRequest(sent => sent.url().includes('/outreach/preview'));
    await page.getByTestId('outreach-confirm-venues').click();
    const initial = new URL((await previewRequest).url()).searchParams;
    expect(initial.get('targetWeekend')).toBe(`${WEEKEND.start} to ${WEEKEND.end}`);
    expect(initial.get('targetDates')).toBe('Apr 2-4');
    await expect(page.getByTestId('outreach-dialog-send')).toBeEnabled({ timeout: 120_000 });

    // Gate 1: the whole history is kept, 208 are in the run, and only the 193 repeats are renewed.
    expect(posts.map(post => post.path)).toEqual(['/outreach/approval/gate1']);
    const gate1 = posts[0].body;
    expect(sorted(gate1.venueIds)).toEqual(sorted(ids([...eligible, ...dropped])));
    expect(sorted(gate1.activeVenueIds)).toEqual(sorted(ids(eligible)));
    expect(sorted(gate1.reapproveVenueIds)).toEqual(sorted(ids(followUps)));
    expect(gate1.expectedRevision).toBeNull();
    const approval = await april.collection('outreachvenueapprovals').findOne({ batchId: BATCH_ID });
    const approvedTimes = new Map((approval!.venueApprovals as { venueId: unknown; approvedAt: Date }[])
      .map(entry => [String(entry.venueId), entry.approvedAt.getTime()]));
    for (const id of ids(dropped)) expect(approvedTimes.get(id)).toBe(april.approvedAt.getTime());
    for (const id of ids(eligible)) expect(approvedTimes.get(id)).toBeGreaterThan(april.approvedAt.getTime());

    // One edited email, rebuilt alone with the same weekend and label.
    const edited = followUps[1];
    await page.getByTestId(`edit-toggle-${edited.id}`).click();
    await page.getByTestId(`edit-intro-${edited.id}`).locator('textarea').first().fill('Hello again Robin, a note just for you.');
    await expect(page.getByTestId('outreach-dialog-send')).toBeDisabled();
    const rebuildRequest = page.waitForRequest(sent => sent.url().includes('customIntro='));
    await page.getByTestId(`update-preview-${edited.id}`).click();
    const rebuild = new URL((await rebuildRequest).url()).searchParams;
    expect(rebuild.get('venueIds')).toBe(edited.id);
    expect(rebuild.get('targetWeekend')).toBe(`${WEEKEND.start} to ${WEEKEND.end}`);
    expect(rebuild.get('targetDates')).toBe('Apr 2-4');
    await expect(page.getByTestId(`edited-mark-${edited.id}`)).toBeVisible();

    // Every displayed email is the right pitch for its venue; a dropped venue has none.
    const shown = new Map((await shownEmails(page)).map(email => [email.venueName, email]));
    expect(shown.keys().toArray().sort()).toEqual(names(eligible));
    for (const venue of eligible) {
      const { subject, body } = shown.get(venue.name)!;
      expect(subject).toBe(`${venue.stage} pitch for Apr 2-4 at ${venue.name}`);
      expect(body).toContain(` ${venue.stage} copy for Apr 2-4, spring 2027.`);
      expect(body).toContain(venue === edited ? '<p>Hello again Robin, a note just for you.</p>' : `<p>Hi ${venue.contact},</p>`);
      if (venue.firstPitch) expect(body).toContain(`I first wrote on ${pitchDate(venue.firstPitch)}.`);
      else expect(body).not.toContain('I first wrote on');
    }
    expect(followUps.filter(venue => venue.stage === 'second-pitch')).toHaveLength(65);
    expect(followUps.filter(venue => venue.stage === 'second-pitch-upcoming')).toHaveLength(64);
    expect(followUps.filter(venue => venue.stage === 'second-pitch-returning')).toHaveLength(64);

    // Approving reaches a real dispatch id for exactly those venues and those emails.
    const checked = page.waitForResponse(response => response.url().endsWith('/outreach/batch/preflight'), { timeout: 120_000 });
    await page.getByRole('button', { name: 'Approve all 208 emails and send' }).click();
    const preflightResponse = await checked;
    expect(preflightResponse.status()).toBe(200);
    const { dispatchId, venueCount } = await preflightResponse.json() as { dispatchId: string; venueCount: number };
    expect(dispatchId).toMatch(/^[0-9a-f-]{36}$/);
    expect(venueCount).toBe(208);

    const [gate2, preflight] = posts.slice(1);
    expect([gate2.path, preflight.path]).toEqual(['/outreach/approval/gate2', '/outreach/batch/preflight']);
    expect(gate2.body.venueApprovalRevision).toBe(approval!.revision);
    expect(preflight.body.venueApprovalRevision).toBe(approval!.revision);
    const approved = new Map((gate2.body.draftFingerprints as Draft[]).map(draft => [draft.venueId, draft.fingerprint]));
    expect(approved.size).toBe(208);
    for (const venue of eligible) {
      const displayed = sha256(shown.get(venue.name)!);
      expect(approved.get(venue.id)).toBe(displayed);
    }
    expect(preflight.body.venueCustomizations).toEqual([
      { venueId: edited.id, customIntro: 'Hello again Robin, a note just for you.' },
    ]);

    // The one delivery call was intercepted: the dispatch is untouched and nothing was sent.
    await expect(page.getByTestId('preview-error')).toHaveText('Dispatch paused: Delivery: intercepted by the test');
    expect(deliveries.map(delivery => delivery.body)).toEqual([{ dispatchId }]);
    const dispatches = april.collection('outreachdispatches');
    const dispatch = await dispatches.findOne({ dispatchId });
    expect(sorted(dispatch!.venueIds)).toEqual(sorted(ids(eligible)));
    expect(dispatch).toMatchObject({ status: 'pending', attemptedVenueIds: [], venueCount: 208 });
    expect(await april.collection('outreaches').countDocuments()).toBe(recordsBefore);

    // The same approvals refuse any other batch.
    const refuse = async (change: Record<string, unknown>) => {
      const response = await request.post(preflight.url, {
        data: { ...preflight.body, ...change }, headers: { Authorization: `Bearer ${april.token}` }, timeout: 120_000,
      });
      return { status: response.status(), message: (await response.json() as { message: string }).message };
    };
    const venueIds = preflight.body.venueIds as string[];
    const wrongVenues = { status: 403, message: expect.stringContaining('does not match batch venueIds') };
    expect(await refuse({ venueIds: venueIds.filter(id => id !== firstPitches[0].id) })).toEqual(wrongVenues);
    expect(await refuse({ venueIds: [...venueIds, dropped[0].id] })).toEqual(wrongVenues);
    expect(await refuse({ venueCustomizations: [{ venueId: edited.id, customIntro: 'Something never shown.' }] }))
      .toEqual({ status: 403, message: expect.stringContaining('fingerprint mismatch') });
    // Approving the venues again starts a new revision, so the first one is now stale.
    const repeated = await request.post(posts[0].url, {
      data: { ...gate1, expectedRevision: approval!.revision }, headers: { Authorization: `Bearer ${april.token}` },
    });
    expect(repeated.status()).toBe(200);
    expect(await refuse({})).toEqual({ status: 409, message: expect.stringContaining('changed since it was read') });
    expect(await dispatches.countDocuments({ batchId: BATCH_ID })).toBe(1);
    expect(await april.collection('outreaches').countDocuments()).toBe(recordsBefore);
  });

  test('asks for approval of the smaller list when a venue replies and another approval lands during review', async ({
    page, context, request,
  }) => {
    const replied = april.followUps[0];
    const remaining = [...april.followUps.slice(1), ...april.firstPitches];
    const { posts, deliveries } = await openOutreach(page, context, april);
    await page.getByTestId('outreach-open-dialog').click();
    await page.getByTestId('outreach-confirm-venues').click();
    const send = page.getByTestId('outreach-dialog-send');
    await expect(send).toBeEnabled({ timeout: 120_000 });
    const edited = april.followUps[1];
    await page.getByTestId(`edit-toggle-${edited.id}`).click();
    await page.getByTestId(`edit-intro-${edited.id}`).locator('textarea').first().fill('Kept through the second review.');
    await page.getByTestId(`update-preview-${edited.id}`).click();
    await expect(send).toBeEnabled();

    // Another session approves the same weekend, so this dialog's revision is out of date.
    const current = await april.collection('outreachvenueapprovals').findOne({ batchId: BATCH_ID });
    const other = await request.post(posts[0].url, {
      data: { ...posts[0].body, expectedRevision: current!.revision }, headers: { Authorization: `Bearer ${april.token}` },
    });
    expect(other.status()).toBe(200);
    await april.recordReply(replied.id);

    await send.click();
    await expect(page.getByTestId('preview-error')).toContainText('changed since it was read');
    // The reason is in view without scrolling past the venue names.
    await expect(page.getByTestId('preview-error')).toBeInViewport();
    await expect(page.getByRole('dialog')).toContainText('207 venues selected:');
    await expect(page.getByTestId('venue-approval-summary')).toContainText('19 previously approved venues are not in this run');
    await expect(send).toBeDisabled();
    expect(deliveries).toHaveLength(0);

    await page.getByTestId('outreach-confirm-venues').click();
    await expect(send).toBeEnabled({ timeout: 120_000 });
    const shown = await shownEmails(page);
    expect(shown.map(email => email.venueName).sort()).toEqual(names(remaining));
    expect(shown.find(email => email.venueName === edited.name)!.body).toContain('Kept through the second review.');
    const checked = page.waitForResponse(response => response.url().endsWith('/outreach/batch/preflight'), { timeout: 120_000 });
    await page.getByRole('button', { name: 'Approve all 207 emails and send' }).click();
    expect(await (await checked).json()).toMatchObject({ venueCount: 207 });
    const renewed = posts.filter(post => post.path === '/outreach/approval/gate1')[1].body;
    expect(sorted(renewed.activeVenueIds)).toEqual(sorted(ids(remaining)));
    expect(renewed.reapproveVenueIds).not.toContain(replied.id);
    await expect(page.getByTestId('preview-error')).toContainText('intercepted by the test');
    const anHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const sentNow = await april.collection('outreaches').countDocuments({ sentAt: { $gt: anHourAgo } });
    expect(sentNow).toBe(0);
  });
});
