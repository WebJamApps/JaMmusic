import { stripHtmlTags } from 'src/lib/stripHtmlTags';
import type { GridColDef, GridRenderCellParams, GridRowParams } from '@mui/x-data-grid';
import HtmlReactParser from 'html-react-parser';
import scc from 'socketcluster-client';
import commonUtils from 'src/lib/utils';
import { customFetch } from 'src/lib/fetch.utils';
import { formatInVenueTimeZone } from 'src/lib/venueTimezone';
import type { Iauth } from 'src/providers/Auth.provider';
import type { Igig } from 'src/providers/Data.provider';
import { defaultGig } from 'src/providers/fetchGigs';
import adminVenuesUtils, { type Ivenue } from 'src/containers/AdminVenues/admin-venues.utils';

import { validateVenueFields } from 'src/containers/AdminVenues/venue-shared.utils';

export type { Igig, GigAnnouncement } from 'src/providers/Data.provider';
export type GigOpResult = 'success' | 'error' | 'unconfirmed';

// eslint-disable-next-line max-len
const usStateOptions = ['Alabama', 'Alaska', 'American Samoa', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Federated States of Micronesia', 'Florida', 'Georgia', 'Guam', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Marshall Islands', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Northern Mariana Islands', 'Ohio', 'Oklahoma', 'Oregon', 'Palau', 'Pennsylvania', 'Puerto Rico', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virgin Island', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];

const createGig = async (
  getGigs: () => void,
  setShowDialog: (arg0: boolean) => void,
  datetime: Date | null,
  venue: string,
  city: string,
  usState: string,
  tickets: string,
  auth: Iauth,
  duration: number,
  promoImageUrl: string,
  venueId?: string | null,
  onError?: (message: string) => void,
): Promise<GigOpResult> => {
  let socket: scc.AGClientSocket | undefined;
  try {
    const { token } = auth;
    const gig = {
      datetime, venue, tickets, city, usState, duration, promoImageUrl, artist: 'jammusic', venueId: venueId || undefined,
    };
    socket = scc.create({
      hostname: process.env.SCS_HOST,
      port: Number(process.env.SCS_PORT),
      autoConnect: true,
      secure: process.env.SOCKETCLUSTER_SECURE !== 'false',
    });

    const errorConsumer = socket.receiver('socketError').createConsumer();
    const successConsumer = socket.subscribe('gigCreated').createConsumer();

    socket.transmit('newGig', { gig, token });

    const waitForError = async (): Promise<{ kind: 'error'; message: string }> => {
      const { value } = await errorConsumer.next();
      const msg = (value as { newGig?: string; message?: string } | undefined)?.newGig
        || (value as { message?: string } | undefined)?.message;
      return { kind: 'error', message: msg || 'Unknown error' };
    };

    // Note: Success channels are broadcast and don't include an op correlation ID;
    // the consumer treats the next broadcast as this op's result.
    const waitForSuccess = async (): Promise<{ kind: 'success' }> => {
      await successConsumer.next();
      return { kind: 'success' };
    };

    const waitForTimeout = async (): Promise<{ kind: 'timeout' }> => {
      await commonUtils.delay(5);
      return { kind: 'timeout' };
    };

    const result = await Promise.race([
      waitForError(),
      waitForSuccess(),
      waitForTimeout(),
    ]);

    if (result.kind === 'error') {
      onError?.(result.message);
      commonUtils.notify('Error creating gig', result.message, 'danger');
      return 'error';
    }

    if (result.kind === 'success') {
      setShowDialog(false);
      getGigs();
      return 'success';
    }

    setShowDialog(false);
    getGigs();
    commonUtils.notify('Create gig', "Couldn't confirm — list refreshed", 'info');
    return 'unconfirmed';
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save gig';
    onError?.(message);
    commonUtils.notify('Error creating gig', message, 'danger');
    return 'error';
  } finally {
    if (socket) socket.disconnect();
  }
};

