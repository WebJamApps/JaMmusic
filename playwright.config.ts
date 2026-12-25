import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

export const BACKEND_ORIGIN = 'http://localhost:7000';

export const LOCAL_SITES = {
  webJam: {
    id: 'web-jam',
    appName: 'web-jam.com',
    port: 7878,
    origin: 'http://localhost:7878',
    outDir: '.e2e-dist/web-jam',
  },
  music: {
    id: 'music',
    appName: 'joshandmariamusic.com',
    port: 7879,
    origin: 'http://localhost:7879',
    outDir: '.e2e-dist/joshandmariamusic',
  },
} as const;

function getE2EUserRoles(): string {
  try {
    const parsed = JSON.parse(process.env.userRoles || '{}') as { roles?: unknown };
    const existing = Array.isArray(parsed.roles) ? parsed.roles : [];
    const merged = Array.from(new Set([...existing, 'Developer', 'JaM-admin']));
    return JSON.stringify({ roles: merged });
  } catch {
    return JSON.stringify({ roles: ['Developer', 'JaM-admin'] });
  }
}

function makeSiteServer(site: (typeof LOCAL_SITES)[keyof typeof LOCAL_SITES]) {
  return {
    // Always serve this checkout's build from its dedicated output directory
    // outside dist/. --strictPort fails if the port is occupied, and waiting on
    // stdout ensures a server started by another process is never accepted.
    command:
      `npx vite build --outDir ${site.outDir} && `
      + `npx vite preview --outDir ${site.outDir} --host localhost --port ${site.port} --strictPort`,
    wait: { stdout: new RegExp(String.raw`Local:\s+http://localhost:${site.port}`) },
    timeout: 120_000,
    stdout: 'ignore' as const,
    stderr: 'pipe' as const,
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'production',
      APP_NAME: site.appName,
      BackendUrl: BACKEND_ORIGIN,
      ALLOW_LOCALHOST_BACKEND: 'true',
      userRoles: getE2EUserRoles(),
      // Without a client ID, Google's sign-in script throws and the page crashes.
      GoogleClientId: 'e2e-dummy-google-client-id',
      GOOGLE_MAPS_API_KEY: 'e2e-dummy-google-maps-api-key',
    },
  };
}

const LEGACY_PROJECT = {
  name: 'mobile-dark',
  use: { ...devices['Pixel 5'] },
  testIgnore: /browser\//,
};

const BROWSER_PROJECTS = [
  {
    name: 'chromium-desktop',
    use: { ...devices['Desktop Chrome'] },
    testMatch: /browser\/.*\.spec\.ts/,
  },
  {
    name: 'firefox-desktop',
    use: { ...devices['Desktop Firefox'] },
    testMatch: /browser\/.*\.spec\.ts/,
  },
  {
    name: 'webkit-desktop',
    use: { ...devices['Desktop Safari'] },
    testMatch: /browser\/.*\.spec\.ts/,
  },
  {
    name: 'mobile',
    use: { ...devices['iPhone 13'] },
    testMatch: /browser\/.*\.spec\.ts/,
  },
  {
    name: 'tablet',
    use: { ...devices['iPad (gen 7)'] },
    testMatch: /browser\/.*\.spec\.ts/,
  },
];

const circleJob = process.env.CIRCLE_JOB;

let selectedProjects = [LEGACY_PROJECT, ...BROWSER_PROJECTS];
if (circleJob === 'build') {
  selectedProjects = [LEGACY_PROJECT];
} else if (circleJob === 'e2e-browser') {
  selectedProjects = BROWSER_PROJECTS;
}

const selectedServers = circleJob === 'build'
  ? [makeSiteServer(LOCAL_SITES.webJam)]
  : [makeSiteServer(LOCAL_SITES.webJam), makeSiteServer(LOCAL_SITES.music)];

// Full local and CI runs never accept an external BASE_URL or running server.
const baseURL = LOCAL_SITES.webJam.origin;

process.stderr.write(
  `[playwright] CIRCLE_JOB=${circleJob || '(local)'} selected projects: ${selectedProjects.map((p) => p.name).join(', ')}\n`,
);

const config: PlaywrightTestConfig = {
  testDir: './test/e2e',
  outputDir: './test/test-results',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: !process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  webServer: selectedServers,
  projects: selectedProjects,
};

export default defineConfig(config);
