/**
 * FEAT-028 (ADR-0039 §3): the site's copy of FEATURES.md. Every shipped feature, in the
 * visitor's words. `content.test.ts` reads loop/REGISTRY.md and fails if a done FEAT is
 * missing here, an ID here is unknown, or a "coming soon" item is actually done.
 */

export type SectionId =
  | 'how'
  | 'book'
  | 'notify'
  | 'trust'
  | 'phone'
  | 'look'
  | 'operators';

export type FeatureStatus = 'done' | 'coming-soon';

export interface Feature {
  id: `FEAT-${string}`;
  /** The visitor-facing name. */
  title: string;
  /** What it is and how a resident or operator uses it. One or two sentences. */
  what: string;
  /** Why it exists — the reason, in plain words. One sentence. */
  why: string;
  section: SectionId;
  status: FeatureStatus;
}

export interface Section {
  id: SectionId;
  /** The heading. */
  title: string;
  /** The question a visitor has at this point. Shown as the lede. */
  lede: string;
}

export const sections: Section[] = [
  {
    id: 'how',
    title: 'How a group buy works',
    lede: 'A round is a shared deadline and a price that falls as neighbours join.',
  },
  {
    id: 'book',
    title: 'Browse, ask, book',
    lede: 'Every service in your society, one tap from a pledge. No open round yet? Ask.',
  },
  {
    id: 'notify',
    title: 'Never miss a round',
    lede: 'You hear about every step by SMS and, on an installed phone, by push.',
  },
  {
    id: 'trust',
    title: 'Trust and accountability',
    lede: 'A person negotiates every deal. A rating follows every job.',
  },
  {
    id: 'phone',
    title: 'Built for a phone in a society',
    lede: 'No passwords, no app store, no re-login. Works when the signal drops.',
  },
  {
    id: 'look',
    title: 'A look you want to open',
    lede: 'Flat, quiet and precise, in your colour, day and night.',
  },
  {
    id: 'operators',
    title: 'For the people who run it',
    lede: 'One dashboard turns pooled demand into a real job and tracks who has paid.',
  },
];

