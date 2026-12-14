import { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
} from '@mui/material';
import { Editor } from '@tinymce/tinymce-react';
import type { Igig } from 'src/providers/Data.provider';
import type { Iauth } from 'src/providers/Auth.provider';
import { generateStartingCaption, htmlCaptionToText, formatPlainDate } from './caption-generator';
import utils, { type AnnouncePayload, type AnnounceResponse } from './gigs.utils';

export interface PostedPictureInfo {
  postedDate: Date;
  dateLabel: string;
}

// An empty BackendUrl means same origin (production); the announce endpoint accepts only full addresses.
export const getDefaultPromoUrl = (): string => `${process.env.BackendUrl || window.location.origin}/gig/promo-default.jpg`;

export function formatPostedDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `posted ${formatPlainDate(d)}`;
}

export function getGigPostedPictures(gig: Igig | null): Map<string, PostedPictureInfo> {
  const map = new Map<string, PostedPictureInfo>();
  if (!gig) return map;

  const recordPost = (url?: string, at?: string | Date) => {
    if (!url || !url.trim()) return;
    const trimmedUrl = url.trim();
    const effectiveAt = at || gig.announcedAt || new Date();
    const dateObj = typeof effectiveAt === 'string' ? new Date(effectiveAt) : effectiveAt;
    if (!dateObj || Number.isNaN(dateObj.getTime())) return;

    const existing = map.get(trimmedUrl);
    if (!existing || dateObj.getTime() > existing.postedDate.getTime()) {
      map.set(trimmedUrl, {
        postedDate: dateObj,
        dateLabel: formatPostedDate(dateObj),
      });
    }
  };

  if (Array.isArray(gig.announcements)) {
    gig.announcements.forEach((a) => {
      recordPost(a.imageUrl, a.at);
    });
  }

  if (gig.announceImageUrl) {
    recordPost(gig.announceImageUrl, gig.announcedAt);
  }

  return map;
}

export function isPicturePosted(
  url: string,
  postedMap: Map<string, PostedPictureInfo>,
): boolean {
  if (postedMap.has(url)) return true;
  if (url.endsWith('/gig/promo-default.jpg')) {
    for (const key of postedMap.keys()) {
      if (key.endsWith('/gig/promo-default.jpg')) return true;
    }
  }
  return false;
}

export function getPicturePostedInfo(
  url: string,
  postedMap: Map<string, PostedPictureInfo>,
): PostedPictureInfo | undefined {
  if (postedMap.has(url)) return postedMap.get(url);
  if (url.endsWith('/gig/promo-default.jpg')) {
    for (const [key, value] of postedMap) {
      if (key.endsWith('/gig/promo-default.jpg')) return value;
    }
  }
  return undefined;
}

export function buildPictureStripUrls(
  gigs: Igig[] = [],
  defaultUrl: string = getDefaultPromoUrl(),
): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const normalizedDefault = (defaultUrl || '').trim();

  for (const g of gigs) {
    if (!g || typeof g.promoImageUrl !== 'string' || !g.promoImageUrl.trim()) continue;
    const validated = utils.validatePromoImageUrl(g.promoImageUrl);
    if (!validated.valid || !validated.url) continue;
    const url = validated.url;
    if (normalizedDefault && url === normalizedDefault) continue;
    if (!seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  }

  if (normalizedDefault) {
    urls.push(normalizedDefault);
  }

  return urls;
}

export function determineStartingImageUrl(
  gig: Igig | null,
  stripUrls: string[],
  postedMap: Map<string, PostedPictureInfo>,
): string {
  if (!gig) return '';

  const rawGigPromo = gig.promoImageUrl?.trim();
  const validatedPromo = rawGigPromo ? utils.validatePromoImageUrl(rawGigPromo) : null;
  const gigPromo = validatedPromo?.valid ? validatedPromo.url : '';

  // 1. Gig's own picture when unposted
  if (gigPromo && !isPicturePosted(gigPromo, postedMap)) {
    return gigPromo;
  }

  // 2. First unposted picture in the strip
  const firstUnposted = stripUrls.find((url) => !isPicturePosted(url, postedMap));
  if (firstUnposted) {
    return firstUnposted;
  }

  // 3. When every picture has been posted, the one posted longest ago
  let longestAgoUrl = '';
  let oldestTime = Infinity;

  for (const url of stripUrls) {
    const info = getPicturePostedInfo(url, postedMap);
    if (info) {
      const t = info.postedDate.getTime();
      if (t < oldestTime) {
        oldestTime = t;
        longestAgoUrl = url;
      }
    }
  }

  if (longestAgoUrl) {
    return longestAgoUrl;
  }

  return gigPromo || '';
}

