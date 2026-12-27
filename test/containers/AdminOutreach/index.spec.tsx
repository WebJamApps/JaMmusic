/* eslint-disable @typescript-eslint/no-explicit-any */
import { webcrypto } from 'node:crypto';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AuthContext, defaultAuth, type Iauth } from 'src/providers/Auth.provider';
import {
  AdminOutreach, getReplyTargetWeekendKey, resolveInitialTargetWeekend, toDateOnly, type Itouch,
} from 'src/containers/AdminOutreach';
import adminVenuesUtils from 'src/containers/AdminVenues/admin-venues.utils';
import outreachUtils, {
  OutreachConflictError,
  type Icandidate,
  type IbatchResult,
  type IpitchPreview,
  type IpendingReply,
} from 'src/containers/AdminOutreach/outreach.utils';

const candidates: Icandidate[] = [
  {
    _id: 'c1',
    name: 'Venue A',
    city: 'Salem',
    venueType: 'Originals',
    reason: {
      lastGigDate: '2025-01-10T12:00:00.000Z',
      gigIntervalMonths: 2,
      nearestGigMonthsAway: 4.5,
      spacingNote: 'clear — nearest gig ~4.5 mo away',
      resumeBookingExpired: true,
    },
  },
  {
    _id: 'c2',
    name: 'Venue B',
    city: 'Roanoke',
    venueType: 'PubFestivalBrewery',
    reason: {
      lastGigDate: null,
      gigIntervalMonths: 3,
      nearestGigMonthsAway: null,
      spacingNote: 'no gigs yet',
      resumeBookingExpired: false,
    },
  },
  {
    _id: 'c3',
    name: 'Venue C',
    city: 'Salem',
    venueType: 'MidRangeCafeBar',
    reason: {
      lastGigDate: null,
      gigIntervalMonths: 0,
      nearestGigMonthsAway: null,
      spacingNote: 'spacing off (gigInterval=0)',
      resumeBookingExpired: false,
    },
  },
  { _id: 'c4', name: 'Venue D' },
];
const lookup = (list: Icandidate[]) => ({ candidates: list, weekendGigs: [] });
const okResult: IbatchResult = { requested: 2, sent: 2, skipped: [], records: [] };
const previews: IpitchPreview[] = candidates.map(c => ({
  venueId: c._id, venueName: c.name, subject: `Subject ${c.name}`, body: `<p>Body ${c.name}</p>`,
}));

const adminAuth: Iauth = {
  isAuthenticated: true,
  error: '',
  token: 'tk',
  user: { userType: 'JaM-admin', email: 'a@b.com' },
};

const wrap = (auth: Iauth) => (
  <AuthContext.Provider value={{ auth, setAuth: () => { /* noop */ } }}>
    <AdminOutreach />
  </AuthContext.Provider>
);

const renderPage = async () => { await act(async () => { render(wrap(adminAuth)); }); };
const typeDates = () => fireEvent.change(screen.getByLabelText('Weekend (eligibility)'), { target: { value: '2026-08-15' } });

describe('target weekend helpers', () => {
  const isoWeekend = { start: '2026-11-06T00:00:00.000Z', end: '2026-11-08T00:00:00.000Z' };

  it('toDateOnly trims an ISO date-time to YYYY-MM-DD and leaves other text alone', () => {
    expect(toDateOnly('2026-11-06T00:00:00.000Z')).toBe('2026-11-06');
    expect(toDateOnly('2026-11-06')).toBe('2026-11-06');
    expect(toDateOnly('Nov 6-8')).toBe('Nov 6-8');
  });

  it('resolveInitialTargetWeekend returns YYYY-MM-DD for a stored ISO weekend', () => {
    expect(resolveInitialTargetWeekend({ _id: 'r', venueId: 'v', status: 'replied', targetWeekend: isoWeekend }))
      .toEqual({ start: '2026-11-06', end: '2026-11-08' });
  });

  it('getReplyTargetWeekendKey labels a stored ISO weekend with dates only', () => {
    expect(getReplyTargetWeekendKey({ _id: 'r', venueId: 'v', status: 'replied', targetWeekend: isoWeekend }))
      .toBe('2026-11-06 to 2026-11-08');
  });
});

const getInput = (testId: string): HTMLInputElement => {
  const el = screen.getByTestId(testId);
  return (el.tagName === 'INPUT' ? el : el.querySelector('input')) as HTMLInputElement;
};

