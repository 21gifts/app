// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import {
  APP_OUTDATED_CODE,
  AppOutdatedError,
  LOGINS_CLOSED_CODE,
  LoginsClosedError,
  deleteMessage,
  OPEN_CREDIT_DELETE_ERROR,
  setMessagePlace,
  setMessageShopAccount,
  setMessageShopText,
  setMessageShopPhotos,
  fetchShopNoteEdits,
  deletePushSubscription,
  dismissForumLaws,
  markWalletIntroSeen,
  fetchConversation,
  fetchConversationMessagePhoto,
  fetchConversations,
  fetchModeratorGroup,
  fetchNotifications,
  fetchAccountActivity,
  fetchGiftDay,
  fetchGiftStats,
  fetchShopActivity,
  fetchFxSpot,
  fetchListedShops,
  fetchGrantContinuation,
  fetchGrantPlaces,
  FUNDING_PLACES_FULL_ERROR,
  fetchPostStats,
  fetchWalletStats,
  fetchWalletUsage,
  fetchAboutMePhoto,
  fetchProfilePhoto,
  fetchWideBanner,
  putProfilePhoto,
  putWideBanner,
  fetchMe,
  fetchMember,
  fetchMemberActivity,
  fetchMemberPosts,
  fetchMemberShops,
  fetchMemberCredits,
  fetchMemberReplies,
  fetchTrustChain,
  fetchTrustProposals,
  fetchFundingApplication,
  fetchFundingApplications,
  fetchFundingPayoutDays,
  fetchShopActivityShops,
  postFundingAdmit,
  postFundingApply,
  postFundingWithdraw,
  postFundingReject,
  fetchMessagePhoto,
  fetchMessages,
  fetchPublicForumMessages,
  PublicForumUnauthorizedError,
  fetchForumMessage,
  fetchPublicMessage,
  fetchExternalAuthorProfile,
  fetchExternalAuthorPosts,
  fetchExternalAuthorShops,
  fetchExternalAuthorCredits,
  fetchExternalAuthorReplies,
  fetchPublicMessagePhoto,
  fetchPublicReplies,
  fetchReplies,
  fetchVapidPublicKey,
  fetchViewAboutMePhoto,
  fetchViewActivity,
  fetchViewForumList,
  fetchViewProfile,
  fetchFondPayments,
  fetchFondSummary,
  fetchPreviousWallets,
  deletePreviousWallet,
  fetchHeldShareBoxes,
  putHeldShareBox,
  labelHeldShareBox,
  deleteHeldShareBox,
  finishPasskeyAuthentication,
  finishPasskeyRecovery,
  finishPasskeyRegistration,
  finishPasskeySeed,
  putRecoveryShare,
  RecoveryError,
  RecoveryPendingError,
  isUnknownCredentialError,
  isWrongAccountError,
  UNKNOWN_CREDENTIAL_ERROR,
  UnknownCredentialError,
  WRONG_ACCOUNT_ERROR,
  WrongAccountError,
  listHiddenMessages,
  markAllNotificationsRead,
  markNotificationsReadForMessage,
  markVisibleForumNoteRead,
  markConversationRead,
  markNotificationRead,
  openConversation,
  postContact,
  postTrustAppoint,
  postTrustConfirm,
  postTrustPropose,
  postTrustReject,
  postTrustVerify,
  postConversationInvoice,
  postLnurlInvoice,
  postLnurlPayRequest,
  LnurlRelayError,
  postConversationMessage,
  fetchPlaces,
  fetchPublicShops,
  postMessage,
  fetchComposeTarget,
  NoteDeletedError,
  PostFeeRequiredError,
  WALLET_REQUIRED_CODE,
  CANNOT_RECEIVE_CODE,
  WalletRequiredError,
  CannotReceiveError,
  CreditClosedError,
  throwIfWalletAnswer,
  postMessageInvoice,
  getRepayment,
  getMyLoans,
  closeLoan,
  LoanRepaymentError,
  prepayLoan,
  postRepaymentDue,
  postMessageVideo,
  postNotificationLevel,
  postHeartNotifications,
  setHeartSats,
  setAccountFiat,
  setAccountLocale,
  setAmountUnit,
  postPushSubscription,
  postWalletBackupSeen,
  postWalletReport,
  postPasskeyRenewAck,
  postPasskeyRenewReport,
  agreeToRules,
  putAboutMe,
  setLocation,
  setName,
  setUsername,
  putWallet,
  skipSetup,
  startPasskeyAuthentication,
  startPasskeyRecovery,
  startPasskeyRegistration,
  startPasskeySeed,
} from '@/lib/api';
import { logInteraction } from '@/lib/interaction-log';
import { MissingRequirementsError } from '@/lib/missing-requirements';

vi.mock('@/lib/interaction-log', () => ({ logInteraction: vi.fn() }));

const account = {
  id: 'acc_1',
  linkingKey: '02abcdef',
  role: 'basis' as const,
  name: null,
  location: null,
  lightningAddress: null,
  lightningAddressVerified: false,
  forumLawsDismissed: false,
  createdAt: 1_700_000_000,
  rulesAgreedAt: null,
  viewKey: 'a'.repeat(64),
  aboutMe: null,
  aboutMeHasPhoto: false,
  setup: 'name' as const,
  missing: ['name', 'lightning-address', 'rules'] as const,
};

/** The subset of `Response` the api client touches. */
interface FakeResponse {
  ok: boolean;
  status: number;
  body: unknown;
}

/** Installs a `fetch` mock resolving to a minimal Response-like value. */
function stubFetch(response: FakeResponse): Mock {
  const fake = {
    ok: response.ok,
    status: response.status,
    json: () => Promise.resolve(response.body),
    clone: () => fake,
  };
  const fetchMock = vi.fn().mockResolvedValue(fake as unknown as Response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Installs a test navigator and returns an exact descriptor restore. */
function installNavigator(value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
  return () => {
    if (descriptor === undefined) {
      delete (globalThis as { navigator?: unknown }).navigator;
      return;
    }
    Object.defineProperty(globalThis, 'navigator', descriptor);
  };
}

/** Build id the passkey requests send as `X-App-Build` under test. */
const BUILD = 'build-under-test';

beforeEach(() => {
  process.env.NEXT_PUBLIC_BUILD_ID = BUILD;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchMe', () => {
  it('returns the validated account and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: account });

    await expect(fetchMe('sess')).resolves.toEqual(account);
    expect(fetchMock).toHaveBeenCalledWith(`/me`, {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('returns null on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchMe('sess')).resolves.toBeNull();
  });

  it('throws on a non-401 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMe('sess')).rejects.toThrow('Failed to fetch account: 500');
  });

  it('throws WrongAccountError on 403 with the duplicate-account body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: WRONG_ACCOUNT_ERROR } });
    await expect(fetchMe('sess')).rejects.toBeInstanceOf(WrongAccountError);
  });

  it('throws the generic fetch-account error on 403 with another body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'forbidden' } });
    await expect(fetchMe('sess')).rejects.toThrow('Failed to fetch account: 403');
  });

  it('throws the generic fetch-account error on 403 with an unreadable body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: () => Promise.reject(new Error('nope')),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchMe('sess')).rejects.toThrow('Failed to fetch account: 403');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(fetchMe('sess')).rejects.toThrow();
  });
});

describe('fetchViewProfile', () => {
  const viewKey = 'a'.repeat(64);
  const profile = {
    name: 'Ada',
    location: null,
    lightningAddress: null,
    lightningAddressVerified: false,
    createdAt: 1,
    hasPasskey: false,
    aboutMe: null,
    aboutMeHasPhoto: false,
  };

  it('returns the validated profile and hits the same-origin proxy path', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: profile });
    await expect(fetchViewProfile(viewKey)).resolves.toEqual(profile);
    expect(fetchMock).toHaveBeenCalledWith(`/view-key/${encodeURIComponent(viewKey)}`);
  });

  it('returns null on 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchViewProfile(viewKey)).resolves.toBeNull();
  });

  it('throws on a non-404 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchViewProfile(viewKey)).rejects.toThrow('Failed to fetch view profile: 500');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { name: '' } });
    await expect(fetchViewProfile(viewKey)).rejects.toThrow();
  });
});

describe('fetchFondSummary', () => {
  const summary = {
    username: 'tondo-fond',
    receivedSats: 210_000,
    paidOutSats: 21_000,
    feesSats: 210,
    balanceSats: 189_000,
    balanceSyncedAt: '2026-11-11T10:00:00.000Z',
    payoutsPaid: 3,
    payoutsPaidUsd: '3.00',
  };

  it('returns the validated summary from the same-origin proxy path', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: summary });
    await expect(fetchFondSummary('tondo-fond')).resolves.toEqual({
      ...summary,
      onchainAddress: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/fonds/tondo-fond/summary');
  });

  it('returns null on 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchFondSummary('other-fond')).resolves.toBeNull();
  });

  it('throws on a non-404 non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'unavailable' } });
    await expect(fetchFondSummary('tondo-fond')).rejects.toThrow(
      'Failed to fetch Fond summary: 503',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { username: 'tondo-fond' } });
    await expect(fetchFondSummary('tondo-fond')).rejects.toThrow();
  });
});

describe('fetchFondPayments', () => {
  const page = {
    payments: [
      {
        id: 'payment-1',
        direction: 'in' as const,
        amountSats: 1_000,
        paidAt: '2026-11-11T13:31:01.000Z',
        storedFiat: null,
        counterparty: { accountId: 'acc-1', username: 'alice', name: 'Alice' },
      },
    ],
    next: 'cursor-2',
  };

  it('returns the first page from the same-origin proxy path', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: page });
    await expect(fetchFondPayments('tondo-fond')).resolves.toEqual(page);
    expect(fetchMock).toHaveBeenCalledWith('/fonds/tondo-fond/payments');
  });

  it('forwards the before cursor encoded in the query', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { ...page, next: null } });
    await expect(fetchFondPayments('tondo-fond', 'a/b c')).resolves.toEqual({
      ...page,
      next: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/fonds/tondo-fond/payments?before=a%2Fb%20c');
  });

  it('treats an explicit null cursor like the first page', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { ...page, next: null } });
    await fetchFondPayments('tondo-fond', null);
    expect(fetchMock).toHaveBeenCalledWith('/fonds/tondo-fond/payments');
  });

  it('returns null on 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchFondPayments('other-fond')).resolves.toBeNull();
  });

  it('throws on a non-404 non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'unavailable' } });
    await expect(fetchFondPayments('tondo-fond')).rejects.toMatchObject({
      message: 'Failed to fetch Fond payments: 503',
      status: 503,
    });
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { payments: [], next: '' } });
    await expect(fetchFondPayments('tondo-fond')).rejects.toThrow();
  });
});

describe('skipSetup', () => {
  it('posts the step and returns the validated account', async () => {
    const updated = {
      ...account,
      setup: 'lightning-address' as const,
      missing: ['name', 'lightning-address', 'rules'] as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });
    await expect(skipSetup('sess', 'name')).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/setup/skip', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ step: 'name' }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(skipSetup('sess', 'name')).rejects.toThrow('Could not skip this step');
  });
});

describe('fetchMember', () => {
  const member = {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Carol',
    location: null,
    role: 'verified' as const,
    lightningAddress: null,
    createdAt: '2026-01-15T12:00:00.000Z',
    aboutMe: null,
    aboutMeHasPhoto: false,
    profileMessage: null,
    postCount: 0,
    replyCount: 0,
  };

  it('returns the validated member profile', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: member });
    await expect(fetchMember('sess', member.id)).resolves.toEqual({
      ...member,
      trust: { verifiedBy: null, proposedBy: null, confirmedBy: null, appointedBy: null },
    });
    expect(fetchMock).toHaveBeenCalledWith(`/forum/members/${encodeURIComponent(member.id)}`, {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('reads an empty About me note as no profile note', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { ...member, aboutMe: '', profileMessage: { ...emptyForumNote, accountId: member.id } },
    });
    await expect(fetchMember('sess', member.id)).resolves.toMatchObject({
      aboutMe: '',
      profileMessage: null,
    });
    expect(warn).toHaveBeenCalledWith('Skipped 1 forum note(s) that failed the note schema');
  });

  it('keeps a valid profile note', async () => {
    stubFetch({ ok: true, status: 200, body: { ...member, profileMessage: forumMessage } });
    await expect(fetchMember('sess', member.id)).resolves.toMatchObject({
      profileMessage: forumMessage,
    });
  });

  it('throws visitor copy when the profile note is not an object', async () => {
    stubFetch({ ok: true, status: 200, body: { ...member, profileMessage: 'nope' } });
    await expect(fetchMember('sess', member.id)).rejects.toThrow();
  });

  it('returns null on 401 and 404', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchMember('sess', member.id)).resolves.toBeNull();
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchMember('sess', member.id)).resolves.toBeNull();
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMember('sess', member.id)).rejects.toThrow(
      'Could not load this profile. Please try again.',
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(fetchMember('sess', member.id)).rejects.toBeInstanceOf(MissingRequirementsError);
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(fetchMember('sess', member.id)).rejects.toThrow(
      'Could not load this profile. Please try again.',
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(fetchMember('sess', member.id)).rejects.toThrow(
      'Could not load this profile. Please try again.',
    );
  });
});

describe('fetchMemberPosts', () => {
  const accountId = '22222222-2222-4222-8222-222222222222';
  const post = {
    id: 'post-1',
    accountId,
    name: 'Carol',
    text: 'A post from Carol.',
    createdAt: '2026-08-02T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    photoCount: 0,
    hasVideo: false,
    videoContentType: null,
    role: 'verified' as const,
    replyCount: 0,
    heartCount: 0,
    hearted: false,
  };

  it('returns the validated post list', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [post] } });
    await expect(fetchMemberPosts('sess', accountId)).resolves.toEqual([post]);
    expect(fetchMock).toHaveBeenCalledWith(
      `/forum/members/${encodeURIComponent(accountId)}/posts`,
      { headers: { Authorization: 'Bearer sess' } },
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(fetchMemberPosts('sess', accountId)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMemberPosts('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(fetchMemberPosts('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(fetchMemberPosts('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('drops an empty About me note and keeps the other posts', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [post, { ...emptyForumNote, accountId }] },
    });
    await expect(fetchMemberPosts('sess', accountId)).resolves.toEqual([post]);
    expect(warn).toHaveBeenCalledWith('Skipped 1 forum note(s) that failed the note schema');
  });

  it('returns an empty list when every post fails validation', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({ ok: true, status: 200, body: { messages: [emptyForumNote] } });
    await expect(fetchMemberPosts('sess', accountId)).resolves.toEqual([]);
  });

  it('throws visitor copy when the envelope fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: null } });
    await expect(fetchMemberPosts('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchMemberShops', () => {
  const accountId = '22222222-2222-4222-8222-222222222222';
  const shop = {
    id: 'shop-1',
    accountId,
    name: 'Carol',
    text: 'A shop from Carol.',
    createdAt: '2026-08-02T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    photoCount: 0,
    hasVideo: false,
    videoContentType: null,
    role: 'verified' as const,
    replyCount: 0,
    heartCount: 0,
    hearted: false,
  };

  it('returns the validated shop list', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [shop] } });
    await expect(fetchMemberShops('sess', accountId)).resolves.toEqual([shop]);
    expect(fetchMock).toHaveBeenCalledWith(
      `/forum/members/${encodeURIComponent(accountId)}/shops`,
      { headers: { Authorization: 'Bearer sess' } },
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(fetchMemberShops('sess', accountId)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMemberShops('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchMemberCredits', () => {
  const accountId = '22222222-2222-4222-8222-222222222222';
  const credit = {
    id: 'credit-1',
    accountId,
    name: 'Carol',
    text: 'A credit from Carol.',
    createdAt: '2026-08-02T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    photoCount: 0,
    hasVideo: false,
    videoContentType: null,
    role: 'verified' as const,
    replyCount: 0,
    heartCount: 0,
    hearted: false,
  };

  it('returns the validated credit list', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [credit] } });
    await expect(fetchMemberCredits('sess', accountId)).resolves.toEqual([credit]);
    expect(fetchMock).toHaveBeenCalledWith(
      `/forum/members/${encodeURIComponent(accountId)}/credits`,
      { headers: { Authorization: 'Bearer sess' } },
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(fetchMemberCredits('sess', accountId)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMemberCredits('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchMemberReplies', () => {
  const accountId = '22222222-2222-4222-8222-222222222222';
  const reply = {
    id: 'reply-1',
    accountId,
    parentId: 'parent-1',
    name: 'Carol',
    text: 'A reply from Carol.',
    createdAt: '2026-08-03T10:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    photoCount: 0,
    hasVideo: false,
    videoContentType: null,
    role: 'verified' as const,
    replyCount: 0,
    heartCount: 0,
    hearted: false,
  };

  it('returns the validated reply list', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [reply] } });
    await expect(fetchMemberReplies('sess', accountId)).resolves.toEqual([reply]);
    expect(fetchMock).toHaveBeenCalledWith(
      `/forum/members/${encodeURIComponent(accountId)}/replies`,
      { headers: { Authorization: 'Bearer sess' } },
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(fetchMemberReplies('sess', accountId)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMemberReplies('sess', accountId)).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('drops a reply that fails validation and keeps the other replies', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [{ ...reply, text: '' }, reply] },
    });
    await expect(fetchMemberReplies('sess', accountId)).resolves.toEqual([reply]);
    stubFetch({ ok: true, status: 200, body: { messages: [{ ...reply, text: '' }] } });
    await expect(fetchMemberReplies('sess', accountId)).resolves.toEqual([]);
  });
});

describe('putAboutMe', () => {
  it('puts the About me text and returns the validated account', async () => {
    const updated = { ...account, aboutMe: 'Hello from Ada.' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(putAboutMe('sess', 'Hello from Ada.')).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith(`/me/about`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello from Ada.' }),
    });
  });

  it('includes photo:null when the third argument is null', async () => {
    const updated = { ...account, aboutMe: 'Hello' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(putAboutMe('sess', 'Hello', null)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith(`/me/about`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello', photo: null }),
    });
  });

  it('includes the photo object when the third argument is a payload', async () => {
    const updated = { ...account, aboutMe: 'Hello', aboutMeHasPhoto: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });
    const photo = { contentType: 'image/jpeg', data: 'abc' };

    await expect(putAboutMe('sess', 'Hello', photo)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith(`/me/about`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello', photo }),
    });
  });

  it('sends takenAt when the about-me photo has a capture time', async () => {
    const updated = { ...account, aboutMe: 'Hello', aboutMeHasPhoto: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });
    const photo = {
      contentType: 'image/jpeg',
      data: 'abc',
      takenAt: '2026-09-22T11:40:00+08:00',
    };

    await expect(putAboutMe('sess', 'Hello', photo)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith(`/me/about`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello', photo }),
    });
  });

  it('omits a blank about-me capture time', async () => {
    const updated = { ...account, aboutMe: 'Hello', aboutMeHasPhoto: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(
      putAboutMe('sess', 'Hello', { contentType: 'image/jpeg', data: 'abc', takenAt: '' }),
    ).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith(`/me/about`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Hello',
        photo: { contentType: 'image/jpeg', data: 'abc' },
      }),
    });
  });

  it('throws MissingRequirementsError on 409 missing_requirements', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name'] },
    });
    await expect(putAboutMe('sess', 'Hello')).rejects.toBeInstanceOf(MissingRequirementsError);
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(putAboutMe('sess', 'Hello')).rejects.toThrow('Could not save. Please try again.');
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(putAboutMe('sess', 'Hello')).rejects.toThrow('Could not save. Please try again.');
  });

  it('throws on a non-409 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(putAboutMe('sess', 'Hello')).rejects.toThrow('Could not save. Please try again.');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(putAboutMe('sess', 'Hello')).rejects.toThrow();
  });

  it('throws the about-me length sentence on 400', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'About me must be at most 8000 characters' },
    });
    await expect(putAboutMe('sess', 'Hello')).rejects.toThrow(
      'About me must be at most 8000 characters',
    );
  });

  it('falls back when a 400 body has no error string', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(putAboutMe('sess', 'Hello')).rejects.toThrow('Could not save. Please try again.');
  });
});

describe('setName', () => {
  it('posts the name and returns the validated account', async () => {
    const named = { ...account, name: 'Ada' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: named });

    await expect(setName('sess', 'Ada')).resolves.toEqual(named);
    expect(fetchMock).toHaveBeenCalledWith(`/me/name`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Ada' }),
    });
  });

  it('throws the api error message on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Name must be 1–80 characters' } });
    await expect(setName('sess', '')).rejects.toThrow('Name must be 1–80 characters');
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setName('sess', 'x')).rejects.toThrow('Could not save your name');
  });

  it('falls back when a 400 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(setName('sess', 'x')).rejects.toThrow('Could not save your name');
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setName('sess', 'x')).rejects.toThrow('Could not save your name');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(setName('sess', 'x')).rejects.toThrow();
  });

  it('rewrites Lightning Address jargon to address', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Lightning Address is taken' } });
    await expect(setName('sess', 'x')).rejects.toThrow('address is taken');
  });

  it('rewrites login, payment, and Bitcoin jargon', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'LNURL-auth, LNURL auth, and LNURL failed for this Lightning invoice' },
    });
    await expect(setName('sess', 'x')).rejects.toThrow(
      'login, login, and login failed for this Bitcoin payment',
    );
  });

  it('rewrites an upstream-unreachable error', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Upstream api unreachable' } });
    await expect(setName('sess', 'x')).rejects.toThrow('Something went wrong. Please try again.');
  });
});

describe('setUsername', () => {
  it('posts the username and returns the validated account', async () => {
    const named = { ...account, username: 'ada' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: named });

    await expect(setUsername('sess', 'ada')).resolves.toEqual(named);
    expect(fetchMock).toHaveBeenCalledWith(`/me/username`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'ada' }),
    });
  });

  it('throws the taken sentence on 409 when the body is that sentence', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'Username is already in use' } });
    await expect(setUsername('sess', 'ada')).rejects.toThrow('Username is already in use');
  });

  it('throws username-taken on 409 without that sentence', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(setUsername('sess', 'ada')).rejects.toThrow('username-taken');
  });

  it('throws username-invalid on 400', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setUsername('sess', 'Ada Lovelace')).rejects.toThrow('username-invalid');
  });

  it('throws the format sentence on 400 when the body is that sentence', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: {
        error: 'Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot',
      },
    });
    await expect(setUsername('sess', 'ada')).rejects.toThrow(
      'Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot',
    );
  });

  it('throws other 400 text unchanged', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'nope' } });
    await expect(setUsername('sess', 'ada')).rejects.toThrow('nope');
  });

  it('throws username-request on other failures', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setUsername('sess', 'ada')).rejects.toThrow('username-request');
  });
});

describe('putWallet', () => {
  const key = `02${'a'.repeat(64)}`;

  it('puts the key and returns the validated account', async () => {
    const claimed = { ...account, sparkPubkey: key, sparkWalletVerified: false };
    const fetchMock = stubFetch({ ok: true, status: 200, body: claimed });
    await expect(putWallet('sess', key)).resolves.toEqual(claimed);
    expect(fetchMock).toHaveBeenCalledWith('/me/wallet', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ sparkPubkey: key }),
    });
  });

  it('throws wallet-verified on 409', async () => {
    stubFetch({ ok: false, status: 409, body: {} });
    await expect(putWallet('sess', key)).rejects.toThrow('wallet-verified');
  });

  it('throws wallet-unavailable on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(putWallet('sess', key)).rejects.toThrow('wallet-unavailable');
  });

  it('throws wallet-request on other failures and invalid bodies', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(putWallet('sess', key)).rejects.toThrow('wallet-request');
    stubFetch({ ok: true, status: 200, body: { id: 'x' } });
    await expect(putWallet('sess', key)).rejects.toThrow('wallet-request');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('bad json')),
      }),
    );
    await expect(putWallet('sess', key)).rejects.toThrow('wallet-request');
  });
});

