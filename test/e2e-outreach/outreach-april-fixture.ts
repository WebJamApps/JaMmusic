import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// The April 2-4, 2027 weekend from the gig-outreach design, "Sending the April eligible list
// through both approvals": 211 venues approved earlier, of which 193 were pitched twice and
// stayed silent and 18 replied, declined or had the weekend filled, plus 15 first pitches.
// Every venue is fictitious and lives only in this run's throwaway database.

export const WEEKEND = { start: '2027-04-02', end: '2027-04-04' };
export const BATCH_ID = `${WEEKEND.start}-to-${WEEKEND.end}`;
const DAY = 24 * 60 * 60 * 1000;
const VENUE_TYPES = ['Originals', 'PubFestivalBrewery', 'MidRangeCafeBar'];
const FOLLOW_UP_STAGES = { cold: 'second-pitch', upcoming: 'second-pitch-upcoming', returning: 'second-pitch-returning' };

type Relationship = keyof typeof FOLLOW_UP_STAGES;
type Doc = Record<string, unknown>;

interface Collection {
  insertMany(docs: Doc[]): Promise<unknown>;
  insertOne(doc: Doc): Promise<{ insertedId: unknown }>;
  updateMany(query: Doc, update: Doc): Promise<unknown>;
  deleteMany(query: Doc): Promise<unknown>;
  countDocuments(query?: Doc): Promise<number>;
  findOne(query: Doc): Promise<Doc | null>;
  find(query: Doc): { toArray(): Promise<Doc[]> };
}

interface Mongoose {
  connect(uri: string): Promise<unknown>;
  disconnect(): Promise<void>;
  connection: { collection(name: string): Collection };
  Types: { ObjectId: new (id?: string) => unknown };
}

export interface AprilVenue {
  id: string;
  name: string;
  contact: string;
  stage: string;
  firstPitch?: Date;
}

export interface AprilFixture {
  followUps: AprilVenue[];
  firstPitches: AprilVenue[];
  dropped: AprilVenue[];
  token: string;
  userEmail: string;
  approvedAt: Date;
  collection(name: string): Collection;
  // Records a reply to every pitch a venue was sent, which ends its eligibility.
  recordReply(venueId: string): Promise<unknown>;
  cleanUp(): Promise<void>;
}

function stackMongoose(): { mongoose: Mongoose; uri: string; backendDir: string } {
  const uri = process.env.TEST_DB || '';
  const backendDir = process.env.E2E_STACK_BACKEND_DIR || '';
  const dbName = uri ? new URL(uri).pathname.replace(/^\/+/, '') : '';
  if (!backendDir || !dbName.startsWith('e2e_stack_') || /release|prod/i.test(dbName)) {
    throw new Error(`Refusing to seed outreach records in database "${dbName}"`);
  }
  const requireFromBackend = createRequire(path.join(backendDir, 'package.json'));
  return { mongoose: requireFromBackend('mongoose') as Mongoose, uri, backendDir };
}

// One template per venue type and stage. The stage and every token appear in the copy, so a test
// can read from an email which follow-up it is and which dates it was given.
function templates(): Doc[] {
  const stages = [...Object.keys(FOLLOW_UP_STAGES), ...Object.values(FOLLOW_UP_STAGES)];
  return VENUE_TYPES.flatMap(type => stages.map(stage => ({
    type, stage, active: true, footerPhotoRef: 'footer-josh-maria',
    subject: `${stage} pitch for [Target Dates] at [Venue Name]`,
    introHtml: '<p>Hi [Contact Name],</p>',
    bodyHtml: `[Custom Body]<p>${type} ${stage} copy for [Target Dates], [Booking Period].</p>`
      + (stage.startsWith('second-pitch') ? '<p>I first wrote on [First Pitch Date].</p>' : ''),
  })));
}

