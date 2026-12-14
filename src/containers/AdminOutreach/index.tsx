import {
  useCallback, useContext, useEffect, useMemo, useState, useRef,
} from 'react';
import {
  Box, Typography, TextField, Button, Checkbox, FormControlLabel,
  Divider, Card, CardContent, Chip, Select, MenuItem, Switch,
  FormControl, InputLabel, CircularProgress, Grid, Paper,
  InputAdornment, Accordion, AccordionSummary, AccordionDetails,
  Dialog, DialogTitle, DialogContent, DialogActions, Alert, IconButton,
} from '@mui/material';
import {
  Check, Undo, Warning, Info, ThumbUp, ThumbDown, Search,
  Event, Close, CheckCircle, Block, DateRange, ArrowForward,
  Star, History, Mail, Phone, LocationOn, LocalActivity,
  PlaylistAdd, AssignmentTurnedIn, ExitToApp, Description, OpenInNew,
} from '@mui/icons-material';
import { LocalizationProvider, DatePicker } from '@mui/x-date-pickers';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AuthContext } from 'src/providers/Auth.provider';
import { customFetch } from 'src/lib/fetch.utils';
import adminVenuesUtils, { type Ivenue } from 'src/containers/AdminVenues/admin-venues.utils';
import outreachUtils, {
  type Icandidate, type IbatchResult, type IpitchPreview, type IpendingReply, type IreportSummary,
  type IbatchPayload, type IvenueApproval, type IVenueCustomization, type IcandidateRadius,
  type IcalendarGig, dispatchApprovedBatch, hasCompletePreviews, clampRadiusMiles,
  DEFAULT_RADIUS_MILES, MIN_RADIUS_MILES, MAX_RADIUS_MILES, formatLocalYmd,
  resolveInitialTargetWeekend, resolveOutreachWeekendRange, resolveReportWeekendRange,
  getReplyTargetWeekendKey, isWeekendActive, describeWeekendGig, mergeWeekendGigs,
  resolveGigDateYmd, resolveCalendarDates, venueApprovalRequest, weekendRangeText, OutreachConflictError, NotDispatchedError,
} from './outreach.utils';
import { OutreachDialog } from './OutreachDialog';

export { toDateOnly, resolveInitialTargetWeekend, getReplyTargetWeekendKey } from './outreach.utils';

// Touch timeline interface
export interface Itouch {
  date: string;
  type: 'visit' | 'form' | 'card' | 'call' | 'email' | 'gig' | 'other' | 'outcome' | 'replied';
  note?: string;
  templateType?: string;
  targetWeekend?: { start: string; end: string };
  outcome?: 'interested' | 'not-interested' | 'booked' | 'target-filled' | 'replied';
  bookedDate?: string;
  outreachId?: string;
  actor?: string;
}

function deriveSeason(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const month = date.getMonth();
  const year = date.getFullYear();
  let season = '';
  if (month === 11 || month === 0 || month === 1) season = 'winter';
  else if (month >= 2 && month <= 4) season = 'spring';
  else if (month >= 5 && month <= 7) season = 'summer';
  else season = 'fall';
  return `${season} ${year}`;
}

function deriveDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  
  const endDate = new Date(date);
  endDate.setDate(date.getDate() + 2);
  
  const startMonth = date.toLocaleDateString('en-US', { month: 'short' });
  const startDay = date.getDate();
  const endMonth = endDate.toLocaleDateString('en-US', { month: 'short' });
  const endDay = endDate.getDate();
  
  if (startMonth === endMonth) {
    return `${startMonth} ${startDay}-${endDay}`;
  }
  return `${startMonth} ${startDay} to ${endMonth} ${endDay}`;
}

