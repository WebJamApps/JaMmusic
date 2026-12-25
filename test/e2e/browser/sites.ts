export interface LocalSiteSpec {
  readonly id: 'web-jam' | 'music';
  readonly appName: 'web-jam.com' | 'joshandmariamusic.com';
  readonly origin: string;
  readonly port: number;
  readonly outDir: string;
  readonly expectedNavName: 'Music' | 'Songs';
  readonly expectedNavHref: string;
  readonly unexpectedRootSelector: string;
  readonly expectedRootSelector: string;
}

export const BACKEND_ORIGIN = 'http://localhost:7000';

export const SITES: Record<'webJam' | 'music', LocalSiteSpec> = {
  webJam: {
    id: 'web-jam',
    appName: 'web-jam.com',
    origin: 'http://localhost:7878',
    port: 7878,
    outDir: '.e2e-dist/web-jam',
    expectedNavName: 'Music',
    expectedNavHref: '/music',
    expectedRootSelector: 'form',
    unexpectedRootSelector: '.gigsDiv',
  },
  music: {
    id: 'music',
    appName: 'joshandmariamusic.com',
    origin: 'http://localhost:7879',
    port: 7879,
    outDir: '.e2e-dist/joshandmariamusic',
    expectedNavName: 'Songs',
    expectedNavHref: 'https://web-jam.com/music/songs',
    expectedRootSelector: '.gigsDiv',
    unexpectedRootSelector: 'form#inquiryForm',
  },
};

export const PREVIEW_ORIGINS = new Set([SITES.webJam.origin, SITES.music.origin]);

export const SITE_LIST: readonly LocalSiteSpec[] = [SITES.webJam, SITES.music];

export const SHARED_SURFACES = [
  { id: 'home', path: '/' },
  { id: 'gigs', path: '/music' },
  { id: 'contact', path: '/new-homepage' },
] as const;

export const FIXTURE_USER = {
  _id: 'user-123',
  userType: 'Developer',
  email: 'fixture@example.com',
  name: 'Fixture Developer',
};

export const FIXTURE_VENUES = [
  {
    _id: 'venue-1',
    name: 'Longview Acoustic Listening Room and Brewing Company',
    address: '101 Main St',
    city: 'Salem',
    usState: 'VA',
    zipCode: '24153',
    status: 'active',
    venueType: 'PubFestivalBrewery',
    email: 'booking@longview.example.com',
    outreachEligible: true,
  },
  {
    _id: 'venue-2',
    name: 'Riverbend Community Coffeehouse and Downtown Market Stage',
    address: '202 Campbell Ave SW',
    city: 'Roanoke',
    usState: 'VA',
    zipCode: '24011',
    status: 'active',
    venueType: 'MidRangeCafeBar',
    email: 'events@riverbend.example.com',
    outreachEligible: true,
  },
];

// Seven deterministic future gigs so Gigs (page size 5) always has a second page.
export const FIXTURE_GIGS = [
  {
    _id: 'gig-1',
    datetime: '2099-10-01T22:00:00.000Z',
    venue: 'Longview Acoustic Listening Room and Brewing Company',
    location: 'Salem, VA',
    tickets: 'Free',
    venueId: FIXTURE_VENUES[0],
  },
  {
    _id: 'gig-2',
    datetime: '2099-10-02T23:00:00.000Z',
    venue: 'Riverbend Community Coffeehouse and Downtown Market Stage',
    location: 'Roanoke, VA',
    tickets: '$10',
    venueId: FIXTURE_VENUES[1],
  },
  {
    _id: 'gig-3',
    datetime: '2099-10-03T23:00:00.000Z',
    venue: 'Starlight Patio',
    location: 'Blacksburg, VA',
    tickets: 'Free',
    venueId: FIXTURE_VENUES[0],
  },
  {
    _id: 'gig-4',
    datetime: '2099-10-04T23:00:00.000Z',
    venue: 'Greenway Taproom',
    location: 'Roanoke, VA',
    tickets: 'Free',
    venueId: FIXTURE_VENUES[1],
  },
  {
    _id: 'gig-5',
    datetime: '2099-10-05T23:00:00.000Z',
    venue: 'Mill Mountain Stage',
    location: 'Roanoke, VA',
    tickets: '$12',
    venueId: FIXTURE_VENUES[0],
  },
  {
    _id: 'gig-6',
    datetime: '2099-10-06T23:00:00.000Z',
    venue: 'Shenandoah Porch',
    location: 'Vinton, VA',
    tickets: 'Free',
    venueId: FIXTURE_VENUES[1],
  },
  {
    _id: 'gig-7',
    datetime: '2099-10-07T23:00:00.000Z',
    venue: 'Valley Courtyard',
    location: 'Salem, VA',
    tickets: 'Free',
    venueId: FIXTURE_VENUES[0],
  },
];

export const FIXTURE_SONGS = [
  {
    _id: 'song-1',
    title: 'Morning Coffee',
    artist: 'Josh and Maria',
    genre: 'Acoustic',
    year: 2024,
  },
  {
    _id: 'song-2',
    title: 'Blue Ridge Evening',
    artist: 'Josh and Maria',
    genre: 'Folk',
    year: 2025,
  },
];

export const FIXTURE_GRAPHQL_RESPONSE = {
  data: {
    tours: FIXTURE_GIGS,
    songs: FIXTURE_SONGS,
    venues: FIXTURE_VENUES,
  },
};