export const features: Feature[] = [
  // ---- how a group buy works -----------------------------------------------------------
  {
    id: 'FEAT-003',
    title: 'Group-buy rounds',
    what: 'A round is a time-boxed group buy for one service in your society. You join with the number of units you need, and everyone pays the best price the pooled units have reached.',
    why: 'Thresholds count units, not people, so one flat with three ACs moves the group as much as three flats.',
    section: 'how',
    status: 'done',
  },
  {
    id: 'FEAT-018',
    title: 'A price ladder you can see',
    what: 'Each round shows every tier, where the count is now, and how many more units unlock the next price. A live countdown runs inside the last day, and one tap shares the round with neighbours.',
    why: 'The more neighbours join, the cheaper it gets for everyone. That has to be seen, not read in a footnote.',
    section: 'how',
    status: 'done',
  },
  {
    id: 'FEAT-004',
    title: 'Deadlines that mean it',
    what: 'Rounds close themselves at the deadline. If the minimum tier was reached, the round goes to the operator for a vendor; if not, everyone is told it expired.',
    why: 'A deadline only creates urgency when the system keeps it without anyone watching the clock.',
    section: 'how',
    status: 'done',
  },
  {
    id: 'FEAT-010',
    title: 'Units in the service’s own words',
    what: 'You pledge 2 rooms for deep cleaning, 3 ACs for servicing, or one 25 kg pack of rice. Every count on screen uses the service’s own noun.',
    why: '“2 units” is abstract and causes mistakes; “2 rooms” is a pledge you can trust.',
    section: 'how',
    status: 'done',
  },

  // ---- browse, ask, book ------------------------------------------------------------------
  {
    id: 'FEAT-002',
    title: 'A catalog for your society',
    what: 'Services shows what is offered to your society, with an indicative price and what the job covers.',
    why: 'One society’s deal never leaks into another’s.',
    section: 'book',
    status: 'done',
  },
  {
    id: 'FEAT-021',
    title: 'From a service to booking in one tap',
    what: 'A service with an open round shows it on its card: today’s price, units joined, when it closes. Tapping the card opens that round with the pledge sheet already up.',
    why: 'Sessions last about thirty seconds. Every extra screen between intent and pledge loses a neighbour.',
    section: 'book',
    status: 'done',
  },
  {
    id: 'FEAT-022',
    title: 'Ask for this service',
    what: 'No round open? Tap Ask for this and see how many neighbours already asked. When the operator opens a round, everyone who asked is already in it with one unit.',
    why: 'Asking turns invisible intent into a number the operator can act on, and the askers are the first ones in.',
    section: 'book',
    status: 'done',
  },
  {
    id: 'FEAT-014',
    title: 'Twenty-three services across six categories',
    what: 'Appliances, home care, renovation, utilities, vehicle care and bulk staples. The operator switches each one on per society and sets its price.',
    why: 'A catalog the operator cannot shape is not a product.',
    section: 'book',
    status: 'done',
  },

  // ---- never miss a round -----------------------------------------------------------------
  {
    id: 'FEAT-006',
    title: 'An SMS for every step',
    what: 'Pledge confirmed, closing soon, closed with the final price, vendor assigned, job delivered, round cancelled. Nothing to set up.',
    why: 'Each message is written in the same database transaction as the event, so you never get one for something that did not happen, and never get it twice.',
    section: 'notify',
    status: 'done',
  },
  {
    id: 'FEAT-054',
    title: 'Told when it is due again',
    what: 'Some services need repeating, like an AC every few months. When yours is due, Home says so with the date you last had it. One tap asks for the next one.',
    why: 'Nobody remembers when the AC was last serviced, but the app already knows.',
    section: 'notify',
    status: 'done',
  },
  {
    id: 'FEAT-020',
    title: 'Push notifications in your colour',
    what: 'On an installed phone, a push arrives written for the event and tinted in the accent you chose. Tapping it opens the right round.',
    why: 'Bursts of hundreds of devices are sent by parallel workers that retry safely, never double-send and prune dead devices on their own.',
    section: 'notify',
    status: 'done',
  },

  // ---- trust and accountability ------------------------------------------------------------
  {
    id: 'FEAT-005',
    title: 'A person negotiates every deal',
    what: 'When a round closes met, the operator picks the vendor, records the negotiated price, marks the job delivered and tracks who has paid. Payment stays between you and the vendor.',
    why: 'Pooled demand is only worth something once someone turns it into a real job.',
    section: 'trust',
    status: 'done',
  },
  {
    id: 'FEAT-007',
    title: 'Rate every delivered job',
    what: 'After delivery, every participant rates the job from 1 to 5 with an optional note. You can correct a mis-tap.',
    why: 'The moment we recommend a vendor, a bad job is on us. Ratings attach to the round, so a vendor’s score is the honest sum of the jobs they did.',
    section: 'trust',
    status: 'done',
  },
  {
    id: 'FEAT-009',
    title: 'Ratings the operator can see',
    what: 'You rate from My Requests; the operator sees each vendor’s average and each round’s score.',
    why: 'The number has to be in front of the person who chooses the next vendor.',
    section: 'trust',
    status: 'done',
  },
  {
    id: 'FEAT-024',
    title: 'A confirm before anything you cannot undo',
    what: 'Leaving a round, removing a rating, withdrawing an ask or logging out all ask once first, and say so honestly if you are offline.',
    why: 'A mis-tap must never cost a neighbour their place in a round.',
    section: 'trust',
    status: 'done',
  },

  // ---- built for a phone ------------------------------------------------------------------
  {
    id: 'FEAT-001',
    title: 'Your society code and your phone',
    what: 'Enter the invite code your society gave you and your number. A one-time code arrives by SMS and you are in. Everything you see is scoped to your society.',
    why: 'In a society the phone is the identity. Codes live in memory with a time limit and are never logged or shown.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-027',
    title: 'Sign in with WhatsApp',
    what: 'Tap Continue with WhatsApp, send the message it opens, tap the number you see on screen, and you are back in the app, signed in. On a laptop, scan a QR code with your phone. The SMS code stays as the fallback.',
    why: 'WhatsApp already verified your number, and a message you start costs nothing. Three taps, nothing to type.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-013',
    title: 'Sign in once per phone',
    what: 'After the first code, this phone stays signed in. You can end a session from Profile.',
    why: 'You use this before summer and once a quarter. Being asked for a code every time kills a thirty-second visit.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-008',
    title: 'Add it to your home screen',
    what: 'Installs from the browser with no app store. A thumb-reachable bar for Home, Services, My Requests and Profile. When the signal drops it says so and shows what is stale.',
    why: 'A lost signal mid-round must never look like your round disappeared.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-031',
    title: 'Just your 10-digit number',
    what: 'The +91 is already there and cannot be typed over. You enter only your mobile number, and a pasted number with +91 or a leading 0 lands correctly.',
    why: 'Less to type and nothing to get wrong: the number you see is exactly the one we text.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-045',
    title: 'A wrong invite code is caught straight away',
    what: 'When you enter your society’s invite code, the app checks it with the server before going on. A wrong one stays on that screen with “This is an invalid invite code.”',
    why: 'Finding out the code was wrong only after typing your phone number wastes a step and puts the error on the wrong screen.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-052',
    title: 'Hear about every new group buy',
    what: 'When a group buy opens in your society you’re told, and reminded until the day before it closes. Between 9 PM and 10 AM your phone gets only what can’t wait: your own booking, or a group buy that closes before morning. A bell in the app keeps every message, and you can turn the reminders off.',
    why: 'A neighbour who never heard about it can’t join, and one who gets five messages a day stops reading them.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-056',
    title: 'What each job earns you',
    what: 'Agree a commission with each vendor once. Every delivered job then shows what it earned, what the vendor has paid you and what is still owed, by month, vendor and society.',
    why: 'Vendors pay after the job, so without a record nobody can say who still owes what.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-051',
    title: 'Basic services for every society',
    what: 'Operators mark a service as basic once and every society gets it, including new ones from their first day. It can still be turned off for a single society, and it stays off there.',
    why: 'Setting up the same handful of services by hand for each new society is slow, and easy to get wrong.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-050',
    title: 'Ask for it and you’re already in',
    what: 'When a group buy opens for something you asked for, you’re in it with one unit straight away. You get a message, and you can change how many or leave before it closes.',
    why: 'You already said you wanted it. Joining again was an extra step, and a group buy that starts at zero looks empty.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-049',
    title: 'Only sign-in codes come by SMS for now',
    what: 'Round updates and other messages no longer arrive as text messages. You still get them as app notifications, and your sign-in code still comes by SMS.',
    why: 'Texts are sent from one phone with a limited number of messages, so they are kept for sign-in codes.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-048',
    title: 'Your name is asked for when you join',
    what: 'When you sign in with your society’s invite code, you type your name along with the code. You can’t continue without it.',
    why: 'Admins and neighbours need to see who joined each group buy, and residents who skipped the name showed up blank.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-047',
    title: 'Every sign-in code is 6 digits, with a daily limit',
    what: 'Residents and admins all get the same 6-digit code by SMS. A phone can get up to 10 codes a day.',
    why: 'One length is easier to remember and strong enough for everyone, and a daily limit stops anyone flooding a number with texts.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-046',
    title: 'Sign-in codes arrive as a real text message',
    what: 'Your one-time code and round updates are sent as an SMS to your phone. Sign-in with WhatsApp is switched off for now.',
    why: 'Until now codes only reached a test channel, so nobody outside development could read theirs.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-029',
    title: 'A real app icon on your home screen',
    what: 'Installing gives a proper icon, a launch screen on iPhone, and long-press shortcuts straight to Services and My Requests.',
    why: 'Something you open once a quarter has to be easy to find, and look like it belongs next to your other apps.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-042',
    title: 'Install it like an app, on any phone',
    what: 'Each time you open Bulk Saving in a browser, a small banner offers to install it. On Android it is one tap; on iPhone it shows the exact Share-sheet steps for your browser.',
    why: 'An app on the home screen gets opened; a bookmark gets forgotten.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-023',
    title: 'Home opens on what you can save today',
    what: 'The first screen shows how many rounds are open and the three closing soonest, each one tap from its pledge sheet.',
    why: 'The first screen should answer the only question you came with.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-016',
    title: 'Feels like an app, not a page',
    what: 'Bottom sheets for pledging and rating, large titles that tuck into a blurred bar as you scroll, safe-area aware, and a night mode that reveals itself in a circle from the switch.',
    why: 'A page that feels like a website gets ignored; one that feels native gets installed.',
    section: 'phone',
    status: 'done',
  },
  {
    id: 'FEAT-012',
    title: 'A separate door for the operator',
    what: 'The operator signs in on their own page with a phone number alone, with its own rate limits.',
    why: 'Operators have no society invite code, and their door should not share a resident’s.',
    section: 'phone',
    status: 'done',
  },

  // ---- a look you want to open -----------------------------------------------------------
  {
    id: 'FEAT-017',
    title: 'Flat paper, hairlines, Geist',
    what: 'Surfaces are paper with a one-pixel line. Corners are tight. The primary button is ink by day and near-white by night.',
    why: 'Calm and precise reads as trustworthy. Nothing glows that does not need to.',
    section: 'look',
    status: 'done',
  },
  {
    id: 'FEAT-019',
    title: 'Seven colour pairs, one look',
    what: 'Pick mono, ocean, aurora, bloom, sunset, forest or lagoon. The geometry never changes; only the accent does. Small sparks mark a saving unlocked, and all of it stops if your phone asks for less motion.',
    why: 'Choice without losing coherence.',
    section: 'look',
    status: 'done',
  },
  {
    id: 'FEAT-011',
    title: 'One set of tokens under everything',
    what: 'Colour, radius and type are variables, and every text-on-surface pair is tested for contrast in light and dark.',
    why: 'This site and the app share the same token sheet, pinned by a test, so what you see here is what you get.',
    section: 'look',
    status: 'done',
  },
  {
    id: 'FEAT-015',
    title: 'Search and filters that stick',
    what: 'Search any list by name, filter by category or status. The filter lives in the address, so a refresh or a shared link keeps it.',
    why: 'A catalog of twenty-three services and lists across societies need real search.',
    section: 'look',
    status: 'done',
  },

  // ---- for operators ----------------------------------------------------------------------
  {
    id: 'FEAT-034',
    title: 'An operator console, not a list of pages',
    what: 'A sidebar groups everything an operator does (onboarding, group buys, catalog), and the dashboard opens with the numbers that matter and one-tap actions. On a phone the same menu slides in from the side.',
    why: 'Running dozens of societies should feel like one place, not a stack of screens.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-044',
    title: 'Fast with ten societies or ten thousand',
    what: 'Every operator list (societies, a resident\'s group buys, a round\'s participants, demand by society) loads a page at a time with search, and society pickers search as you type. Totals are counted by the database, not the browser.',
    why: 'The console should feel the same on day one and in year three.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-043',
    title: 'Every society has a real address',
    what: 'Creating a society now asks for the building, street, area, landmark, city, state and PIN code, plus an optional contact number. Each society page shows the address with a tap-to-call number and a Maps link.',
    why: 'A vendor has to find the gate on the first try.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-041',
    title: 'A calmer dashboard',
    what: 'The operator dashboard keeps only what needs attention now. Requests, every round and the money reports each get their own page in the sidebar.',
    why: 'One glance should say what to do next.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-040',
    title: 'The date, not just the countdown',
    what: 'Every group buy shows the day and time it closes, highlighted next to "Closes in 3 days", so neighbours can plan around it.',
    why: '"3 days" is easy to misjudge; "Thu 26 Nov, 6:30 pm" is not.',
    section: 'book',
    status: 'done',
  },
  {
    id: 'FEAT-039',
    title: 'Cancel with a reason, bring it back later',
    what: 'Cancelling a group buy asks the operator why, and residents see the reason. A cancelled round that never had a vendor can be reopened with a new date, and everyone who pledged is told their pledge still stands.',
    why: 'Plans change; demand should not be thrown away when they do.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-038',
    title: 'Fix a round without starting over',
    what: 'Operators can change an open round\'s closing date and price tiers. Pledges stay, the price everyone sees updates, and the automatic close and reminder move with the new date.',
    why: 'A typo in a price should not cost a round its neighbours.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-037',
    title: 'Requests you can\'t miss',
    what: 'When residents ask for a service, the operator dashboard opens with it, highlights the newest requests, and sorts them newest first or most asked. One tap opens a group buy with the society and service already chosen.',
    why: 'A request nobody sees is a group buy that never happens.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-036',
    title: 'Admins are just admins',
    what: 'An operator account belongs to no society. Operators add another admin with a phone number, and that person signs in at the admin page and runs every society from there.',
    why: 'Running the platform shouldn\'t mean pretending to live in one of its societies.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-035',
    title: 'Switch off, don\'t delete',
    what: 'Each member has a page with their details and every group buy they joined. An operator can switch an account off, which signs it out everywhere and stops sign-in, or pause a whole society\'s invite code, and switch either back on later.',
    why: 'Problems get handled without erasing anyone\'s history.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-032',
    title: 'A new society in two minutes',
    what: 'The operator creates a society and gets its invite code, a QR poster ready to print, and an invitation message to paste into the society WhatsApp group. Scanning the QR opens the app with the code already filled in.',
    why: 'Bringing a building on board should take a poster and a message, not a setup call.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-033',
    title: 'Every member, in one place',
    what: 'Operators see every user across societies, search by name or number, rename someone, and grant or remove admin access, with guards against locking themselves out.',
    why: 'Support starts with being able to find the person who is asking.',
    section: 'operators',
    status: 'done',
  },
  {
    id: 'FEAT-025',
    title: 'Lists that stay fast',
    what: 'Every list loads a page at a time with an explicit Show more, across societies and rounds.',
    why: 'Nothing is silently cut off as the number of societies grows.',
    section: 'operators',
    status: 'done',
  },
];

