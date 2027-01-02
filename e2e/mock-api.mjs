#!/usr/bin/env node
/**
 * In-process 21.gifts api stub for Playwright. Speaks the public HTTP
 * protocol so Next.js same-origin proxies succeed. Not a Lightning node:
 * callbacks accept any signature. Pay-on-note uses POST /messages/:id/invoice.
 */
import fs from 'node:fs';
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

const PORT = 3001;
const HOST = '127.0.0.1';

/** @type {Map<string, object>} */
const byToken = new Map();
/** @type {Map<string, { type: 'register' | 'authenticate' | 'replace' | 'seed', account?: object, requestedName?: string, claimAccountId?: string, accountId?: string }>} */
const byPasskey = new Map();
/** @type {Map<string, object>} */
const byPasskeyCredential = new Map();
/** @type {Array<{ id: string, accountId?: string, name: string, text: string, createdAt: string, sats: number, payable: boolean, hasPhoto: boolean, role: string, goalSats?: number, goalRepayable?: true, goalFundedAt?: string, goalClosedAt?: string, deletedAt?: string, inReplyTo?: string, parent?: string }>} */
const forumMessages = [];
/** @type {Array<{ id: string, name: string, text: string, createdAt: string }>} */
const contactMessages = [];
/** @type {Array<{ id: string, kind: 'member_member' | 'member_platform' | 'member_damus', name: string, lastText: string, lastAt: string, lastFromMe: boolean, lastReadAt?: string, ownerId: string, messages: Array<{ id: string, name: string, text: string, createdAt: string, fromMe: boolean, giftFor?: string }> }>} */
const conversations = [];
/** @type {Map<string, Buffer>} */
const forumPhotos = new Map();
/** @type {Map<string, Buffer>} keyed `${messageId}:${index}` */
const conversationPhotos = new Map();
/** @type {Map<string, Buffer>} */
const aboutMePhotos = new Map();
/** @type {Map<string, { hash: string, text: string }>} keyed `${messageId}\0${target}` */
const messageTranslations = new Map();
/** accountId → wallet data reports received (`POST /me/wallet/report`). */
const walletReports = new Map();
/** accountId → interaction events received (`POST /me/events`). */
const interactionEvents = new Map();
/** Share boxes: box id → `{ accountId, ciphertext, ownerAccountId, createdAt, updatedAt }` (`/me/held-shares`). */
const heldShareBoxes = new Map();

/**
 * Fixed mock fiat rate for every fiat currency: 100,000 currency units per BTC.
 * Therefore one cent is exactly 10 sats and conversion stays integer-only.
 */
const MOCK_FIAT_SATS_PER_CENT = 10n;

/** Mutable, explicitly known repayment fixtures used by the loan endpoint tests. */
const repaymentLoans = new Map([
  [
    'loan-a',
    {
      currency: 'BTC',
      fundedAt: '2026-09-26T10:00:00.000Z',
      closedAt: '2026-09-26T10:00:00.000Z',
      collectedSats: 30_000,
      collectedAmount: null,
      maxSats: 19_000,
      maxAmount: null,
    },
  ],
  [
    'loan-b',
    {
      currency: 'PHP',
      fundedAt: '2026-09-26T10:00:00.000Z',
      closedAt: '2026-09-26T10:00:00.000Z',
      collectedSats: 300_000,
      collectedAmount: '300.00',
      maxSats: 180_000,
      maxAmount: '180.00',
    },
  ],
  [
    'loan-collecting',
    {
      currency: 'BTC',
      fundedAt: null,
      closedAt: null,
      collectedSats: 8_000,
      collectedAmount: null,
      maxSats: 8_000,
      maxAmount: null,
    },
  ],
  [
    'loan-closed-partial',
    {
      currency: 'BTC',
      fundedAt: null,
      closedAt: '2026-10-03T10:00:00.000Z',
      collectedSats: 8_000,
      collectedAmount: null,
      maxSats: 7_900,
      maxAmount: null,
    },
  ],
]);

/**
 * Keep a public credit fixture's authoritative stamps in step with its repayment fixture. Like the
 * api, a close below the goal also stamps `goalFundedAt`, with the same instant.
 */
function syncForumLoanClosedAt(messageId, closedAt) {
  if (closedAt === null) return;
  const message = forumMessages.find((row) => row.id === messageId && row.goalRepayable === true);
  if (message !== undefined) {
    message.goalFundedAt ??= closedAt;
    message.goalClosedAt = closedAt;
  }
}

/** @param {string} text @returns {bigint | null} positive decimal cents, without floats. */
function mockFiatCents(text) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text);
  if (match === null) return null;
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
}

/** Most boxes one account keeps, as the api allows. */
const HELD_SHARES_MAX = 50;

/**
 * The box id of a `/me/held-shares/:id` path, or `''` when it is not
 * percent-encoded validly (an empty id is refused like any malformed id).
 *
 * @param {string} pathName
 * @returns {string}
 */
function heldShareBoxIdFromPath(pathName) {
  try {
    return decodeURIComponent(pathName.slice('/me/held-shares/'.length));
  } catch {
    return '';
  }
}

/**
 * Checks an owner account id a holder's app reports for one of its boxes, as
 * the api does: a string naming another existing account.
 *
 * @param {unknown} ownerAccountId
 * @param {string} holderAccountId
 * @returns {{ status: 400 | 404, error: string } | null} The refusal, or `null` when accepted.
 */
function heldShareOwnerRefusal(ownerAccountId, holderAccountId) {
  if (typeof ownerAccountId !== 'string' || ownerAccountId === '') {
    return { status: 400, error: 'Expected an owner account id' };
  }
  if (ownerAccountId === holderAccountId) {
    return { status: 400, error: 'The owner must be another account' };
  }
  if (![...byToken.values()].some((row) => row.id === ownerAccountId)) {
    return { status: 404, error: 'No account with that id' };
  }
  return null;
}

/** Same order as `ROLE_ORDER` in `src/lib/roles.ts`: a named role means that role or higher. */
const ROLE_ORDER = [
  'basis',
  'verified',
  'director',
  'moderator',
  'fond',
  'software_developer',
  'initiator',
  'founder',
];

/**
 * The note of the shop of `GET /shops`: a visitor without a session sees it alone and in the active list. Its text holds
 * a short link (to itself), as posts do, so the page asks where the link leads.
 */
const SHOP_NOTE = {
  id: '11111111-1111-4111-8111-111111111111',
  accountId: 'acc-luna',
  name: 'Cafe Luna',
  text: 'Coffee, gifts, and moonlight. https://21.gifts/l/11111111',
  createdAt: '2026-08-28T12:00:00.000Z',
  sats: 21,
  payable: true,
  hasPhoto: false,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
  shopNpub: null,
};

/** The one open payout each Fond fixture account sees today. */
const FOND_PAYOUT_ROW = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'daily',
  status: 'owed',
  utcDay: '2026-01-07',
  paymentHash: null,
};

/** BOLT11 and fee-free Spark invoice the fixture returns. */
const FOND_INVOICE = {
  bolt11: 'lnbc1e2efondpayout',
  sparkInvoice: 'spark1e2efondpayout',
};

/** The fixture invoice's payment hash, as the api identifies the send. */
const FOND_PAYMENT_HASH = 'ab'.repeat(32);

/** Public `GET /fond/summary` fixture, as the api answers for `/fonds/tondo-fond`. */
const FOND_SUMMARY = {
  username: 'tondo-fond',
  onchainAddress: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
  receivedSats: 210000,
  paidOutSats: 21000,
  feesSats: 210,
  balanceSats: 189000,
  balanceSyncedAt: '2026-11-11T10:00:00.000Z',
  payoutsPaid: 3,
  payoutsPaidUsd: '3.00',
};

/** First public `GET /fond/payments` page, newest first. */
const FOND_PAYMENTS = {
  payments: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      direction: 'in',
      amountSats: 21000,
      paidAt: '2026-11-11T13:31:01.000Z',
      storedFiat: null,
      counterparty: null,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      direction: 'in',
      amountSats: 10000,
      paidAt: '2026-11-10T09:15:00.000Z',
      storedFiat: null,
      counterparty: {
        accountId: '44444444-4444-4444-8444-444444444444',
        username: 'alice',
        name: 'Alice',
      },
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      direction: 'out',
      amountSats: 5000,
      paidAt: '2026-11-09T18:00:00.000Z',
      storedFiat: { currency: 'USD', amount: '3.00' },
      counterparty: null,
    },
  ],
  next: 'fond-payments-next',
};

/** Second public `GET /fond/payments` page, reached with the first page's cursor. */
const FOND_PAYMENTS_MORE = {
  payments: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      direction: 'in',
      amountSats: 1000,
      paidAt: '2026-11-08T08:00:00.000Z',
      storedFiat: null,
      counterparty: null,
    },
  ],
  next: null,
};

/**
 * Per-session Fond fixture state. Keeping it per bearer lets parallel tests
 * each invoice and settle their own fixture row.
 *
 * @type {Map<string, { lists: number, invoices: number, invoiceRequests: number, invoice: { id: string, bolt11: string, paymentHash: string, sparkInvoice: string | null } | null, sparkInvoice: string | null, settled: boolean }>}
 */
const fondPayoutStates = new Map();

/**
 * The Fond fixture state of one session, created empty on first use.
 *
 * @param {string} token - Bearer session.
 * @returns The session's list, invoice, and settlement state.
 */
function fondPayoutState(token) {
  let state = fondPayoutStates.get(token);
  if (state === undefined) {
    state = {
      lists: 0,
      invoices: 0,
      invoiceRequests: 0,
      invoice: null,
      sparkInvoice: FOND_INVOICE.sparkInvoice,
      settled: false,
    };
    fondPayoutStates.set(token, state);
  }
  return state;
}

/**
 * The fixture row as the api would list it now: still owed before an invoice,
 * `invoiced` with that invoice's payment hash after one, and gone once the
 * worker records the send.
 *
 * @param {{ invoice: { paymentHash: string } | null, settled: boolean }} state - Session state.
 * @returns The row, or `null` when the api worker has settled it.
 */
function fondPayoutRow(state) {
  if (state.settled) {
    return null;
  }
  if (state.invoice === null) {
    return FOND_PAYOUT_ROW;
  }
  return {
    ...FOND_PAYOUT_ROW,
    status: 'invoiced',
    paymentHash: state.invoice.paymentHash,
  };
}

function roleAtLeast(role, min) {
  return ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf(min);
}

/**
 * Deposit addresses the Fond sessions registered through
 * `PUT /fond/deposit-address`, per bearer, with the number of calls.
 *
 * @type {Map<string, { address: string | null, puts: number }>}
 */
const fondDepositAddresses = new Map();

/** Shape of a Bitcoin mainnet address, as the api checks it. */
const MAINNET_ADDRESS_RE =
  /^(?:bc1q[02-9ac-hj-np-z]{38}|bc1[qp][02-9ac-hj-np-z]{58}|[13][1-9A-HJ-NP-Za-km-z]{25,33})$/;

/**
 * Whether a bearer may use the Fond payout fixtures: an account minted by
 * `/e2e/role-session` at rank `fond` or above.
 *
 * @param {string | null} token - Bearer session.
 * @returns {boolean} Whether the Fond fixture handlers answer it.
 */
function fondPayer(token) {
  if (token === null) {
    return false;
  }
  const account = byToken.get(token);
  return account !== undefined && roleAtLeast(account.role, 'fond');
}

function hex(bytes) {
  return Buffer.from(bytes).toString('hex');
}

function b64url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/u, '');
}

/**
 * True when the thread has inbound mail newer than last-read.
 *
 * @param {{ lastReadAt?: string, messages: Array<{ createdAt: string, fromMe: boolean }> }} row
 */
function conversationUnread(row) {
  const lastReadAt = typeof row.lastReadAt === 'string' ? row.lastReadAt : null;
  return row.messages.some(
    (message) => message.fromMe !== true && (lastReadAt === null || message.createdAt > lastReadAt),
  );
}

/**
 * Public conversation list-row fields, including `unread`.
 *
 * @param {{ id: string, kind?: string, name: string, lastText: string, lastAt: string, lastFromMe?: boolean, lastReadAt?: string, messages: Array<{ createdAt: string, fromMe: boolean }> }} row
 */
function publicConversation(row) {
  return {
    id: row.id,
    kind: row.kind ?? 'member_member',
    name: row.name,
    lastText: row.lastText,
    lastAt: row.lastAt,
    lastFromMe: row.lastFromMe === true,
    lastSats: Number(row.lastSats ?? 0),
    unread: conversationUnread(row),
  };
}

/**
 * Sends `bytes` whole, or one byte range when the caller asks.
 * Chromium reads a range before a video reports its width.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {Buffer} bytes
 * @param {string} contentType
 */
function sendByteRange(req, res, bytes, contentType) {
  const common = {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  };
  const raw = req.headers.range;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (typeof header !== 'string' || header.trim() === '') {
    res.writeHead(200, { ...common, 'content-length': String(bytes.length) });
    res.end(bytes);
    return;
  }
  const match = /^bytes=(\d+)-(\d*)$/.exec(header.trim());
  const start = match === null ? Number.NaN : Number(match[1]);
  const end =
    match === null
      ? Number.NaN
      : match[2] === ''
        ? bytes.length - 1
        : Math.min(Number(match[2]), bytes.length - 1);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start >= bytes.length) {
    res.writeHead(416, { ...common, 'content-range': `bytes */${bytes.length}` });
    res.end();
    return;
  }
  const body = Buffer.from(bytes.subarray(start, end + 1));
  res.writeHead(206, {
    ...common,
    'content-range': `bytes ${start}-${end}/${bytes.length}`,
    'content-length': String(body.length),
  });
  res.end(body);
}

function json(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type, user-agent',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    ...extraHeaders,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function bearer(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token === '' ? null : token;
}

/**
 * Parses a request body that must be one JSON object.
 *
 * @param {string} rawBody
 * @returns {Record<string, any> | null} The object, or `null` for anything else.
 */