describe('setLocation', () => {
  it('posts the location and returns the validated account', async () => {
    const located = { ...account, location: 'Zug' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: located });

    await expect(setLocation('sess', 'Zug')).resolves.toEqual(located);
    expect(fetchMock).toHaveBeenCalledWith(`/me/location`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ location: 'Zug' }),
    });
  });

  it('throws the api error message on a 400', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'Location must be at most 80 characters' },
    });
    await expect(setLocation('sess', 'x'.repeat(81))).rejects.toThrow(
      'Location must be at most 80 characters',
    );
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setLocation('sess', 'x')).rejects.toThrow('Could not save your location');
  });

  it('falls back when a 400 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(setLocation('sess', 'x')).rejects.toThrow('Could not save your location');
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setLocation('sess', 'x')).rejects.toThrow('Could not save your location');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(setLocation('sess', 'x')).rejects.toThrow();
  });
});

describe('markWalletIntroSeen', () => {
  it('posts and returns the validated account', async () => {
    const seen = { ...account, walletIntroSeen: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: seen });

    await expect(markWalletIntroSeen('sess')).resolves.toEqual(seen);
    expect(fetchMock).toHaveBeenCalledWith(`/me/wallet-intro-seen`, {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(markWalletIntroSeen('sess')).rejects.toThrow('Could not save the wallet tour');
  });
});

describe('dismissForumLaws', () => {
  it('posts and returns the validated account', async () => {
    const dismissed = { ...account, forumLawsDismissed: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: dismissed });

    await expect(dismissForumLaws('sess')).resolves.toEqual(dismissed);
    expect(fetchMock).toHaveBeenCalledWith(`/me/forum-laws-dismissed`, {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(dismissForumLaws('sess')).rejects.toThrow(
      'Could not dismiss the living-room hint',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(dismissForumLaws('sess')).rejects.toThrow();
  });
});

describe('postNotificationLevel', () => {
  it('posts the level and returns the validated account', async () => {
    const updated = { ...account, notificationLevel: 'active' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(postNotificationLevel('sess', 'active')).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/notification-level', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ level: 'active' }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postNotificationLevel('sess', 'active')).rejects.toThrow(
      'Could not save notification level.',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(postNotificationLevel('sess', 'active')).rejects.toThrow();
  });
});

describe('postHeartNotifications', () => {
  it('posts enabled and returns the validated account', async () => {
    const updated = { ...account, notifyHearts: false };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(postHeartNotifications('sess', false)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/heart-notifications', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: false }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postHeartNotifications('sess', true)).rejects.toThrow(
      'Could not save the heart setting.',
    );
  });
});

describe('setAmountUnit', () => {
  it('posts the unit and returns the validated account', async () => {
    const updated = { ...account, amountUnit: 'fiat' as const };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(setAmountUnit('sess', 'fiat')).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/amount-unit', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ unit: 'fiat' }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setAmountUnit('sess', 'btc')).rejects.toThrow('Could not save amount unit.');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(setAmountUnit('sess', 'btc')).rejects.toThrow();
  });
});

describe('setHeartSats', () => {
  it('posts the whole sats and returns the validated account', async () => {
    const updated = { ...account, heartSats: 21 };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(setHeartSats('sess', 21)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/heart-sats', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sats: 21 }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setHeartSats('sess', 21)).rejects.toThrow('Could not save the heart amount.');
  });
});

describe('setAccountLocale', () => {
  it('posts the locale and onlyIfUnset flag and returns the validated account', async () => {
    const updated = { ...account, locale: 'de' as const };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(setAccountLocale('sess', 'de', true)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/locale', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ locale: 'de', onlyIfUnset: true }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setAccountLocale('sess', 'en', false)).rejects.toThrow('Could not save language.');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(setAccountLocale('sess', 'en', false)).rejects.toThrow();
  });
});

describe('setAccountFiat', () => {
  it('posts the fiat and onlyIfUnset flag and returns the validated account', async () => {
    const updated = { ...account, fiat: 'EUR' as const };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });

    await expect(setAccountFiat('sess', 'EUR', true)).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/fiat', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fiat: 'EUR', onlyIfUnset: true }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setAccountFiat('sess', 'CHF', false)).rejects.toThrow('Could not save currency.');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(setAccountFiat('sess', 'CHF', false)).rejects.toThrow();
  });
});

describe('agreeToRules', () => {
  it('posts agreement and returns the validated account', async () => {
    const agreed = { ...account, rulesAgreedAt: 1_700_000_001 };
    const fetchMock = stubFetch({ ok: true, status: 200, body: agreed });

    await expect(agreeToRules('sess')).resolves.toEqual(agreed);
    expect(fetchMock).toHaveBeenCalledWith(`/me/rules-agreement`, {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(agreeToRules('sess')).rejects.toThrow('Could not save your agreement');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(agreeToRules('sess')).rejects.toThrow();
  });
});

describe('fetchGiftDay', () => {
  const day = {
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
  };

  it('returns the validated payload', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: day });
    await expect(fetchGiftDay('2026-06-01')).resolves.toEqual(day);
    expect(fetchMock).toHaveBeenCalledWith('/gifts?day=2026-06-01');
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Gift stats are unavailable' } });
    await expect(fetchGiftDay('2026-06-01')).rejects.toThrow(
      'Could not load donation stats. Please try again.',
    );
  });
});

describe('fetchGiftStats', () => {
  const stats = {
    totalSats: 10,
    totalBtc: '0.00000010',
    totalUsd: '0.01',
    totalChf: '0.01',
    totalEur: '0.01',
    totalPhp: '0.50',
    giftCount: 1,
    recipientCount: 1,
    firstPaidAt: '2026-06-01T00:00:00.000Z',
    lastPaidAt: '2026-06-01T00:00:00.000Z',
    spendOverTime: [
      {
        day: '2026-06-01',
        giftCount: 1,
        sats: 10,
        cumulativeSats: 10,
        btc: '0.00000010',
        cumulativeBtc: '0.00000010',
        usd: '0.01',
        cumulativeUsd: '0.01',
        chf: '0.01',
        eur: '0.01',
        php: '0.50',
        cumulativeChf: '0.01',
        cumulativeEur: '0.01',
        cumulativePhp: '0.50',
      },
    ],
    byMonth: [
      {
        month: '2026-06',
        giftCount: 1,
        sats: 10,
        btc: '0.00000010',
        usd: '0.01',
        chf: '0.01',
        eur: '0.01',
        php: '0.50',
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
  };

  it('returns the validated payload', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: stats });
    await expect(fetchGiftStats()).resolves.toEqual(stats);
    expect(fetchMock).toHaveBeenCalledWith('/gifts/stats');
  });

  it('accepts a payload that still includes byRecipient', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: {
        ...stats,
        byRecipient: [
          {
            recipient: 'alice',
            giftCount: 1,
            sats: 10,
            btc: '0.00000010',
            usd: '0.01',
            chf: null,
            eur: null,
            php: null,
          },
        ],
      },
    });
    await expect(fetchGiftStats()).resolves.toEqual(stats);
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Gift stats are unavailable' } });
    await expect(fetchGiftStats()).rejects.toThrow(
      'Could not load donation stats. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchGiftStats()).rejects.toThrow(
      'Could not load donation stats. Please try again.',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { giftCount: 1 } });
    await expect(fetchGiftStats()).rejects.toThrow(
      'Could not load donation stats. Please try again.',
    );
  });
});

describe('fetchFxSpot', () => {
  const spot = {
    asOf: '2026-10-07T12:00:00.000Z',
    source: 'exchange',
    rates: { USD: '62345.12', CHF: '55000' },
  };

  it('returns the prices without an Authorization header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: spot });
    await expect(fetchFxSpot()).resolves.toEqual(spot);
    expect(fetchMock).toHaveBeenCalledWith('/fx/spot');
  });

  it('accepts the answer without a quote', async () => {
    const none = { asOf: null, source: null, rates: {} };
    stubFetch({ ok: true, status: 200, body: none });
    await expect(fetchFxSpot()).resolves.toEqual(none);
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'down' } });
    await expect(fetchFxSpot()).rejects.toThrow(
      'Could not load the exchange rate. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchFxSpot()).rejects.toThrow(
      'Could not load the exchange rate. Please try again.',
    );
  });

  it('throws when a price is not a decimal number', async () => {
    stubFetch({ ok: true, status: 200, body: { ...spot, rates: { USD: '-1' } } });
    await expect(fetchFxSpot()).rejects.toThrow(
      'Could not load the exchange rate. Please try again.',
    );
  });
});

describe('fetchShopActivity', () => {
  function thirtyDays(): { day: string; shopCount: number }[] {
    const start = Date.parse('2026-08-22T00:00:00.000Z');
    return Array.from({ length: 30 }, (_, i) => ({
      day: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      shopCount: i,
    }));
  }

  it('returns the days array without an Authorization header', async () => {
    const days = thirtyDays();
    const fetchMock = stubFetch({ ok: true, status: 200, body: { days } });
    await expect(fetchShopActivity()).resolves.toEqual(days);
    expect(fetchMock).toHaveBeenCalledWith('/shops/activity');
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Shop activity is unavailable' } });
    await expect(fetchShopActivity()).rejects.toThrow(
      'Could not load shop activity. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchShopActivity()).rejects.toThrow(
      'Could not load shop activity. Please try again.',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { days: [] } });
    await expect(fetchShopActivity()).rejects.toThrow(
      'Could not load shop activity. Please try again.',
    );
  });
});

describe('fetchGrantPlaces', () => {
  const places = {
    round: 1,
    startsAt: '2026-10-16T00:00:00.000Z',
    places: 10,
    admitted: 3,
    placesLeft: 7,
    nextGoalShops: 20,
  };

  it('returns the places without an Authorization header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: places });
    await expect(fetchGrantPlaces()).resolves.toEqual(places);
    expect(fetchMock).toHaveBeenCalledWith('/funding/places');
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Funding is unavailable' } });
    await expect(fetchGrantPlaces()).rejects.toThrow(
      'Could not load the grant places. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { ...places, placesLeft: -1 } });
    await expect(fetchGrantPlaces()).rejects.toThrow(
      'Could not load the grant places. Please try again.',
    );
  });
});

describe('fetchListedShops', () => {
  const shop = {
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
  };

  it('maps a missing nextCursor to null without Authorization', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { shops: [shop] } });
    await expect(fetchListedShops()).resolves.toEqual({ shops: [shop], nextCursor: null });
    expect(fetchMock).toHaveBeenCalledWith('/shops/list?limit=20');
  });

  it('sends the cursor and keeps nextCursor', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { shops: [shop], nextCursor: 'c2' },
    });
    await expect(fetchListedShops('c2')).resolves.toEqual({ shops: [shop], nextCursor: 'c2' });
    expect(fetchMock).toHaveBeenCalledWith('/shops/list?limit=20&cursor=c2');
  });

  it('accepts a shop with no pin and a pin with no address', async () => {
    const unpinned = { ...shop, place: null };
    const unlabeled = { ...shop, place: { ...shop.place, address: null } };
    stubFetch({ ok: true, status: 200, body: { shops: [unpinned, unlabeled] } });
    await expect(fetchListedShops()).resolves.toEqual({
      shops: [unpinned, unlabeled],
      nextCursor: null,
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Shops are unavailable' } });
    await expect(fetchListedShops()).rejects.toThrow('Could not load shops. Please try again.');
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { shops: [], nextCursor: null } });
    await expect(fetchListedShops()).rejects.toThrow('Could not load shops. Please try again.');
    stubFetch({
      ok: true,
      status: 200,
      body: {
        shops: [
          {
            npub: 'not-an-npub',
            name: 'Cafe Luna',
            place: { lat: 1, lng: 2, label: 'Cafe Luna' },
          },
        ],
      },
    });
    await expect(fetchListedShops()).rejects.toThrow('Could not load shops. Please try again.');
  });
});

describe('fetchGrantContinuation', () => {
  function sevenDays(): { day: string; shopCount: number }[] {
    const start = Date.parse('2026-03-09T00:00:00.000Z');
    return Array.from({ length: 7 }, (_, i) => ({
      day: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      shopCount: i,
    }));
  }

  it('returns the series with an Authorization header', async () => {
    const days = sevenDays();
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { days, qualifyingShops: 2 },
    });
    await expect(fetchGrantContinuation('sess-1')).resolves.toEqual({
      days,
      qualifyingShops: 2,
    });
    expect(fetchMock).toHaveBeenCalledWith('/funding/goal', {
      headers: { Authorization: 'Bearer sess-1' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Funding goal is unavailable' } });
    await expect(fetchGrantContinuation('sess-1')).rejects.toThrow(
      'Could not load the shop goal. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchGrantContinuation('sess-1')).rejects.toThrow(
      'Could not load the shop goal. Please try again.',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { days: [], qualifyingShops: 0 } });
    await expect(fetchGrantContinuation('sess-1')).rejects.toThrow(
      'Could not load the shop goal. Please try again.',
    );
  });

  it('throws when a day is repeated', async () => {
    const days = sevenDays();
    days[3] = { day: days[2]!.day, shopCount: 1 };
    stubFetch({ ok: true, status: 200, body: { days, qualifyingShops: 0 } });
    await expect(fetchGrantContinuation('sess-1')).rejects.toThrow(
      'Could not load the shop goal. Please try again.',
    );
  });

  it('throws when the days are not contiguous', async () => {
    const days = sevenDays();
    days[4] = { day: '2026-04-01', shopCount: 0 };
    stubFetch({ ok: true, status: 200, body: { days, qualifyingShops: 0 } });
    await expect(fetchGrantContinuation('sess-1')).rejects.toThrow(
      'Could not load the shop goal. Please try again.',
    );
  });
});

describe('fetchPostStats', () => {
  const stats = {
    postCount: 3,
    postsOverTime: [
      { day: '2026-08-01', postCount: 2 },
      { day: '2026-08-02', postCount: 1 },
    ],
  };

  it('returns the validated series', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: stats });
    await expect(fetchPostStats()).resolves.toEqual(stats);
    expect(fetchMock).toHaveBeenCalledWith('/messages/stats');
  });

  it('throws visitor copy on a non-ok response, a failed fetch, and a bad body', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Post stats are unavailable' } });
    await expect(fetchPostStats()).rejects.toThrow('Could not load post stats. Please try again.');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchPostStats()).rejects.toThrow('Could not load post stats. Please try again.');
    stubFetch({ ok: true, status: 200, body: { postCount: -1 } });
    await expect(fetchPostStats()).rejects.toThrow('Could not load post stats. Please try again.');
  });
});

describe('fetchWalletStats', () => {
  const stats = {
    walletCount: 61,
    fundedWalletCount: 32,
    totalSats: 89096,
    totalBtc: '0.00089096',
    asOf: '2026-11-10T06:21:04.985Z',
    balanceOverTime: [
      {
        day: '2026-11-09',
        totalSats: 80000,
        totalBtc: '0.00080000',
        walletCount: 55,
        fundedWalletCount: 30,
      },
    ],
  };

  it('returns the validated wallet series', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: stats });
    await expect(fetchWalletStats()).resolves.toEqual(stats);
    expect(fetchMock).toHaveBeenCalledWith('/wallets/stats');
  });

  it('throws visitor copy on a non-ok response, a failed fetch, and a bad body', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Wallet stats are unavailable' } });
    await expect(fetchWalletStats()).rejects.toThrow(
      'Could not load wallet stats. Please try again.',
    );
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchWalletStats()).rejects.toThrow(
      'Could not load wallet stats. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { ...stats, totalSats: -1 } });
    await expect(fetchWalletStats()).rejects.toThrow(
      'Could not load wallet stats. Please try again.',
    );
  });
});

describe('fetchWalletUsage', () => {
  const zero = { count: 0, sats: 0 };
  const usage = {
    releasedAt: '2026-11-09T11:17:00.000Z',
    asOf: null,
    totals: {
      paymentCount: 1,
      volumeSats: 10,
      feeSats: 0,
      medianSats: 10,
      averageSats: 2.5,
      activeWalletCount: 1,
      sendingWalletCount: 1,
      topFiveSenderShare: 0,
      heartCount: 0,
      paidShopChargeCount: 0,
    },
    days: [
      {
        day: '2026-11-09',
        purposes: {
          deposit: { count: 1, sats: 10 },
          withdrawal: zero,
          shop_purchase: zero,
          forum_gift: zero,
          transfer: zero,
          fund_deposit: zero,
          fund_payout: zero,
          other: zero,
        },
        activeWalletCount: 1,
        sendingWalletCount: 1,
        receivingWalletCount: 0,
      },
    ],
    flows: [],
    amountBuckets: [],
    hours: Array.from({ length: 24 }, (_, hourUtc) => ({ hourUtc, count: 0 })),
    forum: [],
    shopCharges: [],
  };

  it('returns the validated usage payload', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: usage });
    await expect(fetchWalletUsage()).resolves.toEqual(usage);
    expect(fetchMock).toHaveBeenCalledWith('/wallets/usage');
  });

  it('throws visitor copy on a non-ok response, a failed fetch, and a bad body', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'down' } });
    await expect(fetchWalletUsage()).rejects.toThrow(
      'Could not load wallet usage. Please try again.',
    );
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchWalletUsage()).rejects.toThrow(
      'Could not load wallet usage. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { releasedAt: '2026-11-09' } });
    await expect(fetchWalletUsage()).rejects.toThrow(
      'Could not load wallet usage. Please try again.',
    );
  });
});

const EMPTY_FX = {
  quote: 'BTC-USD' as const,
  dayBasis: 'utc' as const,
  source: 'coinbase-exchange-daily-close' as const,
  quotes: [{ code: 'USD' as const, pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' }],
};
const EMPTY_ACTIVITY = {
  donatedSats: 0,
  receivedSats: 0,
  donatedOverTime: [],
  receivedOverTime: [],
  fx: EMPTY_FX,
};

describe('fetchAccountActivity', () => {
  it('returns the validated payload and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: EMPTY_ACTIVITY });
    await expect(fetchAccountActivity('tok')).resolves.toEqual(EMPTY_ACTIVITY);
    expect(fetchMock).toHaveBeenCalledWith('/me/activity', {
      headers: { Authorization: 'Bearer tok' },
    });
  });

  it('accepts activity fx without gift-stats quotes', async () => {
    const body = {
      donatedSats: 0,
      receivedSats: 21,
      donatedOverTime: [],
      receivedOverTime: [],
      fx: {
        quote: 'BTC-USD',
        dayBasis: 'utc',
        source: 'coinbase-exchange-daily-close',
      },
    };
    stubFetch({ ok: true, status: 200, body });
    await expect(fetchAccountActivity('tok')).resolves.toEqual(body);
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchAccountActivity('tok')).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchAccountActivity('tok')).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchAccountActivity('tok')).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { donatedSats: 0 } });
    await expect(fetchAccountActivity('tok')).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });
});

describe('fetchMemberActivity', () => {
  const memberId = '22222222-2222-4222-8222-222222222222';

  it('returns the validated payload and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: EMPTY_ACTIVITY });
    await expect(fetchMemberActivity('sess', memberId)).resolves.toEqual(EMPTY_ACTIVITY);
    expect(fetchMock).toHaveBeenCalledWith(`/forum/members/${memberId}/activity`, {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchMemberActivity('sess', memberId)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchMemberActivity('sess', memberId)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(fetchMemberActivity('sess', memberId)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(fetchMemberActivity('sess', memberId)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(fetchMemberActivity('sess', memberId)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { donatedSats: 0 } });
    await expect(fetchMemberActivity('sess', memberId)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });
});

describe('fetchViewActivity', () => {
  const viewKey = 'a'.repeat(64);

  it('returns the validated payload and hits the same-origin proxy path', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: EMPTY_ACTIVITY });
    await expect(fetchViewActivity(viewKey)).resolves.toEqual(EMPTY_ACTIVITY);
    expect(fetchMock).toHaveBeenCalledWith(`/view-key/${encodeURIComponent(viewKey)}/activity`);
  });

  it('throws visitor copy on 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchViewActivity(viewKey)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchViewActivity(viewKey)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchViewActivity(viewKey)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { donatedSats: 0 } });
    await expect(fetchViewActivity(viewKey)).rejects.toThrow(
      'Could not load gift stats. Please try again.',
    );
  });
});

describe('fetchViewForumList', () => {
  const viewKey = 'b'.repeat(64);
  const post = {
    id: 'post-1',
    accountId: '22222222-2222-4222-8222-222222222222',
    name: 'Carol',
    text: 'A post from Carol.',
    createdAt: '2026-08-02T10:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
    photoCount: 0,
    hasVideo: false,
    videoContentType: null,
    role: 'verified' as const,
    replyCount: 0,
    heartCount: 0,
    hearted: false,
  };

  it('returns the validated list from the view-key proxy', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [post] } });
    await expect(fetchViewForumList(viewKey, 'posts')).resolves.toEqual([post]);
    expect(fetchMock).toHaveBeenCalledWith(`/view-key/${encodeURIComponent(viewKey)}/posts`);
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchViewForumList(viewKey, 'replies')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchViewForumList(viewKey, 'shops')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchViewForumList(viewKey, 'credits')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

const forumMessage = {
  id: 'm1',
  name: 'Ada',
  text: 'Hello from Ada',
  createdAt: '2026-08-28T12:00:00.000Z',
  sats: 0,
  payable: false,
  hasPhoto: false,
  photoCount: 0,
  hasVideo: false,
  videoContentType: null,
  role: 'basis' as const,
  replyCount: 0,
  heartCount: 0,
  hearted: false,
};

/** An empty About me note: no text, no media, no sats. */
const emptyForumNote = { ...forumMessage, id: 'm-empty', text: '' };

describe('fetchPlaces', () => {
  const placeRow = {
    id: 'msg_1',
    name: 'Ada',
    createdAt: '2026-08-28T12:00:00.000Z',
    lat: 1.2,
    lng: 3.4,
    label: 'Harbor',
  };

  it('returns the places array on 200', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { places: [placeRow] },
    });
    await expect(fetchPlaces('tok')).resolves.toEqual([{ ...placeRow, shopNpub: null }]);
  });

  it('keeps a shop flag on a pin', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { places: [{ ...placeRow, shop: true }] },
    });
    await expect(fetchPlaces('tok')).resolves.toEqual([
      { ...placeRow, shop: true, shopNpub: null },
    ]);
  });

  it('rejects on status 500', async () => {
    stubFetch({
      ok: false,
      status: 500,
      body: { error: 'fail' },
    });
    await expect(fetchPlaces('tok')).rejects.toThrow('Could not load places. Please try again.');
  });

  it('rejects on invalid JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('bad json')),
      } as unknown as Response),
    );
    await expect(fetchPlaces('tok')).rejects.toThrow('Could not load places. Please try again.');
  });

  it('rejects when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(fetchPlaces('tok')).rejects.toThrow('Could not load places. Please try again.');
    vi.unstubAllGlobals();
  });
});

describe('fetchPublicShops', () => {
  const shop = {
    id: 'm-shop-1',
    name: 'Sample',
    description: 'Coffee',
    lat: 47.37,
    lng: 8.54,
    street: 'Bahnhofstrasse',
    houseNumber: '1',
    postalCode: '8001',
    city: 'Zürich',
    country: 'Switzerland',
    countryCode: 'CH',
    shopNpub: `npub1${'q'.repeat(58)}`,
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches the same-origin public list without credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ shops: [shop, { ...shop, id: 'm-2', photoUrl: 'x' }] }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPublicShops()).resolves.toEqual([
      shop,
      { ...shop, id: 'm-2', photoUrl: 'x' },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/shops/public', { credentials: 'omit' });
  });

  it('passes the abort signal on', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ shops: [] }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await expect(fetchPublicShops(controller.signal)).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/shops/public', {
      credentials: 'omit',
      signal: controller.signal,
    });
  });

  it('leaves out rows that do not match the contract', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { shops: [shop, { ...shop, id: 'm-bad', lat: 200 }, 'x', { ...shop, shopNpub: 'n' }] },
    });
    await expect(fetchPublicShops()).resolves.toEqual([shop]);
  });

  it('keeps a shop whose photo URL is null or empty, without a photo', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: {
        shops: [
          { ...shop, photoUrl: null },
          { ...shop, id: 'm-2', photoUrl: '' },
        ],
      },
    });
    const shops = await fetchPublicShops();
    expect(shops.map((row) => [row.id, row.photoUrl])).toEqual([
      [shop.id, undefined],
      ['m-2', undefined],
    ]);
  });

  it('rejects on status 503', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Messages are unavailable' } });
    await expect(fetchPublicShops()).rejects.toThrow('Could not load places. Please try again.');
  });

  it('rejects a body without a shops array', async () => {
    stubFetch({ ok: true, status: 200, body: { places: [] } });
    await expect(fetchPublicShops()).rejects.toThrow('Could not load places. Please try again.');
  });

  it('rejects when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(fetchPublicShops()).rejects.toThrow('Could not load places. Please try again.');
  });

  it('rethrows the abort of the caller unchanged', async () => {
    const controller = new AbortController();
    const abort = new DOMException('aborted', 'AbortError');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        controller.abort();
        return Promise.reject(abort);
      }),
    );
    await expect(fetchPublicShops(controller.signal)).rejects.toBe(abort);
  });
});