/**
 * Done work that is deliberately NOT on the site: internal tooling a visitor gains nothing
 * from (FEATURES.md: "do not mention"). The content test exempts exactly these.
 */
export const internalFeatures: ReadonlySet<string> = new Set(['FEAT-026']);
/** The website's own work items: the site is not a product feature to list on itself. */
export const siteFeatures: ReadonlySet<string> = new Set(['FEAT-028', 'FEAT-030', 'FEAT-057']);

export const featuresIn = (section: SectionId): Feature[] =>
  features.filter((f) => f.section === section);

/** What comes next, in order. Shipped work stays in the sections above; this is the road ahead. */
export const roadmap: { when: 'Now' | 'Next' | 'Later'; title: string; what: string }[] = [
  { when: 'Now', title: 'Ready for the first societies', what: 'Phone sign-in, the catalog, group-buy rounds, SMS and push, ratings, the operator dashboard, and a bulk-staples pilot are built and verified; the first society goes live in the pilot.' },
  { when: 'Now', title: 'Sign in with WhatsApp', what: 'Tap to verify: the resident sends one message, taps the matching number, and is signed in. Free per login; the SMS code stays as the fallback.' },
  { when: 'Next', title: 'WhatsApp round updates', what: 'Round alerts over WhatsApp where societies already live, behind the same notification interface that sends SMS and push today.' },
  { when: 'Next', title: 'More services, more societies', what: 'The catalog is data, not code: the operator adds a service and switches it on per society. The platform is multi-tenant from day one.' },
  { when: 'Later', title: 'Recurring plans and warranty', what: 'Own the relationship, not just the first job: a quarterly pest-control or pre-summer AC plan, with the vendor accountable through us.' },
  { when: 'Later', title: 'Vendor tools and new cities', what: 'A vendor-side view and regional operators once the pilot proves fill rates and ratings in one city.' },
];