export async function seedAprilOutreach(label: string): Promise<AprilFixture> {
  const { mongoose, uri, backendDir } = stackMongoose();
  await mongoose.connect(uri);
  const collection = (name: string) => mongoose.connection.collection(name);
  const objectId = (id?: string) => new mongoose.Types.ObjectId(id);
  const now = Date.now();
  const tag = { aprilFixture: label };

  // Venues from the other specs would join the eligible list, so they sit out until cleanUp.
  const others = (await collection('venues').find({ outreachEligible: true }).toArray()).map(venue => venue._id);
  await collection('venues').updateMany({ _id: { $in: others } }, { $set: { outreachEligible: false } });

  const build = (count: number, prefix: string, relationship: (i: number) => Relationship, pitched: boolean) => (
    Array.from({ length: count }, (_, i) => {
      const stage = relationship(i);
      const name = `${prefix} ${String(i + 1).padStart(3, '0')}`;
      return {
        relationship: stage,
        venue: {
          id: String(objectId()), name, contact: `Robin${i + 1}`,
          stage: pitched ? FOLLOW_UP_STAGES[stage] : stage,
          firstPitch: pitched ? new Date(now - (40 + (i % 20)) * DAY) : undefined,
        } as AprilVenue,
      };
    })
  );
  const relationships: Relationship[] = ['cold', 'upcoming', 'returning'];
  const followUps = build(193, 'April Follow-up', i => relationships[i % 3], true);
  const mined = build(13, 'April Newly Mined', () => 'cold', false);
  const otherFirst = build(2, 'April First Pitch', i => relationships[i + 1], false);
  const dropped = build(18, 'April Dropped', () => 'cold', true);
  const all = [...followUps, ...mined, ...otherFirst, ...dropped];

  await collection('venues').insertMany(all.map(({ venue }, i) => ({
    ...tag, _id: objectId(venue.id), name: venue.name, contactName: `${venue.contact} Example`,
    email: `april-${label}-${i}@example.com`, city: 'Salem', usState: 'VA', country: 'US',
    venueType: VENUE_TYPES[i % 3], status: 'active', outreachEligible: true, gigInterval: 0, touches: [],
    created_at: new Date(now), updated_at: new Date(now),
  })));
  // A past or an upcoming gig is what makes a venue "returning" or "upcoming". Both are far from
  // the weekend, so neither hides its venue.
  await collection('gigs').insertMany(all.filter(({ relationship }) => relationship !== 'cold').map(({ relationship, venue }) => ({
    ...tag, artist: 'jammusic', venue: venue.name, venueId: objectId(venue.id), tickets: 'Free', duration: 2,
    datetime: relationship === 'upcoming' ? new Date(now + 400 * DAY) : new Date('2025-05-03T23:00:00Z'),
  })));
  const pitches = [...followUps, ...dropped].flatMap(({ venue }, i) => [venue.firstPitch!, new Date(now - 10 * DAY)].map(sentAt => ({
    ...tag, venueId: objectId(venue.id), sentAt, targetDates: 'April 2-4', step: 1,
    targetWeekend: { start: new Date(WEEKEND.start), end: new Date(WEEKEND.end) },
    status: i < followUps.length ? 'sent' : ['replied', 'not-interested', 'target-filled'][i % 3],
    created_at: sentAt, updated_at: sentAt,
  })));
  await collection('outreaches').insertMany(pitches);
  await collection('templates').insertMany(templates().map(template => ({ ...tag, ...template })));

  // Recorded before run revisions existed, as the weekend's real approval was.
  const approvedAt = new Date(now - 70 * DAY);
  const storedIds = [...dropped, ...followUps].map(({ venue }) => objectId(venue.id));
  await collection('outreachvenueapprovals').insertMany([{
    ...tag, batchId: BATCH_ID, weekend: BATCH_ID, approver: 'Josh', approvedAt, venueIds: storedIds,
    targetWeekend: { start: new Date(WEEKEND.start), end: new Date(WEEKEND.end) },
    venueApprovals: storedIds.map(venueId => ({ venueId, approvedAt })), created_at: approvedAt, updated_at: approvedAt,
  }]);
  await collection('outreachdraftapprovals').insertMany([{
    ...tag, batchId: BATCH_ID, weekend: BATCH_ID, approver: 'Josh', approvedAt,
    draftFingerprints: storedIds.map(venueId => ({ venueId, fingerprint: 'an-earlier-run' })), created_at: approvedAt, updated_at: approvedAt,
  }]);

  // Outreach admits an administrator login with no capability list.
  const userEmail = `april-${label}@example.com`;
  const { insertedId } = await collection('users').insertOne({
    ...tag, name: 'April Admin', email: userEmail, verifiedEmail: true, userType: 'Developer',
  });
  const authUtils = (await import(pathToFileURL(path.join(backendDir, 'build/src/auth/authUtils.js')).href) as {
    default: { createJWT(user: { _id: string }): string };
  }).default;

  const venuesOf = (group: { venue: AprilVenue }[]) => group.map(({ venue }) => venue);
  return {
    followUps: venuesOf(followUps), firstPitches: venuesOf([...mined, ...otherFirst]), dropped: venuesOf(dropped),
    token: authUtils.createJWT({ _id: String(insertedId) }), userEmail, approvedAt, collection,
    recordReply: venueId => collection('outreaches').updateMany({ venueId: objectId(venueId) }, { $set: { status: 'replied' } }),
    cleanUp: async () => {
      for (const name of ['venues', 'gigs', 'outreaches', 'templates', 'users']) {
        // eslint-disable-next-line no-await-in-loop
        await collection(name).deleteMany(tag);
      }
      for (const name of ['outreachvenueapprovals', 'outreachdraftapprovals', 'outreachdispatches']) {
        // eslint-disable-next-line no-await-in-loop
        await collection(name).deleteMany({ batchId: BATCH_ID });
      }
      await collection('venues').updateMany({ _id: { $in: others } }, { $set: { outreachEligible: true } });
      await mongoose.disconnect();
    },
  };
}