describe('fetchPublicForumMessages', () => {
  it('loads the active page without an Authorization header', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage], nextCursor: 'next' },
    });
    await expect(fetchPublicForumMessages({ cursor: 'cur' })).resolves.toMatchObject({
      nextCursor: 'next',
    });
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain('mode=active');
    expect(url).toContain('limit=20');
    expect(url).toContain('cursor=cur');
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.headers).toBeUndefined();
    await fetchPublicForumMessages({ cursor: '' });
    await fetchPublicForumMessages({ cursor: null });
    stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await expect(fetchPublicForumMessages()).resolves.toEqual({
      messages: [],
      nextCursor: null,
    });
  });

  it('throws PublicForumUnauthorizedError on 401 and a load error otherwise', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchPublicForumMessages()).rejects.toBeInstanceOf(PublicForumUnauthorizedError);
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchPublicForumMessages()).rejects.toThrow('Could not load messages');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(fetchPublicForumMessages()).rejects.toThrow('Could not load messages');
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchPublicForumMessages()).rejects.toThrow('Could not load messages');
  });

  it('drops a row that fails validation and keeps the other rows and the cursor', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [emptyForumNote, forumMessage], nextCursor: 'next' },
    });
    await expect(fetchPublicForumMessages()).resolves.toEqual({
      messages: [forumMessage],
      nextCursor: 'next',
    });
    stubFetch({ ok: true, status: 200, body: { messages: [emptyForumNote] } });
    await expect(fetchPublicForumMessages()).resolves.toEqual({
      messages: [],
      nextCursor: null,
    });
  });
});

describe('fetchMessages', () => {
  it('returns the validated page with a null cursor and sends the default limit', async () => {
    const forumMessageWithoutRole = {
      id: forumMessage.id,
      name: forumMessage.name,
      text: forumMessage.text,
      createdAt: forumMessage.createdAt,
      sats: forumMessage.sats,
      payable: forumMessage.payable,
      hasPhoto: forumMessage.hasPhoto,
    };
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessageWithoutRole] },
    });
    await expect(fetchMessages('sess')).resolves.toEqual({
      messages: [
        {
          ...forumMessageWithoutRole,
          role: 'basis',
          hasVideo: false,
          videoContentType: null,
          replyCount: 0,
          heartCount: 0,
          hearted: false,
          photoCount: 0,
        },
      ],
      nextCursor: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages?limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('sends mode before the default limit', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchMessages('sess', { mode: 'active' });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages?mode=active&limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('sends mode, limit, and cursor in order', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchMessages('sess', { mode: 'all', limit: 20, cursor: 'abc' });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages?mode=all&limit=20&cursor=abc', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('sends hashtag after mode and before limit', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchMessages('sess', { mode: 'active', hashtag: '21GiftsShop' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/forum/messages?mode=active&hashtag=21GiftsShop&limit=20',
      { headers: { Authorization: 'Bearer sess' } },
    );
  });

  it('sends country after hashtag and before limit, and omits an empty one', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchMessages('sess', { mode: 'all', hashtag: '21GiftsShop', country: 'PH' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/forum/messages?mode=all&hashtag=21GiftsShop&country=PH&limit=20',
      { headers: { Authorization: 'Bearer sess' } },
    );
    await fetchMessages('sess', { mode: 'all', country: '' });
    expect(fetchMock).toHaveBeenLastCalledWith('/forum/messages?mode=all&limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('omits an empty hashtag', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchMessages('sess', { mode: 'active', hashtag: '' });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages?mode=active&limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it.each([null, ''])('omits an empty cursor (%s)', async (cursor) => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchMessages('sess', { mode: 'all', cursor });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages?mode=all&limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('returns the validated next cursor', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage], nextCursor: 'cur_2' },
    });
    await expect(fetchMessages('sess')).resolves.toEqual({
      messages: [forumMessage],
      nextCursor: 'cur_2',
    });
  });

  it('throws visitor copy when nextCursor is empty', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: [], nextCursor: '' } });
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name', 'rules'] },
    });
    await expect(fetchMessages('sess')).rejects.toBeInstanceOf(MissingRequirementsError);
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('drops a row that fails validation and keeps the other rows and the cursor', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, emptyForumNote, { id: 'm3' }], nextCursor: 'next' },
    });
    await expect(fetchMessages('sess', { mode: 'all' })).resolves.toEqual({
      messages: [forumMessage],
      nextCursor: 'next',
    });
    expect(warn).toHaveBeenCalledWith('Skipped 2 forum note(s) that failed the note schema');
  });

  it('returns an empty page with its cursor when every row fails validation', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [emptyForumNote], nextCursor: 'next' },
    });
    await expect(fetchMessages('sess', { mode: 'all' })).resolves.toEqual({
      messages: [],
      nextCursor: 'next',
    });
  });

  it('throws visitor copy when the envelope fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { messages: [], nextCursor: '' } });
    await expect(fetchMessages('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('listHiddenMessages', () => {
  const hidden = {
    id: 'h1',
    name: 'Bob',
    text: 'Hidden note',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    hasPhoto: false,
    hasVideo: false,
    videoContentType: null,
    parentId: null,
    deletedAt: '2026-08-29T15:00:00.000Z',
    deletedBy: { id: 'acc_mod', name: 'Ada', role: 'moderator' },
  };

  it('returns the validated hidden notes and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [hidden] } });
    await expect(listHiddenMessages('sess')).resolves.toEqual([hidden]);
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/hidden', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(listHiddenMessages('sess')).rejects.toThrow(
      'Could not load hidden notes. Please try again.',
    );
  });

  it('throws on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(listHiddenMessages('sess')).rejects.toThrow('Failed to list hidden notes: 401');
  });

  it('throws on 403', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(listHiddenMessages('sess')).rejects.toThrow('Failed to list hidden notes: 403');
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(listHiddenMessages('sess')).rejects.toThrow(
      'Could not load hidden notes. Please try again.',
    );
  });

  it('throws visitor copy when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(listHiddenMessages('sess')).rejects.toThrow(
      'Could not load hidden notes. Please try again.',
    );
  });

  it('accepts an empty author name and a null deleter id', async () => {
    const row = {
      ...hidden,
      name: '',
      deletedBy: { id: null, name: null, role: null },
    };
    stubFetch({ ok: true, status: 200, body: { messages: [row] } });
    await expect(listHiddenMessages('sess')).resolves.toEqual([row]);
  });
});

describe('fetchComposeTarget', () => {
  it('returns the platform fee note', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messageId: 'fee-note', sats: 0 },
    });
    await expect(fetchComposeTarget('sess')).resolves.toEqual({
      messageId: 'fee-note',
      sats: 0,
      firstPostFree: false,
    });
  });

  it('passes on a free first post only when the api says true', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messageId: 'fee-note', sats: 0, firstPostFree: true },
    });
    await expect(fetchComposeTarget('sess')).resolves.toEqual({
      messageId: 'fee-note',
      sats: 0,
      firstPostFree: true,
    });
    stubFetch({
      ok: true,
      status: 200,
      body: { messageId: 'fee-note', sats: 0, firstPostFree: 'yes' },
    });
    await expect(fetchComposeTarget('sess')).resolves.toMatchObject({ firstPostFree: false });
  });

  it('throws collapsed copy when the request fails', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Messages are unavailable' } });
    await expect(fetchComposeTarget('sess')).rejects.toThrow('Messages are unavailable');
  });

  it('throws when the error body is empty', async () => {
    stubFetch({ ok: false, status: 500, body: null });
    await expect(fetchComposeTarget('sess')).rejects.toThrow('Could not start the Bitcoin payment');
  });

  it('throws when the body is not a fee note', async () => {
    stubFetch({ ok: true, status: 200, body: { messageId: 1, sats: '0' } });
    await expect(fetchComposeTarget('sess')).rejects.toThrow('Could not start the Bitcoin payment');
  });

  it('throws when the success body is null', async () => {
    stubFetch({ ok: true, status: 200, body: null });
    await expect(fetchComposeTarget('sess')).rejects.toThrow('Could not start the Bitcoin payment');
  });
});

const LEDGER = {
  currency: 'BTC',
  fundedAt: '2026-09-26T12:00:00.000Z',
  closedAt: null,
  termDays: 1,
  daysDue: 1,
  daysPaid: 0,
  unassignedSats: 0,
  givers: [
    {
      accountId: '11111111-1111-4111-8111-111111111111',
      name: 'Bea',
      username: 'bea',
      givenSats: 21,
      givenAmount: null,
    },
  ],
  repayments: [
    {
      dayIndex: 0,
      dueOn: '2026-09-27',
      accountId: '11111111-1111-4111-8111-111111111111',
      name: 'Bea',
      username: 'bea',
      amount: null,
      sats: 21,
      paidSats: 0,
      paidAmount: null,
      status: 'due',
      via: 'lightning',
    },
  ],
  next: { dayIndex: 0, sats: 21, recipientAccountId: '11111111-1111-4111-8111-111111111111' },
};

describe('wallet answers', () => {
  /** A 400 whose body is read through `clone()`, like a fetch `Response`. */
  function answer(status: number, body: Promise<unknown>): Response {
    const fake = { status, json: () => body, clone: () => fake };
    return fake as unknown as Response;
  }

  it('names the wallet codes', () => {
    expect(WALLET_REQUIRED_CODE).toBe('wallet_required');
    expect(CANNOT_RECEIVE_CODE).toBe('cannot_receive');
  });

  it('builds typed errors with stable names and messages', () => {
    const required = new WalletRequiredError();
    expect(required).toBeInstanceOf(Error);
    expect(required.name).toBe('WalletRequiredError');
    expect(required.message).toBe('wallet_required');
    const cannot = new CannotReceiveError();
    expect(cannot).toBeInstanceOf(Error);
    expect(cannot.name).toBe('CannotReceiveError');
    expect(cannot.message).toBe('cannot_receive');
  });

  it('throws WalletRequiredError for a 400 with code wallet_required', async () => {
    await expect(
      throwIfWalletAnswer(answer(400, Promise.resolve({ error: 'x', code: 'wallet_required' }))),
    ).rejects.toBeInstanceOf(WalletRequiredError);
  });

  it('throws CannotReceiveError for a 400 with code cannot_receive', async () => {
    await expect(
      throwIfWalletAnswer(answer(400, Promise.resolve({ error: 'x', code: 'cannot_receive' }))),
    ).rejects.toBeInstanceOf(CannotReceiveError);
  });

  it('passes a 400 without a wallet code through, whatever its text', async () => {
    for (const body of [
      { error: 'Set up your wallet first' },
      { error: "The author's wallet cannot receive this Bitcoin payment", code: 'other' },
      'not an object',
      null,
    ]) {
      await expect(
        throwIfWalletAnswer(answer(400, Promise.resolve(body))),
      ).resolves.toBeUndefined();
    }
    await expect(
      throwIfWalletAnswer(answer(400, Promise.reject(new Error('not json')))),
    ).resolves.toBeUndefined();
  });

  it('decides by code only, so other statuses pass through even with a wallet code', async () => {
    for (const status of [200, 404, 409, 412, 422, 500]) {
      await expect(
        throwIfWalletAnswer(answer(status, Promise.resolve({ code: 'wallet_required' }))),
      ).resolves.toBeUndefined();
    }
  });
});

describe('getRepayment', () => {
  it('returns the public ledger and null when it is missing or unusable', async () => {
    stubFetch({ ok: true, status: 200, body: LEDGER });
    await expect(getRepayment('m1')).resolves.toEqual({
      ...LEDGER,
      givers: LEDGER.givers.map((giver) => ({ ...giver, canReceive: true })),
      repayments: LEDGER.repayments.map((row) => ({ ...row, dueSats: null })),
    });
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(getRepayment('m1')).resolves.toBeNull();
    stubFetch({ ok: true, status: 200, body: { currency: 'nope' } });
    await expect(getRepayment('m1')).resolves.toBeNull();
  });

  it('keeps explicit receiver availability and live due sats', async () => {
    const body = {
      ...LEDGER,
      givers: LEDGER.givers.map((giver) => ({ ...giver, canReceive: false })),
      repayments: LEDGER.repayments.map((row) => ({ ...row, sats: null, dueSats: 20 })),
    };
    stubFetch({ ok: true, status: 200, body });
    await expect(getRepayment('m1')).resolves.toEqual(body);
  });

  it('keeps the waiting lines and their count', async () => {
    const body = {
      ...LEDGER,
      waitingShares: 1,
      givers: LEDGER.givers.map((giver) => ({ ...giver, canReceive: false })),
      repayments: LEDGER.repayments.map((row) => ({ ...row, dueSats: 20, waiting: true })),
    };
    stubFetch({ ok: true, status: 200, body });
    await expect(getRepayment('m1')).resolves.toEqual(body);
  });
});

const MY_LOAN = {
  messageId: 'm1',
  text: 'Train ticket',
  createdAt: '2026-10-01T12:00:00.000Z',
  goalSats: 30_000,
  sats: 18_000,
  goalCurrency: 'BTC',
  goalAmount: '30000',
  goalAmountUsd: null,
  goalAmountChf: null,
  goalAmountEur: null,
  goalAmountPhp: null,
  amountUsd: null,
  amountChf: null,
  amountEur: null,
  amountPhp: null,
  termDays: 30,
  fundedAt: '2026-10-02T12:00:00.000Z',
  closedAt: null,
  maxSats: 19_000,
  maxAmount: null,
  daysDue: 12,
  daysPaid: 11,
  repaidSats: 11_000,
  totalSats: 30_000,
  due: {
    payableSats: 800,
    payablePeople: 2,
    waitingSats: 200,
    waitingPeople: 1,
    behindDays: 0,
    payableAmount: null,
    waitingAmount: null,
    lastPayment: false,
  },
  next: { dueOn: '2026-10-11', sats: 1_000, amount: null },
};

describe('getMyLoans', () => {
  it('returns a validated body with bearer and the same-origin path', async () => {
    const body = { sundayRest: false, loans: [MY_LOAN] };
    const fetchMock = stubFetch({ ok: true, status: 200, body });
    await expect(getMyLoans('sess')).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/me/loans', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('keeps the waiting share count and the lender waiting totals', async () => {
    const body = {
      sundayRest: false,
      loans: [{ ...MY_LOAN, due: { ...MY_LOAN.due, waitingShares: 2 } }],
      lenderWaiting: { shares: 3, loans: 2, sats: null },
    };
    stubFetch({ ok: true, status: 200, body });
    await expect(getMyLoans('sess')).resolves.toEqual(body);
    stubFetch({
      ok: true,
      status: 200,
      body: { ...body, lenderWaiting: { shares: -1, loans: 0, sats: 0 } },
    });
    await expect(getMyLoans('sess')).rejects.toThrow('Could not load your loans');
  });

  it('accepts the nullable priced sat fields of a fiat loan without a rate', async () => {
    const body = {
      sundayRest: false,
      loans: [
        {
          ...MY_LOAN,
          goalCurrency: 'PHP',
          goalAmount: '300.00',
          totalSats: null,
          maxSats: null,
          maxAmount: '180.00',
          due: {
            ...MY_LOAN.due,
            payableSats: null,
            payableAmount: '30.00',
            waitingSats: null,
            waitingAmount: '15.00',
          },
          next: { dueOn: '2026-10-11', sats: null, amount: '30.00' },
        },
      ],
    };
    stubFetch({ ok: true, status: 200, body });
    await expect(getMyLoans('sess')).resolves.toEqual(body);
  });

  it('uses one stable error for non-ok, invalid, and rejected reads', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(getMyLoans('sess')).rejects.toThrow('Could not load your loans');
    stubFetch({ ok: true, status: 200, body: { sundayRest: false, loans: [{}] } });
    await expect(getMyLoans('sess')).rejects.toThrow('Could not load your loans');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(getMyLoans('sess')).rejects.toThrow('Could not load your loans');
  });
});

describe('postRepaymentDue', () => {
  it('returns bills, defaults sparkInvoice, and encodes the note id', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: {
        bills: [
          {
            dayIndex: 3,
            recipientAccountId: 'acc_1',
            name: 'Bruno',
            username: 'bruno',
            amountSats: 500,
            amount: null,
            pr: 'lnbc500n1repay',
          },
        ],
        waiting: [
          {
            dayIndex: 3,
            recipientAccountId: 'acc_2',
            name: 'Diego',
            username: null,
            amountSats: 200,
            amount: null,
          },
        ],
      },
    });
    await expect(postRepaymentDue('sess', 'a/b')).resolves.toEqual({
      bills: [
        {
          dayIndex: 3,
          recipientAccountId: 'acc_1',
          name: 'Bruno',
          username: 'bruno',
          amountSats: 500,
          amount: null,
          pr: 'lnbc500n1repay',
          sparkInvoice: null,
        },
      ],
      waiting: [
        {
          dayIndex: 3,
          recipientAccountId: 'acc_2',
          name: 'Diego',
          username: null,
          amountSats: 200,
          amount: null,
        },
      ],
    });
    expect(fetchMock).toHaveBeenCalledWith('/messages/a%2Fb/repayment/due', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('surfaces user-facing 400, 404, and 429 errors and their fallback', async () => {
    for (const status of [400, 404, 429]) {
      stubFetch({ ok: false, status, body: { error: 'Lightning invoice failed' } });
      await expect(postRepaymentDue('sess', 'm1')).rejects.toThrow('Bitcoin payment failed');
    }
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(postRepaymentDue('sess', 'm1')).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws typed wallet and missing-requirements errors', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'wallet required', code: 'wallet_required' },
    });
    await expect(postRepaymentDue('sess', 'm1')).rejects.toBeInstanceOf(WalletRequiredError);
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(postRepaymentDue('sess', 'm1')).rejects.toBeInstanceOf(MissingRequirementsError);
  });

  it('uses generic payment copy for unusable 409 and other non-ok answers', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'busy' } });
    await expect(postRepaymentDue('sess', 'm1')).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('bad json')),
        clone() {
          return this;
        },
      } as unknown as Response),
    );
    await expect(postRepaymentDue('sess', 'm1')).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(postRepaymentDue('sess', 'm1')).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('rejects an invalid success body', async () => {
    stubFetch({ ok: true, status: 200, body: { bills: [{}], waiting: [] } });
    await expect(postRepaymentDue('sess', 'm1')).rejects.toThrow();
  });
});

describe('closeLoan', () => {
  it('posts without a body and validates the final collecting state', async () => {
    const result = {
      fundedAt: null,
      closedAt: '2026-11-11T10:00:00.000Z',
      collectedSats: 900,
      collectedAmount: null,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(closeLoan('sess', 'a/b')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/messages/a%2Fb/repayment/close', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('keeps missing requirements typed and rejects malformed success bodies', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    await expect(closeLoan('sess', 'm1')).rejects.toBeInstanceOf(MissingRequirementsError);
    stubFetch({ ok: true, status: 200, body: { closedAt: null } });
    await expect(closeLoan('sess', 'm1')).rejects.toThrow();
  });
});

describe('prepayLoan', () => {
  const success = {
    amountSats: 500,
    amount: '12.50',
    bills: [
      {
        dayIndex: 3,
        recipientAccountId: 'acc_1',
        name: 'Bruno',
        username: 'bruno',
        amountSats: 500,
        amount: '12.50',
        pr: 'lnbc500n1prepay',
      },
    ],
    waiting: [],
  };

  it('posts the amount and validates bills with the due response shape', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: success });
    await expect(prepayLoan('sess', 'a/b', '12,50')).resolves.toEqual({
      ...success,
      bills: [{ ...success.bills[0]!, sparkInvoice: null }],
    });
    expect(fetchMock).toHaveBeenCalledWith('/messages/a%2Fb/repayment', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: '12,50' }),
    });
  });

  it.each([
    [{ code: 'invalid_amount' }, 400, 'invalid_amount'],
    [{ error: 'Nothing is due' }, 400, 'nothing_due'],
    [{ error: 'SUNDAY_REST' }, 403, 'sunday_rest'],
    [{ code: 'SUNDAY_REST' }, 403, 'sunday_rest'],
    [{ error: 'A payment for this share is still open' }, 409, 'payment_open'],
    [{ error: 'slow down' }, 429, 'rate_limited'],
    [{ error: 'offline' }, 503, 'service_unavailable'],
    [{ error: 'not found' }, 404, 'request_failed'],
  ] as const)('maps %j at %i to typed code %s', async (errorBody, status, code) => {
    stubFetch({ ok: false, status, body: errorBody });
    const error = await prepayLoan('sess', 'm1', '1').catch((reason: unknown) => reason);
    expect(error).toMatchObject({
      name: 'LoanRepaymentError',
      code,
      status,
      maxSats: null,
      maxAmount: null,
    });
  });

  it.each(['amount_too_high', 'too_many_shares'] as const)(
    'carries the api maximum for %s',
    async (code) => {
      stubFetch({
        ok: false,
        status: 400,
        body: { code, maxSats: 750, maxAmount: '18.75' },
      });
      const error = await prepayLoan('sess', 'm1', '20').catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(LoanRepaymentError);
      expect(error).toMatchObject({ code, maxSats: 750, maxAmount: '18.75' });
    },
  );

  it('drops unusable maximum fields from a typed max refusal', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { code: 'amount_too_high', maxSats: -1, maxAmount: 20 },
    });
    await expect(prepayLoan('sess', 'm1', '20')).rejects.toMatchObject({
      maxSats: null,
      maxAmount: null,
    });
    stubFetch({
      ok: false,
      status: 400,
      body: { code: 'amount_too_high', maxSats: 1.5, maxAmount: null },
    });
    await expect(prepayLoan('sess', 'm1', '20')).rejects.toMatchObject({ maxSats: null });
  });

  it('keeps wallet and missing-requirements refusals typed', async () => {
    stubFetch({ ok: false, status: 400, body: { code: 'wallet_required' } });
    await expect(prepayLoan('sess', 'm1', '1')).rejects.toBeInstanceOf(WalletRequiredError);
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name'] },
    });
    await expect(prepayLoan('sess', 'm1', '1')).rejects.toBeInstanceOf(MissingRequirementsError);
  });

  it('uses a typed fallback for an unreadable refusal and rejects invalid success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.reject(new SyntaxError('bad json')),
        clone() {
          return this;
        },
      } as unknown as Response),
    );
    await expect(prepayLoan('sess', 'm1', '1')).rejects.toMatchObject({
      code: 'request_failed',
    });
    stubFetch({ ok: true, status: 200, body: { ...success, amountSats: -1 } });
    await expect(prepayLoan('sess', 'm1', '1')).rejects.toThrow();
  });

  it('accepts zero billed sats when every allocated share is waiting', async () => {
    const waiting = success.bills.map(({ pr: _pr, ...row }) => row);
    const body = { amountSats: 0, amount: '12.50', bills: [], waiting };
    stubFetch({ ok: true, status: 200, body });
    await expect(prepayLoan('sess', 'm1', '12.50')).resolves.toEqual(body);
  });
});