// A target weekend runs from the picked start date through two days later.
function weekendEndDate(start: string): string {
  const end = new Date(`${start}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 2);
  return end.toISOString().slice(0, 10);
}

function candidateLabel(c: Icandidate): string {
  const city = c.city ? ` (${c.city})` : '';
  const type = c.venueType ? ` — ${c.venueType}` : '';
  return `${c.name}${city}${type}`;
}

export function AdminOutreach() {
  const { auth } = useContext(AuthContext);
  const allowed = outreachUtils.getAllowedAdminRoles();
  const isAuthorized = auth.isAuthenticated && allowed.indexOf(auth.user.userType) !== -1;

  // Search and global state
  const [search, setSearch] = useState('');
  const [allVenues, setAllVenues] = useState<Ivenue[]>([]);
  const [outreachRecords, setOutreachRecords] = useState<IpendingReply[]>([]);
  const [pendingReplies, setPendingReplies] = useState<IpendingReply[]>([]);
  const [venuesMap, setVenuesMap] = useState<Record<string, Ivenue>>({});
  const [globalLoading, setGlobalLoading] = useState(false);
  const [error, setError] = useState('');
  const [repliesError, setRepliesError] = useState('');

  // Stored run reports index (web-jam-back#1084, D-52/D-53).
  const [reports, setReports] = useState<IreportSummary[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState('');

  // UI expand and detail states
  const [expandedVenueId, setExpandedVenueId] = useState<string | null>(null);
  const [recordNote, setRecordNote] = useState<Record<string, string>>({});
  const [confirmDncId, setConfirmDncId] = useState<{ recordId: string; venueId: string } | null>(null);
  const [bookingDateId, setBookingDateId] = useState<{ recordId: string; venueId: string } | null>(null);
  const [gigDateStr, setGigDateStr] = useState<string>('');
  const [targetFilledDialog, setTargetFilledDialog] = useState<{
    recordId: string;
    venueId: string;
    storedWeekend?: { start: string; end: string };
  } | null>(null);
  const [targetFilledStart, setTargetFilledStart] = useState<string>('');
  const [targetFilledEnd, setTargetFilledEnd] = useState<string>('');

  // Awaiting reply weekend filter and pagination state
  const [selectedWeekendFilter, setSelectedWeekendFilter] = useState<string>('all');
  const [showBookedAndPast, setShowBookedAndPast] = useState(false);
  const [awaitingPage, setAwaitingPage] = useState(0);
  const [awaitingRowsPerPage, setAwaitingRowsPerPage] = useState(10);

  // Batch composition state
  const [structuredDate, setStructuredDate] = useState('');
  const [targetDates, setTargetDates] = useState('');
  const [bookingPeriod, setBookingPeriod] = useState('');
  const [nearPlace, setNearPlace] = useState('');
  const [radiusInput, setRadiusInput] = useState(String(DEFAULT_RADIUS_MILES));
  const [nearLocation, setNearLocation] = useState<{
    query: string;
    lat: number;
    lng: number;
    displayName?: string;
  } | null>(null);
  const [appliedNearFilter, setAppliedNearFilter] = useState<{
    radiusMiles: number;
    placeLabel: string;
  } | null>(null);
  const [nearUnavailable, setNearUnavailable] = useState('');
  const [candidates, setCandidates] = useState<Icandidate[]>([]);
  // What the last lookup answered for the picked weekend; null until one has.
  const [lookupGigs, setLookupGigs] = useState<IcalendarGig[] | null>(null);
  // Changing the weekend makes an unanswered lookup's answer out of date.
  const lookupVersion = useRef(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<IbatchResult | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [previews, setPreviews] = useState<IpitchPreview[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [reviewBatch, setReviewBatch] = useState<IbatchPayload | null>(null);
  const [reviewVenues, setReviewVenues] = useState<Icandidate[]>([]);
  const [storedApproval, setStoredApproval] = useState<IvenueApproval | null>(null);
  const [needsVenueConfirmation, setNeedsVenueConfirmation] = useState(false);
  const [sendAttempted, setSendAttempted] = useState(false);
  const [dispatchComplete, setDispatchComplete] = useState(false);
  const reviewVersion = useRef(0);
  const sendInFlight = useRef(false);
  const [existingGigs, setExistingGigs] = useState<IcalendarGig[]>([]);
  const calendarDates = useMemo(() => resolveCalendarDates(existingGigs, venuesMap), [existingGigs, venuesMap]);
  // False until the calendar has loaded once; an empty list before then means unknown.
  const [calendarLoaded, setCalendarLoaded] = useState(false);
  // True when the last lookup filtered and selected venues without the calendar.
  // A calendar that arrives later does not redo that, so the error stays.
  const [lookupLackedCalendar, setLookupLackedCalendar] = useState(false);

  // Sentiment colors configuration
  const sentimentColors: Record<string, { label: string; color: 'success' | 'error' | 'primary' | 'default' }> = {
    positive: { label: 'Positive Reply', color: 'success' },
    negative: { label: 'Negative Reply', color: 'error' },
    'needs-info': { label: 'Needs Info', color: 'primary' },
  };

  // Local suggestion edits (mirrors legacy support)
  const [localEdits, setLocalEdits] = useState<Record<string, { bookingStatus?: string }>>({});

  // Blocked venue-weekends (target-filled and booked records, D-57/D-62)
  const [filledRecords, setFilledRecords] = useState<IpendingReply[]>([]);

  const loadAllData = useCallback(async () => {
    setGlobalLoading(true);
    setError('');
    setRepliesError('');
    try {
      const [repliesData, venuesList, bookedData, targetFilledData, sentData] = await Promise.all([
        outreachUtils.getPendingReplies(auth.token),
        adminVenuesUtils.listVenues(auth.token),
        outreachUtils.listOutreach(auth.token, { status: 'booked' }),
        outreachUtils.listOutreach(auth.token, { status: 'target-filled' }),
        outreachUtils.listOutreach(auth.token, { status: 'sent' }),
      ]);
      setPendingReplies(repliesData);
      const seenIds = new Set<string>();
      const mergedOutreach: IpendingReply[] = [];
      for (const r of [...repliesData, ...sentData]) {
        if (seenIds.has(r._id)) continue;
        seenIds.add(r._id);
        mergedOutreach.push(r);
      }
      setOutreachRecords(mergedOutreach);
      setAllVenues(venuesList);
      setFilledRecords([...bookedData, ...targetFilledData]);
      
      const map: Record<string, Ivenue> = {};
      venuesList.forEach((v) => { map[v._id] = v; });
      setVenuesMap(map);
    } catch (e) {
      const msg = (e as { message?: string }).message || 'Failed to load outreach workspace data';
      setError(msg);
      setRepliesError(msg);
    } finally {
      setGlobalLoading(false);
    }
  }, [auth.token]);

  const loadGigs = useCallback(async (): Promise<IcalendarGig[] | null> => {
    try {
      const res = await customFetch(`${process.env.BackendUrl}/gig?artist=jammusic`, {
        headers: { Authorization: `Bearer ${auth.token}` },
      });
      if (!res.ok) return null;
      const data = await res.json() as IcalendarGig[];
      setExistingGigs(data);
      setCalendarLoaded(true);
      return data;
    } catch (err) {
      console.error('Failed to load gigs:', err);
      return null;
    }
  }, [auth.token]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError('');
    try {
      const data = await outreachUtils.getReportIndex(auth.token);
      setReports(data);
    } catch (e) {
      setReportsError((e as { message?: string }).message || 'Failed to load stored reports');
    } finally {
      setReportsLoading(false);
    }
  }, [auth.token]);

  useEffect(() => {
    if (isAuthorized) {
      void loadAllData();
      void loadGigs();
      void loadReports();
    }
  }, [isAuthorized, loadAllData, loadGigs, loadReports]);

  // Check if venue has conflicting booked gig on the target weekend or +/- 2 months
  const checkWeekendGigs = (venueName: string, dateStr: string, gigs = existingGigs) => {
    if (!dateStr || !venueName || gigs.length === 0) return [];
    const targetDate = new Date(`${dateStr}T00:00:00`);
    const startWindow = new Date(targetDate);
    startWindow.setMonth(startWindow.getMonth() - 2);
    const endWindow = new Date(targetDate);
    endWindow.setMonth(endWindow.getMonth() + 2);

    const lowercaseName = venueName.toLowerCase().trim();
    return gigs.filter((g) => {
      if (!g.datetime || !g.venue) return false;
      const gigDate = new Date(g.datetime);
      if (gigDate < startWindow || gigDate > endWindow) return false;
      const gigVenueLower = g.venue.toLowerCase();
      return gigVenueLower.includes(lowercaseName) || lowercaseName.includes(gigVenueLower);
    });
  };

  const handleStatusChange = (replyId: string, val: string) => {
    setLocalEdits((prev) => ({
      ...prev,
      [replyId]: { ...prev[replyId], bookingStatus: val },
    }));
  };

  const handleApplySuggestion = async (replyId: string) => {
    setError('');
    setRepliesError('');
    try {
      const edits = localEdits[replyId] || {};
      await outreachUtils.applySuggestion(auth.token, replyId, {
        bookingStatus: edits.bookingStatus,
      });
      await loadAllData();
    } catch (e) {
      const msg = (e as { message?: string }).message || 'Failed to apply suggestion';
      setError(msg);
      setRepliesError(msg);
    }
  };

  const handleReopen = async (replyId: string) => {
    setError('');
    setRepliesError('');
    try {
      await outreachUtils.applySuggestion(auth.token, replyId, { reopen: true });
      await loadAllData();
    } catch (e) {
      const msg = (e as { message?: string }).message || 'Failed to reopen outreach';
      setError(msg);
      setRepliesError(msg);
    }
  };

  const handleDismiss = async (replyId: string) => {
    setError('');
    setRepliesError('');
    try {
      await outreachUtils.applySuggestion(auth.token, replyId, { dismiss: true });
      await loadAllData();
    } catch (e) {
      const msg = (e as { message?: string }).message || 'Failed to dismiss suggestion';
      setError(msg);
      setRepliesError(msg);
    }
  };

  // One-tap outcome triggers
  const recordOutcome = async (
    recordId: string,
    status: 'interested' | 'not-interested' | 'booked' | 'target-filled',
    bookedDate?: string,
    targetWeekend?: { start: string; end: string },
  ) => {
    setError('');
    try {
      await outreachUtils.recordOutcome(auth.token, recordId, {
        status,
        bookedDate: bookedDate || undefined,
        targetWeekend: targetWeekend || undefined,
      });
      setRecordNote((prev) => ({ ...prev, [recordId]: '' }));
      await loadAllData();
    } catch (e) {
      setError((e as { message?: string }).message || 'Failed to record outreach outcome');
    }
  };

  const handleRecordInterested = (recordId: string) => {
    void recordOutcome(recordId, 'interested');
  };

  const handleRecordNotInterested = (recordId: string, venueId: string) => {
    setConfirmDncId({ recordId, venueId });
  };

  const handleRecordTargetFilled = (reply: IpendingReply) => {
    const initialWeekend = resolveInitialTargetWeekend(reply);
    setTargetFilledStart(initialWeekend.start);
    setTargetFilledEnd(initialWeekend.end);
    // A record that already has a weekend is locked to it: the backend refuses a different one.
    const storedWeekend = reply.targetWeekend?.start && reply.targetWeekend.end
      ? { start: reply.targetWeekend.start, end: reply.targetWeekend.end }
      : undefined;
    setTargetFilledDialog({ recordId: reply._id, venueId: reply.venueId, storedWeekend });
  };

  const confirmTargetFilled = () => {
    if (targetFilledDialog && targetFilledStart && targetFilledEnd) {
      void recordOutcome(
        targetFilledDialog.recordId,
        'target-filled',
        undefined,
        targetFilledDialog.storedWeekend || { start: targetFilledStart, end: targetFilledEnd },
      );
      setTargetFilledDialog(null);
    }
  };

  const handleRecordBooked = (recordId: string, venueId: string) => {
    setGigDateStr('');
    setBookingDateId({ recordId, venueId });
  };

  const confirmDnc = () => {
    if (confirmDncId) {
      void recordOutcome(confirmDncId.recordId, 'not-interested');
      setConfirmDncId(null);
    }
  };

  const confirmBooking = () => {
    if (bookingDateId && gigDateStr) {
      void recordOutcome(bookingDateId.recordId, 'booked', gigDateStr);
      setBookingDateId(null);
    }
  };

  const resolveNearFilter = async (
    trimmedPlace: string,
    effectiveRadius: number,
  ): Promise<{ radius: IcandidateRadius; placeLabel: string } | undefined> => {
    if (!trimmedPlace) return undefined;
    if (nearLocation && nearLocation.query === trimmedPlace) {
      return {
        radius: { lat: nearLocation.lat, lng: nearLocation.lng, radiusMiles: effectiveRadius },
        placeLabel: nearLocation.displayName || nearLocation.query,
      };
    }
    try {
      const found = await outreachUtils.discoverPlace(auth.token, trimmedPlace);
      if (found) {
        setNearLocation({ query: trimmedPlace, ...found });
        return {
          radius: { lat: found.lat, lng: found.lng, radiusMiles: effectiveRadius },
          placeLabel: found.displayName || trimmedPlace,
        };
      }
      setNearLocation(null);
      setNearUnavailable(
        `Near filter is unavailable: could not find "${trimmedPlace}". Showing unfiltered venues.`,
      );
      return undefined;
    } catch (placeErr) {
      setNearLocation(null);
      const reason = (placeErr as { message?: string }).message || 'place lookup failed';
      setNearUnavailable(`Near filter is unavailable (${reason}). Showing unfiltered venues.`);
      return undefined;
    }
  };

  // Batch Outreach candidates
  const clearLookup = () => {
    lookupVersion.current += 1;
    setCandidates([]);
    setLookupGigs(null);
    setSelected(new Set());
    setAppliedNearFilter(null);
    setBatchLoading(false);
  };

  const loadCandidates = async () => {
    if (!structuredDate.trim()) { setError('Select a weekend date first'); return; }
    if (!targetDates.trim()) { setError('Enter target dates first'); return; }
    setBatchLoading(true);
    setError('');
    setResult(null);
    setNearUnavailable('');
    setLookupGigs(null);
    lookupVersion.current += 1;
    const version = lookupVersion.current;
    try {
      const trimmedPlace = nearPlace.trim();
      let resolvedNear: { radius: IcandidateRadius; placeLabel: string } | undefined;
      if (trimmedPlace) {
        const effectiveRadius = clampRadiusMiles(radiusInput);
        setRadiusInput(String(effectiveRadius));
        resolvedNear = await resolveNearFilter(trimmedPlace, effectiveRadius);
      }
      // The last-day warning needs the calendar, so a failed load is tried again.
      const loaded = calendarLoaded ? existingGigs : await loadGigs();
      const calendar = loaded ?? [];
      // The backend needs dates with years; the display text stays for the emails.
      const weekendRange = weekendRangeText({ start: structuredDate, end: weekendEndDate(structuredDate) });
      const data = resolvedNear
        ? await outreachUtils.getCandidates(auth.token, weekendRange, resolvedNear.radius)
        : await outreachUtils.getCandidates(auth.token, weekendRange);
      if (lookupVersion.current !== version) return;
      // Filter candidates using our gig overlap rules before offering them to Josh
      const availableCandidates = data.candidates.filter((cand) => {
        const conflicts = checkWeekendGigs(cand.name, structuredDate, calendar);
        // Calendar days, so a gig at any hour of the last day counts.
        const exactMatch = conflicts.some((g) => {
          const ymd = resolveGigDateYmd(g, venuesMap);
          return ymd !== null && ymd >= structuredDate && ymd <= weekendEndDate(structuredDate);
        });
        return !exactMatch;
      });

      setCandidates(availableCandidates);
      setLookupGigs(data.weekendGigs);
      setLookupLackedCalendar(loaded === null);
      const conflictFreeCandidates = availableCandidates.filter(
        (c) => checkWeekendGigs(c.name, structuredDate, calendar).length === 0,
      );
      setSelected(new Set(conflictFreeCandidates.map((c) => c._id)));
      setAppliedNearFilter(
        resolvedNear
          ? { radiusMiles: resolvedNear.radius.radiusMiles, placeLabel: resolvedNear.placeLabel }
          : null,
      );
    } catch (e) {
      if (lookupVersion.current === version) setError((e as { message?: string }).message || 'Failed to load candidates');
    } finally {
      if (lookupVersion.current === version) setBatchLoading(false);
    }
  };

  const toggleCandidate = (id: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // An approval was refused before anything was sent, so the venues or the stored approval may
  // have changed. Read both again and ask for approval of the venues that can still be pitched.
  const reviewAgain = async (reason: string, batch: IbatchPayload) => {
    const version = ++reviewVersion.current;
    // Nothing can be confirmed until both reads succeed and leave a venue to pitch.
    setNeedsVenueConfirmation(false);
    setPreviews([]);
    setPreviewLoading(true);
    setPreviewError(reason);
    try {
      const [lookup, approval] = await Promise.all([
        outreachUtils.getCandidates(auth.token, weekendRangeText(batch.targetWeekend)),
        outreachUtils.getVenueApproval(auth.token, batch.batchId),
      ]);
      if (reviewVersion.current !== version) return;
      const current = new Map(lookup.candidates.map(c => [c._id, c]));
      const stillEligible = (venues: Icandidate[]) => venues.flatMap(v => current.get(v._id) ?? []);
      const venueIds = batch.venueIds.filter(id => current.has(id));
      setCandidates(stillEligible);
      setReviewVenues(stillEligible);
      setSelected(new Set(venueIds));
      setReviewBatch({
        ...batch, venueIds, venueApprovalRevision: undefined,
        venueCustomizations: batch.venueCustomizations?.filter(custom => current.has(custom.venueId)),
      });
      setStoredApproval(approval);
      if (venueIds.length === 0) {
        setPreviewError(`${reason} None of the selected venues can be pitched now. Close this review and find eligible venues again.`);
        return;
      }
      setNeedsVenueConfirmation(true);
      setSendAttempted(false);
    } catch (e) {
      if (reviewVersion.current === version) {
        setPreviewError(`${reason} The venue list could not be refreshed: ${(e as Error).message}. `
          + 'Close this review and find eligible venues again.');
      }
    } finally {
      if (reviewVersion.current === version) setPreviewLoading(false);
    }
  };

  const approveAndPreview = async (
    batch: IbatchPayload, venues: Icandidate[], stored: IvenueApproval | null, version: number,
  ) => {
    setPreviewLoading(true);
    setPreviewError('');
    try {
      const request = venueApprovalRequest(venues, stored);
      const venueApprovalRevision = await outreachUtils.approveVenues(auth.token, batch, request);
      if (reviewVersion.current !== version) return;
      setReviewBatch({ ...batch, venueApprovalRevision });
      setNeedsVenueConfirmation(false);
      // Emails edited before a repeated review keep their edits, so they are rebuilt with them.
      const [drafts, ...edits] = await Promise.all([
        outreachUtils.getPreview(auth.token, batch),
        ...(batch.venueCustomizations ?? []).map(({ venueId, ...custom }) => (
          outreachUtils.getPreview(auth.token, { ...batch, venueIds: [venueId] }, custom)
        )),
      ]);
      if (reviewVersion.current !== version) return;
      const edited = new Map(edits.flat().map(preview => [preview.venueId, preview]));
      setPreviews(drafts.map(preview => edited.get(preview.venueId) ?? preview));
    } catch (e) {
      if (reviewVersion.current !== version) return;
      const message = (e as Error).message || 'Could not approve venues and load previews';
      if (e instanceof OutreachConflictError) await reviewAgain(message, batch);
      else setPreviewError(message);
    } finally {
      if (reviewVersion.current === version) setPreviewLoading(false);
    }
  };

  const openDialog = async () => {
    if (selected.size === 0) { setError('Select at least one venue'); return; }
    if (!structuredDate || !targetDates.trim()) { setError('Select a weekend and target dates first'); return; }
    const end = weekendEndDate(structuredDate);
    const batch: IbatchPayload = {
      venueIds: [...selected], targetDates: targetDates.trim(), bookingPeriod: bookingPeriod.trim() || undefined,
      targetWeekend: { start: structuredDate, end }, batchId: `${structuredDate}-to-${end}`,
    };
    const venues = candidates.filter(c => selected.has(c._id));
    const version = ++reviewVersion.current;
    setReviewBatch(batch);
    setReviewVenues(venues);
    setStoredApproval(null);
    setNeedsVenueConfirmation(false);
    setSendAttempted(false);
    setDispatchComplete(false);
    setResult(null);
    setError('');
    setDialogOpen(true);
    setPreviewLoading(true);
    setPreviewError('');
    setPreviews([]);
    try {
      const approval = await outreachUtils.getVenueApproval(auth.token, batch.batchId);
      if (reviewVersion.current !== version) return;
      if (approval) {
        setStoredApproval(approval);
        setNeedsVenueConfirmation(true);
        setPreviewLoading(false);
      } else {
        await approveAndPreview(batch, venues, null, version);
      }
    } catch (e) {
      if (reviewVersion.current === version) {
        setPreviewError((e as Error).message || 'Could not read the stored venue approval');
        setPreviewLoading(false);
      }
    }
  };

  const updateSinglePreview = async (venueId: string, customIntro?: string, customBody?: string) => {
    if (!reviewBatch) return;
    const version = reviewVersion.current;
    const data = await outreachUtils.getPreview(
      auth.token,
      { ...reviewBatch, venueIds: [venueId] },
      { customIntro, customBody },
    );
    if (reviewVersion.current !== version) return;
    if (data && data.length > 0) {
      const updated = data[0];
      setPreviews((prev) => prev.map((p) => (p.venueId === venueId ? updated : p)));
    }
  };

  const send = async (customizations?: IVenueCustomization[]) => {
    if (sendInFlight.current || sendAttempted || !reviewBatch || needsVenueConfirmation
      || previewLoading || previewError || !hasCompletePreviews(reviewBatch.venueIds, previews)) return;
    sendInFlight.current = true;
    setSendAttempted(true);
    setSending(true);
    setError('');
    const batchToSend: IbatchPayload = {
      ...reviewBatch,
      venueCustomizations: (customizations && customizations.length > 0) ? customizations : undefined,
    };
    try {
      const res = await dispatchApprovedBatch(auth.token, batchToSend, previews, setResult);
      setResult(res);
      setDispatchComplete(true);
      clearLookup();
      setDialogOpen(false);
      await loadAllData();
    } catch (e) {
      const message = (e as Error).message || 'Batch send failed';
      setError(message);
      if (e instanceof NotDispatchedError) await reviewAgain(message, batchToSend);
      else setPreviewError(message);
    } finally {
      sendInFlight.current = false;
      setSending(false);
    }
  };

  const closeReview = () => {
    if (sending || previewLoading) return;
    reviewVersion.current += 1;
    setDialogOpen(false);
  };

  const weekendGigs = lookupGigs && structuredDate
    ? mergeWeekendGigs(lookupGigs, existingGigs, { start: structuredDate, end: weekendEndDate(structuredDate) }, venuesMap)
    : [];

  if (!isAuthorized) {
    return (
      <Box sx={{ padding: 3 }} data-testid="admin-outreach-unauthorized">
        <Typography variant="h6">Not authorized</Typography>
        <Typography variant="body2">You must be signed in as an admin to view this page.</Typography>
      </Box>
    );
  }

  // Pre-process and categorize venues based on their real state and outreach history
  const awaitingReplyCampaigns = outreachRecords.filter((r) => r.status === 'sent' || r.status === 'replied');
  
  const awaitingReplyVenueIds = new Set(awaitingReplyCampaigns.map((r) => r.venueId));

  const neverPitchedVenues = allVenues.filter((v) => {
    if (v.outreachEligible === false) return false;
    if ((v as any).doNotContact === true) return false;
    if (v.bookingStatus === 'booked') return false;
    
    // Checked if they have ANY outreach campaigns listed
    const hasCampaign = outreachRecords.some((r) => r.venueId === v._id);
    return !hasCampaign;
  });

  const resolvedVenues = allVenues.filter((v) => {
    const isAwaitingReply = awaitingReplyVenueIds.has(v._id);
    const isNeverPitched = neverPitchedVenues.some((nv) => nv._id === v._id);
    return !isAwaitingReply && !isNeverPitched;
  });

  // Apply search and active-weekend visibility filtering
  const q = search.trim().toLowerCase();
  const todayYmd = formatLocalYmd(new Date());
  const bookedOutreachRecords = filledRecords.filter((r) => r.status === 'booked');

  const isOutreachRecordVisible = (record: IpendingReply) =>
    showBookedAndPast || isWeekendActive(
      resolveOutreachWeekendRange(record),
      calendarDates,
      bookedOutreachRecords,
      { today: todayYmd },
    );

  const isReportVisible = (report: IreportSummary) =>
    showBookedAndPast || isWeekendActive(
      resolveReportWeekendRange(report),
      calendarDates,
      bookedOutreachRecords,
      { today: todayYmd },
    );

  const visibleAwaitingReplyCampaigns = awaitingReplyCampaigns.filter((r) => isOutreachRecordVisible(r));
  const visiblePendingReplies = pendingReplies.filter((r) => isOutreachRecordVisible(r));
  const visibleReports = reports.filter((r) => isReportVisible(r));

  const availableWeekends = Array.from(
    new Set(
      visibleAwaitingReplyCampaigns
        .map((r) => getReplyTargetWeekendKey(r))
        .filter(Boolean),
    ),
  ).sort();

  const effectiveWeekendFilter = selectedWeekendFilter === 'all' || availableWeekends.includes(selectedWeekendFilter)
    ? selectedWeekendFilter
    : 'all';

  const filteredAwaitingReply = visibleAwaitingReplyCampaigns.filter((r) => {
    if (effectiveWeekendFilter !== 'all') {
      const key = getReplyTargetWeekendKey(r);
      if (key !== effectiveWeekendFilter) return false;
    }
    const v = venuesMap[r.venueId];
    if (!q) return true;
    return (v?.name || '').toLowerCase().includes(q) || (v?.city || '').toLowerCase().includes(q);
  });

  const filteredNeverPitched = neverPitchedVenues.filter((v) => {
    if (!q) return true;
    return v.name.toLowerCase().includes(q) || (v.city || '').toLowerCase().includes(q);
  });

  const filteredResolved = resolvedVenues.filter((v) => {
    if (!q) return true;
    return v.name.toLowerCase().includes(q) || (v.city || '').toLowerCase().includes(q);
  });

  // Calculate days since send for sorting Awaiting Reply records
  const getDaysSinceSend = (r: IpendingReply) => {
    const sentDateStr = r.sentAt || r.repliedAt || '';
    if (!sentDateStr) return 0;
    const sentDate = new Date(sentDateStr);
    return Math.floor((new Date().getTime() - sentDate.getTime()) / (1000 * 60 * 60 * 24));
  };

  // Sort Awaiting Reply: newest-first (shortest days-since-send) at the top!
  const sortedAwaitingReply = [...filteredAwaitingReply].sort((a, b) => {
    const diff = getDaysSinceSend(a) - getDaysSinceSend(b);
    if (diff !== 0) return diff;
    const timeA = new Date(a.sentAt || a.repliedAt || 0).getTime();
    const timeB = new Date(b.sentAt || b.repliedAt || 0).getTime();
    return timeB - timeA;
  });

  const awaitingPageCount = Math.ceil(sortedAwaitingReply.length / awaitingRowsPerPage) || 1;
  const currentAwaitingPage = Math.min(awaitingPage, Math.max(0, awaitingPageCount - 1));
  const awaitingStart = currentAwaitingPage * awaitingRowsPerPage;
  const awaitingEnd = Math.min(awaitingStart + awaitingRowsPerPage, sortedAwaitingReply.length);
  const paginatedAwaitingReply = sortedAwaitingReply.slice(awaitingStart, awaitingStart + awaitingRowsPerPage);

  const resultStatus = dispatchComplete
    ? {
      title: 'Batch complete',
      icon: <CheckCircle data-testid="result-icon-complete" />,
      color: 'success.main',
      bgcolor: 'rgba(16, 185, 129, 0.05)',
      borderColor: 'success.light',
    }
    : sending
      ? {
        title: 'Sending outreach',
        icon: <CircularProgress size={20} color="inherit" data-testid="result-icon-sending" />,
        color: 'info.main',
        bgcolor: 'rgba(2, 132, 199, 0.05)',
        borderColor: 'info.light',
      }
      : {
        title: 'Dispatch stopped',
        icon: <Warning data-testid="result-icon-stopped" />,
        color: 'warning.main',
        bgcolor: 'rgba(245, 158, 11, 0.05)',
        borderColor: 'warning.light',
      };

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box
        className="page-content"
        sx={{
          padding: { xs: 2, sm: 4 }, maxWidth: 1200, margin: 'auto', width: '100%', minWidth: 0,
          backgroundColor: 'background.default',
        }}
        data-testid="admin-outreach-page"
      >

        {/* Pinned Search and Dashboard Header */}
        <Paper elevation={3} sx={{
          p: 3, mb: 4, borderRadius: 3,
          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
          color: 'white', position: 'sticky', top: 0, zIndex: 1100,
        }}>
          <Grid container spacing={3} sx={{ alignItems: 'center' }}>
            <Grid size={{ xs: 12, md: 5 }}>
              <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 1, letterSpacing: '-0.5px' }}>
                Outreach Workspace
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.8 }}>
                Human-driven venue cadence. Pitch, review replies, and log outcomes in seconds.
              </Typography>
            </Grid>
            
            <Grid size={{ xs: 12, md: 7 }}>
              <TextField
                fullWidth
                variant="outlined"
                placeholder="Search venues by name or city..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setAwaitingPage(0);
                }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <Search sx={{ color: 'white', opacity: 0.7 }} />
                      </InputAdornment>
                    ),
                    endAdornment: search && (
                      <InputAdornment position="end">
                        <Close
                          sx={{ color: 'white', opacity: 0.7, cursor: 'pointer' }}
                          onClick={() => {
                            setSearch('');
                            setAwaitingPage(0);
                          }}
                        />
                      </InputAdornment>
                    ),
                    sx: {
                      color: 'white',
                      backgroundColor: 'rgba(255, 255, 255, 0.1)',
                      '&:hover': {
                        backgroundColor: 'rgba(255, 255, 255, 0.15)',
                      },
                      '& fieldset': {
                        borderColor: 'rgba(255, 255, 255, 0.2)',
                      },
                      '&.Mui-focused fieldset': {
                        borderColor: 'primary.light',
                      },
                      borderRadius: 2,
                    }
                  }
                }}
              />
            </Grid>
          </Grid>

          {/* Quick Statistics Bar */}
          <Box sx={{
            display: 'flex', gap: 4, mt: 3, flexWrap: 'wrap', alignItems: 'center',
            borderTop: '1px solid rgba(255,255,255,0.1)', pt: 2,
          }}>
            <Box>
              <Typography variant="caption" sx={{ opacity: 0.6, display: 'block' }}>AWAITING REPLY</Typography>
              <Typography variant="h6" sx={{ fontWeight: 'bold', color: 'warning.light' }}>
                {visibleAwaitingReplyCampaigns.length} Active
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ opacity: 0.6, display: 'block' }}>NEVER PITCHED</Typography>
              <Typography variant="h6" sx={{ fontWeight: 'bold', color: 'success.light' }}>
                {neverPitchedVenues.length} Venues
              </Typography>
            </Box>
            {visiblePendingReplies.length > 0 && (
              <Box>
                <Typography variant="caption" sx={{ opacity: 0.6, display: 'block' }}>REPLY REVIEW QUEUE</Typography>
                <Typography variant="h6" sx={{ fontWeight: 'bold', color: 'info.light' }} data-testid="replies-badge">
                  {visiblePendingReplies.length}
                </Typography>
              </Box>
            )}
            <FormControlLabel
              sx={{ ml: { xs: 0, sm: 'auto' }, color: 'white' }}
              control={(
                <Switch
                  checked={showBookedAndPast}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setShowBookedAndPast(next);
                    setAwaitingPage(0);
                  }}
                  color="primary"
                  data-testid="toggle-show-booked-and-past"
                />
              )}
              label="Show booked & past weekends"
            />
          </Box>
        </Paper>

        {/* Global Loading and Error display */}
        {globalLoading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', my: 4 }} data-testid="replies-loading">
            <CircularProgress size={40} />
          </Box>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 3 }} data-testid="outreach-error" id="outreach-error">
            {error}
          </Alert>
        )}

        {repliesError && (
          <Alert severity="error" sx={{ mb: 3 }} data-testid="replies-error" id="replies-error">
            {repliesError}
          </Alert>
        )}

        {/* Accordions Sections */}
        {!globalLoading && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            
            {/* ACCORDION 1: Awaiting Reply (Pitched Venues) */}
            <Accordion defaultExpanded sx={{ borderRadius: 2, '&:before': { display: 'none' }, boxShadow: 2 }}>
              <AccordionSummary expandIcon={<DateRange />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <History color="warning" />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    Awaiting Reply ({sortedAwaitingReply.length})
                  </Typography>
                  <Chip size="small" label="Pitched" color="warning" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ p: 2, bgcolor: 'action.hover' }}>
                {/* Weekend Filter and Pagination Toolbar */}
                <Box sx={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  flexWrap: 'wrap', gap: 2, mb: 2,
                }}>
                  <FormControl size="small" sx={{ minWidth: 220 }}>
                    <InputLabel id="awaiting-weekend-filter-label">Filter by Weekend</InputLabel>
                    <Select
                      labelId="awaiting-weekend-filter-label"
                      id="awaiting-weekend-filter"
                      value={effectiveWeekendFilter}
                      label="Filter by Weekend"
                      onChange={(e) => {
                        setSelectedWeekendFilter(e.target.value as string);
                        setAwaitingPage(0);
                      }}
                      data-testid="awaiting-weekend-filter"
                    >
                      <MenuItem value="all">All Weekends ({visibleAwaitingReplyCampaigns.length})</MenuItem>
                      {availableWeekends.map((wk) => {
                        const count = visibleAwaitingReplyCampaigns.filter((r) => getReplyTargetWeekendKey(r) === wk).length;
                        return (
                          <MenuItem key={wk} value={wk}>
                            {wk} ({count})
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </FormControl>

                  {sortedAwaitingReply.length > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="body2" color="text.secondary">Rows per page:</Typography>
                        <Select
                          size="small"
                          value={awaitingRowsPerPage}
                          onChange={(e) => {
                            setAwaitingRowsPerPage(Number(e.target.value));
                            setAwaitingPage(0);
                          }}
                          variant="standard"
                          sx={{ fontSize: '0.875rem' }}
                          data-testid="awaiting-rows-per-page"
                        >
                          <MenuItem value={5}>5</MenuItem>
                          <MenuItem value={10}>10</MenuItem>
                          <MenuItem value={25}>25</MenuItem>
                          <MenuItem value={50}>50</MenuItem>
                        </Select>
                      </Box>
                      <Typography variant="body2" data-testid="awaiting-page-info">
                        {`${awaitingStart + 1}–${awaitingEnd} of ${sortedAwaitingReply.length}`}
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button
                          size="small"
                          disabled={currentAwaitingPage === 0}
                          onClick={() => setAwaitingPage((p) => Math.max(0, p - 1))}
                          data-testid="awaiting-prev-page"
                        >
                          Prev
                        </Button>
                        <Button
                          size="small"
                          disabled={currentAwaitingPage >= awaitingPageCount - 1}
                          onClick={() => setAwaitingPage((p) => Math.min(awaitingPageCount - 1, p + 1))}
                          data-testid="awaiting-next-page"
                        >
                          Next
                        </Button>
                      </Box>
                    </Box>
                  )}
                </Box>

                {sortedAwaitingReply.length === 0 ? (
                  <Box sx={{ p: 3, textAlign: 'center' }} data-testid="replies-empty">
                    <Typography color="text.secondary">No campaigns awaiting reply match your criteria.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {paginatedAwaitingReply.map((reply) => {
                      const venue = venuesMap[reply.venueId];
                      const venueName = venue?.name || reply.venueId || 'Unknown Venue';
                      const isBounce = reply.replyKind === 'bounce';
                      const isExpanded = expandedVenueId === reply.venueId;
                      const daysAgo = getDaysSinceSend(reply);

                      return (
                        <Card key={reply._id} sx={{
                          borderRadius: 2, borderLeft: '6px solid',
                          borderColor: isBounce ? 'error.main' : reply.status === 'replied' ? 'info.main' : 'warning.main',
                          transition: 'all 0.2s', '&:hover': { boxShadow: 4, transform: 'translateY(-2px)' },
                        }} data-testid={`reply-card-${reply._id}`}>
                          <CardContent>
                            <Grid container spacing={2} sx={{ alignItems: 'center' }}>
                              <Grid size={{ xs: 12, sm: 8 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                  <Typography variant="h6" sx={{ fontWeight: 'bold' }} data-testid={`reply-venue-${reply._id}`}>
                                    {venueName}
                                  </Typography>
                                  {venue?.city && (
                                    <Chip label={[venue.city, venue.usState].filter(Boolean).join(', ')} size="small" variant="outlined" />
                                  )}
                                  {reply.suggestion?.sentiment && sentimentColors[reply.suggestion.sentiment] && (
                                    <Chip
                                      label={sentimentColors[reply.suggestion.sentiment].label}
                                      color={sentimentColors[reply.suggestion.sentiment].color}
                                      size="small"
                                      data-testid={`reply-sentiment-${reply._id}`}
                                    />
                                  )}
                                </Box>
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                                  {reply.targetDates ? `Target weekend: ${reply.targetDates}` : ''}
                                  {reply.bookingPeriod ? ` (${reply.bookingPeriod})` : ''}
                                  {` · Sent ${daysAgo} days ago`}
                                </Typography>

                                {isBounce && (
                                  <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <Warning color="error" fontSize="small" />
                                    <Typography
                                      variant="body2"
                                      color="error.main"
                                      sx={{ fontWeight: 'medium' }}
                                      data-testid={`bounce-badge-${reply._id}`}
                                    >
                                      Bounced — needs new email
                                    </Typography>
                                    <Typography variant="body2" sx={{ ml: 1 }} data-testid={`bounce-email-${reply._id}`}>
                                      Dead Email: {venue?.email || 'N/A'}
                                    </Typography>
                                  </Box>
                                )}

                                {!isBounce && reply.replySnippet && (
                                  <Box sx={{
                                    mt: 1.5, p: 1.5, bgcolor: 'rgba(0,0,0,0.03)',
                                    borderLeft: '4px solid #94a3b8', borderRadius: '0 4px 4px 0',
                                  }}>
                                    <Typography variant="body2" sx={{ fontStyle: 'italic' }} data-testid={`reply-snippet-${reply._id}`}>
                                      "{reply.replySnippet}"
                                    </Typography>
                                  </Box>
                                )}

                                {reply.suggestion?.rationale && (
                                  <Typography variant="caption" color="text.secondary" sx={{
                                    display: 'flex', alignItems: 'center', gap: 0.5, mt: 1,
                                  }} data-testid={`reply-rationale-${reply._id}`}>
                                    <Info fontSize="inherit" /> AI Suggestion: {reply.suggestion.rationale}
                                  </Typography>
                                )}
                              </Grid>

                              <Grid size={{ xs: 12, sm: 4 }} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
                                {!isBounce && (
                                  <Button
                                    variant={isExpanded ? 'contained' : 'outlined'}
                                    color="primary"
                                    size="small"
                                    onClick={() => setExpandedVenueId(isExpanded ? null : reply.venueId)}
                                  >
                                    {isExpanded ? 'Close Panel' : 'Record Outcome'}
                                  </Button>
                                )}
                              </Grid>
                            </Grid>

                            {/* Legacy suggestion action forms for backward compatibility */}
                            {!isBounce && reply.suggestion && (
                              <Box sx={{
                                mt: 2, pt: 2, borderTop: '1px solid', borderColor: 'divider',
                                display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center',
                              }}>
                                <FormControl size="small" sx={{ minWidth: 180 }}>
                                  <InputLabel id={`status-label-${reply._id}`}>Proposed Venue Status</InputLabel>
                                  <Select
                                    labelId={`status-label-${reply._id}`}
                                    id={`status-select-${reply._id}`}
                                    value={
                                      localEdits[reply._id]?.bookingStatus !== undefined
                                        ? localEdits[reply._id].bookingStatus
                                        : (reply.suggestion.proposedBookingStatus || '')
                                    }
                                    label="Proposed Venue Status"
                                    onChange={(e) => handleStatusChange(reply._id, e.target.value as string)}
                                    data-testid={`reply-status-select-${reply._id}`}
                                  >
                                    <MenuItem value="booking">booking (prospect)</MenuItem>
                                    <MenuItem value="not-booking">not-booking (ruled out)</MenuItem>
                                    <MenuItem value="booked">booked (confirmed)</MenuItem>
                                  </Select>
                                </FormControl>

                                <Box sx={{ display: 'flex', gap: 1 }}>
                                  <Button
                                    variant="contained"
                                    color="success"
                                    size="small"
                                    startIcon={<Check />}
                                    onClick={() => handleApplySuggestion(reply._id)}
                                    data-testid={`reply-apply-btn-${reply._id}`}
                                  >
                                    Apply Suggestion
                                  </Button>
                                  <Button
                                    variant="outlined"
                                    color="warning"
                                    size="small"
                                    startIcon={<Undo />}
                                    onClick={() => handleReopen(reply._id)}
                                    data-testid={`reply-reopen-btn-${reply._id}`}
                                  >
                                    Reopen
                                  </Button>
                                  <Button
                                    variant="text"
                                    color="inherit"
                                    size="small"
                                    onClick={() => handleDismiss(reply._id)}
                                    data-testid={`reply-dismiss-btn-${reply._id}`}
                                  >
                                    Dismiss
                                  </Button>
                                </Box>
                              </Box>
                            )}

                            {/* Slide Down Expanded Touch Timeline Panel */}
                            {isExpanded && venue && (
                              <Box sx={{ mt: 3, pt: 3, borderTop: '1px dashed', borderColor: 'divider' }}>
                                <Grid container spacing={3}>
                                  
                                  {/* Left: Contact Touch Timeline (Newest First) */}
                                  <Grid size={{ xs: 12, md: 7 }}>
                                    <Typography variant="subtitle1" sx={{ fontWeight: 'bold', mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
                                      <History /> Contact Touch Timeline
                                    </Typography>

                                    <Box sx={{ borderLeft: '2px solid #cbd5e1', pl: 2, ml: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                                      {((venue as any).touches || []).slice().reverse().map((touch: Itouch, idx: number) => {
                                        let touchColor = '#475569';
                                        let touchIcon = <Info fontSize="small" style={{ color: 'white' }} />;

                                        if (touch.type === 'email') {
                                          touchColor = '#0284c7';
                                          touchIcon = <Mail fontSize="small" style={{ color: 'white' }} />;
                                        } else if (touch.type === 'call') {
                                          touchColor = '#ea580c';
                                          touchIcon = <Phone fontSize="small" style={{ color: 'white' }} />;
                                        } else if (touch.type === 'outcome') {
                                          if (touch.outcome === 'booked') {
                                            touchColor = '#8b5cf6';
                                          } else if (touch.outcome === 'interested') {
                                            touchColor = '#10b981';
                                          } else if (touch.outcome === 'replied') {
                                            touchColor = '#06b6d4';
                                          } else {
                                            touchColor = '#ef4444';
                                          }
                                          touchIcon = <CheckCircle fontSize="small" style={{ color: 'white' }} />;
                                        } else if (touch.type === 'replied') {
                                          touchColor = '#06b6d4';
                                          touchIcon = <CheckCircle fontSize="small" style={{ color: 'white' }} />;
                                        }

                                        return (
                                          <Box key={idx} sx={{ position: 'relative' }}>
                                            {/* Vertical line dot */}
                                            <Box
                                              sx={{
                                                position: 'absolute', left: '-25px', top: '2px',
                                                width: '18px', height: '18px', borderRadius: '50%',
                                                backgroundColor: touchColor, display: 'flex',
                                                alignItems: 'center', justifyContent: 'center',
                                                boxShadow: 1,
                                              }}
                                              data-testid={`touch-dot-${touch.outcome || touch.type}`}
                                            >
                                              {touchIcon}
                                            </Box>

                                            <Box sx={{ p: 1.5, bgcolor: 'background.paper', borderRadius: 2, boxShadow: 1 }}>
                                              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                                                <Typography
                                                  variant="subtitle2"
                                                  style={{ color: touchColor }}
                                                  sx={{
                                                    fontWeight: 'bold', color: touchColor, textTransform: 'capitalize',
                                                  }}
                                                  data-testid={`touch-label-${touch.outcome || touch.type}`}
                                                >
                                                  {touch.type === 'outcome' ? `Outcome: ${touch.outcome}` : touch.type}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                  {new Date(touch.date).toLocaleDateString()}
                                                </Typography>
                                              </Box>
                                              {touch.templateType && (
                                                <Typography variant="body2" color="text.secondary">
                                                  Template: <strong>{touch.templateType}</strong>
                                                </Typography>
                                              )}
                                              {touch.note && (
                                                <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>
                                                  {touch.note}
                                                </Typography>
                                              )}
                                              {touch.actor && (
                                                <Typography variant="caption" color="text.secondary" sx={{
                                                  display: 'block', mt: 1, textAlign: 'right',
                                                }}>
                                                  By: {touch.actor}
                                                </Typography>
                                              )}
                                            </Box>
                                          </Box>
                                        );
                                      })}
                                      {((venue as any).touches || []).length === 0 && (
                                        <Typography variant="body2" color="text.secondary">No touch history recorded.</Typography>
                                      )}
                                    </Box>
                                  </Grid>

                                  {/* Right: One-tap Outcome Panel */}
                                  <Grid size={{ xs: 12, md: 5 }}>
                                    <Paper elevation={1} sx={{ p: 3, borderRadius: 2, border: '1px solid #e2e8f0', bgcolor: 'background.paper' }}>
                                      <Typography variant="subtitle1" sx={{ fontWeight: 'bold', mb: 2 }}>
                                        Record Outcome
                                      </Typography>
                                      
                                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <Button
                                          fullWidth
                                          variant="contained"
                                          color="success"
                                          startIcon={<ThumbUp />}
                                          onClick={() => handleRecordInterested(reply._id)}
                                          sx={{ py: 1, textTransform: 'none', fontWeight: 'bold' }}
                                        >
                                          Replied - Interested
                                        </Button>

                                        <Button
                                          fullWidth
                                          variant="contained"
                                          color="error"
                                          startIcon={<Block />}
                                          onClick={() => handleRecordNotInterested(reply._id, reply.venueId)}
                                          sx={{ py: 1, textTransform: 'none', fontWeight: 'bold' }}
                                        >
                                          Replied - Not Interested (DNC)
                                        </Button>

                                        <Button
                                          fullWidth
                                          variant="contained"
                                          color="secondary"
                                          startIcon={<CheckCircle />}
                                          onClick={() => handleRecordBooked(reply._id, reply.venueId)}
                                          sx={{
                                            py: 1, textTransform: 'none', fontWeight: 'bold',
                                            bgcolor: '#8b5cf6', '&:hover': { bgcolor: '#7c3aed' },
                                          }}
                                        >
                                          Booked (Confirm Gig)
                                        </Button>

                                        <Button
                                          fullWidth
                                          variant="outlined"
                                          color="warning"
                                          startIcon={<DateRange />}
                                          onClick={() => handleRecordTargetFilled(reply)}
                                          sx={{ py: 1, textTransform: 'none', fontWeight: 'bold' }}
                                          data-testid={`reply-target-filled-btn-${reply._id}`}
                                        >
                                          Dates Unavailable (Target Filled)
                                        </Button>
                                      </Box>
                                    </Paper>
                                  </Grid>

                                </Grid>
                              </Box>
                            )}

                          </CardContent>
                        </Card>
                      );
                    })}
                  </Box>
                )}

                {sortedAwaitingReply.length > awaitingRowsPerPage && (
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 2, mt: 2 }}>
                    <Typography variant="body2" data-testid="awaiting-page-info-bottom">
                      {`${awaitingStart + 1}–${awaitingEnd} of ${sortedAwaitingReply.length}`}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1 }}>
                      <Button
                        size="small"
                        disabled={currentAwaitingPage === 0}
                        onClick={() => setAwaitingPage((p) => Math.max(0, p - 1))}
                        data-testid="awaiting-prev-page-bottom"
                      >
                        Prev
                      </Button>
                      <Button
                        size="small"
                        disabled={currentAwaitingPage >= awaitingPageCount - 1}
                        onClick={() => setAwaitingPage((p) => Math.min(awaitingPageCount - 1, p + 1))}
                        data-testid="awaiting-next-page-bottom"
                      >
                        Next
                      </Button>
                    </Box>
                  </Box>
                )}
              </AccordionDetails>
            </Accordion>

            {/* ACCORDION: Blocked Venue-Weekends (Target-Filled / Booked, D-57/D-62) */}
            <Accordion sx={{ borderRadius: 2, '&:before': { display: 'none' }, boxShadow: 2 }} data-testid="filled-outreach-accordion">
              <AccordionSummary expandIcon={<DateRange />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Block color="error" />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    Blocked Venue-Weekends ({filledRecords.length})
                  </Typography>
                  <Chip size="small" label="Filled / Booked" color="warning" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ p: 2, bgcolor: 'action.hover' }}>
                {repliesError ? null : filledRecords.length === 0 ? (
                  <Box sx={{ p: 3, textAlign: 'center' }} data-testid="filled-outreach-empty">
                    <Typography color="text.secondary">No venue-weekends are currently blocked.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {filledRecords.map((record) => {
                      const venue = venuesMap[record.venueId];
                      const venueName = venue?.name || (record as any).venueName || record.venueId || 'Unknown Venue';
                      const statusColor = record.status === 'booked' ? 'success' : 'primary';

                      return (
                        <Card
                          key={record._id}
                          sx={{
                            borderRadius: 2,
                            borderLeft: '6px solid',
                            borderColor: `${statusColor}.main`,
                          }}
                          data-testid={`filled-record-${record._id}`}
                        >
                          <CardContent sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 2 }}>
                            <Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                                  {venueName}
                                </Typography>
                                <Chip size="small" label={record.status} color={statusColor} variant="filled" />
                              </Box>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                {record.targetDates ? `Target Weekend: ${record.targetDates}` : ''}
                                {record.bookingPeriod ? ` (${record.bookingPeriod})` : ''}
                                {record.sentAt ? ` · Sent: ${new Date(record.sentAt).toLocaleDateString()}` : ''}
                              </Typography>
                            </Box>
                            <Button
                              variant="outlined"
                              color="warning"
                              size="small"
                              startIcon={<Undo />}
                              onClick={() => handleReopen(record._id)}
                              data-testid={`filled-reopen-btn-${record._id}`}
                            >
                              Reopen
                            </Button>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </Box>
                )}
              </AccordionDetails>
            </Accordion>

            {/* ACCORDION 2: Never Pitched Venues */}
            <Accordion sx={{ borderRadius: 2, '&:before': { display: 'none' }, boxShadow: 2 }}>
              <AccordionSummary expandIcon={<DateRange />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <PlaylistAdd color="success" />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    Never Pitched ({filteredNeverPitched.length})
                  </Typography>
                  <Chip size="small" label="Fresh" color="success" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ p: 2, bgcolor: 'action.hover' }}>
                {filteredNeverPitched.length === 0 ? (
                  <Box sx={{ p: 3, textAlign: 'center' }}>
                    <Typography color="text.secondary">No unpitched venues match your criteria.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {filteredNeverPitched.map((venue) => (
                      <Card key={venue._id} sx={{
                        borderRadius: 2, borderLeft: '6px solid', borderColor: 'success.main',
                        transition: 'all 0.2s', '&:hover': { boxShadow: 4, transform: 'translateY(-2px)' },
                      }}>
                        <CardContent sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 2 }}>
                          <Box>
                            <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                              {venue.name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {venue.address && venue.address.trim() ? (
                                <a
                                  href={adminVenuesUtils.getGoogleMapsUrl(venue.address, venue.city, venue.usState)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open ${venue.name || 'venue'} in Google Maps`}
                                  style={{ color: 'inherit', textDecoration: 'underline' }}
                                >
                                  {[venue.address, venue.city, venue.usState].filter(Boolean).join(', ')}
                                </a>
                              ) : (
                                [venue.city, venue.usState].filter(Boolean).join(', ') || 'Location unknown'
                              )}
                              {venue.venueType ? ` · Type: ${venue.venueType}` : ''}
                            </Typography>
                          </Box>
                          
                          <Button
                            variant="outlined"
                            color="success"
                            size="small"
                            onClick={() => {
                              // Automatically load candidates and pre-populate batch form
                              clearLookup();
                              setStructuredDate(new Date().toISOString().split('T')[0]);
                              setSearch('');
                              // Scroll down to batch outreach
                              window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
                            }}
                          >
                            Add to Pitch Batch
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </Box>
                )}
              </AccordionDetails>
            </Accordion>

            {/* ACCORDION 3: Booked / Interested / Do Not Contact (Collapsed by Default) */}
            <Accordion sx={{ borderRadius: 2, '&:before': { display: 'none' }, boxShadow: 2 }}>
              <AccordionSummary expandIcon={<DateRange />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <AssignmentTurnedIn color="disabled" />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    Booked / Interested / Do not contact ({filteredResolved.length})
                  </Typography>
                  <Chip size="small" label="Resolved" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ p: 2, bgcolor: 'action.hover' }}>
                {filteredResolved.length === 0 ? (
                  <Box sx={{ p: 3, textAlign: 'center' }}>
                    <Typography color="text.secondary">No resolved venues match your criteria.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {filteredResolved.map((venue) => {
                      let statusText = 'Eligible / Pool';
                      let statusColor: 'default' | 'primary' | 'secondary' | 'error' | 'success' | 'warning' = 'default';

                      if ((venue as any).doNotContact) {
                        statusText = 'Do Not Contact';
                        statusColor = 'error';
                      } else if (venue.bookingStatus === 'booked') {
                        statusText = 'Booked';
                        statusColor = 'success';
                      } else if (venue.outreachEligible === false) {
                        statusText = 'Not Eligible / Not a Fit';
                        statusColor = 'warning';
                      }

                      return (
                        <Card key={venue._id} sx={{ borderRadius: 2, borderLeft: '4px solid #94a3b8' }}>
                          <CardContent sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 2 }}>
                            <Box>
                              <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                                {venue.name}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                {venue.address && venue.address.trim() ? (
                                  <a
                                    href={adminVenuesUtils.getGoogleMapsUrl(venue.address, venue.city, venue.usState)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open ${venue.name || 'venue'} in Google Maps`}
                                    style={{ color: 'inherit', textDecoration: 'underline' }}
                                  >
                                    {[venue.address, venue.city, venue.usState].filter(Boolean).join(', ')}
                                  </a>
                                ) : (
                                  [venue.city, venue.usState].filter(Boolean).join(', ')
                                )}
                              </Typography>
                            </Box>
                            <Chip size="small" label={statusText} color={statusColor} />
                          </CardContent>
                        </Card>
                      );
                    })}
                  </Box>
                )}
              </AccordionDetails>
            </Accordion>

            {/* ACCORDION 4: Stored Run Reports (web-jam-back#1084, D-52/D-53) */}
            <Accordion sx={{ borderRadius: 2, '&:before': { display: 'none' }, boxShadow: 2 }} data-testid="stored-reports-accordion">
              <AccordionSummary expandIcon={<DateRange />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Description color="action" />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    Stored Run Reports ({visibleReports.length})
                  </Typography>
                  <Chip size="small" label="History" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails sx={{ p: 2, bgcolor: 'action.hover' }}>
                {reportsError && (
                  <Alert severity="error" sx={{ mb: 2 }} data-testid="reports-error">
                    {reportsError}
                  </Alert>
                )}
                {reportsLoading && (
                  <Box sx={{ display: 'flex', justifyContent: 'center', my: 2 }} data-testid="reports-loading">
                    <CircularProgress size={32} />
                  </Box>
                )}
                {!reportsLoading && visibleReports.length === 0 && !reportsError && (
                  <Box sx={{ p: 3, textAlign: 'center' }} data-testid="reports-empty">
                    <Typography color="text.secondary">
                      {reports.length === 0
                        ? 'No stored run reports yet.'
                        : 'No stored run reports for upcoming unbooked weekends.'}
                    </Typography>
                  </Box>
                )}
                {!reportsLoading && visibleReports.length > 0 && (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {visibleReports.map((r) => (
                      <Card key={r.weekend} sx={{ borderRadius: 2, borderLeft: '4px solid #94a3b8' }} data-testid={`report-row-${r.weekend}`}>
                        <CardContent sx={{
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          flexWrap: 'wrap', gap: 1, py: 2,
                        }}>
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                              {r.title}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {r.weekend}
                              {` · ${r.candidatesCount} candidates · ${r.dispatchedCount} dispatched`}
                              {` · last written ${new Date(r.updated_at).toLocaleDateString()}`}
                            </Typography>
                          </Box>
                          <a
                            href={`https://www.web-jam.com/outreach/report/${r.weekend}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`report-link-${r.weekend}`}
                            style={{
                              color: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 4,
                              textDecoration: 'underline',
                            }}
                          >
                            View report <OpenInNew fontSize="inherit" />
                          </a>
                        </CardContent>
                      </Card>
                    ))}
                  </Box>
                )}
              </AccordionDetails>
            </Accordion>

          </Box>
        )}

        <Divider sx={{ marginY: 6 }} />

        {/* Batch Outreach Rebuild Section */}
        <Paper elevation={3} sx={{ p: 4, borderRadius: 3, border: '1px solid #e2e8f0', bgcolor: 'background.paper' }}>
          <Typography variant="h5" sx={{ mb: 1, fontWeight: 'bold' }}>
            Batch Outreach Cadence
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>
            Prepare, customize, and preview outreach campaigns for target weekends.
          </Typography>

          <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'flex-end', mb: 2 }}>
            <DatePicker
              label="Weekend (eligibility)"
              value={structuredDate ? new Date(`${structuredDate}T00:00:00`) : null}
              onChange={(newDate: Date | null) => {
                if (!newDate) {
                  clearLookup();
                  setStructuredDate('');
                  setBookingPeriod('');
                  setTargetDates('');
                  return;
                }
                const year = newDate.getFullYear();
                const month = String(newDate.getMonth() + 1).padStart(2, '0');
                const day = String(newDate.getDate()).padStart(2, '0');
                const val = `${year}-${month}-${day}`;
                if (val !== structuredDate) clearLookup();
                setStructuredDate(val);
                setBookingPeriod(deriveSeason(val));
                setTargetDates(deriveDisplayDate(val));
              }}
              data-testid="outreach-structured-date"
              slotProps={{ textField: { size: 'small', sx: { minWidth: 220 } } }}
            />
            <TextField
              size="small"
              label="Target dates (display)"
              value={targetDates}
              onChange={(e) => setTargetDates(e.target.value)}
              placeholder="e.g. Sept 25-27"
              data-testid="outreach-target-dates"
              sx={{ minWidth: 200 }}
            />
            <TextField
              size="small"
              label="Booking period"
              value={bookingPeriod}
              onChange={(e) => setBookingPeriod(e.target.value)}
              placeholder="e.g. fall 2026"
              data-testid="outreach-booking-period"
              sx={{ minWidth: 180 }}
            />
            <Button
              variant="contained"
              onClick={loadCandidates}
              disabled={batchLoading}
              data-testid="outreach-load"
              sx={{ py: 1, px: 3, fontWeight: 'bold' }}
            >
              {batchLoading ? 'Scanning...' : 'Find Eligible Venues'}
            </Button>
          </Box>

          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', mb: 3 }}>
            <TextField
              size="small"
              label="Near"
              value={nearPlace}
              onChange={(e) => {
                const next = e.target.value;
                setNearPlace(next);
                setNearUnavailable('');
                if (!next.trim() || nearLocation?.query !== next.trim()) {
                  setNearLocation(null);
                }
              }}
              placeholder="City or address (e.g. Lynchburg, VA)"
              data-testid="outreach-near-place"
              sx={{ minWidth: 240 }}
            />
            {nearPlace && (
              <IconButton
                size="small"
                aria-label="Clear near place"
                data-testid="outreach-near-clear"
                onClick={() => {
                  setNearPlace('');
                  setNearLocation(null);
                  setNearUnavailable('');
                }}
              >
                <Close fontSize="small" />
              </IconButton>
            )}
            <Typography variant="body2" color="text.secondary" component="span">
              within
            </Typography>
            <TextField
              size="small"
              type="number"
              label="Miles"
              value={radiusInput}
              onChange={(e) => setRadiusInput(e.target.value)}
              onBlur={() => setRadiusInput(String(clampRadiusMiles(radiusInput)))}
              slotProps={{ htmlInput: { min: MIN_RADIUS_MILES, max: MAX_RADIUS_MILES, step: 1 } }}
              data-testid="outreach-near-radius"
              sx={{ width: 96 }}
            />
            <Typography variant="body2" color="text.secondary" component="span">
              mi
            </Typography>
            <Typography variant="caption" color="text.secondary" data-testid="outreach-osm-credit">
              © OpenStreetMap contributors
            </Typography>
          </Box>

          {appliedNearFilter && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }} data-testid="outreach-near-resolved">
              Filtering within {appliedNearFilter.radiusMiles} mi of {appliedNearFilter.placeLabel}
            </Typography>
          )}

          {nearUnavailable && (
            <Alert severity="warning" sx={{ mb: 3 }} data-testid="outreach-near-unavailable">
              {nearUnavailable}
            </Alert>
          )}

          {lookupGigs && lookupLackedCalendar && (
            <Alert severity="error" sx={{ mb: 3 }} data-testid="outreach-calendar-unavailable">
              Could not load the gig calendar for this search, so booked venues may still be listed or
              selected. Press Find Eligible Venues to try again.
            </Alert>
          )}

          {weekendGigs.length > 0 && (
            <Alert severity="warning" sx={{ mb: 3 }} data-testid="outreach-weekend-gigs">
              Already booked this weekend: {weekendGigs.map((gig) => describeWeekendGig(gig)).join('; ')}
            </Alert>
          )}

          {candidates.length > 0 && (
            <Box sx={{ mt: 3 }} data-testid="outreach-candidates">
              <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 'bold' }}>
                {selected.size} of {candidates.length} venues selected for pitch
              </Typography>
              
              <Grid container spacing={2} sx={{ maxHeight: 300, overflowY: 'auto', mb: 3, p: 1, border: '1px solid #f1f5f9', borderRadius: 2 }}>
                {candidates.map((c) => {
                  const hasGigs = checkWeekendGigs(c.name, structuredDate);
                  const isConflict = hasGigs.length > 0;

                  return (
                    <Grid size={{ xs: 12, sm: 6 }} key={c._id}>
                      <Paper variant="outlined" sx={{
                        p: 1.5, borderRadius: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        borderColor: isConflict ? 'warning.light' : 'divider',
                        bgcolor: isConflict ? 'rgba(245, 158, 11, 0.05)' : 'background.paper',
                      }}>
                        <FormControlLabel
                          sx={{ flexGrow: 1, alignItems: 'flex-start' }}
                          control={(
                            <Checkbox checked={selected.has(c._id)} onChange={() => toggleCandidate(c._id)}
                              aria-label={c.name} data-testid={`outreach-cb-${c._id}`} sx={{ mt: -0.5 }} />
                          )}
                          label={
                            <Box>
                              <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                                {candidateLabel(c)}
                                {c.lastPitchDate && (
                                  <Typography
                                    component="span"
                                    variant="body2"
                                    sx={{ color: 'text.secondary', ml: 1, fontWeight: 'normal' }}
                                    data-testid={`outreach-pitched-${c._id}`}
                                  >
                                    Pitched {new Date(c.lastPitchDate).toLocaleDateString()}, no reply recorded
                                  </Typography>
                                )}
                              </Typography>
                              {c.reason && (
                                <Box
                                  sx={{ mt: 0.5, display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}
                                  data-testid={`outreach-reason-${c._id}`}
                                >
                                  {c.lastPitchDate && (
                                    <Chip
                                      icon={<History sx={{ fontSize: '0.8rem !important' }} />}
                                      label={`Pitched ${new Date(c.lastPitchDate).toLocaleDateString()}, no reply recorded`}
                                      size="small"
                                      variant="outlined"
                                      color="warning"
                                      sx={{ fontSize: '0.7rem', height: 20 }}
                                      data-testid={`outreach-pitched-chip-${c._id}`}
                                    />
                                  )}
                                  <Chip
                                    icon={<DateRange sx={{ fontSize: '0.8rem !important' }} />}
                                    label={c.reason.spacingNote}
                                    size="small"
                                    variant="outlined"
                                    color="success"
                                    sx={{ fontSize: '0.7rem', height: 20, bgcolor: 'rgba(16, 185, 129, 0.03)' }}
                                  />
                                  <Chip
                                    icon={<LocalActivity sx={{ fontSize: '0.8rem !important' }} />}
                                    label={`Gig interval: ${c.reason.gigIntervalMonths} mo`}
                                    size="small"
                                    variant="outlined"
                                    sx={{ fontSize: '0.7rem', height: 20, bgcolor: 'rgba(0, 0, 0, 0.02)' }}
                                  />
                                  {c.reason.nearestGigMonthsAway !== null && (
                                    <Chip
                                      icon={<Event sx={{ fontSize: '0.8rem !important' }} />}
                                      label={`Nearest Gig: ${c.reason.nearestGigMonthsAway} mo`}
                                      size="small"
                                      variant="outlined"
                                      sx={{ fontSize: '0.7rem', height: 20, bgcolor: 'rgba(0, 0, 0, 0.02)' }}
                                    />
                                  )}
                                  {c.reason.lastGigDate && (
                                    <Chip
                                      icon={<History sx={{ fontSize: '0.8rem !important' }} />}
                                      label={`Last Gig: ${new Date(c.reason.lastGigDate).toLocaleDateString()}`}
                                      size="small"
                                      variant="outlined"
                                      sx={{ fontSize: '0.7rem', height: 20, bgcolor: 'rgba(0, 0, 0, 0.02)' }}
                                    />
                                  )}
                                  {c.reason.resumeBookingExpired && (
                                    <Chip
                                      icon={<CheckCircle sx={{ fontSize: '0.8rem !important' }} />}
                                      label="Cooldown Expired"
                                      size="small"
                                      variant="outlined"
                                      color="info"
                                      sx={{ fontSize: '0.7rem', height: 20, bgcolor: 'rgba(2, 132, 199, 0.03)' }}
                                    />
                                  )}
                                </Box>
                              )}
                              {isConflict && (
                                <Typography
                                  variant="caption"
                                  color="warning.main"
                                  sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}
                                >
                                  <Warning fontSize="inherit" /> Overlapping gig exists in the window
                                </Typography>
                              )}
                            </Box>
                          }
                        />
                      </Paper>
                    </Grid>
                  );
                })}
              </Grid>

              <Box sx={{ display: 'flex', gap: 2 }}>
                <Button variant="contained" color="primary" onClick={openDialog}
                  disabled={selected.size === 0 || previewLoading || sending} data-testid="outreach-open-dialog" sx={{ fontWeight: 'bold' }}>
                  Approve venues and review emails
                </Button>
              </Box>
            </Box>
          )}

          {result && (
            <Box sx={{
              mt: 4, p: 3, borderRadius: 2, bgcolor: resultStatus.bgcolor,
              border: '1px solid', borderColor: resultStatus.borderColor,
            }} data-testid="outreach-result">
              <Typography variant="subtitle1" sx={{
                fontWeight: 'bold', color: resultStatus.color, display: 'flex',
                alignItems: 'center', gap: 1, mb: 1,
              }}>
                {resultStatus.icon} {resultStatus.title}
              </Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Sent <strong>{result.sent}</strong> of <strong>{result.requested}</strong> requested pitches.
                Skipped {result.skipped.length}. Remaining {result.remaining ?? 0}.
              </Typography>
              {result.skipped.map((s) => (
                <Typography key={s.venueId} variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
                  <Box component="span" sx={{ fontWeight: 'bold', color: 'text.primary' }}>{s.venueName}</Box>
                  {': '}{s.reason}
                  {' '}
                  <Box component="span" sx={{ color: 'text.secondary' }}>({s.venueId})</Box>
                </Typography>
              ))}
            </Box>
          )}
        </Paper>

        {/* Outreach batch dialog */}
        <OutreachDialog
          open={dialogOpen}
          candidates={reviewVenues}
          selected={new Set(reviewBatch?.venueIds || [])}
          targetDates={reviewBatch?.targetDates || ''}
          bookingPeriod={reviewBatch?.bookingPeriod || ''}
          storedVenues={storedApproval?.venueIds.map(id => ({
            _id: id, name: venuesMap[id]?.name || candidates.find(c => c._id === id)?.name || id,
          })) || []}
          needsVenueConfirmation={needsVenueConfirmation}
          onApproveVenues={() => {
            if (reviewBatch) void approveAndPreview(reviewBatch, reviewVenues, storedApproval, reviewVersion.current);
          }}
          sendAttempted={sendAttempted}
          progress={result}
          previews={previews}
          previewLoading={previewLoading}
          previewError={previewError}
          sending={sending}
          onUpdatePreview={updateSinglePreview}
          onSend={send}
          onClose={closeReview}
          reviewVersion={reviewVersion.current}
        />

        {/* DIALOG 1: Confirm DNC Dialog */}
        <Dialog open={confirmDncId !== null} onClose={() => setConfirmDncId(null)}>
          <DialogTitle sx={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 1 }}>
            <Block color="error" /> Confirm Permanent Do-Not-Contact
          </DialogTitle>
          <DialogContent>
            <Typography variant="body2" sx={{ mb: 2 }}>
              Are you sure you want to mark this reply as <strong>Not Interested</strong>?
            </Typography>
            <Typography variant="body2" color="text.secondary">
              This action is permanent: it will flag this venue as <strong>Do Not Contact (DNC)</strong>,
              meaning they will be excluded from all future outreach campaigns and lists forever.
            </Typography>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setConfirmDncId(null)}>Cancel</Button>
            <Button variant="contained" color="error" onClick={confirmDnc}>
              Confirm Permanent DNC
            </Button>
          </DialogActions>
        </Dialog>

        {/* DIALOG 2: Gig Date Picker Dialog for Booked Outcome */}
        <Dialog open={bookingDateId !== null} onClose={() => setBookingDateId(null)} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 1 }}>
            <Event color="primary" /> Confirm Gig Booking
          </DialogTitle>
          <DialogContent dividers>
            <Typography variant="body2" sx={{ mb: 3 }}>
              Choose the confirmed date of this booked gig:
            </Typography>
            <DatePicker
              label="Gig Date"
              value={gigDateStr ? new Date(`${gigDateStr}T00:00:00`) : null}
              onChange={(newDate: Date | null) => {
                if (!newDate) { setGigDateStr(''); return; }
                const year = newDate.getFullYear();
                const month = String(newDate.getMonth() + 1).padStart(2, '0');
                const day = String(newDate.getDate()).padStart(2, '0');
                setGigDateStr(`${year}-${month}-${day}`);
              }}
              slotProps={{ textField: { fullWidth: true, size: 'small' } }}
            />
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setBookingDateId(null)}>Cancel</Button>
            <Button
              variant="contained" color="secondary" onClick={confirmBooking} disabled={!gigDateStr}
              sx={{ bgcolor: '#8b5cf6', '&:hover': { bgcolor: '#7c3aed' } }}
            >
              Confirm & Lock Booking
            </Button>
          </DialogActions>
        </Dialog>

        {/* DIALOG 3: Confirm Target Weekend Unavailable Dialog */}
        <Dialog
          open={targetFilledDialog !== null}
          onClose={() => setTargetFilledDialog(null)}
          maxWidth="xs"
          fullWidth
          data-testid="target-filled-dialog"
        >
          <DialogTitle sx={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 1 }}>
            <Event color="warning" /> Confirm Target Weekend Unavailable
          </DialogTitle>
          <DialogContent dividers>
            <Typography variant="body2" sx={{ mb: 2 }} data-testid="target-filled-prompt">
              {targetFilledDialog?.storedWeekend
                ? 'This pitch was sent for the weekend below, so that is the weekend marked filled:'
                : 'Specify the target weekend date range that is filled or unavailable for this venue:'}
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
              <DatePicker
                label="Weekend Start Date"
                disabled={Boolean(targetFilledDialog?.storedWeekend)}
                value={targetFilledStart ? new Date(`${targetFilledStart}T00:00:00`) : null}
                onChange={(newDate: Date | null) => {
                  if (!newDate || Number.isNaN(newDate.getTime())) { setTargetFilledStart(''); return; }
                  const year = newDate.getFullYear();
                  const month = String(newDate.getMonth() + 1).padStart(2, '0');
                  const day = String(newDate.getDate()).padStart(2, '0');
                  setTargetFilledStart(`${year}-${month}-${day}`);
                }}
                slotProps={{ textField: { fullWidth: true, size: 'small' } }}
              />
              <DatePicker
                label="Weekend End Date"
                disabled={Boolean(targetFilledDialog?.storedWeekend)}
                value={targetFilledEnd ? new Date(`${targetFilledEnd}T00:00:00`) : null}
                onChange={(newDate: Date | null) => {
                  if (!newDate || Number.isNaN(newDate.getTime())) { setTargetFilledEnd(''); return; }
                  const year = newDate.getFullYear();
                  const month = String(newDate.getMonth() + 1).padStart(2, '0');
                  const day = String(newDate.getDate()).padStart(2, '0');
                  setTargetFilledEnd(`${year}-${month}-${day}`);
                }}
                slotProps={{ textField: { fullWidth: true, size: 'small' } }}
              />
            </Box>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setTargetFilledDialog(null)} data-testid="target-filled-cancel-btn">Cancel</Button>
            <Button
              variant="contained"
              color="warning"
              onClick={confirmTargetFilled}
              disabled={!targetFilledStart || !targetFilledEnd}
              data-testid="target-filled-confirm-btn"
            >
              Confirm Target Weekend Unavailable
            </Button>
          </DialogActions>
        </Dialog>

      </Box>
    </LocalizationProvider>
  );
}

