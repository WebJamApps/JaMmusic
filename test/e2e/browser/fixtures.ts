import { expect, type Page, type Route, type WebSocketRoute } from '@playwright/test';
import {
  BACKEND_ORIGIN,
  FIXTURE_GIGS,
  FIXTURE_GRAPHQL_RESPONSE,
  FIXTURE_SONGS,
  FIXTURE_USER,
  FIXTURE_VENUES,
  PREVIEW_ORIGINS,
  type LocalSiteSpec,
} from './sites';

export interface AttemptedWrite {
  transport: 'http' | 'ws';
  method: string;
  url: string;
  body?: unknown;
}

export interface MockBackendOptions {
  gigs?: Record<string, unknown>[];
  songs?: Record<string, unknown>[];
  venues?: Record<string, unknown>[];
  allowWrites?: boolean;
}

export interface MockBackendRecorder {
  attemptedWrites: AttemptedWrite[];
  unexpectedRequests: string[];
  blockedThirdParty: string[];
  inquirySubmissions: unknown[];
}

interface SocketPacket {
  event?: string;
  cid?: number;
  data?: unknown;
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};

function handleSocket(
  socket: WebSocketRoute,
  gigs: Record<string, unknown>[],
  attemptedWrites: AttemptedWrite[],
) {
  socket.onMessage((raw) => {
    if (typeof raw !== 'string') return;
    if (raw === '#1') {
      socket.send('#2');
      return;
    }
    if (!raw.startsWith('{')) return;
    let packet: SocketPacket;
    try {
      packet = JSON.parse(raw) as SocketPacket;
    } catch {
      return;
    }
    if (packet.event === '#handshake') {
      socket.send(JSON.stringify({
        rid: packet.cid,
        data: { id: 'browser-fixture', pingTimeout: 20000, isAuthenticated: false },
      }));
    } else if (packet.event === '#subscribe') {
      socket.send(JSON.stringify({ rid: packet.cid }));
    } else if (packet.event === 'initial message') {
      socket.send(JSON.stringify({ event: 'allGigs', data: gigs }));
      socket.send(JSON.stringify({ event: 'allPics', data: [] }));
    } else if (packet.event === 'newGig' || packet.event === 'editGig' || packet.event === 'deleteGig') {
      attemptedWrites.push({ transport: 'ws', method: packet.event, url: 'ws://localhost:8000', body: packet.data });
      socket.send(JSON.stringify({ event: 'socketError', data: { message: 'Writes blocked in browser fixture' } }));
    }
  });
}

function resolveBackendRoute(
  pathname: string,
  method: string,
  gigs: Record<string, unknown>[],
  songs: Record<string, unknown>[],
  venues: Record<string, unknown>[],
  postBody: unknown,
  recorder: MockBackendRecorder,
): { status: number; body: unknown } | null {
  if (pathname === '/inquiry' && method === 'POST') {
    recorder.inquirySubmissions.push(postBody);
    return { status: 200, body: { ok: true, message: 'Thank you for your message.' } };
  }
  if (method !== 'GET' && method !== 'HEAD') {
    recorder.attemptedWrites.push({ transport: 'http', method, url: `${BACKEND_ORIGIN}${pathname}`, body: postBody });
    return null;
  }
  if (pathname.startsWith('/user/')) return { status: 200, body: FIXTURE_USER };
  if (pathname === '/song' || pathname.startsWith('/song/')) return { status: 200, body: songs };
  if (pathname === '/tour' || pathname.startsWith('/tour/')) return { status: 200, body: gigs };
  if (pathname === '/venue' || pathname.startsWith('/venue/')) return { status: 200, body: venues };
  if (pathname === '/picture' || pathname.startsWith('/picture/')) return { status: 200, body: [] };
  if (pathname === '/graphql') return { status: 200, body: FIXTURE_GRAPHQL_RESPONSE };
  return null;
}

export async function installMockBackend(
  page: Page,
  options: MockBackendOptions = {},
): Promise<MockBackendRecorder> {
  const gigs = options.gigs ?? FIXTURE_GIGS;
  const songs = options.songs ?? FIXTURE_SONGS;
  const venues = options.venues ?? FIXTURE_VENUES;
  const recorder: MockBackendRecorder = {
    attemptedWrites: [],
    unexpectedRequests: [],
    blockedThirdParty: [],
    inquirySubmissions: [],
  };

  await page.route('**/*', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method().toUpperCase();

    if (url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
      return;
    }

    if (PREVIEW_ORIGINS.has(url.origin)) {
      await route.continue();
      return;
    }

    if (url.origin === BACKEND_ORIGIN) {
      if (method === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: CORS_HEADERS });
        return;
      }
      if (url.pathname === '/graphql' && method === 'POST') {
        await route.fulfill({ status: 200, headers: CORS_HEADERS, json: FIXTURE_GRAPHQL_RESPONSE });
        return;
      }
      let postBody: unknown;
      if (method !== 'GET' && method !== 'HEAD') {
        try { postBody = request.postDataJSON(); } catch { postBody = request.postData(); }
      }
      const match = resolveBackendRoute(url.pathname, method, gigs, songs, venues, postBody, recorder);
      if (match) {
        await route.fulfill({ status: match.status, headers: CORS_HEADERS, json: match.body });
        return;
      }
      recorder.unexpectedRequests.push(`${method} ${url.href}`);
      await route.fulfill({
        status: 403,
        headers: CORS_HEADERS,
        json: { error: `Unexpected backend request blocked: ${method} ${url.pathname}` },
      });
      return;
    }

    // Block all third-party requests so assets and external scripts never leak in.
    recorder.blockedThirdParty.push(url.href);
    await route.abort();
  });

  await page.routeWebSocket(/.*/, (socket) => handleSocket(socket, gigs, recorder.attemptedWrites));
  return recorder;
}

export async function assertSiteIdentity(
  page: Page,
  site: LocalSiteSpec,
  timeout?: number,
): Promise<void> {
  await page.goto(`${site.origin}/`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator(site.expectedRootSelector).first()).toBeVisible({ timeout });
  if (site.id === 'web-jam') {
    await expect(page.locator(site.unexpectedRootSelector)).toHaveCount(0, { timeout });
    await expect(page.getByRole('link', { name: 'Music', exact: true }).first()).toBeAttached({ timeout });
  } else {
    await expect(page.locator('.gigsDiv').first()).toBeVisible({ timeout });
    await expect(page.getByRole('link', { name: 'Songs', exact: true }).first()).toBeAttached({ timeout });
  }
}

export async function seedAdminAuth(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: 'user-123', exp: 9999999999 }));
    localStorage.setItem('auth', JSON.stringify({
      isAuthenticated: true,
      error: '',
      token: `${header}.${payload}.fixture`,
      user: { userType: 'Developer', email: 'fixture@example.com' },
    }));
  });
}
