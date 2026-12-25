# JaMmusic Playwright Browser Suites

JaMmusic keeps two Playwright suites with separate configs:

1. **Mocked UI and browser suite (`test/e2e/`, `playwright.config.ts`, `npm run test:e2e`)**
   - Legacy Pixel 5 specs (`mobile-dark`) stay directly under `test/e2e/` and ignore `test/e2e/browser/`.
   - Cross-browser specs live under `test/e2e/browser/` and run in five profiles:
     - `chromium-desktop` (Desktop Chrome)
     - `firefox-desktop` (Desktop Firefox)
     - `webkit-desktop` (Desktop Safari)
     - `mobile` (iPhone 13, WebKit)
     - `tablet` (iPad gen 7, WebKit)
2. **Real three-service stack suite (`test/e2e-stack/`, `playwright.stack.config.ts`, `npm run test:e2e:stack`)**
   - Zero `page.route` or `page.routeWebSocket` calls; talks to isolated `web-jam-back`, `WebJamSocketCluster`, and MongoDB processes.

Vitest excludes `test/e2e/**` and `test/e2e-stack/**`.

## Local commands

```sh
npm run test:e2e:install
npm run test:e2e
CIRCLE_JOB=build npm run test:e2e
CIRCLE_JOB=e2e-browser npm run test:e2e
npm run test:e2e:ui
npm run test:e2e:debug
```

| Command | Projects selected | Local builds started |
| --- | --- | --- |
| `npm run test:e2e` | `mobile-dark` + all 5 browser projects | Both sites |
| `CIRCLE_JOB=build npm run test:e2e` | `mobile-dark` | Web Jam (`7878`) |
| `CIRCLE_JOB=e2e-browser npm run test:e2e` | All 5 browser projects | Both sites |

## Preview builds and fixtures

- Web Jam (`APP_NAME=web-jam.com`): `.e2e-dist/web-jam` served on `http://localhost:7878` (`--strictPort`).
- Music site (`APP_NAME=joshandmariamusic.com`): `.e2e-dist/joshandmariamusic` served on `http://localhost:7879` (`--strictPort`).
- Both preview builds stay outside `dist/` so `NODE_ENV=production npm run build` and `npm test` remain unaffected.
- `test/e2e/browser/fixtures.ts` mocks both preview origins against `http://localhost:7000`, handles SocketCluster locally, blocks third-party requests, rejects unexpected backend requests, and records attempted writes.
- `test/e2e/browser/sites.ts` supplies 7 deterministic future gigs so Gigs pagination (page size 5) always includes a second page.
- `test/e2e/browser/site-identity.spec.ts` verifies each origin serves its own build and rejects the opposite build.
