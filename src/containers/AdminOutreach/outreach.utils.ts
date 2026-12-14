import { getAllowedAdminRoles } from '../AdminUsers/admin-users.utils';
import { customFetch } from 'src/lib/fetch.utils';
import { formatVenueDateYMD } from 'src/lib/venueTimezone';

// Outreach-specific API helpers (extracted from admin-venues.utils.ts per #1140).
// Thin client over the existing web-jam-back endpoints: GET /outreach/candidates,
// POST /outreach/batch, GET /outreach/preview.

export interface Icandidate {
  _id: string;
  name: string;
  city?: string;
  venueType?: string;
  email?: string;
  lastPitchDate?: string | null;
  reason?: {
    lastGigDate: string | null;
    gigIntervalMonths: number;
    nearestGigMonthsAway: number | null;
    spacingNote: string;
    resumeBookingExpired: boolean;
  };
}

export interface IVenueCustomization {
  venueId: string;
  customIntro?: string;
  customBody?: string;
}

export interface IbatchSkip { venueId: string; venueName: string; reason: string }
export interface IbatchResult {
  requested: number;
  sent: number;
  skipped: IbatchSkip[];
  records: unknown[];
  remaining?: number;
  stopped?: { venueId: string; venueName: string; reason: string };
}

export type IdispatchChunk = Omit<IbatchResult, 'requested' | 'remaining'> & { remaining: number };

export interface IbatchPayload {
  venueIds: string[];
  targetDates: string;
  bookingPeriod?: string;
  targetWeekend: { start: string; end: string };
  batchId: string;
  venueCustomizations?: IVenueCustomization[];
  // The Gate 1 revision this run was approved under; Gate 2 and the batch check carry it.
  venueApprovalRevision?: string;
}

export interface IvenueApproval {
  batchId: string;
  venueIds: string[];
  approver: string;
  // Absent on an approval recorded before run revisions (web-jam-back#1299).
  revision?: string | null;
}

// The four fields Gate 1 needs to tell this run from the weekend's history.
export interface IvenueApprovalRequest {
  venueIds: string[];
  activeVenueIds: string[];
  reapproveVenueIds: string[];
  expectedRevision: string | null;
}

export interface IdraftFingerprint { venueId: string; subject: string; fingerprint: string }

export interface IpitchPreview {
  venueId: string;
  venueName: string;
  subject: string;
  body: string;
}

export interface Isuggestion {
  sentiment?: 'positive' | 'negative' | 'needs-info';
  proposedBookingStatus?: 'booking' | 'not-booking' | 'booked';
  rationale?: string;
  model?: string;
  reviewed?: boolean;
}

// Stored outreach run reports index (web-jam-back#1084, D-52/D-53). Every
// record without `htmlContent` — the report itself is served publicly at
// `https://www.web-jam.com/outreach/report/<weekend>` and must never carry an
// auth header, since it opens on a device (a phone) with no admin session.
export interface IreportSummary {
  _id: string;
  weekend: string;
  title: string;
  candidatesCount: number;
  dispatchedCount: number;
  updated_at: string;
}

export interface IpendingReply {
  _id: string;
  venueId: string;
  templateUsed?: string;
  targetDates?: string;
  bookingPeriod?: string;
  targetWeekend?: { start: string; end: string };
  bookedDate?: string;
  sentAt?: string;
  status: 'sent' | 'replied' | 'declined' | 'booked' | 'no-response' | 'target-filled';
  messageId?: string;
  gmailThreadId?: string;
  repliedAt?: string;
  replySnippet?: string;
  suggestion?: Isuggestion;
  replyKind?: 'bounce';
  sentBy?: string;
  step?: number;
  nextTouchDue?: string;
}

export interface IplacePosition {
  lat: number;
  lng: number;
  displayName?: string;
}

export interface IcandidateRadius {
  lat: number;
  lng: number;
  radiusMiles: number;
}

export interface IweekendRange {
  start: string;
  end: string;
}

// The one written form of a weekend that the backend's lookups and previews read.
export function weekendRangeText(weekend: IweekendRange): string {
  return `${weekend.start} to ${weekend.end}`;
}