/** Who gains what. One short panel per audience. */
export const audiences: { key: string; label: string; title: string; points: string[] }[] = [
  { key: 'residents', label: 'Residents', title: 'Cheaper, trusted, zero organising', points: ['Pay the pooled price, not the single-customer price: about ₹300 less on a ₹1,000 AC service.', 'One tap to join; the deadline and the vendor are handled.', 'A rating on every job keeps vendors honest.'] },
  { key: 'societies', label: 'Societies', title: 'A service the committee can offer', points: ['An invite code brings every flat in; every price is the society’s own.', 'Pooled demand gets one vendor visit instead of forty, and one delivery to the gate for staples.', 'Nothing to run: the operator opens rounds and books the work.'] },
  { key: 'vendors', label: 'Vendors', title: 'Ten jobs at one address', points: ['No per-job acquisition cost, no scattered travel: a filled round is a day’s work in one building.', 'A negotiated price for guaranteed volume.', 'Ratings build a track record that wins the next round.'] },
  { key: 'operator', label: 'The platform', title: 'Demand first, supply by negotiation', points: ['Residents signal demand before anyone buys; the operator negotiates with that number in hand.', 'A commission on each pooled job; no inventory, no payment risk in the pilot.', 'Defensibility is execution: vendor relationships, ratings, and recurring plans.'] },
];