describe('postMessageInvoice', () => {
  it('throws CreditClosedError on a 409 credit_closed invoice refusal', async () => {
    stubFetch({ ok: false, status: 409, body: { code: 'credit_closed' } });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toBeInstanceOf(CreditClosedError);
    stubFetch({ ok: false, status: 409, body: { error: 'credit_closed' } });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toBeInstanceOf(CreditClosedError);
  });

  it('returns sparkInvoice when the api issues one', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21, sparkInvoice: 'spark1x' },
    });
    await expect(postMessageInvoice('sess', 'm1', 21)).resolves.toEqual({
      pr: 'lnbc21n1test',
      amountSats: 21,
      sparkInvoice: 'spark1x',
    });
  });

  it('returns pr and amountSats', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21 },
    });
    await expect(postMessageInvoice('sess', 'm1', 21)).resolves.toEqual({
      pr: 'lnbc21n1test',
      amountSats: 21,
    });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
    });
  });

  it('includes text when the gift reply has a comment', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21 },
    });
    await postMessageInvoice('sess', 'm1', 21, 'Thanks');
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
      text: 'Thanks',
    });
  });

  it('omits empty text from the invoice body', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21 },
    });
    await postMessageInvoice('sess', 'm1', 21, '');
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
    });
  });

  it('sends the four shown amounts with the invoice', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21 },
    });
    const shown = {
      amountUsd: '5.00',
      amountChf: '4.00',
      amountEur: '4.50',
      amountPhp: null,
    };
    await postMessageInvoice('sess', 'm1', 21, undefined, shown);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
      ...shown,
    });
  });

  it('sends heart true when the heart flag is set', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc1', amountSats: 1 },
    });
    await postMessageInvoice('sess', 'm1', 1, undefined, undefined, true);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 1,
      heart: true,
    });
  });

  it('accepts any positive whole sats for a heart', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21', amountSats: 21 },
    });
    await postMessageInvoice('sess', 'm1', 21, undefined, undefined, true);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
      heart: true,
    });
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name'] },
    });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on 429', async () => {
    stubFetch({ ok: false, status: 429, body: { error: 'Too many payments' } });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow('Too many payments');
  });

  it('falls back when a 429 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 429, body: {} });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'This message cannot be paid yet' } });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow(
      'This message cannot be paid yet',
    );
  });

  it('throws on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toBeInstanceOf(NoteDeletedError);
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow('This note was deleted');
  });

  it('throws on 503', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('keeps HEART_UNAVAILABLE from a 503 in the thrown message', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'HEART_UNAVAILABLE' } });
    await expect(postMessageInvoice('sess', 'm1', 1, undefined, undefined, true)).rejects.toThrow(
      /^HEART_UNAVAILABLE$/,
    );
  });

  it('collapses any other 503 error to the payment copy', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Payments are unavailable' } });
    await expect(postMessageInvoice('sess', 'm1', 1, undefined, undefined, true)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on other non-ok statuses', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws WalletRequiredError on a 400 with code wallet_required', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'wallet required', code: 'wallet_required' },
    });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toBeInstanceOf(WalletRequiredError);
  });

  it('throws CannotReceiveError on a 400 with code cannot_receive', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'cannot receive', code: 'cannot_receive' },
    });
    await expect(postMessageInvoice('sess', 'm1', 21)).rejects.toBeInstanceOf(CannotReceiveError);
  });
});

const parsedForumMessage = {
  ...forumMessage,
  hasVideo: false,
  videoContentType: null,
};

describe('postMessage', () => {
  it('records a created post or reply without its text', async () => {
    vi.mocked(logInteraction).mockClear();
    stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('tok', { text: 'Secret words', photos: [] });
    await postMessage('tok', { text: 'Ask', goalCurrency: 'CHF', goalAmount: '10' });
    await postMessage('tok', { text: 'Reply', inReplyTo: 'parent-1' });
    expect(vi.mocked(logInteraction).mock.calls).toEqual([
      ['post_created', { messageId: forumMessage.id, photos: 0, ask: false }, 'tok'],
      ['post_created', { messageId: forumMessage.id, photos: 0, ask: true }, 'tok'],
      ['reply_created', { messageId: forumMessage.id, parentId: 'parent-1' }, 'tok'],
    ]);
    expect(JSON.stringify(vi.mocked(logInteraction).mock.calls)).not.toContain('Secret words');
  });

  it('includes place only when set', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...forumMessage, place: { lat: 1.2, lng: 3.4, label: 'Harbor' } },
    });
    await postMessage('tok', {
      text: 'Hello from Ada',
      place: { lat: 1.2, lng: 3.4, label: 'Harbor' },
    });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual(
      expect.objectContaining({
        text: 'Hello from Ada',
        place: { lat: 1.2, lng: 3.4, label: 'Harbor' },
      }),
    );

    fetchMock.mockClear();
    const withAddress = {
      lat: 47.3769,
      lng: 8.5417,
      label: "Kiki's Bakery",
      address: {
        street: 'Bahnhofstrasse',
        houseNumber: '12',
        postalCode: '8001',
        city: 'Zürich',
        country: 'CH',
      },
    };
    await postMessage('tok', { text: 'Hello from Ada', place: withAddress });
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual(
      expect.objectContaining({ text: 'Hello from Ada', place: withAddress }),
    );

    fetchMock.mockClear();
    await postMessage('tok', { text: 'Hello from Ada' });
    const without = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(without.body))).not.toHaveProperty('place');
  });

  it('sends shopUsername without a leading @ and omits a blank handle', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('tok', { text: 'Cafe', shopUsername: '@Luna' });
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual(
      expect.objectContaining({ text: 'Cafe', shopUsername: 'Luna' }),
    );
    fetchMock.mockClear();
    await postMessage('tok', { text: 'Cafe', shopUsername: '  @  ' });
    expect(
      JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)),
    ).not.toHaveProperty('shopUsername');
  });

  it('posts the text and returns the validated message', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(postMessage('sess', { text: 'Hello from Ada' })).resolves.toEqual(
      parsedForumMessage,
    );
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello from Ada' }),
    });
  });

  it('omits a place pin on a reply', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', {
      text: 'Hello from Ada',
      inReplyTo: 'parent',
      place: { lat: 1, lng: 2, label: 'Stall' },
    });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
      inReplyTo: 'parent',
    });
  });

  it('includes inReplyTo when provided', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', { text: 'Hello from Ada', inReplyTo: 'parent' });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello from Ada', inReplyTo: 'parent' }),
    });
  });

  it('omits inReplyTo when absent', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', { text: 'Hello from Ada' });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
    });
  });

  it('includes goalCurrency and goalAmount when both are provided on a top-level note', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', { text: 'Hello from Ada', goalCurrency: 'BTC', goalAmount: '21000' });
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string) as Record<
      string,
      unknown
    >;
    expect(body).toEqual({
      text: 'Hello from Ada',
      goalCurrency: 'BTC',
      goalAmount: '21000',
    });
    expect(Object.prototype.hasOwnProperty.call(body, 'goalSats')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(body, 'goalRepayable')).toBe(false);
  });

  it('includes goalRepayable true only with the ask fields', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', {
      text: 'Hello from Ada',
      goalCurrency: 'BTC',
      goalAmount: '21000',
      goalRepayable: true,
    });
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string) as Record<
      string,
      unknown
    >;
    expect(body).toEqual({
      text: 'Hello from Ada',
      goalCurrency: 'BTC',
      goalAmount: '21000',
      goalRepayable: true,
    });
  });

  it('keeps a comma in goalAmount', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', { text: 'Hello from Ada', goalCurrency: 'USD', goalAmount: '10,5' });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
      goalCurrency: 'USD',
      goalAmount: '10,5',
    });
  });

  it('omits ask fields when not provided', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', { text: 'Hello from Ada' });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
    });
    expect(
      Object.prototype.hasOwnProperty.call(
        JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string),
        'goalSats',
      ),
    ).toBe(false);
  });

  it('omits both ask fields on a reply even when both are passed', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', {
      text: 'Hello from Ada',
      inReplyTo: 'parent',
      goalCurrency: 'BTC',
      goalAmount: '21000',
    });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
      inReplyTo: 'parent',
    });
  });

  it('omits both ask fields when only goalCurrency is set or goalAmount is empty', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', { text: 'Hello from Ada', goalCurrency: 'BTC' });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
    });
    await postMessage('sess', { text: 'Hello from Ada', goalCurrency: 'BTC', goalAmount: '' });
    expect(JSON.parse((fetchMock.mock.calls[1]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
    });
    await postMessage('sess', { text: 'Hello from Ada', goalCurrency: 'USD', goalAmount: '   ' });
    expect(JSON.parse((fetchMock.mock.calls[2]?.[1] as RequestInit).body as string)).toEqual({
      text: 'Hello from Ada',
    });
    expect(
      vi
        .mocked(logInteraction)
        .mock.calls.slice(-3)
        .map(([, props]) => props?.['ask']),
    ).toEqual([false, false, false]);
  });

  it('sends a capture time and drops a blank one', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await postMessage('sess', {
      text: 'timed',
      photo: { contentType: 'image/jpeg', data: 'abc', takenAt: '2026-09-22T11:40:00' },
    });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'timed',
      photo: { contentType: 'image/jpeg', data: 'abc', takenAt: '2026-09-22T11:40:00' },
      photos: [{ contentType: 'image/jpeg', data: 'abc', takenAt: '2026-09-22T11:40:00' }],
    });
    await postMessage('sess', {
      text: 'blank',
      photo: { contentType: 'image/jpeg', data: 'abc', takenAt: '   ' },
    });
    expect(JSON.parse((fetchMock.mock.calls[1]?.[1] as RequestInit).body as string)).toEqual({
      text: 'blank',
      photo: { contentType: 'image/jpeg', data: 'abc' },
      photos: [{ contentType: 'image/jpeg', data: 'abc' }],
    });
  });

  it('includes a photo payload when provided', async () => {
    const withPhoto = { ...forumMessage, text: '', hasPhoto: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: withPhoto });
    const photo = { contentType: 'image/jpeg', data: 'abc' };
    await expect(postMessage('sess', { text: '', photo })).resolves.toEqual({
      ...withPhoto,
      hasVideo: false,
      videoContentType: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: '', photo, photos: [photo] }),
    });
  });

  it('posts text together with a photo payload', async () => {
    const withBoth = { ...forumMessage, hasPhoto: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: withBoth });
    const photo = { contentType: 'image/jpeg', data: 'abc' };
    await expect(postMessage('sess', { text: 'Hello from Ada', photo })).resolves.toEqual({
      ...withBoth,
      hasVideo: false,
      videoContentType: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello from Ada', photo, photos: [photo] }),
    });
  });

  it('dual-sends photo and photos when a gallery is provided', async () => {
    const withPhotos = { ...forumMessage, hasPhoto: true, photoCount: 2 };
    const fetchMock = stubFetch({ ok: true, status: 200, body: withPhotos });
    const photos = [
      { contentType: 'image/jpeg', data: 'abc' },
      { contentType: 'image/jpeg', data: 'def' },
    ];
    await expect(postMessage('sess', { text: 'gallery', photos })).resolves.toEqual({
      ...withPhotos,
      hasVideo: false,
      videoContentType: null,
    });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      text: 'gallery',
      photo: photos[0],
      photos,
    });
  });

  it('throws the api error message on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Message too long' } });
    await expect(postMessage('sess', { text: 'x' })).rejects.toThrow('Message too long');
  });

  it.each([
    'Shop name is required',
    'Shop name must not contain the address',
    'Shop address is required',
    'Shop description must be 20 to 1000 characters and longer than the shop name',
    'Text must be 1–8000 characters or include a photo',
    'Place address is invalid',
  ])('throws the shop 400 body %s unchanged', async (error) => {
    stubFetch({ ok: false, status: 400, body: { error } });
    await expect(postMessage('sess', { text: 'x' })).rejects.toThrow(error);
  });

  it('throws the api error message on a 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'No account with that username' } });
    await expect(postMessage('sess', { text: 'x', shopUsername: 'missing' })).rejects.toThrow(
      'No account with that username',
    );
  });

  it('throws the unpaid-reply copy on 403', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'A reply needs a Bitcoin payment' } });
    await expect(postMessage('sess', { text: 'x', inReplyTo: 'p1' })).rejects.toThrow(
      'A reply needs a Bitcoin payment',
    );
  });

  it('throws PostFeeRequiredError when a top-level post needs a payment', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'A post needs a Bitcoin payment' } });
    const err = await postMessage('sess', { text: 'x' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PostFeeRequiredError);
    expect((err as Error).name).toBe('PostFeeRequiredError');
    expect((err as Error).message).toBe('A post needs a Bitcoin payment');
  });

  it('falls back when a 403 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(postMessage('sess', { text: 'x', inReplyTo: 'p1' })).rejects.toThrow(
      'A reply needs a Bitcoin payment',
    );
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(postMessage('sess', { text: 'x' })).rejects.toThrow('Could not post your message');
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postMessage('sess', { text: 'x' })).rejects.toThrow('Could not post your message');
  });

  it('throws NoteDeletedError on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(postMessage('sess', { text: 'x', inReplyTo: 'p1' })).rejects.toBeInstanceOf(
      NoteDeletedError,
    );
    await expect(postMessage('sess', { text: 'x', inReplyTo: 'p1' })).rejects.toThrow(
      'This note was deleted',
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name'] },
    });
    await expect(postMessage('sess', { text: 'x' })).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(postMessage('sess', { text: 'x' })).rejects.toThrow('Could not post your message');
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(postMessage('sess', { text: 'x' })).rejects.toThrow('Could not post your message');
  });
});

describe('postMessageVideo', () => {
  it('records a created video post', async () => {
    vi.mocked(logInteraction).mockClear();
    stubFetch({ ok: true, status: 200, body: { ...forumMessage, hasVideo: true } });
    const file = new File(['vid'], 'clip.mp4', { type: 'video/mp4' });
    await postMessageVideo('tok', { text: 'Hi', video: file });
    await postMessageVideo('tok', {
      text: 'Hi',
      video: file,
      goalCurrency: 'CHF',
      goalAmount: '5',
    });
    expect(vi.mocked(logInteraction).mock.calls).toEqual([
      ['post_created', { messageId: forumMessage.id, video: true, ask: false }, 'tok'],
      ['post_created', { messageId: forumMessage.id, video: true, ask: true }, 'tok'],
    ]);
  });

  it('includes place fields only when set', async () => {
    const created = {
      ...forumMessage,
      hasVideo: true,
      videoContentType: 'video/mp4' as const,
    };
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: created,
    });
    const file = new File(['vid'], 'clip.mp4', { type: 'video/mp4' });
    await postMessageVideo('tok', {
      text: 'Hello from Ada',
      video: file,
      place: { lat: 1.2, lng: 3.4, label: 'Harbor' },
    });
    const withLabel = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const labeled = withLabel.body as FormData;
    expect(labeled.get('placeLat')).toBe('1.2');
    expect(labeled.get('placeLng')).toBe('3.4');
    expect(labeled.get('placeLabel')).toBe('Harbor');
    expect(labeled.get('placeStreet')).toBeNull();
    expect(labeled.get('placeHouseNumber')).toBeNull();
    expect(labeled.get('placePostalCode')).toBeNull();
    expect(labeled.get('placeCity')).toBeNull();
    expect(labeled.get('placeCountry')).toBeNull();

    fetchMock.mockClear();
    await postMessageVideo('tok', {
      text: 'Hello from Ada',
      video: file,
      place: {
        lat: 47.3769,
        lng: 8.5417,
        label: "Kiki's Bakery",
        address: {
          street: 'Bahnhofstrasse',
          houseNumber: '12',
          postalCode: '8001',
          city: 'Zürich',
          country: 'CH',
        },
      },
    });
    const withAddress = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const addressed = withAddress.body as FormData;
    expect(addressed.get('placeLat')).toBe('47.3769');
    expect(addressed.get('placeLng')).toBe('8.5417');
    expect(addressed.get('placeLabel')).toBe("Kiki's Bakery");
    expect(addressed.get('placeStreet')).toBe('Bahnhofstrasse');
    expect(addressed.get('placeHouseNumber')).toBe('12');
    expect(addressed.get('placePostalCode')).toBe('8001');
    expect(addressed.get('placeCity')).toBe('Zürich');
    expect(addressed.get('placeCountry')).toBe('CH');

    fetchMock.mockClear();
    await postMessageVideo('tok', {
      text: 'Hello from Ada',
      video: file,
      place: { lat: 1.2, lng: 3.4, label: null },
    });
    const withNull = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const unlabeled = withNull.body as FormData;
    expect(unlabeled.get('placeLat')).toBe('1.2');
    expect(unlabeled.get('placeLng')).toBe('3.4');
    expect(unlabeled.get('placeLabel')).toBeNull();
    expect(unlabeled.get('placeStreet')).toBeNull();

    fetchMock.mockClear();
    await postMessageVideo('tok', { text: 'Hello from Ada', video: file });
    const without = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const empty = without.body as FormData;
    expect(empty.get('placeLat')).toBeNull();
    expect(empty.get('placeLng')).toBeNull();
    expect(empty.get('placeLabel')).toBeNull();
    expect(empty.get('placeStreet')).toBeNull();
    expect(empty.get('placeHouseNumber')).toBeNull();
    expect(empty.get('placePostalCode')).toBeNull();
    expect(empty.get('placeCity')).toBeNull();
    expect(empty.get('placeCountry')).toBeNull();
    expect(empty.get('shopUsername')).toBeNull();

    fetchMock.mockClear();
    await postMessageVideo('tok', { text: 'Hello from Ada', video: file, shopUsername: '@Luna' });
    const withShop = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect((withShop.body as FormData).get('shopUsername')).toBe('Luna');

    fetchMock.mockClear();
    await postMessageVideo('tok', { text: 'Hello from Ada', video: file, shopUsername: ' @ ' });
    const blankShop = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect((blankShop.body as FormData).get('shopUsername')).toBeNull();
  });

  it('posts multipart video and optional poster and returns the validated message', async () => {
    const created = {
      ...forumMessage,
      hasPhoto: true,
      hasVideo: true,
      videoContentType: 'video/mp4' as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: created });
    const video = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    const poster = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    await expect(postMessageVideo('sess', { text: 'clip', video, poster })).resolves.toEqual(
      created,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/forum/messages');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sess');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('text')).toBe('clip');
    expect(form.get('video')).toBe(video);
    expect(form.get('poster')).toBeInstanceOf(Blob);
  });

  it('omits poster when not provided', async () => {
    const created = {
      ...forumMessage,
      hasVideo: true,
      videoContentType: 'video/webm' as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: created });
    const video = new File([new Uint8Array([1])], 'clip.webm', { type: 'video/webm' });
    await expect(postMessageVideo('sess', { text: 'clip', video })).resolves.toEqual(created);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get('poster')).toBeNull();
  });

  it('sets goalCurrency and goalAmount on the form when both are provided', async () => {
    const created = {
      ...forumMessage,
      hasVideo: true,
      videoContentType: 'video/webm' as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: created });
    const video = new File([new Uint8Array([1])], 'clip.webm', { type: 'video/webm' });
    await postMessageVideo('sess', {
      text: 'clip',
      video,
      goalCurrency: 'BTC',
      goalAmount: '21000',
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get('goalCurrency')).toBe('BTC');
    expect(form.get('goalAmount')).toBe('21000');
    expect(form.get('goalSats')).toBeNull();
    expect(form.get('goalRepayable')).toBeNull();
  });

  it('sets goalRepayable on the form only when true', async () => {
    const created = {
      ...forumMessage,
      hasVideo: true,
      videoContentType: 'video/webm' as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: created });
    const video = new File([new Uint8Array([1])], 'clip.webm', { type: 'video/webm' });
    await postMessageVideo('sess', {
      text: 'clip',
      video,
      goalCurrency: 'BTC',
      goalAmount: '21000',
      goalRepayable: true,
      goalTermDays: 30,
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get('goalCurrency')).toBe('BTC');
    expect(form.get('goalAmount')).toBe('21000');
    expect(form.get('goalRepayable')).toBe('true');
    expect(form.get('goalTermDays')).toBe('30');
  });

  it('omits ask fields from the form when not provided', async () => {
    const created = {
      ...forumMessage,
      hasVideo: true,
      videoContentType: 'video/webm' as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: created });
    const video = new File([new Uint8Array([1])], 'clip.webm', { type: 'video/webm' });
    await postMessageVideo('sess', { text: 'clip', video });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get('goalCurrency')).toBeNull();
    expect(form.get('goalAmount')).toBeNull();
    expect(form.get('goalSats')).toBeNull();
  });

  it('omits both ask fields from the form when goalAmount is empty', async () => {
    const created = {
      ...forumMessage,
      hasVideo: true,
      videoContentType: 'video/webm' as const,
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: created });
    const video = new File([new Uint8Array([1])], 'clip.webm', { type: 'video/webm' });
    await postMessageVideo('sess', { text: 'clip', video, goalCurrency: 'BTC', goalAmount: '' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get('goalCurrency')).toBeNull();
    expect(form.get('goalAmount')).toBeNull();
    expect(form.get('goalSats')).toBeNull();
    expect(vi.mocked(logInteraction).mock.calls.at(-1)?.[1]).toEqual({
      messageId: created.id,
      video: true,
      ask: false,
    });
  });

  it('throws the api error message on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Video too large' } });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toThrow('Video too large');
  });

  it('throws the api error message on a 429', async () => {
    stubFetch({ ok: false, status: 429, body: { error: 'Too many messages' } });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toThrow(
      'Too many messages',
    );
  });

  it('throws PostFeeRequiredError on a 403', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'A post needs a Bitcoin payment' } });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    const err = await postMessageVideo('sess', { text: 'x', video }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PostFeeRequiredError);
    expect((err as Error).message).toBe('Could not post your message');
  });

  it('throws the api error message on a 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'No account with that username' } });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(
      postMessageVideo('sess', { text: 'x', video, shopUsername: 'missing' }),
    ).rejects.toThrow('No account with that username');
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toThrow(
      'Could not post your message',
    );
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toThrow(
      'Could not post your message',
    );
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['rules'] },
    });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toThrow(
      'Could not post your message',
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    const video = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    await expect(postMessageVideo('sess', { text: 'x', video })).rejects.toThrow(
      'Could not post your message',
    );
  });
});

describe('fetchMessagePhoto', () => {
  it('returns the blob and sends the bearer header', async () => {
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchMessagePhoto('sess', 'm1')).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/messages/m1/photo', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('fetches an extra still at /photo/1.jpg', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchMessagePhoto('sess', 'm1', 1)).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/messages/m1/photo/1.jpg', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('encodes the message id in the path', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await fetchMessagePhoto('sess', 'a/b');
    expect(fetchMock).toHaveBeenCalledWith('/messages/a%2Fb/photo', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchMessagePhoto('sess', 'm1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the blob is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchMessagePhoto('sess', 'm1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchMessagePhoto('sess', 'm1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('putProfilePhoto', () => {
  it('puts the photo and clears it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 } as Response);
    vi.stubGlobal('fetch', fetchMock);
    await putProfilePhoto('sess', { contentType: 'image/jpeg', data: 'abc' });
    await putProfilePhoto('sess', null);
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/pictures/me', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ photo: { contentType: 'image/jpeg', data: 'abc' } }),
    });
    expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body))).toEqual({
      photo: null,
    });
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400 } as Response));
    await expect(putProfilePhoto('sess', null)).rejects.toThrow(
      'Could not save. Please try again.',
    );
  });
});

describe('fetchProfilePhoto', () => {
  it('returns the blob and throws when it cannot', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(blob),
      } as unknown as Response),
    );
    await expect(fetchProfilePhoto('sess')).resolves.toBe(blob);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchProfilePhoto('sess')).rejects.toThrow('Could not load. Please try again.');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchProfilePhoto('sess')).rejects.toThrow('Could not load. Please try again.');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(fetchProfilePhoto('sess')).rejects.toThrow('Could not load. Please try again.');
  });
});

describe('putWideBanner', () => {
  it('puts the photo and clears it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 } as Response);
    vi.stubGlobal('fetch', fetchMock);
    await putWideBanner('sess', { contentType: 'image/jpeg', data: 'abc' });
    await putWideBanner('sess', null);
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/banners/me', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ photo: { contentType: 'image/jpeg', data: 'abc' } }),
    });
    expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body))).toEqual({
      photo: null,
    });
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400 } as Response));
    await expect(putWideBanner('sess', null)).rejects.toThrow('Could not save. Please try again.');
  });
});

describe('fetchWideBanner', () => {
  it('returns the blob', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchWideBanner('sess')).resolves.toBe(blob);
  });

  it('throws when the response is not ok or the blob is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchWideBanner('sess')).rejects.toThrow('Could not load. Please try again.');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchWideBanner('sess')).rejects.toThrow('Could not load. Please try again.');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(fetchWideBanner('sess')).rejects.toThrow('Could not load. Please try again.');
  });
});

describe('fetchAboutMePhoto', () => {
  it('returns the blob and sends the bearer header', async () => {
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchAboutMePhoto('sess')).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/me/about/photo', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchAboutMePhoto('sess')).rejects.toThrow('Could not load. Please try again.');
  });

  it('throws when the blob is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchAboutMePhoto('sess')).rejects.toThrow('Could not load. Please try again.');
  });

  it('throws when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchAboutMePhoto('sess')).rejects.toThrow('Could not load. Please try again.');
  });
});