export interface IcalendarGig {
  _id?: string;
  id?: number;
  datetime?: string | Date | null;
  venue?: string;
  usState?: string;
  venueId?: string | { _id?: string; usState?: string };
}

export function toDateOnly(value: string): string {
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : value;
}

export function formatLocalYmd(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// A gig's `venue` is stored as HTML (often a link), so only its text is shown.
export function describeWeekendGig(gig: IcalendarGig): string {
  const venue = new DOMParser().parseFromString(gig.venue || '', 'text/html').body.textContent?.trim()
    || 'venue not named';
  if (!gig.datetime) return venue;
  const date = new Date(gig.datetime).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
  return `${date} at ${venue}`;
}

export function isValidYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  return parsed.getFullYear() === y && parsed.getMonth() === m - 1 && parsed.getDate() === d;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return formatLocalYmd(new Date(y, m - 1, d + days));
}

function resolveRefDate(dateStr?: string): { year: number; ymd: string } | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return { year: d.getFullYear(), ymd: formatLocalYmd(d) };
}

function resolveOutreachRef(reply: IpendingReply): { year: number; sentAtYmd?: string } {
  const sentRef = resolveRefDate(reply.sentAt);
  if (sentRef) return { year: sentRef.year, sentAtYmd: sentRef.ymd };
  const repliedRef = resolveRefDate(reply.repliedAt);
  if (repliedRef) return { year: repliedRef.year };
  return { year: new Date().getFullYear() };
}

function parseMonthDay(monthName: string, day: number, year: number): Date | null {
  const dt = new Date(`${monthName} ${day}, ${year} 00:00:00`);
  if (Number.isNaN(dt.getTime()) || dt.getDate() !== day) return null;
  return dt;
}

function buildCrossMonthRange(
  startMonth: string,
  startDay: number,
  endMonth: string,
  endDay: number,
  startYear: number,
  hasExplicitYear: boolean,
): IweekendRange | null {
  const startDate = parseMonthDay(startMonth, startDay, startYear);
  let endDate = parseMonthDay(endMonth, endDay, startYear);
  if (startDate && endDate && !hasExplicitYear && endDate < startDate) {
    endDate = parseMonthDay(endMonth, endDay, startYear + 1);
  }
  if (startDate && endDate && startDate <= endDate) {
    return { start: formatLocalYmd(startDate), end: formatLocalYmd(endDate) };
  }
  return null;
}

function buildSameMonthRange(
  monthName: string,
  startDay: number,
  endDay: number,
  year: number,
): IweekendRange | null {
  const startDate = parseMonthDay(monthName, startDay, year);
  const endDate = parseMonthDay(monthName, endDay, year);
  if (startDate && endDate && startDate <= endDate) {
    return { start: formatLocalYmd(startDate), end: formatLocalYmd(endDate) };
  }
  return null;
}