/** The demo round in the hero. Prices are per unit; the tiers are the app's own shape. */
export const demoRound = {
  service: 'AC servicing',
  unit: 'AC',
  unitPlural: 'ACs',
  closesIn: '3 days',
  tiers: [
    { units: 1, price: 1000 },
    { units: 5, price: 800 },
    { units: 10, price: 700 },
  ],
  /** Neighbours already in when the page loads. */
  startUnits: 3,
};

/**
 * The catalog as seeded (FEAT-002 + FEAT-014): 23 services across six categories, with the
 * seed's indicative prices and unit nouns (FEAT-010). `round` marks a demo open round
 * (units pledged, the target, its ladder, hours to the deadline); `asked` a demo count of
 * neighbours who tapped "Ask for this" (FEAT-022). Both are illustrative states, not live data.
 */
export type Category = 'Appliances' | 'Home Care' | 'Renovation' | 'Utilities' | 'Vehicle' | 'Bulk Staples';
export const CATEGORIES: Category[] = ['Appliances', 'Home Care', 'Renovation', 'Utilities', 'Vehicle', 'Bulk Staples'];

export interface CatalogItem {
  name: string;
  /** The seed's slug (apps/backend/prisma/seed.ts); catalog.seed.test.ts pins price and nouns by it. */
  slug: string;
  category: Category;
  /** Indicative price per unit, rupees. */
  price: number;
  unit: string;
  units: string;
  round?: { pledged: number; target: number; tiers: { units: number; price: number }[]; hoursLeft: number };
  asked?: number;
}

