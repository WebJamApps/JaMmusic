import { test, expect, type Locator, type Page, type Route, type WebSocketRoute } from '@playwright/test';

// Guards the Admin Users table on phones (JaMmusic#1063). Before JaMmusic#1060 the
// wide table blew past the viewport; it must scroll inside its own wrapper instead.

const USERS = [
  {
    _id: 'u-agent',
    name: 'Web Jam LLM',
    email: 'agent@web-jam.com',
    userType: 'web-jam-llm',
    artist: 'Josh & Maria',
    userStatus: 'ai-agent',
    privileges: ['gig:create', 'outreach:create'],
    userDetails: 'Drafts outreach email',
  },
  {
    _id: 'u-human',
    name: 'Josh Sherman',
    email: 'josh@web-jam.com',
    userType: 'JaM-admin',
    artist: 'Josh Sherman',
    userStatus: 'human',
    privileges: ['gig:create'],
    userDetails: 'Band leader',
  },
];

const SORT_KEYS = ['name', 'email', 'role', 'artist', 'type', 'privileges', 'notes'];
const ACTIONS = ['show-token', 'edit-priv', 'delete'];

const json = (route: Route, body: unknown) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  headers: {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  },
  body: JSON.stringify(body),
});

function mockSocket(ws: WebSocketRoute) {
  ws.onMessage((message) => {
    if (typeof message !== 'string' || !message.startsWith('{')) return;
    const packet = JSON.parse(message) as { event?: string; cid?: number };
    if (packet.event === '#handshake') {
      ws.send(JSON.stringify({ rid: packet.cid, data: { id: 'fixture', pingTimeout: 20000, isAuthenticated: false } }));
    } else if (packet.event === '#subscribe') {
      ws.send(JSON.stringify({ rid: packet.cid }));
    }
  });
}

// True when the element sits fully inside the wrapper's visible box, horizontally.
async function isInside(wrapper: Locator, element: Locator): Promise<boolean> {
  const outer = await wrapper.boundingBox();
  const inner = await element.boundingBox();
  if (!outer || !inner) return false;
  return inner.x >= outer.x - 1 && inner.x + inner.width <= outer.x + outer.width + 1;
}

// Scrolls only the wrapper (never the page), as a sideways swipe on the table would.
async function scrollWrapperTo(wrapper: Locator, element: Locator): Promise<void> {
  const outer = await wrapper.boundingBox();
  const inner = await element.boundingBox();
  if (!outer || !inner) throw new Error('wrapper or target element is not rendered');
  await wrapper.evaluate((el, dx) => { el.scrollLeft += dx; }, inner.x - outer.x);
}

async function openAdminUsers(page: Page): Promise<Locator> {
  await page.goto('/admin/users', { waitUntil: 'domcontentloaded' });
  const table = page.getByTestId('users-table');
  await expect(table).toBeVisible();
  return table.locator('xpath=..');
}

test.describe('Admin Users table on phones', () => {
  test.beforeEach(async ({ context, page }) => {
    await context.addInitScript(() => {
      localStorage.setItem('auth', JSON.stringify({
        isAuthenticated: true,
        error: '',
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsImV4cCI6OTk5OTk5OTk5OX0.signature',
        user: { userType: 'Developer', email: 'joshua@web-jam.com' },
      }));
    });

    await page.routeWebSocket(/.*/, mockSocket);
    // External scripts and web fonts are aborted so layout and the screenshot are deterministic.
    await page.route(/accounts\.google\.com|maps\.googleapis\.com|fonts\.(googleapis|gstatic)\.com|use\.fontawesome\.com/, (route) => route.abort());
    await page.route('http://localhost:7000/song*', (route) => json(route, []));
    await page.route(/\/user\/user-123/, (route) => json(route, { userType: 'Developer', email: 'joshua@web-jam.com' }));
    await page.route('http://localhost:7000/admin/user*', (route) => json(route, USERS));
  });

  for (const width of [390, 360]) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 800 } });

      test('the table scrolls inside its wrapper, not the page', async ({ page }) => {
        const wrapper = await openAdminUsers(page);

        // The table really is wider than the phone, and the wrapper is what scrolls it.
        await expect(wrapper).toHaveCSS('overflow-x', 'auto');
        expect(await wrapper.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);

        const box = await wrapper.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);

        // The app layout hides horizontal overflow on some ancestors, so checking the
        // document alone would pass while the table was clipped. Check every ancestor.
        const overflowing = await wrapper.evaluate((el) => {
          const found: string[] = [];
          for (let node = el.parentElement; node; node = node.parentElement) {
            const extra = node.scrollWidth - node.clientWidth;
            if (node.clientWidth > 0 && extra > 1) found.push(`${node.tagName}.${node.className} +${extra}px`);
          }
          return found;
        });
        expect(overflowing).toEqual([]);
      });

      test('every column and row action is reachable by scrolling the wrapper', async ({ page }) => {
        const wrapper = await openAdminUsers(page);
        const headers = wrapper.locator('thead th');
        await expect(headers).toHaveCount(SORT_KEYS.length + 1);

        const targets = [
          ...SORT_KEYS.map((key) => page.getByTestId(`sort-${key}`)),
          headers.last(),
          ...USERS.flatMap((user) => ACTIONS.map((action) => page.getByTestId(`${action}-${user._id}`))),
        ];
        for (const target of targets) {
          await scrollWrapperTo(wrapper, target);
          await expect.poll(() => isInside(wrapper, target)).toBe(true);
        }

        expect(await page.evaluate(() => window.scrollX)).toBe(0);
      });

      // Baselines are rendered in CircleCI's image (cimg/node:26-browsers). After an
      // intended table change, regenerate them there with `--update-snapshots`.
      test('table region matches the visual snapshot', async ({ page }) => {
        const wrapper = await openAdminUsers(page);
        await page.evaluate(() => document.fonts.ready);
        await expect(wrapper).toHaveScreenshot(`admin-users-table-${width}.png`, { maxDiffPixelRatio: 0.02 });
      });
    });
  }
});