export function parseWeekendRange(
  value: string,
  fallbackYear: number = new Date().getFullYear(),
  refDateYmd?: string,
): IweekendRange | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoMatches = trimmed.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (isoMatches && isoMatches.length >= 2) {
    const [start, end] = isoMatches;
    return isValidYmd(start) && isValidYmd(end) && start <= end ? { start, end } : null;
  }
  if (isoMatches && isoMatches.length === 1) {
    const [start] = isoMatches;
    return isValidYmd(start) ? { start, end: addDaysYmd(start, 2) } : null;
  }

  const crossMonth = trimmed.match(
    /\b([A-Za-z]+)\s+(\d{1,2})\s*(?:to|[-–])\s*([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?\b/i,
  );
  if (crossMonth) {
    const explicitYear = crossMonth[5] ? parseInt(crossMonth[5], 10) : null;
    const startDay = parseInt(crossMonth[2], 10);
    const endDay = parseInt(crossMonth[4], 10);
    const range = buildCrossMonthRange(
      crossMonth[1],
      startDay,
      crossMonth[3],
      endDay,
      explicitYear ?? fallbackYear,
      Boolean(explicitYear),
    );
    // A year-less pitch targets a weekend on or after its sent date.
    if (!explicitYear && refDateYmd && (!range || range.end < refDateYmd)) {
      return buildCrossMonthRange(crossMonth[1], startDay, crossMonth[3], endDay, fallbackYear + 1, false);
    }
    return range;
  }

  const sameMonth = trimmed.match(/\b([A-Za-z]+)\s+(\d{1,2})\s*[-–]\s*(\d{1,2})(?:,?\s*(\d{4}))?\b/i);
  if (sameMonth) {
    const explicitYear = sameMonth[4] ? parseInt(sameMonth[4], 10) : null;
    const startDay = parseInt(sameMonth[2], 10);
    const endDay = parseInt(sameMonth[3], 10);
    const range = buildSameMonthRange(sameMonth[1], startDay, endDay, explicitYear ?? fallbackYear);
    if (!explicitYear && refDateYmd && (!range || range.end < refDateYmd)) {
      return buildSameMonthRange(sameMonth[1], startDay, endDay, fallbackYear + 1);
    }
    return range;
  }

  return null;
}

export function resolveInitialTargetWeekend(reply: IpendingReply): IweekendRange {
  if (reply.targetWeekend?.start && reply.targetWeekend.end) {
    return { start: toDateOnly(reply.targetWeekend.start), end: toDateOnly(reply.targetWeekend.end) };
  }
  if (!reply.targetDates) return { start: '', end: '' };
  const { year, sentAtYmd } = resolveOutreachRef(reply);
  return parseWeekendRange(reply.targetDates, year, sentAtYmd) ?? { start: '', end: '' };
}

export function resolveOutreachWeekendRange(reply: IpendingReply): IweekendRange | null {
  if (reply.targetWeekend?.start && reply.targetWeekend.end) {
    const start = toDateOnly(reply.targetWeekend.start);
    const end = toDateOnly(reply.targetWeekend.end);
    return isValidYmd(start) && isValidYmd(end) && start <= end ? { start, end } : null;
  }
  if (!reply.targetDates) return null;
  const { year, sentAtYmd } = resolveOutreachRef(reply);
  return parseWeekendRange(reply.targetDates, year, sentAtYmd);
}

export function resolveBookedRecordRange(record: IpendingReply): IweekendRange | null {
  const fromWeekend = resolveOutreachWeekendRange(record);
  if (fromWeekend) return fromWeekend;
  if (!record.bookedDate) return null;
  const dateOnly = toDateOnly(record.bookedDate.trim());
  if (isValidYmd(dateOnly)) return { start: dateOnly, end: dateOnly };
  const parsed = new Date(record.bookedDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const ymd = formatLocalYmd(parsed);
  return isValidYmd(ymd) ? { start: ymd, end: ymd } : null;
}

export function resolveReportWeekendRange(report: IreportSummary): IweekendRange | null {
  const updatedRef = resolveRefDate(report.updated_at);
  return parseWeekendRange(report.weekend, updatedRef?.year ?? new Date().getFullYear());
}

export function getReplyTargetWeekendKey(r: IpendingReply): string {
  if (r.targetDates) return r.targetDates;
  if (r.targetWeekend?.start && r.targetWeekend.end) {
    return `${toDateOnly(r.targetWeekend.start)} to ${toDateOnly(r.targetWeekend.end)}`;
  }
  return '';
}

export function resolveGigDateYmd(
  gig: IcalendarGig,
  venuesMap?: Record<string, { usState?: string }>,
): string | null {
  if (!gig || !gig.datetime) return null;
  if (typeof gig.datetime === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(gig.datetime.trim())) {
    const trimmed = gig.datetime.trim();
    return isValidYmd(trimmed) ? trimmed : null;
  }
  const dt = gig.datetime instanceof Date ? gig.datetime : new Date(gig.datetime);
  if (Number.isNaN(dt.getTime())) return null;
  const venueUsState = typeof gig.venueId === 'object' && gig.venueId
    ? (gig.venueId.usState || (gig.venueId._id ? venuesMap?.[gig.venueId._id]?.usState : undefined))
    : (gig.venueId ? venuesMap?.[gig.venueId]?.usState : undefined);
  return formatVenueDateYMD(dt, gig.usState, venueUsState);
}

// The lookup's booked gigs plus any calendar gig on those days. The backend
// ends the weekend at midnight UTC as its last day begins, so it leaves out a
// gig later that day (JaMmusic#1478).
export function mergeWeekendGigs(
  fromLookup: IcalendarGig[],
  calendar: IcalendarGig[],
  range: IweekendRange,
  venuesMap?: Record<string, { usState?: string }>,
): IcalendarGig[] {
  const keyOf = (gig: IcalendarGig) => String(gig._id ?? gig.id ?? `${String(gig.datetime)}|${gig.venue}`);
  const listed = new Set(fromLookup.map((gig) => keyOf(gig)));
  const missed = calendar.filter((gig) => {
    const ymd = resolveGigDateYmd(gig, venuesMap);
    return ymd !== null && ymd >= range.start && ymd <= range.end && !listed.has(keyOf(gig));
  });
  return [...fromLookup, ...missed]
    .sort((a, b) => new Date(a.datetime ?? 0).getTime() - new Date(b.datetime ?? 0).getTime());
}

export function rangesOverlap(a: IweekendRange, b: IweekendRange): boolean {
  return a.start <= b.end && b.start <= a.end;
}

// Formatting a date in a venue's timezone is slow, and every pitch is checked against every gig,
// so the dates are worked out once per calendar instead of once per pitch.
export function resolveCalendarDates(
  gigs: IcalendarGig[],
  venuesMap?: Record<string, { usState?: string }>,
): string[] {
  return gigs.map((gig) => resolveGigDateYmd(gig, venuesMap)).filter((ymd): ymd is string => ymd !== null);
}

export function isWeekendBooked(
  range: IweekendRange,
  calendarDates: string[],
  bookedRecords: IpendingReply[],
): boolean {
  if (calendarDates.some((ymd) => ymd >= range.start && ymd <= range.end)) return true;

  return bookedRecords.some((record) => {
    if (record.status !== 'booked') return false;
    const bookedRange = resolveBookedRecordRange(record);
    return bookedRange !== null && rangesOverlap(range, bookedRange);
  });
}

export function isWeekendActive(
  range: IweekendRange | null,
  calendarDates: string[],
  bookedRecords: IpendingReply[],
  options?: { today?: string },
): boolean {
  if (!range) return true;
  const today = options?.today ?? formatLocalYmd(new Date());
  if (range.end < today) return false;
  return !isWeekendBooked(range, calendarDates, bookedRecords);
}

export const DEFAULT_RADIUS_MILES = 25;
export const MIN_RADIUS_MILES = 5;
export const MAX_RADIUS_MILES = 100;

export function clampRadiusMiles(value: string | number): number {
  if (typeof value === 'string' && !value.trim()) return DEFAULT_RADIUS_MILES;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return DEFAULT_RADIUS_MILES;
  return Math.min(MAX_RADIUS_MILES, Math.max(MIN_RADIUS_MILES, num));
}

const outreachUrl = `${process.env.BackendUrl}/outreach`;
const venueUrl = `${process.env.BackendUrl}/venue`;

function headers(token: string, json = false): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

async function discoverPlace(token: string, q: string): Promise<IplacePosition | null> {
  const trimmed = q.trim();
  if (!trimmed) return null;
  const res = await customFetch(`${venueUrl}/discover/place?q=${encodeURIComponent(trimmed)}`, {
    headers: headers(token),
  });
  if (!res.ok) throw await responseError(res);
  const data = await res.json() as Partial<IplacePosition> | null;
  if (!data || typeof data.lat !== 'number' || typeof data.lng !== 'number'
    || !Number.isFinite(data.lat) || !Number.isFinite(data.lng)) {
    return null;
  }
  return {
    lat: data.lat,
    lng: data.lng,
    ...(typeof data.displayName === 'string' && data.displayName ? { displayName: data.displayName } : {}),
  };
}

export interface IcandidateLookup {
  candidates: Icandidate[];
  weekendGigs: IcalendarGig[];
}

// The backend answers `{ candidates, weekendGigs }` when `targetDates` names a
// weekend, and a plain array when it does not.
async function getCandidates(
  token: string,
  targetDates?: string,
  radius?: IcandidateRadius,
): Promise<IcandidateLookup> {
  const qs = [];
  if (targetDates) qs.push(`targetDates=${encodeURIComponent(targetDates)}`);
  if (
    radius
    && Number.isFinite(radius.lat)
    && Number.isFinite(radius.lng)
    && Number.isFinite(radius.radiusMiles)
    && radius.radiusMiles > 0
  ) {
    qs.push(`lat=${encodeURIComponent(String(radius.lat))}`);
    qs.push(`lng=${encodeURIComponent(String(radius.lng))}`);
    qs.push(`radiusMiles=${encodeURIComponent(String(radius.radiusMiles))}`);
  }
  const query = qs.length > 0 ? `?${qs.join('&')}` : '';
  const res = await customFetch(`${outreachUrl}/candidates${query}`, { headers: headers(token) });
  if (!res.ok) throw await responseError(res);
  const body = await res.json() as Icandidate[] | IcandidateLookup;
  if (Array.isArray(body)) return { candidates: body, weekendGigs: [] };
  return { candidates: body.candidates, weekendGigs: body.weekendGigs ?? [] };
}

// Another approval was recorded, or a venue dropped out, since this screen read them.
export class OutreachConflictError extends Error {}

// The emails or the batch check were refused, so no send call was made.
export class NotDispatchedError extends Error {}

async function responseError(res: Response): Promise<Error> {
  const ErrorType = res.status === 409 ? OutreachConflictError : Error;
  const fallback = `${res.status} ${res.statusText}`.trim();
  const text = await res.text().catch(() => '');
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string' && body.message.trim()) {
      return new ErrorType(body.message);
    }
  } catch { /* Plain-text refusals are also shown verbatim. */ }
  return new ErrorType(text.trim() || fallback);
}