describe('fetchViewAboutMePhoto', () => {
  it('returns the blob without Authorization', async () => {
    const viewKey = 'a'.repeat(64);
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchViewAboutMePhoto(viewKey)).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith(`/view-key/${viewKey}/about/photo`);
  });

  it('encodes the view key in the path', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await fetchViewAboutMePhoto('a/b');
    expect(fetchMock).toHaveBeenCalledWith('/view-key/a%2Fb/about/photo');
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchViewAboutMePhoto('vk')).rejects.toThrow('Could not load. Please try again.');
  });

  it('throws when the blob is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchViewAboutMePhoto('vk')).rejects.toThrow('Could not load. Please try again.');
  });

  it('throws when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchViewAboutMePhoto('vk')).rejects.toThrow('Could not load. Please try again.');
  });
});

describe('fetchPublicMessage', () => {
  it('GETs /public-messages/:id and returns the message', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(fetchPublicMessage('uuid')).resolves.toEqual(forumMessage);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid');
  });

  it('appends sinceSats=0 when sinceSats is 0', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(fetchPublicMessage('uuid', { sinceSats: 0 })).resolves.toEqual(forumMessage);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid?sinceSats=0');
  });

  it('appends a positive integer sinceSats query', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(fetchPublicMessage('uuid', { sinceSats: 21 })).resolves.toEqual(forumMessage);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid?sinceSats=21');
  });

  it('does not append sinceSats for non-integers, negatives, NaN, or Infinity', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await fetchPublicMessage('uuid', { sinceSats: 1.5 });
    await fetchPublicMessage('uuid', { sinceSats: -1 });
    await fetchPublicMessage('uuid', { sinceSats: Number.NaN });
    await fetchPublicMessage('uuid', { sinceSats: Number.POSITIVE_INFINITY });
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/public-messages/uuid');
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/public-messages/uuid');
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/public-messages/uuid');
    expect(fetchMock).toHaveBeenNthCalledWith(4, '/public-messages/uuid');
  });

  it('appends sinceReceivedSats=0 when sinceReceivedSats is 0', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(fetchPublicMessage('uuid', { sinceReceivedSats: 0 })).resolves.toEqual(
      forumMessage,
    );
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid?sinceReceivedSats=0');
  });

  it('does not append sinceReceivedSats for a non-integer', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await fetchPublicMessage('uuid', { sinceReceivedSats: 1.5 });
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid');
  });

  it('does not append sinceReceivedSats for a negative integer', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await fetchPublicMessage('uuid', { sinceReceivedSats: -1 });
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid');
  });

  it('appends sinceSats first when both since queries are valid', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(
      fetchPublicMessage('uuid', { sinceSats: 21, sinceReceivedSats: 0 }),
    ).resolves.toEqual(forumMessage);
    expect(fetchMock).toHaveBeenCalledWith(
      '/public-messages/uuid?sinceSats=21&sinceReceivedSats=0',
    );
  });

  it('omits sinceSats when only sinceReceivedSats is valid', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await fetchPublicMessage('uuid', { sinceReceivedSats: 21 });
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid?sinceReceivedSats=21');
  });

  it('passes signal to fetch when provided', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    const controller = new AbortController();
    await expect(fetchPublicMessage('uuid', { signal: controller.signal })).resolves.toEqual(
      forumMessage,
    );
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid', {
      signal: controller.signal,
    });
  });

  it('returns null when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError')),
    );
    await expect(fetchPublicMessage('uuid', { signal: controller.signal })).resolves.toBeNull();
  });

  it('returns null when fetch rejects with AbortError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError')),
    );
    await expect(
      fetchPublicMessage('uuid', { signal: new AbortController().signal }),
    ).resolves.toBeNull();
  });

  it('returns null when fetch rejects with a non-AbortError and the signal is already aborted', async () => {
    const c = new AbortController();
    c.abort();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchPublicMessage('uuid', { signal: c.signal })).resolves.toBeNull();
  });

  it('returns null on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchPublicMessage('uuid')).resolves.toBeNull();
  });

  it('throws visitor copy on other non-ok responses', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchPublicMessage('uuid')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchPublicMessage('uuid')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'm1' } });
    await expect(fetchPublicMessage('uuid')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchExternalAuthorProfile', () => {
  it('GETs /public-messages/:id/external-profile without Authorization and returns the profile', async () => {
    const profile = {
      name: 'Robin',
      npub: 'npub1example',
      nip05: 'ada@nostr.example',
      lud16: 'pay@ln.example',
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: profile });
    await expect(fetchExternalAuthorProfile('uuid')).resolves.toEqual(profile);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/uuid/external-profile');
  });

  it('returns null on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchExternalAuthorProfile('uuid')).resolves.toBeNull();
  });

  it('returns null when the body fails the schema', async () => {
    stubFetch({ ok: true, status: 200, body: { name: 'Robin' } });
    await expect(fetchExternalAuthorProfile('uuid')).resolves.toBeNull();
  });

  it('returns null when the response body cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new Error('bad json')),
      }),
    );
    await expect(fetchExternalAuthorProfile('uuid')).resolves.toBeNull();
  });

  it('returns null when fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchExternalAuthorProfile('a/b')).resolves.toBeNull();
  });
});

describe('fetchExternalAuthorPosts', () => {
  it('GETs /public-messages/:id/external-posts without bearer and parses messages', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage] },
    });
    await expect(fetchExternalAuthorPosts('parent')).resolves.toEqual([forumMessage]);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/parent/external-posts');
    expect(fetchMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('returns an empty list on HTTP 200 with messages: []', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await expect(fetchExternalAuthorPosts('parent')).resolves.toEqual([]);
  });

  it('keeps valid messages and skips an invalid empty name', async () => {
    const invalidEmptyName = { ...forumMessage, id: 'm-invalid', name: '' };
    const secondValid = { ...forumMessage, id: 'm2' };
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, invalidEmptyName, secondValid] },
    });
    await expect(fetchExternalAuthorPosts('parent')).resolves.toEqual([forumMessage, secondValid]);
  });

  it('returns an empty list when every message is invalid', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [{ ...forumMessage, name: '' }] },
    });
    await expect(fetchExternalAuthorPosts('parent')).resolves.toEqual([]);
  });

  it('throws visitor copy on HTTP 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchExternalAuthorPosts('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchExternalAuthorPosts('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body is not { messages: array }', async () => {
    stubFetch({ ok: true, status: 200, body: { notMessages: [] } });
    await expect(fetchExternalAuthorPosts('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchExternalAuthorPosts('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      } as unknown as Response),
    );
    await expect(fetchExternalAuthorPosts('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchExternalAuthorPosts('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchExternalAuthorShops', () => {
  it('GETs /public-messages/:id/external-shops without bearer and skips invalid items', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, { ...forumMessage, id: 'bad', name: '' }] },
    });
    await expect(fetchExternalAuthorShops('parent')).resolves.toEqual([forumMessage]);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/parent/external-shops');
    expect(fetchMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('throws visitor copy on failures', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchExternalAuthorShops('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchExternalAuthorCredits', () => {
  it('GETs /public-messages/:id/external-credits without bearer and skips invalid items', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, { ...forumMessage, id: 'bad', name: '' }] },
    });
    await expect(fetchExternalAuthorCredits('parent')).resolves.toEqual([forumMessage]);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/parent/external-credits');
    expect(fetchMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('throws visitor copy on failures', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchExternalAuthorCredits('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchExternalAuthorReplies', () => {
  it('GETs /public-messages/:id/external-replies without bearer and parses messages', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage] },
    });
    await expect(fetchExternalAuthorReplies('parent')).resolves.toEqual([forumMessage]);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/parent/external-replies');
    expect(fetchMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('returns an empty list on HTTP 200 with messages: []', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await expect(fetchExternalAuthorReplies('parent')).resolves.toEqual([]);
  });

  it('keeps valid messages and skips an invalid empty name', async () => {
    const invalidEmptyName = { ...forumMessage, id: 'm-invalid', name: '' };
    const secondValid = { ...forumMessage, id: 'm2' };
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, invalidEmptyName, secondValid] },
    });
    await expect(fetchExternalAuthorReplies('parent')).resolves.toEqual([
      forumMessage,
      secondValid,
    ]);
  });

  it('returns an empty list when every message is invalid', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [{ ...forumMessage, name: '' }] },
    });
    await expect(fetchExternalAuthorReplies('parent')).resolves.toEqual([]);
  });

  it('throws visitor copy on HTTP 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchExternalAuthorReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchExternalAuthorReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body is not { messages: array }', async () => {
    stubFetch({ ok: true, status: 200, body: { notMessages: [] } });
    await expect(fetchExternalAuthorReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchExternalAuthorReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      } as unknown as Response),
    );
    await expect(fetchExternalAuthorReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchExternalAuthorReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchForumMessage', () => {
  it('GETs /forum/messages/:id with Bearer and returns the message', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(fetchForumMessage('sess', 'uuid')).resolves.toEqual(forumMessage);
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/uuid', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('returns null on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchForumMessage('sess', 'uuid')).resolves.toBeNull();
  });

  it('throws visitor copy on other non-ok responses', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchForumMessage('sess', 'uuid')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('rethrows visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchForumMessage('sess', 'uuid')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'm1' } });
    await expect(fetchForumMessage('sess', 'uuid')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchPublicMessagePhoto', () => {
  it('returns the blob without Authorization', async () => {
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPublicMessagePhoto('m1')).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/messages/m1/photo');
  });

  it('fetches an extra still at /photo/1.jpg', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(blob),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPublicMessagePhoto('m1', 1)).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/messages/m1/photo/1.jpg');
  });

  it('throws visitor copy on a non-ok response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchPublicMessagePhoto('m1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the blob is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob()),
      } as unknown as Response),
    );
    await expect(fetchPublicMessagePhoto('m1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchPublicMessagePhoto('m1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchPublicReplies', () => {
  it('GETs /public-messages/:id/replies without bearer and parses replies', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage] },
    });
    const replies = await fetchPublicReplies('parent');
    expect([...replies]).toEqual([forumMessage]);
    expect(replies.hearts).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith('/public-messages/parent/replies');
    expect(fetchMock.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('returns an empty list on HTTP 200 with messages: []', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await expect(fetchPublicReplies('parent')).resolves.toMatchObject({ hearts: [] });
  });

  it('keeps valid replies and skips an invalid empty name', async () => {
    const invalidEmptyName = { ...forumMessage, id: 'm-invalid', name: '' };
    const secondValid = { ...forumMessage, id: 'm2' };
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, invalidEmptyName, secondValid] },
    });
    const replies = await fetchPublicReplies('parent');
    expect([...replies]).toEqual([forumMessage, secondValid]);
  });

  it('returns an empty list when every reply is invalid', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [{ ...forumMessage, name: '' }] },
    });
    await expect(fetchPublicReplies('parent')).resolves.toMatchObject({ hearts: [] });
  });

  it('throws visitor copy on HTTP 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchPublicReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchPublicReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body is not { messages: array }', async () => {
    stubFetch({ ok: true, status: 200, body: { notMessages: [] } });
    await expect(fetchPublicReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchPublicReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      } as unknown as Response),
    );
    await expect(fetchPublicReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchPublicReplies('parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchReplies', () => {
  it('GETs /forum/messages/:id/replies with bearer and parses replies', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage] },
    });
    const replies = await fetchReplies('sess', 'parent');
    expect([...replies]).toEqual([forumMessage]);
    expect(replies.hearts).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/parent/replies', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('parses hearts newest first and keeps the reply rows', async () => {
    const hearts = [
      {
        accountId: 'acc_2',
        name: 'Grace',
        username: 'grace',
        role: 'moderator',
        sats: 21,
        createdAt: '2026-08-28T12:01:00.000Z',
        amountUsd: '0.02',
        amountChf: null,
        amountEur: null,
        amountPhp: null,
      },
      {
        accountId: 'acc_3',
        name: '',
        sats: 5,
        createdAt: '2026-08-28T12:00:00.000Z',
        amountUsd: null,
        amountChf: null,
        amountEur: null,
        amountPhp: null,
      },
    ];
    stubFetch({ ok: true, status: 200, body: { messages: [forumMessage], hearts } });
    const replies = await fetchReplies('sess', 'parent');
    expect(replies.hearts).toEqual(hearts);
    expect([...replies]).toEqual([forumMessage]);
  });

  it('treats a missing hearts field as no hearts', async () => {
    stubFetch({ ok: true, status: 200, body: { messages: [forumMessage] } });
    await expect(fetchReplies('sess', 'parent')).resolves.toMatchObject({ hearts: [] });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchReplies('sess', 'parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('keeps valid replies and skips an invalid empty name', async () => {
    const invalidEmptyName = { ...forumMessage, id: 'm-invalid', name: '' };
    const secondValid = { ...forumMessage, id: 'm2' };
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [forumMessage, invalidEmptyName, secondValid] },
    });
    const replies = await fetchReplies('sess', 'parent');
    expect([...replies]).toEqual([forumMessage, secondValid]);
  });

  it('returns an empty list when every reply is invalid', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: { messages: [{ ...forumMessage, name: '' }] },
    });
    await expect(fetchReplies('sess', 'parent')).resolves.toMatchObject({ hearts: [] });
  });

  it('throws visitor copy when the body is not { messages: array }', async () => {
    stubFetch({ ok: true, status: 200, body: { notMessages: [] } });
    await expect(fetchReplies('sess', 'parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
    stubFetch({ ok: true, status: 200, body: { messages: 'nope' } });
    await expect(fetchReplies('sess', 'parent')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

const contactMessage = {
  id: 'c1',
  name: 'Ada',
  text: 'Hello from Ada',
  createdAt: '2026-08-28T12:00:00.000Z',
};

describe('postContact', () => {
  it('posts the text and returns the validated message', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: contactMessage });
    await expect(postContact('sess', 'Hello from Ada')).resolves.toEqual(contactMessage);
    expect(fetchMock).toHaveBeenCalledWith('/contact/submit', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello from Ada' }),
    });
  });

  it('throws the api error message on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Message too long' } });
    await expect(postContact('sess', 'x')).rejects.toThrow('Message too long');
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(postContact('sess', 'x')).rejects.toThrow('Could not send your message');
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postContact('sess', 'x')).rejects.toThrow('Could not send your message');
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name'] },
    });
    await expect(postContact('sess', 'x')).rejects.toBeInstanceOf(MissingRequirementsError);
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(postContact('sess', 'x')).rejects.toThrow('Could not send your message');
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(postContact('sess', 'x')).rejects.toThrow('Could not send your message');
  });
});

const conversation = {
  id: 'conv-1',
  kind: 'member_platform',
  name: '21.gifts',
  lastText: 'Hello',
  lastAt: '2026-08-28T12:00:00.000Z',
  lastFromMe: false,
  lastSats: 0,
  unread: false,
  unreadMessageCount: 0,
};

const conversationMessage = {
  id: 'cm1',
  name: 'Ada',
  text: 'Hello',
  createdAt: '2026-08-28T12:00:00.000Z',
  fromMe: false,
  sats: 0,
  hasPhoto: false,
  photoCount: 0,
};

describe('fetchConversations', () => {
  it('returns the list and sends the bearer header', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { conversations: [conversation] },
    });
    await expect(fetchConversations('sess')).resolves.toEqual([conversation]);
    expect(fetchMock).toHaveBeenCalledWith('/conversations', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Platform account is not configured' } });
    await expect(fetchConversations('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('defaults missing unread and unreadCount so an old api body still parses', async () => {
    stubFetch({
      ok: true,
      status: 200,
      body: {
        conversations: [
          {
            id: 'conv-1',
            kind: 'member_platform',
            name: '21.gifts',
            lastText: 'Hello',
            lastAt: '2026-08-28T12:00:00.000Z',
            lastFromMe: false,
            lastSats: 0,
          },
        ],
      },
    });
    await expect(fetchConversations('sess')).resolves.toEqual([conversation]);
  });
});

describe('fetchModeratorGroup', () => {
  it('returns the conversation and sends the bearer header', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { conversation },
    });
    await expect(fetchModeratorGroup('sess')).resolves.toEqual(conversation);
    expect(fetchMock).toHaveBeenCalledWith('/conversations/moderator-group', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Conversations are unavailable' } });
    await expect(fetchModeratorGroup('sess')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('fetchConversation', () => {
  it('returns messages, normalizes a missing cursor, and encodes the id', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [conversationMessage] },
    });
    await expect(fetchConversation('sess', 'a/b')).resolves.toEqual({
      messages: [conversationMessage],
      nextCursor: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/conversations/a%2Fb?limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchConversation('sess', 'c1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });

  it('forwards sinceMessageId and an abort signal', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [conversationMessage], nextCursor: 'cur-next' },
    });
    const signal = new AbortController().signal;
    await expect(
      fetchConversation('sess', 'c1', { sinceMessageId: 'gift-1', signal }),
    ).resolves.toEqual({ messages: [conversationMessage], nextCursor: 'cur-next' });
    expect(fetchMock).toHaveBeenCalledWith('/conversations/c1?limit=20&sinceMessageId=gift-1', {
      headers: { Authorization: 'Bearer sess' },
      signal,
    });
  });

  it('requests an older page with the cursor after the limit', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { messages: [conversationMessage] },
    });
    await expect(fetchConversation('sess', 'c1', { cursor: 'cur_old' })).resolves.toEqual({
      messages: [conversationMessage],
      nextCursor: null,
    });
    expect(fetchMock).toHaveBeenCalledWith('/conversations/c1?limit=20&cursor=cur_old', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('ignores empty cursor and sinceMessageId values', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { messages: [] } });
    await fetchConversation('sess', 'c1', { cursor: '', sinceMessageId: '' });
    expect(fetchMock).toHaveBeenCalledWith('/conversations/c1?limit=20', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('rethrows AbortError from fetch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
    );
    await expect(
      fetchConversation('sess', 'c1', { signal: new AbortController().signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('wraps a non-AbortError as AbortError when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(
      fetchConversation('sess', 'c1', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('postConversationInvoice', () => {
  it('returns pr, amountSats, and messageId', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21, messageId: 'gift-1' },
    });
    await expect(postConversationInvoice('sess', 'c1', 21, 'Thanks')).resolves.toEqual({
      pr: 'lnbc21n1test',
      amountSats: 21,
      messageId: 'gift-1',
    });
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
      text: 'Thanks',
    });
  });

  it('omits empty text from the invoice body', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21, messageId: 'gift-1' },
    });
    await postConversationInvoice('sess', 'c1', 21, '');
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
    });
  });

  it('sends the four shown amounts with the invoice', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { pr: 'lnbc21n1test', amountSats: 21, messageId: 'gift-1' },
    });
    const shown = {
      amountUsd: '5.00',
      amountChf: null,
      amountEur: '4.50',
      amountPhp: '280.00',
    };
    await postConversationInvoice('sess', 'c1', 21, 'Thanks', shown);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      sats: 21,
      text: 'Thanks',
      ...shown,
    });
  });

  it('throws MissingRequirementsError on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'missing_requirements', missing: ['name'] },
    });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toBeInstanceOf(
      MissingRequirementsError,
    );
  });

  it('falls back when a 409 body is not missing_requirements', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'conflict' } });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('falls back when a 409 body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on 429', async () => {
    stubFetch({ ok: false, status: 429, body: { error: 'Too many payments' } });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow('Too many payments');
  });

  it('falls back when a 429 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 429, body: {} });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on 400', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: "The author's wallet cannot receive this Bitcoin payment" },
    });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      "The author's wallet cannot receive this Bitcoin payment",
    );
  });

  it('throws on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on 503', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws on other non-ok statuses', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toThrow(
      'Could not start the Bitcoin payment',
    );
  });

  it('throws WalletRequiredError on a 400 with code wallet_required', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'wallet required', code: 'wallet_required' },
    });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toBeInstanceOf(
      WalletRequiredError,
    );
  });

  it('throws CannotReceiveError on a 400 with code cannot_receive', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: { error: 'cannot receive', code: 'cannot_receive' },
    });
    await expect(postConversationInvoice('sess', 'c1', 21)).rejects.toBeInstanceOf(
      CannotReceiveError,
    );
  });
});

describe('postConversationMessage', () => {
  it('posts the text and returns the message', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: conversationMessage });
    await expect(postConversationMessage('sess', 'conv-1', 'Hello')).resolves.toEqual(
      conversationMessage,
    );
    expect(fetchMock).toHaveBeenCalledWith('/conversations/conv-1', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello' }),
    });
  });

  it('throws the api error on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Text must be 1–8000 characters' } });
    await expect(postConversationMessage('sess', 'c1', '')).rejects.toThrow(
      'Text must be 1–8000 characters',
    );
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(postConversationMessage('sess', 'c1', 'x')).rejects.toThrow(
      'Could not send your message',
    );
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(postConversationMessage('sess', 'c1', 'x')).rejects.toThrow(
      'Could not send your message',
    );
  });

  it('posts photos with the first still duplicated as photo', async () => {
    const stills = [
      { contentType: 'image/jpeg', data: 'aaa' },
      { contentType: 'image/png', data: 'bbb' },
    ];
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...conversationMessage, hasPhoto: true, photoCount: 2 },
    });
    await expect(postConversationMessage('sess', 'conv-1', 'Hi', stills)).resolves.toEqual({
      ...conversationMessage,
      hasPhoto: true,
      photoCount: 2,
    });
    expect(fetchMock).toHaveBeenCalledWith('/conversations/conv-1', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hi', photo: stills[0], photos: stills }),
    });
  });

  it('sends a capture time and drops a blank one', async () => {
    const stills = [
      { contentType: 'image/jpeg', data: 'aaa', takenAt: '2026-09-22T11:40:00+08:00' },
      { contentType: 'image/png', data: 'bbb', takenAt: '' },
    ];
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...conversationMessage, hasPhoto: true, photoCount: 2 },
    });
    await expect(postConversationMessage('sess', 'conv-1', 'Hi', stills)).resolves.toEqual({
      ...conversationMessage,
      hasPhoto: true,
      photoCount: 2,
    });
    expect(fetchMock).toHaveBeenCalledWith('/conversations/conv-1', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Hi',
        photo: { contentType: 'image/jpeg', data: 'aaa', takenAt: '2026-09-22T11:40:00+08:00' },
        photos: [
          { contentType: 'image/jpeg', data: 'aaa', takenAt: '2026-09-22T11:40:00+08:00' },
          { contentType: 'image/png', data: 'bbb' },
        ],
      }),
    });
  });
});

describe('fetchConversationMessagePhoto', () => {
  it('fetches index 0 from /photo', async () => {
    const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => blob,
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchConversationMessagePhoto('sess', 'c1', 'm1')).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/conversations/c1/messages/m1/photo', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('fetches extra stills from /photo/n.jpg', async () => {
    const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => blob,
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchConversationMessagePhoto('sess', 'c1', 'm1', 2)).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith('/conversations/c1/messages/m1/photo/2.jpg', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy when empty or not ok', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob([]),
      }),
    );
    await expect(fetchConversationMessagePhoto('sess', 'c1', 'm1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        blob: async () => new Blob(['x']),
      }),
    );
    await expect(fetchConversationMessagePhoto('sess', 'c1', 'm1')).rejects.toThrow(
      'Could not load messages. Please try again.',
    );
  });
});

describe('openConversation', () => {
  it('posts forumMessageId and returns the thread', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: conversation });
    await expect(openConversation('sess', 'note-1')).resolves.toEqual(conversation);
    expect(fetchMock).toHaveBeenCalledWith('/conversations', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ forumMessageId: 'note-1' }),
    });
  });

  it('throws the api error on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Cannot message yourself' } });
    await expect(openConversation('sess', 'note-1')).rejects.toThrow('Cannot message yourself');
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(openConversation('sess', 'note-1')).rejects.toThrow('Could not send your message');
  });

  it('throws on a non-400 non-ok response', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(openConversation('sess', 'note-1')).rejects.toThrow('Could not send your message');
  });
});

const notification = {
  id: 'n1',
  type: 'forum_reply' as const,
  parentId: 'p1',
  replyId: 'r1',
  name: 'Bob',
  text: 'Nice post',
  createdAt: '2026-08-28T12:00:00.000Z',
  readAt: null as string | null,
  personal: true,
};

