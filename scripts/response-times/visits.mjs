/**
 * What the measurement of the response times opens and sends: the path of every
 * page and the request of every route handler.
 *
 * A page or handler needs an entry here only when it differs from the default:
 * a page is opened signed in as a member with its setup done, a handler gets its
 * path with VALUES, a session and an empty JSON object, and the stand-in for the
 * api answers it with an empty JSON object.
 */
const UUID = '11111111-1111-4111-8111-111111111111';

/** Stands for the api and for the error reporting; nothing outside is reached. */
export const API_PORT = 3001;
export const DSN = `http://key@127.0.0.1:${API_PORT}/1`;

/** The value of a dynamic segment. */
const VALUES = {
  accountId: '22222222-2222-4222-8222-222222222222',
  code: '1a2b3c4d',
  day: '2026-06-01',
  file: '1.jpg',
  id: UUID,
  messageId: UUID,
  npub: `npub1${'2'.repeat(58)}`,
  paymentHash: 'a'.repeat(64),
  pubkey: `02${'a'.repeat(64)}`,
  sparkPubkey: `02${'a'.repeat(64)}`,
  username: 'carol',
  viewKey: 'a'.repeat(64),
};

/** Stands for a photo; the handlers pass it on unread. */
const IMAGE = Buffer.alloc(50_000);

const FOND_SUMMARY = {
  username: VALUES.username,
  receivedSats: 2100,
  paidOutSats: 1000,
  feesSats: 10,
  balanceSats: 1090,
  balanceSyncedAt: '2026-06-01T00:00:00.000Z',
  payoutsPaid: 1,
  payoutsPaidUsd: '1.00',
  onchainAddress: null,
};

/**
 * @type {Record<string, { path?: string, body?: string | object, answer?: object, events?: string }>}
 * `answer` is what the stand-in for the api gives; a Buffer goes out as an image.
 * `events` is the start of the stream it opens on a path that ends in `/events`.
 */
const HANDLERS = {
  'GET /banners/[accountId]': { answer: IMAGE },
  // Asks for the summary first, to check the handle, then for the payments; one answer serves both.
  'GET /fonds/[username]/payments': { answer: { ...FOND_SUMMARY, payments: [], next: null } },
  'GET /fonds/[username]/payments/events': {
    answer: FOND_SUMMARY,
    events: 'event: payments\ndata: {}\n\n',
  },
  'GET /fonds/[username]/summary': { answer: FOND_SUMMARY },
  'GET /l/[code]': { answer: { kind: 'message', id: UUID } },
  'GET /messages/[id]/[file]': { path: `/messages/${UUID}/video.mp4` },
  'GET /pictures/[accountId]': { answer: IMAGE },
  'POST /conversations/[id]/messages/[messageId]/translate': { body: { target: 'de' } },
  'POST /monitoring': { body: `{"dsn":"${DSN}"}\n{"type":"event"}\n{}\n` },
  'POST /monitoring/csp': {
    body: {
      'csp-report': {
        'document-uri': 'http://localhost:3000/welcome',
        'effective-directive': 'img-src',
        'blocked-uri': 'https://example.com',
      },
    },
  },
  'POST /translate': { body: { messageId: UUID, target: 'de' } },
};

const MODERATOR = { role: 'moderator' };
/** Nobody signed in. */
const GUEST = { role: null };

const NOTE = {
  name: 'Ada',
  createdAt: '2026-08-28T12:00:00.000Z',
  sats: 0,
  payable: false,
  hasPhoto: false,
  role: 'verified',
  replyCount: 0,
};
/** An open application, which a moderator reads. */
const APPLICATION = {
  ...MODERATOR,
  answers: {
    [`/funding/applications/${VALUES.accountId}`]: {
      account: { id: VALUES.accountId, name: 'Ada', role: 'verified', lightningAddress: null },
      grant: {
        status: 'pending',
        appliedAt: Date.parse(NOTE.createdAt),
        trialUtcDate: null,
        admittedAt: null,
        decidedAt: null,
      },
      messages: [{ ...NOTE, id: UUID, text: 'Note of the applicant' }],
    },
  },
  shows: 'Note of the applicant',
};
const GIVER = { accountId: VALUES.accountId, name: 'Bea', username: 'bea' };
const REPAYMENT = { ...GIVER, amount: null, sats: 10, via: 'lightning' };

/**
 * @type {Record<string, { path?: string, role?: string | null, setup?: string, lands?: string,
 *   answers?: Record<string, object>, shows?: string }>}
 * `role` is the rank of the session and `setup` its open step, `lands` the path
 * at the end of a page that only leads on. `{viewKey}` is that of the session.
 * `answers` are records by path that the mock api does not have, and `shows` is
 * a text of the record the page has to show.
 */