describe('AdminOutreach', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    outreachUtils.getAllowedAdminRoles = vi.fn(() => ['JaM-admin']) as unknown as typeof outreachUtils.getAllowedAdminRoles;
    outreachUtils.discoverPlace = vi.fn(() => Promise.resolve(null)) as unknown as typeof outreachUtils.discoverPlace;
    outreachUtils.getCandidates = vi.fn(() => Promise.resolve(lookup(candidates))) as unknown as typeof outreachUtils.getCandidates;
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
    outreachUtils.getVenueApproval = vi.fn().mockResolvedValue(null);
    outreachUtils.approveVenues = vi.fn().mockResolvedValue('rev-1');
    outreachUtils.approveDrafts = vi.fn().mockResolvedValue({});
    outreachUtils.preflightBatch = vi.fn().mockResolvedValue({ dispatchId: 'dispatch-test', venueCount: 4 });
    outreachUtils.sendBatch = vi.fn().mockResolvedValue({ ...okResult, remaining: 0 });
    outreachUtils.getPreview = vi.fn(() => Promise.resolve(previews)) as unknown as typeof outreachUtils.getPreview;
    outreachUtils.getPendingReplies = vi.fn(() => Promise.resolve([])) as unknown as typeof outreachUtils.getPendingReplies;
    outreachUtils.applySuggestion = vi.fn(() => Promise.resolve({})) as unknown as typeof outreachUtils.applySuggestion;
    outreachUtils.listOutreach = vi.fn(() => Promise.resolve([])) as unknown as typeof outreachUtils.listOutreach;
    outreachUtils.recordOutcome = vi.fn(() => Promise.resolve({})) as unknown as typeof outreachUtils.recordOutcome;
    outreachUtils.getReportIndex = vi.fn(() => Promise.resolve([])) as unknown as typeof outreachUtils.getReportIndex;
    adminVenuesUtils.listVenues = vi.fn(() => Promise.resolve([])) as unknown as typeof adminVenuesUtils.listVenues;
  });

  it('renders not-authorized when not authenticated', () => {
    render(wrap(defaultAuth));
    expect(screen.getByTestId('admin-outreach-unauthorized')).toBeDefined();
  });

  it('renders the page', async () => {
    await renderPage();
    expect(screen.getByTestId('admin-outreach-page')).toBeDefined();
  });

  it('errors if you load candidates without target dates', async () => {
    await renderPage();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-error')).toBeDefined();
    expect(outreachUtils.getCandidates).not.toHaveBeenCalled();
  });

  it('loads + preselects the proposed venues', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(outreachUtils.getCandidates).toHaveBeenCalledWith('tk', '2026-08-15 to 2026-08-17');
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('4 of 4');
  });

  it('looks venues up by ISO weekend range while previews keep the display dates', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(outreachUtils.getCandidates).toHaveBeenCalledWith('tk', '2026-08-15 to 2026-08-17');
    expect(getInput('outreach-target-dates')).toHaveValue('Aug 15-17');
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(vi.mocked(outreachUtils.getPreview).mock.calls[0][1]).toMatchObject({
      targetDates: 'Aug 15-17', targetWeekend: { start: '2026-08-15', end: '2026-08-17' },
    });
  });

  it('warns about gigs already booked that weekend without blocking selection', async () => {
    outreachUtils.getCandidates = vi.fn().mockResolvedValue({
      candidates,
      weekendGigs: [
        { datetime: '2026-08-15T22:00:00.000Z', venue: '<a href="https://example.com">Booked &amp; Brewed</a>' },
        { datetime: '2026-08-16T18:00:00.000Z', venue: 'Second Stage' },
      ],
    });
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-weekend-gigs').textContent).toBe(
      'Already booked this weekend: Sat, Aug 15, 2026 at Booked & Brewed; Sun, Aug 16, 2026 at Second Stage',
    );
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('4 of 4');
    expect(screen.getByTestId('outreach-open-dialog')).toBeEnabled();
  });

  it('shows the weekend warning even when no venue is eligible', async () => {
    outreachUtils.getCandidates = vi.fn().mockResolvedValue({
      candidates: [], weekendGigs: [{ datetime: '2026-08-15T22:00:00.000Z', venue: 'Second Stage' }],
    });
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-weekend-gigs')).toHaveTextContent('Second Stage');
  });

  it('hides the weekend warning when nothing is booked, and drops a stale one when a lookup fails', async () => {
    outreachUtils.getCandidates = vi.fn()
      .mockResolvedValueOnce(lookup(candidates))
      .mockResolvedValueOnce({ candidates, weekendGigs: [{ venue: 'Second Stage' }] })
      .mockRejectedValueOnce(new Error('load fail'));
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.queryByTestId('outreach-weekend-gigs')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-weekend-gigs')).toHaveTextContent('Second Stage');
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.queryByTestId('outreach-weekend-gigs')).toBeNull();
  });

  it('warns about a last-day gig the lookup leaves out, without listing any gig twice', async () => {
    const friday = { _id: 'g1', datetime: '2026-08-15T22:00:00.000Z', venue: 'First Stage' };
    const lastDay = { _id: 'g2', datetime: '2026-08-17T19:30:00.000Z', venue: 'Sunday Stage' };
    const later = { _id: 'g3', datetime: '2026-08-18T19:30:00.000Z', venue: 'Next Week' };
    global.fetch = vi.fn().mockImplementation((url: string) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(url.includes('/gig') ? [later, lastDay, friday] : []),
    }));
    outreachUtils.getCandidates = vi.fn().mockResolvedValue({ candidates, weekendGigs: [friday] });
    await renderPage();
    typeDates();
    expect(screen.queryByTestId('outreach-weekend-gigs')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-weekend-gigs').textContent).toBe(
      'Already booked this weekend: Sat, Aug 15, 2026 at First Stage; Mon, Aug 17, 2026 at Sunday Stage',
    );
  });

  it.each(['error status', 'network error'])('says the calendar is unavailable after an %s, then retries it', async (kind) => {
    const lastDay = { _id: 'g2', datetime: '2026-08-17T19:30:00.000Z', venue: 'Venue A' };
    let calendarUp = false;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/gig') && !calendarUp) {
        return kind === 'network error'
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(url.includes('/gig') ? [lastDay] : []) });
    });
    await renderPage();
    typeDates();
    expect(screen.queryByTestId('outreach-calendar-unavailable')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-calendar-unavailable')).toHaveTextContent('Could not load the gig calendar');
    expect(screen.queryByTestId('outreach-weekend-gigs')).toBeNull();
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('4 of 4');

    calendarUp = true;
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.queryByTestId('outreach-calendar-unavailable')).toBeNull();
    expect(screen.getByTestId('outreach-weekend-gigs')).toHaveTextContent('Venue A');
    // The retried calendar also drops the venue booked on the last day.
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('3 of 3');
  });

  it('keeps the calendar error when the first calendar request answers after the lookup', async () => {
    const lastDay = { _id: 'g2', datetime: '2026-08-17T19:30:00.000Z', venue: 'Venue A' };
    const answer = { ok: true, json: () => Promise.resolve([lastDay]) };
    let answerFirst = () => { /* set by the first calendar request */ };
    let gigCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (!url.includes('/gig')) return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      gigCalls += 1;
      if (gigCalls === 1) return new Promise((resolve) => { answerFirst = () => resolve(answer); });
      return gigCalls === 2
        ? Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) })
        : Promise.resolve(answer);
    });
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-calendar-unavailable')).toBeInTheDocument();

    await act(async () => { answerFirst(); });
    expect(screen.getByTestId('outreach-weekend-gigs')).toHaveTextContent('Venue A');
    // The listed venues were never checked against this calendar, so the error stays.
    expect(screen.getByTestId('outreach-calendar-unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('4 of 4');

    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.queryByTestId('outreach-calendar-unavailable')).toBeNull();
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('3 of 3');
  });

  it.each(['2026-08-22', ''])('drops the venues and warning when the weekend changes to "%s"', async (next) => {
    outreachUtils.getCandidates = vi.fn().mockResolvedValue({
      candidates, weekendGigs: [{ datetime: '2026-08-15T22:00:00.000Z', venue: 'Second Stage' }],
    });
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-candidates')).toBeInTheDocument();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Weekend (eligibility)'), { target: { value: next } });
    });
    expect(screen.queryByTestId('outreach-weekend-gigs')).toBeNull();
    expect(screen.queryByTestId('outreach-candidates')).toBeNull();
    expect(screen.queryByTestId('outreach-open-dialog')).toBeNull();
  });

  it.each(['answer', 'failure'])('ignores a late %s for a weekend that is no longer picked', async (outcome) => {
    let settle = () => { /* set by the lookup */ };
    outreachUtils.getCandidates = vi.fn().mockImplementation(() => new Promise((resolve, reject) => {
      settle = () => (outcome === 'answer'
        ? resolve({ candidates, weekendGigs: [{ venue: 'Second Stage' }] })
        : reject(new Error('stale load fail')));
    }));
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Weekend (eligibility)'), { target: { value: '2026-08-22' } });
    });
    expect(screen.getByTestId('outreach-load')).toBeEnabled();
    await act(async () => { settle(); });
    expect(screen.queryByTestId('outreach-weekend-gigs')).toBeNull();
    expect(screen.queryByTestId('outreach-candidates')).toBeNull();
    expect(screen.queryByText('stale load fail')).toBeNull();
  });

  it('toggling a candidate reduces the selection count', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Venue A/i })); });
    expect(screen.getByTestId('outreach-candidates').textContent).toContain('3 of 4');
  });

  it('loads candidates carrying a +/- 2-month conflict warning as unchecked', async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/gig')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([
            { datetime: '2026-09-01T20:00:00.000Z', venue: 'Venue A' },
          ]),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', mockFetch);

    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

    expect(screen.getByTestId('outreach-candidates').textContent).toContain('3 of 4');
    const cbA = screen.getByRole('checkbox', { name: /Venue A/i });
    const cbB = screen.getByRole('checkbox', { name: /Venue B/i });
    expect(cbA).not.toBeChecked();
    expect(cbB).toBeChecked();

    vi.unstubAllGlobals();
  });

  it('renders qualification reasons next to checkbox when provided', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

    // Verify c1 (with full reason) renders reasons
    const reasonContainerC1 = screen.getByTestId('outreach-reason-c1');
    expect(reasonContainerC1).toBeInTheDocument();

    const chipsC1 = reasonContainerC1.children;
    const labelsC1 = Array.from(chipsC1).map(chip => chip.getAttribute('label') || chip.textContent || '');

    expect(labelsC1.some(l => l.includes('clear — nearest gig ~4.5 mo away'))).toBe(true);
    expect(labelsC1.some(l => l.includes('Gig interval: 2 mo'))).toBe(true);
    expect(labelsC1.some(l => l.includes('Nearest Gig: 4.5 mo'))).toBe(true);
    expect(labelsC1.some(l => l.includes('Last Gig:'))).toBe(true);
    expect(labelsC1.some(l => l.includes('Cooldown Expired'))).toBe(true);

    // Verify c2 renders "no gigs yet" and interval 3 mo
    const reasonContainerC2 = screen.getByTestId('outreach-reason-c2');
    expect(reasonContainerC2).toBeInTheDocument();
    const labelsC2 = Array.from(reasonContainerC2.children).map(chip => chip.getAttribute('label') || chip.textContent || '');
    expect(labelsC2.some(l => l.includes('no gigs yet'))).toBe(true);
    expect(labelsC2.some(l => l.includes('Gig interval: 3 mo'))).toBe(true);

    // Verify c3 renders "spacing off (gigInterval=0)"
    const reasonContainerC3 = screen.getByTestId('outreach-reason-c3');
    expect(reasonContainerC3).toBeInTheDocument();
    const labelsC3 = Array.from(reasonContainerC3.children).map(chip => chip.getAttribute('label') || chip.textContent || '');
    expect(labelsC3.some(l => l.includes('spacing off (gigInterval=0)'))).toBe(true);

    // Verify c4 (without reason) does not render reasons
    expect(screen.queryByTestId('outreach-reason-c4')).toBeNull();
  });

  it('opens dialog and shows previews', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(outreachUtils.getPreview).toHaveBeenCalledWith('tk', expect.objectContaining({
      venueIds: ['c1', 'c2', 'c3', 'c4'], targetDates: 'Aug 15-17', bookingPeriod: 'summer 2026',
    }));
    expect(screen.getByTestId('outreach-dialog')).toBeDefined();
    expect(screen.getByTestId('preview-c1')).toBeDefined();
  });

  it('sends the batch and shows the result', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });
    const expectedBatch = expect.objectContaining({
      venueIds: ['c1', 'c2', 'c3', 'c4'], bookingPeriod: 'summer 2026',
      targetWeekend: { start: '2026-08-15', end: '2026-08-17' }, venueApprovalRevision: 'rev-1',
    });
    const expectedFingerprint = expect.objectContaining({ venueId: 'c1', fingerprint: expect.any(String) });
    expect(outreachUtils.approveDrafts).toHaveBeenCalledWith('tk', expectedBatch, expect.arrayContaining([expectedFingerprint]));
    expect(outreachUtils.preflightBatch).toHaveBeenCalledWith('tk', expectedBatch);
    expect(outreachUtils.sendBatch).toHaveBeenCalledWith('tk', { dispatchId: 'dispatch-test' });
    expect(screen.getByTestId('outreach-result').textContent).toContain('Sent 2 of 4');
    expect(screen.getByTestId('result-icon-complete')).toBeInTheDocument();
  });

  it('shows "Pitched <date>, no reply recorded" beside already-pitched venues and allows per-email edits', async () => {
    const candidatesWithPitched: Icandidate[] = [
      {
        ...candidates[0],
        lastPitchDate: '2026-08-01T12:00:00.000Z',
      },
      ...candidates.slice(1),
    ];
    outreachUtils.getCandidates = vi.fn().mockResolvedValue(lookup(candidatesWithPitched));
    outreachUtils.getPreview = vi.fn((_token, batch, custom) => {
      if (custom?.customIntro) {
        return Promise.resolve([{
          venueId: batch.venueIds[0],
          venueName: 'Venue A',
          subject: 'Custom Subject',
          body: '<p>Custom Intro</p>',
        }]);
      }
      return Promise.resolve(previews);
    }) as unknown as typeof outreachUtils.getPreview;

    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

    // Verify pitched label in candidate list
    expect(screen.getByTestId('outreach-pitched-c1')).toBeInTheDocument();
    expect(screen.getByTestId('outreach-pitched-c1').textContent).toContain('Pitched');
    expect(screen.getByTestId('outreach-pitched-c1').textContent).toContain('no reply recorded');

    // Open OutreachDialog
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(screen.getByTestId('outreach-dialog-send')).toBeEnabled();

    // Click Edit on c1
    const editToggle = screen.getByTestId('edit-toggle-c1');
    await act(async () => { fireEvent.click(editToggle); });
    expect(screen.getByTestId('edit-box-c1')).toBeInTheDocument();

    // Type in Opening box
    const introInput = screen.getByLabelText('Opening');
    await act(async () => {
      fireEvent.change(introInput, { target: { value: 'Hi Pat, custom opener.' } });
    });

    // Send button should be disabled because edit box holds un-rebuilt text
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();

    // Click Update preview
    const updateBtn = screen.getByTestId('update-preview-c1');
    await act(async () => { fireEvent.click(updateBtn); });

    // Check single preview was requested with customIntro
    expect(outreachUtils.getPreview).toHaveBeenCalledWith(
      'tk',
      expect.objectContaining({
        venueIds: ['c1'], targetDates: 'Aug 15-17', bookingPeriod: 'summer 2026',
        targetWeekend: { start: '2026-08-15', end: '2026-08-17' },
      }),
      expect.objectContaining({ customIntro: 'Hi Pat, custom opener.' }),
    );

    // Send button should be re-enabled
    expect(screen.getByTestId('outreach-dialog-send')).toBeEnabled();

    // Edited mark should be visible
    expect(screen.getByTestId('edited-mark-c1')).toBeInTheDocument();
    expect(screen.getByTestId('edited-mark-c1').textContent).toBe('Edited');

    // Click Send
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });

    // Preflight received venueCustomizations
    expect(outreachUtils.approveDrafts).toHaveBeenCalledWith(
      'tk',
      expect.objectContaining({
        venueCustomizations: [{ venueId: 'c1', customIntro: 'Hi Pat, custom opener.' }],
      }),
      expect.any(Array),
    );
  });

  it('displays update preview error when single preview update fails', async () => {
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });

    await act(async () => { fireEvent.click(screen.getByTestId('edit-toggle-c1')); });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Opening'), { target: { value: 'Bad text' } });
    });

    outreachUtils.getPreview = vi.fn().mockRejectedValueOnce(new Error('Preview rebuild failed'));
    await act(async () => { fireEvent.click(screen.getByTestId('update-preview-c1')); });

    expect(screen.getByTestId('update-error-c1')).toHaveTextContent('Preview rebuild failed');
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
  });

  it('ignores single-preview rebuild if review is closed and reopened before request resolves', async () => {
    let resolveStalePreview: (value: IpitchPreview[]) => void = () => {};
    const deferredPreviewPromise = new Promise<IpitchPreview[]>((resolve) => {
      resolveStalePreview = resolve;
    });

    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });

    // Open edit for c1 and type an opening
    await act(async () => { fireEvent.click(screen.getByTestId('edit-toggle-c1')); });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Opening'), { target: { value: 'Stale opener' } });
    });

    // Mock getPreview to return deferred promise only for the update request
    const origGetPreview = outreachUtils.getPreview;
    outreachUtils.getPreview = vi.fn((tk, batch, custom) => {
      if (custom?.customIntro === 'Stale opener') {
        return deferredPreviewPromise;
      }
      return origGetPreview(tk, batch, custom);
    });

    // Click Update preview
    await act(async () => { fireEvent.click(screen.getByTestId('update-preview-c1')); });

    // While request is in flight, close review dialog
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-cancel')); });
    expect(screen.getByTestId('outreach-dialog')).toHaveAttribute('data-expanded', 'false');

    // Re-open review dialog (creates new reviewVersion generation)
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(screen.getByTestId('outreach-dialog')).toHaveAttribute('data-expanded', 'true');

    // Now resolve the stale in-flight preview from the previous review session
    await act(async () => {
      resolveStalePreview([{ venueId: 'c1', venueName: 'Venue A', subject: 'Stale Subj', body: 'Stale email body' }]);
    });

    // The stale response should NOT have marked c1 as Edited or updated previews
    expect(screen.queryByTestId('edited-mark-c1')).toBeNull();
    // And send should be enabled (not held by dirty or updating state from old session)
    expect(screen.getByTestId('outreach-dialog-send')).toBeEnabled();

    // When sending, venueCustomizations should NOT contain the stale customization
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });
    expect(outreachUtils.approveDrafts).toHaveBeenCalledWith(
      'tk',
      expect.objectContaining({
        venueCustomizations: undefined,
      }),
      expect.any(Array),
    );
  });

  it('renders skip reasons in the result', async () => {
    outreachUtils.sendBatch = vi.fn(() => Promise.resolve({
      requested: 2,
      sent: 1,
      remaining: 0,
      skipped: [{ venueId: 'c2', venueName: 'Venue B', reason: 'not outreach-eligible' }],
      records: [],
    })) as unknown as typeof outreachUtils.sendBatch;
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });
    const resultText = screen.getByTestId('outreach-result').textContent;
    expect(resultText).toContain('Venue B');
    expect(resultText).toContain('not outreach-eligible');
    expect(resultText).toContain('c2');
  });

  it('shows an error when loading candidates fails', async () => {
    outreachUtils.getCandidates = vi.fn(() => Promise.reject(new Error('load fail'))) as unknown as typeof outreachUtils.getCandidates;
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    expect(screen.getByTestId('outreach-error').textContent).toBe('load fail');
  });

  it('shows an error when get preview fails', async () => {
    outreachUtils.getPreview = vi.fn(() => Promise.reject(new Error('preview fail'))) as unknown as typeof outreachUtils.getPreview;
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(screen.getByTestId('preview-error').textContent).toBe('preview fail');
  });

  it('shows an error when the batch send fails', async () => {
    outreachUtils.sendBatch = vi.fn(() => Promise.reject(new Error('send fail'))) as unknown as typeof outreachUtils.sendBatch;
    await renderPage();
    typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });
    expect(screen.getByTestId('outreach-error').textContent).toBe('send fail');
  });

  it('shows the stored venue set before recording a replacement', async () => {
    outreachUtils.getVenueApproval = vi.fn().mockResolvedValue({ batchId: 'stored', venueIds: ['c2'], approver: 'Josh' });
    await renderPage(); typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(screen.getByTestId('stored-venue-approval')).toHaveTextContent('Venue B');
    expect(outreachUtils.approveVenues).not.toHaveBeenCalled();
    expect(outreachUtils.getPreview).not.toHaveBeenCalled();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-confirm-venues')); });
    expect(outreachUtils.approveVenues).toHaveBeenCalledWith(
      'tk', expect.objectContaining({ batchId: '2026-08-15-to-2026-08-17' }),
      { venueIds: ['c2', 'c1', 'c3', 'c4'], activeVenueIds: ['c1', 'c2', 'c3', 'c4'], reapproveVenueIds: [], expectedRevision: null },
    );
    expect(outreachUtils.getPreview).toHaveBeenCalled();
    expect(outreachUtils.approveDrafts).not.toHaveBeenCalled();
    expect(outreachUtils.sendBatch).not.toHaveBeenCalled();
  });

  const openReview = async () => {
    await renderPage(); typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
  };
  const press = async (testId: string) => { await act(async () => { fireEvent.click(screen.getByTestId(testId)); }); };
  const previewsFor = (custom?: string) => vi.fn((_token, batch, edit) => Promise.resolve(
    previews.filter(preview => batch.venueIds.includes(preview.venueId))
      .map(preview => (edit?.customIntro ? { ...preview, body: `<p>${custom ?? edit.customIntro}</p>` } : preview)),
  )) as unknown as typeof outreachUtils.getPreview;

  it('keeps stored venues outside this run in the history without renewing them', async () => {
    const pitched = { ...candidates[1], lastPitchDate: '2026-08-01T12:00:00.000Z' };
    outreachUtils.getCandidates = vi.fn().mockResolvedValue(lookup([candidates[0], pitched]));
    outreachUtils.getPreview = previewsFor();
    outreachUtils.getVenueApproval = vi.fn().mockResolvedValue({
      batchId: 'stored', venueIds: ['c2', 'replied-venue'], approver: 'Josh', revision: 'rev-0',
    });
    await openReview();
    expect(screen.getByTestId('stored-venue-approval')).toHaveTextContent('Previously approved venues (2):');
    expect(screen.getByTestId('venue-approval-summary')).toHaveTextContent(
      'Confirming approves only the 2 selected venues. 1 previously approved venue is not in this run: '
      + 'kept in the weekend’s history, with no new approval and no email.',
    );
    await press('outreach-confirm-venues');
    expect(outreachUtils.approveVenues).toHaveBeenCalledWith('tk', expect.anything(), {
      venueIds: ['c2', 'replied-venue', 'c1'], activeVenueIds: ['c1', 'c2'], reapproveVenueIds: ['c2'], expectedRevision: 'rev-0',
    });
    expect(outreachUtils.getPreview).toHaveBeenCalledWith('tk', expect.objectContaining({ venueIds: ['c1', 'c2'] }));
  });

  it('repeats the same venue approval when the first answer is lost', async () => {
    outreachUtils.getVenueApproval = vi.fn().mockResolvedValue({ batchId: 'stored', venueIds: ['c2'], approver: 'Josh', revision: 'rev-0' });
    outreachUtils.approveVenues = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce('rev-1');
    await openReview();
    await press('outreach-confirm-venues');
    expect(screen.getByTestId('preview-error')).toHaveTextContent('Failed to fetch');
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    await press('outreach-confirm-venues');
    const [first, second] = vi.mocked(outreachUtils.approveVenues).mock.calls;
    expect(second).toEqual(first);
    expect(screen.getByTestId('outreach-dialog-send')).toBeEnabled();
  });

  it('reads the stored approval again when another one was recorded first', async () => {
    outreachUtils.getVenueApproval = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ batchId: 'stored', venueIds: ['c3'], approver: 'Josh', revision: 'rev-other' });
    outreachUtils.approveVenues = vi.fn()
      .mockRejectedValueOnce(new OutreachConflictError('Gate 1 changed since it was read'))
      .mockResolvedValueOnce('rev-2');
    await openReview();
    expect(screen.getByTestId('preview-error').textContent).toBe('Gate 1 changed since it was read');
    expect(screen.getByTestId('outreach-dialog-status')).toContainElement(screen.getByTestId('preview-error'));
    expect(screen.getByTestId('stored-venue-approval')).toHaveTextContent('Venue C');
    expect(outreachUtils.getPreview).not.toHaveBeenCalled();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    await press('outreach-confirm-venues');
    expect(vi.mocked(outreachUtils.approveVenues).mock.calls[1][2]).toMatchObject({ expectedRevision: 'rev-other' });
    expect(screen.getByTestId('outreach-dialog-send')).toBeEnabled();
  });

  it('shows the smaller batch for approval when a venue drops out, keeping the edits of the others', async () => {
    outreachUtils.getPreview = previewsFor();
    outreachUtils.preflightBatch = vi.fn()
      .mockRejectedValueOnce(new OutreachConflictError('no longer due a pitch: Venue B; refresh the list'))
      .mockResolvedValueOnce({ dispatchId: 'dispatch-2', venueCount: 3 });
    await openReview();
    for (const [id, text] of [['c1', 'Opening for A'], ['c2', 'Opening for B']]) {
      await press(`edit-toggle-${id}`);
      await act(async () => {
        fireEvent.change(getInput(`edit-intro-${id}`), { target: { value: text } });
      });
      await press(`update-preview-${id}`);
    }
    outreachUtils.getCandidates = vi.fn().mockResolvedValue(lookup(candidates.filter(c => c._id !== 'c2')));
    outreachUtils.getVenueApproval = vi.fn().mockResolvedValue({
      batchId: 'stored', venueIds: ['c1', 'c2', 'c3', 'c4'], approver: 'Josh', revision: 'rev-1',
    });
    outreachUtils.approveVenues = vi.fn().mockResolvedValue('rev-2');
    await press('outreach-dialog-send');

    expect(outreachUtils.sendBatch).not.toHaveBeenCalled();
    expect(outreachUtils.getCandidates).toHaveBeenCalledWith('tk', '2026-08-15 to 2026-08-17');
    expect(screen.getByTestId('preview-error').textContent).toBe('no longer due a pitch: Venue B; refresh the list');
    expect(screen.queryByTestId('preview-c1')).toBeNull();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    expect(screen.getByTestId('outreach-candidates')).toHaveTextContent('3 of 3 venues selected');

    await press('outreach-confirm-venues');
    expect(outreachUtils.approveVenues).toHaveBeenCalledWith('tk', expect.anything(), {
      venueIds: ['c1', 'c2', 'c3', 'c4'], activeVenueIds: ['c1', 'c3', 'c4'], reapproveVenueIds: [], expectedRevision: 'rev-1',
    });
    expect(screen.queryByTestId('preview-c2')).toBeNull();
    expect(screen.getByTestId('edited-mark-c1')).toBeInTheDocument();
    expect(screen.getByTitle('Email for Venue A').getAttribute('srcdoc')).toContain('Opening for A');
    expect(screen.getByTitle('Email for Venue C').getAttribute('srcdoc')).toContain('Body Venue C');

    await press('outreach-dialog-send');
    expect(outreachUtils.preflightBatch).toHaveBeenLastCalledWith('tk', expect.objectContaining({
      venueIds: ['c1', 'c3', 'c4'], venueApprovalRevision: 'rev-2',
      venueCustomizations: [{ venueId: 'c1', customIntro: 'Opening for A' }],
    }));
    expect(outreachUtils.sendBatch).toHaveBeenCalledWith('tk', { dispatchId: 'dispatch-2' });
    expect(screen.getByTestId('outreach-result')).toHaveTextContent('of 3 requested pitches');
  });

  it('asks for a new review when the batch check finds a changed email', async () => {
    outreachUtils.preflightBatch = vi.fn().mockRejectedValue(new Error('Gate 2 draft fingerprint mismatch'));
    await openReview();
    await press('outreach-dialog-send');
    expect(screen.getByTestId('preview-error').textContent).toBe('Gate 2 draft fingerprint mismatch');
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    outreachUtils.getPreview = previewsFor();
    await press('outreach-confirm-venues');
    expect(outreachUtils.getPreview).toHaveBeenCalled();
    expect(screen.getByTestId('outreach-dialog-send')).toBeEnabled();
    expect(outreachUtils.sendBatch).not.toHaveBeenCalled();
  });

  it.each([
    ['the list cannot be refreshed', () => Promise.reject(new Error('lookup down')), 'The venue list could not be refreshed: lookup down.'],
    ['no venue is left', () => Promise.resolve(lookup([])), 'None of the selected venues can be pitched now.'],
  ])('withdraws the confirmation when the stored approval changed and %s', async (_case, refresh, explanation) => {
    outreachUtils.getVenueApproval = vi.fn().mockResolvedValue({
      batchId: 'stored', venueIds: ['c2'], approver: 'Josh', revision: 'rev-0',
    });
    outreachUtils.approveVenues = vi.fn().mockRejectedValue(new OutreachConflictError('Gate 1 changed since it was read.'));
    await openReview();
    expect(screen.getByTestId('outreach-confirm-venues')).toBeEnabled();
    outreachUtils.getCandidates = vi.fn().mockImplementation(refresh);
    await press('outreach-confirm-venues');
    expect(screen.getByTestId('preview-error')).toHaveTextContent(`Gate 1 changed since it was read. ${explanation}`);
    expect(screen.queryByTestId('outreach-confirm-venues')).toBeNull();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    expect(outreachUtils.approveVenues).toHaveBeenCalledTimes(1);
  });

  it('offers nothing to approve when the list cannot be refreshed or no venue is left', async () => {
    outreachUtils.preflightBatch = vi.fn().mockRejectedValue(new Error('Batch refused.'));
    await openReview();
    outreachUtils.getCandidates = vi.fn().mockRejectedValueOnce(new Error('lookup down')).mockResolvedValue(lookup([]));
    await press('outreach-dialog-send');
    expect(screen.getByTestId('preview-error')).toHaveTextContent('Batch refused. The venue list could not be refreshed: lookup down.');
    expect(screen.queryByTestId('outreach-confirm-venues')).toBeNull();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();

    await press('outreach-dialog-cancel');
    await press('outreach-open-dialog');
    await press('outreach-dialog-send');
    expect(screen.getByTestId('preview-error')).toHaveTextContent('Batch refused. None of the selected venues can be pitched now.');
    expect(screen.queryByTestId('outreach-confirm-venues')).toBeNull();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    expect(outreachUtils.sendBatch).not.toHaveBeenCalled();
  });

  it('does not replace an approval when the stored approval lookup fails', async () => {
    outreachUtils.getVenueApproval = vi.fn().mockRejectedValue(new Error('Approval store unavailable'));
    await renderPage(); typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(screen.getByTestId('preview-error')).toHaveTextContent('Approval store unavailable');
    expect(outreachUtils.approveVenues).not.toHaveBeenCalled();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
  });

  it.each([[], previews.slice(0, 1)].map(data => ({ data })))('offers no sending for incomplete previews (%j)', async ({ data }) => {
    outreachUtils.getPreview = vi.fn().mockResolvedValue(data);
    await renderPage(); typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    expect(outreachUtils.approveVenues).toHaveBeenCalled();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });
    expect(outreachUtils.approveDrafts).not.toHaveBeenCalled();
    expect(outreachUtils.preflightBatch).not.toHaveBeenCalled();
    expect(outreachUtils.sendBatch).not.toHaveBeenCalled();
  });

  it('renders email HTML in a sandboxed dark frame while preserving the raw preview for hashing', async () => {
    await renderPage(); typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    const frame = screen.getByTitle('Email for Venue A');
    expect(frame).toHaveAttribute('sandbox', 'allow-same-origin');
    expect(frame.getAttribute('srcdoc')).toContain('#121214');
    expect(frame.getAttribute('srcdoc')).toContain('<p>Body Venue A</p>');
  });

  it('retains partial totals and stops on the backend refusal instead of reporting success or retrying', async () => {
    outreachUtils.sendBatch = vi.fn()
      .mockResolvedValueOnce({ sent: 1, skipped: [], records: [], remaining: 3 })
      .mockRejectedValueOnce(new Error('Approval changed; remaining venues not sent'));
    await renderPage(); typeDates();
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
    await act(async () => { fireEvent.click(screen.getByTestId('outreach-dialog-send')); });
    expect(screen.getByTestId('preview-error')).toHaveTextContent('Approval changed; remaining venues not sent');
    expect(screen.getByTestId('outreach-result')).toHaveTextContent('Sent 1 of 4');
    expect(screen.getByTestId('outreach-result')).toHaveTextContent('Dispatch stopped');
    expect(screen.getByTestId('result-icon-stopped')).toBeInTheDocument();
    expect(screen.getByTestId('outreach-dialog-send')).toBeDisabled();
    expect(outreachUtils.sendBatch).toHaveBeenCalledTimes(2);
  });

  describe('Replies to Review', () => {
    const mockPendingReplies = [
      {
        _id: 'r1',
        venueId: 'v1',
        status: 'replied',
        targetDates: 'Sept 25-27',
        bookingPeriod: 'fall 2026',
        repliedAt: '2026-07-02T10:00:00Z',
        replySnippet: 'We would love to book you!',
        suggestion: {
          sentiment: 'positive',
          proposedBookingStatus: 'booking',
          rationale: 'Positive booking interest.',
          model: 'gemini-3.5-flash',
        },
      },
      {
        _id: 'r2',
        venueId: 'v2',
        status: 'replied',
        replyKind: 'bounce',
      },
      {
        _id: 'r3',
        venueId: 'v3',
        status: 'replied',
        suggestion: {
          sentiment: 'negative',
          proposedBookingStatus: 'not-booking',
          rationale: 'Negative sentiment.',
        },
      },
      {
        _id: 'r4',
        venueId: 'v4',
        status: 'replied',
        suggestion: {
          sentiment: 'needs-info',
          proposedBookingStatus: 'booking',
          rationale: 'Needs more info.',
        },
      },
      {
        _id: 'r5',
        venueId: 'v_unknown',
        status: 'replied',
      },
      {
        _id: 'r6',
        venueId: '',
        status: 'replied',
      }
    ];

    const mockVenuesList = [
      { _id: 'v1', name: 'Boston Hall', city: 'Boston', usState: 'MA', email: 'v1@boston.com' },
      { _id: 'v2', name: 'Cambridge Club', city: 'Cambridge', usState: 'MA', email: 'v2@cambridge.com' },
      { _id: 'v3', name: 'Worcester Space', city: 'Worcester', usState: 'MA', email: 'v3@worcester.com' },
      { _id: 'v4', name: 'Lowell Theatre', city: 'Lowell', usState: 'MA', email: 'v4@lowell.com' },
      { _id: 'v5', name: 'Never Pitched Pub', city: 'Amherst', usState: 'MA', email: 'v5@never.com', outreachEligible: true },
      { _id: 'v6', name: 'Booked resolved', city: 'Quincy', usState: 'MA', email: 'v6@booked.com', bookingStatus: 'booked' },
    ];

    it('renders empty replies section when there are no pending replies', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();
      expect(screen.getByTestId('replies-empty')).toBeInTheDocument();
      expect(screen.queryByTestId('replies-badge')).toBeNull();
    });

    it('renders error message when getPendingReplies fails', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockRejectedValue(new Error('Replies failed'));
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();
      expect(screen.getByTestId('replies-error')).toBeInTheDocument();
      expect(screen.getByTestId('replies-error').textContent).toContain('Replies failed');
    });

    it('renders the list of pending replies with positive/negative/needs-info sentiment and fallback venue names', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();

      // Badge displays correct number of total pending replies
      expect(screen.getByTestId('replies-badge').textContent).toBe('6');

      // v1 - positive
      expect(screen.getByTestId('reply-venue-r1').textContent).toBe('Boston Hall');
      expect(screen.getByTestId('reply-sentiment-r1')).toHaveAttribute('label', 'Positive Reply');
      expect(screen.getByTestId('reply-snippet-r1').textContent).toContain('We would love to book you!');
      expect(screen.getByTestId('reply-rationale-r1').textContent).toContain('Positive booking interest.');

      // v2 - bounce
      expect(screen.getByTestId('reply-venue-r2').textContent).toBe('Cambridge Club');
      expect(screen.getByTestId('bounce-badge-r2')).toBeInTheDocument();
      expect(screen.getByTestId('bounce-badge-r2').textContent).toContain('Bounced — needs new email');
      expect(screen.getByTestId('bounce-email-r2').textContent).toContain('Dead Email: v2@cambridge.com');
      // No action buttons on bounce card
      expect(screen.queryByTestId('reply-apply-btn-r2')).toBeNull();
      expect(screen.queryByTestId('reply-reopen-btn-r2')).toBeNull();
      expect(screen.queryByTestId('reply-dismiss-btn-r2')).toBeNull();

      // v3 - negative
      expect(screen.getByTestId('reply-venue-r3').textContent).toBe('Worcester Space');
      expect(screen.getByTestId('reply-sentiment-r3')).toHaveAttribute('label', 'Negative Reply');

      // v4 - needs-info
      expect(screen.getByTestId('reply-venue-r4').textContent).toBe('Lowell Theatre');
      expect(screen.getByTestId('reply-sentiment-r4')).toHaveAttribute('label', 'Needs Info');

      // v_unknown - venue mapping fallback to venueId
      expect(screen.getByTestId('reply-venue-r5').textContent).toBe('v_unknown');

      // empty venueId - fallback to 'Unknown Venue'
      expect(screen.getByTestId('reply-venue-r6').textContent).toBe('Unknown Venue');
    });

    it('supports changing status and applying suggestion', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();

      // Find select for r1 and verify interested checkbox is absent
      const selectElement = screen.getByTestId('reply-status-select-r1');
      expect(selectElement).toBeDefined();
      expect(screen.queryByTestId('reply-interested-checkbox-r1')).toBeNull();

      // Simulate status select change
      fireEvent.change(selectElement, { target: { value: 'not-booking' } });

      // Apply suggestion
      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-apply-btn-r1'));
      });

      expect(outreachUtils.applySuggestion).toHaveBeenCalledWith('tk', 'r1', {
        bookingStatus: 'not-booking',
      });
      // Should reload the pending replies
      expect(outreachUtils.getPendingReplies).toHaveBeenCalledTimes(2);
    });

    it('supports reopening outreach', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-reopen-btn-r1'));
      });

      expect(outreachUtils.applySuggestion).toHaveBeenCalledWith('tk', 'r1', {
        reopen: true,
      });
      // Should reload the pending replies
      expect(outreachUtils.getPendingReplies).toHaveBeenCalledTimes(2);
    });

    it('supports dismissing suggestion', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-dismiss-btn-r1'));
      });

      expect(outreachUtils.applySuggestion).toHaveBeenCalledWith('tk', 'r1', {
        dismiss: true,
      });
      // Should reload the pending replies
      expect(outreachUtils.getPendingReplies).toHaveBeenCalledTimes(2);
    });

    it('handles error when applySuggestion fails on apply', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      outreachUtils.applySuggestion = vi.fn().mockRejectedValue(new Error('Apply failed'));
      await renderPage();

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-apply-btn-r1'));
      });

      expect(screen.getByTestId('replies-error')).toBeInTheDocument();
      expect(screen.getByTestId('replies-error').textContent).toContain('Apply failed');
    });

    it('handles error when applySuggestion fails on reopen', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      outreachUtils.applySuggestion = vi.fn().mockRejectedValue(new Error('Reopen failed'));
      await renderPage();

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-reopen-btn-r1'));
      });

      expect(screen.getByTestId('replies-error')).toBeInTheDocument();
      expect(screen.getByTestId('replies-error').textContent).toContain('Reopen failed');
    });

    it('handles error when applySuggestion fails on dismiss', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      outreachUtils.applySuggestion = vi.fn().mockRejectedValue(new Error('Dismiss failed'));
      await renderPage();

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-dismiss-btn-r1'));
      });

      expect(screen.getByTestId('replies-error')).toBeInTheDocument();
      expect(screen.getByTestId('replies-error').textContent).toContain('Dismiss failed');
    });

    it('supports searching, expanding detail panel, and recording outcomes', async () => {
      const mockVenuesListWithTouches = [
        {
          _id: 'v1',
          name: 'Boston Hall',
          city: 'Boston',
          usState: 'MA',
          email: 'v1@boston.com',
          touches: [
            { type: 'email', date: '2026-07-01', template: 'rebuild-first', actor: 'Josh' }
          ]
        },
        { _id: 'v2', name: 'Cambridge Club', city: 'Cambridge', usState: 'MA', email: 'v2@cambridge.com' },
        { _id: 'v3', name: 'Worcester Space', city: 'Worcester', usState: 'MA', email: 'v3@worcester.com' },
        { _id: 'v4', name: 'Lowell Theatre', city: 'Lowell', usState: 'MA', email: 'v4@lowell.com' },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesListWithTouches);
      await renderPage();

      // Test searching
      const searchInput = screen.getByPlaceholderText('Search venues by name or city...');
      expect(searchInput).toBeInTheDocument();
      await act(async () => {
        fireEvent.change(searchInput, { target: { value: 'Boston' } });
      });

      // Expand "Record Outcome" panel
      const recordOutcomeBtn = screen.getByTestId('reply-card-r1').querySelector('button');
      expect(recordOutcomeBtn).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      // Click "Replied - Interested" one-tap outcome button
      const interestedBtn = screen.getByText('Replied - Interested');
      expect(interestedBtn).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(interestedBtn);
      });
      expect(outreachUtils.recordOutcome).toHaveBeenCalledWith('tk', 'r1', { status: 'interested' });

      // Re-expand panel to test Not Interested (DNC) outcome flow
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      const notInterestedBtn = screen.getByText('Replied - Not Interested (DNC)');
      expect(notInterestedBtn).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(notInterestedBtn);
      });

      // Dialog should be open
      expect(screen.getByText(/Are you sure you want to mark this reply as/)).toBeInTheDocument();
      const confirmDncBtn = screen.getByText('Confirm Permanent DNC');
      await act(async () => {
        fireEvent.click(confirmDncBtn);
      });
      expect(outreachUtils.recordOutcome).toHaveBeenCalledWith('tk', 'r1', { status: 'not-interested' });

      // Re-expand panel to test Dates Unavailable (Target Filled) outcome flow
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      const targetFilledBtn = screen.getByText('Dates Unavailable (Target Filled)');
      expect(targetFilledBtn).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(targetFilledBtn);
      });

      // Dialog should be open
      expect(screen.getByTestId('target-filled-dialog')).toBeInTheDocument();
      const startDateInput = screen.getByLabelText('Weekend Start Date');
      const endDateInput = screen.getByLabelText('Weekend End Date');
      expect(startDateInput).toBeInTheDocument();
      expect(endDateInput).toBeInTheDocument();

      // Change dates to explicit weekend
      await act(async () => {
        fireEvent.change(startDateInput, { target: { value: '2026-10-02' } });
        fireEvent.change(endDateInput, { target: { value: '2026-10-04' } });
      });

      const confirmTargetFilledBtn = screen.getByTestId('target-filled-confirm-btn');
      await act(async () => {
        fireEvent.click(confirmTargetFilledBtn);
      });
      expect(outreachUtils.recordOutcome).toHaveBeenCalledWith('tk', 'r1', {
        status: 'target-filled',
        targetWeekend: { start: '2026-10-02', end: '2026-10-04' },
      });

      // Re-expand panel to test Booked outcome flow
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      const bookedBtn = screen.getByText('Booked (Confirm Gig)');
      expect(bookedBtn).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(bookedBtn);
      });

      // Type booked date
      const dateInput = screen.getByLabelText('Gig Date');
      expect(dateInput).toBeInTheDocument();
      await act(async () => {
        fireEvent.change(dateInput, { target: { value: '2026-10-10' } });
      });

      const confirmBookingBtn = screen.getByText('Confirm & Lock Booking');
      await act(async () => {
        fireEvent.click(confirmBookingBtn);
      });
      expect(outreachUtils.recordOutcome).toHaveBeenCalledWith('tk', 'r1', { status: 'booked', bookedDate: '2026-10-10' });
    });

    it('handles error when recordOutcome fails', async () => {
      const mockVenuesListWithTouches = [
        {
          _id: 'v1',
          name: 'Boston Hall',
          city: 'Boston',
          usState: 'MA',
          email: 'v1@boston.com',
          touches: [
            { type: 'email', date: '2026-07-01', template: 'rebuild-first', actor: 'Josh' }
          ]
        },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesListWithTouches);
      outreachUtils.recordOutcome = vi.fn().mockRejectedValue(new Error('Record failed'));
      await renderPage();

      const recordOutcomeBtn = screen.getByTestId('reply-card-r1').querySelector('button');
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      const interestedBtn = screen.getByText('Replied - Interested');
      await act(async () => {
        fireEvent.click(interestedBtn);
      });

      // Check that error state is displayed
      expect(screen.getByTestId('outreach-error')).toBeInTheDocument();
      expect(screen.getByTestId('outreach-error').textContent).toContain('Record failed');
    });

    it('supports closing the DNC and booking confirmation dialogs via Cancel', async () => {
      const mockVenuesListWithTouches = [
        {
          _id: 'v1',
          name: 'Boston Hall',
          city: 'Boston',
          usState: 'MA',
          email: 'v1@boston.com',
          touches: [
            { type: 'email', date: '2026-07-01', template: 'rebuild-first', actor: 'Josh' }
          ]
        },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesListWithTouches);
      await renderPage();

      // Expand "Record Outcome" panel
      const recordOutcomeBtn = screen.getByTestId('reply-card-r1').querySelector('button');
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      // 1. DNC Dialog cancel
      const notInterestedBtn = screen.getByText('Replied - Not Interested (DNC)');
      await act(async () => {
        fireEvent.click(notInterestedBtn);
      });
      // Click Cancel in DNC dialog
      const cancelDncBtn = screen.getAllByRole('button', { name: 'Cancel' })[0];
      await act(async () => {
        fireEvent.click(cancelDncBtn);
      });

      // 2. Booked Dialog cancel
      const bookedBtn = screen.getByText('Booked (Confirm Gig)');
      await act(async () => {
        fireEvent.click(bookedBtn);
      });
      // Click Cancel in Booked dialog
      const cancelBookedBtn = screen.getAllByRole('button', { name: 'Cancel' })[0];
      expect(cancelBookedBtn).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(cancelBookedBtn);
      });
    });

    it('opens and closes OutreachDialog via Cancel button', async () => {
      await renderPage();
      typeDates();
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });
      const cancelBtn = screen.getByTestId('outreach-dialog-cancel');
      expect(cancelBtn).toBeInTheDocument();
      await act(async () => { fireEvent.click(cancelBtn); });
    });

    it('supports expanding the Never Pitched and Resolved accordions', async () => {
      const mockVenuesListWithAll = [
        { _id: 'v1', name: 'Boston Hall', city: 'Boston', usState: 'MA', email: 'v1@boston.com' },
        { _id: 'v2', name: 'Cambridge Club', city: 'Cambridge', usState: 'MA', email: 'v2@cambridge.com' },
        { _id: 'v3', name: 'Worcester Space', city: 'Worcester', usState: 'MA', email: 'v3@worcester.com' },
        { _id: 'v4', name: 'Lowell Theatre', city: 'Lowell', usState: 'MA', email: 'v4@lowell.com' },
        { _id: 'v5', name: 'Never Pitched Pub', city: 'Amherst', usState: 'MA', email: 'v5@never.com', outreachEligible: true },
        { _id: 'v6', name: 'Booked resolved', city: 'Quincy', usState: 'MA', email: 'v6@booked.com', bookingStatus: 'booked' },
        { _id: 'v7', name: 'DNC Venue', city: 'Quincy', usState: 'MA', email: 'v7@dnc.com', doNotContact: true },
        { _id: 'v8', name: 'Not a fit venue', city: 'Amherst', usState: 'MA', email: 'v8@notafit.com', outreachEligible: false },
        { _id: 'v9', name: 'Pool Venue', city: 'Boston', usState: 'MA', email: 'v9@warm.com' },
      ];
      const mockPendingRepliesWithV9 = [
        ...mockPendingReplies,
        {
          _id: 'r_v9',
          venueId: 'v9',
          status: 'dismissed'
        }
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingRepliesWithV9);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesListWithAll);
      await renderPage();

      // Click "Never Pitched" accordion
      const neverPitchedAccordion = screen.getByText(/Never Pitched \(1\)/);
      expect(neverPitchedAccordion).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(neverPitchedAccordion);
      });
      expect(screen.getByText('Never Pitched Pub')).toBeInTheDocument();

      // Click "Booked / Interested / Do not contact" accordion
      const resolvedAccordion = screen.getByText(/Booked \/ Interested \/ Do not contact \(4\)/);
      expect(resolvedAccordion).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(resolvedAccordion);
      });
      expect(screen.getByText('Booked resolved')).toBeInTheDocument();
      expect(screen.getByText('DNC Venue')).toBeInTheDocument();
      expect(screen.getByText('Not a fit venue')).toBeInTheDocument();
      expect(screen.getByText('Pool Venue')).toBeInTheDocument();
      expect(screen.getByText('Eligible / Pool')).toBeInTheDocument();
      expect(screen.queryByText('Warm Lead')).toBeNull();
    });

    it('supports triggering onClose and empty DatePicker onChange', async () => {
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesList);
      await renderPage();
      typeDates();
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-open-dialog')); });

      // Click mock-close-button for OutreachDialog (dialog index 0)
      const closeButtons = screen.getAllByTestId('dialog-mock-close-button');
      await act(async () => {
        fireEvent.click(closeButtons[0]);
      });

      // Clear the Weekend DatePicker input to trigger null onChange branch
      const weekendInput = screen.getByLabelText('Weekend (eligibility)');
      await act(async () => {
        fireEvent.change(weekendInput, { target: { value: '' } });
      });

      // Expand "Record Outcome" panel
      const recordOutcomeBtn = screen.getByTestId('reply-card-r1').querySelector('button');
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      // Click Cancel on DNC Dialog to trigger Cancel button onClick (line 1185)
      const notInterestedBtn = screen.getByText('Replied - Not Interested (DNC)');
      await act(async () => {
        fireEvent.click(notInterestedBtn);
      });
      const cancelButtons = screen.getAllByText('Cancel');
      for (const btn of cancelButtons) {
        await act(async () => {
          fireEvent.click(btn);
        });
      }

      // Re-trigger DNC Dialog onClose via hidden close button
      await act(async () => {
        fireEvent.click(notInterestedBtn);
      });
      const updatedCloseButtons = screen.getAllByTestId('dialog-mock-close-button');
      await act(async () => {
        fireEvent.click(updatedCloseButtons[1]); // DNC Dialog is index 1
      });

      // Click Cancel on Booked Dialog to trigger Cancel button onClick (line 1215)
      const bookedBtn = screen.getByText('Booked (Confirm Gig)');
      await act(async () => {
        fireEvent.click(bookedBtn);
      });
      const cancelButtons2 = screen.getAllByText('Cancel');
      for (const btn of cancelButtons2) {
        await act(async () => {
          fireEvent.click(btn);
        });
      }

      // Re-trigger Booked Dialog onClose via hidden close button
      await act(async () => {
        fireEvent.click(bookedBtn);
      });
      const finalCloseButtons = screen.getAllByTestId('dialog-mock-close-button');
      await act(async () => {
        fireEvent.click(finalCloseButtons[2]); // Booked Dialog is index 2
      });

      // Re-open Booked dialog to trigger empty DatePicker onChange
      await act(async () => {
        fireEvent.click(bookedBtn);
      });
      const dateInput = screen.getByLabelText('Gig Date');
      await act(async () => {
        fireEvent.change(dateInput, { target: { value: '' } });
      });
      expect(dateInput).toBeInTheDocument();
    });

    it('supports typing into target dates and booking period fields', async () => {
      await renderPage();
      const targetDatesInput = screen.getByTestId('outreach-target-dates');
      const bookingPeriodInput = screen.getByTestId('outreach-booking-period');
      
      await act(async () => {
        fireEvent.change(targetDatesInput, { target: { value: 'Aug 14-16' } });
        fireEvent.change(bookingPeriodInput, { target: { value: 'August' } });
      });
      
      expect(targetDatesInput).toHaveValue('Aug 14-16');
      expect(bookingPeriodInput).toHaveValue('August');
    });

    it('covers all types of touches in the venue contact timeline', async () => {
      const touches: Itouch[] = [
        { type: 'email', date: '2026-07-01', templateType: 'pitch', actor: 'Josh' },
        { type: 'call', date: '2026-07-02', actor: 'Josh' },
        { type: 'outcome', date: '2026-07-03', outcome: 'booked', bookedDate: '2026-10-10', actor: 'Josh' },
        { type: 'outcome', date: '2026-07-04', outcome: 'interested', actor: 'Josh' },
        { type: 'outcome', date: '2026-07-05', outcome: 'not-interested', actor: 'Josh' },
        { type: 'outcome', date: '2026-07-06', outcome: 'replied', actor: 'Josh' },
        { type: 'other', date: '2026-07-07', actor: 'Josh' },
        { type: 'outcome', date: '2026-07-08', outcome: 'no-response', actor: 'Josh' },
      ];
      const mockVenuesWithAllTouches = [
        {
          _id: 'v1',
          name: 'Boston Hall',
          city: 'Boston',
          usState: 'MA',
          email: 'v1@boston.com',
          touches,
        }
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesWithAllTouches);
      await renderPage();

      // Expand "Record Outcome" panel
      const recordOutcomeBtn = screen.getByTestId('reply-card-r1').querySelector('button');
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      // It should display the timeline and render all touches
      expect(screen.getByText('Contact Touch Timeline')).toBeInTheDocument();
      const repliedTouch = screen.getByTestId('touch-label-replied');
      expect(repliedTouch).toBeInTheDocument();
      expect(repliedTouch).toHaveTextContent('Outcome: replied');
      expect(repliedTouch).toHaveStyle({ color: '#06b6d4' });
      expect(screen.getByTestId('touch-dot-replied')).toBeInTheDocument();
      expect(screen.getByTestId('touch-label-no-response')).toHaveTextContent('Outcome: no-response');
      expect(screen.getByTestId('touch-label-no-response')).toHaveStyle({ color: '#ef4444' });
      expect(screen.getByTestId('touch-dot-no-response')).toBeInTheDocument();
      expect(screen.getByTestId('touch-label-booked')).toHaveTextContent('Outcome: booked');
      expect(screen.getByTestId('touch-label-booked')).toHaveStyle({ color: '#8b5cf6' });
    });

    it('supports clicking Add to Pitch Batch on a Never Pitched venue', async () => {
      const mockVenuesListWithNeverPitched = [
        { _id: 'v5', name: 'Never Pitched Pub', city: 'Amherst', usState: 'MA', email: 'v5@never.com', outreachEligible: true },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(mockPendingReplies);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesListWithNeverPitched);
      await renderPage();

      // Click "Never Pitched" accordion
      const neverPitchedAccordion = screen.getByText(/Never Pitched \(1\)/);
      await act(async () => {
        fireEvent.click(neverPitchedAccordion);
      });

      // Find and click "Add to Pitch Batch"
      const addPitchBtn = screen.getByRole('button', { name: /Add to Pitch Batch/i });
      await act(async () => {
        fireEvent.click(addPitchBtn);
      });

      expect(window.scrollTo).toHaveBeenCalled();
    });

    it('renders Google Maps link for never pitched and ineligible venues when address is present', async () => {
      const mockVenuesListWithAddress = [
        {
          _id: 'v-addr-pitched',
          name: 'Pitched Place',
          address: '100 Main St',
          city: 'Salem',
          usState: 'VA',
          outreachEligible: false,
          bookingStatus: 'booked',
        },
        {
          _id: 'v-addr-never',
          name: 'Never Pitched Place',
          address: '200 Market St',
          city: 'Roanoke',
          usState: 'VA',
          email: 'v@never.com',
          outreachEligible: true,
        },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesListWithAddress);
      await renderPage();

      // Expand "Never Pitched" accordion
      const neverPitchedAccordion = screen.getByText(/Never Pitched \(1\)/);
      await act(async () => {
        fireEvent.click(neverPitchedAccordion);
      });

      const mapsLinkNever = screen.getByRole('link', { name: 'Open Never Pitched Place in Google Maps' });
      expect(mapsLinkNever).toBeInTheDocument();
      expect(mapsLinkNever).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=200%20Market%20St%2C%20Roanoke%2C%20VA');
      expect(mapsLinkNever).toHaveTextContent('200 Market St, Roanoke, VA');

      // Expand "Booked / Interested / Do not contact" accordion
      const resolvedAccordion = screen.getByText(/Booked \/ Interested \/ Do not contact \(1\)/);
      await act(async () => {
        fireEvent.click(resolvedAccordion);
      });

      const mapsLinkIneligible = screen.getByRole('link', { name: 'Open Pitched Place in Google Maps' });
      expect(mapsLinkIneligible).toBeInTheDocument();
      expect(mapsLinkIneligible).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=100%20Main%20St%2C%20Salem%2C%20VA');
      expect(mapsLinkIneligible).toHaveTextContent('100 Main St, Salem, VA');
    });

    it('renders location without trailing commas when usState is absent in AdminOutreach', async () => {
      const mockVenuesNoState = [
        {
          _id: 'v-no-state',
          name: 'London Hall',
          address: '45 High St',
          city: 'London',
          outreachEligible: true,
        },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(mockVenuesNoState);
      await renderPage();

      const neverPitchedAccordion = screen.getByText(/Never Pitched \(1\)/);
      await act(async () => {
        fireEvent.click(neverPitchedAccordion);
      });

      const mapsLink = screen.getByRole('link', { name: 'Open London Hall in Google Maps' });
      expect(mapsLink).toHaveTextContent('45 High St, London');
    });

    it('loadGigs handles 401 and errors gracefully', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }));
      await renderPage();
      expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'auth:logout' }));
    });
  });

  describe('Stored Run Reports (web-jam-back#1084, D-52/D-53)', () => {
    it('renders an empty state when the index returns nothing', async () => {
      outreachUtils.getReportIndex = vi.fn(() => Promise.resolve([])) as unknown as typeof outreachUtils.getReportIndex;
      await renderPage();
      const accordion = screen.getByText(/Stored Run Reports \(0\)/);
      await act(async () => { fireEvent.click(accordion); });
      expect(screen.getByTestId('reports-empty')).toBeInTheDocument();
    });

    it('lists every stored report newest first with weekend, title, counts, last-written date, and a public report link', async () => {
      const reports = [
        {
          _id: 'r2', weekend: '2026-12-11-to-2026-12-13', title: 'Winter Run',
          candidatesCount: 8, dispatchedCount: 8, updated_at: '2026-09-05T00:00:00.000Z',
        },
        {
          _id: 'r1', weekend: '2026-10-16-to-2026-10-18', title: 'Fall Run',
          candidatesCount: 15, dispatchedCount: 10, updated_at: '2026-09-01T00:00:00.000Z',
        },
      ];
      outreachUtils.getReportIndex = vi.fn(() => Promise.resolve(reports)) as unknown as typeof outreachUtils.getReportIndex;
      await renderPage();
      const accordion = screen.getByText(/Stored Run Reports \(2\)/);
      await act(async () => { fireEvent.click(accordion); });

      const rowNames = screen.getAllByTestId(/^report-row-/).map((el) => el.getAttribute('data-testid'));
      expect(rowNames).toEqual(['report-row-2026-12-11-to-2026-12-13', 'report-row-2026-10-16-to-2026-10-18']);

      const row1 = screen.getByTestId('report-row-2026-12-11-to-2026-12-13');
      expect(row1.textContent).toContain('Winter Run');
      expect(row1.textContent).toContain('8 candidates');
      expect(row1.textContent).toContain('8 dispatched');

      const link = screen.getByTestId('report-link-2026-12-11-to-2026-12-13');
      expect(link).toHaveAttribute('href', 'https://www.web-jam.com/outreach/report/2026-12-11-to-2026-12-13');
      expect(link).toHaveAttribute('target', '_blank');
    });

    it('shows an error when the report index fails to load', async () => {
      outreachUtils.getReportIndex = vi.fn(() => Promise.reject(new Error('index fail'))) as unknown as typeof outreachUtils.getReportIndex;
      await renderPage();
      const accordion = screen.getByText(/Stored Run Reports \(0\)/);
      await act(async () => { fireEvent.click(accordion); });
      expect(screen.getByTestId('reports-error').textContent).toBe('index fail');
    });
  });

  describe('Blocked Venue-Weekends (Target-Filled / Booked, D-57/D-62)', () => {
    it('renders filled and booked records with a Reopen control and calls applySuggestion on click (D-57)', async () => {
      const bookedRecords = [
        {
          _id: 'bk1',
          venueId: 'c1',
          venueName: 'Venue A',
          status: 'booked',
          targetDates: '2026-08-15',
          bookingPeriod: 'August',
          sentAt: '2026-08-01T12:00:00.000Z',
        },
      ];
      const targetFilledRecords = [
        {
          _id: 'tf1',
          venueId: 'c2',
          venueName: 'Venue B',
          status: 'target-filled',
          targetDates: '2026-08-15',
          bookingPeriod: 'August',
          sentAt: '2026-08-01T12:00:00.000Z',
        },
      ];

      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'booked') return Promise.resolve(bookedRecords);
        if (query?.status === 'target-filled') return Promise.resolve(targetFilledRecords);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      expect(screen.getByText(/Blocked Venue-Weekends \(2\)/)).toBeInTheDocument();
      expect(screen.getByTestId('filled-record-bk1')).toBeInTheDocument();
      expect(screen.getByTestId('filled-record-tf1')).toBeInTheDocument();

      const reopenBkBtn = screen.getByTestId('filled-reopen-btn-bk1');
      await act(async () => { fireEvent.click(reopenBkBtn); });
      expect(outreachUtils.applySuggestion).toHaveBeenCalledWith('tk', 'bk1', { reopen: true });

      const reopenTfBtn = screen.getByTestId('filled-reopen-btn-tf1');
      await act(async () => { fireEvent.click(reopenTfBtn); });
      expect(outreachUtils.applySuggestion).toHaveBeenCalledWith('tk', 'tf1', { reopen: true });
    });

    it('renders an explicit empty state when no venue-weekends are blocked (outcome 2)', async () => {
      outreachUtils.listOutreach = vi.fn(() => Promise.resolve([])) as unknown as typeof outreachUtils.listOutreach;
      await renderPage();

      expect(screen.getByText(/Blocked Venue-Weekends \(0\)/)).toBeInTheDocument();
      expect(screen.getByTestId('filled-outreach-empty')).toBeInTheDocument();
      expect(screen.getByText('No venue-weekends are currently blocked.')).toBeInTheDocument();
    });

    it('surfaces the error and does not render the empty success state when fetch fails (outcome 3)', async () => {
      outreachUtils.listOutreach = vi.fn().mockRejectedValue(new Error('Network error on filled fetch'));
      await renderPage();

      expect(screen.getByTestId('replies-error')).toBeInTheDocument();
      expect(screen.getByTestId('replies-error').textContent).toContain('Network error on filled fetch');
      expect(screen.queryByTestId('filled-outreach-empty')).toBeNull();
    });
  });

  describe('sent outreach records in Awaiting Reply panel (JaMmusic#1359)', () => {
    it('merges sent records with pending replies and de-duplicates by _id', async () => {
      const pendingReply: IpendingReply = {
        _id: 'rec-shared',
        venueId: 'v1',
        status: 'replied',
        sentAt: '2026-08-01T12:00:00.000Z',
        suggestion: {
          sentiment: 'positive',
          proposedBookingStatus: 'booking',
        },
      };

      const sentRecords: IpendingReply[] = [
        {
          _id: 'rec-shared',
          venueId: 'v1',
          status: 'sent',
          sentAt: '2026-08-01T12:00:00.000Z',
        },
        {
          _id: 'rec-sent-only',
          venueId: 'v2',
          status: 'sent',
          sentAt: '2026-08-02T12:00:00.000Z',
        },
      ];

      const venuesList = [
        { _id: 'v1', name: 'Boston Hall', city: 'Boston', usState: 'MA' },
        { _id: 'v2', name: 'Cambridge Club', city: 'Cambridge', usState: 'MA' },
        { _id: 'v3', name: 'Somerville Lounge', city: 'Somerville', usState: 'MA', outreachEligible: true },
      ];

      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([pendingReply]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.resolve(sentRecords);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      expect(screen.getByText('2 Active')).toBeInTheDocument();
      expect(screen.getByText(/Awaiting Reply \(2\)/)).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-rec-shared')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-rec-sent-only')).toBeInTheDocument();
      expect(screen.getByText('Positive Reply')).toBeInTheDocument();
      // Must Fix #1: REPLY REVIEW QUEUE badge must only count pending replies (1), not all sent records (2)
      expect(screen.getByTestId('replies-badge')).toHaveTextContent('1');
      // Suggestion #2: A venue with only a sent record (v2) is excluded from Never Pitched, leaving only unpitched v3
      expect(screen.getByText('1 Venues')).toBeInTheDocument();
      expect(outreachUtils.listOutreach).toHaveBeenCalledWith('tk', { status: 'sent' });
    });

    it('excludes venues that have sent outreach records from neverPitchedVenues', async () => {
      const sentRecords: IpendingReply[] = [
        {
          _id: 'rec-sent-only',
          venueId: 'v2',
          status: 'sent',
          sentAt: '2026-08-02T12:00:00.000Z',
        },
      ];

      const venuesList = [
        { _id: 'v1', name: 'Unpitched Venue A', city: 'Salem', usState: 'VA', outreachEligible: true },
        { _id: 'v2', name: 'Pitched Venue B', city: 'Roanoke', usState: 'VA', outreachEligible: true },
      ];

      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.resolve(sentRecords);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      // Only v1 should be in neverPitchedVenues because v2 has a sent campaign record
      expect(screen.getByText('1 Venues')).toBeInTheDocument();
      // Queue badge should not render when there are 0 pending replies
      expect(screen.queryByTestId('replies-badge')).toBeNull();
    });

    it('surfaces error when fetching sent records fails', async () => {
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.reject(new Error('Failed fetching sent records'));
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      expect(screen.getByTestId('replies-error')).toBeInTheDocument();
      expect(screen.getByTestId('replies-error').textContent).toContain('Failed fetching sent records');
    });

    it('locks the target-filled dialog to a stored targetWeekend and sends it back unchanged', async () => {
      // The API returns stored weekend bounds as full ISO strings (Mongoose Date fields).
      const records: IpendingReply[] = [
        {
          _id: 'tf-rec',
          venueId: 'v1',
          status: 'replied',
          targetDates: 'Aug 14-16',
          targetWeekend: { start: '2026-08-14T00:00:00.000Z', end: '2026-08-16T00:00:00.000Z' },
          sentAt: '2026-08-01T12:00:00.000Z',
        },
      ];
      const venuesList = [
        { _id: 'v1', name: 'Venue With Target Weekend', city: 'Salem', usState: 'VA', outreachEligible: true },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(records);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);
      outreachUtils.recordOutcome = vi.fn().mockResolvedValue({});

      await renderPage();

      const recordOutcomeBtn = screen.getByTestId('reply-card-tf-rec').querySelector('button');
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-target-filled-btn-tf-rec'));
      });

      expect(screen.getByTestId('target-filled-dialog')).toBeInTheDocument();
      expect(screen.getByTestId('target-filled-prompt').textContent).toContain('This pitch was sent for the weekend below');
      expect(screen.getByLabelText('Weekend Start Date')).toBeDisabled();
      expect(screen.getByLabelText('Weekend End Date')).toBeDisabled();
      const confirmBtn = screen.getByTestId('target-filled-confirm-btn');
      expect(confirmBtn).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(confirmBtn);
      });

      expect(outreachUtils.recordOutcome).toHaveBeenCalledWith('tk', 'tf-rec', {
        status: 'target-filled',
        targetWeekend: { start: '2026-08-14T00:00:00.000Z', end: '2026-08-16T00:00:00.000Z' },
      });
    });

    it('disables target-filled confirm button when dates are missing and handles cancel', async () => {
      const records: IpendingReply[] = [
        {
          _id: 'tf-empty',
          venueId: 'v1',
          status: 'replied',
          sentAt: '2026-08-01T12:00:00.000Z',
        },
      ];
      const venuesList = [
        { _id: 'v1', name: 'Venue Empty Weekend', city: 'Salem', usState: 'VA', outreachEligible: true },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(records);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);

      await renderPage();

      const recordOutcomeBtn = screen.getByTestId('reply-card-tf-empty').querySelector('button');
      await act(async () => {
        fireEvent.click(recordOutcomeBtn!);
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('reply-target-filled-btn-tf-empty'));
      });

      expect(screen.getByTestId('target-filled-dialog')).toBeInTheDocument();
      const confirmBtn = screen.getByTestId('target-filled-confirm-btn');
      expect(confirmBtn).toBeDisabled();

      // Cancel closing the dialog
      await act(async () => {
        fireEvent.click(screen.getByTestId('target-filled-cancel-btn'));
      });

      expect(screen.getByTestId('target-filled-dialog')).toHaveAttribute('data-expanded', 'false');
    });

    it('sorts Awaiting Reply campaigns newest-first by default', async () => {
      const now = new Date();
      const d1 = new Date(now.getTime() - 1 * 86400000).toISOString();
      const d5 = new Date(now.getTime() - 5 * 86400000).toISOString();
      const d20 = new Date(now.getTime() - 20 * 86400000).toISOString();

      const records: IpendingReply[] = [
        { _id: 'c-oldest', venueId: 'v1', status: 'sent', sentAt: d20 },
        { _id: 'c-newest', venueId: 'v2', status: 'sent', sentAt: d1 },
        { _id: 'c-middle', venueId: 'v3', status: 'sent', sentAt: d5 },
      ];
      const venuesList = [
        { _id: 'v1', name: 'Oldest Venue', city: 'Salem', usState: 'VA', outreachEligible: true },
        { _id: 'v2', name: 'Newest Venue', city: 'Roanoke', usState: 'VA', outreachEligible: true },
        { _id: 'v3', name: 'Middle Venue', city: 'Blacksburg', usState: 'VA', outreachEligible: true },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.resolve(records);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      const cards = screen.getAllByTestId(/^reply-card-/);
      expect(cards).toHaveLength(3);
      expect(cards[0]).toHaveAttribute('data-testid', 'reply-card-c-newest');
      expect(cards[1]).toHaveAttribute('data-testid', 'reply-card-c-middle');
      expect(cards[2]).toHaveAttribute('data-testid', 'reply-card-c-oldest');
    });

    it('paginates Awaiting Reply cards and updates page and rows-per-page', async () => {
      const records: IpendingReply[] = Array.from({ length: 12 }, (_, i) => ({
        _id: `rec-${i + 1}`,
        venueId: `v-${i + 1}`,
        status: 'sent',
        sentAt: new Date(Date.now() - (i + 1) * 86400000).toISOString(),
      }));
      const venuesList = Array.from({ length: 12 }, (_, i) => ({
        _id: `v-${i + 1}`,
        name: `Venue ${i + 1}`,
        city: 'Salem',
        usState: 'VA',
        outreachEligible: true,
      }));
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.resolve(records);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      expect(screen.getByTestId('awaiting-page-info')).toHaveTextContent('1–10 of 12');
      expect(screen.getByTestId('awaiting-prev-page')).toBeDisabled();
      expect(screen.getByTestId('awaiting-next-page')).not.toBeDisabled();

      // Go to next page
      await act(async () => {
        fireEvent.click(screen.getByTestId('awaiting-next-page'));
      });
      expect(screen.getByTestId('awaiting-page-info')).toHaveTextContent('11–12 of 12');
      expect(screen.getByTestId('awaiting-prev-page')).not.toBeDisabled();
      expect(screen.getByTestId('awaiting-next-page')).toBeDisabled();

      // Go back to prev page
      await act(async () => {
        fireEvent.click(screen.getByTestId('awaiting-prev-page'));
      });
      expect(screen.getByTestId('awaiting-page-info')).toHaveTextContent('1–10 of 12');

      // Change rows per page to 25
      const rowsSelect = screen.getByTestId('awaiting-rows-per-page');
      await act(async () => {
        fireEvent.change(rowsSelect, { target: { value: 25 } });
      });
      expect(screen.getByTestId('awaiting-page-info')).toHaveTextContent('1–12 of 12');
    });

    it('filters Awaiting Reply campaigns by target weekend dropdown', async () => {
      const records: IpendingReply[] = [
        {
          _id: 'rec-oct',
          venueId: 'v1',
          status: 'sent',
          targetDates: 'Oct 16-18',
          sentAt: '2026-09-01T12:00:00.000Z',
        },
        {
          _id: 'rec-nov',
          venueId: 'v2',
          status: 'sent',
          targetDates: 'Nov 6-8',
          sentAt: '2026-09-02T12:00:00.000Z',
        },
      ];
      const venuesList = [
        { _id: 'v1', name: 'October Venue', city: 'Salem', usState: 'VA', outreachEligible: true },
        { _id: 'v2', name: 'November Venue', city: 'Roanoke', usState: 'VA', outreachEligible: true },
      ];
      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue([]);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue(venuesList);
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.resolve(records);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;

      await renderPage();

      expect(screen.getByTestId('reply-card-rec-oct')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-rec-nov')).toBeInTheDocument();

      // Filter by Oct 16-18
      const weekendSelect = screen.getByTestId('awaiting-weekend-filter');
      await act(async () => {
        fireEvent.change(weekendSelect, { target: { value: 'Oct 16-18' } });
      });

      expect(screen.getByTestId('reply-card-rec-oct')).toBeInTheDocument();
      expect(screen.queryByTestId('reply-card-rec-nov')).toBeNull();

      // Reset filter to all
      await act(async () => {
        fireEvent.change(weekendSelect, { target: { value: 'all' } });
      });

      expect(screen.getByTestId('reply-card-rec-oct')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-rec-nov')).toBeInTheDocument();
    });
  });

  describe('Near radius filter', () => {
    it('renders the Near box, OpenStreetMap credit, and radius input defaulting to 25 bounded 5..100', async () => {
      await renderPage();
      expect(getInput('outreach-near-place')).toHaveValue('');
      const radiusEl = getInput('outreach-near-radius');
      expect(radiusEl).toHaveValue(25);
      expect(screen.getByTestId('outreach-osm-credit')).toHaveTextContent('© OpenStreetMap contributors');

      await act(async () => {
        fireEvent.change(radiusEl, { target: { value: '2' } });
        fireEvent.blur(radiusEl);
      });
      expect(radiusEl).toHaveValue(5);

      await act(async () => {
        fireEvent.change(radiusEl, { target: { value: '250' } });
        fireEvent.blur(radiusEl);
      });
      expect(radiusEl).toHaveValue(100);
    });

    it('resolves place via discoverPlace, keeps position, passes lat/lng/radiusMiles, and clears geo params when emptied', async () => {
      const lynchburgPos = { lat: 37.4138, lng: -79.1422, displayName: 'Lynchburg, Virginia' };
      outreachUtils.discoverPlace = vi.fn().mockResolvedValue(lynchburgPos) as unknown as typeof outreachUtils.discoverPlace;
      outreachUtils.getCandidates = vi.fn((_tok, _td, radius) => (
        Promise.resolve(lookup(radius ? [candidates[0]] : candidates))
      )) as unknown as typeof outreachUtils.getCandidates;

      await renderPage();
      typeDates();

      const nearInput = getInput('outreach-near-place');
      const radiusEl = getInput('outreach-near-radius');
      await act(async () => {
        fireEvent.change(nearInput, { target: { value: 'Lynchburg, VA' } });
        fireEvent.change(radiusEl, { target: { value: '40' } });
      });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

      expect(outreachUtils.discoverPlace).toHaveBeenCalledTimes(1);
      expect(outreachUtils.discoverPlace).toHaveBeenCalledWith('tk', 'Lynchburg, VA');
      expect(outreachUtils.getCandidates).toHaveBeenCalledWith('tk', '2026-08-15 to 2026-08-17', {
        lat: 37.4138,
        lng: -79.1422,
        radiusMiles: 40,
      });
      expect(screen.getByTestId('outreach-near-resolved')).toHaveTextContent('Filtering within 40 mi of Lynchburg, Virginia');
      expect(screen.getByTestId('outreach-candidates')).toHaveTextContent('1 of 1');

      // Typing a new radius does not update the caption until Find Eligible Venues runs again
      await act(async () => {
        fireEvent.change(radiusEl, { target: { value: '60' } });
      });
      expect(screen.getByTestId('outreach-near-resolved')).toHaveTextContent('Filtering within 40 mi of Lynchburg, Virginia');

      // Changing radius only reuses the kept coordinates without re-calling discoverPlace
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
      expect(outreachUtils.discoverPlace).toHaveBeenCalledTimes(1);
      expect(outreachUtils.getCandidates).toHaveBeenLastCalledWith('tk', '2026-08-15 to 2026-08-17', {
        lat: 37.4138,
        lng: -79.1422,
        radiusMiles: 60,
      });
      expect(screen.getByTestId('outreach-near-resolved')).toHaveTextContent('Filtering within 60 mi of Lynchburg, Virginia');

      // Clearing the Near box leaves the caption up for the still-filtered list until the next unfiltered load succeeds
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-near-clear')); });
      expect(nearInput).toHaveValue('');
      expect(screen.getByTestId('outreach-near-resolved')).toHaveTextContent('Filtering within 60 mi of Lynchburg, Virginia');
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
      expect(outreachUtils.getCandidates).toHaveBeenLastCalledWith('tk', '2026-08-15 to 2026-08-17');
      expect(screen.queryByTestId('outreach-near-resolved')).toBeNull();
      expect(screen.getByTestId('outreach-candidates')).toHaveTextContent('4 of 4');
    });

    it('does not show the Filtering within caption when getCandidates fails after discoverPlace succeeds', async () => {
      outreachUtils.discoverPlace = vi.fn().mockResolvedValue({
        lat: 37.4138,
        lng: -79.1422,
        displayName: 'Lynchburg, Virginia',
      }) as unknown as typeof outreachUtils.discoverPlace;
      outreachUtils.getCandidates = vi.fn().mockRejectedValue(new Error('Candidates unavailable')) as unknown as typeof outreachUtils.getCandidates;

      await renderPage();
      typeDates();

      await act(async () => {
        fireEvent.change(getInput('outreach-near-place'), { target: { value: 'Lynchburg, VA' } });
      });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

      expect(screen.queryByTestId('outreach-near-resolved')).toBeNull();
      expect(screen.getByTestId('outreach-error')).toHaveTextContent('Candidates unavailable');
    });

    it('clamps out-of-range radius on submit even without blur', async () => {
      outreachUtils.discoverPlace = vi.fn().mockResolvedValue({ lat: 37.4138, lng: -79.1422 }) as unknown as typeof outreachUtils.discoverPlace;

      await renderPage();
      typeDates();

      await act(async () => {
        fireEvent.change(getInput('outreach-near-place'), { target: { value: 'Lynchburg, VA' } });
        fireEvent.change(getInput('outreach-near-radius'), { target: { value: '2' } });
      });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
      expect(outreachUtils.getCandidates).toHaveBeenLastCalledWith('tk', '2026-08-15 to 2026-08-17', {
        lat: 37.4138,
        lng: -79.1422,
        radiusMiles: 5,
      });

      await act(async () => {
        fireEvent.change(getInput('outreach-near-radius'), { target: { value: '150' } });
      });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });
      expect(outreachUtils.getCandidates).toHaveBeenLastCalledWith('tk', '2026-08-15 to 2026-08-17', {
        lat: 37.4138,
        lng: -79.1422,
        radiusMiles: 100,
      });
    });

    it('leaves Find Eligible unfiltered and says Near filter is unavailable when place is not found', async () => {
      outreachUtils.discoverPlace = vi.fn().mockResolvedValue(null) as unknown as typeof outreachUtils.discoverPlace;

      await renderPage();
      typeDates();

      const nearInput = getInput('outreach-near-place');
      await act(async () => {
        fireEvent.change(nearInput, { target: { value: 'Nowhereville, ZZ' } });
      });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

      expect(outreachUtils.getCandidates).toHaveBeenCalledWith('tk', '2026-08-15 to 2026-08-17');
      expect(screen.getByTestId('outreach-near-unavailable')).toHaveTextContent('Near filter is unavailable');
      expect(screen.getByTestId('outreach-candidates')).toHaveTextContent('4 of 4');
      expect(nearInput).toHaveValue('Nowhereville, ZZ');
    });

    it('leaves Find Eligible unfiltered and says Near filter is unavailable when place route is unreachable', async () => {
      outreachUtils.discoverPlace = vi.fn().mockRejectedValue(new Error('Nominatim unreachable')) as unknown as typeof outreachUtils.discoverPlace;

      await renderPage();
      typeDates();

      const nearInput = getInput('outreach-near-place');
      await act(async () => {
        fireEvent.change(nearInput, { target: { value: 'Lynchburg, VA' } });
      });
      await act(async () => { fireEvent.click(screen.getByTestId('outreach-load')); });

      expect(outreachUtils.getCandidates).toHaveBeenCalledWith('tk', '2026-08-15 to 2026-08-17');
      expect(screen.getByTestId('outreach-near-unavailable')).toHaveTextContent('Near filter is unavailable');
      expect(screen.getByTestId('outreach-near-unavailable')).toHaveTextContent('Nominatim unreachable');
      expect(screen.getByTestId('outreach-candidates')).toHaveTextContent('4 of 4');
      expect(nearInput).toHaveValue('Lynchburg, VA');
    });
  });

  describe('Active-weekend working view on the admin outreach screen', () => {
    afterEach(() => {
      vi.setSystemTime(1483228800000);
    });

    it('fetches calendar gigs with GET /gig?artist=jammusic', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      await renderPage();

      const gigCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/gig'));
      expect(gigCall).toBeDefined();
      expect(String(gigCall?.[0])).toContain('/gig?artist=jammusic');
      expect(String(gigCall?.[0])).not.toContain('artist=josh');
    });

    it(
      'hides booked and past unbooked weekends by default, keeps unparseable and Blocked Venue-Weekends visible, and reveals history on toggle',
      async () => {
      vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));

      const pending: IpendingReply[] = [
        {
          _id: 'rep-upcoming',
          venueId: 'v1',
          status: 'replied',
          targetWeekend: { start: '2027-02-05T00:00:00.000Z', end: '2027-02-07T00:00:00.000Z' },
          sentAt: '2026-12-01T12:00:00.000Z',
        },
        {
          _id: 'rep-booked-gig',
          venueId: 'v2',
          status: 'replied',
          targetWeekend: { start: '2027-03-05T00:00:00.000Z', end: '2027-03-07T00:00:00.000Z' },
          sentAt: '2026-12-02T12:00:00.000Z',
        },
      ];

      const sent: IpendingReply[] = [
        {
          _id: 'sent-upcoming',
          venueId: 'v3',
          status: 'sent',
          targetWeekend: { start: '2027-02-05T00:00:00.000Z', end: '2027-02-07T00:00:00.000Z' },
          sentAt: '2026-12-03T12:00:00.000Z',
        },
        {
          _id: 'sent-booked-rec',
          venueId: 'v4',
          status: 'sent',
          targetWeekend: { start: '2027-04-02T00:00:00.000Z', end: '2027-04-04T00:00:00.000Z' },
          sentAt: '2026-12-04T12:00:00.000Z',
        },
        {
          _id: 'sent-past',
          venueId: 'v5',
          status: 'sent',
          targetWeekend: { start: '2026-11-13T00:00:00.000Z', end: '2026-11-15T00:00:00.000Z' },
          sentAt: '2026-10-15T12:00:00.000Z',
        },
        {
          _id: 'sent-target-filled',
          venueId: 'v6',
          status: 'sent',
          targetWeekend: { start: '2027-05-07T00:00:00.000Z', end: '2027-05-09T00:00:00.000Z' },
          sentAt: '2026-12-05T12:00:00.000Z',
        },
        {
          _id: 'sent-unparseable',
          venueId: 'v7',
          status: 'sent',
          targetDates: 'next spring',
          sentAt: '2026-12-05T14:00:00.000Z',
        },
      ];

      const bookedRecords: IpendingReply[] = [
        {
          _id: 'bk-apr',
          venueId: 'v4',
          status: 'booked',
          targetWeekend: { start: '2027-04-02T00:00:00.000Z', end: '2027-04-04T00:00:00.000Z' },
          bookedDate: '2027-04-03',
          sentAt: '2026-11-20T12:00:00.000Z',
        },
      ];

      const targetFilledRecords: IpendingReply[] = [
        {
          _id: 'tf-may',
          venueId: 'v6',
          status: 'target-filled',
          targetWeekend: { start: '2027-05-07T00:00:00.000Z', end: '2027-05-09T00:00:00.000Z' },
          sentAt: '2026-11-21T12:00:00.000Z',
        },
      ];

      const reports = [
        {
          _id: 'r-up',
          weekend: '2027-02-05-to-2027-02-07',
          title: 'Feb Upcoming',
          candidatesCount: 10,
          dispatchedCount: 6,
          updated_at: '2026-12-01T00:00:00.000Z',
        },
        {
          _id: 'r-gig',
          weekend: '2027-03-05-to-2027-03-07',
          title: 'Mar Gig Booked',
          candidatesCount: 9,
          dispatchedCount: 5,
          updated_at: '2026-12-01T00:00:00.000Z',
        },
        {
          _id: 'r-rec',
          weekend: '2027-04-02-to-2027-04-04',
          title: 'Apr Record Booked',
          candidatesCount: 8,
          dispatchedCount: 4,
          updated_at: '2026-12-01T00:00:00.000Z',
        },
        {
          _id: 'r-past',
          weekend: '2026-11-13-to-2026-11-15',
          title: 'Nov Past',
          candidatesCount: 7,
          dispatchedCount: 3,
          updated_at: '2026-10-15T00:00:00.000Z',
        },
        {
          _id: 'r-legacy',
          weekend: 'legacy-unparseable',
          title: 'Legacy Report',
          candidatesCount: 4,
          dispatchedCount: 2,
          updated_at: '2026-10-01T00:00:00.000Z',
        },
      ];

      vi.stubGlobal('fetch', vi.fn((url: string) => {
        if (url.includes('/gig?artist=jammusic')) {
          return Promise.resolve(new Response(JSON.stringify([
            { _id: 'g1', datetime: '2027-03-06T18:00:00.000Z', venue: 'Booked Hall' },
          ]), { status: 200 }));
        }
        return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
      }));

      outreachUtils.getPendingReplies = vi.fn().mockResolvedValue(pending);
      outreachUtils.listOutreach = vi.fn((_token: string, query?: { status?: string }) => {
        if (query?.status === 'sent') return Promise.resolve(sent);
        if (query?.status === 'booked') return Promise.resolve(bookedRecords);
        if (query?.status === 'target-filled') return Promise.resolve(targetFilledRecords);
        return Promise.resolve([]);
      }) as unknown as typeof outreachUtils.listOutreach;
      outreachUtils.getReportIndex = vi.fn().mockResolvedValue(reports);
      adminVenuesUtils.listVenues = vi.fn().mockResolvedValue([
        { _id: 'v1', name: 'Upcoming Reply Venue', city: 'Salem', usState: 'VA' },
        { _id: 'v2', name: 'Gig Booked Venue', city: 'Roanoke', usState: 'VA' },
        { _id: 'v3', name: 'Upcoming Sent Venue', city: 'Lynchburg', usState: 'VA' },
        { _id: 'v4', name: 'Record Booked Venue', city: 'Blacksburg', usState: 'VA' },
        { _id: 'v5', name: 'Past Sent Venue', city: 'Radford', usState: 'VA' },
        { _id: 'v6', name: 'Target Filled Only Venue', city: 'Floyd', usState: 'VA' },
        { _id: 'v7', name: 'Legacy Unparseable Venue', city: 'Bedford', usState: 'VA' },
      ]);

      await renderPage();

      const toggle = getInput('toggle-show-booked-and-past');
      expect(toggle).not.toBeChecked();

      // Default view: 4 active awaiting-reply cards, 1 in reply review queue
      expect(screen.getByText('4 Active')).toBeInTheDocument();
      expect(screen.getByTestId('replies-badge')).toHaveTextContent('1');
      expect(screen.getByText(/Awaiting Reply \(4\)/)).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-rep-upcoming')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-sent-upcoming')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-sent-target-filled')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-sent-unparseable')).toBeInTheDocument();
      expect(screen.queryByTestId('reply-card-rep-booked-gig')).toBeNull();
      expect(screen.queryByTestId('reply-card-sent-booked-rec')).toBeNull();
      expect(screen.queryByTestId('reply-card-sent-past')).toBeNull();

      // Filter by Weekend dropdown reflects visible weekends only
      const weekendFilter = screen.getByTestId('awaiting-weekend-filter');
      const visibleOptions = Array.from(weekendFilter.querySelectorAll('option')).map((o) => o.textContent);
      expect(visibleOptions).toEqual([
        'All Weekends (4)',
        '2027-02-05 to 2027-02-07 (2)',
        '2027-05-07 to 2027-05-09 (1)',
        'next spring (1)',
      ]);

      // Stored Run Reports hides booked & past, keeps upcoming & unparseable
      expect(screen.getByText(/Stored Run Reports \(2\)/)).toBeInTheDocument();
      expect(screen.getByTestId('report-row-2027-02-05-to-2027-02-07')).toBeInTheDocument();
      expect(screen.getByTestId('report-row-legacy-unparseable')).toBeInTheDocument();
      expect(screen.queryByTestId('report-row-2027-03-05-to-2027-03-07')).toBeNull();
      expect(screen.queryByTestId('report-row-2027-04-02-to-2027-04-04')).toBeNull();
      expect(screen.queryByTestId('report-row-2026-11-13-to-2026-11-15')).toBeNull();

      // Blocked Venue-Weekends stays untouched for Reopen
      expect(screen.getByText(/Blocked Venue-Weekends \(2\)/)).toBeInTheDocument();
      expect(screen.getByTestId('filled-record-bk-apr')).toBeInTheDocument();
      expect(screen.getByTestId('filled-record-tf-may')).toBeInTheDocument();
      expect(screen.getByTestId('filled-reopen-btn-bk-apr')).toBeInTheDocument();

      // Flipping the toggle reveals booked and past items in place
      await act(async () => { fireEvent.click(toggle); });
      expect(toggle).toBeChecked();
      expect(screen.getByText('7 Active')).toBeInTheDocument();
      expect(screen.getByTestId('replies-badge')).toHaveTextContent('2');
      expect(screen.getByText(/Awaiting Reply \(7\)/)).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-rep-booked-gig')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-sent-booked-rec')).toBeInTheDocument();
      expect(screen.getByTestId('reply-card-sent-past')).toBeInTheDocument();
      expect(screen.getByText(/Stored Run Reports \(5\)/)).toBeInTheDocument();
      expect(screen.getByTestId('report-row-2027-03-05-to-2027-03-07')).toBeInTheDocument();
      expect(screen.getByTestId('report-row-2027-04-02-to-2027-04-04')).toBeInTheDocument();
      expect(screen.getByTestId('report-row-2026-11-13-to-2026-11-15')).toBeInTheDocument();

      // Select a past weekend, then flip toggle back off: filter resets safely to 'all'
      await act(async () => {
        fireEvent.change(weekendFilter, { target: { value: '2026-11-13 to 2026-11-15' } });
      });
      expect(screen.getByText(/Awaiting Reply \(1\)/)).toBeInTheDocument();
      const formatDate = vi.spyOn(Date.prototype, 'toLocaleDateString');
      await act(async () => { fireEvent.click(toggle); });
      expect(toggle).not.toBeChecked();
      expect(screen.getByText(/Awaiting Reply \(4\)/)).toBeInTheDocument();
      // Hiding weekends again reuses the calendar's dates: with hundreds of pitches and gigs,
      // formatting them on every redraw froze the page for seconds.
      expect(formatDate.mock.calls.filter(([locale]) => locale === 'en-CA')).toEqual([]);
      formatDate.mockRestore();
    });

    it('shows a scoped empty message in Stored Run Reports when all reports are booked or past', async () => {
      vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));
      outreachUtils.getReportIndex = vi.fn().mockResolvedValue([
        {
          _id: 'r-past',
          weekend: '2026-10-16-to-2026-10-18',
          title: 'October Past Run',
          candidatesCount: 12,
          dispatchedCount: 9,
          updated_at: '2026-10-01T00:00:00.000Z',
        },
      ]);

      await renderPage();

      expect(screen.getByText(/Stored Run Reports \(0\)/)).toBeInTheDocument();
      expect(screen.getByTestId('reports-empty')).toHaveTextContent(
        'No stored run reports for upcoming unbooked weekends.',
      );

      await act(async () => { fireEvent.click(getInput('toggle-show-booked-and-past')); });
      expect(screen.getByText(/Stored Run Reports \(1\)/)).toBeInTheDocument();
      expect(screen.getByTestId('report-row-2026-10-16-to-2026-10-18')).toBeInTheDocument();
    });
  });
});