describe('fetchNotifications', () => {
  it('returns the list and sends the bearer header', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { notifications: [notification], unreadCount: 1 },
    });
    await expect(fetchNotifications('sess')).resolves.toEqual({
      notifications: [notification],
      unreadCount: 1,
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/notifications', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'unavailable' } });
    await expect(fetchNotifications('sess')).rejects.toThrow(
      'Could not load notifications. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { notifications: [], unreadCount: -1 } });
    await expect(fetchNotifications('sess')).rejects.toThrow(
      'Could not load notifications. Please try again.',
    );
  });
});

describe('markConversationRead', () => {
  it('posts and encodes the id', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { ok: true } });
    await expect(markConversationRead('sess', 'a/b')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/conversations/a%2Fb/read', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(markConversationRead('sess', 'c1')).rejects.toThrow(
      'Could not mark conversation as read',
    );
  });
});

describe('markNotificationRead', () => {
  it('posts and encodes the id', async () => {
    const read = { ...notification, readAt: '2026-08-28T13:00:00.000Z' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: read });
    await expect(markNotificationRead('sess', 'a/b')).resolves.toEqual(read);
    expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/a%2Fb/read', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(markNotificationRead('sess', 'n1')).rejects.toThrow(
      'Could not mark notification as read',
    );
  });

  it('sends the push endpoint when this browser has one', async () => {
    const read = { ...notification, readAt: '2026-08-28T13:00:00.000Z' };
    const registration = {
      pushManager: {
        getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example/sub' }),
      },
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      const fetchMock = stubFetch({ ok: true, status: 200, body: read });
      await expect(markNotificationRead('sess', 'n1')).resolves.toEqual(read);
      expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/n1/read', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sess',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ endpoint: 'https://push.example/sub' }),
      });
    } finally {
      restoreNavigator();
    }
  });
});

describe('markNotificationsReadForMessage', () => {
  it('posts the message id without an endpoint when service workers are unavailable', async () => {
    const restoreNavigator = installNavigator({});
    try {
      const fetchMock = stubFetch({ ok: true, status: 200, body: { ok: true } });
      await expect(markNotificationsReadForMessage('sess', 'm1')).resolves.toEqual({
        ok: true,
        tags: [],
      });
      expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/read-by-message', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sess',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messageId: 'm1' }),
      });
    } finally {
      restoreNavigator();
    }
  });

  it('posts the push endpoint and closes notifications for returned tags', async () => {
    const matchingClose = vi.fn();
    const otherClose = vi.fn();
    const registration = {
      pushManager: {
        getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example/sub' }),
      },
      getNotifications: vi.fn().mockResolvedValue([
        { tag: 'forum_post:m1', close: matchingClose },
        { tag: 'forum_post:m2', close: otherClose },
      ]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      const fetchMock = stubFetch({
        ok: true,
        status: 200,
        body: { ok: true, tags: ['forum_post:m1'] },
      });
      await expect(markNotificationsReadForMessage('sess', 'm1')).resolves.toEqual({
        ok: true,
        tags: ['forum_post:m1'],
      });
      expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/read-by-message', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sess',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messageId: 'm1', endpoint: 'https://push.example/sub' }),
      });
      expect(matchingClose).toHaveBeenCalledTimes(1);
      expect(otherClose).not.toHaveBeenCalled();
    } finally {
      restoreNavigator();
    }
  });

  it('throws visitor copy on a non-ok response', async () => {
    const restoreNavigator = installNavigator({});
    try {
      stubFetch({ ok: false, status: 503, body: {} });
      await expect(markNotificationsReadForMessage('sess', 'm1')).rejects.toThrow(
        'Could not mark notification as read',
      );
    } finally {
      restoreNavigator();
    }
  });
});

describe('markVisibleForumNoteRead', () => {
  it('posts the message id without an endpoint when service workers are unavailable', async () => {
    const restoreNavigator = installNavigator({});
    try {
      const fetchMock = stubFetch({ ok: true, status: 200, body: { ok: true } });
      await expect(markVisibleForumNoteRead('sess', 'm1')).resolves.toEqual({
        ok: true,
        tags: [],
      });
      expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/read-visible', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sess',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messageId: 'm1' }),
      });
    } finally {
      restoreNavigator();
    }
  });

  it('posts the push endpoint and closes notifications for returned tags', async () => {
    const matchingClose = vi.fn();
    const otherClose = vi.fn();
    const registration = {
      pushManager: {
        getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example/sub' }),
      },
      getNotifications: vi.fn().mockResolvedValue([
        { tag: 'forum_post:m1', close: matchingClose },
        { tag: 'forum_post:m2', close: otherClose },
      ]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      const fetchMock = stubFetch({
        ok: true,
        status: 200,
        body: { ok: true, tags: ['forum_post:m1'] },
      });
      await expect(markVisibleForumNoteRead('sess', 'm1')).resolves.toEqual({
        ok: true,
        tags: ['forum_post:m1'],
      });
      expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/read-visible', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sess',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messageId: 'm1', endpoint: 'https://push.example/sub' }),
      });
      expect(matchingClose).toHaveBeenCalledTimes(1);
      expect(otherClose).not.toHaveBeenCalled();
    } finally {
      restoreNavigator();
    }
  });

  it('throws visitor copy on a non-ok response', async () => {
    const restoreNavigator = installNavigator({});
    try {
      stubFetch({ ok: false, status: 503, body: {} });
      await expect(markVisibleForumNoteRead('sess', 'm1')).rejects.toThrow(
        'Could not mark notification as read',
      );
    } finally {
      restoreNavigator();
    }
  });
});

describe('markAllNotificationsRead', () => {
  it('posts without a JSON body', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { ok: true } });
    await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/read-all', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('does not close local notifications when tags are missing', async () => {
    const close = vi.fn();
    const registration = {
      pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
      getNotifications: vi.fn().mockResolvedValue([{ tag: 'forum_post:m1', close }]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      stubFetch({ ok: true, status: 200, body: { ok: true } });
      await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
      expect(close).not.toHaveBeenCalled();
    } finally {
      restoreNavigator();
    }
  });

  it('closes local notifications for returned tags', async () => {
    const matchingClose = vi.fn();
    const otherClose = vi.fn();
    const registration = {
      pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
      getNotifications: vi.fn().mockResolvedValue([
        { tag: 'forum_post:m1', close: matchingClose },
        { tag: 'forum_post:m2', close: otherClose },
      ]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      stubFetch({ ok: true, status: 200, body: { ok: true, tags: ['forum_post:m1'] } });
      await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
      expect(matchingClose).toHaveBeenCalledTimes(1);
      expect(otherClose).not.toHaveBeenCalled();
    } finally {
      restoreNavigator();
    }
  });

  it('does not close local notifications when tags are not an array', async () => {
    const close = vi.fn();
    const registration = {
      pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
      getNotifications: vi.fn().mockResolvedValue([{ tag: 'forum_post:m1', close }]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      stubFetch({ ok: true, status: 200, body: { ok: true, tags: 'forum_post:m1' } });
      await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
      expect(close).not.toHaveBeenCalled();
    } finally {
      restoreNavigator();
    }
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(markAllNotificationsRead('sess')).rejects.toThrow(
      'Could not mark notifications as read',
    );
  });

  it('sends the push endpoint when this browser has one', async () => {
    const registration = {
      pushManager: {
        getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example/sub' }),
      },
      getNotifications: vi.fn().mockResolvedValue([]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      const fetchMock = stubFetch({ ok: true, status: 200, body: { ok: true, tags: [] } });
      await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledWith('/forum/notifications/read-all', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sess',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ endpoint: 'https://push.example/sub' }),
      });
    } finally {
      restoreNavigator();
    }
  });

  it('ignores a body that is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new Error('not json')),
      }),
    );
    await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
  });

  it('closes only string tags', async () => {
    const close = vi.fn();
    const registration = {
      pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
      getNotifications: vi.fn().mockResolvedValue([{ tag: 'forum_post:m1', close }]),
    };
    const restoreNavigator = installNavigator({
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    });
    try {
      stubFetch({ ok: true, status: 200, body: { ok: true, tags: [1, 'forum_post:m1'] } });
      await expect(markAllNotificationsRead('sess')).resolves.toBeUndefined();
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      restoreNavigator();
    }
  });
});

describe('fetchVapidPublicKey', () => {
  it('returns the public key and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { publicKey: 'BAAAA' } });
    await expect(fetchVapidPublicKey('sess')).resolves.toBe('BAAAA');
    expect(fetchMock).toHaveBeenCalledWith('/push/vapid-public', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws when push is not configured', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Push is not configured' } });
    await expect(fetchVapidPublicKey('sess')).rejects.toThrow('Push is not configured');
  });

  it('throws on other non-ok responses', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchVapidPublicKey('sess')).rejects.toThrow(
      'Failed to fetch VAPID public key: 401',
    );
  });

  it('throws when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { publicKey: '' } });
    await expect(fetchVapidPublicKey('sess')).rejects.toThrow();
  });
});

describe('postPushSubscription', () => {
  const sub = {
    endpoint: 'https://push.example/sub',
    keys: { p256dh: 'p256', auth: 'auth' },
  };

  it('posts the subscription and validates the response', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { endpoint: sub.endpoint, createdAt: '2026-08-30T00:00:00.000Z' },
    });
    await expect(postPushSubscription('sess', sub)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/me/push-subscriptions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(sub),
    });
  });

  it('throws when push is not configured', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Push is not configured' } });
    await expect(postPushSubscription('sess', sub)).rejects.toThrow('Push is not configured');
  });

  it('throws the api error message on a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Invalid subscription' } });
    await expect(postPushSubscription('sess', sub)).rejects.toThrow('Invalid subscription');
  });

  it('throws a fallback when a 400 body has no error string', async () => {
    stubFetch({ ok: false, status: 400, body: { nope: true } });
    await expect(postPushSubscription('sess', sub)).rejects.toThrow('Invalid subscription');
  });

  it('throws on other non-ok responses', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postPushSubscription('sess', sub)).rejects.toThrow(
      'Could not save push subscription',
    );
  });
});

describe('deletePushSubscription', () => {
  it('deletes the endpoint', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { ok: true } });
    await expect(
      deletePushSubscription('sess', 'https://push.example/sub'),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/me/push-subscriptions', {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ endpoint: 'https://push.example/sub' }),
    });
  });

  it('treats 404 as success', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(
      deletePushSubscription('sess', 'https://push.example/sub'),
    ).resolves.toBeUndefined();
  });

  it('throws when push is not configured', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Push is not configured' } });
    await expect(deletePushSubscription('sess', 'https://push.example/sub')).rejects.toThrow(
      'Push is not configured',
    );
  });

  it('throws on other non-ok responses', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(deletePushSubscription('sess', 'https://push.example/sub')).rejects.toThrow(
      'Could not remove push subscription',
    );
  });
});

const passkeyAccount = { ...account, linkingKey: null };
const passkeyBegin = { challengeId: 'ch'.repeat(16), options: { challenge: 'aa' } };
const passkeySession = { token: 'tok', account: passkeyAccount };

const recoveryBeginBody = {
  sparkPubkey: `02${'a'.repeat(64)}`,
  lookup: {
    signature: `30440220${'ab'.repeat(32)}0220${'cd'.repeat(32)}`,
    timestamp: 1_761_700_000,
  },
};
const recoveryFinishBody = {
  challengeId: 'ch'.repeat(16),
  credential: { id: 'cred-new', type: 'public-key' },
  newSparkPubkey: `03${'b'.repeat(64)}`,
  signature: { pubkey: `02${'a'.repeat(64)}`, signature: 'c'.repeat(128) },
};

describe('startPasskeyRegistration', () => {
  it('returns the validated begin payload', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRegistration()).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/begin', {
      method: 'POST',
      headers: { 'X-App-Build': BUILD },
    });
  });

  it('posts JSON viewKey when provided', async () => {
    const viewKey = 'a'.repeat(64);
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRegistration(viewKey)).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/begin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify({ viewKey }),
    });
  });

  it('posts JSON name when provided without a viewKey', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRegistration(undefined, 'ada')).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/begin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify({ name: 'ada' }),
    });
  });

  it('ignores name when viewKey is non-empty', async () => {
    const viewKey = 'a'.repeat(64);
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRegistration(viewKey, 'ada')).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/begin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify({ viewKey }),
    });
  });

  it('posts JSON name when viewKey is empty', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRegistration('', 'ada')).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/begin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify({ name: 'ada' }),
    });
  });

  it('posts with no body when name is empty', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRegistration(undefined, '')).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/begin', {
      method: 'POST',
      headers: { 'X-App-Build': BUILD },
    });
  });

  it('throws the exact invalid-username string on 400', async () => {
    stubFetch({
      ok: false,
      status: 400,
      body: {
        error: 'Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot',
      },
    });
    await expect(startPasskeyRegistration(undefined, 'ada')).rejects.toThrow(
      'Username must be 1–32 characters of a-z, 0-9, hyphen, underscore, or dot',
    );
  });

  it('throws the exact taken-username string on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'Username is already in use' },
    });
    await expect(startPasskeyRegistration(undefined, 'ada')).rejects.toThrow(
      'Username is already in use',
    );
  });

  it('throws the body error on 409', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'This profile already has a passkey' },
    });
    await expect(startPasskeyRegistration('a'.repeat(64))).rejects.toThrow(
      'This profile already has a passkey',
    );
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(startPasskeyRegistration()).rejects.toThrow(
      'Failed to start passkey registration: 500',
    );
  });
});

describe('finishPasskeyRegistration', () => {
  it('posts the credential and returns a session', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeySession });
    await expect(finishPasskeyRegistration('ch', { id: 'cred' })).resolves.toEqual(passkeySession);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/register/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify({ challengeId: 'ch', credential: { id: 'cred' } }),
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toThrow(
      'Failed to finish passkey registration: 400',
    );
  });

  it('throws WrongAccountError on 403 with the duplicate-account body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: WRONG_ACCOUNT_ERROR } });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toBeInstanceOf(WrongAccountError);
  });

  it('throws the generic finish error on 403 with another body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'forbidden' } });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toThrow(
      'Failed to finish passkey registration: 403',
    );
  });

  it('throws the exact taken-username string on 409', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'Username is already in use' } });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toThrow('Username is already in use');
  });

  it('throws the generic finish error on 409 with another body', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'This profile already has a passkey' } });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toThrow(
      'Failed to finish passkey registration: 409',
    );
  });

  it('throws the generic finish error on 409 without an error string', async () => {
    stubFetch({ ok: false, status: 409, body: {} });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toThrow(
      'Failed to finish passkey registration: 409',
    );
  });
});

describe('startPasskeyAuthentication', () => {
  it('returns the validated begin payload', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyAuthentication()).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/authenticate/begin', {
      method: 'POST',
      headers: { 'X-App-Build': BUILD },
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(startPasskeyAuthentication()).rejects.toThrow(
      'Failed to start passkey authentication: 500',
    );
  });
});

describe('finishPasskeyAuthentication', () => {
  it('posts the credential and returns a session', async () => {
    stubFetch({ ok: true, status: 200, body: passkeySession });
    await expect(finishPasskeyAuthentication('ch', { id: 'cred' })).resolves.toEqual(
      passkeySession,
    );
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(finishPasskeyAuthentication('ch', {})).rejects.toThrow(
      'Failed to finish passkey authentication: 400',
    );
  });

  it('throws WrongAccountError on 403 with the duplicate-account body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: WRONG_ACCOUNT_ERROR } });
    await expect(finishPasskeyAuthentication('ch', {})).rejects.toBeInstanceOf(WrongAccountError);
  });

  it('throws the generic finish error on 403 with another body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'forbidden' } });
    await expect(finishPasskeyAuthentication('ch', {})).rejects.toThrow(
      'Failed to finish passkey authentication: 403',
    );
  });

  it('throws UnknownCredentialError on 400 with the unknown-credential body', async () => {
    stubFetch({ ok: false, status: 400, body: { error: UNKNOWN_CREDENTIAL_ERROR } });
    const error = await finishPasskeyAuthentication('ch', {}).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(UnknownCredentialError);
    expect(isUnknownCredentialError(error)).toBe(true);
  });

  it('throws the generic finish error on 400 with another error string', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'expired challenge' } });
    const error = await finishPasskeyAuthentication('ch', {}).catch((err: unknown) => err);
    expect(error).toEqual(new Error('Failed to finish passkey authentication: 400'));
    expect(isUnknownCredentialError(error)).toBe(false);
  });

  it('throws RecoveryPendingError on 409 recovery_pending, before any other check', async () => {
    stubFetch({
      ok: false,
      status: 409,
      body: { error: 'Recovery is not finished', code: 'recovery_pending' },
    });
    const error = await finishPasskeyAuthentication('ch', {}).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(RecoveryPendingError);
    expect((error as Error).name).toBe('RecoveryPendingError');
    expect((error as Error).message).toBe('recovery_pending');
    expect(isUnknownCredentialError(error)).toBe(false);
  });

  it('keeps the generic finish error on 409 with another code', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'Conflict', code: 'other' } });
    const error = await finishPasskeyAuthentication('ch', {}).catch((err: unknown) => err);
    expect(error).toEqual(new Error('Failed to finish passkey authentication: 409'));
  });

  it('keeps the generic finish error for recovery_pending on another status', async () => {
    stubFetch({ ok: false, status: 400, body: { code: 'recovery_pending' } });
    const error = await finishPasskeyAuthentication('ch', {}).catch((err: unknown) => err);
    expect(error).not.toBeInstanceOf(RecoveryPendingError);
    expect(error).toEqual(new Error('Failed to finish passkey authentication: 400'));
  });
});

describe('passkey login refusals', () => {
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['startPasskeyRegistration', () => startPasskeyRegistration()],
    ['finishPasskeyRegistration', () => finishPasskeyRegistration('ch', {})],
    ['startPasskeyAuthentication', () => startPasskeyAuthentication()],
    ['finishPasskeyAuthentication', () => finishPasskeyAuthentication('ch', {})],
    ['startPasskeyRecovery', () => startPasskeyRecovery(recoveryBeginBody)],
    ['finishPasskeyRecovery', () => finishPasskeyRecovery(recoveryFinishBody)],
  ];

  /** The api answers `logins_closed` on these steps only, never on authenticate begin. */
  const closedSteps = steps.filter(([name]) => name !== 'startPasskeyAuthentication');

  it.each(closedSteps)('%s throws LoginsClosedError on 503 logins_closed', async (_name, run) => {
    stubFetch({
      ok: false,
      status: 503,
      body: {
        error: 'Logins are paused for an update. Try again later.',
        code: LOGINS_CLOSED_CODE,
      },
    });
    const error = await run().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(LoginsClosedError);
    expect((error as Error).message).toBe('logins_closed');
  });

  it.each(steps)('%s throws AppOutdatedError on 403 app_outdated', async (_name, run) => {
    stubFetch({
      ok: false,
      status: 403,
      body: { error: 'A new app version is ready. Reload the page.', code: APP_OUTDATED_CODE },
    });
    const error = await run().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(AppOutdatedError);
    expect((error as Error).message).toBe('app_outdated');
  });

  /**
   * Installs a real `Response` per call, so a body read by the refusal check
   * on the original instead of a clone leaves the caller an already-read body.
   */
  function stubRealResponse(status: number, body: unknown): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    );
  }

  it('startPasskeyRegistration still reads the api error of a plain 403 after the check', async () => {
    stubRealResponse(403, { error: 'Registration is not allowed here' });
    await expect(startPasskeyRegistration()).rejects.toThrow('Registration is not allowed here');
  });

  it('startPasskeyRegistration still reads the api error of a plain 503 after the check', async () => {
    stubRealResponse(503, { error: 'Try again shortly' });
    await expect(startPasskeyRegistration()).rejects.toThrow('Try again shortly');
  });

  it('finishPasskeyRegistration still reads the wrong-account 403 after the check', async () => {
    stubRealResponse(403, { error: WRONG_ACCOUNT_ERROR });
    await expect(finishPasskeyRegistration('ch', {})).rejects.toBeInstanceOf(WrongAccountError);
  });

  it('finishPasskeyAuthentication still reads the wrong-account 403 after the check', async () => {
    stubRealResponse(403, { error: WRONG_ACCOUNT_ERROR });
    await expect(finishPasskeyAuthentication('ch', {})).rejects.toBeInstanceOf(WrongAccountError);
  });

  it('startPasskeyRecovery still reads the wrong-account 403 after the check', async () => {
    stubRealResponse(403, { error: WRONG_ACCOUNT_ERROR });
    await expect(startPasskeyRecovery(recoveryBeginBody)).rejects.toBeInstanceOf(WrongAccountError);
  });

  it('finishPasskeyRecovery still reads the wrong-account 403 after the check', async () => {
    stubRealResponse(403, { error: WRONG_ACCOUNT_ERROR });
    await expect(finishPasskeyRecovery(recoveryFinishBody)).rejects.toBeInstanceOf(
      WrongAccountError,
    );
  });

  it('finishPasskeyRecovery still reads a challenge 400 after the check', async () => {
    stubRealResponse(400, { error: 'Challenge expired' });
    await expect(finishPasskeyRecovery(recoveryFinishBody)).rejects.toMatchObject({
      kind: 'challenge',
    });
  });

  it('finishPasskeyRecovery still reads the exact key-in-use 409 text after the code check', async () => {
    stubRealResponse(409, { error: 'Wallet key is already in use', code: 'other' });
    await expect(finishPasskeyRecovery(recoveryFinishBody)).rejects.toMatchObject({
      kind: 'key_in_use',
    });
  });

  it('finishPasskeyRecovery reads the recovery_key_in_use 409 code', async () => {
    stubRealResponse(409, { error: 'Refused', code: 'recovery_key_in_use' });
    await expect(finishPasskeyRecovery(recoveryFinishBody)).rejects.toMatchObject({
      kind: 'key_in_use',
    });
  });

  it('startPasskeyRecovery still reads the recovery_done 409 code', async () => {
    stubRealResponse(409, { error: 'Already recovered', code: 'recovery_done' });
    await expect(startPasskeyRecovery(recoveryBeginBody)).rejects.toMatchObject({ kind: 'done' });
  });

  it('finishPasskeyAuthentication still reads the recovery_pending 409 code', async () => {
    stubRealResponse(409, { error: 'Recovery is not finished', code: 'recovery_pending' });
    await expect(finishPasskeyAuthentication('ch', {})).rejects.toBeInstanceOf(
      RecoveryPendingError,
    );
  });

  it.each(closedSteps)(
    '%s keeps the generic failure for logins_closed on 403',
    async (_name, run) => {
      stubFetch({ ok: false, status: 403, body: { code: LOGINS_CLOSED_CODE } });
      const closedOn403 = await run().then(
        () => null,
        (err: unknown) => err,
      );
      expect(closedOn403).toBeInstanceOf(Error);
      expect(closedOn403).not.toBeInstanceOf(LoginsClosedError);
      expect(closedOn403).not.toBeInstanceOf(AppOutdatedError);
    },
  );

  it('startPasskeyAuthentication keeps the generic failure for another 403 code', async () => {
    stubFetch({ ok: false, status: 403, body: { code: 'other_forbidden' } });
    const error = await startPasskeyAuthentication().then(
      () => null,
      (err: unknown) => err,
    );
    expect(error).toEqual(new Error('Failed to start passkey authentication: 403'));
  });

  it.each(steps)('%s keeps the generic failure for app_outdated on 503', async (_name, run) => {
    stubFetch({ ok: false, status: 503, body: { code: APP_OUTDATED_CODE } });
    const outdatedOn503 = await run().then(
      () => null,
      (err: unknown) => err,
    );
    expect(outdatedOn503).toBeInstanceOf(Error);
    expect(outdatedOn503).not.toBeInstanceOf(AppOutdatedError);
    expect(outdatedOn503).not.toBeInstanceOf(LoginsClosedError);
  });

  it.each(steps)(
    '%s keeps the generic failure for a 503 without a JSON body',
    async (_name, run) => {
      const fake = {
        ok: false,
        status: 503,
        json: () => Promise.reject(new Error('not json')),
        clone: () => fake,
      };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fake as unknown as Response));
      const error = await run().then(
        () => null,
        (err: unknown) => err,
      );
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(LoginsClosedError);
    },
  );

  it.each(steps)('%s keeps the generic failure for a null body', async (_name, run) => {
    stubFetch({ ok: false, status: 503, body: null });
    const error = await run().then(
      () => null,
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LoginsClosedError);
  });

  it('sends X-App-Build on authenticate finish', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeySession });
    await finishPasskeyAuthentication('ch', { id: 'cred' });
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/authenticate/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify({ challengeId: 'ch', credential: { id: 'cred' } }),
    });
  });
});