async function postOutreach<T>(token: string, path: string, payload: unknown): Promise<T> {
  const res = await customFetch(`${outreachUrl}/${path}`, {
    method: 'POST', headers: headers(token, true), body: JSON.stringify(payload),
  });
  if (!res.ok) throw await responseError(res);
  return await res.json() as T;
}

async function sendBatch(token: string, payload: { dispatchId: string }): Promise<IdispatchChunk> {
  return postOutreach<IdispatchChunk>(token, 'batch', payload);
}

async function getVenueApproval(token: string, batchId: string): Promise<IvenueApproval | null> {
  const res = await customFetch(`${outreachUrl}/approval/gate1/${encodeURIComponent(batchId)}`, { headers: headers(token) });
  if (res.status === 404) return null;
  if (!res.ok) throw await responseError(res);
  const data = await res.json() as IvenueApproval;
  if (!data || !Array.isArray(data.venueIds) || data.venueIds.some(id => typeof id !== 'string')
    || (data.revision && typeof data.revision !== 'string')) {
    throw new Error('Could not read the stored venue approval. No approval was replaced.');
  }
  return data;
}

// The stored venues are the weekend's history, so the whole history is sent back with this run
// named inside it. Only a venue in this run that was already pitched is renewed: a stored venue
// that replied, declined or filled the weekend is in neither list.
export function venueApprovalRequest(selected: Icandidate[], stored: IvenueApproval | null): IvenueApprovalRequest {
  const run = selected.map(venue => venue._id);
  const history = new Set(stored?.venueIds);
  return {
    venueIds: [...new Set([...history, ...run])],
    activeVenueIds: run,
    reapproveVenueIds: selected.filter(venue => venue.lastPitchDate && history.has(venue._id)).map(venue => venue._id),
    expectedRevision: stored?.revision || null,
  };
}

