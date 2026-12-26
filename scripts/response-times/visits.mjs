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

/**
 * @type {Record<string, { path?: string, body?: string | object, answer?: object }>}
 * `answer` is what the stand-in for the api gives; a Buffer goes out as an image.
 */
const HANDLERS = {
  'GET /banners/[accountId]': { answer: IMAGE },
  'GET /fonds/[username]/summary': {
    answer: {
      username: VALUES.username,
      receivedSats: 2100,
      paidOutSats: 1000,
      feesSats: 10,
      balanceSats: 1090,
      balanceSyncedAt: '2026-06-01T00:00:00.000Z',
      payoutsPaid: 1,
      payoutsPaidUsd: '1.00',
      onchainAddress: null,
    },
  },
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

/**
 * @type {Record<string, { path?: string, role?: string | null, setup?: string, lands?: string }>}
 * `role` is the rank of the session and `setup` its open step, `lands` the path
 * at the end of a page that only leads on. `{viewKey}` is that of the session.
 */
const PAGES = {
  '/fonds/[username]': { path: '/fonds/tondo-fond' },
  '/grants/applications': MODERATOR,
  '/grants/applications/[accountId]': MODERATOR,
  '/grants/payments/amounts': MODERATOR,
  '/grants/payments/comment': MODERATOR,
  '/grants/payments/moderators': MODERATOR,
  '/login': GUEST,
  '/members/[accountId]/verify': MODERATOR,
  '/moderate': MODERATOR,
  '/moderate/applications': { ...MODERATOR, lands: '/grants/applications' },
  '/moderate/applications/[accountId]': {
    ...MODERATOR,
    lands: `/grants/applications/${VALUES.accountId}`,
  },
  '/moderate/group': MODERATOR,
  '/moderate/handbook': MODERATOR,
  '/moderate/hidden': MODERATOR,
  '/moderate/payouts': MODERATOR,
  '/moderate/proposals': MODERATOR,
  '/moderate/shops': MODERATOR,
  '/profile/apply': { lands: '/grants/apply' },
  '/recover': GUEST,
  '/setup/name': { setup: 'name' },
  '/setup/rules': { setup: 'rules' },
  '/setup/username': { setup: 'username' },
  '/view/[viewKey]': { path: '/view/{viewKey}' },
};

const fill = (pattern) => pattern.replace(/\[(\w+)\]/g, (_, name) => VALUES[name]);

/**
 * The request of a route handler.
 * @param {string} name `<METHOD> <path>`
 * @returns {{ name: string, method: string, path: string, body?: string, answer: object }}
 */
export function requestOf(name) {
  const [method, pattern] = name.split(' ');
  const { path = fill(pattern), body = {}, answer = {} } = HANDLERS[name] ?? {};
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { name, method, path, body: method === 'GET' ? undefined : text, answer };
}

/**
 * The visit of a page.
 * @param {string} name
 * @returns {{ name: string, path: string, lands: string, role: string | null, setup?: string }}
 */
export function visitOf(name) {
  const { path = fill(name), role = 'basis', setup, lands } = PAGES[name] ?? {};
  return { name, path, role, setup, lands: lands ?? path.replace(/[?#].*/, '') };
}

/** The entries of pages and handlers the code does not have. */
export const unknownOf = (endpoints) =>
  [...Object.keys(PAGES), ...Object.keys(HANDLERS)].filter((name) => !endpoints.includes(name));