const updateGig = async (
  getGigs: () => void,
  setEditGig: (arg0: typeof defaultGig) => void,
  setEditChanged: (arg0: boolean) => void,
  editGig: typeof defaultGig,
  token: string,
  onError?: (message: string) => void,
): Promise<GigOpResult> => {
  let socket: scc.AGClientSocket | undefined;
  try {
    const gig: Igig = { ...editGig, artist: 'jammusic' };
    delete gig.date;
    delete gig.time;
    delete gig.location;
    delete gig._id;
    if (gig.venueId && typeof gig.venueId === 'object') {
      gig.venueId = gig.venueId._id;
    }
    socket = scc.create({
      hostname: process.env.SCS_HOST,
      port: Number(process.env.SCS_PORT),
      autoConnect: true,
      secure: process.env.SOCKETCLUSTER_SECURE !== 'false',
    });

    const errorConsumer = socket.receiver('socketError').createConsumer();
    const successConsumer = socket.subscribe('gigUpdated').createConsumer();

    socket.transmit('editGig', { gigId: editGig._id, gig, token });

    const waitForError = async (): Promise<{ kind: 'error'; message: string }> => {
      const { value } = await errorConsumer.next();
      const msg = (value as { editGig?: string; message?: string } | undefined)?.editGig
        || (value as { message?: string } | undefined)?.message;
      return { kind: 'error', message: msg || 'Unknown error' };
    };

    // Note: Success channels are broadcast and don't include an op correlation ID;
    // the consumer treats the next broadcast as this op's result.
    const waitForSuccess = async (): Promise<{ kind: 'success' }> => {
      await successConsumer.next();
      return { kind: 'success' };
    };

    const waitForTimeout = async (): Promise<{ kind: 'timeout' }> => {
      await commonUtils.delay(5);
      return { kind: 'timeout' };
    };

    const result = await Promise.race([
      waitForError(),
      waitForSuccess(),
      waitForTimeout(),
    ]);

    if (result.kind === 'error') {
      onError?.(result.message);
      commonUtils.notify('Error updating gig', result.message, 'danger');
      return 'error';
    }

    if (result.kind === 'success') {
      setEditGig(defaultGig);
      setEditChanged(false);
      getGigs();
      return 'success';
    }

    setEditGig(defaultGig);
    setEditChanged(false);
    getGigs();
    commonUtils.notify('Update gig', "Couldn't confirm — list refreshed", 'info');
    return 'unconfirmed';
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save gig';
    onError?.(message);
    commonUtils.notify('Error updating gig', message, 'danger');
    return 'error';
  } finally {
    if (socket) socket.disconnect();
  }
};

const clickToEdit = (
  setEditGig: (arg0: GridRowParams['row']) => void,
  isAdmin: boolean,
  rowData: GridRowParams['row'],
) => {
  if (isAdmin) { setEditGig(rowData); }
};

export interface PromoImageUrlValidation {
  valid: boolean;
  url: string;
  error?: string;
}

export const PROMO_IMAGE_URL_ERROR = 'Enter a valid http:// or https:// image URL, or leave blank for the default photo.';

export const validatePromoImageUrl = (rawUrl?: string | null): PromoImageUrlValidation => {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) {
    return { valid: true, url: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: trimmed, error: PROMO_IMAGE_URL_ERROR };
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
    return { valid: false, url: trimmed, error: PROMO_IMAGE_URL_ERROR };
  }
  if (parsed.hostname.toLowerCase() === 'dl.dropboxuser.com') {
    parsed.hostname = 'dl.dropboxusercontent.com';
    return { valid: true, url: parsed.href };
  }
  return { valid: true, url: trimmed };
};

const checkNewDisabled = (
  dateTime: Date | null,
  path: 'existing' | 'new' | 'none',
  venueId: string | null,
  venue: string,
  inlineName: string,
  inlineCity: string,
  inlineState: string,
  inlineAddress = '',
  inlineZipCode = '',
  inlineWebsite = '',
  promoImageUrl = '',
) => {
  if (!dateTime) return true;
  if (!validatePromoImageUrl(promoImageUrl).valid) return true;
  if (path === 'existing') {
    return !venueId;
  }
  if (path === 'new') {
    return !validateVenueFields({
      name: inlineName, city: inlineCity, usState: inlineState,
      address: inlineAddress, zipCode: inlineZipCode, website: inlineWebsite,
    }, { mode: 'create' }).valid;
  }
  if (path === 'none') {
    return !venue || venue.trim() === '' || venue.trim() === '<p></p>';
  }
  return true;
};

const checkUpdateDisabled = (
  editGig: GridRowParams['row'],
  editChanged: boolean,
  path: 'existing' | 'new' | 'none',
  venueId: string | null,
  venue: string,
  inlineName: string,
  inlineCity: string,
  inlineState: string,
  inlineAddress = '',
  inlineZipCode = '',
  inlineWebsite = '',
  promoImageUrl = '',
) => {
  if (!editChanged) return true;
  if (!editGig.datetime) return true;
  if (!validatePromoImageUrl(promoImageUrl).valid) return true;
  if (path === 'existing') {
    return !venueId;
  }
  if (path === 'new') {
    return !validateVenueFields({
      name: inlineName, city: inlineCity, usState: inlineState,
      address: inlineAddress, zipCode: inlineZipCode, website: inlineWebsite,
    }, { mode: 'create' }).valid;
  }
  if (path === 'none') {
    return !venue || venue.trim() === '' || venue.trim() === '<p></p>';
  }
  return true;
};