type StatusSeverity = 'success' | 'warning' | 'error';

interface Status {
  message: string;
  severity: StatusSeverity;
}

const STATUS_COLORS: Record<StatusSeverity, { backgroundColor: string; color: string }> = {
  success: { backgroundColor: '#e8f5e9', color: '#2e7d32' },
  warning: { backgroundColor: '#fff3e0', color: '#8a4b00' },
  error: { backgroundColor: '#ffebee', color: '#c62828' },
};

// The duo's Facebook Page result, whatever happened on Instagram.
export function describePageResult({ facebook, requestFailure }: AnnounceResponse): Status {
  if (requestFailure === 'refused') {
    return { severity: 'error', message: 'Facebook Page: not posted, because the server refused the request.' };
  }
  if (requestFailure === 'unconfirmed') {
    return {
      severity: 'warning',
      message: 'Facebook Page: the server did not confirm the result, so the post is unconfirmed. '
        + 'Check the Page and Instagram before posting again.',
    };
  }
  if (!facebook) return { severity: 'warning', message: 'Facebook Page: no result was returned. Check the Page.' };
  if (facebook.state === 'posted') {
    const dropped = facebook.placeDropped ? ` without the location: ${facebook.placeDropped}` : '.';
    return { severity: 'success', message: `Facebook Page: posted${dropped}` };
  }
  if (facebook.state === 'unconfigured') return { severity: 'error', message: 'Facebook Page not configured' };
  if (facebook.state === 'unknown') {
    return {
      severity: 'warning',
      message: facebook.error || 'Facebook did not confirm the post. Check the Page before posting again.',
    };
  }
  return { severity: 'error', message: `Facebook Page error: ${facebook.error || 'the post failed'}` };
}

function StatusBanner({ message, severity }: Status) {
  return (
    <Box
      role="status"
      sx={{
        p: 1.5, mb: 2, borderRadius: '4px', fontWeight: 500, ...STATUS_COLORS[severity],
      }}
    >
      {message}
    </Box>
  );
}

export interface AnnounceGigDialogProps {
  gig: Igig | null;
  gigs?: Igig[];
  open: boolean;
  onClose: () => void;
  auth: Iauth;
  onSuccess?: (announcedAt: string) => void;
}