const PAGES = {
  '/fonds/[username]': { path: '/fonds/tondo-fond' },
  '/grants/applications': MODERATOR,
  '/grants/applications/[accountId]': APPLICATION,
  '/grants/payments/amounts': { role: 'initiator', shows: 'Everyone in the grant program' },
  '/grants/payments/comment': { role: 'initiator', shows: 'Not set' },
  '/grants/payments/moderators': { role: 'initiator', shows: 'No moderators' },
  '/login': GUEST,
  '/members/[accountId]/verify': {
    ...MODERATOR,
    answers: {
      [`/forum/members/${VALUES.accountId}`]: {
        ...GIVER,
        location: null,
        role: 'basis',
        id: VALUES.accountId,
        lightningAddress: null,
        createdAt: NOTE.createdAt,
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
        aboutMe: null,
        trust: { verifiedBy: null, proposedBy: null, confirmedBy: null, appointedBy: null },
      },
    },
    shows: 'Does this stored name match',
  },
  '/messages/[id]': {
    answers: { [`/forum/messages/${UUID}`]: { ...NOTE, id: UUID, text: 'Hello from Ada' } },
    shows: 'Hello from Ada',
  },
  '/messages/[id]/author': {
    path: `/messages/${UUID}/author?name=Robin`,
    answers: {
      [`/public-messages/${UUID}/external-profile`]: {
        name: 'Robin',
        npub: 'npub1example',
        nip05: 'robin@nostr.example',
        lud16: 'pay@ln.example',
        postCount: 1,
        replyCount: 1,
      },
    },
    shows: 'robin@nostr.example',
  },
  '/messages/[id]/repayment-list': {
    answers: {
      [`/messages/${UUID}/repayment`]: {
        currency: 'BTC',
        fundedAt: '2026-10-09T12:00:00.000Z',
        startsOn: '2026-11-01',
        termDays: 2,
        daysDue: 1,
        daysPaid: 0,
        unassignedSats: 0,
        givers: [{ ...GIVER, givenSats: 20, givenAmount: null }],
        repayments: [
          { ...REPAYMENT, dayIndex: 0, dueOn: '2026-11-01', status: 'due' },
          { ...REPAYMENT, dayIndex: 1, dueOn: '2026-11-02', status: 'scheduled' },
        ],
        next: null,
      },
    },
    shows: 'Scheduled',
  },
  '/moderate': MODERATOR,
  '/moderate/applications': { ...MODERATOR, lands: '/grants/applications' },
  '/moderate/applications/[accountId]': {
    ...APPLICATION,
    lands: `/grants/applications/${VALUES.accountId}`,
  },
  '/moderate/group': {
    ...MODERATOR,
    answers: {
      '/conversations/moderator-group': {
        conversation: {
          id: 'group',
          kind: 'moderator_group',
          name: 'Moderators',
          lastText: 'Hello mods',
          lastAt: NOTE.createdAt,
          lastFromMe: false,
          lastSats: 0,
        },
      },
      '/conversations/group': {
        messages: [
          {
            id: UUID,
            name: 'Ada',
            text: 'Hello mods',
            createdAt: NOTE.createdAt,
            fromMe: false,
            sats: 0,
          },
        ],
      },
    },
    shows: 'Hello mods',
  },
  '/moderate/handbook': MODERATOR,
  '/moderate/hidden': MODERATOR,
  '/moderate/payouts': MODERATOR,
  '/moderate/proposals': MODERATOR,
  '/moderate/shops': MODERATOR,
  '/pl': {
    // The payment link of https://21.gifts/.well-known/lnurlp/ada
    path: '/pl?lightning=LNURL1DP68GURN8GHJ7V339ENKJEN5WVHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9ASKGCGMXDMGQ',
    answers: {
      '/pay/ada': {
        name: 'Ada Lovelace',
        username: 'ada',
        minSats: 1,
        maxSats: 100_000_000,
        charge: null,
      },
    },
    shows: 'Ada Lovelace',
  },
  '/profile/apply': { lands: '/grants/apply' },
  '/recover': GUEST,
  '/settings/previous-wallets/[sparkPubkey]': {
    answers: {
      '/me/previous-wallets': {
        wallets: [
          {
            sparkPubkey: VALUES.sparkPubkey,
            sparkAddress: 'spark1old',
            replacedAt: Date.parse(NOTE.createdAt),
            balanceSats: 21_000,
          },
        ],
      },
    },
    shows: 'type its 12 words',
  },
  '/setup/name': { setup: 'name' },
  '/setup/rules': { setup: 'rules' },
  '/setup/username': { setup: 'username' },
  '/view/[viewKey]': { path: '/view/{viewKey}' },
  '/wallet/payment': {
    // A payment of src/lib/wallet/payment-fixtures.ts
    path: '/wallet/payment?id=f43f0362-edf9-4387-8edb-e18af9bb4dbc&visual=history-rows',
    shows: 'Gift on your post',
  },
};

const fill = (pattern) => pattern.replace(/\[(\w+)\]/g, (_, name) => VALUES[name]);

/**
 * The request of a route handler.
 * @param {string} name `<METHOD> <path>`
 * @returns {{ name: string, method: string, path: string, body?: string, answer: object,
 *   events?: string }}
 */
export function requestOf(name) {
  const [method, pattern] = name.split(' ');
  const { path = fill(pattern), body = {}, answer = {}, events } = HANDLERS[name] ?? {};
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { name, method, path, body: method === 'GET' ? undefined : text, answer, events };
}

/**
 * The visit of a page.
 * @param {string} name
 * @returns {{ name: string, path: string, lands: string, role: string | null, setup?: string,
 *   answers: Record<string, object>, shows: string }}
 */
export function visitOf(name) {
  const {
    path = fill(name),
    role = 'basis',
    setup,
    lands = path.replace(/[?#].*/, ''),
    answers = {},
    shows = '',
  } = PAGES[name] ?? {};
  return { name, path, role, setup, lands, answers, shows };
}

/** The entries of pages and handlers the code does not have. */
export const unknownOf = (endpoints) =>
  [...Object.keys(PAGES), ...Object.keys(HANDLERS)].filter((name) => !endpoints.includes(name));