function jsonObject(rawBody) {
  try {
    const parsed = JSON.parse(rawBody);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * True when `value` is a JSON object with no keys beyond `keys`, as a
 * `.strict()` schema of the api demands.
 *
 * @param {unknown} value
 * @param {string[]} keys
 * @returns {boolean}
 */
function isStrictObject(value, keys) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

/**
 * True when `value` is a wallet identity key the api can normalize: trimmed
 * and lower-cased, `02` or `03` and 64 hex digits.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
function isSparkPubkey(value) {
  return typeof value === 'string' && /^0[23][0-9a-f]{64}$/.test(value.trim().toLowerCase());
}

function hasName(account) {
  return account.name !== null && String(account.name).trim() !== '';
}

function hasUsername(account) {
  return account.username !== null && String(account.username).trim() !== '';
}

/**
 * True when the member can receive gifts: their own in-app wallet is
 * verified. The api reports the gap as the `lightning-address` key.
 */
function canReceive(account) {
  return account.sparkWalletVerified === true;
}

function hasRules(account) {
  return account.rulesAgreedAt !== null;
}

/**
 * Derive a LUD-16 local-part from a display name (same charset as the api).
 *
 * @param {string} name
 * @returns {string | null}
 */
function usernameFromName(name) {
  const slug = String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (slug === '' || slug === 'user') {
    return null;
  }
  return slug;
}

/**
 * True when another account already owns this handle.
 *
 * @param {string} username
 * @param {string} accountId
 * @returns {boolean}
 */
function usernameTaken(username, accountId) {
  const needle = username.trim().toLowerCase();
  for (const row of byToken.values()) {
    if (
      row.id !== accountId &&
      hasUsername(row) &&
      String(row.username).trim().toLowerCase() === needle
    ) {
      return true;
    }
  }
  return false;
}

/** Refresh `missing` from filled fields. */
function refreshMissing(account) {
  const missing = [];
  if (!hasName(account)) missing.push('name');
  if (!hasUsername(account)) missing.push('username');
  if (!canReceive(account)) missing.push('lightning-address');
  if (!hasRules(account)) missing.push('rules');
  account.missing = missing;
}

/**
 * Advance `setup` only when the current step is satisfied. There is no
 * address step: a member receives on their own in-app wallet, so the setup
 * runs name, username, rules. A member who cannot receive yet keeps the
 * `lightning-address` key in `missing`, which gates forum posts.
 *
 * @param {object} account
 */
function afterFieldWrite(account) {
  refreshMissing(account);
  const afterUsername = hasRules(account) ? null : 'rules';
  const afterName = hasUsername(account) ? afterUsername : 'username';
  if (account.setup === 'wallet' || account.setup === 'lightning-address') {
    account.setup = hasName(account) ? afterName : 'name';
  } else if (account.setup === 'name' && hasName(account)) {
    account.setup = afterName;
  } else if (account.setup === 'username' && hasUsername(account)) {
    account.setup = afterUsername;
  } else if (account.setup === 'rules' && hasRules(account)) {
    account.setup = null;
  }
}

function newAccount(linkingKey) {
  const account = {
    id: `acc_${hex(randomBytes(8))}`,
    linkingKey,
    role: 'basis',
    name: null,
    username: null,
    location: null,
    lightningAddress: null,
    lightningAddressVerified: false,
    forumLawsDismissed: false,
    // The api starts at false; the stub starts at true so the wallet tour does not cover
    // every signed-in /welcome spec. POST /e2e/wallet-intro-unseen sets it back to false.
    walletIntroSeen: true,
    hadExternalWallet: false,
    createdAt: Date.now(),
    rulesAgreedAt: null,
    viewKey: hex(randomBytes(32)),
    aboutMe: null,
    aboutMeHasPhoto: false,
    setup: 'name',
    walletRequired: true,
    walletBackupSeenAt: null,
    heartSats: 1,
    missing: ['name', 'username', 'lightning-address', 'rules'],
  };
  return account;
}

/** Canned member profile UUID for e2e. */
const E2E_MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const E2E_MEMBER_PROFILE = {
  id: E2E_MEMBER_ID,
  name: 'Carol',
  username: 'carol',
  location: 'Zug',
  role: 'verified',
  lightningAddress: 'carol@21.gifts',
  createdAt: '2026-01-15T12:00:00.000Z',
  aboutMe: null,
  aboutMeHasPhoto: false,
  profileMessage: {
    id: '33333333-3333-4333-8333-333333333333',
    accountId: E2E_MEMBER_ID,
    name: 'Carol',
    text: 'Hello from my profile note.',
    createdAt: '2026-08-01T10:00:00.000Z',
    sats: 21,
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: null,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'verified',
    replyCount: 0,
  },
  postCount: 2,
  replyCount: 1,
};

const E2E_MEMBER_POSTS = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    accountId: E2E_MEMBER_ID,
    name: 'Carol',
    text: 'Second post from Carol.',
    createdAt: '2026-08-02T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'verified',
    replyCount: 0,
  },
  E2E_MEMBER_PROFILE.profileMessage,
];

const E2E_MEMBER_SHOPS = [
  {
    id: '99999999-9999-4999-8999-999999999999',
    accountId: E2E_MEMBER_ID,
    name: 'Carol',
    text: 'A shop from Carol.',
    createdAt: '2026-08-04T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'verified',
    replyCount: 0,
  },
];

const E2E_MEMBER_CREDITS = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    accountId: E2E_MEMBER_ID,
    name: 'Carol',
    text: 'A credit from Carol.',
    createdAt: '2026-08-04T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'verified',
    replyCount: 0,
  },
];

const E2E_MEMBER_REPLIES = [
  {
    id: '66666666-6666-4666-8666-666666666666',
    accountId: E2E_MEMBER_ID,
    name: 'Carol',
    text: 'A reply from Carol.',
    createdAt: '2026-08-03T10:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'verified',
    replyCount: 0,
    parentId: '55555555-5555-4555-8555-555555555555',
  },
];

/** Paid hearts returned with the canned member's replies, newest first. */
const E2E_MEMBER_REPLY_HEARTS = [
  {
    accountId: 'acc_grace',
    name: 'Grace',
    username: 'grace',
    role: 'moderator',
    sats: 21,
    createdAt: '2026-08-03T10:02:00.000Z',
    amountUsd: '0.02',
    amountChf: '0.02',
    amountEur: '0.02',
    amountPhp: '1.18',
  },
  {
    accountId: 'acc_deleted',
    name: '',
    sats: 1000,
    createdAt: '2026-08-03T10:01:00.000Z',
    amountUsd: null,
    amountChf: null,
    amountEur: null,
    amountPhp: null,
  },
];

/**
 * Canned member whose About me was saved empty: the profile note has no text,
 * no photo, no video, and 0 sats, so the app's note schema cannot show it.
 */
const E2E_EMPTY_ABOUT_MEMBER_ID = '77777777-7777-4777-8777-777777777777';
const E2E_EMPTY_ABOUT_NOTE = {
  id: '88888888-8888-4888-8888-888888888888',
  accountId: E2E_EMPTY_ABOUT_MEMBER_ID,
  name: 'Dana',
  text: '',
  createdAt: '2026-10-05T09:00:00.000Z',
  sats: 0,
  amountUsd: null,
  amountChf: null,
  amountEur: null,
  amountPhp: null,
  payable: true,
  hasPhoto: false,
  hasVideo: false,
  videoContentType: null,
  role: 'basis',
  replyCount: 0,
};
const E2E_EMPTY_ABOUT_PROFILE = {
  id: E2E_EMPTY_ABOUT_MEMBER_ID,
  name: 'Dana',
  username: 'dana',
  location: null,
  role: 'basis',
  lightningAddress: 'dana@21.gifts',
  createdAt: '2026-02-01T12:00:00.000Z',
  aboutMe: '',
  aboutMeHasPhoto: false,
  profileMessage: E2E_EMPTY_ABOUT_NOTE,
  postCount: 2,
  replyCount: 0,
};
const E2E_EMPTY_ABOUT_POSTS = [
  {
    id: '99999999-9999-4999-8999-999999999999',
    accountId: E2E_EMPTY_ABOUT_MEMBER_ID,
    name: 'Dana',
    text: 'A post from Dana.',
    createdAt: '2026-10-05T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    role: 'basis',
    replyCount: 0,
  },
  E2E_EMPTY_ABOUT_NOTE,
];

/** True when a forum POST needs name, username, rules, or lightning-address. */
function missingForumPostRequirements(account) {
  return (
    account.missing.includes('name') ||
    account.missing.includes('username') ||
    account.missing.includes('rules') ||
    account.missing.includes('lightning-address')
  );
}

/** True when a contact POST needs name, username, or rules (not lightning-address). */
function missingContactRequirements(account) {
  return (
    account.missing.includes('name') ||
    account.missing.includes('username') ||
    account.missing.includes('rules')
  );
}

/**
 * True when a list/read still needs rules agreement.
 * Skipped name alone must not 409 GET /messages after setup is complete.
 */
function missingListRequirements(account) {
  return account.missing.includes('rules');
}

/**
 * Public wallet-usage fixture for `GET /wallets/usage`.
 * Four UTC days from the release, both accounts, and every purpose.
 * @returns The canned usage payload.
 */
