import { webcrypto, createHash } from 'node:crypto';
import outreachUtils, {
  clampRadiusMiles, dispatchApprovedBatch, fingerprintDraft,
  parseWeekendRange, resolveInitialTargetWeekend, resolveOutreachWeekendRange, resolveBookedRecordRange,
  resolveReportWeekendRange, resolveGigDateYmd, resolveCalendarDates, isWeekendBooked, isWeekendActive, describeWeekendGig,
  venueApprovalRequest, NotDispatchedError, OutreachConflictError,
  type IpendingReply, type IreportSummary, type IcalendarGig,
} from 'src/containers/AdminOutreach/outreach.utils';

const okJson = (data: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(data) } as Response);
const failed = () => Promise.resolve(new Response('', { status: 500, statusText: 'Server Error' }));

describe('Outreach utils', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { vi.stubGlobal('crypto', webcrypto); fetchMock = vi.fn(); global.fetch = fetchMock as unknown as typeof fetch; });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('getCandidates sends the ISO range as targetDates, with no eligibleFor', async () => {
    fetchMock.mockReturnValue(okJson({ candidates: [], weekendGigs: [] }));
    await outreachUtils.getCandidates('tok', '2026-08-14 to 2026-08-16');
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toMatch(/\/outreach\/candidates\?targetDates=2026-08-14%20to%202026-08-16$/);
    expect(url).not.toContain('eligibleFor');
  });

  it('getCandidates unwraps { candidates, weekendGigs }', async () => {
    const body = { candidates: [{ _id: 'v1', name: 'A' }], weekendGigs: [{ venue: 'B' }] };
    fetchMock.mockReturnValue(okJson(body));
    expect(await outreachUtils.getCandidates('tok', '2026-08-14 to 2026-08-16')).toEqual(body);
  });

  it('getCandidates accepts a plain array, and a response with no weekendGigs', async () => {
    const list = [{ _id: 'v1', name: 'A' }];
    fetchMock.mockReturnValueOnce(okJson(list)).mockReturnValueOnce(okJson({ candidates: list }));
    expect(await outreachUtils.getCandidates('tok')).toEqual({ candidates: list, weekendGigs: [] });
    expect(await outreachUtils.getCandidates('tok')).toEqual({ candidates: list, weekendGigs: [] });
  });

  it('describeWeekendGig shows the date and the venue text, whichever the gig has', () => {
    expect(describeWeekendGig({ datetime: '2026-08-15T22:00:00.000Z', venue: '<p>Second Stage</p>' }))
      .toBe('Sat, Aug 15, 2026 at Second Stage');
    expect(describeWeekendGig({ venue: 'Second Stage' })).toBe('Second Stage');
    expect(describeWeekendGig({})).toBe('venue not named');
  });

  it('getCandidates omits the query when no targetDates given', async () => {
    fetchMock.mockReturnValue(okJson([]));
    await outreachUtils.getCandidates('tok');
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/outreach\/candidates$/);
  });

  it('getCandidates appends lat, lng, and radiusMiles when valid radius is supplied', async () => {
    fetchMock.mockReturnValue(okJson([{ _id: 'v1', name: 'A' }]));
    await outreachUtils.getCandidates('tok', '2026-08-14 to 2026-08-16', {
      lat: 37.4138,
      lng: -79.1422,
      radiusMiles: 25,
    });
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('targetDates=2026-08-14%20to%202026-08-16');
    expect(url).toContain('lat=37.4138');
    expect(url).toContain('lng=-79.1422');
    expect(url).toContain('radiusMiles=25');
  });

  it('getCandidates omits geo params when radiusMiles is non-positive or non-finite', async () => {
    fetchMock.mockReturnValue(okJson([]));
    await outreachUtils.getCandidates('tok', '2026-08-14 to 2026-08-16', {
      lat: 37.4138,
      lng: -79.1422,
      radiusMiles: 0,
    });
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).not.toContain('lat=');
    expect(url).not.toContain('lng=');
    expect(url).not.toContain('radiusMiles=');
  });

  it('clampRadiusMiles defaults to 25 and bounds to 5..100', () => {
    expect(clampRadiusMiles('')).toBe(25);
    expect(clampRadiusMiles('  ')).toBe(25);
    expect(clampRadiusMiles('abc')).toBe(25);
    expect(clampRadiusMiles(Number.NaN)).toBe(25);
    expect(clampRadiusMiles(0)).toBe(5);
    expect(clampRadiusMiles('2')).toBe(5);
    expect(clampRadiusMiles(5)).toBe(5);
    expect(clampRadiusMiles('40')).toBe(40);
    expect(clampRadiusMiles(100)).toBe(100);
    expect(clampRadiusMiles('200')).toBe(100);
  });

  it('discoverPlace returns null without fetching when query is empty', async () => {
    expect(await outreachUtils.discoverPlace('tok', '   ')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('discoverPlace GETs /venue/discover/place and returns position when found', async () => {
    fetchMock.mockReturnValue(okJson({ lat: 37.4138, lng: -79.1422, displayName: 'Lynchburg, VA' }));
    const pos = await outreachUtils.discoverPlace('tok', ' Lynchburg, VA ');
    expect(pos).toEqual({ lat: 37.4138, lng: -79.1422, displayName: 'Lynchburg, VA' });
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('/venue/discover/place?q=Lynchburg%2C%20VA');
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('discoverPlace returns null when response has no coordinates', async () => {
    fetchMock.mockReturnValue(okJson({}));
    expect(await outreachUtils.discoverPlace('tok', 'Nowhere')).toBeNull();
  });

  it('discoverPlace throws backend error message on 502', async () => {
    fetchMock.mockResolvedValue(Response.json({ message: 'Nominatim unavailable' }, { status: 502 }));
    await expect(outreachUtils.discoverPlace('tok', 'Lynchburg, VA')).rejects.toThrow('Nominatim unavailable');
  });

  it('sendBatch POSTs only the checked dispatch id', async () => {
    fetchMock.mockReturnValue(okJson({ requested: 2, sent: 2, skipped: [], records: [] }));
    const res = await outreachUtils.sendBatch('tok', { dispatchId: 'checked-dispatch' });
    expect(res.sent).toBe(2);
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({ dispatchId: 'checked-dispatch' });
  });

  const augustBatch = { venueIds: ['c1'], targetDates: 'Aug 14-16', targetWeekend: { start: '2026-08-14', end: '2026-08-16' } };

  it('getPreview GETs /outreach/preview with the weekend beside the readable dates', async () => {
    fetchMock.mockReturnValue(okJson([{ venueId: 'c1', venueName: 'Venue A', subject: 'S', body: 'B' }]));
    const previews = await outreachUtils.getPreview('tok', augustBatch);
    expect(previews).toHaveLength(1);
    const url = new URL(fetchMock.mock.calls[0][0] as string, 'http://localhost');
    expect(url.pathname).toContain('/outreach/preview');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      venueIds: 'c1', targetDates: 'Aug 14-16', targetWeekend: '2026-08-14 to 2026-08-16',
    });
  });

  it('getPreview includes customIntro and customBody query parameters when provided', async () => {
    fetchMock.mockReturnValue(okJson([{ venueId: 'c1', venueName: 'Venue A', subject: 'S', body: 'B' }]));
    const previews = await outreachUtils.getPreview('tok', { ...augustBatch, bookingPeriod: 'summer 2026' }, {
      customIntro: 'Hi Pat,\ncustom opener.', customBody: 'Nearby gig note.',
    });
    expect(previews).toHaveLength(1);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('targetWeekend=2026-08-14%20to%202026-08-16');
    expect(url).toContain('bookingPeriod=summer%202026');
    expect(url).toContain('customIntro=Hi%20Pat%2C%0Acustom%20opener.');
    expect(url).toContain('customBody=Nearby%20gig%20note.');
  });

  it('getPendingReplies GETs /outreach/replies/pending', async () => {
    fetchMock.mockReturnValue(okJson([{ _id: 'o1', status: 'replied' }]));
    const replies = await outreachUtils.getPendingReplies('tok');
    expect(replies).toHaveLength(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach/replies/pending');
  });

  it('applySuggestion POSTs the suggestion update payload', async () => {
    fetchMock.mockReturnValue(okJson({ _id: 'o1', status: 'replied' }));
    const res = await outreachUtils.applySuggestion('tok', 'id1', { bookingStatus: 'booking' });
    expect(res).toBeDefined();
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({ bookingStatus: 'booking' });
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach/id1/apply-suggestion');
  });

  it('deleteOutreach DELETEs /outreach/:id', async () => {
    fetchMock.mockReturnValue(okJson({}));
    await outreachUtils.deleteOutreach('tok', 'id1');
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe('DELETE');
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach/id1');
  });

  it('recordOutcome POSTs the outcome payload', async () => {
    fetchMock.mockReturnValue(okJson({}));
    const res = await outreachUtils.recordOutcome('tok', 'id1', { status: 'interested' });
    expect(res).toBeDefined();
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({ status: 'interested' });
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach/id1/outcome');
  });

  it('recordOutcome POSTs target-filled outcome with targetWeekend (web-jam-back#1117)', async () => {
    fetchMock.mockReturnValue(okJson({}));
    const res = await outreachUtils.recordOutcome('tok', 'id1', {
      status: 'target-filled',
      targetWeekend: { start: '2026-08-14', end: '2026-08-16' },
    });
    expect(res).toBeDefined();
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({
      status: 'target-filled',
      targetWeekend: { start: '2026-08-14', end: '2026-08-16' },
    });
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach/id1/outcome');
  });

  it('listOutreach GETs /outreach with optional queries', async () => {
    fetchMock.mockReturnValue(okJson([{ _id: 'o1' }]));
    const res = await outreachUtils.listOutreach('tok', { venueId: 'v1', status: 'replied' });
    expect(res).toHaveLength(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach?venueId=v1&status=replied');
  });

  it('listOutreach GETs /outreach with status=booked and status=target-filled (D-62)', async () => {
    fetchMock.mockReturnValue(okJson([{ _id: 'bk1', status: 'booked' }]));
    const booked = await outreachUtils.listOutreach('tok', { status: 'booked' });
    expect(booked).toHaveLength(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/outreach?status=booked');

    fetchMock.mockReturnValue(okJson([{ _id: 'tf1', status: 'target-filled' }]));
    const filled = await outreachUtils.listOutreach('tok', { status: 'target-filled' });
    expect(filled).toHaveLength(1);
    expect(fetchMock.mock.calls[1][0]).toContain('/outreach?status=target-filled');
  });

  it('listOutreach GETs /outreach without queries', async () => {
    fetchMock.mockReturnValue(okJson([]));
    await outreachUtils.listOutreach('tok');
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/outreach$/);
  });

  it('getReportIndex GETs /outreach/report with the admin token', async () => {
    const records = [
      {
        _id: 'r1', weekend: '2026-10-16-to-2026-10-18', title: 'Fall Run',
        candidatesCount: 12, dispatchedCount: 9, updated_at: '2026-09-05T00:00:00.000Z',
      },
    ];
    fetchMock.mockReturnValue(okJson(records));
    const res = await outreachUtils.getReportIndex('tok');
    expect(res).toEqual(records);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/outreach\/report$/);
    const opts = fetchMock.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

    it.each([
    ['getCandidates', () => outreachUtils.getCandidates('t', 'd')],
    ['sendBatch', () => outreachUtils.sendBatch('t', { dispatchId: 'checked-dispatch' })],
    ['getPreview', () => outreachUtils.getPreview('t', augustBatch)],
    ['getPendingReplies', () => outreachUtils.getPendingReplies('t')],
    ['applySuggestion', () => outreachUtils.applySuggestion('t', 'id', {})],
    ['deleteOutreach', () => outreachUtils.deleteOutreach('t', 'id')],
    ['recordOutcome', () => outreachUtils.recordOutcome('t', 'id', { status: 'interested' })],
    ['listOutreach', () => outreachUtils.listOutreach('t')],
    ['getReportIndex', () => outreachUtils.getReportIndex('t')],
  ])('%s throws on a non-ok response', async (_name, call) => {
    fetchMock.mockReturnValue(failed());
    await expect(call()).rejects.toThrow('500');
  });

  const batch = {
    batchId: '2027-03-19-to-2027-03-21', venueIds: ['a', 'b'], targetDates: 'March 19-21',
    bookingPeriod: 'spring 2027', targetWeekend: { start: '2027-03-19', end: '2027-03-21' },
  };
  const drafts = ['a', 'b'].map(venueId => ({ venueId, venueName: venueId, subject: `Subject ${venueId}`, body: `<p>${venueId}</p>` }));

  it('looks up a prior approval and treats only HTTP 404 as absent', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
    expect(await outreachUtils.getVenueApproval('tok', batch.batchId)).toBeNull();
    fetchMock.mockReturnValueOnce(okJson({ batchId: batch.batchId, venueIds: ['a'], approver: 'Josh' }));
    expect(await outreachUtils.getVenueApproval('tok', batch.batchId)).toMatchObject({ venueIds: ['a'] });
    fetchMock.mockResolvedValueOnce(Response.json({ message: 'Approval store unavailable' }, { status: 503 }));
    await expect(outreachUtils.getVenueApproval('tok', batch.batchId)).rejects.toThrow('Approval store unavailable');
    fetchMock.mockReturnValueOnce(okJson({ venueIds: null }));
    await expect(outreachUtils.getVenueApproval('tok', batch.batchId)).rejects.toThrow('Could not read');
    fetchMock.mockReturnValueOnce(okJson({ batchId: batch.batchId, venueIds: ['a'], approver: 'Josh', revision: 7 }));
    await expect(outreachUtils.getVenueApproval('tok', batch.batchId)).rejects.toThrow('Could not read');
  });

  const firstApproval = { venueIds: ['a', 'b'], activeVenueIds: ['a', 'b'], reapproveVenueIds: [], expectedRevision: null };

  it('sends the whole history, names this run in it, and renews only its repeat pitches', () => {
    const selected = [
      { _id: 'repeat', name: 'Repeat', lastPitchDate: '2026-11-20T12:00:00.000Z' },
      { _id: 'approved-never-pitched', name: 'Approved earlier', lastPitchDate: null },
      { _id: 'new', name: 'New' },
      { _id: 'pitched-elsewhere', name: 'Pitched under another approval', lastPitchDate: '2026-11-20T12:00:00.000Z' },
    ];
    const stored = {
      batchId: batch.batchId, approver: 'Josh', revision: 'rev-1', venueIds: ['replied', 'repeat', 'approved-never-pitched'],
    };
    expect(venueApprovalRequest(selected, stored)).toEqual({
      venueIds: ['replied', 'repeat', 'approved-never-pitched', 'new', 'pitched-elsewhere'],
      activeVenueIds: ['repeat', 'approved-never-pitched', 'new', 'pitched-elsewhere'],
      reapproveVenueIds: ['repeat'],
      expectedRevision: 'rev-1',
    });
  });

  it('names no revision when none is stored, or when the stored approval predates revisions', () => {
    const selected = [{ _id: 'a', name: 'A' }, { _id: 'b', name: 'B' }];
    expect(venueApprovalRequest(selected, null)).toEqual(firstApproval);
    const legacy = { batchId: batch.batchId, venueIds: ['a'], approver: 'Josh' };
    expect(venueApprovalRequest(selected, legacy).expectedRevision).toBeNull();
  });

  it('records the approved venues with Josh as approver and returns the revision', async () => {
    fetchMock.mockReturnValue(okJson({ ...firstApproval, batchId: batch.batchId, revision: 'rev-2' }));
    expect(await outreachUtils.approveVenues('tok', batch, firstApproval)).toBe('rev-2');
    expect(fetchMock.mock.calls[0][0]).toContain('/approval/gate1');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      batchId: batch.batchId, targetWeekend: batch.targetWeekend, ...firstApproval, approver: 'Josh',
    });
  });

  it.each([null, {}, { revision: '' }, { revision: 3 }].map(approval => ({ approval })))(
    'refuses a venue approval that comes back without a revision (%j)', async ({ approval }) => {
      fetchMock.mockReturnValue(okJson(approval));
      await expect(outreachUtils.approveVenues('tok', batch, firstApproval)).rejects.toThrow('without a revision');
    },
  );

  it('marks only a 409 as a conflict, keeping its exact words', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ message: 'Approval changed; read it again' }, { status: 409 }));
    const conflict = await outreachUtils.approveVenues('tok', batch, firstApproval).catch((e: Error) => e);
    expect(conflict).toBeInstanceOf(OutreachConflictError);
    expect((conflict as Error).message).toBe('Approval changed; read it again');
    fetchMock.mockResolvedValueOnce(Response.json({ message: 'Store unavailable' }, { status: 500 }));
    const outage = await outreachUtils.approveVenues('tok', batch, firstApproval).catch((e: Error) => e);
    expect(outage).not.toBeInstanceOf(OutreachConflictError);
  });

  it('hashes exactly subject + blank line + body with the server trimming contract', async () => {
    const preview = { ...drafts[0], subject: ' Subject ', body: ' <p>Email & footer</p> ' };
    const result = await fingerprintDraft(preview);
    expect(result.fingerprint).toBe(createHash('sha256').update('Subject\n\n<p>Email & footer</p>').digest('hex'));
    expect((await fingerprintDraft({ ...preview, subject: 'Changed subject' })).fingerprint).not.toBe(result.fingerprint);
  });

  it.each([[], [drafts[0]], [drafts[0], drafts[0]], [drafts[0], { ...drafts[1], body: '' }], [null]].map(previews => ({ previews })))(
    'refuses incomplete or malformed previews (%j)', async ({ previews }) => {
      fetchMock.mockReturnValue(okJson(previews));
      await expect(outreachUtils.getPreview('tok', batch)).rejects.toThrow();
    },
  );

  it('records Gate 2 before preflight, then sends sequential chunks with only the dispatch id', async () => {
    fetchMock.mockReturnValueOnce(okJson({}));
    fetchMock.mockReturnValueOnce(okJson({ dispatchId: 'dispatch', venueCount: 2 }));
    fetchMock.mockReturnValueOnce(okJson({ sent: 1, skipped: [], records: ['first'], remaining: 1 }));
    fetchMock.mockReturnValueOnce(okJson({ sent: 0, skipped: [{ venueId: 'b', venueName: 'B', reason: 'On hold' }], records: [], remaining: 0 }));
    const progress = vi.fn();
    const approvedBatch = { ...batch, venueApprovalRevision: 'rev-1' };
    const result = await dispatchApprovedBatch('tok', approvedBatch, drafts, progress);
    expect(fetchMock.mock.calls.map(call => String(call[0]).split('/outreach/')[1])).toEqual([
      'approval/gate2', 'batch/preflight', 'batch', 'batch',
    ]);
    const approval = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(approval).toMatchObject({ ...approvedBatch, approver: 'Josh' });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(approvedBatch);
    expect(approval.draftFingerprints).toEqual(await Promise.all(drafts.map(draft => fingerprintDraft(draft))));
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ dispatchId: 'dispatch' });
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ dispatchId: 'dispatch' });
    expect(result).toMatchObject({ requested: 2, sent: 1, remaining: 0, skipped: [{ reason: 'On hold' }] });
    expect(progress).toHaveBeenCalledTimes(2);
    expect(progress.mock.calls[0][0]).toMatchObject({ sent: 1, remaining: 1 });
  });

  it('includes venueCustomizations in preflightBatch payload when present on batch', async () => {
    fetchMock.mockReturnValueOnce(okJson({}));
    fetchMock.mockReturnValueOnce(okJson({ dispatchId: 'checked-dispatch', venueCount: 2 }));
    fetchMock.mockReturnValueOnce(okJson({ sent: 2, skipped: [], records: [{}, {}], remaining: 0 }));
    const batchWithCustom = {
      ...batch,
      venueCustomizations: [{ venueId: 'a', customIntro: 'Custom opener' }],
    };
    await dispatchApprovedBatch('tok', batchWithCustom, drafts, vi.fn());
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const preflightCall = fetchMock.mock.calls[1];
    expect(preflightCall[0]).toContain('batch/preflight');
    const preflightBody = JSON.parse((preflightCall[1] as RequestInit).body as string);
    expect(preflightBody.venueCustomizations).toEqual([{ venueId: 'a', customIntro: 'Custom opener' }]);
  });

  it.each(['approval/gate2', 'batch/preflight', 'batch'])('stops on a refusal from %s with its exact message', async path => {
    if (path !== 'approval/gate2') fetchMock.mockReturnValueOnce(okJson({}));
    if (path === 'batch') fetchMock.mockReturnValueOnce(okJson({ dispatchId: 'dispatch', venueCount: 2 }));
    fetchMock.mockResolvedValueOnce(Response.json({ message: 'Gate approval changed; review the emails again' }, { status: 403 }));
    const refusal = await dispatchApprovedBatch('tok', batch, drafts, vi.fn()).catch((e: Error) => e);
    expect((refusal as Error).message).toBe('Gate approval changed; review the emails again');
    // Only a refusal from before the first send call may be reviewed and approved again.
    expect(refusal instanceof NotDispatchedError).toBe(path !== 'batch');
    expect(fetchMock.mock.calls.at(-1)?.[0]).toContain(path);
  });

  it.each([
    { sent: 0, skipped: [], records: [], remaining: 2 },
    { sent: 0, skipped: [], records: [], remaining: -1 },
    { sent: 3, skipped: [], records: [], remaining: 0 },
    { sent: 0, skipped: null, records: [], remaining: 0 },
    { sent: 1, skipped: [], records: [], remaining: 1, stopped: { venueId: 'b', venueName: 'B', reason: 'Mailbox unavailable' } },
  ])('halts without retrying a stalled, invalid or paused dispatch (%j)', async chunk => {
    fetchMock.mockReturnValueOnce(okJson({}));
    fetchMock.mockReturnValueOnce(okJson({ dispatchId: 'dispatch', venueCount: 2 }));
    fetchMock.mockReturnValueOnce(okJson(chunk));
    await expect(dispatchApprovedBatch('tok', batch, drafts, vi.fn())).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('stops before recording approval if any preview is missing', async () => {
    await expect(dispatchApprovedBatch('tok', batch, [], vi.fn())).rejects.toThrow('Every email');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses an invalid preflight result without sending', async () => {
    fetchMock.mockReturnValueOnce(okJson({}));
    fetchMock.mockReturnValueOnce(okJson({ dispatchId: '', venueCount: 2 }));
    await expect(dispatchApprovedBatch('tok', batch, drafts, vi.fn())).rejects.toThrow('no valid dispatch');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows a plain-text refusal verbatim', async () => {
    fetchMock.mockResolvedValue(new Response('Gateway refused this request', { status: 502 }));
    await expect(outreachUtils.approveVenues('tok', batch, firstApproval)).rejects.toThrow('Gateway refused this request');
  });

  it('triggers auth:logout event on 401 response', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    fetchMock.mockReturnValue(Promise.resolve(new Response('', { status: 401, statusText: 'Unauthorized' })));
    await expect(outreachUtils.getCandidates('bad-tok')).rejects.toThrow('401');
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'auth:logout' }));
  });

  describe('active-weekend visibility helpers', () => {
    it('parses ISO ranges, single ISO dates, same-month, and cross-month display dates, returning null on invalid input', () => {
      expect(parseWeekendRange('2026-10-16-to-2026-10-18')).toEqual({ start: '2026-10-16', end: '2026-10-18' });
      expect(parseWeekendRange('2026-10-16 to 2026-10-18')).toEqual({ start: '2026-10-16', end: '2026-10-18' });
      expect(parseWeekendRange('2026-10-16')).toEqual({ start: '2026-10-16', end: '2026-10-18' });
      expect(parseWeekendRange('Oct 16-18', 2026)).toEqual({ start: '2026-10-16', end: '2026-10-18' });
      expect(parseWeekendRange('Sept 25-27', 2026)).toEqual({ start: '2026-09-25', end: '2026-09-27' });
      expect(parseWeekendRange('Oct 30 to Nov 1', 2026)).toEqual({ start: '2026-10-30', end: '2026-11-01' });
      expect(parseWeekendRange('Dec 31 to Jan 2', 2026)).toEqual({ start: '2026-12-31', end: '2027-01-02' });
      expect(parseWeekendRange('')).toBeNull();
      expect(parseWeekendRange('2026-10-18 to 2026-10-16')).toBeNull();
      expect(parseWeekendRange('2026-02-30')).toBeNull();
      expect(parseWeekendRange('legacy-spring')).toBeNull();
      expect(parseWeekendRange('Feb 30-31', 2026)).toBeNull();
    });

    it('resolves outreach record, booked record, and stored report weekend ranges', () => {
      const base: IpendingReply = { _id: '1', venueId: 'v1', status: 'sent' };
      expect(resolveOutreachWeekendRange(base)).toBeNull();
      expect(resolveOutreachWeekendRange({
        ...base,
        targetWeekend: { start: '2027-03-12T00:00:00.000Z', end: '2027-03-14T00:00:00.000Z' },
      })).toEqual({ start: '2027-03-12', end: '2027-03-14' });
      expect(resolveOutreachWeekendRange({
        ...base,
        targetWeekend: { start: 'bad', end: 'bad' },
      })).toBeNull();
      expect(resolveOutreachWeekendRange({
        ...base,
        targetDates: 'Apr 2-4',
        repliedAt: '2027-01-15T12:00:00.000Z',
      })).toEqual({ start: '2027-04-02', end: '2027-04-04' });

      const crossYearRange = resolveOutreachWeekendRange({
        ...base,
        targetDates: 'Jan 8-10',
        sentAt: '2026-11-20T12:00:00.000Z',
      });
      expect(crossYearRange).toEqual({ start: '2027-01-08', end: '2027-01-10' });
      expect(isWeekendActive(crossYearRange, [], [], { today: '2026-12-06' })).toBe(true);
      expect(resolveInitialTargetWeekend({
        ...base,
        targetDates: 'Jan 8-10',
        sentAt: '2026-11-20T12:00:00.000Z',
      })).toEqual({ start: '2027-01-08', end: '2027-01-10' });
      expect(resolveOutreachWeekendRange({
        ...base,
        targetDates: 'Jan 30 to Feb 1',
        sentAt: '2026-11-20T12:00:00.000Z',
      })).toEqual({ start: '2027-01-30', end: '2027-02-01' });
      expect(resolveOutreachWeekendRange({
        ...base,
        targetDates: 'Jan 8-10, 2026',
        sentAt: '2026-11-20T12:00:00.000Z',
      })).toEqual({ start: '2026-01-08', end: '2026-01-10' });

      const repliedOnlyPast = resolveOutreachWeekendRange({
        ...base,
        targetDates: 'Nov 6-8',
        repliedAt: '2026-11-20T12:00:00.000Z',
      });
      expect(repliedOnlyPast).toEqual({ start: '2026-11-06', end: '2026-11-08' });
      expect(isWeekendActive(repliedOnlyPast, [], [], { today: '2026-12-06' })).toBe(false);
      expect(resolveInitialTargetWeekend({
        ...base,
        targetDates: 'Nov 6-8',
        repliedAt: '2026-11-20T12:00:00.000Z',
      })).toEqual({ start: '2026-11-06', end: '2026-11-08' });

      expect(resolveBookedRecordRange({
        ...base,
        status: 'booked',
        bookedDate: '2027-05-08T18:00:00.000Z',
      })).toEqual({ start: '2027-05-08', end: '2027-05-08' });
      expect(resolveBookedRecordRange({ ...base, status: 'booked', bookedDate: 'not-a-date' })).toBeNull();

      const report: IreportSummary = {
        _id: 'rep1',
        weekend: '2027-06-04-to-2027-06-06',
        title: 'June',
        candidatesCount: 5,
        dispatchedCount: 5,
        updated_at: '2027-05-01T00:00:00.000Z',
      };
      expect(resolveReportWeekendRange(report)).toEqual({ start: '2027-06-04', end: '2027-06-06' });
      expect(resolveReportWeekendRange({
        ...report,
        weekend: 'Nov 6-8',
        updated_at: '2026-11-20T12:00:00.000Z',
      })).toEqual({ start: '2026-11-06', end: '2026-11-08' });
      expect(resolveReportWeekendRange({ ...report, weekend: 'unknown' })).toBeNull();
    });

    it('resolves calendar gig dates with venue timezone and detects booked and past weekends', () => {
      const venuesMap = { v1: { usState: 'VA' } };
      // Midnight UTC on Oct 17 is 8:00 PM EDT on Oct 16 in Virginia.
      const vaGig: IcalendarGig = {
        datetime: '2026-10-17T00:00:00.000Z',
        venueId: 'v1',
      };
      expect(resolveGigDateYmd(vaGig, venuesMap)).toBe('2026-10-16');
      expect(resolveGigDateYmd({ datetime: '2026-11-07' })).toBe('2026-11-07');
      expect(resolveGigDateYmd({ datetime: 'invalid-date' })).toBeNull();
      expect(resolveGigDateYmd({ datetime: null })).toBeNull();

      const octWeekend = { start: '2026-10-16', end: '2026-10-18' };
      const novWeekend = { start: '2026-11-06', end: '2026-11-08' };
      const bookedRec: IpendingReply = {
        _id: 'b1',
        venueId: 'v2',
        status: 'booked',
        bookedDate: '2026-11-07',
      };
      const targetFilledRec: IpendingReply = {
        _id: 'tf1',
        venueId: 'v3',
        status: 'target-filled',
        targetWeekend: { start: '2026-12-04', end: '2026-12-06' },
      };

      // A gig with no usable date is left out rather than matching a weekend.
      const calendarDates = resolveCalendarDates([vaGig, { datetime: 'invalid-date' }, { datetime: null }], venuesMap);
      expect(calendarDates).toEqual(['2026-10-16']);
      expect(isWeekendBooked(octWeekend, calendarDates, [])).toBe(true);
      expect(isWeekendBooked(novWeekend, calendarDates, [])).toBe(false);
      expect(isWeekendBooked(novWeekend, [], [bookedRec])).toBe(true);
      expect(isWeekendBooked({ start: '2026-12-04', end: '2026-12-06' }, [], [targetFilledRec])).toBe(false);

      expect(isWeekendActive(octWeekend, calendarDates, [], { today: '2026-10-01' })).toBe(false);
      expect(isWeekendActive(novWeekend, [], [bookedRec], { today: '2026-10-01' })).toBe(false);
      expect(isWeekendActive({ start: '2026-10-09', end: '2026-10-11' }, [], [], { today: '2026-10-12' })).toBe(false);
      expect(isWeekendActive({ start: '2026-10-09', end: '2026-10-11' }, [], [], { today: '2026-10-11' })).toBe(true);
      expect(isWeekendActive(null, calendarDates, [bookedRec], { today: '2026-12-06' })).toBe(true);
    });
  });
});