export function AnnounceGigDialog({
  gig,
  gigs,
  open,
  onClose,
  auth,
  onSuccess,
}: AnnounceGigDialogProps) {
  const [imageUrl, setImageUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [mariaTag, setMariaTag] = useState('chemmariasherman');
  const [venueTag, setVenueTag] = useState('');
  const [collaborator, setCollaborator] = useState('chemmariasherman');
  const [location, setLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccessfully, setSubmittedSuccessfully] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [statusSeverity, setStatusSeverity] = useState<'success' | 'error' | null>(null);
  const [pageStatus, setPageStatus] = useState<Status | null>(null);
  const [sendLocked, setSendLocked] = useState(false);
  const [failedUrls, setFailedUrls] = useState<string[]>([]);

  const captionEditedRef = useRef(false);
  const venueTagEditedRef = useRef(false);
  const locationEditedRef = useRef(false);
  const imageEditedRef = useRef(false);
  const hasSubmittedRef = useRef(false);
  const prevGigIdRef = useRef<string | null>(null);
  const prevOpenRef = useRef<boolean>(false);
  const announcementRef = useRef<{ request: string; id: string } | null>(null);

  const loadedGigs = gigs || [];
  const activeGig = (gigs && gig?._id ? gigs.find((g) => g._id === gig._id) : null) || gig;

  useEffect(() => {
    if (!open || !gig) {
      prevGigIdRef.current = null;
      prevOpenRef.current = false;
      imageEditedRef.current = false;
      return;
    }

    const isOpening = !prevOpenRef.current;
    const isGigSwitch = prevGigIdRef.current !== null && prevGigIdRef.current !== gig._id;

    prevOpenRef.current = true;
    prevGigIdRef.current = gig._id ?? null;

    if (!isOpening && !isGigSwitch) {
      return;
    }

    captionEditedRef.current = false;
    venueTagEditedRef.current = false;
    locationEditedRef.current = false;
    imageEditedRef.current = false;
    hasSubmittedRef.current = false;
    announcementRef.current = null;
    setPageStatus(null);
    setSendLocked(false);
    setFailedUrls([]);

    const defaultPhoto = getDefaultPromoUrl();
    const candidateUrls = buildPictureStripUrls(
      loadedGigs.length > 0 ? loadedGigs : (gig ? [gig] : []),
      defaultPhoto,
    );
    const postedPictures = getGigPostedPictures(gig);
    const initialImageUrl = determineStartingImageUrl(gig, candidateUrls, postedPictures);

    setImageUrl(initialImageUrl);
    setMariaTag('chemmariasherman');
    setVenueTag('');
    setCollaborator('chemmariasherman');
    setLocation('');
    setSubmitting(false);
    setSubmittedSuccessfully(false);
    setCopyMessage('');
    setStatusMessage('');
    setStatusSeverity(null);

    const initialCaption = generateStartingCaption(gig);
    setCaption(initialCaption);

    const resolvedVenueId = typeof gig.venueId === 'object' && gig.venueId !== null
      ? gig.venueId._id
      : (typeof gig.venueId === 'string' ? gig.venueId : null);

    if (resolvedVenueId && auth.token) {
      let isMounted = true;
      utils.fetchVenue(auth.token, resolvedVenueId).then((venue) => {
        if (!isMounted || !venue || hasSubmittedRef.current) return;
        if (!venueTagEditedRef.current) {
          if (venue.instagramUsername) {
            setVenueTag(venue.instagramUsername);
          } else {
            setVenueTag('');
          }
        }
        if (!locationEditedRef.current) {
          if (venue.facebookPageId) {
            setLocation(venue.facebookPageId);
          } else {
            setLocation('');
          }
        }
        if (!captionEditedRef.current && venue.website) {
          setCaption(generateStartingCaption(gig, { venueWebsite: venue.website }));
        }
      }).catch(() => {});
      return () => {
        isMounted = false;
      };
    }
  }, [open, gig?._id, auth.token]);

  useEffect(() => {
    if (!open || !gig || hasSubmittedRef.current || imageEditedRef.current) return;
    const defaultPhoto = getDefaultPromoUrl();
    const candidateUrls = buildPictureStripUrls(
      loadedGigs.length > 0 ? loadedGigs : [gig],
      defaultPhoto,
    );
    const postedPictures = getGigPostedPictures(activeGig);
    const startingUrl = determineStartingImageUrl(activeGig, candidateUrls, postedPictures);
    if (startingUrl) {
      setImageUrl(startingUrl);
    }
  }, [open, gig?._id, gigs]);

  const imageValidation = utils.validatePromoImageUrl(imageUrl);

  const handleConfirm = async () => {
    if (!gig?._id || !imageValidation.valid) return;
    setSubmitting(true);
    setStatusMessage('');
    setStatusSeverity(null);
    setPageStatus(null);

    const content: Omit<AnnouncePayload, 'announcementId'> = {
      caption,
      imageUrl: imageValidation.url || undefined,
      userTags: [mariaTag.trim(), venueTag.trim()],
      collaborators: collaborator.trim() ? [collaborator.trim()] : [],
      locationId: location.trim() || undefined,
    };

    // The same request keeps its ID when it is sent again; a changed one gets a new ID.
    const request = JSON.stringify(content);
    if (announcementRef.current?.request !== request) {
      announcementRef.current = { request, id: crypto.randomUUID() };
    }

    const res = await utils.announceGig(auth.token, gig._id, {
      announcementId: announcementRef.current.id, ...content,
    });
    setSubmitting(false);
    setPageStatus(describePageResult(res));

    const instagramPosted = Boolean(res.ok || res.instagram?.ok);
    const posted = instagramPosted || res.facebook?.state === 'posted';
    // The server does not yet refuse a repeat, so allow another press only when
    // Instagram reported no post and the Page certainly has none.
    const pageHasNoPost = res.requestFailure === 'refused'
      || res.facebook?.state === 'failed' || res.facebook?.state === 'unconfigured';
    if (instagramPosted || !pageHasNoPost) {
      hasSubmittedRef.current = true;
      setSendLocked(true);
    }
    if (posted) {
      setSubmittedSuccessfully(true);
      onSuccess?.(new Date().toISOString());
    }

    if (instagramPosted) {
      setStatusSeverity('success');
      if (res.instagram?.locationDropped) {
        const dropReason = res.instagram.locationDropped ? `: ${res.instagram.locationDropped}` : '';
        setStatusMessage(`Posted without the location: Instagram refused it${dropReason}`);
      } else {
        setStatusMessage('Gig announced successfully to Instagram!');
      }
    } else {
      setStatusSeverity('error');
      const errText = res.instagram?.error || res.message || 'Instagram announce failed';
      setStatusMessage(`Instagram error: ${errText}`);
    }
  };

  const handleCopyCaption = async () => {
    const plainText = htmlCaptionToText(caption);
    try {
      await navigator.clipboard.writeText(plainText);
      setCopyMessage('Caption copied to clipboard!');
    } catch (_e) {
      setCopyMessage('Failed to copy caption');
    }
  };

  const handleDownloadPicture = () => {
    if (!gig?._id) return;
    utils.downloadAnnounceImage(gig._id);
  };

  const handleOpenFacebook = () => {
    window.open('https://www.facebook.com/', '_blank', 'noopener,noreferrer');
  };

  if (!open || !gig) return null;

  const defaultPhoto = getDefaultPromoUrl();
  const candidateUrls = buildPictureStripUrls(
    loadedGigs.length > 0 ? loadedGigs : (activeGig ? [activeGig] : []),
    defaultPhoto,
  );
  const postedPictures = getGigPostedPictures(activeGig);
  const stripItems = candidateUrls.filter((url) => !failedUrls.includes(url));

  return (
    <Dialog
      open={open}
      onClose={submitting ? undefined : onClose}
      maxWidth="md"
      fullWidth
      aria-labelledby="announce-dialog-title"
    >
      <DialogTitle id="announce-dialog-title">
        Announce Gig to Instagram
      </DialogTitle>
      <DialogContent dividers>
        {statusMessage && <StatusBanner message={statusMessage} severity={statusSeverity ?? 'error'} />}
        {pageStatus && <StatusBanner {...pageStatus} />}

        {submittedSuccessfully && (
          <Box
            sx={{
              p: 2,
              mb: 2,
              borderRadius: '4px',
              backgroundColor: 'rgba(0, 0, 0, 0.04)',
              border: '1px solid #e0e0e0',
            }}
          >
            <Box sx={{ fontWeight: 600, mb: 1, fontSize: '14px' }}>Facebook</Box>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button
                variant="outlined"
                size="small"
                id="announce-copy-caption-button"
                onClick={handleCopyCaption}
              >
                Copy caption
              </Button>
              <Button
                variant="outlined"
                size="small"
                id="announce-download-picture-button"
                onClick={handleDownloadPicture}
              >
                Download picture
              </Button>
              <Button
                variant="outlined"
                size="small"
                id="announce-open-facebook-button"
                onClick={handleOpenFacebook}
              >
                Open Facebook
              </Button>
            </Box>
            {copyMessage && (
              <Box sx={{ mt: 1, fontSize: '13px', color: 'success.main' }}>
                {copyMessage}
              </Box>
            )}
          </Box>
        )}

        <Box sx={{ mb: 2 }}>
          {imageValidation.valid && imageValidation.url ? (
            <Box sx={{ textAlign: 'center', mb: 1 }}>
              <img
                src={imageValidation.url}
                alt="Promo preview"
                style={{
                  maxHeight: '140px',
                  maxWidth: '100%',
                  objectFit: 'contain',
                  borderRadius: '4px',
                }}
              />
            </Box>
          ) : !imageUrl.trim() ? (
            <Box
              sx={{
                p: 2,
                mb: 1,
                textAlign: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.04)',
                borderRadius: '4px',
                fontSize: '13px',
                fontStyle: 'italic',
                color: 'text.secondary',
              }}
            >
              Default Josh &amp; Maria photo will be used
            </Box>
          ) : null}

          <TextField
            fullWidth
            size="small"
            label="Image URL"
            id="announce-image-url"
            value={imageUrl}
            error={Boolean(imageValidation.error)}
            onChange={(e) => {
              imageEditedRef.current = true;
              setImageUrl(e.target.value);
            }}
            helperText={imageValidation.error || 'Public image URL (optional — leave blank for default photo)'}
          />

          {stripItems.length > 0 && (
            <Box
              id="announce-picture-strip"
              data-testid="announce-picture-strip"
              aria-label="Picture strip"
              sx={{
                display: 'flex',
                gap: 1.5,
                overflowX: 'auto',
                pt: 1.5,
                pb: 1,
                alignItems: 'flex-start',
              }}
            >
              {stripItems.map((itemUrl, index) => {
                const isSelected = imageUrl.trim() === itemUrl;
                const postedInfo = getPicturePostedInfo(itemUrl, postedPictures);
                const isDefault = itemUrl.endsWith('/gig/promo-default.jpg');
                const label = isDefault ? 'Default photo' : `Picture ${index + 1}`;

                return (
                  <button
                    key={itemUrl}
                    type="button"
                    onClick={() => {
                      imageEditedRef.current = true;
                      setImageUrl(itemUrl);
                    }}
                    aria-label={postedInfo ? `${label} (${postedInfo.dateLabel})` : label}
                    data-testid={`picture-strip-item-${index}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      background: 'none',
                      border: isSelected ? '2px solid #1976d2' : '1px solid #ccc',
                      borderRadius: '6px',
                      padding: '4px',
                      cursor: 'pointer',
                      flexShrink: 0,
                      width: '74px',
                      outline: 'none',
                    }}
                  >
                    {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
                    <img
                      src={itemUrl}
                      alt={isDefault ? 'Default promo photo' : `Picture option ${index + 1}`}
                      onError={() => {
                        setFailedUrls((prev) => (prev.includes(itemUrl) ? prev : [...prev, itemUrl]));
                      }}
                      style={{
                        width: '64px',
                        height: '64px',
                        objectFit: 'cover',
                        borderRadius: '4px',
                      }}
                    />
                    {postedInfo?.dateLabel && (
                      <Box
                        component="span"
                        sx={{
                          fontSize: '11px',
                          color: 'text.secondary',
                          textAlign: 'center',
                          mt: 0.5,
                          lineHeight: 1.2,
                          wordBreak: 'break-word',
                        }}
                      >
                        {postedInfo.dateLabel}
                      </Box>
                    )}
                  </button>
                );
              })}
            </Box>
          )}
        </Box>

        <Box sx={{ mb: 2 }}>
          <p style={{ margin: '0 0 6px 0', fontWeight: 'bold' }}>Caption</p>
          <Editor
            id="announce-caption"
            value={caption}
            tinymceScriptSrc="/tinymce/tinymce.min.js"
            licenseKey="gpl"
            init={{
              menubar: false,
              plugins: [
                'advlist', 'autolink', 'lists', 'link', 'charmap', 'preview', 'anchor',
                'searchreplace', 'visualblocks', 'code', 'fullscreen',
                'insertdatetime', 'help', 'wordcount',
              ],
              toolbar:
                'undo redo | formatselect | bold italic backcolor forecolor |'
                + 'alignleft aligncenter alignright alignjustify |'
                + 'bullist numlist outdent indent | removeformat | help',
            }}
            onEditorChange={(newCaption: string) => {
              captionEditedRef.current = true;
              setCaption(newCaption);
            }}
          />
        </Box>

        <Box sx={{ display: 'flex', gap: 2 }}>
          <TextField
            fullWidth
            size="small"
            label="Maria Sherman Instagram Tag"
            id="announce-tag-maria"
            value={mariaTag}
            onChange={(e) => setMariaTag(e.target.value.replace(/^@/, ''))}
            helperText="Position: 25% across, 85% down"
          />
          <TextField
            fullWidth
            size="small"
            label="Venue Instagram Tag"
            id="announce-tag-venue"
            value={venueTag}
            onChange={(e) => {
              venueTagEditedRef.current = true;
              setVenueTag(e.target.value.replace(/^@/, ''));
            }}
            helperText="Position: 75% across, 85% down"
          />
        </Box>

        <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
          <TextField
            fullWidth
            size="small"
            label="Collaborator"
            id="announce-collaborator"
            value={collaborator}
            onChange={(e) => setCollaborator(e.target.value.replace(/^@/, ''))}
            helperText="Instagram collaborator (default: chemmariasherman)"
          />
          <TextField
            fullWidth
            size="small"
            label="Location"
            id="announce-location"
            value={location}
            onChange={(e) => {
              locationEditedRef.current = true;
              setLocation(e.target.value);
            }}
            helperText="Facebook Page ID (from venue record)"
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>
          {sendLocked ? 'Close' : 'Cancel'}
        </Button>
        <Button
          variant="contained"
          color="primary"
          id="announce-confirm-button"
          disabled={submitting || !caption.trim() || sendLocked || !imageValidation.valid}
          onClick={handleConfirm}
        >
          {submitting ? 'Confirming...' : 'Confirm'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default AnnounceGigDialog;