async function approveVenues(token: string, batch: IbatchPayload, request: IvenueApprovalRequest): Promise<string> {
  const { batchId, targetWeekend } = batch;
  const approval = await postOutreach<IvenueApproval>(token, 'approval/gate1', {
    batchId, targetWeekend, ...request, approver: 'Josh',
  });
  if (!approval || typeof approval.revision !== 'string' || !approval.revision) {
    throw new Error('The venue approval came back without a revision. Nothing can be sent.');
  }
  return approval.revision;
}

async function approveDrafts(token: string, batch: IbatchPayload, draftFingerprints: IdraftFingerprint[]): Promise<unknown> {
  return postOutreach(token, 'approval/gate2', { ...batch, approver: 'Josh', draftFingerprints });
}

async function preflightBatch(token: string, batch: IbatchPayload): Promise<{ dispatchId: string; venueCount: number }> {
  const result = await postOutreach<{ dispatchId: string; venueCount: number }>(token, 'batch/preflight', batch);
  if (!result || typeof result.dispatchId !== 'string' || !result.dispatchId.trim() || result.venueCount !== batch.venueIds.length) {
    throw new Error('The batch check returned no valid dispatch. Nothing was sent.');
  }
  return result;
}

export function hasCompletePreviews(venueIds: string[], previews: IpitchPreview[]): boolean {
  return venueIds.length > 0 && previews.length === venueIds.length
    && previews.every(p => p && typeof p.venueId === 'string')
    && new Set(previews.map(p => p.venueId)).size === venueIds.length
    && venueIds.every(id => previews.some(p => p.venueId === id && typeof p.subject === 'string'
      && p.subject.trim() && typeof p.body === 'string' && p.body.trim()));
}