export const catalog: CatalogItem[] = [
  { name: 'AC servicing', slug: 'ac-servicing', category: 'Appliances', price: 499, unit: 'AC unit', units: 'AC units', round: { pledged: 6, target: 10, tiers: [{ units: 1, price: 499 }, { units: 5, price: 449 }, { units: 10, price: 399 }], hoursLeft: 52 } },
  { name: 'RO water purifier service', slug: 'ro-service', category: 'Appliances', price: 399, unit: 'purifier', units: 'purifiers' },
  { name: 'Washing machine service', slug: 'washing-machine-service', category: 'Appliances', price: 449, unit: 'machine', units: 'machines', asked: 2 },
  { name: 'Kitchen chimney cleaning', slug: 'chimney-cleaning', category: 'Appliances', price: 699, unit: 'chimney', units: 'chimneys' },
  { name: 'Geyser service', slug: 'geyser-service', category: 'Appliances', price: 349, unit: 'geyser', units: 'geysers', asked: 5 },
  { name: 'Pest control', slug: 'pest-control', category: 'Home Care', price: 899, unit: 'flat', units: 'flats', asked: 4 },
  { name: 'Deep cleaning', slug: 'deep-cleaning', category: 'Home Care', price: 2499, unit: 'flat', units: 'flats', round: { pledged: 7, target: 12, tiers: [{ units: 1, price: 2499 }, { units: 6, price: 2199 }, { units: 12, price: 1999 }], hoursLeft: 100 } },
  { name: 'Bathroom wash', slug: 'bathroom-wash', category: 'Home Care', price: 599, unit: 'bathroom', units: 'bathrooms' },
  { name: 'Sofa shampooing', slug: 'sofa-shampoo', category: 'Home Care', price: 249, unit: 'seat', units: 'seats', asked: 2 },
  { name: 'Termite treatment', slug: 'termite-treatment', category: 'Home Care', price: 2999, unit: 'flat', units: 'flats', asked: 6 },
  { name: 'Bed bug treatment', slug: 'bed-bug-treatment', category: 'Home Care', price: 1499, unit: 'flat', units: 'flats' },
  { name: 'Mattress cleaning', slug: 'mattress-cleaning', category: 'Home Care', price: 499, unit: 'mattress', units: 'mattresses' },
  { name: 'Painting', slug: 'painting', category: 'Renovation', price: 3500, unit: 'room', units: 'rooms' },
  { name: 'Pre-monsoon waterproofing', slug: 'waterproofing', category: 'Renovation', price: 2499, unit: 'area', units: 'areas', asked: 3 },
  { name: 'Water tank cleaning', slug: 'water-tank-cleaning', category: 'Utilities', price: 799, unit: 'tank', units: 'tanks', round: { pledged: 3, target: 8, tiers: [{ units: 1, price: 799 }, { units: 4, price: 699 }, { units: 8, price: 599 }], hoursLeft: 30 } },
  { name: 'Inverter battery check', slug: 'inverter-battery-check', category: 'Utilities', price: 299, unit: 'battery', units: 'batteries' },
  { name: 'Mosquito mesh fitting', slug: 'mosquito-mesh', category: 'Utilities', price: 650, unit: 'window', units: 'windows', asked: 1 },
  { name: 'Doorstep car wash', slug: 'car-wash', category: 'Vehicle', price: 399, unit: 'car', units: 'cars', round: { pledged: 5, target: 12, tiers: [{ units: 1, price: 399 }, { units: 6, price: 349 }, { units: 12, price: 299 }], hoursLeft: 20 } },
  { name: 'Car interior detailing', slug: 'car-interior-detailing', category: 'Vehicle', price: 1499, unit: 'car', units: 'cars' },
  { name: 'Bike service', slug: 'bike-service', category: 'Vehicle', price: 599, unit: 'bike', units: 'bikes', asked: 3 },
  { name: 'Basmati rice, 25 kg', slug: 'basmati-rice-25kg', category: 'Bulk Staples', price: 2750, unit: 'bag', units: 'bags', round: { pledged: 14, target: 20, tiers: [{ units: 1, price: 2750 }, { units: 10, price: 2600 }, { units: 20, price: 2450 }], hoursLeft: 140 } },
  { name: 'Sunflower oil, 15 L', slug: 'sunflower-oil-15l', category: 'Bulk Staples', price: 2100, unit: 'tin', units: 'tins' },
  { name: 'Whole wheat atta, 10 kg', slug: 'whole-wheat-atta-10kg', category: 'Bulk Staples', price: 480, unit: 'bag', units: 'bags', asked: 4 },
];

/** What the waitlist form offers to tick (FEAT-057): the catalog's most common jobs, by slug. Nine fit without scrolling. */
export const waitlistServices: readonly string[] = [
  'ac-servicing', 'pest-control', 'deep-cleaning', 'water-tank-cleaning', 'ro-service',
  'chimney-cleaning', 'painting', 'car-wash', 'basmati-rice-25kg',
];