async function deleteGig(
  gigId: string,
  getGigs: () => void,
  setEditGig: (arg0: typeof defaultGig) => void,
  setEditChanged: (arg0: boolean) => void,
  token: string,
): Promise<GigOpResult> { // eslint-disable-next-line no-restricted-globals
  const result = confirm('Deleting Gig, are you sure?');// eslint-disable-line no-alert
  if (result) {
    let socket: scc.AGClientSocket | undefined;
    try {
      socket = scc.create({
        hostname: process.env.SCS_HOST,
        port: Number(process.env.SCS_PORT),
        autoConnect: true,
        secure: process.env.SOCKETCLUSTER_SECURE !== 'false',
      });
      const gig = { gigId };

      const errorConsumer = socket.receiver('socketError').createConsumer();
      const successConsumer = socket.subscribe('gigDeleted').createConsumer();

      socket.transmit('deleteGig', { gig, token });

      const waitForError = async (): Promise<{ kind: 'error'; message: string }> => {
        const { value } = await errorConsumer.next();
        const msg = (value as { deleteGig?: string; message?: string } | undefined)?.deleteGig
          || (value as { message?: string } | undefined)?.message;
        return { kind: 'error', message: msg || 'Unknown error' };
      };

      // Note: Success channels are broadcast and don't include an op correlation ID;
      // the consumer treats the next broadcast as this op's result.
      const waitForSuccess = async (): Promise<{ kind: 'success' }> => {
        await successConsumer.next();
        return { kind: 'success' };
      };

      const waitForTimeout = async (): Promise<{ kind: 'timeout' }> => {
        await commonUtils.delay(5);
        return { kind: 'timeout' };
      };

      const res = await Promise.race([
        waitForError(),
        waitForSuccess(),
        waitForTimeout(),
      ]);

      if (res.kind === 'error') {
        commonUtils.notify('Error deleting gig', res.message, 'danger');
        return 'error';
      }

      if (res.kind === 'success') {
        setEditGig(defaultGig);
        setEditChanged(false);
        getGigs();
        return 'success';
      }

      setEditGig(defaultGig);
      setEditChanged(false);
      getGigs();
      commonUtils.notify('Delete gig', "Couldn't confirm — list refreshed", 'info');
      return 'unconfirmed';
    } catch (err) {
      commonUtils.notify('Error deleting gig', (err as Error).message, 'danger');
      return 'error';
    } finally {
      if (socket) socket.disconnect();
    }
  }
  return 'error';
}

export const orderGigs = (
  iGigs: Igig[] | null,
  setGigsInOrder: { (arg0: Igig[]): void; },
  setPageSize: (arg0: number) => void,
) => {
  if (!iGigs) return;
  const gigs = iGigs.map((g, i) => ({ ...g, id: i }));
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const current = now.toISOString();
  const futureGigs = gigs.filter((g) => typeof g.datetime === 'string' && (g.datetime as string) >= current);
  const pastGigs = gigs.filter((g) => typeof g.datetime === 'string' && (g.datetime as string) < current);
  const sortedFuture = futureGigs.sort((a, b) => {
    if (a.datetime && b.datetime) {
      if (a.datetime > b.datetime) return 1;
      if (a.datetime < b.datetime) return -1;
    }
    return 0;
  });
  sortedFuture.push({
    ...defaultGig, venue: 'Our Past Performances', id: 999, tickets: ' ',
  });
  setGigsInOrder(sortedFuture.concat(pastGigs));
  // Default page size — the grid paginates; the "Our Past Performances" separator
  // and the (often many) past gigs are reachable via the now-working paginator,
  // and the user can bump the page size via the grid's options.
  setPageSize(10);
};

// Rendered in the gig's venue timezone (#1222) rather than the viewer's
// browser timezone, via the shared `formatInVenueTimeZone` (falls back to the
// browser's local zone when the gig has no usState — the prior behavior).
// Formats as short weekday and date, such as "Sat Nov 14".
const makeDateValue = (datetime: string | Date, usState?: string) => {
  if (!datetime) return '';
  const formatted = formatInVenueTimeZone(datetime, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }, usState);
  return formatted.replace(/^([A-Za-z]+),/, '$1');
};