export async function fingerprintDraft(preview: IpitchPreview): Promise<IdraftFingerprint> {
  // Matches the server's computeDraftFingerprint({ subject, body }) exactly.
  const content = `${preview.subject.trim()}\n\n${preview.body.trim()}`;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  const fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  return { venueId: preview.venueId, subject: preview.subject, fingerprint };
}

// The weekend decides which earlier pitches count; targetDates is the wording in the email.
async function getPreview(
  token: string,
  batch: Pick<IbatchPayload, 'venueIds' | 'targetDates' | 'targetWeekend' | 'bookingPeriod'>,
  customizations?: { customIntro?: string; customBody?: string },
): Promise<IpitchPreview[]> {
  const { venueIds, targetDates, targetWeekend, bookingPeriod } = batch;
  const qs = [
    `venueIds=${venueIds.map(id => encodeURIComponent(id)).join(',')}`,
    `targetDates=${encodeURIComponent(targetDates)}`,
    `targetWeekend=${encodeURIComponent(weekendRangeText(targetWeekend))}`,
  ];
  if (bookingPeriod) qs.push(`bookingPeriod=${encodeURIComponent(bookingPeriod)}`);
  if (customizations?.customIntro && customizations.customIntro.trim()) {
    qs.push(`customIntro=${encodeURIComponent(customizations.customIntro)}`);
  }
  if (customizations?.customBody && customizations.customBody.trim()) {
    qs.push(`customBody=${encodeURIComponent(customizations.customBody)}`);
  }
  const res = await customFetch(`${outreachUrl}/preview?${qs.join('&')}`, { headers: headers(token) });
  if (!res.ok) throw await responseError(res);
  const data: unknown = await res.json();
  if (!Array.isArray(data) || !hasCompletePreviews(venueIds, data as IpitchPreview[])) {
    throw new Error('A complete email preview is required for every selected venue. Nothing can be sent.');
  }
  return data as IpitchPreview[];
}

// Any failure up to the dispatch id leaves nothing sent, so the batch can be reviewed again.
async function approveReviewedEmails(token: string, batch: IbatchPayload, previews: IpitchPreview[]): Promise<string> {
  const fingerprints = await Promise.all(previews.map(preview => fingerprintDraft(preview)));
  try {
    await outreachApi.approveDrafts(token, batch, fingerprints);
    return (await outreachApi.preflightBatch(token, batch)).dispatchId;
  } catch (e) {
    throw new NotDispatchedError((e as Error).message);
  }
}