function walletUsageFixture() {
  const zero = { count: 0, sats: 0 };
  const cell = (count, sats) => ({ count, sats });
  const day = (name, purposes, active, sending, receiving) => ({
    day: name,
    purposes: {
      deposit: purposes.deposit,
      withdrawal: purposes.withdrawal,
      shop_purchase: purposes.shop,
      forum_gift: purposes.forum,
      transfer: purposes.transfer,
      fund_deposit: purposes.fundDeposit,
      fund_payout: purposes.fundPayout,
      other: zero,
    },
    activeWalletCount: active,
    sendingWalletCount: sending,
    receivingWalletCount: receiving,
  });
  const flow = (name, from, to, purpose, count, sats, feeSats) => ({
    day: name,
    from,
    to,
    purpose,
    count,
    sats,
    feeSats,
  });
  const isoDays = (start, count) => {
    const startMs = Date.parse(`${start}T00:00:00.000Z`);
    const days = [];
    for (let offset = 0; offset < count; offset += 1) {
      days.push(new Date(startMs + offset * 86400000).toISOString().slice(0, 10));
    }
    return days;
  };
  const hours = [];
  for (let hourUtc = 0; hourUtc < 24; hourUtc += 1) {
    hours.push({ hourUtc, count: ((hourUtc % 5) + 1) * 9 });
  }
  hours[14].count += 31;
  return {
    releasedAt: '2026-11-09T11:17:00.000Z',
    asOf: '2026-11-12T08:00:00.000Z',
    totals: {
      paymentCount: 661,
      volumeSats: 1875089,
      feeSats: 215,
      medianSats: 210,
      averageSats: 2837,
      activeWalletCount: 71,
      sendingWalletCount: 33,
      topFiveSenderShare: 0.806,
      heartCount: 329,
      paidShopChargeCount: 84,
    },
    days: [
      day(
        '2026-11-09',
        {
          deposit: cell(9, 413955),
          withdrawal: zero,
          shop: cell(20, 70000),
          forum: cell(100, 12000),
          transfer: cell(1, 2000),
          fundDeposit: cell(1, 280500),
          fundPayout: cell(30, 69121),
        },
        40,
        10,
        20,
      ),
      day(
        '2026-11-10',
        {
          deposit: cell(8, 110000),
          withdrawal: cell(1, 20000),
          shop: cell(22, 72000),
          forum: cell(102, 13000),
          transfer: cell(2, 3000),
          fundDeposit: zero,
          fundPayout: cell(31, 69122),
        },
        52,
        18,
        30,
      ),
      day(
        '2026-11-11',
        {
          deposit: cell(8, 147793),
          withdrawal: cell(1, 25000),
          shop: cell(22, 74439),
          forum: cell(102, 13465),
          transfer: cell(2, 4000),
          fundDeposit: zero,
          fundPayout: cell(31, 69121),
        },
        61,
        25,
        40,
      ),
      day(
        '2026-11-12',
        {
          deposit: cell(7, 121000),
          withdrawal: cell(1, 24130),
          shop: cell(24, 75000),
          forum: cell(103, 14000),
          transfer: cell(1, 3321),
          fundDeposit: cell(1, 100000),
          fundPayout: cell(31, 69122),
        },
        71,
        33,
        55,
      ),
    ],
    flows: [
      flow('2026-11-09', 'outside', 'fund', 'deposit', 1, 293955, 0),
      flow('2026-11-09', 'outside', 'members', 'deposit', 8, 120000, 0),
      flow('2026-11-09', 'members', 'members', 'shop_purchase', 20, 70000, 0),
      flow('2026-11-09', 'members', 'members', 'forum_gift', 100, 12000, 0),
      flow('2026-11-09', 'members', 'members', 'transfer', 1, 2000, 0),
      flow('2026-11-09', 'members', 'fund', 'fund_deposit', 1, 280500, 0),
      flow('2026-11-09', 'fund', 'members', 'fund_payout', 30, 69121, 0),
      flow('2026-11-09', 'platform', 'fund', 'other', 0, 0, 0),
      flow('2026-11-10', 'outside', 'members', 'deposit', 8, 110000, 0),
      flow('2026-11-10', 'members', 'outside', 'withdrawal', 1, 20000, 70),
      flow('2026-11-10', 'members', 'members', 'shop_purchase', 22, 72000, 0),
      flow('2026-11-10', 'members', 'members', 'forum_gift', 102, 13000, 0),
      flow('2026-11-10', 'members', 'members', 'transfer', 2, 3000, 0),
      flow('2026-11-10', 'fund', 'members', 'fund_payout', 31, 69122, 0),
      flow('2026-11-11', 'outside', 'fund', 'deposit', 1, 27088, 0),
      flow('2026-11-11', 'outside', 'members', 'deposit', 7, 120705, 0),
      flow('2026-11-11', 'members', 'outside', 'withdrawal', 1, 25000, 70),
      flow('2026-11-11', 'members', 'members', 'shop_purchase', 22, 74439, 0),
      flow('2026-11-11', 'members', 'members', 'forum_gift', 102, 13465, 0),
      flow('2026-11-11', 'members', 'members', 'transfer', 2, 4000, 0),
      flow('2026-11-11', 'fund', 'members', 'fund_payout', 31, 69121, 0),
      flow('2026-11-12', 'outside', 'members', 'deposit', 7, 121000, 0),
      flow('2026-11-12', 'members', 'outside', 'withdrawal', 1, 24130, 75),
      flow('2026-11-12', 'members', 'members', 'shop_purchase', 24, 75000, 0),
      flow('2026-11-12', 'members', 'members', 'forum_gift', 103, 14000, 0),
      flow('2026-11-12', 'members', 'members', 'transfer', 1, 3321, 0),
      flow('2026-11-12', 'members', 'fund', 'fund_deposit', 1, 100000, 0),
      flow('2026-11-12', 'fund', 'members', 'fund_payout', 31, 69122, 0),
    ],
    amountBuckets: [
      { key: '1', minSats: 1, maxSats: 1, count: 40, sats: 40 },
      { key: '2-10', minSats: 2, maxSats: 10, count: 80, sats: 400 },
      { key: '11-100', minSats: 11, maxSats: 100, count: 120, sats: 6000 },
      { key: '101-1k', minSats: 101, maxSats: 1000, count: 300, sats: 90000 },
      { key: '1k-10k', minSats: 1000, maxSats: 10000, count: 90, sats: 400000 },
      { key: '10k-100k', minSats: 10000, maxSats: 100000, count: 25, sats: 800000 },
      { key: '100k+', minSats: 100000, maxSats: null, count: 6, sats: 578649 },
    ],
    hours,
    forum: isoDays('2026-10-12', 32).map((name, index) =>
      index < 28
        ? { day: name, gifts: 2, hearts: 1, sats: 210 }
        : { day: name, gifts: 80, hearts: 30, sats: 12000 },
    ),
    shopCharges: isoDays('2026-10-26', 18).map((name, index) =>
      index < 14 ? { day: name, created: 3, paid: 1 } : { day: name, created: 24, paid: 21 },
    ),
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    req.resume();
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, user-agent',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  const rawBody = await readBody(req);
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
  const pathName = url.pathname;
  const method = req.method ?? 'GET';

  if (method === 'GET' && pathName === '/healthz') {
    json(res, 200, { status: 'ok' });
    return;
  }

  if (pathName === '/habits' && method === 'GET') {
    json(res, 200, {
      reviewWeek: { start: '2026-09-28' },
      habits: [
        {
          id: 'h-ada',
          accountId: 'acc-ada',
          ownerName: 'Ada',
          role: 'initiator',
          name: 'Walk',
          description: 'Outside',
          cadence: 'daily',
          timeZone: 'Asia/Manila',
          firstPeriod: '2026-10-01',
          lastPeriod: null,
          periods: [
            {
              period: '2026-10-04',
              name: 'Walk',
              description: 'Outside',
              logged: false,
              status: null,
            },
          ],
          comments: [
            {
              id: 'c-bea',
              habitId: 'h-ada',
              accountId: 'acc-bea',
              name: 'Bea',
              text: 'hello',
              week: '2026-09-28',
              createdAt: 1,
            },
          ],
        },
      ],
    });
    return;
  }

  if (pathName === '/habits' && method === 'POST') {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { ok: true });
    return;
  }

  if (method === 'GET' && pathName === '/mentions') {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const all = [
      { id: 'acc-ada', username: 'ada', name: 'Ada Lovelace' },
      { id: 'acc-adam', username: 'adam', name: 'Adam' },
      { id: 'acc-ben', username: 'ben', name: 'Ben' },
      { id: 'acc-ashton', username: 'ashton', name: 'Ashton' },
      { id: 'acc-astrid', username: 'astrid', name: 'Astrid' },
    ];
    const accounts =
      q === ''
        ? all.slice(0, 3)
        : q === 'zzz'
          ? []
          : all.filter((row) => row.username.startsWith(q));
    json(res, 200, { accounts });
    return;
  }

  const accountByUsernameMatch = /^\/accounts\/by-username\/([^/]+)$/.exec(pathName);
  if (method === 'GET' && accountByUsernameMatch !== null) {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const username = decodeURIComponent(accountByUsernameMatch[1]).toLowerCase();
    const known = [
      { id: 'acc-ada', username: 'ada', name: 'Ada Lovelace' },
      { id: 'acc-adam', username: 'adam', name: 'Adam' },
      { id: 'acc-ben', username: 'ben', name: 'Ben' },
      { id: 'acc-ashton', username: 'ashton', name: 'Ashton' },
      { id: 'acc-astrid', username: 'astrid', name: 'Astrid' },
    ];
    const account = known.find((row) => row.username === username);
    if (account === undefined) {
      json(res, 404, { error: 'No account with that username' });
      return;
    }
    json(res, 200, account);
    return;
  }

  const shortLinkMatch = pathName.match(/^\/links\/([0-9a-f]{8})$/i);
  if (method === 'GET' && shortLinkMatch) {
    const code = shortLinkMatch[1].toLowerCase();
    if (code === '77e0510d') {
      json(res, 200, { kind: 'message', id: '77e0510d-03a8-4063-8716-75d61178e7f1' });
      return;
    }
    // The note of the shop of `GET /shops`.
    if (code === '11111111') {
      json(res, 200, { kind: 'message', id: '11111111-1111-4111-8111-111111111111' });
      return;
    }
    if (code === 'd70c4763') {
      json(res, 200, { kind: 'member', id: 'd70c4763-3033-43da-817a-2c7de9938f27' });
      return;
    }
    json(res, 404, { error: 'not_found' });
    return;
  }

  if (method === 'GET' && pathName === '/translate') {
    json(res, 200, { available: true });
    return;
  }

  const translateNoteMatch = /^\/messages\/([^/]+)\/translate$/.exec(pathName);
  if (method === 'POST' && translateNoteMatch) {
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid body' });
      return;
    }
    const target = parsed?.target;
    if (target !== 'en' && target !== 'de' && target !== 'es' && target !== 'fil') {
      json(res, 400, { error: 'Invalid body' });
      return;
    }
    const messageId = decodeURIComponent(translateNoteMatch[1]);
    const note = forumMessages.find((row) => row.id === messageId);
    const source =
      typeof note?.text === 'string' && note.text.trim() !== ''
        ? note.text
        : messageId === 'm-de' || messageId === 'm-de-cache'
          ? 'Kann mir jemand diese Woche ein paar Satoshi leihen?'
          : '';
    if (source.trim() === '') {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const hash = createHash('sha256').update(source, 'utf8').digest('hex');
    const key = `${messageId}\0${target}`;
    const hit = messageTranslations.get(key);
    if (hit !== undefined && hit.hash === hash) {
      json(res, 200, { translatedText: hit.text, cached: true });
      return;
    }
    let translated;
    if (source.includes('Kann mir jemand')) {
      translated = 'Can anyone lend me a few satoshi this week?';
    } else {
      translated = '[' + (target === 'fil' ? 'TL' : target.toUpperCase()) + '] ' + source;
    }
    messageTranslations.set(key, { hash, text: translated });
    json(res, 200, { translatedText: translated, cached: false });
    return;
  }

  const conversationTranslateMatch =
    /^\/conversations\/([^/]+)\/messages\/([^/]+)\/translate$/.exec(pathName);
  if (method === 'POST' && conversationTranslateMatch) {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid body' });
      return;
    }
    const target = parsed?.target;
    if (target !== 'en' && target !== 'de' && target !== 'es' && target !== 'fil') {
      json(res, 400, { error: 'Invalid body' });
      return;
    }
    const messageId = decodeURIComponent(conversationTranslateMatch[2] ?? '');
    let source = '';
    for (const thread of conversations) {
      const message = thread.messages.find((row) => row.id === messageId);
      if (typeof message?.text === 'string' && message.text.trim() !== '') {
        source = message.text;
        break;
      }
    }
    if (source.trim() === '' && messageId === 'cm-de') {
      source = 'Kann mir jemand diese Woche ein paar Satoshi leihen?';
    }
    if (source.trim() === '') {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const translated = source.includes('Kann mir jemand')
      ? 'Can anyone lend me a few satoshi this week?'
      : '[' + (target === 'fil' ? 'TL' : target.toUpperCase()) + '] ' + source;
    json(res, 200, { translatedText: translated, cached: false });
    return;
  }

  if (method === 'PATCH' && /^\/messages\/[^/]+\/place$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    let parsedPlace;
    try {
      parsedPlace = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid body' });
      return;
    }
    json(res, 200, {
      id: decodeURIComponent(pathName.split('/')[2] ?? ''),
      place: parsedPlace?.place ?? null,
    });
    return;
  }

  if (method === 'PATCH' && /^\/messages\/[^/]+\/shop-account$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, {
      id: decodeURIComponent(pathName.split('/')[2] ?? ''),
      shopAccount: null,
    });
    return;
  }

  if (method === 'PATCH' && /^\/messages\/[^/]+\/text$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, { id: decodeURIComponent(pathName.split('/')[2] ?? ''), text: '' });
    return;
  }

  if (method === 'PATCH' && /^\/messages\/[^/]+\/photos$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, {
      id: decodeURIComponent(pathName.split('/')[2] ?? ''),
      hasPhoto: false,
      photoCount: 0,
    });
    return;
  }

  if (method === 'GET' && /^\/messages\/[^/]+\/edits$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, { edits: [] });
    return;
  }

  if (method === 'DELETE' && /^\/messages\/[^/]+$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    const id = decodeURIComponent(pathName.slice('/messages/'.length));
    const row = forumMessages.find((message) => message.id === id);
    if (row === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const deletedAt = new Date().toISOString();
    const deletedBy = { id: account.id, name: account.name ?? null, role: account.role };
    row.deletedAt = deletedAt;
    row.deletedBy = deletedBy;
    for (const message of forumMessages) {
      if (message.inReplyTo === id || message.parent === id) {
        message.deletedAt = deletedAt;
        message.deletedBy = deletedBy;
      }
    }
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, user-agent',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  const COMPOSE_TARGET = {
    id: 'compose-fee',
    name: '21.gifts',
    text: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    role: 'basis',
  };

  if (method === 'GET' && pathName === '/messages/compose-target') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, {
      messageId: COMPOSE_TARGET.id,
      sats: COMPOSE_TARGET.sats,
      firstPostFree: false,
    });
    return;
  }

  if (method === 'GET' && pathName === '/messages') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    // a visitor without a session reads the active notes, as the api answers it
    if (token === null && url.searchParams.get('mode') === 'active') {
      json(res, 200, { messages: [SHOP_NOTE] });
      return;
    }
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingListRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const parsedLimit = parseInt(url.searchParams.get('limit') ?? '', 10);
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 200;
    const mode = url.searchParams.get('mode');
    const living = forumMessages.filter((message) => message.deletedAt === undefined);
    let filtered = living;
    if (mode === 'unpaid') {
      filtered = living.filter((message) => message.sats === 0);
    } else if (mode === 'active') {
      filtered = living.filter(
        (message) =>
          message.sats > 0 ||
          (message.goalSats === undefined && roleAtLeast(message.role, 'moderator')),
      );
    } else if (mode === 'popular') {
      filtered = living.filter((message) => message.sats > 0);
    }
    const messages = filtered
      .slice(0, limit)
      .map((message) => ({ ...message, shopNpub: message.shopNpub ?? null }));
    json(res, 200, {
      messages,
      ...(filtered.length > limit ? { nextCursor: 'next' } : {}),
    });
    return;
  }

  if (method === 'POST' && pathName === '/messages') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingForumPostRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const name = typeof account.name === 'string' ? account.name.trim() : '';
    if (name === '') {
      json(res, 400, { error: 'Set a name before posting' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    const hasPhoto =
      parsed?.photo !== undefined &&
      parsed?.photo !== null &&
      typeof parsed.photo.data === 'string' &&
      parsed.photo.data.length > 0;
    const rawText = typeof parsed?.text === 'string' ? parsed.text : hasPhoto ? '' : null;
    if (rawText === null) {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    const text = rawText.trim();
    if ((text.length < 1 && !hasPhoto) || text.length > 8000) {
      json(res, 400, {
        error: 'Text must be 1–8000 characters or include a photo',
      });
      return;
    }
    const created = {
      id: `msg_${hex(randomBytes(8))}`,
      accountId: account.id,
      name,
      text,
      createdAt: new Date().toISOString(),
      sats: 0,
      payable: false,
      hasPhoto,
      role: account.role,
      ...(typeof parsed?.inReplyTo === 'string' && parsed.inReplyTo !== ''
        ? { inReplyTo: parsed.inReplyTo }
        : {}),
    };
    if (parsed?.place !== undefined && parsed?.place !== null) {
      created.place = parsed.place;
    }
    if (hasPhoto) {
      forumPhotos.set(created.id, Buffer.from(parsed.photo.data, 'base64'));
    }
    forumMessages.unshift(created);
    json(res, 200, { ...created, shopNpub: null });
    return;
  }

  const repaymentReadMatch = pathName.match(/^\/messages\/([^/]+)\/repayment$/);
  if (repaymentReadMatch && method === 'GET') {
    const messageId = decodeURIComponent(repaymentReadMatch[1]);
    const loan = repaymentLoans.get(messageId);
    if (loan === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const partial = messageId === 'loan-closed-partial';
    json(res, 200, {
      currency: loan.currency,
      fundedAt: loan.fundedAt,
      closedAt: loan.closedAt,
      termDays: partial ? 16 : 30,
      daysDue: partial ? 1 : 0,
      daysPaid: 0,
      waitingShares: 0,
      unassignedSats: 0,
      givers: [
        {
          accountId: 'acc_repayment_fixture',
          name: 'Repayment fixture',
          username: null,
          givenSats: loan.collectedSats,
          givenAmount: loan.collectedAmount,
          canReceive: true,
        },
      ],
      repayments: partial
        ? [
            {
              dayIndex: 0,
              dueOn: '2026-10-07',
              accountId: 'acc_repayment_fixture',
              name: 'Repayment fixture',
              username: null,
              amount: null,
              sats: 500,
              paidSats: 100,
              paidAmount: null,
              dueSats: 400,
              status: 'due',
              waiting: false,
              via: 'lightning',
            },
          ]
        : [],
      next: partial
        ? { dayIndex: 0, sats: 400, recipientAccountId: 'acc_repayment_fixture' }
        : null,
    });
    return;
  }

  const repaymentDueMatch = pathName.match(/^\/messages\/([^/]+)\/repayment\/due$/);
  if (repaymentDueMatch && method === 'POST') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const messageId = decodeURIComponent(repaymentDueMatch[1]);
    if (!repaymentLoans.has(messageId)) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    json(res, 200, { bills: [], waiting: [] });
    return;
  }

  const repaymentCloseMatch = pathName.match(/^\/messages\/([^/]+)\/repayment\/close$/);
  if (repaymentCloseMatch && method === 'POST') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const messageId = decodeURIComponent(repaymentCloseMatch[1]);
    const loan = repaymentLoans.get(messageId);
    if (loan === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    if (loan.closedAt === null) {
      loan.closedAt = new Date().toISOString();
    }
    syncForumLoanClosedAt(messageId, loan.closedAt);
    json(res, 200, {
      fundedAt: loan.fundedAt,
      closedAt: loan.closedAt,
      collectedSats: loan.collectedSats,
      collectedAmount: loan.collectedAmount,
    });
    return;
  }

  const repaymentMatch = pathName.match(/^\/messages\/([^/]+)\/repayment$/);
  if (repaymentMatch && method === 'POST') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (rawBody === '') {
      json(res, 200, { pr: 'lnbc1', amountSats: 21 });
      return;
    }
    const messageId = decodeURIComponent(repaymentMatch[1]);
    const loan = repaymentLoans.get(messageId);
    if (loan === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { code: 'invalid_amount' });
      return;
    }
    const amount = typeof parsed?.amount === 'string' ? parsed.amount.trim() : '';
    const units =
      loan.currency === 'BTC'
        ? /^\d+$/.test(amount)
          ? BigInt(amount)
          : null
        : mockFiatCents(amount);
    const maxUnits =
      loan.currency === 'BTC'
        ? BigInt(loan.maxSats ?? 0)
        : (mockFiatCents(loan.maxAmount ?? '') ?? 0n);
    if (units === null || units <= 0n) {
      json(res, 400, { code: 'invalid_amount' });
      return;
    }
    if (units > maxUnits) {
      json(res, 400, {
        code: 'amount_too_high',
        maxSats: loan.maxSats,
        maxAmount: loan.maxAmount,
      });
      return;
    }
    if (loan.fundedAt === null && loan.closedAt === null) {
      loan.closedAt = new Date().toISOString();
    }
    syncForumLoanClosedAt(messageId, loan.closedAt);
    const amountSats = Number(loan.currency === 'BTC' ? units : units * MOCK_FIAT_SATS_PER_CENT);
    json(res, 200, {
      amountSats,
      amount: loan.currency === 'BTC' ? null : amount.replace(',', '.'),
      bills: [
        {
          dayIndex: 0,
          recipientAccountId: 'acc_repayment_fixture',
          name: 'Repayment fixture',
          username: null,
          amountSats,
          amount: loan.currency === 'BTC' ? null : amount.replace(',', '.'),
          pr: `lnbc${amountSats}nprepay`,
          sparkInvoice: `spark-${messageId}-${amountSats}`,
        },
      ],
      waiting: [],
    });
    return;
  }

  const invoiceMatch = pathName.match(/^\/messages\/([^/]+)\/invoice$/);
  if (method === 'POST' && invoiceMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const row =
      forumMessages.find((message) => message.id === invoiceMatch[1]) ??
      (invoiceMatch[1] === COMPOSE_TARGET.id ? COMPOSE_TARGET : undefined);
    if (row === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    if (row.goalRepayable === true && typeof row.goalClosedAt === 'string') {
      json(res, 409, { code: 'credit_closed' });
      return;
    }
    if (row.payable !== true) {
      json(res, 400, { error: 'This note cannot be paid yet' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a positive "sats" integer' });
      return;
    }
    const sats = parsed?.sats;
    if (!Number.isInteger(sats) || sats < 1) {
      json(res, 400, { error: 'Expected a JSON body with a positive "sats" integer' });
      return;
    }
    // A heart is paid only through a fee-free Spark invoice.
    json(res, 200, {
      pr: `lnbc${sats}n1test`,
      amountSats: sats,
      ...(parsed?.heart === true ? { sparkInvoice: `sparkrt1heart${invoiceMatch[1]}` } : {}),
    });
    return;
  }

  // The fund of 21.gifts: its pay link, and the payment address other wallets read.
  if (method === 'GET' && pathName === '/pay/tondo-fond') {
    json(res, 200, {
      name: 'Tondo Fond',
      username: 'tondo-fond',
      minSats: 1,
      maxSats: 4_000_000,
      charge: null,
    });
    return;
  }
  if (method === 'GET' && pathName === '/.well-known/lnurlp/tondo-fond') {
    json(res, 200, {
      tag: 'payRequest',
      callback: 'https://21.gifts/lnurlp/tondo-fond/invoice',
      minSendable: 1_000,
      maxSendable: 4_000_000_000,
      metadata: '[["text/plain","Tondo Fond"]]',
    });
    return;
  }
  if (method === 'GET' && pathName === '/.well-known/nostr.json') {
    json(res, 200, { names: { 'mock-shop': 'a'.repeat(64) } });
    return;
  }

  // Public pay link of the shop `shop`: a pending charge of 7'000 sats, and a
  // Spark invoice only for exactly that amount.
  if (method === 'GET' && pathName === '/pay/shop') {
    json(res, 200, {
      name: 'Shop',
      username: 'shop',
      minSats: 7_000,
      maxSats: 7_000,
      charge: {
        id: 'pos-shop',
        amountSats: 7_000,
        status: 'pending',
        createdAt: new Date(Date.now() - 60_000).toISOString(),
        expiresAt: new Date(Date.now() + 240_000).toISOString(),
        paidAt: null,
      },
    });
    return;
  }
  // The shop has no stablecoin payment here, so the payment page mints with the invoice route.
  if (method === 'POST' && pathName === '/pay/shop/payment') {
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    const amountSats = parsed?.amountSats;
    if (typeof amountSats !== 'number' || !Number.isSafeInteger(amountSats) || amountSats < 1) {
      json(res, 400, { error: 'Enter a whole number of sats' });
      return;
    }
    json(res, 503, {
      error: 'Stablecoin payment is unavailable',
      code: 'stablecoin_unavailable',
    });
    return;
  }
  if (method === 'POST' && pathName === '/pay/shop/invoice') {
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    const amountSats = parsed?.amountSats;
    if (typeof amountSats !== 'number' || !Number.isSafeInteger(amountSats) || amountSats < 1) {
      json(res, 400, { error: 'Invalid amount' });
      return;
    }
    json(res, 200, {
      pr: 'lnbc70u1shopcharge',
      amountSats,
      sparkInvoice: amountSats === 7_000 ? 'sparkrt1shopcharge' : null,
    });
    return;
  }

  // Member `alice` without an open charge: a Spark invoice for any amount,
  // carrying the trimmed message, so the in-app wallet pays without a fee.
  if (method === 'POST' && pathName === '/pay/alice/invoice') {
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    const amountSats = parsed?.amountSats;
    if (typeof amountSats !== 'number' || !Number.isSafeInteger(amountSats) || amountSats < 1) {
      json(res, 400, { error: 'Invalid amount' });
      return;
    }
    const comment = typeof parsed?.comment === 'string' ? parsed.comment.trim() : '';
    json(res, 200, {
      pr: `lnbc${amountSats}n1alice`,
      amountSats,
      sparkInvoice: `sparkrt1alice${amountSats}${comment === '' ? '' : `-${encodeURIComponent(comment)}`}`,
    });
    return;
  }

  if (method === 'POST' && (pathName === '/lnurl/pay-request' || pathName === '/lnurl/invoice')) {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    const target = typeof parsed?.target === 'string' ? parsed.target.trim() : '';
    // Fixed outside receivers: bob@example.com pays 1–100'000 sats with a 10-character comment.
    if (target === 'missing@example.com') {
      json(res, 404, { error: 'Address not found' });
      return;
    }
    if (target === 'down@example.com') {
      json(res, 502, { error: 'Address could not be reached' });
      return;
    }
    if (target !== 'bob@example.com') {
      json(res, 400, { error: 'Not a payable address' });
      return;
    }
    const payRequest = {
      target,
      minSendableMsat: 1_000,
      maxSendableMsat: 100_000_000,
      commentAllowed: 10,
      description: 'Pay bob',
      domain: 'example.com',
    };
    if (pathName === '/lnurl/pay-request') {
      json(res, 200, payRequest);
      return;
    }
    const amountMsat = parsed.amountMsat;
    if (
      !Number.isInteger(amountMsat) ||
      amountMsat < payRequest.minSendableMsat ||
      amountMsat > payRequest.maxSendableMsat
    ) {
      json(res, 400, { error: 'Amount out of range' });
      return;
    }
    if (typeof parsed.comment === 'string' && parsed.comment.length > payRequest.commentAllowed) {
      json(res, 400, { error: 'Comment too long' });
      return;
    }
    // BOLT11 pico (p) is 0.1 msat, so this invoice encodes exactly amountMsat.
    json(res, 200, { pr: `lnbc${amountMsat * 10}p1mockrelay` });
    return;
  }

  if (method === 'POST' && pathName === '/contact') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingContactRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const name = typeof account.name === 'string' ? account.name.trim() : '';
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    if (typeof parsed?.text !== 'string') {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    const text = parsed.text.trim();
    if (text.length < 1 || text.length > 8000) {
      json(res, 400, { error: 'Text must be 1–8000 characters' });
      return;
    }
    const created = {
      id: `contact_${hex(randomBytes(8))}`,
      name,
      text,
      createdAt: new Date().toISOString(),
    };
    contactMessages.unshift(created);
    let thread = conversations.find(
      (row) => row.ownerId === account.id && row.kind === 'member_platform',
    );
    if (thread === undefined) {
      thread = {
        id: `conv_${hex(randomBytes(8))}`,
        kind: 'member_platform',
        name: '21.gifts',
        lastText: text,
        lastAt: created.createdAt,
        lastFromMe: true,
        lastSats: 0,
        ownerId: account.id,
        messages: [],
      };
      conversations.unshift(thread);
    }
    thread.messages.push({
      id: created.id,
      name,
      text,
      createdAt: created.createdAt,
      fromMe: true,
      sats: 0,
    });
    thread.lastText = text;
    thread.lastAt = created.createdAt;
    thread.lastFromMe = true;
    json(res, 200, created);
    return;
  }

  if (method === 'GET' && pathName === '/notifications') {
    const token = bearer(req);
    if (token === null || !byToken.get(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { notifications: [], unreadCount: 0 });
    return;
  }

  if (method === 'POST' && pathName === '/notifications/read-all') {
    const token = bearer(req);
    if (token === null || !byToken.get(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { ok: true });
    return;
  }

  if (method === 'POST' && pathName === '/notifications/read-by-message') {
    const token = bearer(req);
    if (token === null || !byToken.get(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { ok: true, tags: [] });
    return;
  }

  if (method === 'POST' && pathName === '/notifications/read-visible') {
    const token = bearer(req);
    if (token === null || !byToken.get(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { ok: true, tags: [] });
    return;
  }

  const notificationReadMatch = pathName.match(/^\/notifications\/([^/]+)\/read$/);
  if (method === 'POST' && notificationReadMatch) {
    const token = bearer(req);
    if (token === null || !byToken.get(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  if (method === 'GET' && pathName === '/conversations') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const list = conversations
      .filter((row) => row.ownerId === account.id)
      .filter(
        (row) =>
          row.messages.some((message) => message.fromMe !== true) ||
          ((row.kind ?? 'member_member') === 'member_platform' && row.messages.length > 0),
      )
      .map(publicConversation);
    json(res, 200, {
      conversations: list,
      unreadCount: list.filter((row) => row.unread).length,
    });
    return;
  }

  if (method === 'POST' && pathName === '/conversations') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "forumMessageId" string' });
      return;
    }
    const forumMessageId = typeof parsed?.forumMessageId === 'string' ? parsed.forumMessageId : '';
    const note = forumMessages.find((message) => message.id === forumMessageId);
    if (note === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const ownName = typeof account.name === 'string' ? account.name.trim() : '';
    if (ownName !== '' && note.name === ownName) {
      json(res, 400, { error: 'Cannot message yourself' });
      return;
    }
    let thread = conversations.find((row) => row.ownerId === account.id && row.name === note.name);
    if (thread === undefined) {
      const now = new Date().toISOString();
      const kind =
        typeof note.accountId === 'string' && note.accountId !== ''
          ? 'member_member'
          : 'member_damus';
      thread = {
        id: `conv_${hex(randomBytes(8))}`,
        kind,
        name: note.name,
        lastText: '',
        lastAt: now,
        lastFromMe: false,
        lastSats: 0,
        ownerId: account.id,
        messages: [],
      };
      conversations.unshift(thread);
    }
    json(res, 200, publicConversation(thread));
    return;
  }
  const conversationReadMatch = pathName.match(/^\/conversations\/([^/]+)\/read$/);
  if (method === 'POST' && conversationReadMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const id = decodeURIComponent(conversationReadMatch[1]);
    const thread = conversations.find((row) => row.id === id && row.ownerId === account.id);
    if (thread === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    thread.lastReadAt = new Date().toISOString();
    json(res, 200, { ok: true });
    return;
  }

  const conversationInvoiceMatch = pathName.match(/^\/conversations\/([^/]+)\/invoice$/);
  if (conversationInvoiceMatch && method === 'POST') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const id = decodeURIComponent(conversationInvoiceMatch[1]);
    const thread = conversations.find((row) => row.id === id && row.ownerId === account.id);
    if (thread === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a positive "sats" integer' });
      return;
    }
    const sats = Number(parsed?.sats);
    if (!Number.isInteger(sats) || sats < 1) {
      json(res, 400, { error: 'Expected a JSON body with a positive "sats" integer' });
      return;
    }
    const senderName = typeof account.name === 'string' ? account.name.trim() : '';
    const text = typeof parsed?.text === 'string' ? parsed.text.trim() : '';
    const created = {
      id: `cmsg_${hex(randomBytes(8))}`,
      name: senderName === '' ? 'You' : senderName,
      text,
      createdAt: new Date().toISOString(),
      fromMe: true,
      sats,
      amountUsd: null,
      amountChf: null,
      amountEur: null,
      amountPhp: null,
    };
    thread.messages.push(created);
    thread.lastText = text;
    thread.lastAt = created.createdAt;
    thread.lastFromMe = true;
    thread.lastSats = sats;
    json(res, 200, { pr: 'lnbc21n1test', amountSats: sats, messageId: created.id });
    return;
  }

  const conversationMatch = pathName.match(/^\/conversations\/([^/]+)$/);
  if (conversationMatch && (method === 'GET' || method === 'POST')) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const id = decodeURIComponent(conversationMatch[1]);
    const thread = conversations.find((row) => row.id === id && row.ownerId === account.id);
    if (thread === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    if (method === 'GET') {
      const parsedLimit = Number(url.searchParams.get('limit'));
      const limit = Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : 20;
      const cursor = url.searchParams.get('cursor');
      const cursorIndex =
        cursor === null
          ? thread.messages.length
          : thread.messages.findIndex((message) => message.id === cursor);
      const endIndex = cursorIndex >= 0 ? cursorIndex : thread.messages.length;
      const startIndex = Math.max(0, endIndex - limit);
      const page = thread.messages.slice(startIndex, endIndex);
      json(res, 200, {
        messages: page.map((message) => {
          const sats = Number(message.sats ?? 0);
          return {
            id: message.id,
            name: message.name,
            text: message.text,
            createdAt: message.createdAt,
            fromMe: message.fromMe === true,
            sats,
            ...(sats > 0
              ? {
                  amountUsd: null,
                  amountChf: null,
                  amountEur: null,
                  amountPhp: null,
                }
              : {}),
            ...(typeof message.giftFor === 'string' && message.giftFor !== ''
              ? { giftFor: message.giftFor }
              : {}),
            ...(message.hasPhoto === true
              ? { hasPhoto: true, photoCount: Number(message.photoCount ?? 1) }
              : {}),
          };
        }),
        ...(page.length === limit && startIndex > 0 ? { nextCursor: page[0].id } : {}),
      });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    const senderName = typeof account.name === 'string' ? account.name.trim() : '';
    if (senderName === '') {
      json(res, 400, { error: 'Set a name before posting' });
      return;
    }
    const photoData =
      typeof parsed?.photo?.data === 'string' && parsed.photo.data.length > 0
        ? parsed.photo.data
        : null;
    const photosList = Array.isArray(parsed?.photos) ? parsed.photos : [];
    const photosHaveData = photosList.some(
      (item) =>
        item !== undefined &&
        item !== null &&
        typeof item.data === 'string' &&
        item.data.length > 0,
    );
    const hasPhoto = photoData !== null || (photosList.length > 0 && photosHaveData);
    const rawText = typeof parsed?.text === 'string' ? parsed.text : hasPhoto ? '' : null;
    if (rawText === null) {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    const text = rawText.trim();
    if ((text.length < 1 && !hasPhoto) || text.length > 8000) {
      json(res, 400, { error: 'Text must be 1–8000 characters' });
      return;
    }
    const photoCount = photosList.length > 0 ? photosList.length : hasPhoto ? 1 : 0;
    const created = {
      id: `cmsg_${hex(randomBytes(8))}`,
      name: senderName,
      text,
      createdAt: new Date().toISOString(),
      fromMe: true,
      sats: 0,
      hasPhoto,
      photoCount,
    };
    if (photosList.length > 0) {
      photosList.forEach((item, index) => {
        if (
          item !== undefined &&
          item !== null &&
          typeof item.data === 'string' &&
          item.data.length > 0
        ) {
          conversationPhotos.set(`${created.id}:${index}`, Buffer.from(item.data, 'base64'));
        }
      });
    } else if (photoData !== null) {
      conversationPhotos.set(`${created.id}:0`, Buffer.from(photoData, 'base64'));
    }
    thread.messages.push(created);
    thread.lastText = text;
    thread.lastAt = created.createdAt;
    thread.lastFromMe = true;
    thread.lastSats = 0;
    json(res, 200, created);
    return;
  }

  const conversationPhotoFileMatch = pathName.match(
    /^\/conversations\/([^/]+)\/messages\/([^/]+)\/photo\/([1-9])\.jpg$/,
  );
  const conversationPhotoMatch = pathName.match(
    /^\/conversations\/([^/]+)\/messages\/([^/]+)\/photo$/,
  );
  if (
    method === 'GET' &&
    (conversationPhotoFileMatch !== null || conversationPhotoMatch !== null)
  ) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const groups =
      conversationPhotoFileMatch !== null ? conversationPhotoFileMatch : conversationPhotoMatch;
    const conversationId = decodeURIComponent(groups[1]);
    const messageId = decodeURIComponent(groups[2]);
    const index = conversationPhotoFileMatch !== null ? Number(conversationPhotoFileMatch[3]) : 0;
    const thread = conversations.find(
      (row) => row.id === conversationId && row.ownerId === account.id,
    );
    if (thread === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const tagged = thread.messages.find((message) => message.id === messageId);
    if (tagged === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const bytes = conversationPhotos.get(`${messageId}:${index}`);
    if (bytes === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, user-agent',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end(bytes);
    return;
  }

  const photoMatch = pathName.match(/^\/messages\/([^/]+)\/photo$/);
  if (method === 'GET' && photoMatch) {
    const id = decodeURIComponent(photoMatch[1]);
    const tagged = forumMessages.find((message) => message.id === id);
    if (tagged !== undefined && tagged.deletedAt !== undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    const bytes = forumPhotos.get(id);
    if (bytes === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, user-agent',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end(bytes);
    return;
  }

  if (method === 'GET' && pathName === '/messages/hidden') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, {
      messages: forumMessages
        .filter((message) => message.deletedAt !== undefined)
        .map((message) => ({
          id: message.id,
          name: message.name,
          text: message.text,
          createdAt: message.createdAt,
          sats: message.sats,
          hasPhoto: message.hasPhoto,
          hasVideo: message.hasVideo ?? false,
          videoContentType: message.videoContentType ?? null,
          parentId: message.parent ?? message.inReplyTo ?? null,
          deletedAt: message.deletedAt,
          deletedBy: message.deletedBy,
        })),
    });
    return;
  }

  if (method === 'GET' && pathName === '/messages/shops/public') {
    // Public list of listed shops (no session), as the api answers it.
    json(
      res,
      200,
      {
        shops: [
          {
            id: '5d2c0a52-7f4e-4f0a-9d55-0f3c3f0b6a11',
            name: 'Mock Shop',
            description: 'Coffee and cake',
            lat: 47.3769,
            lng: 8.5417,
            street: 'Bahnhofstrasse',
            houseNumber: '1',
            postalCode: '8001',
            city: 'Zürich',
            country: 'Switzerland',
            countryCode: 'CH',
            shopNpub: `npub1${'q'.repeat(58)}`,
          },
        ],
      },
      { 'Cache-Control': 'public, max-age=60' },
    );
    return;
  }

  if (method === 'GET' && pathName === '/messages/places') {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { places: [] });
    return;
  }

  if (method === 'GET' && pathName === '/messages/stats') {
    json(res, 200, {
      postCount: 6,
      postsOverTime: [
        { day: '2026-06-01', postCount: 2 },
        { day: '2026-06-02', postCount: 0 },
        { day: '2026-07-01', postCount: 4 },
      ],
    });
    return;
  }

  if (method === 'GET' && pathName === '/wallets/usage') {
    json(res, 200, walletUsageFixture());
    return;
  }

  if (method === 'GET' && pathName === '/wallets/stats') {
    json(res, 503, { error: 'Wallet stats are unavailable' });
    return;
  }

  const publicMessageMatch = pathName.match(/^\/messages\/([^/]+)$/);
  if (method === 'GET' && publicMessageMatch) {
    const id = decodeURIComponent(publicMessageMatch[1]);
    if (id === COMPOSE_TARGET.id) {
      json(res, 200, { ...COMPOSE_TARGET, shopNpub: null });
      return;
    }
    if (id === SHOP_NOTE.id) {
      json(res, 200, SHOP_NOTE);
      return;
    }
    const row = forumMessages.find((message) => message.id === id);
    if (row === undefined || row.deletedAt !== undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    json(res, 200, { ...row, shopNpub: row.shopNpub ?? null });
    return;
  }

  const repliesMatch = pathName.match(/^\/messages\/([^/]+)\/replies$/);
  if (method === 'GET' && repliesMatch) {
    const parentId = decodeURIComponent(repliesMatch[1]);
    const token = bearer(req);
    if (token === null && parentId === SHOP_NOTE.id) {
      json(res, 200, { messages: [], hearts: [] });
      return;
    }
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, {
      messages: forumMessages
        .filter(
          (message) =>
            (message.inReplyTo === parentId || message.parent === parentId) &&
            message.deletedAt === undefined,
        )
        .map((message) => ({
          ...message,
          parentId,
          shopNpub: message.shopNpub ?? null,
        })),
      hearts: parentId === E2E_MEMBER_PROFILE.profileMessage.id ? E2E_MEMBER_REPLY_HEARTS : [],
    });
    return;
  }

  const publicRepliesMatch = pathName.match(/^\/public-messages\/([^/]+)\/replies$/);
  if (method === 'GET' && publicRepliesMatch) {
    const parentId = decodeURIComponent(publicRepliesMatch[1]);
    json(res, 200, {
      messages: forumMessages
        .filter(
          (message) =>
            (message.inReplyTo === parentId || message.parent === parentId) &&
            message.deletedAt === undefined,
        )
        .map((message) => ({
          ...message,
          parentId,
          shopNpub: message.shopNpub ?? null,
        })),
      hearts: parentId === E2E_MEMBER_PROFILE.profileMessage.id ? E2E_MEMBER_REPLY_HEARTS : [],
    });
    return;
  }

  if (method === 'GET' && pathName === '/me') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/heart-sats') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a whole "sats" amount' });
      return;
    }
    if (!Number.isInteger(parsed?.sats) || parsed.sats < 1 || parsed.sats > 10_000_000) {
      json(res, 400, { error: 'Expected a JSON body with a whole "sats" amount' });
      return;
    }
    account.heartSats = parsed.sats;
    json(res, 200, account);
    return;
  }

  if (pathName === '/pos' && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (method === 'DELETE') {
      json(res, 200, { charge: null });
      return;
    }
    if (method === 'POST') {
      json(res, 201, {
        charge: {
          id: 'pos-e2e',
          amountSats: 21,
          status: 'pending',
          createdAt: '2026-09-22T00:00:00.000Z',
          expiresAt: '2026-09-22T00:05:00.000Z',
        },
      });
      return;
    }
    // `received`: payments the wallet got without a till charge (api `GET /pos`); none here.
    json(res, 200, { charge: null, history: [], received: [] });
    return;
  }

  const EMPTY_ACTIVITY = {
    donatedSats: 0,
    receivedSats: 0,
    donatedOverTime: [],
    receivedOverTime: [],
    fx: {
      quote: 'BTC-USD',
      dayBasis: 'utc',
      source: 'coinbase-exchange-daily-close',
      quotes: [{ code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' }],
    },
  };

  if (method === 'GET' && pathName === '/me/activity') {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, EMPTY_ACTIVITY);
    return;
  }

  if (method === 'GET' && pathName === '/me/loans') {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, {
      sundayRest: false,
      loans: [],
      lenderWaiting: { shares: 0, loans: 0, sats: 0 },
    });
    return;
  }

  if (method === 'GET' && pathName === '/push/vapid-public') {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { publicKey: `B${'A'.repeat(86)}` });
    return;
  }

  if (method === 'POST' && pathName === '/me/push-subscriptions') {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid subscription' });
      return;
    }
    const endpoint = typeof parsed?.endpoint === 'string' ? parsed.endpoint : '';
    if (endpoint === '') {
      json(res, 400, { error: 'Invalid subscription' });
      return;
    }
    json(res, 200, { endpoint, createdAt: new Date().toISOString() });
    return;
  }

  if (method === 'DELETE' && pathName === '/me/push-subscriptions') {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { ok: true });
    return;
  }

  if (method === 'POST' && pathName === '/me/rules-agreement') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (account.rulesAgreedAt === null) {
      account.rulesAgreedAt = Date.now();
    }
    afterFieldWrite(account);
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/setup/skip') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "step" string' });
      return;
    }
    if (parsed?.step !== 'name' && parsed?.step !== 'lightning-address') {
      json(res, 400, { error: 'Expected step name or lightning-address' });
      return;
    }
    if (account.setup === parsed.step) {
      if (parsed.step === 'name') {
        account.setup = 'username';
      } else {
        account.setup = 'rules';
      }
    }
    refreshMissing(account);
    json(res, 200, account);
    return;
  }

  const membersActivityMatch = pathName.match(/^\/members\/([^/]+)\/activity$/);
  if (method === 'GET' && membersActivityMatch) {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, EMPTY_ACTIVITY);
    return;
  }

  const memberPostsMatch = pathName.match(/^\/members\/([^/]+)\/posts$/);
  if (method === 'GET' && memberPostsMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingListRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const id = decodeURIComponent(memberPostsMatch[1]);
    if (id === E2E_MEMBER_ID) {
      json(res, 200, { messages: E2E_MEMBER_POSTS });
      return;
    }
    if (id === E2E_EMPTY_ABOUT_MEMBER_ID) {
      json(res, 200, { messages: E2E_EMPTY_ABOUT_POSTS });
      return;
    }
    if (id === account.id) {
      json(res, 200, { messages: [] });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  const memberRepliesMatch = pathName.match(/^\/members\/([^/]+)\/replies$/);
  if (method === 'GET' && memberRepliesMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingListRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const id = decodeURIComponent(memberRepliesMatch[1]);
    if (id === E2E_MEMBER_ID) {
      json(res, 200, { messages: E2E_MEMBER_REPLIES });
      return;
    }
    if (id === account.id) {
      json(res, 200, { messages: [] });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  const memberShopsMatch = pathName.match(/^\/members\/([^/]+)\/shops$/);
  if (method === 'GET' && memberShopsMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingListRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const id = decodeURIComponent(memberShopsMatch[1]);
    if (id === E2E_MEMBER_ID) {
      json(res, 200, { messages: E2E_MEMBER_SHOPS });
      return;
    }
    if (id === account.id) {
      json(res, 200, { messages: [] });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  const memberCreditsMatch = pathName.match(/^\/members\/([^/]+)\/credits$/);
  if (method === 'GET' && memberCreditsMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingListRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const id = decodeURIComponent(memberCreditsMatch[1]);
    if (id === E2E_MEMBER_ID) {
      json(res, 200, { messages: E2E_MEMBER_CREDITS });
      return;
    }
    if (id === account.id) {
      json(res, 200, { messages: [] });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  const membersMatch = pathName.match(/^\/members\/([^/]+)$/);
  if (method === 'GET' && membersMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (missingListRequirements(account)) {
      json(res, 409, { error: 'missing_requirements', missing: account.missing });
      return;
    }
    const id = decodeURIComponent(membersMatch[1]);
    if (id === E2E_MEMBER_ID) {
      json(res, 200, E2E_MEMBER_PROFILE);
      return;
    }
    if (id === E2E_EMPTY_ABOUT_MEMBER_ID) {
      json(res, 200, E2E_EMPTY_ABOUT_PROFILE);
      return;
    }
    if (id === account.id) {
      json(res, 200, {
        id: account.id,
        name: account.name,
        username: account.username ?? null,
        location: account.location,
        role: account.role,
        // The stub's own account can receive, so the profile shows its address.
        lightningAddress: account.lightningAddress ?? 'stub@21.gifts',
        createdAt: new Date(account.createdAt).toISOString(),
        aboutMe: account.aboutMe ?? null,
        aboutMeHasPhoto: account.aboutMeHasPhoto === true,
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
      });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  const viewActivityMatch = pathName.match(/^\/view\/([^/]+)\/activity$/);
  if (method === 'GET' && viewActivityMatch) {
    json(res, 200, EMPTY_ACTIVITY);
    return;
  }

  const viewListMatch = pathName.match(/^\/view\/([^/]+)\/(posts|shops|credits|replies)$/);
  if (method === 'GET' && viewListMatch) {
    json(res, 200, { messages: [] });
    return;
  }

  const viewAboutPhotoMatch = pathName.match(/^\/view\/([^/]+)\/about\/photo$/);
  if (method === 'GET' && viewAboutPhotoMatch) {
    const key = viewAboutPhotoMatch[1];
    let found;
    for (const account of byToken.values()) {
      if (account.viewKey === key) {
        found = account;
        break;
      }
    }
    const bytes = found === undefined ? undefined : aboutMePhotos.get(found.id);
    if (found === undefined || bytes === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, user-agent',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end(bytes);
    return;
  }

  const viewMatch = pathName.match(/^\/view\/([^/]+)$/);
  if (method === 'GET' && viewMatch) {
    const key = viewMatch[1];
    let found;
    for (const account of byToken.values()) {
      if (account.viewKey === key) {
        found = account;
        break;
      }
    }
    if (!found) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    let hasPasskey = false;
    for (const bound of byPasskeyCredential.values()) {
      if (bound === found) {
        hasPasskey = true;
        break;
      }
    }
    json(res, 200, {
      name: found.name,
      username: found.username ?? null,
      location: found.location,
      // The stub's accounts can receive, so the view shows the address.
      lightningAddress: found.lightningAddress ?? 'stub@21.gifts',
      lightningAddressVerified: true,
      createdAt: found.createdAt,
      hasPasskey,
      aboutMe: found.aboutMe ?? null,
      aboutMeHasPhoto: found.aboutMeHasPhoto === true,
    });
    return;
  }

  if (method === 'PUT' && pathName === '/me/about') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!hasName(account)) {
      json(res, 409, { error: 'missing_requirements', missing: ['name'] });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    if (typeof parsed?.text !== 'string') {
      json(res, 400, { error: 'Expected a JSON body with a "text" string' });
      return;
    }
    if (Object.prototype.hasOwnProperty.call(parsed, 'photo')) {
      const photo = parsed.photo;
      const hasPhotoData =
        photo !== null &&
        typeof photo === 'object' &&
        typeof photo.data === 'string' &&
        photo.data.length > 0;
      if (photo !== null && !hasPhotoData) {
        json(res, 400, { error: 'Expected photo to be null or { data }' });
        return;
      }
    }
    const trimmed = parsed.text.trim();
    account.aboutMe = trimmed === '' ? null : trimmed;
    if (Object.prototype.hasOwnProperty.call(parsed, 'photo')) {
      if (parsed.photo === null) {
        aboutMePhotos.delete(account.id);
        account.aboutMeHasPhoto = false;
      } else {
        aboutMePhotos.set(account.id, Buffer.from(parsed.photo.data, 'base64'));
        account.aboutMeHasPhoto = true;
      }
    }
    json(res, 200, account);
    return;
  }

  if (
    (method === 'GET' || method === 'PUT') &&
    (pathName === '/pictures/me' || pathName === '/banners/me')
  ) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (method === 'PUT') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type, user-agent',
        'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
      });
      res.end();
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  if (method === 'GET' && pathName === '/me/about/photo') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const bytes = aboutMePhotos.get(account.id);
    if (bytes === undefined) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, user-agent',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    res.end(bytes);
    return;
  }

  if (method === 'POST' && pathName === '/me/name') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "name" string' });
      return;
    }
    if (typeof parsed?.name !== 'string') {
      json(res, 400, { error: 'Expected a JSON body with a "name" string' });
      return;
    }
    const trimmed = parsed.name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      json(res, 400, { error: 'Name must be 1–80 characters' });
      return;
    }
    account.name = trimmed;
    if (!hasUsername(account)) {
      let derived = usernameFromName(trimmed);
      // Shared mock process: the live API leaves username unset on collision
      // (setup stays `username`). Tests reuse display names like Ada, so a
      // free unique suffix keeps later accounts moving past this step.
      if (derived !== null && usernameTaken(derived, account.id)) {
        derived = `${derived}-${account.id.replace(/[^a-z0-9]/g, '').slice(0, 8)}`.slice(0, 32);
      }
      if (derived !== null && !usernameTaken(derived, account.id)) {
        account.username = derived;
      }
    }
    afterFieldWrite(account);
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/username') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "username" string' });
      return;
    }
    if (typeof parsed?.username !== 'string') {
      json(res, 400, { error: 'Expected a JSON body with a "username" string' });
      return;
    }
    const username = parsed.username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(username) || username === '_') {
      json(res, 400, {
        error: 'Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot',
      });
      return;
    }
    if (usernameTaken(username, account.id)) {
      json(res, 409, { error: 'Username is already in use' });
      return;
    }
    account.username = username;
    afterFieldWrite(account);
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/location') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a "location" string' });
      return;
    }
    if (typeof parsed?.location !== 'string') {
      json(res, 400, { error: 'Expected a JSON body with a "location" string' });
      return;
    }
    const trimmed = parsed.location.trim();
    if (trimmed.length === 0) {
      account.location = null;
    } else if (trimmed.length > 80) {
      json(res, 400, { error: 'Location must be at most 80 characters' });
      return;
    } else {
      account.location = trimmed;
    }
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/forum-laws-dismissed') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    account.forumLawsDismissed = true;
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/wallet-intro-seen') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    account.walletIntroSeen = true;
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/e2e/wallet-intro-unseen') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    account.walletIntroSeen = false;
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/amount-unit') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with a unit of btc or fiat' });
      return;
    }
    if (parsed?.unit !== 'btc' && parsed?.unit !== 'fiat') {
      json(res, 400, { error: 'Expected a JSON body with a unit of btc or fiat' });
      return;
    }
    account.amountUnit = parsed.unit;
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && (pathName === '/me/locale' || pathName === '/me/fiat')) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    const locales = ['en', 'de', 'es', 'fil'];
    const fiats = ['CHF', 'EUR', 'USD', 'PHP'];
    if (pathName === '/me/locale') {
      if (
        !locales.includes(parsed?.locale) ||
        (parsed.onlyIfUnset !== undefined && typeof parsed.onlyIfUnset !== 'boolean')
      ) {
        json(res, 400, { error: 'Expected a JSON body with a locale of en, de, es, or fil' });
        return;
      }
      if (parsed.onlyIfUnset !== true || account.locale == null) {
        account.locale = parsed.locale;
      }
    } else if (
      !fiats.includes(parsed?.fiat) ||
      (parsed.onlyIfUnset !== undefined && typeof parsed.onlyIfUnset !== 'boolean')
    ) {
      json(res, 400, { error: 'Expected a JSON body with a fiat of CHF, EUR, USD, or PHP' });
      return;
    } else if (parsed.onlyIfUnset !== true || account.fiat == null) {
      account.fiat = parsed.fiat;
    }
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/notification-level') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, {
        error: 'Expected a JSON body with a level of all, active, mentions, or none',
      });
      return;
    }
    if (
      parsed?.level !== 'all' &&
      parsed?.level !== 'active' &&
      parsed?.level !== 'mentions' &&
      parsed?.level !== 'none'
    ) {
      json(res, 400, {
        error: 'Expected a JSON body with a level of all, active, mentions, or none',
      });
      return;
    }
    account.notificationLevel = parsed.level;
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/me/heart-notifications') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with an enabled boolean' });
      return;
    }
    if (typeof parsed?.enabled !== 'boolean') {
      json(res, 400, { error: 'Expected a JSON body with an enabled boolean' });
      return;
    }
    account.notifyHearts = parsed.enabled;
    json(res, 200, account);
    return;
  }

  if (method === 'GET' && pathName === '/gifts') {
    const day = url.searchParams.get('day');
    if (day === '2026-06-01') {
      json(res, 200, {
        day: '2026-06-01',
        giftCount: 1,
        totalSats: 500,
        totalBtc: '0.00000500',
        totalUsd: '0.48',
        totalChf: '0.40',
        totalEur: '0.44',
        totalPhp: '27.00',
        gifts: [
          {
            paidAt: '2026-06-01T12:00:00.000Z',
            amountSats: 500,
            amountBtc: '0.00000500',
            amountUsd: '0.48',
            amountChf: '0.40',
            amountEur: '0.44',
            amountPhp: '27.00',
            recipient: 'alice',
          },
        ],
        fx: {
          quote: 'BTC-USD',
          dayBasis: 'utc',
          source: 'coinbase-exchange-daily-close',
          quotes: [
            { code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' },
            { code: 'CHF', pair: 'USD-CHF', source: 'ecb-daily' },
            { code: 'EUR', pair: 'USD-EUR', source: 'ecb-daily' },
            { code: 'PHP', pair: 'USD-PHP', source: 'ecb-daily' },
          ],
        },
      });
      return;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) {
      json(res, 200, {
        day,
        giftCount: 0,
        totalSats: 0,
        totalBtc: '0.00000000',
        totalUsd: '0.00',
        totalChf: '0.00',
        totalEur: '0.00',
        totalPhp: '0.00',
        gifts: [],
        fx: {
          quote: 'BTC-USD',
          dayBasis: 'utc',
          source: 'coinbase-exchange-daily-close',
          quotes: [{ code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' }],
        },
      });
      return;
    }
    json(res, 400, { error: 'Expected a UTC day (YYYY-MM-DD)' });
    return;
  }

  if (method === 'GET' && pathName === '/gifts/stats') {
    json(res, 200, {
      totalSats: 0,
      totalBtc: '0.00000000',
      totalUsd: '0.00',
      totalChf: '0.00',
      totalEur: '0.00',
      totalPhp: '0.00',
      giftCount: 0,
      recipientCount: 0,
      firstPaidAt: null,
      lastPaidAt: null,
      spendOverTime: [],
      byMonth: [],
      fx: {
        quote: 'BTC-USD',
        dayBasis: 'utc',
        source: 'coinbase-exchange-daily-close',
        quotes: [{ code: 'USD', pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' }],
      },
    });
    return;
  }

  if (method === 'GET' && pathName === '/fx/spot') {
    // No quote by default, the api's answer before its first price; specs that
    // need a rate answer this route themselves (e2e/fx-spot.ts).
    json(res, 200, { asOf: null, source: null, rates: {} });
    return;
  }

  if (method === 'GET' && pathName === '/shops/activity') {
    const endMs = Date.parse(`${new Date(Date.now()).toISOString().slice(0, 10)}T00:00:00.000Z`);
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: new Date(endMs - (29 - i) * 86_400_000).toISOString().slice(0, 10),
      shopCount: 0,
    }));
    json(res, 200, { days });
    return;
  }

  if (method === 'POST' && pathName === '/e2e/wallet-verified') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    account.sparkPubkey = `02${'ab'.repeat(32)}`;
    account.sparkWalletVerified = true;
    afterFieldWrite(account);
    json(res, 200, account);
    return;
  }

  if (method === 'GET' && pathName === '/funding/places') {
    json(res, 200, {
      round: 1,
      startsAt: '2026-10-16T00:00:00.000Z',
      places: 10,
      admitted: 0,
      placesLeft: 10,
      nextGoalShops: 20,
    });
    return;
  }
  if (method === 'GET' && pathName === '/messages/11111111-1111-4111-8111-111111111111/photo.jpg') {
    const bytes = fs.readFileSync(new URL('./fixtures/technical-note.jpg', import.meta.url));
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=60',
      'access-control-allow-origin': '*',
    });
    res.end(bytes);
    return;
  }
  if (method === 'GET' && pathName === '/messages/22222222-2222-4222-8222-222222222222/photo.jpg') {
    const bytes = fs.readFileSync(new URL('./fixtures/profile-about.jpg', import.meta.url));
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=60',
      'access-control-allow-origin': '*',
    });
    res.end(bytes);
    return;
  }

  if (method === 'GET' && pathName === '/e2e/note-still.webm') {
    const bytes = fs.readFileSync(new URL('./fixtures/note-still.webm', import.meta.url));
    sendByteRange(req, res, bytes, 'video/webm');
    return;
  }

  const galleryPhotoMatch = pathName.match(/^\/e2e\/shop-photos\/(one|two)\.jpg$/);
  if (method === 'GET' && galleryPhotoMatch !== null) {
    // Two different fixture stills, so the gallery shot shows which photo is selected.
    const file = galleryPhotoMatch[1] === 'one' ? 'technical-note.jpg' : 'profile-about.jpg';
    const bytes = fs.readFileSync(new URL(`./fixtures/${file}`, import.meta.url));
    res.writeHead(200, {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=60',
      'access-control-allow-origin': '*',
    });
    res.end(bytes);
    return;
  }

  if (method === 'GET' && pathName === '/shops') {
    json(res, 200, {
      shops: [
        {
          npub: `npub1${'2'.repeat(58)}`,
          name: 'Cafe Luna',
          place: {
            lat: 14.6,
            lng: 120.98,
            label: 'Cafe Luna',
            address: {
              street: 'Bahnhofstrasse',
              houseNumber: '12',
              postalCode: '8001',
              city: 'Zürich',
              country: 'CH',
            },
          },
        },
      ],
    });
    return;
  }

  const shopMatch = pathName.match(/^\/shops\/([^/]+)$/);
  if (method === 'GET' && shopMatch !== null) {
    const value = decodeURIComponent(shopMatch[1]);
    const listedNpub = `npub1${'2'.repeat(58)}`;
    const goneNpub = `npub1${'3'.repeat(58)}`;
    const unavailableNpub = `npub1${'4'.repeat(58)}`;
    const noPaymentNpub = `npub1${'5'.repeat(58)}`;
    const galleryNpub = `npub1${'7'.repeat(58)}`;
    const noPinNpub = `npub1${'8'.repeat(58)}`;
    const knownHex = 'a'.repeat(64);
    if (value === knownHex) {
      res.writeHead(301, {
        location: `/shops/${listedNpub}`,
        'cache-control': 'public, max-age=60',
        'access-control-allow-origin': '*',
      });
      res.end();
      return;
    }
    if (value === listedNpub) {
      json(
        res,
        200,
        {
          shop: {
            npub: listedNpub,
            messageId: '11111111-1111-4111-8111-111111111111',
            name: 'Cafe Luna',
            description: 'Coffee, gifts, and moonlight.',
            place: {
              lat: 47.3769,
              lng: 8.5417,
              label: 'Zurich Old Town',
              address: {
                street: 'Moon Street',
                houseNumber: '21',
                postalCode: '8001',
                city: 'Zurich',
                country: 'CH',
              },
            },
            photos: [
              {
                url: `http://${HOST}:${PORT}/messages/11111111-1111-4111-8111-111111111111/photo.jpg`,
                width: 1,
                height: 1,
              },
            ],
            payUsername: 'luna',
            nip05: 'luna@21.gifts',
            createdAt: '2026-08-28T12:00:00.000Z',
          },
        },
        { 'cache-control': 'public, max-age=60' },
      );
      return;
    }
    if (value === galleryNpub) {
      json(
        res,
        200,
        {
          shop: {
            npub: galleryNpub,
            messageId: '11111111-1111-4111-8111-111111111111',
            name: 'Twin Gallery',
            description: 'Two photos, one shop.',
            place: {
              lat: 47.3769,
              lng: 8.5417,
              label: 'Zurich Old Town',
              address: {
                street: 'Moon Street',
                houseNumber: '21',
                postalCode: '8001',
                city: 'Zurich',
                country: 'CH',
              },
            },
            // A relative forum still resolves against the api base; the app then
            // loads it same-origin. A non-http(s) photo is dropped, so two remain.
            photos: [
              {
                url: '/messages/11111111-1111-4111-8111-111111111111/photo.jpg',
                width: 1168,
                height: 784,
              },
              { url: 'javascript:alert(1)', width: 1, height: 1 },
              {
                url: `http://${HOST}:${PORT}/messages/22222222-2222-4222-8222-222222222222/photo.png`,
                width: 1400,
                height: 933,
              },
            ],
            payUsername: 'luna',
            nip05: 'luna@21.gifts',
            createdAt: '2026-08-28T12:00:00.000Z',
          },
        },
        { 'cache-control': 'public, max-age=60' },
      );
      return;
    }
    // The shop of `GET /messages/shops/public`.
    const publicListNpub = `npub1${'q'.repeat(58)}`;
    if (value === publicListNpub) {
      json(
        res,
        200,
        {
          shop: {
            npub: publicListNpub,
            messageId: '5d2c0a52-7f4e-4f0a-9d55-0f3c3f0b6a11',
            name: 'Mock Shop',
            description: 'Coffee and cake',
            place: {
              lat: 47.3769,
              lng: 8.5417,
              label: 'Mock Shop',
              address: {
                street: 'Bahnhofstrasse',
                houseNumber: '1',
                postalCode: '8001',
                city: 'Zürich',
                country: 'CH',
              },
            },
            photos: [
              {
                url: `http://${HOST}:${PORT}/messages/11111111-1111-4111-8111-111111111111/photo.jpg`,
                width: 1,
                height: 1,
              },
            ],
            payUsername: 'mock-shop',
            nip05: null,
            createdAt: '2026-08-28T12:00:00.000Z',
          },
        },
        { 'cache-control': 'public, max-age=60' },
      );
      return;
    }
    if (value === noPaymentNpub) {
      json(
        res,
        200,
        {
          shop: {
            npub: noPaymentNpub,
            messageId: '11111111-1111-4111-8111-111111111111',
            name: 'Quiet Shop',
            description: 'Identity without a linked payment account.',
            place: {
              lat: 47.3769,
              lng: 8.5417,
              label: 'Zurich Old Town',
              address: {
                street: 'Moon Street',
                houseNumber: '21',
                postalCode: '8001',
                city: 'Zurich',
                country: 'CH',
              },
            },
            photos: [],
            payUsername: null,
            nip05: null,
            createdAt: '2026-08-28T12:00:00.000Z',
          },
        },
        { 'cache-control': 'public, max-age=60' },
      );
      return;
    }
    if (value === noPinNpub) {
      json(
        res,
        200,
        {
          shop: {
            npub: noPinNpub,
            messageId: '11111111-1111-4111-8111-111111111111',
            name: 'Roadside Stall',
            description: 'Fruit and cold water, no street address.',
            place: null,
            photos: [
              {
                url: `http://${HOST}:${PORT}/messages/11111111-1111-4111-8111-111111111111/photo.jpg`,
                width: 1,
                height: 1,
              },
            ],
            payUsername: 'stall',
            nip05: 'stall@21.gifts',
            createdAt: '2026-08-28T12:00:00.000Z',
          },
        },
        { 'cache-control': 'public, max-age=60' },
      );
      return;
    }
    if (value === goneNpub) {
      json(
        res,
        410,
        { error: 'Shop is no longer listed', npub: goneNpub },
        { 'cache-control': 'public, max-age=60' },
      );
      return;
    }
    if (value === unavailableNpub) {
      json(res, 503, { error: 'Shops are unavailable' }, { 'cache-control': 'no-store' });
      return;
    }
    json(res, 404, { error: 'Not found' }, { 'cache-control': 'public, max-age=60' });
    return;
  }
  if (method === 'GET' && pathName === '/funding/goal') {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const endMs = Date.parse(`${new Date(Date.now()).toISOString().slice(0, 10)}T00:00:00.000Z`);
    const days = Array.from({ length: 7 }, (_, i) => ({
      day: new Date(endMs - (6 - i) * 86_400_000).toISOString().slice(0, 10),
      shopCount: 0,
    }));
    json(res, 200, { days, qualifyingShops: 0 });
    return;
  }

  if (method === 'POST' && pathName === '/e2e/unclaimed-profile') {
    const account = newAccount(null);
    account.name = 'Ada';
    let username;
    do {
      username = `ada${hex(randomBytes(8))}`;
    } while (usernameTaken(username, ''));
    account.username = username;
    account.rulesAgreedAt = Date.now();
    account.forumLawsDismissed = true;
    afterFieldWrite(account);
    const token = hex(randomBytes(32));
    byToken.set(token, account);
    json(res, 200, { viewKey: account.viewKey, id: account.id, name: 'Ada' });
    return;
  }

  if (method === 'POST' && pathName === '/e2e/role-session') {
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with role and name' });
      return;
    }
    const role = parsed?.role;
    const name = parsed?.name;
    const sparkInvoice = parsed?.sparkInvoice;
    if (
      !ROLE_ORDER.includes(role) ||
      typeof name !== 'string' ||
      name === '' ||
      (sparkInvoice !== undefined && sparkInvoice !== null && typeof sparkInvoice !== 'string')
    ) {
      json(res, 400, { error: 'Expected a JSON body with role and name' });
      return;
    }
    const account = newAccount(null);
    account.role = role;
    account.name = name;
    account.username = role === 'fond' ? 'fond' : 'mod';
    account.rulesAgreedAt = Date.now();
    account.forumLawsDismissed = true;
    account.setup = null;
    afterFieldWrite(account);
    const token = hex(randomBytes(32));
    byToken.set(token, account);
    if (sparkInvoice !== undefined) {
      fondPayoutState(token).sparkInvoice = sparkInvoice;
    }
    json(res, 200, { token, account });
    return;
  }

  // As the api with APP_BUILD_REQUIRED set: every passkey step that leads to
  // a session, including the social recovery steps, needs the Playwright
  // build's id (`dev`) in X-App-Build, checked before anything else. A missing
  // header or another id (e2e uses `e2e-old-build` for an outdated tab) is
  // 403 app_outdated.
  if (
    method === 'POST' &&
    (pathName === '/auth/passkey/register/begin' ||
      pathName === '/auth/passkey/register/finish' ||
      pathName === '/auth/passkey/authenticate/begin' ||
      pathName === '/auth/passkey/authenticate/finish' ||
      pathName === '/auth/passkey/recovery/begin' ||
      pathName === '/auth/passkey/recovery/finish') &&
    req.headers['x-app-build'] !== 'dev'
  ) {
    json(res, 403, {
      error: 'A new app version is ready. Reload the page.',
      code: 'app_outdated',
    });
    return;
  }

  // Social recovery: no old wallet in Playwright holds an account, so a
  // well-formed begin is 404 and no finish has a challenge. Both steps check
  // the body as the api's strict schemas do: no extra keys and wallet keys
  // the api can normalize; begin also the lookup's DER hex and timestamp.
  // Finish checks the body, then the origin, then the challenge, in the
  // api's order.
  if (method === 'POST' && pathName === '/auth/passkey/recovery/begin') {
    const parsed = jsonObject(rawBody);
    const lookup = parsed?.lookup;
    if (
      parsed === null ||
      !isStrictObject(parsed, ['sparkPubkey', 'lookup']) ||
      !isSparkPubkey(parsed.sparkPubkey) ||
      !isStrictObject(lookup, ['signature', 'timestamp']) ||
      typeof lookup.signature !== 'string' ||
      !/^[0-9a-f]{16,144}$/.test(lookup.signature) ||
      !Number.isSafeInteger(lookup.timestamp) ||
      lookup.timestamp < 0
    ) {
      json(res, 400, { error: 'Expected a JSON body with sparkPubkey and lookup' });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/recovery/finish') {
    const parsed = jsonObject(rawBody);
    const signature = parsed?.signature;
    if (
      parsed === null ||
      !isStrictObject(parsed, ['challengeId', 'credential', 'newSparkPubkey', 'signature']) ||
      typeof parsed.challengeId !== 'string' ||
      !('credential' in parsed) ||
      !isSparkPubkey(parsed.newSparkPubkey) ||
      !isStrictObject(signature, ['pubkey', 'signature']) ||
      !isSparkPubkey(signature.pubkey) ||
      typeof signature.signature !== 'string'
    ) {
      json(res, 400, {
        error: 'Expected a JSON body with challengeId, credential, newSparkPubkey and signature',
      });
      return;
    }
    if (req.headers.origin !== 'http://localhost:3000') {
      json(res, 400, { error: 'Invalid origin' });
      return;
    }
    json(res, 400, { error: 'Unknown or expired challenge' });
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/register/begin') {
    const challengeId = hex(randomBytes(32));
    let parsed = null;
    if (rawBody.trim() !== '') {
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        parsed = null;
      }
    }
    const body =
      parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;

    if (body !== null && 'viewKey' in body) {
      if (typeof body.viewKey !== 'string') {
        json(res, 400, {
          error: 'Expected a JSON body with an optional "viewKey" string',
        });
        return;
      }
      if (!/^[0-9a-f]{64}$/.test(body.viewKey)) {
        json(res, 404, { error: 'This profile could not be found.' });
        return;
      }
      let claimed;
      for (const row of byToken.values()) {
        if (row.viewKey === body.viewKey) {
          claimed = row;
          break;
        }
      }
      if (!claimed) {
        json(res, 404, { error: 'This profile could not be found.' });
        return;
      }
      if (typeof claimed.passkeyCredentialId === 'string' && claimed.passkeyCredentialId !== '') {
        json(res, 409, { error: 'This profile already has a passkey' });
        return;
      }
      byPasskey.set(challengeId, { type: 'register', claimAccountId: claimed.id });
      json(res, 200, {
        challengeId,
        options: {
          challenge: b64url(randomBytes(32)),
          rp: { id: 'localhost', name: '21.gifts' },
          user: {
            id: b64url(Buffer.from(claimed.id)),
            name: claimed.id,
            displayName: claimed.name || '21.gifts',
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          extensions: { prf: {} },
        },
      });
      return;
    }

    if (body !== null && 'name' in body) {
      if (typeof body.name !== 'string') {
        json(res, 400, {
          error: 'Expected a JSON body with an optional "name" string',
        });
        return;
      }
      const normalized = body.name.trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(normalized)) {
        json(res, 400, {
          error: 'Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot',
        });
        return;
      }
      if (usernameTaken(normalized, '')) {
        json(res, 409, { error: 'Username is already in use' });
        return;
      }
      const accountId = `acc_${hex(randomBytes(8))}`;
      byPasskey.set(challengeId, { type: 'register', requestedName: normalized, accountId });
      json(res, 200, {
        challengeId,
        options: {
          challenge: b64url(randomBytes(32)),
          rp: { id: 'localhost', name: '21.gifts' },
          user: {
            id: b64url(Buffer.from(accountId)),
            name: normalized,
            displayName: normalized,
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          extensions: { prf: {} },
        },
      });
      return;
    }

    const accountId = `acc_${hex(randomBytes(8))}`;
    byPasskey.set(challengeId, { type: 'register', accountId });
    json(res, 200, {
      challengeId,
      options: {
        challenge: b64url(randomBytes(32)),
        rp: { id: 'localhost', name: '21.gifts' },
        user: {
          id: b64url(Buffer.from(accountId)),
          name: accountId,
          displayName: '21.gifts',
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        extensions: { prf: {} },
      },
    });
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/authenticate/begin') {
    const challengeId = hex(randomBytes(32));
    byPasskey.set(challengeId, { type: 'authenticate' });
    json(res, 200, {
      challengeId,
      options: {
        challenge: b64url(randomBytes(32)),
        rpId: 'localhost',
        userVerification: 'required',
      },
    });
    return;
  }

  if (
    method === 'POST' &&
    (pathName === '/auth/passkey/register/finish' ||
      pathName === '/auth/passkey/authenticate/finish')
  ) {
    const expectedType = pathName.includes('/register/') ? 'register' : 'authenticate';
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with challengeId and credential' });
      return;
    }
    if (typeof parsed?.challengeId !== 'string' || parsed.credential === undefined) {
      json(res, 400, { error: 'Expected a JSON body with challengeId and credential' });
      return;
    }
    const origin = req.headers.origin;
    if (origin !== 'http://localhost:3000') {
      json(res, 400, { error: 'Invalid origin' });
      return;
    }
    const credential = parsed.credential;
    if (typeof credential !== 'object' || credential === null) {
      json(res, 400, { error: 'Invalid passkey' });
      return;
    }
    const credId = credential.id;
    const rawId = credential.rawId;
    if (
      typeof credId !== 'string' ||
      credId === '' ||
      credential.type !== 'public-key' ||
      typeof rawId !== 'string' ||
      rawId === ''
    ) {
      json(res, 400, { error: 'Unknown credential' });
      return;
    }
    const pending = byPasskey.get(parsed.challengeId);
    if (!pending || pending.type !== expectedType) {
      json(res, 400, { error: 'Unknown or expired challenge' });
      return;
    }
    byPasskey.delete(parsed.challengeId);
    let account;
    if (expectedType === 'register') {
      if (typeof pending.claimAccountId === 'string') {
        for (const row of byToken.values()) {
          if (row.id === pending.claimAccountId) {
            account = row;
            break;
          }
        }
        if (!account) {
          json(res, 404, { error: 'This profile could not be found.' });
          return;
        }
        account.passkeyCredentialId = credId;
        byPasskeyCredential.set(credId, account);
      } else if (typeof pending.requestedName === 'string') {
        if (usernameTaken(pending.requestedName, '')) {
          json(res, 409, { error: 'Username is already in use' });
          return;
        }
        account = newAccount(null);
        account.id = pending.accountId;
        account.name = pending.requestedName;
        account.username = pending.requestedName;
        account.passkeyCredentialId = credId;
        byPasskeyCredential.set(credId, account);
        afterFieldWrite(account);
      } else {
        account = newAccount(null);
        account.id = pending.accountId;
        account.passkeyCredentialId = credId;
        byPasskeyCredential.set(credId, account);
      }
    } else {
      account = byPasskeyCredential.get(credId);
      if (!account) {
        json(res, 400, { error: 'Unknown credential' });
        return;
      }
    }
    const token = hex(randomBytes(32));
    byToken.set(token, account);
    json(res, 200, { token, account });
    return;
  }

  if (method === 'PUT' && pathName === '/me/wallet') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (account.sparkWalletVerified === true) {
      json(res, 409, { error: 'Wallet already verified' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }
    if (
      typeof parsed?.sparkPubkey !== 'string' ||
      !/^0[23][0-9a-f]{64}$/.test(parsed.sparkPubkey)
    ) {
      json(res, 400, { error: 'Expected a JSON body with a "sparkPubkey" string' });
      return;
    }
    account.sparkPubkey = parsed.sparkPubkey;
    account.sparkWalletVerified = false;
    json(res, 200, account);
    return;
  }

  // As the api: a strict body with a key it can normalize and a share of 20
  // lower-case words, then only for the account's verified wallet. The stub
  // keeps no share, only the owner field it sets.
  if (method === 'PUT' && pathName === '/me/recovery-share') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const parsed = jsonObject(rawBody);
    if (
      parsed === null ||
      !isStrictObject(parsed, ['sparkPubkey', 'share']) ||
      !isSparkPubkey(parsed.sparkPubkey) ||
      typeof parsed.share !== 'string' ||
      !/^[a-z]{4,8}(?: [a-z]{4,8}){19}$/.test(parsed.share)
    ) {
      json(res, 400, { error: 'Expected a JSON body with sparkPubkey and a recovery share' });
      return;
    }
    if (account.sparkWalletVerified !== true) {
      json(res, 409, { error: 'Wallet is not connected' });
      return;
    }
    if (parsed.sparkPubkey.trim().toLowerCase() !== account.sparkPubkey) {
      json(res, 409, { error: 'Wallet changed' });
      return;
    }
    account.socialRecoverySetUp = true;
    json(res, 200, account);
    return;
  }

  // As the api: an account's own boxes, oldest first; the ciphertext is opaque.
  if (method === 'GET' && pathName === '/me/held-shares') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const boxes = [...heldShareBoxes.entries()]
      .filter(([, box]) => box.accountId === account.id)
      .sort(([, a], [, b]) => a.createdAt - b.createdAt)
      .map(([id, box]) => ({
        id,
        ciphertext: box.ciphertext,
        ownerAccountId: box.ownerAccountId,
        updatedAt: new Date(box.updatedAt).toISOString(),
      }));
    json(res, 200, { boxes });
    return;
  }

  // As the api: a 32-hex id and a base64url box of 29 to 1024 bytes that
  // starts with 0x01; an id of another account is 409, as is a 51st box. An
  // optional `ownerAccountId` labels the box; a replace without one keeps it.
  if (method === 'PUT' && /^\/me\/held-shares\/[^/]+$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const id = heldShareBoxIdFromPath(pathName);
    const parsed = jsonObject(rawBody);
    const strict = parsed !== null && isStrictObject(parsed, ['ciphertext', 'ownerAccountId']);
    const ciphertext = strict ? parsed.ciphertext : null;
    const bytes =
      typeof ciphertext === 'string' && /^[A-Za-z0-9_-]+$/.test(ciphertext)
        ? Buffer.from(ciphertext, 'base64url')
        : null;
    if (
      !/^[0-9a-f]{32}$/.test(id) ||
      bytes === null ||
      bytes.length < 29 ||
      bytes.length > 1024 ||
      bytes[0] !== 1
    ) {
      json(res, 400, { error: 'Expected a box id and a held share ciphertext' });
      return;
    }
    const reportedOwner = parsed.ownerAccountId;
    const ownerRefusal =
      reportedOwner === undefined ? null : heldShareOwnerRefusal(reportedOwner, account.id);
    if (ownerRefusal !== null) {
      json(res, ownerRefusal.status, { error: ownerRefusal.error });
      return;
    }
    const existing = heldShareBoxes.get(id);
    if (existing !== undefined && existing.accountId !== account.id) {
      json(res, 409, { error: 'Box id in use' });
      return;
    }
    const now = Date.now();
    if (existing === undefined) {
      const count = [...heldShareBoxes.values()].filter(
        (box) => box.accountId === account.id,
      ).length;
      if (count >= HELD_SHARES_MAX) {
        json(res, 409, { error: 'Too many held shares' });
        return;
      }
      heldShareBoxes.set(id, {
        accountId: account.id,
        ciphertext,
        ownerAccountId: reportedOwner ?? null,
        createdAt: now,
        updatedAt: now,
      });
      json(res, 201, {});
      return;
    }
    existing.ciphertext = ciphertext;
    if (reportedOwner !== undefined) {
      existing.ownerAccountId = reportedOwner;
    }
    existing.updatedAt = now;
    json(res, 200, {});
    return;
  }

  // As the api: labels a box the caller keeps with its owner and writes
  // nothing else; the same owner again is accepted, another owner is 409, and
  // a box of another account (or none) is 404.
  if (method === 'PUT' && /^\/me\/held-shares\/[^/]+\/owner$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const id = heldShareBoxIdFromPath(pathName.slice(0, -'/owner'.length));
    const parsed = jsonObject(rawBody);
    if (
      !/^[0-9a-f]{32}$/.test(id) ||
      parsed === null ||
      !isStrictObject(parsed, ['ownerAccountId'])
    ) {
      json(res, 400, { error: 'Expected an owner account id' });
      return;
    }
    const ownerRefusal = heldShareOwnerRefusal(parsed.ownerAccountId, account.id);
    if (ownerRefusal !== null) {
      json(res, ownerRefusal.status, { error: ownerRefusal.error });
      return;
    }
    const existing = heldShareBoxes.get(id);
    if (existing === undefined || existing.accountId !== account.id) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    if (existing.ownerAccountId !== null && existing.ownerAccountId !== parsed.ownerAccountId) {
      json(res, 409, { error: 'Box has another owner' });
      return;
    }
    existing.ownerAccountId = parsed.ownerAccountId;
    json(res, 200, { id, ownerAccountId: parsed.ownerAccountId });
    return;
  }

  // As the api: idempotent, and another account's id changes nothing.
  if (method === 'DELETE' && /^\/me\/held-shares\/[^/]+$/.test(pathName)) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const id = heldShareBoxIdFromPath(pathName);
    if (heldShareBoxes.get(id)?.accountId === account.id) {
      heldShareBoxes.delete(id);
    }
    res.writeHead(204);
    res.end();
    return;
  }

  if (method === 'GET' && pathName === '/me/previous-wallets') {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { wallets: [] });
    return;
  }

  // No account in Playwright has a previous wallet, so every key is 404, as
  // the api answers a key that is not one of the account's previous wallets.
  if (method === 'DELETE' && /^\/me\/previous-wallets\/[^/]+$/.test(pathName)) {
    const token = bearer(req);
    if (token === null || !byToken.has(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  if (method === 'POST' && pathName === '/me/wallet/report') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid JSON' });
      return;
    }
    if (
      typeof body?.balanceSats !== 'number' ||
      body.balanceSats < 0 ||
      typeof body.syncedAt !== 'string' ||
      !Array.isArray(body.payments) ||
      body.payments.length > 200
    ) {
      json(res, 400, { error: 'Invalid report' });
      return;
    }
    const rows = walletReports.get(account.id) ?? [];
    rows.push(body);
    walletReports.set(account.id, rows);
    json(res, 200, {
      acknowledgedIds: body.payments
        .map((payment) => payment?.id)
        .filter((id) => typeof id === 'string'),
    });
    return;
  }

  if (method === 'POST' && pathName === '/me/wallet/counterparties') {
    // The merged api (21gifts/api#605) names the other side only from the
    // transfer its own wallet read observed. Here the only observed transfer is
    // the received fixture payment from alice; every other id gets no name,
    // as a payment the server has not read yet, or one from outside 21.gifts.
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (Buffer.byteLength(rawBody) > 16384) {
      json(res, 413, { error: 'Request body is too large' });
      return;
    }
    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid counterparty lookup' });
      return;
    }
    const payments = body?.payments;
    const valid =
      Array.isArray(payments) &&
      payments.length >= 1 &&
      payments.length <= 32 &&
      payments.every(
        (payment) =>
          typeof payment?.id === 'string' &&
          payment.id.trim().length >= 1 &&
          payment.id.trim().length <= 256 &&
          (payment.direction === 'in' || payment.direction === 'out'),
      );
    if (!valid) {
      json(res, 400, { error: 'Invalid counterparty lookup' });
      return;
    }
    const counterparties = payments
      .map((payment) => ({ id: payment.id.trim(), direction: payment.direction }))
      .filter(
        (payment) =>
          payment.id === '6a6c3f1f-5841-415b-b8a6-f21d3e513bae' && payment.direction === 'in',
      )
      .slice(0, 1)
      .map((payment) => ({ id: payment.id, accountId: 'acc_e2e', username: 'alice' }));
    json(res, 200, { counterparties });
    return;
  }

  if (method === 'POST' && pathName === '/me/wallet/hearts') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid JSON' });
      return;
    }
    const heartHash = 'c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ffeeaaaa';
    const hearts =
      Array.isArray(body?.hashes) && body.hashes.includes(heartHash)
        ? [
            {
              paymentHash: heartHash,
              messageId: '11111111-1111-4111-8111-111111111111',
              authorName: 'Ada',
              text: 'Sunday lunch',
              deleted: false,
            },
          ]
        : [];
    // The borrower repayment fixture (REPAYMENT_BORROWER_VISUAL_PAYMENT). Its hash
    // is in no other fixture list, so no other screen turns into a repayment.
    const repaymentHash = 'f00dbabef00dbabef00dbabef00dbabef00dbabef00dbabef00dbabef00dbabe';
    const repayments =
      Array.isArray(body?.hashes) && body.hashes.includes(repaymentHash)
        ? [
            {
              paymentHash: repaymentHash,
              messageId: '33333333-3333-4333-8333-333333333333',
              dayIndex: 4,
              termDays: 10,
              role: 'borrower',
              authorName: 'Mia',
              text: 'Rent until payday',
              deleted: false,
            },
          ]
        : [];
    json(res, 200, { hearts, repayments });
    return;
  }

  if (method === 'POST' && pathName === '/me/events') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Invalid JSON' });
      return;
    }
    if (!Array.isArray(body?.events) || body.events.length > 50) {
      json(res, 400, { error: 'Invalid events' });
      return;
    }
    const rows = interactionEvents.get(account.id) ?? [];
    rows.push(...body.events);
    interactionEvents.set(account.id, rows);
    res.writeHead(204);
    res.end();
    return;
  }

  if (method === 'GET' && (pathName === '/e2e/events' || pathName === '/e2e/wallet-reports')) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(
      res,
      200,
      pathName === '/e2e/events'
        ? { events: interactionEvents.get(account.id) ?? [] }
        : { reports: walletReports.get(account.id) ?? [] },
    );
    return;
  }

  if (method === 'POST' && pathName === '/me/wallet-backup-seen') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    afterFieldWrite(account);
    json(res, 200, account);
    return;
  }

  if (
    method === 'POST' &&
    (pathName === '/me/passkey-renew/report' || pathName === '/me/passkey-renew/ack')
  ) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const hasSeed =
      typeof account.passkeyCredentialId === 'string' && account.passkeyCredentialId !== '';
    if (pathName === '/me/passkey-renew/report') {
      let outcome = '';
      let errorName = '';
      try {
        const parsed = JSON.parse(rawBody);
        if (typeof parsed?.outcome === 'string') {
          outcome = parsed.outcome;
        }
        if (typeof parsed?.errorName === 'string') {
          errorName = parsed.errorName;
        }
      } catch {
        outcome = '';
      }
      if (!hasSeed && outcome === 'failed') {
        account.passkeyRenewFailed = true;
        account.passkeyRenewPrfUnsupported = errorName === 'prfUnsupported';
      }
    } else if (!hasSeed && account.passkeyRenewFailed === true) {
      account.passkeyRenewFailed = false;
      account.passkeyRenewPrfUnsupported = false;
      account.passkeyRenewClosed = true;
    }
    json(res, 200, account);
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/replace/begin') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let currentId;
    for (const [id, owned] of byPasskeyCredential.entries()) {
      if (owned === account) {
        currentId = id;
        break;
      }
    }
    if (!currentId) {
      json(res, 400, { error: 'No passkey to replace' });
      return;
    }
    const challengeId = hex(randomBytes(32));
    const userId = hex(randomBytes(16));
    byPasskey.set(challengeId, { type: 'replace', account });
    json(res, 200, {
      challengeId,
      options: {
        challenge: b64url(randomBytes(32)),
        rp: { id: 'localhost', name: '21.gifts' },
        user: { id: b64url(Buffer.from(userId, 'hex')), name: userId, displayName: '21.gifts' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: [{ type: 'public-key', id: currentId }],
        extensions: { prf: {} },
      },
    });
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/replace/finish') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with challengeId and credential' });
      return;
    }
    const pending = byPasskey.get(parsed?.challengeId);
    if (!pending || pending.type !== 'replace' || pending.account !== account) {
      json(res, 400, { error: 'Unknown or expired challenge' });
      return;
    }
    byPasskey.delete(parsed.challengeId);
    const credId = parsed.credential?.id;
    if (typeof credId !== 'string' || credId === '') {
      json(res, 400, { error: 'Invalid passkey' });
      return;
    }
    for (const [id, owned] of byPasskeyCredential.entries()) {
      if (owned === account) {
        byPasskeyCredential.delete(id);
      }
    }
    byPasskeyCredential.set(credId, account);
    json(res, 200, { account });
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/seed/begin') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (typeof account.passkeyCredentialId === 'string' && account.passkeyCredentialId !== '') {
      json(res, 409, { error: 'This account already has a recovery phrase' });
      return;
    }
    const challengeId = hex(randomBytes(32));
    const userId = hex(randomBytes(16));
    byPasskey.set(challengeId, { type: 'seed', account });
    json(res, 200, {
      challengeId,
      options: {
        challenge: b64url(randomBytes(32)),
        rp: { id: 'localhost', name: '21.gifts' },
        user: { id: b64url(Buffer.from(userId, 'hex')), name: userId, displayName: '21.gifts' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        extensions: { prf: {} },
      },
    });
    return;
  }

  if (method === 'POST' && pathName === '/auth/passkey/seed/finish') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      json(res, 400, { error: 'Expected a JSON body with challengeId and credential' });
      return;
    }
    const pending = byPasskey.get(parsed?.challengeId);
    if (!pending || pending.type !== 'seed' || pending.account !== account) {
      json(res, 400, { error: 'Unknown or expired challenge' });
      return;
    }
    byPasskey.delete(parsed.challengeId);
    const credId = parsed.credential?.id;
    if (typeof credId !== 'string' || credId === '') {
      json(res, 400, { error: 'Invalid passkey' });
      return;
    }
    if (typeof account.passkeyCredentialId === 'string' && account.passkeyCredentialId !== '') {
      json(res, 409, { error: 'This account already has a recovery phrase' });
      return;
    }
    byPasskeyCredential.set(credId, account);
    account.passkeyCredentialId = credId;
    account.walletRequired = true;
    account.passkeyRenewClosed = false;
    json(res, 200, account);
    return;
  }

  if (method === 'GET' && pathName === '/trust-chain') {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { nodes: [], edges: [] });
    return;
  }

  if (method === 'GET' && pathName === '/trust/proposals') {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, { proposals: [] });
    return;
  }

  if (
    method === 'POST' &&
    (pathName === '/trust/verify' ||
      pathName === '/trust/propose-moderator' ||
      pathName === '/trust/confirm-moderator' ||
      pathName === '/trust/reject-moderator' ||
      pathName === '/trust/appoint-moderator')
  ) {
    if (bearer(req) === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 403, { error: 'Forbidden' });
    return;
  }

  if (method === 'POST' && pathName === '/funding/apply') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (account.role === 'basis') {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, {
      funding: { status: 'pending', trialUtcDate: null, admittedAt: null, reviewedByName: null },
    });
    return;
  }

  if (method === 'POST' && pathName === '/funding/withdraw') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (account.role === 'basis') {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, {
      funding: { status: 'none', trialUtcDate: null, admittedAt: null, reviewedByName: null },
    });
    return;
  }

  if (method === 'GET' && pathName === '/funding/payout-days') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, {
      days: [
        '2026-09-20',
        '2026-09-21',
        '2026-09-22',
        '2026-09-23',
        '2026-09-24',
        '2026-09-25',
        '2026-09-26',
      ],
      rows: [],
    });
    return;
  }

  if (method === 'GET' && pathName === '/shops/activity/shops') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, { windowDays: 30, today: '2026-09-26', shops: [] });
    return;
  }

  if (pathName === '/funding/daily-roster' || pathName.startsWith('/funding/daily-roster/')) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'initiator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    const roster = {
      comment: '',
      paymentsEnabled: true,
      defaultAmountUsd: 1,
      recipients: [],
      moderatorPaymentsEnabled: true,
      moderators: [],
    };
    if (method === 'GET' && pathName === '/funding/daily-roster') {
      json(res, 200, roster);
      return;
    }
    if (method === 'POST') {
      json(res, 200, roster);
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  if (method === 'GET' && pathName === '/fond/summary') {
    json(res, 200, FOND_SUMMARY, { 'cache-control': 'no-store' });
    return;
  }

  if (method === 'GET' && pathName === '/fond/payments') {
    const before = url.searchParams.get('before');
    json(res, 200, before === null ? FOND_PAYMENTS : FOND_PAYMENTS_MORE, {
      'cache-control': 'no-store',
    });
    return;
  }

  if (method === 'GET' && pathName === '/fond/payments/events') {
    // Stays open. It brings the price of 1 BTC (the one of SPOT_RATES in e2e/fx-spot.ts); the
    // comparison with the source is done at once and finds nothing new.
    res.writeHead(200, {
      'cache-control': 'no-store',
      'content-type': 'text/event-stream; charset=utf-8',
      'x-accel-buffering': 'no',
    });
    const price = {
      asOf: '2026-06-01T00:00:00.000Z',
      source: 'e2e',
      rates: { USD: '100000.00', CHF: '80000.00', EUR: '90000.00', PHP: '5600000.00' },
    };
    res.write(
      `retry: 1000\n\nevent: price\ndata: ${JSON.stringify(price)}\n\nevent: compared\ndata: {"ok":true}\n\n`,
    );
    return;
  }

  if (method === 'GET' && pathName === '/fond/payouts') {
    const token = bearer(req);
    if (token === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!fondPayer(token)) {
      json(res, 403, { error: 'Fond only' });
      return;
    }
    const state = fondPayoutState(token);
    state.lists += 1;
    const row = fondPayoutRow(state);
    json(res, 200, { payouts: row === null ? [] : [row] });
    return;
  }

  const fondInvoiceMatch = pathName.match(/^\/fond\/payouts\/([^/]+)\/invoice$/);
  if (method === 'POST' && fondInvoiceMatch) {
    const token = bearer(req);
    if (token === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!fondPayer(token)) {
      json(res, 403, { error: 'Fond only' });
      return;
    }
    let id;
    try {
      id = decodeURIComponent(fondInvoiceMatch[1] ?? '');
    } catch {
      id = '';
    }
    const state = fondPayoutState(token);
    state.invoiceRequests += 1;
    if (id !== FOND_PAYOUT_ROW.id || state.settled) {
      json(res, 404, { error: 'Not found' });
      return;
    }
    if (state.invoice === null) {
      state.invoice = {
        id,
        bolt11: FOND_INVOICE.bolt11,
        paymentHash: FOND_PAYMENT_HASH,
        sparkInvoice: state.sparkInvoice,
      };
      state.invoices += 1;
    }
    json(res, 200, state.invoice);
    return;
  }

  if (method === 'PUT' && pathName === '/fond/deposit-address') {
    const token = bearer(req);
    if (token === null) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    // The api accepts only the configured Fond account here, not every rank at or above `fond`.
    if (byToken.get(token)?.role !== 'fond') {
      json(res, 403, { error: 'Fond only' });
      return;
    }
    const body = jsonObject(rawBody);
    const address = body?.address;
    const state = fondDepositAddresses.get(token) ?? { address: null, puts: 0 };
    state.puts += 1;
    fondDepositAddresses.set(token, state);
    if (typeof address !== 'string' || !MAINNET_ADDRESS_RE.test(address)) {
      json(res, 400, { error: 'Invalid address' });
      return;
    }
    state.address = address;
    json(res, 200, { address });
    return;
  }

  if (method === 'GET' && pathName === '/e2e/fond-deposit-address') {
    const token = bearer(req);
    if (token === null || !fondPayer(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    json(res, 200, fondDepositAddresses.get(token) ?? { address: null, puts: 0 });
    return;
  }

  if (method === 'GET' && pathName === '/e2e/fond-payouts') {
    const token = bearer(req);
    if (token === null || !fondPayer(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const state = fondPayoutState(token);
    json(res, 200, {
      lists: state.lists,
      invoices: state.invoices,
      invoiceRequests: state.invoiceRequests,
      invoice: state.invoice,
      paid: state.settled,
    });
    return;
  }

  if (method === 'POST' && pathName === '/e2e/fond-payouts/settle') {
    const token = bearer(req);
    if (token === null || !fondPayer(token)) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    const state = fondPayoutState(token);
    state.settled = true;
    json(res, 200, { paid: state.settled, invoice: state.invoice });
    return;
  }

  if (method === 'GET' && pathName === '/funding/applications') {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 200, { applications: [] });
    return;
  }

  const fundingApplicationMatch = pathName.match(/^\/funding\/applications\/([^/]+)$/);
  if (method === 'GET' && fundingApplicationMatch) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    json(res, 404, { error: 'Not found' });
    return;
  }

  if (
    method === 'POST' &&
    (pathName === '/funding/trial' ||
      pathName === '/funding/admit' ||
      pathName === '/funding/reject')
  ) {
    const token = bearer(req);
    const account = token === null ? undefined : byToken.get(token);
    if (!account) {
      json(res, 401, { error: 'Unauthorized' });
      return;
    }
    if (!roleAtLeast(account.role, 'moderator')) {
      json(res, 403, { error: 'Forbidden' });
      return;
    }
    const status = pathName.endsWith('/trial')
      ? 'trial'
      : pathName.endsWith('/admit')
        ? 'admitted'
        : 'rejected';
    json(res, 200, {
      id: 'x',
      name: null,
      role: 'verified',
      funding: {
        status,
        trialUtcDate: status === 'trial' ? '2026-09-20' : null,
        admittedAt: status === 'admitted' ? 1 : null,
        reviewedByName: null,
      },
    });
    return;
  }

  if (method === 'POST' && pathName === '/diagnostics') {
    res.writeHead(204);
    res.end();
    return;
  }

  json(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.error(`e2e mock api listening on http://${HOST}:${PORT}`);
});