const makeShortDateValue = (datetime: string | Date, usState?: string) => formatInVenueTimeZone(
  datetime,
  { year: '2-digit', month: 'numeric', day: 'numeric' },
  usState,
);

const makeTimeValue = (datetime: string | Date, usState?: string) => formatInVenueTimeZone(
  datetime,
  { hour: 'numeric', minute: '2-digit' },
  usState,
);

// With a duration (hours) the Time column becomes a range "8:00 AM to 5:00 PM";
// with no duration it stays the start time alone.
const makeTimeRange = (datetime: string | Date, duration?: number, usState?: string) => {
  const start = makeTimeValue(datetime, usState);
  if (!duration || duration <= 0) return start;
  const dt = typeof datetime === 'string' ? new Date(datetime) : datetime;
  const end = new Date(dt.getTime() + duration * 60 * 60 * 1000);
  return `${start} to ${makeTimeValue(end.toISOString(), usState)}`;
};

const makeVenueValue = (value: string) => {
  const parsed = HtmlReactParser(value);
  if (value === 'Our Past Performances') return <span className="ourPastPerformances">{parsed}</span>;
  return <div>{parsed}</div>;
};

export const normalizeUrl = (url: string): string => {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
};

export const normalizeTextForComparison = (text?: string): string => {
  if (!text) return '';
  return stripHtmlTags(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

export const isFreeTextRenderable = (venue?: string, linkedName?: string): boolean => {
  if (!venue || venue === '<p></p>' || venue.trim() === '') return false;
  const normalizedFreeText = normalizeTextForComparison(venue);
  if (!normalizedFreeText) return false;
  const normalizedVenueName = normalizeTextForComparison(linkedName);
  return normalizedFreeText !== normalizedVenueName;
};

export const renderVenue = (row?: Igig | null, fallbackValue?: string) => {
  if (!row) {
    return makeVenueValue(fallbackValue || '');
  }
  const { venue, venueId } = row;
  if (venue === 'Our Past Performances') {
    return <span className="ourPastPerformances">{HtmlReactParser(venue)}</span>;
  }
  if (venueId && typeof venueId === 'object') {
    const { name, website } = venueId;
    const hrefUrl = website ? normalizeUrl(website) : '';
    const resolvedLink = hrefUrl ? (
      <a
        href={hrefUrl}
        target="_blank"
        rel="noopener"
        style={{ fontWeight: 'bold', textDecoration: 'underline' }}
        onClick={(e) => e.stopPropagation()}
      >
        {name}
      </a>
    ) : (
      <span style={{ fontWeight: 'bold' }}>{name}</span>
    );
    return (
      <div>
        <div>
          {resolvedLink}
        </div>
        {isFreeTextRenderable(venue, name) && (
          <div style={{ fontSize: '0.875rem', marginTop: '4px', opacity: 0.9 }}>
            {HtmlReactParser(venue)}
          </div>
        )}
      </div>
    );
  }
  return <div>{HtmlReactParser(venue || '')}</div>;
};

const renderVenueCell = (params?: GridRenderCellParams | { row?: Igig | null; value?: unknown }) => (
  renderVenue(params?.row, typeof params?.value === 'string' ? params.value : undefined)
);

const makeVenue = (isMobile = false): GridColDef => (
  {
    field: 'venue',
    headerName: 'Venue',
    width: isMobile ? 220 : undefined,
    minWidth: 160,
    flex: 2,
    resizable: false,
    editable: false,
    renderCell: (params: GridRenderCellParams) => renderVenueCell(params),
  }
);

export const renderLocation = (row?: Igig | null) => {
  if (!row) return '';
  const {
    location, city, usState, venueId,
  } = row;
  if (location) return location;
  const isVenueObj = venueId && typeof venueId === 'object';
  const venueAddress = isVenueObj && venueId.address ? venueId.address.trim() : '';
  const resolvedCity = isVenueObj ? (venueId.city || '') : (city || '');
  const resolvedState = isVenueObj ? (venueId.usState || '') : (usState || '');
  const venueName = isVenueObj ? (venueId.name || '') : '';

  if (isVenueObj && venueAddress) {
    const mapUrl = adminVenuesUtils.getGoogleMapsUrl(venueAddress, resolvedCity, resolvedState);
    const line2 = resolvedCity && resolvedState ? `${resolvedCity}, ${resolvedState}` : (resolvedCity || resolvedState || '');
    return (
      <a
        href={mapUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${venueName || 'venue'} in Google Maps`}
        style={{ textDecoration: 'underline' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>{venueAddress}</div>
        {line2 ? <div>{line2}</div> : null}
      </a>
    );
  }

  if (resolvedCity) return resolvedState ? `${resolvedCity}, ${resolvedState}` : resolvedCity;
  return resolvedState || '';
};

export const getCardColumnCount = (width: number): number => {
  if (width < 600) return 1;
  return 2;
};

export const isUpcomingGig = (gig?: Igig | null, now: Date = new Date()): boolean => {
  if (!gig || !gig.datetime || gig.id === 999 || gig.venue === 'Our Past Performances') return false;
  const startOfDay = new Date(now);
  startOfDay.setDate(startOfDay.getDate() - 1);
  const iso = typeof gig.datetime === 'string' ? gig.datetime : new Date(gig.datetime).toISOString();
  return iso >= startOfDay.toISOString();
};

export const isWithin10Days = (datetime?: string | Date | null, now: Date = new Date()): boolean => {
  if (!datetime) return false;
  const gigDate = typeof datetime === 'string' ? new Date(datetime) : datetime;
  const gigTime = gigDate.getTime();
  const nowTime = now.getTime();
  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
  const oneDayMs = 24 * 60 * 60 * 1000;
  const diff = gigTime - nowTime;
  return diff <= tenDaysMs && diff >= -oneDayMs;
};

export const fetchVenue = async (token: string, venueId: string): Promise<Ivenue | null> => {
  try {
    const res = await customFetch(`${process.env.BackendUrl}/venue/${venueId}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    return await res.json() as Ivenue;
  } catch {
    return null;
  }
};

export interface AnnouncePayload {
  // The server posts to the duo's Facebook Page only when it receives one.
  announcementId: string;
  caption: string;
  imageUrl?: string;
  userTags: string[];
  collaborators?: string[];
  locationId?: string;
}

export interface FacebookPageResult {
  state: 'posted' | 'failed' | 'unconfigured' | 'unknown';
  id?: string;
  error?: string;
  placeDropped?: string;
}

export interface AnnounceResponse {
  ok: boolean;
  message?: string;
  instagram?: {
    ok: boolean;
    id?: string;
    error?: string;
    locationDropped?: string;
  };
  facebook?: FacebookPageResult;
  // 'refused': the server turned the request away before posting. 'unconfirmed': nothing
  // shows that, so the posts may or may not have gone out.
  requestFailure?: 'refused' | 'unconfirmed';
}

export const announceGig = async (
  token: string,
  gigId: string,
  payload: AnnouncePayload,
): Promise<AnnounceResponse> => {
  try {
    const res = await customFetch(`${process.env.BackendUrl}/gig/${gigId}/announce`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json() as Omit<AnnounceResponse, 'ok' | 'requestFailure'>;
    if (!res.ok) {
      const errorMsg = data.instagram?.error || data.message || `Server error (${res.status})`;
      // Only a 4xx shows the request was turned away; a server error can follow a post.
      const requestFailure = res.status >= 400 && res.status < 500 ? 'refused' : 'unconfirmed';
      return {
        ok: false, message: errorMsg, instagram: { ok: false, error: errorMsg }, requestFailure,
      };
    }
    return { ok: Boolean(data.instagram?.ok), ...data };
  } catch (err) {
    const msg = (err as Error).message || 'Network error';
    return {
      ok: false, message: msg, instagram: { ok: false, error: msg }, requestFailure: 'unconfirmed',
    };
  }
};

export const downloadAnnounceImage = (gigId: string): void => {
  const url = `${process.env.BackendUrl}/gig/${gigId}/announce-image.jpg`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `gig-${gigId}-announce.jpg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};

export default {
  makeVenue,
  makeVenueValue,
  makeDateValue,
  makeShortDateValue,
  makeTimeValue,
  makeTimeRange,
  createGig,
  updateGig,
  clickToEdit,
  checkNewDisabled,
  checkUpdateDisabled,
  deleteGig,
  orderGigs,
  usStateOptions,
  normalizeUrl,
  validatePromoImageUrl,
  PROMO_IMAGE_URL_ERROR,
  normalizeTextForComparison,
  isFreeTextRenderable,
  renderVenue,
  renderVenueCell,
  renderLocation,
  getCardColumnCount,
  isUpcomingGig,
  isWithin10Days,
  fetchVenue,
  announceGig,
  downloadAnnounceImage,
};