export async function dispatchApprovedBatch(
  token: string, batch: IbatchPayload, previews: IpitchPreview[], onProgress: (result: IbatchResult) => void,
): Promise<IbatchResult> {
  if (!hasCompletePreviews(batch.venueIds, previews)) throw new Error('Every email must be previewed before approval.');
  const dispatchId = await approveReviewedEmails(token, batch, previews);
  let remaining = batch.venueIds.length;
  const total: IbatchResult = { requested: remaining, sent: 0, skipped: [], records: [], remaining };
  while (remaining > 0) {
    // Only a checked dispatch id chooses venues on this path. Never retry a failed call.
    // eslint-disable-next-line no-await-in-loop
    const chunk = await outreachApi.sendBatch(token, { dispatchId });
    if (!chunk || !Number.isSafeInteger(chunk.sent) || chunk.sent < 0 || !Number.isSafeInteger(chunk.remaining)
      || chunk.remaining < 0 || chunk.remaining > remaining || !Array.isArray(chunk.skipped) || !Array.isArray(chunk.records)
      || chunk.skipped.some(item => !item || typeof item.venueId !== 'string'
        || typeof item.venueName !== 'string' || typeof item.reason !== 'string')
      || chunk.sent + chunk.skipped.length > remaining) {
      throw new Error('The send returned an invalid result. Dispatch stopped; check the outreach records before retrying.');
    }
    total.sent += chunk.sent;
    total.skipped.push(...chunk.skipped);
    total.records.push(...chunk.records);
    total.remaining = chunk.remaining;
    onProgress({ ...total, skipped: [...total.skipped], records: [...total.records] });
    if (chunk.stopped) throw new Error(`Dispatch paused: ${chunk.stopped.venueName}: ${chunk.stopped.reason}`);
    if (chunk.remaining >= remaining) throw new Error('Dispatch made no progress. Check the outreach records before retrying.');
    remaining = chunk.remaining;
  }
  return total;
}

async function getPendingReplies(token: string): Promise<IpendingReply[]> {
  const res = await customFetch(`${outreachUrl}/replies/pending`, { headers: headers(token) });
  if (!res.ok) throw await responseError(res);
  return await res.json() as IpendingReply[];
}

async function applySuggestion(
  token: string,
  id: string,
  payload: { bookingStatus?: string; dismiss?: boolean; reopen?: boolean },
): Promise<unknown> {
  const res = await customFetch(`${outreachUrl}/${id}/apply-suggestion`, {
    method: 'POST', headers: headers(token, true), body: JSON.stringify(payload),
  });
  if (!res.ok) throw await responseError(res);
  return await res.json();
}

async function recordOutcome(
  token: string,
  id: string,
  payload: {
    status: 'interested' | 'not-interested' | 'booked' | 'target-filled';
    bookedDate?: string;
    targetWeekend?: { start: string; end: string };
  },
): Promise<unknown> {
  const res = await customFetch(`${outreachUrl}/${id}/outcome`, {
    method: 'POST', headers: headers(token, true), body: JSON.stringify(payload),
  });
  if (!res.ok) throw await responseError(res);
  return await res.json();
}

async function listOutreach(
  token: string,
  query?: { venueId?: string; status?: string },
): Promise<IpendingReply[]> {
  const qs = [];
  if (query?.venueId) qs.push(`venueId=${encodeURIComponent(query.venueId)}`);
  if (query?.status) qs.push(`status=${encodeURIComponent(query.status)}`);
  const qStr = qs.length > 0 ? `?${qs.join('&')}` : '';
  const res = await customFetch(`${outreachUrl}${qStr}`, { headers: headers(token) });
  if (!res.ok) throw await responseError(res);
  return await res.json() as IpendingReply[];
}

async function deleteOutreach(token: string, id: string): Promise<void> {
  const res = await customFetch(`${outreachUrl}/${id}`, { method: 'DELETE', headers: headers(token) });
  if (!res.ok) throw await responseError(res);
}

// GET /outreach/report — administrator-only index of stored run reports
// (web-jam-back#1084, D-52/D-53). Reading the index requires the admin
// token; the report pages themselves are public and are linked directly
// by the caller, never fetched through this helper.
async function getReportIndex(token: string): Promise<IreportSummary[]> {
  const res = await customFetch(`${outreachUrl}/report`, { headers: headers(token) });
  if (!res.ok) throw await responseError(res);
  return await res.json() as IreportSummary[];
}

const outreachApi = {
  discoverPlace,
  getCandidates,
  sendBatch,
  getVenueApproval,
  approveVenues,
  approveDrafts,
  preflightBatch,
  getPreview,
  getAllowedAdminRoles,
  getPendingReplies,
  applySuggestion,
  deleteOutreach,
  recordOutcome,
  listOutreach,
  getReportIndex,
};

export default outreachApi;