describe('RecoveryError', () => {
  it('carries its kind in a fixed message', () => {
    const error = new RecoveryError('key_in_use');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('RecoveryError');
    expect(error.kind).toBe('key_in_use');
    expect(error.message).toBe('recovery_key_in_use');
  });
});

/** Resolves the rejection of a call, or `null` when it resolved. */
async function rejection(run: Promise<unknown>): Promise<unknown> {
  return run.then(
    () => null,
    (err: unknown) => err,
  );
}

describe('startPasskeyRecovery', () => {
  const begin = { ...passkeyBegin, accountId: 'acc_1', username: 'ada' };

  it('posts only the key and the lookup with X-App-Build and returns the begin', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: begin });
    await expect(
      startPasskeyRecovery({ ...recoveryBeginBody, words: 'secret' } as typeof recoveryBeginBody),
    ).resolves.toEqual(begin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/recovery/begin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify(recoveryBeginBody),
    });
  });

  it('throws on a begin without the account', async () => {
    stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeyRecovery(recoveryBeginBody)).rejects.toThrow();
  });

  it.each([
    [404, { error: 'Not found' }, 'not_found'],
    [409, { error: 'Already recovered', code: 'recovery_done' }, 'done'],
    [409, { error: 'Needs an operator', code: 'recovery_operator' }, 'operator'],
    [409, { error: 'Conflict', code: 'other' }, 'invalid'],
    [409, null, 'invalid'],
    [400, { error: 'Expected a JSON body with sparkPubkey and lookup' }, 'invalid'],
    [403, { error: 'forbidden' }, 'invalid'],
    [503, { error: 'Lightning address service is unavailable' }, 'unavailable'],
    [502, { error: 'Upstream api unreachable' }, 'unavailable'],
    [500, { error: 'Server auth is not configured' }, 'unavailable'],
    [429, { error: 'Too many requests' }, 'unavailable'],
  ])('maps %i %j to RecoveryError %s', async (status, body, kind) => {
    stubFetch({ ok: false, status, body });
    const error = await rejection(startPasskeyRecovery(recoveryBeginBody));
    expect(error).toBeInstanceOf(RecoveryError);
    expect((error as RecoveryError).kind).toBe(kind);
  });

  it('throws WrongAccountError on 403 with the duplicate-account body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: WRONG_ACCOUNT_ERROR } });
    await expect(startPasskeyRecovery(recoveryBeginBody)).rejects.toBeInstanceOf(WrongAccountError);
  });
});

describe('finishPasskeyRecovery', () => {
  it('posts only the documented fields with X-App-Build and resolves on 200', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { status: 'pending' } });
    await expect(
      finishPasskeyRecovery({
        ...recoveryFinishBody,
        prfFirst: 'secret',
      } as typeof recoveryFinishBody),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/recovery/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Build': BUILD },
      body: JSON.stringify(recoveryFinishBody),
    });
  });

  it.each([
    [400, { error: 'Unknown or expired challenge' }, 'challenge'],
    [400, { error: 'Challenge expired' }, 'challenge'],
    [400, { error: 'Challenge already used' }, 'challenge'],
    [400, { error: 'Invalid recovery signature' }, 'invalid'],
    [400, { error: 'A recovery is already pending' }, 'invalid'],
    [400, null, 'invalid'],
    [409, { error: 'A recovery is already pending' }, 'pending'],
    [409, { error: 'Wallet key is already in use' }, 'key_in_use'],
    [409, { error: 'Wallet key is already in use', code: 'recovery_key_in_use' }, 'key_in_use'],
    [409, { error: 'Refused', code: 'recovery_key_in_use' }, 'key_in_use'],
    [409, { code: 'recovery_key_in_use' }, 'key_in_use'],
    [409, { error: 'Wallet key is in use' }, 'invalid'],
    [409, { error: 'Refused', code: 'recovery_done' }, 'invalid'],
    [409, { error: 'Refused', code: 'recovery_key' }, 'invalid'],
    [400, { error: 'Refused', code: 'recovery_key_in_use' }, 'invalid'],
    [409, { error: 'Challenge already used' }, 'invalid'],
    [409, { error: 'Conflict' }, 'invalid'],
    [403, { error: 'forbidden' }, 'invalid'],
    [503, { error: 'Lightning address service is unavailable' }, 'unavailable'],
    [502, { error: 'Upstream api unreachable' }, 'unavailable'],
    [500, { error: 'Server auth is not configured' }, 'unavailable'],
    [429, { error: 'Too many requests' }, 'unavailable'],
  ])('maps %i %j to RecoveryError %s', async (status, body, kind) => {
    stubFetch({ ok: false, status, body });
    const error = await rejection(finishPasskeyRecovery(recoveryFinishBody));
    expect(error).toBeInstanceOf(RecoveryError);
    expect((error as RecoveryError).kind).toBe(kind);
  });

  it('throws WrongAccountError on 403 with the duplicate-account body', async () => {
    stubFetch({ ok: false, status: 403, body: { error: WRONG_ACCOUNT_ERROR } });
    await expect(finishPasskeyRecovery(recoveryFinishBody)).rejects.toBeInstanceOf(
      WrongAccountError,
    );
  });
});

describe('putRecoveryShare', () => {
  const share = { sparkPubkey: `02${'a'.repeat(64)}`, share: 'academic acid '.repeat(10).trim() };

  it('puts only the key and the share with the Bearer and returns the account', async () => {
    const updated = { ...account, socialRecoverySetUp: true };
    const fetchMock = stubFetch({ ok: true, status: 200, body: updated });
    await expect(
      putRecoveryShare('sess', { ...share, phrase: 'secret' } as typeof share),
    ).resolves.toEqual(updated);
    expect(fetchMock).toHaveBeenCalledWith('/me/recovery-share', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify(share),
    });
  });

  it.each([
    [409, { error: 'Wallet changed' }, 'key_in_use'],
    [409, { error: 'Wallet is not connected' }, 'key_in_use'],
    [503, { error: 'Social recovery is unavailable' }, 'unavailable'],
    [502, { error: 'Upstream api unreachable' }, 'unavailable'],
    [429, { error: 'Too many requests' }, 'unavailable'],
    [400, { error: 'Expected a JSON body with sparkPubkey and a recovery share' }, 'invalid'],
    [401, { error: 'Unauthorized' }, 'invalid'],
    [404, { error: 'Not found' }, 'invalid'],
  ])('maps %i %j to RecoveryError %s', async (status, body, kind) => {
    stubFetch({ ok: false, status, body });
    const error = await rejection(putRecoveryShare('sess', share));
    expect(error).toBeInstanceOf(RecoveryError);
    expect((error as RecoveryError).kind).toBe(kind);
  });

  it('throws on a body that is not an account', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'x' } });
    const error = await rejection(putRecoveryShare('sess', share));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RecoveryError);
  });
});

describe('fetchPreviousWallets', () => {
  const wallet = {
    sparkPubkey: `02${'a'.repeat(64)}`,
    sparkAddress: 'spark1abc',
    replacedAt: 1_761_700_000_000,
    balanceSats: null,
  };

  it('reads the list with the Bearer', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { wallets: [wallet] } });
    await expect(fetchPreviousWallets('sess')).resolves.toEqual([wallet]);
    expect(fetchMock).toHaveBeenCalledWith('/me/previous-wallets', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws Unauthorized on 401', async () => {
    stubFetch({ ok: false, status: 401, body: { error: 'Unauthorized' } });
    await expect(fetchPreviousWallets('sess')).rejects.toThrow('Unauthorized');
  });

  it('throws the unavailable error on any other failure', async () => {
    stubFetch({ ok: false, status: 503, body: { error: 'Wallet data is unavailable' } });
    await expect(fetchPreviousWallets('sess')).rejects.toThrow('Previous wallets are unavailable');
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(fetchPreviousWallets('sess')).rejects.toThrow('Previous wallets are unavailable');
  });

  it('throws on a body that fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { wallets: [{ ...wallet, balanceSats: -1 }] } });
    await expect(fetchPreviousWallets('sess')).rejects.toThrow();
  });
});

describe('deletePreviousWallet', () => {
  it('deletes the encoded key with the Bearer and resolves on 204', async () => {
    const fetchMock = stubFetch({ ok: true, status: 204, body: null });
    await expect(deletePreviousWallet('sess', 'a/b')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/me/previous-wallets/a%2Fb', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('resolves on 404: the wallet is already removed, e.g. a repeat after a lost answer', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(deletePreviousWallet('sess', 'key')).resolves.toBeUndefined();
  });

  it.each([200, 401, 502, 503])('throws on status %i', async (status) => {
    stubFetch({ ok: status === 200, status, body: {} });
    await expect(deletePreviousWallet('sess', 'key')).rejects.toThrow(
      'Could not remove the previous wallet',
    );
  });
});

describe('fetchHeldShareBoxes', () => {
  const box = {
    id: 'a'.repeat(32),
    ciphertext: 'AQID',
    updatedAt: '2026-10-30T12:00:00.000Z',
  };

  it('reads the boxes with the Bearer', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { boxes: [box] } });
    await expect(fetchHeldShareBoxes('sess')).resolves.toEqual([box]);
    expect(fetchMock).toHaveBeenCalledWith('/me/held-shares', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws Unauthorized on 401', async () => {
    stubFetch({ ok: false, status: 401, body: { error: 'Unauthorized' } });
    await expect(fetchHeldShareBoxes('sess')).rejects.toThrow('Unauthorized');
  });

  it('throws the unavailable error on any other failure', async () => {
    stubFetch({ ok: false, status: 429, body: { error: 'Too many requests' } });
    await expect(fetchHeldShareBoxes('sess')).rejects.toThrow('Held shares are unavailable');
  });

  it('keeps the owner label of each box, null for a box without one', async () => {
    const labelled = { ...box, ownerAccountId: 'acc_bob' };
    const unlabelled = { ...box, id: 'b'.repeat(32), ownerAccountId: null };
    stubFetch({ ok: true, status: 200, body: { boxes: [labelled, unlabelled] } });
    await expect(fetchHeldShareBoxes('sess')).resolves.toEqual([labelled, unlabelled]);
  });

  it('throws on a body that fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { boxes: [{ ...box, ciphertext: 1 }] } });
    await expect(fetchHeldShareBoxes('sess')).rejects.toThrow();
  });

  it('throws on an owner label that is not a string or null', async () => {
    stubFetch({ ok: true, status: 200, body: { boxes: [{ ...box, ownerAccountId: 7 }] } });
    await expect(fetchHeldShareBoxes('sess')).rejects.toThrow();
  });
});

describe('putHeldShareBox', () => {
  it.each([
    [201, 'created'],
    [200, 'replaced'],
  ] as const)('answers status %i as %s', async (status, stored) => {
    stubFetch({ ok: true, status, body: {} });
    await expect(putHeldShareBox('sess', 'id', 'AQID')).resolves.toBe(stored);
  });

  it('puts the ciphertext under the encoded id with the Bearer', async () => {
    const fetchMock = stubFetch({ ok: true, status: 201, body: {} });
    await expect(putHeldShareBox('sess', 'a/b', 'AQID')).resolves.toBe('created');
    expect(fetchMock).toHaveBeenCalledWith('/me/held-shares/a%2Fb', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ciphertext: 'AQID' }),
    });
  });

  it('sends the owner account id with the ciphertext when given', async () => {
    const fetchMock = stubFetch({ ok: true, status: 201, body: {} });
    await expect(putHeldShareBox('sess', 'id', 'AQID', 'acc_bob')).resolves.toBe('created');
    expect(fetchMock).toHaveBeenCalledWith('/me/held-shares/id', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ciphertext: 'AQID', ownerAccountId: 'acc_bob' }),
    });
  });

  it.each([400, 401, 409, 503])('throws on status %i', async (status) => {
    stubFetch({ ok: false, status, body: {} });
    await expect(putHeldShareBox('sess', 'id', 'AQID')).rejects.toThrow('Could not keep the share');
  });
});

describe('labelHeldShareBox', () => {
  it('puts only the owner account id on the encoded box id with the Bearer', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: {} });
    await expect(labelHeldShareBox('sess', 'a/b', 'acc_bob')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/me/held-shares/a%2Fb/owner', {
      method: 'PUT',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerAccountId: 'acc_bob' }),
    });
  });

  it.each([400, 401, 404, 409, 503])('throws on status %i', async (status) => {
    stubFetch({ ok: false, status, body: {} });
    await expect(labelHeldShareBox('sess', 'id', 'acc_bob')).rejects.toThrow(
      'Could not label the share',
    );
  });
});

describe('deleteHeldShareBox', () => {
  it('deletes the encoded id with the Bearer and resolves on 204', async () => {
    const fetchMock = stubFetch({ ok: true, status: 204, body: null });
    await expect(deleteHeldShareBox('sess', 'a/b')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/me/held-shares/a%2Fb', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it.each([200, 401, 404, 503])('throws on status %i', async (status) => {
    stubFetch({ ok: status === 200, status, body: {} });
    await expect(deleteHeldShareBox('sess', 'id')).rejects.toThrow('Could not delete the share');
  });
});

describe('startPasskeySeed', () => {
  it('returns the validated begin payload', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: passkeyBegin });
    await expect(startPasskeySeed('sess')).resolves.toEqual(passkeyBegin);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/seed/begin', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws on a 409 response', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'Conflict' } });
    await expect(startPasskeySeed('sess')).rejects.toThrow('Failed to start passkey seed: 409');
  });
});

describe('finishPasskeySeed', () => {
  it('returns the owner account body', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: account });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).resolves.toEqual(account);
    expect(fetchMock).toHaveBeenCalledWith('/auth/passkey/seed/finish', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ challengeId: 'ch', credential: { id: 'cred' } }),
    });
  });

  it('reads an owner account nested under account', async () => {
    stubFetch({ ok: true, status: 200, body: { account } });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).resolves.toEqual(account);
  });

  it('rejects a 200 body with account and an extra field', async () => {
    stubFetch({ ok: true, status: 200, body: { account, extra: true } });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).rejects.toThrow();
  });

  it('rejects an object that is not an account', async () => {
    stubFetch({ ok: true, status: 200, body: { nope: true } });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).rejects.toThrow();
  });

  it('rejects a nested body that is not an account', async () => {
    stubFetch({ ok: true, status: 200, body: { account: { nope: true } } });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).rejects.toThrow();
  });

  it('rejects a 200 body that is not an object', async () => {
    stubFetch({ ok: true, status: 200, body: null });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).rejects.toThrow();
  });

  it('rejects a 200 array body', async () => {
    stubFetch({ ok: true, status: 200, body: [] });
    await expect(finishPasskeySeed('sess', 'ch', { id: 'cred' })).rejects.toThrow();
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(finishPasskeySeed('sess', 'ch', {})).rejects.toThrow(
      'Failed to finish passkey seed: 400',
    );
  });
});

describe('postWalletBackupSeen', () => {
  it('returns the updated account', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: account });
    await expect(postWalletBackupSeen('sess')).resolves.toEqual(account);
    expect(fetchMock).toHaveBeenCalledWith('/me/wallet-backup-seen', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(postWalletBackupSeen('sess')).rejects.toThrow('Could not save wallet backup');
  });
});

describe('postPasskeyRenewReport', () => {
  it('posts only the six safe fields', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: account });
    await expect(
      postPasskeyRenewReport('sess', {
        stage: 'ceremony',
        outcome: 'failed',
        errorName: 'NotAllowedError',
        errorCode: null,
        httpStatus: null,
        message: 'The device refused',
      }),
    ).resolves.toEqual(account);
    expect(fetchMock).toHaveBeenCalledWith('/me/passkey-renew/report', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        stage: 'ceremony',
        outcome: 'failed',
        errorName: 'NotAllowedError',
        errorCode: null,
        httpStatus: null,
        message: 'The device refused',
      }),
    });
  });

  it('posts public authenticator facts when they are known', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: account });
    await postPasskeyRenewReport('sess', {
      stage: 'ceremony',
      outcome: 'failed',
      errorName: 'prfUnsupported',
      errorCode: null,
      httpStatus: null,
      message: 'wallet.prfUnsupported',
      authenticatorAttachment: 'cross-platform',
      transports: 'internal,usb',
      aaguid: 'ab'.repeat(16),
      prfEnabled: false,
      prfPresent: false,
      extensions: 'prf',
      authenticatorFlags: 0,
      publicKeyAlgorithm: -7,
      residentKey: true,
      hmacSecret: false,
      credProtect: 'userVerificationRequired',
      clientCapabilities: 'hybridTransport,prf',
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      stage: 'ceremony',
      outcome: 'failed',
      errorName: 'prfUnsupported',
      errorCode: null,
      httpStatus: null,
      message: 'wallet.prfUnsupported',
      authenticatorAttachment: 'cross-platform',
      transports: 'internal,usb',
      aaguid: 'ab'.repeat(16),
      prfEnabled: false,
      prfPresent: false,
      extensions: 'prf',
      authenticatorFlags: 0,
      publicKeyAlgorithm: -7,
      residentKey: true,
      hmacSecret: false,
      credProtect: 'userVerificationRequired',
      clientCapabilities: 'hybridTransport,prf',
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(
      postPasskeyRenewReport('sess', {
        stage: 'begin',
        outcome: 'failed',
        errorName: 'Error',
        errorCode: null,
        httpStatus: null,
        message: 'nope',
      }),
    ).rejects.toThrow('Could not report passkey renew');
  });
});

describe('postPasskeyRenewAck', () => {
  it('returns the updated account', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: account });
    await expect(postPasskeyRenewAck('sess')).resolves.toEqual(account);
    expect(fetchMock).toHaveBeenCalledWith('/me/passkey-renew/ack', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(postPasskeyRenewAck('sess')).rejects.toThrow(
      'Could not acknowledge passkey renew',
    );
  });
});

describe('isWrongAccountError', () => {
  it('is true for WrongAccountError instances', () => {
    expect(isWrongAccountError(new WrongAccountError())).toBe(true);
  });

  it('is true for Error whose message is the api string', () => {
    expect(isWrongAccountError(new Error(WRONG_ACCOUNT_ERROR))).toBe(true);
  });

  it('is false for other values', () => {
    expect(isWrongAccountError(new Error('nope'))).toBe(false);
    expect(isWrongAccountError('nope')).toBe(false);
    expect(isWrongAccountError(null)).toBe(false);
  });
});

describe('isUnknownCredentialError', () => {
  it('is true for UnknownCredentialError instances', () => {
    expect(isUnknownCredentialError(new UnknownCredentialError())).toBe(true);
  });

  it('is true for Error whose message is the api string', () => {
    expect(isUnknownCredentialError(new Error(UNKNOWN_CREDENTIAL_ERROR))).toBe(true);
  });

  it('is false for other values', () => {
    expect(isUnknownCredentialError(new Error('nope'))).toBe(false);
    expect(isUnknownCredentialError('nope')).toBe(false);
    expect(isUnknownCredentialError(null)).toBe(false);
  });
});

describe('fetchTrustChain', () => {
  const chain = {
    nodes: [{ id: 'f', name: 'Cyrill', role: 'founder' as const }],
    edges: [] as { from: string; to: string; kind: 'verify' }[],
  };

  it('returns the validated graph', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: chain });
    await expect(fetchTrustChain('sess')).resolves.toEqual(chain);
    expect(fetchMock).toHaveBeenCalledWith('/trust/graph', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('requests one hop when around is set', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: chain });
    await expect(fetchTrustChain('sess', 'acc/1')).resolves.toEqual(chain);
    expect(fetchMock).toHaveBeenCalledWith('/trust/graph?around=acc%2F1', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('omits the query when around is empty', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: chain });
    await expect(fetchTrustChain('sess', '')).resolves.toEqual(chain);
    expect(fetchMock).toHaveBeenCalledWith('/trust/graph', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(fetchTrustChain('sess')).rejects.toThrow(
      'Could not load the Trust Chain. Please try again.',
    );
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchTrustChain('sess')).rejects.toThrow(
      'Could not load the Trust Chain. Please try again.',
    );
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchTrustChain('sess')).rejects.toThrow(
      'Could not load the Trust Chain. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { nodes: [] } });
    await expect(fetchTrustChain('sess')).rejects.toThrow(
      'Could not load the Trust Chain. Please try again.',
    );
  });
});

describe('fetchTrustProposals', () => {
  const proposal = {
    subject: { id: 'acc_rose', name: 'Rose', role: 'verified' as const },
    proposedBy: { id: 'acc_bob', name: 'Bob' },
    createdAt: '2026-08-28T12:00:00.000Z',
  };
  const loadError = 'Could not load moderator proposals. Please try again.';

  it('returns the validated proposals and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { proposals: [proposal] } });
    await expect(fetchTrustProposals('sess')).resolves.toEqual([proposal]);
    expect(fetchMock).toHaveBeenCalledWith('/trust/proposals', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('returns an empty list', async () => {
    stubFetch({ ok: true, status: 200, body: { proposals: [] } });
    await expect(fetchTrustProposals('sess')).resolves.toEqual([]);
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 403', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 503', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('not json')),
      } as unknown as Response),
    );
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { proposals: [{ id: 'acc_rose' }] } });
    await expect(fetchTrustProposals('sess')).rejects.toThrow(loadError);
  });
});

describe('postTrustVerify', () => {
  const result = { id: 'acc_1', name: 'Carol', role: 'verified' as const };

  it('posts Bearer JSON { accountId, confirmedName } and returns the snapshot', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postTrustVerify('sess', 'acc_1', 'Carol')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/trust/verify', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1', confirmedName: 'Carol' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(postTrustVerify('sess', 'acc_1', 'Carol')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('postTrustPropose', () => {
  const result = { id: 'acc_1', name: 'Carol', role: 'verified' as const };

  it('posts Bearer JSON { accountId } to /trust/propose-moderator', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postTrustPropose('sess', 'acc_1')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/trust/propose-moderator', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(postTrustPropose('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('postTrustConfirm', () => {
  const result = { id: 'acc_1', name: 'Carol', role: 'moderator' as const };

  it('posts Bearer JSON { accountId } to /trust/confirm-moderator', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postTrustConfirm('sess', 'acc_1')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/trust/confirm-moderator', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 409, body: {} });
    await expect(postTrustConfirm('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('postTrustReject', () => {
  const result = { id: 'acc_1', name: 'Carol', role: 'verified' as const };

  it('posts Bearer JSON { accountId } to /trust/reject-moderator', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postTrustReject('sess', 'acc_1')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/trust/reject-moderator', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 409, body: {} });
    await expect(postTrustReject('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('postTrustAppoint', () => {
  const result = { id: 'acc_1', name: 'Carol', role: 'moderator' as const };

  it('posts Bearer JSON { accountId } to /trust/appoint-moderator', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postTrustAppoint('sess', 'acc_1')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/trust/appoint-moderator', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(postTrustAppoint('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(postTrustAppoint('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('postFundingApply', () => {
  const funding = {
    status: 'pending' as const,
    trialUtcDate: null,
    admittedAt: null,
    reviewedByName: null,
  };
  const loadError = 'Could not submit your application. Please try again.';

  it('posts Bearer JSON and returns funding', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { funding } });
    await expect(postFundingApply('sess')).resolves.toEqual(funding);
    expect(fetchMock).toHaveBeenCalledWith('/funding/apply', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
  });

  it('rethrows a 400 About me body', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'About me is required' } });
    await expect(postFundingApply('sess')).rejects.toThrow('About me is required');
  });

  it('rethrows a 400 About me photo body', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'About me photo is required' } });
    await expect(postFundingApply('sess')).rejects.toThrow('About me photo is required');
  });

  it('rethrows a 400 Location body', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Location is required' } });
    await expect(postFundingApply('sess')).rejects.toThrow('Location is required');
  });

  it('throws visitor copy on 400 without an error body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.reject(new Error('no json')),
      }),
    );
    await expect(postFundingApply('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 403', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(postFundingApply('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 409', async () => {
    stubFetch({ ok: false, status: 409, body: {} });
    await expect(postFundingApply('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(postFundingApply('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { funding: { status: 'nope' } } });
    await expect(postFundingApply('sess')).rejects.toThrow(loadError);
  });
});

describe('postFundingWithdraw', () => {
  const funding = {
    status: 'none' as const,
    trialUtcDate: null,
    admittedAt: null,
    reviewedByName: null,
  };
  const failed = 'Could not withdraw. Please try again.';

  it('posts with the Bearer session and no body, and returns funding', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { funding } });
    await expect(postFundingWithdraw('sess')).resolves.toEqual(funding);
    expect(fetchMock).toHaveBeenCalledWith('/funding/withdraw', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws Unauthorized on 401', async () => {
    stubFetch({ ok: false, status: 401, body: { error: 'Unauthorized' } });
    await expect(postFundingWithdraw('sess')).rejects.toThrow('Unauthorized');
  });

  it('throws Conflict on 409', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'Conflict' } });
    await expect(postFundingWithdraw('sess')).rejects.toThrow('Conflict');
  });

  it.each([403, 404, 503])('throws visitor copy on %i', async (status) => {
    stubFetch({ ok: false, status, body: {} });
    await expect(postFundingWithdraw('sess')).rejects.toThrow(failed);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(postFundingWithdraw('sess')).rejects.toThrow(failed);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { funding: { status: 'withdrawn' } } });
    await expect(postFundingWithdraw('sess')).rejects.toThrow(failed);
  });

  it('throws visitor copy when something other than an Error is thrown', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('offline'));
    await expect(postFundingWithdraw('sess')).rejects.toThrow(failed);
  });
});

describe('fetchFundingApplications', () => {
  const application = {
    accountId: 'acc_rose',
    name: 'Rose',
    role: 'verified' as const,
    appliedAt: 1_700_000_000,
  };
  const loadError = 'Could not load grant applications. Please try again.';

  it('returns the validated applications and sends the bearer header', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { applications: [application] },
    });
    await expect(fetchFundingApplications('sess')).resolves.toEqual([application]);
    expect(fetchMock).toHaveBeenCalledWith('/funding/applications', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('returns an empty list', async () => {
    stubFetch({ ok: true, status: 200, body: { applications: [] } });
    await expect(fetchFundingApplications('sess')).resolves.toEqual([]);
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchFundingApplications('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 403', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(fetchFundingApplications('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 503', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(fetchFundingApplications('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchFundingApplications('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { applications: [{ id: 'acc_rose' }] } });
    await expect(fetchFundingApplications('sess')).rejects.toThrow(loadError);
  });
});

describe('fetchFundingPayoutDays', () => {
  const payload = {
    days: [
      '2026-09-20',
      '2026-09-21',
      '2026-09-22',
      '2026-09-23',
      '2026-09-24',
      '2026-09-25',
      '2026-09-26',
    ],
    rows: [
      {
        accountId: 'acc_ada',
        name: 'Ada' as string | null,
        days: ['blocked', 'missed', 'paid', 'blocked', 'blocked', 'blocked', 'blocked'] as const,
      },
    ],
  };
  const loadError = 'Could not load the payout table. Please try again.';

  it('returns the validated payload and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: payload });
    await expect(fetchFundingPayoutDays('sess')).resolves.toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith('/funding/payout-days', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('accepts a null account id and a null name', async () => {
    const row = { accountId: null, name: null, days: payload.rows[0]?.days };
    stubFetch({ ok: true, status: 200, body: { days: payload.days, rows: [row] } });
    await expect(fetchFundingPayoutDays('sess')).resolves.toEqual({
      days: payload.days,
      rows: [row],
    });
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchFundingPayoutDays('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 403', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(fetchFundingPayoutDays('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 503', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(fetchFundingPayoutDays('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchFundingPayoutDays('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { days: [], rows: [] } });
    await expect(fetchFundingPayoutDays('sess')).rejects.toThrow(loadError);
  });
});

describe('fetchShopActivityShops', () => {
  const payload = {
    windowDays: 30,
    today: '2026-11-14',
    shops: [
      {
        noteId: 'note_a',
        name: 'Corner Café',
        npub: 'npub1corner',
        accountId: 'acc_till',
        username: 'cornertill',
        activeDays: 4,
        lastChargeDay: '2026-11-13',
      },
      {
        noteId: 'note_b',
        name: 'Bakery',
        npub: null,
        accountId: 'acc_bake',
        username: null,
        activeDays: 0,
        lastChargeDay: null,
      },
    ],
  };
  const loadError = 'Could not load shop activity. Please try again.';

  it('returns the validated payload and sends the bearer header', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: payload });
    await expect(fetchShopActivityShops('sess')).resolves.toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith('/shops/activity/shops', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('throws the forbidden key on 403', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'Forbidden' } });
    await expect(fetchShopActivityShops('sess')).rejects.toThrow('moderate.forbidden');
  });

  it('throws visitor copy on 401', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchShopActivityShops('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy on 503', async () => {
    stubFetch({ ok: false, status: 503, body: {} });
    await expect(fetchShopActivityShops('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchShopActivityShops('sess')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { ...payload, today: 'today' } });
    await expect(fetchShopActivityShops('sess')).rejects.toThrow(loadError);
  });
});

describe('fetchFundingApplication', () => {
  const detail = {
    account: {
      id: 'acc_rose',
      name: 'Rose',
      role: 'verified' as const,
      lightningAddress: null,
    },
    grant: {
      status: 'pending' as const,
      appliedAt: 1_700_000_000,
      trialUtcDate: null,
      admittedAt: null,
      decidedAt: null,
    },
    messages: [],
  };
  const loadError = 'Could not load this application. Please try again.';

  it('returns the validated detail and encodes the account id', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: detail });
    await expect(fetchFundingApplication('sess', 'acc/1')).resolves.toEqual(detail);
    expect(fetchMock).toHaveBeenCalledWith('/funding/applications/acc%2F1', {
      headers: { Authorization: 'Bearer sess' },
    });
  });

  it('drops a post that fails validation and keeps the other posts', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubFetch({
      ok: true,
      status: 200,
      body: { ...detail, messages: [emptyForumNote, forumMessage] },
    });
    await expect(fetchFundingApplication('sess', 'acc_rose')).resolves.toEqual({
      ...detail,
      messages: [forumMessage],
    });
  });

  it('throws visitor copy on 404', async () => {
    stubFetch({ ok: false, status: 404, body: {} });
    await expect(fetchFundingApplication('sess', 'acc_1')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchFundingApplication('sess', 'acc_1')).rejects.toThrow(loadError);
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { account: {} } });
    await expect(fetchFundingApplication('sess', 'acc_1')).rejects.toThrow(loadError);
  });
});

describe('postFundingAdmit', () => {
  const result = {
    id: 'acc_1',
    name: 'Carol',
    role: 'verified' as const,
    funding: {
      status: 'admitted' as const,
      trialUtcDate: null,
      admittedAt: 1,
      reviewedByName: 'Ada',
    },
  };

  it('posts Bearer JSON { accountId } to /funding/admit', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postFundingAdmit('sess', 'acc_1')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/funding/admit', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 403, body: {} });
    await expect(postFundingAdmit('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });

  it('throws the places-full error on 409 All grant places are taken', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'All grant places are taken' } });
    await expect(postFundingAdmit('sess', 'acc_1')).rejects.toThrow(FUNDING_PLACES_FULL_ERROR);
  });

  it.each([
    ['another 409 error', { error: 'Conflict' }],
    ['a null body', null],
    ['a string body', 'full'],
  ])('throws visitor copy on 409 with %s', async (_label, body) => {
    stubFetch({ ok: false, status: 409, body });
    await expect(postFundingAdmit('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });

  it('throws visitor copy on 409 with an unreadable body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.reject(new SyntaxError('bad json')),
      } as unknown as Response),
    );
    await expect(postFundingAdmit('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('postFundingReject', () => {
  const result = {
    id: 'acc_1',
    name: 'Carol',
    role: 'verified' as const,
    funding: {
      status: 'rejected' as const,
      trialUtcDate: null,
      admittedAt: null,
      reviewedByName: null,
    },
  };

  it('posts Bearer JSON { accountId } to /funding/reject', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: result });
    await expect(postFundingReject('sess', 'acc_1')).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/funding/reject', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sess',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: 'acc_1' }),
    });
  });

  it('throws visitor copy on a non-ok response', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(postFundingReject('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });

  it('throws visitor copy when the body fails validation', async () => {
    stubFetch({ ok: true, status: 200, body: { id: 'acc_1' } });
    await expect(postFundingReject('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });

  it('keeps the generic copy on a 409 places-full body (only admit maps it)', async () => {
    stubFetch({ ok: false, status: 409, body: { error: 'All grant places are taken' } });
    await expect(postFundingReject('sess', 'acc_1')).rejects.toThrow(
      'Could not update this member. Please try again.',
    );
  });
});

describe('deleteMessage', () => {
  it.each([204, 404])('accepts %s as deleted', async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(deleteMessage('token', 'a/b')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/a%2Fb', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token' },
    });
  });
  it.each([401, 403, 503, 200])('rejects status %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(deleteMessage('token', 'post')).rejects.toThrow('Message deletion failed');
  });
  it('rejects network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(deleteMessage('token', 'post')).rejects.toThrow('offline');
  });
  it('throws the open-credit reason for that 409 body', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ error: OPEN_CREDIT_DELETE_ERROR }), { status: 409 }),
        ),
    );
    await expect(deleteMessage('token', 'credit')).rejects.toThrow(
      new Error('An open credit cannot be deleted'),
    );
  });
  it.each(['{"error":"Conflict"}', 'not json'])(
    'keeps the generic failure for another 409 body %s',
    async (body) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 409 })));
      await expect(deleteMessage('token', 'post')).rejects.toThrow('Message deletion failed');
    },
  );
});

describe('setMessagePlace', () => {
  it('patches the place pin and returns the parsed message', async () => {
    const pin = { lat: 14.6, lng: 120.98, label: 'Happyland' };
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...forumMessage, place: pin },
    });
    await expect(setMessagePlace('token', 'a/b', pin)).resolves.toEqual({
      ...parsedForumMessage,
      place: pin,
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/a%2Fb/place', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ place: pin }),
    });
  });

  it('sends place: null and accepts a body whose place is omitted', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(setMessagePlace('token', 'm1', null)).resolves.toEqual(parsedForumMessage);
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
      place: null,
    });
  });

  it('throws when the response is not ok', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setMessagePlace('token', 'm1', null)).rejects.toThrow('Could not save place');
  });

  it('sends the structured address on the place pin', async () => {
    const pin = {
      lat: 47.3769,
      lng: 8.5417,
      label: "Kiki's Bakery",
      address: {
        street: 'Bahnhofstrasse',
        houseNumber: '12',
        postalCode: '8001',
        city: 'Zürich',
        country: 'CH',
      },
    };
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...forumMessage, place: pin },
    });
    await expect(setMessagePlace('token', 'm1', pin)).resolves.toEqual({
      ...parsedForumMessage,
      place: pin,
    });
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
      place: pin,
    });
  });

  it.each([
    'Shop name is required',
    'Shop name must not contain the address',
    'Shop address is required',
    'Place label must be at most 80 characters',
    'Place address is invalid',
  ])('throws the shop 400 body %s unchanged', async (error) => {
    stubFetch({ ok: false, status: 400, body: { error } });
    await expect(
      setMessagePlace('token', 'm1', { lat: 1, lng: 2, label: "Kiki's Bakery" }),
    ).rejects.toThrow(error);
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setMessagePlace('token', 'm1', null)).rejects.toThrow('Could not save place');
  });
});

describe('setMessageShopAccount', () => {
  it('patches the username and returns the parsed shopAccount', async () => {
    const shopAccount = { id: 'acc-luna', username: 'luna', name: 'Luna' };
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...forumMessage, shopAccount },
    });
    await expect(setMessageShopAccount('token', 'a/b', 'luna')).resolves.toEqual({
      ...parsedForumMessage,
      shopAccount,
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/a%2Fb/shop-account', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'luna' }),
    });
  });

  it('sends username: null and accepts a body whose shopAccount is omitted', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: forumMessage });
    await expect(setMessageShopAccount('token', 'm1', null)).resolves.toEqual(parsedForumMessage);
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
      username: null,
    });
  });

  it('throws No account with that username on 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'No account with that username' } });
    await expect(setMessageShopAccount('token', 'm1', 'missing')).rejects.toThrow(
      'No account with that username',
    );
  });

  it('uses the generic account-save error for a deleted-note 404', async () => {
    stubFetch({ ok: false, status: 404, body: { error: 'Not found' } });
    await expect(setMessageShopAccount('token', 'm1', 'luna')).rejects.toThrow(
      'Could not save account',
    );
  });

  it('throws the username reason from a 400 unchanged', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Username is not valid' } });
    await expect(setMessageShopAccount('token', 'm1', '_')).rejects.toThrow(
      'Username is not valid',
    );
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setMessageShopAccount('token', 'm1', '_')).rejects.toThrow(
      'Could not save account',
    );
  });

  it('throws when the response is not ok', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setMessageShopAccount('token', 'm1', null)).rejects.toThrow(
      'Could not save account',
    );
  });
});

describe('setMessageShopText', () => {
  it('patches the draft and returns the parsed message', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...forumMessage, text: 'Cafe Sol\n\n#21GiftsShop' },
    });
    await expect(setMessageShopText('token', 'a/b', 'Cafe Sol')).resolves.toEqual({
      ...parsedForumMessage,
      text: 'Cafe Sol\n\n#21GiftsShop',
    });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/a%2Fb/text', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Cafe Sol' }),
    });
  });

  it('throws when the response is not ok', async () => {
    stubFetch({ ok: false, status: 403, body: { error: 'Forbidden' } });
    await expect(setMessageShopText('token', 'm1', 'Cafe')).rejects.toThrow(
      'Could not save shop note',
    );
  });

  it.each([
    'Shop name is required',
    'Shop name must not contain the address',
    'Shop address is required',
    'Shop description must be 20 to 1000 characters and longer than the shop name',
    'Text must be 1–8000 characters',
    'Text must be 1–8000 characters or include a photo',
    'Text must be 1–8000 characters or include a photo or video',
    'Place address is invalid',
  ])('throws the shop 400 body %s unchanged', async (error) => {
    stubFetch({ ok: false, status: 400, body: { error } });
    await expect(
      setMessageShopText('token', 'm1', 'Cafe Luna is open every morning.'),
    ).rejects.toThrow(error);
  });

  it('falls back when a 400 body is not an error envelope', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setMessageShopText('token', 'm1', 'Cafe')).rejects.toThrow(
      'Could not save shop note',
    );
  });
});

describe('setMessageShopPhotos', () => {
  it('patches stills and omits a blank capture time', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      body: { ...forumMessage, hasPhoto: true, photoCount: 1 },
    });
    await expect(
      setMessageShopPhotos('token', 'a/b', [
        { contentType: 'image/jpeg', data: 'abc', takenAt: '2020-01-01T00:00:00+00:00' },
        { contentType: 'image/png', data: 'def', takenAt: '' },
      ]),
    ).resolves.toEqual({ ...parsedForumMessage, hasPhoto: true, photoCount: 1 });
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/a%2Fb/photos', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        photos: [
          { contentType: 'image/jpeg', data: 'abc', takenAt: '2020-01-01T00:00:00+00:00' },
          { contentType: 'image/png', data: 'def' },
        ],
      }),
    });
  });

  it('throws when the response is not ok', async () => {
    stubFetch({ ok: false, status: 400, body: {} });
    await expect(setMessageShopPhotos('token', 'm1', [])).rejects.toThrow(
      'Could not save shop note',
    );
  });

  it('throws the generic shop-note error for a non-400 photo response', async () => {
    stubFetch({ ok: false, status: 500, body: {} });
    await expect(setMessageShopPhotos('token', 'm1', [])).rejects.toThrow(
      'Could not save shop note',
    );
  });

  it('preserves a known shop reason from a 400', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Shop address is required' } });
    await expect(setMessageShopPhotos('token', 'm1', [])).rejects.toThrow(
      'Shop address is required',
    );
  });
});

describe('fetchShopNoteEdits', () => {
  it('returns the parsed history', async () => {
    const edit = {
      id: 'e1',
      createdAt: '2026-08-28T13:00:00.000Z',
      field: 'text',
      before: 'Cafe',
      after: 'Cafe Sol',
      actor: { id: 'acc', name: 'Ada', role: 'moderator' },
    };
    const fetchMock = stubFetch({ ok: true, status: 200, body: { edits: [edit] } });
    await expect(fetchShopNoteEdits('token', 'a/b')).resolves.toEqual([edit]);
    expect(fetchMock).toHaveBeenCalledWith('/forum/messages/a%2Fb/edits', {
      headers: { Authorization: 'Bearer token' },
    });
  });

  it('throws when the response is not ok', async () => {
    stubFetch({ ok: false, status: 401, body: {} });
    await expect(fetchShopNoteEdits('token', 'm1')).rejects.toThrow('Could not load edit history');
  });
});

describe('sunday write header', () => {
  it('omits Time-Zone during setup and sends the device zone on a profile edit', async () => {
    vi.stubGlobal('window', {});
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () =>
        ({
          resolvedOptions: () => ({ timeZone: 'Europe/Zurich' }),
        }) as Intl.DateTimeFormat,
    );
    const named = { ...account, name: 'Ada' };
    const fetchMock = stubFetch({ ok: true, status: 200, body: named });
    await setName('sess', 'Ada', 'setup');
    await setUsername('sess', 'ada', 'setup');
    await setName('sess', 'Ada', 'enforce');
    const headersOf = (index: number): Record<string, string> => {
      const init = fetchMock.mock.calls[index]?.[1] as { headers: Record<string, string> };
      return init.headers;
    };
    expect(headersOf(0)).not.toHaveProperty('Time-Zone');
    expect(headersOf(1)).not.toHaveProperty('Time-Zone');
    expect(headersOf(2)['Time-Zone']).toBe('Europe/Zurich');
  });
});

const PAY_REQUEST = {
  target: 'bob@example.com',
  minSendableMsat: 1000,
  maxSendableMsat: 100_000_000,
  commentAllowed: 255,
  description: 'Pay bob',
  domain: 'example.com',
};

/**
 * Reads the reason of a {@link LnurlRelayError} rejection.
 *
 * @param promise - Request that rejects.
 * @returns The reason.
 */
async function relayReason(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.catch((err: unknown) => err);
  expect(error).toBeInstanceOf(LnurlRelayError);
  return (error as LnurlRelayError).reason;
}

describe('postLnurlPayRequest', () => {
  it('posts the target with the bearer and returns the pay request', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: PAY_REQUEST });
    await expect(postLnurlPayRequest('sess', 'bob@example.com')).resolves.toEqual(PAY_REQUEST);
    expect(fetchMock).toHaveBeenCalledWith('/lnurl/pay-request', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'bob@example.com' }),
    });
  });

  it.each([
    [400, 'Not a payable address', 'notPayable'],
    [404, 'Address not found', 'notFound'],
    [502, 'Address could not be reached', 'unreachable'],
    [400, 'Amount out of range', 'amount'],
    [400, 'Comment too long', 'comment'],
  ])('maps %i %s to %s', async (status, error, reason) => {
    stubFetch({ ok: false, status, body: { error } });
    await expect(relayReason(postLnurlPayRequest('sess', 'bob@example.com'))).resolves.toBe(reason);
  });

  it.each([
    ['an unknown error text', 400, { error: 'Something else' }],
    ['a known text with another status', 502, { error: 'Address not found' }],
    ['a proxy 502 without the api', 502, { error: 'Upstream api unreachable' }],
    ['a 401', 401, { error: 'Unauthorized' }],
    ['a body without error', 500, {}],
  ])('maps %s to failed', async (_label, status, body) => {
    stubFetch({ ok: false, status, body });
    await expect(relayReason(postLnurlPayRequest('sess', 'bob@example.com'))).resolves.toBe(
      'failed',
    );
  });

  it('maps a network error to failed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(relayReason(postLnurlPayRequest('sess', 'bob@example.com'))).resolves.toBe(
      'failed',
    );
  });

  it('maps an unreadable success body to failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('bad json')),
      } as unknown as Response),
    );
    await expect(relayReason(postLnurlPayRequest('sess', 'bob@example.com'))).resolves.toBe(
      'failed',
    );
  });

  it('maps a body that fails the schema to failed', async () => {
    stubFetch({ ok: true, status: 200, body: { ...PAY_REQUEST, minSendableMsat: 'x' } });
    await expect(relayReason(postLnurlPayRequest('sess', 'bob@example.com'))).resolves.toBe(
      'failed',
    );
  });
});

describe('postLnurlInvoice', () => {
  it('posts target, amount, and comment and returns the invoice', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { pr: 'lnbc21u1test' } });
    await expect(postLnurlInvoice('sess', 'bob@example.com', 21_000, 'Thanks')).resolves.toEqual({
      pr: 'lnbc21u1test',
    });
    expect(fetchMock).toHaveBeenCalledWith('/lnurl/invoice', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'bob@example.com', amountMsat: 21_000, comment: 'Thanks' }),
    });
  });

  it.each([undefined, ''])('omits the comment %j', async (comment) => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { pr: 'lnbc21u1test' } });
    await postLnurlInvoice('sess', 'bob@example.com', 21_000, comment);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      target: 'bob@example.com',
      amountMsat: 21_000,
    });
  });

  it.each([
    [400, 'Amount out of range', 'amount'],
    [400, 'Comment too long', 'comment'],
    [400, 'Not a payable address', 'notPayable'],
    [404, 'Address not found', 'notFound'],
    [502, 'Address could not be reached', 'unreachable'],
  ])('maps %i %s to %s', async (status, error, reason) => {
    stubFetch({ ok: false, status, body: { error } });
    await expect(relayReason(postLnurlInvoice('sess', 'bob@example.com', 21_000))).resolves.toBe(
      reason,
    );
  });

  it('maps a body without pr to failed', async () => {
    stubFetch({ ok: true, status: 200, body: { pr: '' } });
    await expect(relayReason(postLnurlInvoice('sess', 'bob@example.com', 21_000))).resolves.toBe(
      'failed',
    );
  });
});

describe('postWalletReport', () => {
  const payment = {
    id: 'pay-1',
    direction: 'in' as const,
    status: 'completed' as const,
    amountSats: 21,
    feeSats: 0,
    timestamp: '2026-10-07T00:00:00.000Z',
    method: 'lightning' as const,
    paymentHash: 'e'.repeat(64),
    invoice: 'lnbc1example',
    destination: null,
    description: null,
    lnurlComment: null,
  };

  it('posts the balance and payments and returns the acknowledged ids', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { acknowledgedIds: ['pay-1'] } });
    await expect(
      postWalletReport('sess', {
        balanceSats: 5_000,
        syncedAt: '2026-10-07T00:00:01.000Z',
        payments: [payment],
      }),
    ).resolves.toEqual(['pay-1']);
    expect(fetchMock).toHaveBeenCalledWith('/me/wallet/report', {
      method: 'POST',
      headers: { Authorization: 'Bearer sess', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        balanceSats: 5_000,
        syncedAt: '2026-10-07T00:00:01.000Z',
        payments: [payment],
      }),
    });
  });

  it('sends only balance, sync time, and payments', async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, body: { acknowledgedIds: [] } });
    const body = {
      balanceSats: 1,
      syncedAt: 'now',
      payments: [],
      mnemonic:
        'abandon ability able about above absent absorb abstract absurd abuse access accident',
    };
    await postWalletReport('sess', body);
    const sent = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body) as Record<
      string,
      unknown
    >;
    expect(Object.keys(sent)).toEqual(['balanceSats', 'syncedAt', 'payments']);
  });

  it('throws on a non-ok response', async () => {
    stubFetch({ ok: false, status: 429, body: {} });
    await expect(
      postWalletReport('sess', { balanceSats: 0, syncedAt: 'now', payments: [] }),
    ).rejects.toThrow('Could not report wallet data: 429');
  });

  it('throws when the body has no acknowledged ids', async () => {
    stubFetch({ ok: true, status: 200, body: {} });
    await expect(
      postWalletReport('sess', { balanceSats: 0, syncedAt: 'now', payments: [] }),
    ).rejects.toThrow();
  });
});
