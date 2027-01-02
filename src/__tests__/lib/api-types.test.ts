// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  accountNotificationLevel,
  accountHeartSats,
  accountActivitySchema,
  accountSchema,
  CONTACT_MESSAGE_MAX_LENGTH,
  contactSchema,
  conversationInvoiceSchema,
  messageInvoiceSchema,
  lnurlInvoiceSchema,
  lnurlPayRequestSchema,
  conversationListSchema,
  conversationMessageSchema,
  conversationResponseSchema,
  conversationSchema,
  conversationThreadSchema,
  notificationListSchema,
  notificationSchema,
  FORUM_MESSAGE_MAX_LENGTH,
  forumListSchema,
  forumMessageRowsSchema,
  forumMessageSchema,
  externalAuthorProfileSchema,
  forumRepliesSchema,
  forumPlacesResponseSchema,
  hiddenMessageSchema,
  giftStatsSchema,
  walletStatsSchema,
  walletUsageSchema,
  shopActivitySchema,
  shopActivityShopsSchema,
  shopResponseSchema,
  memberProfileSchema,
  moderatorProposalSchema,
  moderatorProposalsResponseSchema,
  ownerFundingSchema,
  fundingApplyResponseSchema,
  fundingWithdrawResponseSchema,
  fundingApplicationSchema,
  fundingApplicationsResponseSchema,
  fundingPayoutDaysResponseSchema,
  fundingApplicationDetailSchema,
  fundingDecisionResultSchema,
  fondPayoutInvoiceSchema,
  fondPayoutListSchema,
  fondPaymentListSchema,
  fondPaymentSchema,
  fondSummarySchema,
  fondDepositAddressSchema,
  trustActionResultSchema,
  trustChainSchema,
  passkeyBeginSchema,
  passkeySessionSchema,
  previousWalletSchema,
  previousWalletsSchema,
  pushSubscriptionResponseSchema,
  recoveryBeginSchema,
  vapidPublicSchema,
  viewProfileSchema,
} from '@/lib/api-types';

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
  aboutMessageId: null,
  aboutMeHasPhoto: false,
  setup: 'name' as const,
  missing: ['name', 'lightning-address', 'rules'] as ('name' | 'lightning-address' | 'rules')[],
};

describe('memberProfileSchema', () => {
  it('accepts a member profile with a null note', () => {
    const profile = {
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
    expect(memberProfileSchema.parse(profile)).toEqual({
      ...profile,
      trust: { verifiedBy: null, proposedBy: null, confirmedBy: null, appointedBy: null },
    });
  });

  it('requires post and reply counts', () => {
    const profile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Carol',
      location: null,
      role: 'verified' as const,
      lightningAddress: null,
      createdAt: '2026-01-15T12:00:00.000Z',
      profileMessage: null,
    };
    expect(() => memberProfileSchema.parse(profile)).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, postCount: 0 })).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, replyCount: 0 })).toThrow();
  });

  it('accepts optional shopCount and rejects invalid shop counts', () => {
    const profile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Carol',
      location: null,
      role: 'verified' as const,
      lightningAddress: 'carol@walletofsatoshi.com',
      createdAt: '2026-01-15T12:00:00.000Z',
      aboutMe: null,
      profileMessage: null,
      postCount: 0,
      replyCount: 0,
    };
    expect(memberProfileSchema.parse(profile).shopCount).toBeUndefined();
    expect(memberProfileSchema.parse({ ...profile, shopCount: 2 }).shopCount).toBe(2);
    expect(() => memberProfileSchema.parse({ ...profile, shopCount: -1 })).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, shopCount: 1.5 })).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, shopCount: '2' })).toThrow();
  });

  it('accepts optional creditCount and rejects invalid credit counts', () => {
    const profile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Carol',
      location: null,
      role: 'verified' as const,
      lightningAddress: 'carol@walletofsatoshi.com',
      createdAt: '2026-01-15T12:00:00.000Z',
      aboutMe: null,
      profileMessage: null,
      postCount: 0,
      replyCount: 0,
    };
    expect(memberProfileSchema.parse(profile).creditCount).toBeUndefined();
    expect(memberProfileSchema.parse({ ...profile, creditCount: 2 }).creditCount).toBe(2);
    expect(() => memberProfileSchema.parse({ ...profile, creditCount: -1 })).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, creditCount: 1.5 })).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, creditCount: '2' })).toThrow();
  });

  it('defaults omitted aboutMeHasPhoto to false', () => {
    const profile = {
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
    expect(memberProfileSchema.parse(profile).aboutMeHasPhoto).toBe(false);
  });

  it('accepts aboutMeHasPhoto true', () => {
    const profile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Carol',
      location: null,
      role: 'verified' as const,
      lightningAddress: null,
      createdAt: '2026-01-15T12:00:00.000Z',
      aboutMe: null,
      aboutMeHasPhoto: true,
      profileMessage: null,
      postCount: 0,
      replyCount: 0,
    };
    expect(memberProfileSchema.parse(profile).aboutMeHasPhoto).toBe(true);
  });

  it('rejects a non-boolean aboutMeHasPhoto', () => {
    expect(() =>
      memberProfileSchema.parse({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Carol',
        location: null,
        role: 'verified',
        lightningAddress: null,
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: null,
        aboutMeHasPhoto: 'yes',
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
      }),
    ).toThrow();
  });

  it('rejects an empty name string', () => {
    expect(() =>
      memberProfileSchema.parse({
        id: 'x',
        name: '',
        location: null,
        role: 'basis',
        lightningAddress: null,
        createdAt: '2026-01-15T12:00:00.000Z',
        aboutMe: null,
        aboutMeHasPhoto: false,
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
      }),
    ).toThrow();
  });

  it('accepts omitted fundingReviewedAt', () => {
    const profile = {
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
    expect(memberProfileSchema.parse(profile).fundingReviewedAt).toBeUndefined();
  });

  it('accepts fundingReviewedAt null and a number', () => {
    const profile = {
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
      fundingReviewedAt: null as number | null,
    };
    expect(memberProfileSchema.parse(profile).fundingReviewedAt).toBeNull();
    expect(
      memberProfileSchema.parse({ ...profile, fundingReviewedAt: 1_700_000_000 }).fundingReviewedAt,
    ).toBe(1_700_000_000);
  });

  it('accepts fundingReviewedByName as a string, null, or omitted', () => {
    const profile = {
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
    expect(memberProfileSchema.parse(profile).fundingReviewedByName).toBeUndefined();
    expect(
      memberProfileSchema.parse({ ...profile, fundingReviewedByName: null }).fundingReviewedByName,
    ).toBeNull();
    expect(
      memberProfileSchema.parse({ ...profile, fundingReviewedByName: 'Ada' }).fundingReviewedByName,
    ).toBe('Ada');
  });

  it('rejects an empty location', () => {
    expect(() =>
      memberProfileSchema.parse({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Carol',
        location: '',
        role: 'verified',
        lightningAddress: null,
        createdAt: '2026-01-15T12:00:00.000Z',
        profileMessage: null,
        postCount: 0,
        replyCount: 0,
      }),
    ).toThrow();
  });

  it('accepts role software_developer', () => {
    const profile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Carol',
      location: null,
      role: 'software_developer' as const,
      lightningAddress: null,
      createdAt: '2026-01-15T12:00:00.000Z',
      aboutMe: null,
      aboutMeHasPhoto: false,
      profileMessage: null,
      postCount: 0,
      replyCount: 0,
    };
    expect(memberProfileSchema.parse(profile).role).toBe('software_developer');
  });
});

describe('externalAuthorProfileSchema', () => {
  const profile = { name: 'Robin', npub: 'npub1example' };

  it('accepts optional shopCount and rejects invalid shop counts', () => {
    expect(externalAuthorProfileSchema.parse(profile).shopCount).toBeUndefined();
    expect(externalAuthorProfileSchema.parse({ ...profile, shopCount: 2 }).shopCount).toBe(2);
    expect(() => externalAuthorProfileSchema.parse({ ...profile, shopCount: -1 })).toThrow();
    expect(() => externalAuthorProfileSchema.parse({ ...profile, shopCount: 1.5 })).toThrow();
    expect(() => externalAuthorProfileSchema.parse({ ...profile, shopCount: '2' })).toThrow();
  });

  it('accepts optional creditCount and rejects invalid credit counts', () => {
    expect(externalAuthorProfileSchema.parse(profile).creditCount).toBeUndefined();
    expect(externalAuthorProfileSchema.parse({ ...profile, creditCount: 2 }).creditCount).toBe(2);
    expect(() => externalAuthorProfileSchema.parse({ ...profile, creditCount: -1 })).toThrow();
    expect(() => externalAuthorProfileSchema.parse({ ...profile, creditCount: 1.5 })).toThrow();
    expect(() => externalAuthorProfileSchema.parse({ ...profile, creditCount: '2' })).toThrow();
  });
});

describe('trustChainSchema', () => {
  it('accepts an empty graph', () => {
    expect(trustChainSchema.parse({ nodes: [], edges: [] })).toEqual({ nodes: [], edges: [] });
  });

  it('accepts an initiator node', () => {
    const body = {
      nodes: [{ id: 'i', name: 'Ivy', role: 'initiator' as const }],
      edges: [],
    };
    expect(trustChainSchema.parse(body)).toEqual(body);
  });

  it('accepts a software developer node', () => {
    const body = {
      nodes: [{ id: 's', name: 'Sam', role: 'software_developer' as const }],
      edges: [],
    };
    expect(trustChainSchema.parse(body)).toEqual(body);
  });

  it('accepts a director node', () => {
    const body = {
      nodes: [{ id: 'd', name: 'Dora', role: 'director' as const }],
      edges: [],
    };
    expect(trustChainSchema.parse(body)).toEqual(body);
  });

  it('accepts a fond node', () => {
    const body = {
      nodes: [{ id: 'fond', name: 'Fiona', role: 'fond' as const }],
      edges: [],
    };
    expect(trustChainSchema.parse(body)).toEqual(body);
  });
});

describe('trustActionResultSchema', () => {
  it('accepts a staff action snapshot', () => {
    const body = { id: 'acc_1', name: 'Carol', role: 'verified' as const };
    expect(trustActionResultSchema.parse(body)).toEqual(body);
  });
});

describe('moderatorProposalSchema', () => {
  const proposal = {
    subject: { id: 'acc_rose', name: 'Rose', role: 'verified' as const },
    proposedBy: { id: 'acc_bob', name: 'Bob' },
    createdAt: '2026-08-28T12:00:00.000Z',
  };

  it('accepts an open proposal with display names', () => {
    expect(moderatorProposalSchema.parse(proposal)).toEqual(proposal);
  });

  it('accepts null names', () => {
    const unnamed = {
      subject: { id: 'acc_rose', name: null, role: 'verified' as const },
      proposedBy: { id: 'acc_bob', name: null },
      createdAt: '2026-08-28T12:00:00.000Z',
    };
    expect(moderatorProposalSchema.parse(unnamed)).toEqual(unnamed);
  });

  it('rejects a subject role other than verified', () => {
    expect(() =>
      moderatorProposalSchema.parse({
        ...proposal,
        subject: { ...proposal.subject, role: 'moderator' },
      }),
    ).toThrow();
  });

  it('rejects an empty subject id', () => {
    expect(() =>
      moderatorProposalSchema.parse({
        ...proposal,
        subject: { ...proposal.subject, id: '' },
      }),
    ).toThrow();
  });

  it('rejects a createdAt without an offset', () => {
    expect(() =>
      moderatorProposalSchema.parse({ ...proposal, createdAt: '2026-08-28T12:00:00.000' }),
    ).toThrow();
  });
});

describe('moderatorProposalsResponseSchema', () => {
  const proposal = {
    subject: { id: 'acc_rose', name: 'Rose', role: 'verified' as const },
    proposedBy: { id: 'acc_bob', name: 'Bob' },
    createdAt: '2026-08-28T12:00:00.000Z',
  };

  it('accepts an empty list', () => {
    expect(moderatorProposalsResponseSchema.parse({ proposals: [] })).toEqual({ proposals: [] });
  });

  it('accepts a list of proposals', () => {
    expect(moderatorProposalsResponseSchema.parse({ proposals: [proposal] })).toEqual({
      proposals: [proposal],
    });
  });

  it('rejects a missing proposals key', () => {
    expect(() => moderatorProposalsResponseSchema.parse({})).toThrow();
  });

  it('rejects a non-array proposals value', () => {
    expect(() => moderatorProposalsResponseSchema.parse({ proposals: proposal })).toThrow();
  });
});

describe('ownerFundingSchema', () => {
  const funding = {
    status: 'none' as const,
    trialUtcDate: null,
    admittedAt: null,
    reviewedByName: null,
  };

  it('accepts each status', () => {
    for (const status of ['none', 'pending', 'trial', 'admitted', 'rejected'] as const) {
      expect(ownerFundingSchema.parse({ ...funding, status }).status).toBe(status);
    }
  });

  it('rejects a missing field', () => {
    expect(() => ownerFundingSchema.parse({ status: 'none' })).toThrow();
  });
});

describe('fundingApplyResponseSchema', () => {
  it('unwraps a funding object', () => {
    const funding = {
      status: 'pending' as const,
      trialUtcDate: null,
      admittedAt: null,
      reviewedByName: null,
    };
    expect(fundingApplyResponseSchema.parse({ funding })).toEqual({ funding });
  });
});

describe('fundingWithdrawResponseSchema', () => {
  it('unwraps the funding with status none', () => {
    const funding = {
      status: 'none' as const,
      trialUtcDate: null,
      admittedAt: null,
      reviewedByName: null,
    };
    expect(fundingWithdrawResponseSchema.parse({ funding })).toEqual({ funding });
  });

  it('rejects a status outside the owner funding enum', () => {
    expect(() =>
      fundingWithdrawResponseSchema.parse({
        funding: {
          status: 'withdrawn',
          trialUtcDate: null,
          admittedAt: null,
          reviewedByName: null,
        },
      }),
    ).toThrow();
  });
});

describe('fundingApplicationSchema', () => {
  it('accepts a pending application', () => {
    const row = {
      accountId: 'acc_rose',
      name: 'Rose',
      role: 'verified' as const,
      appliedAt: 1,
    };
    expect(fundingApplicationSchema.parse(row)).toEqual(row);
    expect(fundingApplicationSchema.parse({ ...row, name: null }).name).toBeNull();
  });
});

describe('fundingApplicationsResponseSchema', () => {
  it('accepts an empty list', () => {
    expect(fundingApplicationsResponseSchema.parse({ applications: [] })).toEqual({
      applications: [],
    });
  });
});

describe('fundingPayoutDaysResponseSchema', () => {
  it('accepts seven days and a null account', () => {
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
          accountId: null,
          name: null,
          days: ['blocked', 'missed', 'paid', 'blocked', 'blocked', 'blocked', 'blocked'],
        },
      ],
    };
    expect(fundingPayoutDaysResponseSchema.parse(payload)).toEqual(payload);
  });
});

describe('fundingApplicationDetailSchema', () => {
  it('accepts a detail with no messages', () => {
    const detail = {
      account: {
        id: 'acc_rose',
        name: 'Rose',
        role: 'verified' as const,
        lightningAddress: null,
      },
      grant: {
        status: 'pending' as const,
        appliedAt: 1,
        trialUtcDate: null,
        admittedAt: null,
        decidedAt: null,
      },
      messages: [],
    };
    expect(fundingApplicationDetailSchema.parse(detail)).toEqual(detail);
  });
});

describe('fundingDecisionResultSchema', () => {
  it('accepts a nullable funding object', () => {
    expect(
      fundingDecisionResultSchema.parse({
        id: 'acc_1',
        name: null,
        role: 'verified',
        funding: null,
      }).funding,
    ).toBeNull();
  });
});

describe('FORUM_MESSAGE_MAX_LENGTH', () => {
  it('matches the api POST /messages cap', () => {
    expect(FORUM_MESSAGE_MAX_LENGTH).toBe(8000);
  });
});

describe('CONTACT_MESSAGE_MAX_LENGTH', () => {
  it('matches the api POST /contact cap', () => {
    expect(CONTACT_MESSAGE_MAX_LENGTH).toBe(8000);
  });
});

describe('contactSchema', () => {
  it('accepts a well-formed contact message', () => {
    const message = {
      id: 'c1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
    };
    expect(contactSchema.parse(message)).toEqual(message);
  });

  it('rejects an empty text', () => {
    expect(() =>
      contactSchema.parse({
        id: 'c1',
        name: 'Ada',
        text: '',
        createdAt: '2026-08-28T12:00:00.000Z',
      }),
    ).toThrow();
  });
});

describe('conversationSchema', () => {
  it('accepts an empty lastText', () => {
    const row = {
      id: 'c1',
      kind: 'member_member',
      name: 'Bob',
      lastText: '',
      lastAt: '2026-08-28T12:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
      lastMessageId: null,
      unread: false,
      unreadMessageCount: 0,
    };
    expect(conversationSchema.parse(row)).toEqual(row);
    expect(conversationListSchema.parse({ conversations: [row] })).toEqual({
      conversations: [row],
      unreadCount: 0,
    });
  });

  it('defaults missing unread to false and missing unreadCount and unreadMessageCount to 0', () => {
    const row = {
      id: 'c1',
      kind: 'member_member',
      name: 'Bob',
      lastText: 'Hi',
      lastAt: '2026-08-28T12:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
    };
    expect(conversationSchema.parse(row)).toEqual({
      ...row,
      unread: false,
      unreadMessageCount: 0,
    });
    expect(conversationListSchema.parse({ conversations: [row] })).toEqual({
      conversations: [{ ...row, unread: false, unreadMessageCount: 0 }],
      unreadCount: 0,
    });
  });

  it('accepts unread true and unreadCount', () => {
    const row = {
      id: 'c1',
      kind: 'member_member',
      name: 'Bob',
      lastText: 'Hi',
      lastAt: '2026-08-28T12:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
      lastMessageId: null,
      unread: true,
      unreadMessageCount: 2,
    };
    expect(conversationSchema.parse(row)).toEqual(row);
    expect(conversationListSchema.parse({ conversations: [row], unreadCount: 1 })).toEqual({
      conversations: [row],
      unreadCount: 1,
    });
  });

  it('rejects a negative unreadCount', () => {
    expect(() => conversationListSchema.parse({ conversations: [], unreadCount: -1 })).toThrow();
  });

  it('rejects a negative unreadMessageCount', () => {
    expect(() =>
      conversationSchema.parse({
        id: 'c1',
        kind: 'member_member',
        name: 'Bob',
        lastText: 'Hi',
        lastAt: '2026-08-28T12:00:00.000Z',
        lastFromMe: false,
        lastSats: 0,
        unread: true,
        unreadMessageCount: -1,
      }),
    ).toThrow();
  });

  it('accepts lastFromMe true and false', () => {
    const incoming = {
      id: 'c1',
      kind: 'member_member',
      name: 'Bob',
      lastText: 'Hi',
      lastAt: '2026-08-28T12:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
      lastMessageId: null,
      unread: false,
      unreadMessageCount: 0,
    };
    const outgoing = { ...incoming, lastFromMe: true };
    expect(conversationSchema.parse(incoming)).toEqual(incoming);
    expect(conversationSchema.parse(outgoing)).toEqual(outgoing);
  });

  it('rejects a missing kind', () => {
    expect(() =>
      conversationSchema.parse({
        id: 'c1',
        name: 'Bob',
        lastText: '',
        lastAt: '2026-08-28T12:00:00.000Z',
        lastFromMe: false,
        lastSats: 0,
      }),
    ).toThrow();
  });

  it('rejects a missing lastFromMe', () => {
    expect(() =>
      conversationSchema.parse({
        id: 'c1',
        kind: 'member_member',
        name: 'Bob',
        lastText: '',
        lastAt: '2026-08-28T12:00:00.000Z',
      }),
    ).toThrow();
  });

  it('rejects an invalid kind', () => {
    expect(() =>
      conversationSchema.parse({
        id: 'c1',
        kind: 'forum',
        name: 'Bob',
        lastText: '',
        lastAt: '2026-08-28T12:00:00.000Z',
        lastFromMe: false,
        lastSats: 0,
      }),
    ).toThrow();
  });

  it('accepts an optional accountId', () => {
    const row = {
      id: 'c1',
      kind: 'member_member' as const,
      name: 'Bob',
      lastText: 'Hi',
      lastAt: '2026-08-28T12:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
      accountId: 'acc_1',
    };
    expect(conversationSchema.parse(row)).toEqual({
      ...row,
      unread: false,
      unreadMessageCount: 0,
    });
  });

  it('rejects an empty accountId', () => {
    expect(() =>
      conversationSchema.parse({
        id: 'c1',
        kind: 'member_member',
        name: 'Bob',
        lastText: 'Hi',
        lastAt: '2026-08-28T12:00:00.000Z',
        lastFromMe: false,
        lastSats: 0,
        accountId: '',
      }),
    ).toThrow();
  });
});

describe('conversationResponseSchema', () => {
  it('accepts a moderator_group conversation wrapper', () => {
    const conversation = {
      id: 'conv-mod',
      kind: 'moderator_group',
      name: 'Moderators',
      lastText: 'Hello mods',
      lastAt: '2026-08-28T15:00:00.000Z',
      lastFromMe: false,
      lastSats: 0,
    };
    expect(conversationResponseSchema.parse({ conversation })).toEqual({
      conversation: { ...conversation, unread: false, unreadMessageCount: 0 },
    });
    expect(
      conversationResponseSchema.parse({ conversation: { ...conversation, unread: true } })
        .conversation.unread,
    ).toBe(true);
  });
});

describe('conversationMessageSchema', () => {
  it('accepts a well-formed message', () => {
    const message = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: false,
      sats: 0,
      hasPhoto: false,
      photoCount: 0,
    };
    expect(conversationMessageSchema.parse(message)).toEqual(message);
    expect(
      conversationMessageSchema.parse({
        ...message,
        text: 'Ask @luna',
        mentions: [{ username: 'luna', accountId: 'acc-luna' }],
      }).mentions,
    ).toEqual([{ username: 'luna', accountId: 'acc-luna' }]);
    expect(conversationThreadSchema.parse({ messages: [message] })).toEqual({
      messages: [message],
    });
    expect(conversationThreadSchema.parse({ messages: [message], nextCursor: 'cur' })).toEqual({
      messages: [message],
      nextCursor: 'cur',
    });
    expect(() => conversationThreadSchema.parse({ messages: [message], nextCursor: '' })).toThrow();
  });

  it('accepts fromMe true and false', () => {
    const incoming = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: false,
      sats: 0,
      hasPhoto: false,
      photoCount: 0,
    };
    const outgoing = { ...incoming, fromMe: true };
    expect(conversationMessageSchema.parse(incoming)).toEqual(incoming);
    expect(conversationMessageSchema.parse(outgoing)).toEqual(outgoing);
  });

  it('rejects a missing fromMe', () => {
    expect(() =>
      conversationMessageSchema.parse({
        id: 'm1',
        name: 'Ada',
        text: 'Hello',
        createdAt: '2026-08-28T12:00:00.000Z',
      }),
    ).toThrow();
  });

  it('accepts an optional accountId', () => {
    const message = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: false,
      sats: 0,
      hasPhoto: false,
      photoCount: 0,
      accountId: 'acc_1',
    };
    expect(conversationMessageSchema.parse(message)).toEqual(message);
  });

  it('accepts an optional giftFor', () => {
    const message = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: false,
      sats: 0,
      hasPhoto: false,
      photoCount: 0,
      giftFor: 'm0',
    };
    expect(conversationMessageSchema.parse(message)).toEqual(message);
  });

  it('omits giftFor when absent', () => {
    const message = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: false,
      sats: 0,
    };
    const result = conversationMessageSchema.parse(message);
    expect(result.giftFor).toBeUndefined();
  });

  it('accepts empty text with sats', () => {
    const message = {
      id: 'm1',
      name: 'Ada',
      text: '',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: true,
      sats: 21,
      hasPhoto: false,
      photoCount: 0,
    };
    expect(conversationMessageSchema.parse(message)).toEqual(message);
  });

  it('rejects an empty accountId', () => {
    expect(() =>
      conversationMessageSchema.parse({
        id: 'm1',
        name: 'Ada',
        text: 'Hello',
        createdAt: '2026-08-28T12:00:00.000Z',
        fromMe: false,
        sats: 0,
        hasPhoto: false,
        photoCount: 0,
        accountId: '',
      }),
    ).toThrow();
  });

  it('rejects a missing sats', () => {
    expect(() =>
      conversationMessageSchema.parse({
        id: 'm1',
        name: 'Ada',
        text: 'Hello',
        createdAt: '2026-08-28T12:00:00.000Z',
        fromMe: false,
      }),
    ).toThrow();
  });

  it('keeps stored fiat keys optional, nullable, and two-decimal', () => {
    const message = {
      id: 'm1',
      name: 'Ada',
      text: 'Hello',
      createdAt: '2026-08-28T12:00:00.000Z',
      fromMe: false,
      sats: 21,
      hasPhoto: false,
      photoCount: 0,
    };
    const omitted = conversationMessageSchema.parse(message);
    expect(omitted.amountUsd).toBeUndefined();
    expect(omitted.amountChf).toBeUndefined();
    expect(omitted.amountEur).toBeUndefined();
    expect(omitted.amountPhp).toBeUndefined();
    expect(conversationMessageSchema.parse({ ...message, amountUsd: null }).amountUsd).toBeNull();
    expect(conversationMessageSchema.parse({ ...message, amountUsd: '5.00' }).amountUsd).toBe(
      '5.00',
    );
    expect(() => conversationMessageSchema.parse({ ...message, amountUsd: '5' })).toThrow();
  });
});

describe('conversationInvoiceSchema', () => {
  it('accepts pr, amountSats, and messageId', () => {
    const invoice = { pr: 'lnbc21n1test', amountSats: 21, messageId: 'm-gift' };
    expect(conversationInvoiceSchema.parse(invoice)).toEqual(invoice);
  });

  it('accepts sparkInvoice as a string or null and rejects an empty one', () => {
    const invoice = { pr: 'lnbc21n1test', amountSats: 21, messageId: 'm-gift' };
    expect(conversationInvoiceSchema.parse({ ...invoice, sparkInvoice: 'spark1x' })).toEqual({
      ...invoice,
      sparkInvoice: 'spark1x',
    });
    expect(conversationInvoiceSchema.parse({ ...invoice, sparkInvoice: null })).toEqual({
      ...invoice,
      sparkInvoice: null,
    });
    expect(() => conversationInvoiceSchema.parse({ ...invoice, sparkInvoice: '' })).toThrow();
  });
});

describe('messageInvoiceSchema', () => {
  it('parses bodies with and without sparkInvoice and keeps the other fields', () => {
    const invoice = { pr: 'lnbc21n1test', amountSats: 21 };
    expect(messageInvoiceSchema.parse(invoice)).toEqual(invoice);
    expect(messageInvoiceSchema.parse({ ...invoice, sparkInvoice: 'spark1x' })).toEqual({
      ...invoice,
      sparkInvoice: 'spark1x',
    });
    expect(messageInvoiceSchema.parse({ ...invoice, sparkInvoice: null })).toEqual({
      ...invoice,
      sparkInvoice: null,
    });
    expect(() => messageInvoiceSchema.parse({ ...invoice, sparkInvoice: 7 })).toThrow();
  });
});

describe('notificationSchema', () => {
  const base = {
    id: 'n1',
    parentId: 'p1',
    replyId: 'r1',
    name: 'Bob',
    text: '',
    createdAt: '2026-08-28T12:00:00.000Z',
    readAt: null,
  };

  it('accepts a well-formed forum_reply and list, including readAt null and empty text', () => {
    const row = { ...base, type: 'forum_reply' as const };
    expect(notificationSchema.parse(row)).toEqual({ ...row, personal: false });
    expect(notificationListSchema.parse({ notifications: [row], unreadCount: 1 })).toEqual({
      notifications: [{ ...row, personal: false }],
      unreadCount: 1,
    });
  });

  it('accepts forum_post', () => {
    const row = { ...base, type: 'forum_post' as const, text: 'Hello living room' };
    expect(notificationSchema.parse(row)).toEqual({ ...row, personal: false });
  });

  it('accepts zap', () => {
    const row = { ...base, type: 'zap' as const, text: '21' };
    expect(notificationSchema.parse(row)).toEqual({ ...row, personal: false });
  });

  it('accepts heart', () => {
    const row = { ...base, type: 'heart' as const, text: '1' };
    expect(notificationSchema.parse(row)).toEqual({ ...row, personal: false });
  });

  it('accepts moderator_appointed', () => {
    const row = {
      ...base,
      type: 'moderator_appointed' as const,
      parentId: 'acc_1',
      replyId: 'acc_1',
    };
    expect(notificationSchema.parse(row)).toEqual({ ...row, personal: false });
  });

  it('accepts moderator_proposal', () => {
    const row = {
      ...base,
      type: 'moderator_proposal' as const,
      parentId: 'acc_1',
      replyId: 'acc_1',
    };
    expect(notificationSchema.parse(row)).toEqual({ ...row, personal: false });
  });

  it('keeps personal when the api sends it', () => {
    const row = { ...base, type: 'forum_mention' as const, personal: true };
    expect(notificationSchema.parse(row)).toEqual(row);
    expect(notificationSchema.parse({ ...row, personal: false }).personal).toBe(false);
  });

  it('treats a missing personal field as false', () => {
    const parsed = notificationSchema.parse({ ...base, type: 'heart' as const });
    expect(parsed.personal).toBe(false);
  });

  it('rejects a personal field that is not a boolean', () => {
    expect(() => notificationSchema.parse({ ...base, type: 'heart', personal: 'yes' })).toThrow();
  });

  it('rejects an unknown type', () => {
    expect(() => notificationSchema.parse({ ...base, type: 'other' })).toThrow();
  });
});

describe('vapidPublicSchema', () => {
  it('accepts a non-empty public key', () => {
    expect(vapidPublicSchema.parse({ publicKey: 'BAAAA' })).toEqual({ publicKey: 'BAAAA' });
  });

  it('rejects an empty public key', () => {
    expect(() => vapidPublicSchema.parse({ publicKey: '' })).toThrow();
  });
});

describe('pushSubscriptionResponseSchema', () => {
  it('accepts endpoint plus createdAt', () => {
    const body = { endpoint: 'https://push.example/sub', createdAt: '2026-08-30T00:00:00.000Z' };
    expect(pushSubscriptionResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects a missing endpoint', () => {
    expect(() =>
      pushSubscriptionResponseSchema.parse({ createdAt: '2026-08-30T00:00:00.000Z' }),
    ).toThrow();
  });
});

describe('forumMessageRowsSchema', () => {
  const good = {
    id: 'm1',
    name: 'Ada',
    text: 'Hello',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
  };
  const emptyAboutMe = { ...good, id: 'm2', text: '' };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the valid rows in order and warns with the dropped count only', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rows = forumMessageRowsSchema.parse([good, emptyAboutMe, { ...good, id: 'm3' }]);
    expect(rows.map((row) => row.id)).toEqual(['m1', 'm3']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('Skipped 1 forum note(s) that failed the note schema');
  });

  it('returns no rows when every row fails, without failing the list', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(forumMessageRowsSchema.parse([emptyAboutMe, null, 'x'])).toEqual([]);
  });

  it('does not warn when every row passes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(forumMessageRowsSchema.parse([good])).toHaveLength(1);
    expect(forumMessageRowsSchema.parse([])).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('rejects a list that is not an array', () => {
    expect(() => forumMessageRowsSchema.parse({ 0: good })).toThrow();
  });

  it('parses forum list and reply pages row by row and keeps the cursor', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const page = forumListSchema.parse({ messages: [emptyAboutMe, good], nextCursor: 'next' });
    expect(page.messages.map((row) => row.id)).toEqual(['m1']);
    expect(page.nextCursor).toBe('next');
    expect(forumRepliesSchema.parse({ messages: [good, emptyAboutMe] }).messages).toHaveLength(1);
    expect(() => forumListSchema.parse({ messages: 'nope' })).toThrow();
    expect(() => forumListSchema.parse({ messages: [], nextCursor: '' })).toThrow();
  });

  it('reads an empty About me profile note as null and keeps a valid one', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const profile = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Carol',
      location: null,
      role: 'verified' as const,
      lightningAddress: null,
      createdAt: '2026-01-15T12:00:00.000Z',
      aboutMe: '',
      profileMessage: emptyAboutMe,
      postCount: 1,
      replyCount: 0,
    };
    expect(memberProfileSchema.parse(profile).profileMessage).toBeNull();
    expect(memberProfileSchema.parse({ ...profile, profileMessage: good }).profileMessage?.id).toBe(
      'm1',
    );
    expect(() => memberProfileSchema.parse({ ...profile, profileMessage: 'nope' })).toThrow();
    expect(() => memberProfileSchema.parse({ ...profile, profileMessage: undefined })).toThrow();
  });

  it('keeps the valid posts of a grant application', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const detail = fundingApplicationDetailSchema.parse({
      account: { id: 'acc_rose', name: 'Rose', role: 'verified', lightningAddress: null },
      grant: {
        status: 'pending',
        appliedAt: 1,
        trialUtcDate: null,
        admittedAt: null,
        decidedAt: null,
      },
      messages: [emptyAboutMe, good],
    });
    expect(detail.messages.map((row) => row.id)).toEqual(['m1']);
  });
});

describe('forumMessageSchema', () => {
  const base = {
    id: 'm1',
    name: 'Ada',
    text: 'Hello',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    role: 'basis' as const,
    replyCount: 0,
  };

  it('accepts text with no photo', () => {
    expect(forumMessageSchema.parse(base)).toEqual({
      ...base,
      hasVideo: false,
      videoContentType: null,
      replyCount: 0,
      heartCount: 0,
      hearted: false,
      photoCount: 0,
    });
  });

  it('accepts an optional parentId on replies', () => {
    expect(forumMessageSchema.parse(base).parentId).toBeUndefined();
    expect(forumMessageSchema.parse({ ...base, parentId: 'parent-1' }).parentId).toBe('parent-1');
  });

  it('accepts optional deletedAt and deletedBy on staff hidden rows', () => {
    const hidden = forumMessageSchema.parse({
      ...base,
      deletedAt: '2026-08-29T15:00:00.000Z',
      deletedBy: { id: 'acc_mod', name: 'Ada', role: 'moderator' },
    });
    expect(hidden.deletedAt).toBe('2026-08-29T15:00:00.000Z');
    expect(hidden.deletedBy).toEqual({ id: 'acc_mod', name: 'Ada', role: 'moderator' });
    expect(forumMessageSchema.parse(base).deletedAt).toBeUndefined();
    expect(forumMessageSchema.parse(base).deletedBy).toBeUndefined();
  });

  it('accepts a listed shop npub or null', () => {
    const npub = `npub1${'2'.repeat(58)}`;
    expect(forumMessageSchema.parse({ ...base, shopNpub: npub }).shopNpub).toBe(npub);
    expect(forumMessageSchema.parse({ ...base, shopNpub: null }).shopNpub).toBeNull();
    expect(forumMessageSchema.parse(base).shopNpub).toBeUndefined();
    expect(() => forumMessageSchema.parse({ ...base, shopNpub: 'npub1bad' })).toThrow();
  });

  it('omits goalSats when the payload has no key', () => {
    const parsed = forumMessageSchema.parse(base);
    expect(parsed.goalSats).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, 'goalSats')).toBe(false);
  });

  it('keeps goalSats 21000', () => {
    expect(forumMessageSchema.parse({ ...base, goalSats: 21000 }).goalSats).toBe(21000);
  });

  it('rejects goalSats 0, negative, and 1.5', () => {
    expect(() => forumMessageSchema.parse({ ...base, goalSats: 0 })).toThrow();
    expect(() => forumMessageSchema.parse({ ...base, goalSats: -1 })).toThrow();
    expect(() => forumMessageSchema.parse({ ...base, goalSats: 1.5 })).toThrow();
  });

  it('leaves missing goal currency keys undefined', () => {
    const parsed = forumMessageSchema.parse(base);
    expect(parsed.goalCurrency).toBeUndefined();
    expect(parsed.goalAmount).toBeUndefined();
    expect(parsed.goalAmountUsd).toBeUndefined();
    expect(parsed.goalAmountChf).toBeUndefined();
    expect(parsed.goalAmountEur).toBeUndefined();
    expect(parsed.goalAmountPhp).toBeUndefined();
  });

  it('parses goalCurrency BTC and goalAmount 10.125', () => {
    const parsed = forumMessageSchema.parse({
      ...base,
      goalCurrency: 'BTC',
      goalAmount: '10.125',
    });
    expect(parsed.goalCurrency).toBe('BTC');
    expect(parsed.goalAmount).toBe('10.125');
  });

  it('rejects goalAmount nope, a comma, and more than eight fraction digits', () => {
    expect(() => forumMessageSchema.parse({ ...base, goalAmount: 'nope' })).toThrow();
    expect(() => forumMessageSchema.parse({ ...base, goalAmount: '10,5' })).toThrow();
    expect(() => forumMessageSchema.parse({ ...base, goalAmount: '10.123456789' })).toThrow();
  });

  it('keeps goalAmountUsd 1.00 and null and rejects 1.5', () => {
    expect(forumMessageSchema.parse({ ...base, goalAmountUsd: '1.00' }).goalAmountUsd).toBe('1.00');
    expect(forumMessageSchema.parse({ ...base, goalAmountUsd: null }).goalAmountUsd).toBeNull();
    expect(() => forumMessageSchema.parse({ ...base, goalAmountUsd: '1.5' })).toThrow();
  });

  it('still parses a legacy ask that only has goalSats', () => {
    const parsed = forumMessageSchema.parse({ ...base, goalSats: 21000 });
    expect(parsed.goalSats).toBe(21000);
    expect(parsed.goalCurrency).toBeUndefined();
    expect(parsed.goalAmount).toBeUndefined();
  });

  it('omits goalRepayable when the payload has no key', () => {
    const parsed = forumMessageSchema.parse(base);
    expect(parsed.goalRepayable).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, 'goalRepayable')).toBe(false);
  });

  it('keeps goalRepayable true', () => {
    expect(forumMessageSchema.parse({ ...base, goalRepayable: true }).goalRepayable).toBe(true);
  });

  it('keeps an optional ISO goalClosedAt and omits it on an open or older credit', () => {
    const open = forumMessageSchema.parse({ ...base, goalRepayable: true });
    expect(open.goalClosedAt).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(open, 'goalClosedAt')).toBe(false);
    expect(
      forumMessageSchema.parse({
        ...base,
        goalRepayable: true,
        goalClosedAt: '2026-10-03T10:00:00.000Z',
      }).goalClosedAt,
    ).toBe('2026-10-03T10:00:00.000Z');
    expect(() =>
      forumMessageSchema.parse({ ...base, goalRepayable: true, goalClosedAt: 'closed' }),
    ).toThrow();
  });

  it('keeps an optional ISO goalFundedAt and omits it on a collecting credit', () => {
    const collecting = forumMessageSchema.parse({ ...base, goalRepayable: true });
    expect(collecting.goalFundedAt).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(collecting, 'goalFundedAt')).toBe(false);
    expect(
      forumMessageSchema.parse({
        ...base,
        goalRepayable: true,
        goalFundedAt: '2026-10-03T10:00:00.000Z',
      }).goalFundedAt,
    ).toBe('2026-10-03T10:00:00.000Z');
    expect(() =>
      forumMessageSchema.parse({ ...base, goalRepayable: true, goalFundedAt: 'funded' }),
    ).toThrow();
  });

  it('rejects goalRepayable false', () => {
    expect(() => forumMessageSchema.parse({ ...base, goalRepayable: false })).toThrow();
  });

  it('accepts an empty text when hasPhoto is true', () => {
    const photoOnly = { ...base, text: '', hasPhoto: true };
    expect(forumMessageSchema.parse(photoOnly)).toEqual({
      ...photoOnly,
      hasVideo: false,
      videoContentType: null,
      replyCount: 0,
      heartCount: 0,
      hearted: false,
      photoCount: 1,
    });
  });

  it('keeps an explicit photoCount of 2', () => {
    expect(forumMessageSchema.parse({ ...base, hasPhoto: true, photoCount: 2 }).photoCount).toBe(2);
  });

  it('rejects photoCount 11 and -1', () => {
    expect(() => forumMessageSchema.parse({ ...base, hasPhoto: true, photoCount: 11 })).toThrow();
    expect(() => forumMessageSchema.parse({ ...base, hasPhoto: true, photoCount: -1 })).toThrow();
  });

  it('accepts an empty text when hasVideo is true', () => {
    const videoOnly = { ...base, text: '', hasVideo: true };
    expect(forumMessageSchema.parse(videoOnly)).toEqual({
      ...videoOnly,
      videoContentType: null,
      replyCount: 0,
      heartCount: 0,
      hearted: false,
      photoCount: 0,
    });
  });

  it('rejects an empty text when hasPhoto is false', () => {
    expect(() => forumMessageSchema.parse({ ...base, text: '', hasPhoto: false })).toThrow();
  });

  it('accepts an empty text when sats is positive', () => {
    const giftOnly = { ...base, text: '', sats: 21 };
    expect(forumMessageSchema.parse(giftOnly)).toEqual({
      ...giftOnly,
      hasVideo: false,
      videoContentType: null,
      replyCount: 0,
      heartCount: 0,
      hearted: false,
      photoCount: 0,
    });
  });

  it('rejects a missing hasPhoto flag', () => {
    expect(() =>
      forumMessageSchema.parse({
        id: base.id,
        name: base.name,
        text: base.text,
        createdAt: base.createdAt,
      }),
    ).toThrow();
  });

  it('accepts the three video MIME values and null', () => {
    expect(
      forumMessageSchema.parse({ ...base, hasVideo: true, videoContentType: 'video/mp4' })
        .videoContentType,
    ).toBe('video/mp4');
    expect(
      forumMessageSchema.parse({ ...base, hasVideo: true, videoContentType: 'video/webm' })
        .videoContentType,
    ).toBe('video/webm');
    expect(
      forumMessageSchema.parse({ ...base, hasVideo: true, videoContentType: 'video/quicktime' })
        .videoContentType,
    ).toBe('video/quicktime');
    expect(forumMessageSchema.parse({ ...base, videoContentType: null }).videoContentType).toBe(
      null,
    );
  });

  it('rejects an unknown videoContentType string', () => {
    expect(() =>
      forumMessageSchema.parse({ ...base, hasVideo: true, videoContentType: 'video/ogg' }),
    ).toThrow();
  });

  it('keeps stored fiat keys optional, nullable, and two-decimal', () => {
    const omitted = forumMessageSchema.parse(base);
    expect(omitted.amountUsd).toBeUndefined();
    expect(omitted.amountChf).toBeUndefined();
    expect(omitted.amountEur).toBeUndefined();
    expect(omitted.amountPhp).toBeUndefined();
    expect(forumMessageSchema.parse({ ...base, amountUsd: null }).amountUsd).toBeNull();
    expect(forumMessageSchema.parse({ ...base, amountUsd: '5.00' }).amountUsd).toBe('5.00');
    expect(() => forumMessageSchema.parse({ ...base, amountUsd: '5' })).toThrow();
  });

  it('keeps receivedSats and received fiat on a reply payload', () => {
    const parsed = forumMessageSchema.parse({
      ...base,
      parentId: 'parent-1',
      receivedSats: 21,
      receivedAmountUsd: '0.02',
      receivedAmountChf: '0.01',
      receivedAmountEur: '0.02',
      receivedAmountPhp: '1.20',
    });
    expect(parsed.receivedSats).toBe(21);
    expect(parsed.receivedAmountUsd).toBe('0.02');
    expect(parsed.receivedAmountChf).toBe('0.01');
    expect(parsed.receivedAmountEur).toBe('0.02');
    expect(parsed.receivedAmountPhp).toBe('1.20');
  });

  it('leaves receivedSats and received fiat undefined when omitted', () => {
    const parsed = forumMessageSchema.parse(base);
    expect(parsed.receivedSats).toBeUndefined();
    expect(parsed.receivedAmountUsd).toBeUndefined();
    expect(parsed.receivedAmountChf).toBeUndefined();
    expect(parsed.receivedAmountEur).toBeUndefined();
    expect(parsed.receivedAmountPhp).toBeUndefined();
  });

  it('keeps receivedSats 0', () => {
    expect(forumMessageSchema.parse({ ...base, receivedSats: 0 }).receivedSats).toBe(0);
  });

  it('rejects a negative receivedSats', () => {
    expect(() => forumMessageSchema.parse({ ...base, receivedSats: -1 })).toThrow();
  });

  it('rejects a non-integer receivedSats', () => {
    expect(() => forumMessageSchema.parse({ ...base, receivedSats: 1.5 })).toThrow();
  });
});

describe('forumPlacesResponseSchema', () => {
  it('accepts shopNpub as an npub or null and normalizes an omitted field to null', () => {
    const row = {
      id: 'm1',
      name: 'Ada',
      createdAt: '2026-08-28T12:00:00.000Z',
      lat: 47.37,
      lng: 8.54,
      label: 'Zurich',
    };
    const npub = `npub1${'2'.repeat(58)}`;
    expect(
      forumPlacesResponseSchema.parse({ places: [{ ...row, shopNpub: npub }] }).places[0]?.shopNpub,
    ).toBe(npub);
    expect(
      forumPlacesResponseSchema.parse({ places: [{ ...row, shopNpub: null }] }).places[0]?.shopNpub,
    ).toBeNull();
    expect(forumPlacesResponseSchema.parse({ places: [row] }).places[0]?.shopNpub).toBeNull();
    expect(() =>
      forumPlacesResponseSchema.parse({ places: [{ ...row, shopNpub: 'npub1bad' }] }),
    ).toThrow();
  });
});

describe('shopResponseSchema', () => {
  const npub = `npub1${'2'.repeat(58)}`;
  const shop = {
    npub,
    messageId: '11111111-1111-4111-8111-111111111111',
    name: 'Cafe Luna',
    description: 'Coffee and bitcoin',
    place: {
      lat: 47.37,
      lng: 8.54,
      label: 'Zurich',
      address: {
        street: 'Moon Street',
        houseNumber: '21',
        postalCode: '8000',
        city: 'Zurich',
        country: 'CH',
      },
    },
    photos: [{ url: '/messages/111/photo.jpg', width: 1280, height: 960 }],
    payUsername: 'luna',
    nip05: 'luna@21.gifts',
    createdAt: '2026-08-28T12:00:00.000Z',
  };

  it('parses the complete public shop envelope', () => {
    expect(shopResponseSchema.parse({ shop })).toEqual({ shop });
  });

  it('accepts null photo dimensions, payment username, and NIP-05', () => {
    const parsed = shopResponseSchema.parse({
      shop: {
        ...shop,
        photos: [{ url: '/messages/111/photo.jpg', width: null, height: null }],
        payUsername: null,
        nip05: null,
      },
    });
    expect(parsed.shop.photos[0]).toMatchObject({ width: null, height: null });
    expect(parsed.shop.payUsername).toBeNull();
    expect(parsed.shop.nip05).toBeNull();
  });

  it('accepts a shop with no pin and a pin with no address', () => {
    expect(shopResponseSchema.parse({ shop: { ...shop, place: null } }).shop.place).toBeNull();
    expect(
      shopResponseSchema.parse({
        shop: { ...shop, place: { ...shop.place, address: null } },
      }).shop.place?.address,
    ).toBeNull();
  });

  it('rejects an invalid npub and invalid coordinates', () => {
    expect(() => shopResponseSchema.parse({ shop: { ...shop, npub: 'npub1bad' } })).toThrow();
    expect(() =>
      shopResponseSchema.parse({ shop: { ...shop, place: { ...shop.place, lat: 91 } } }),
    ).toThrow();
  });
});

describe('forumMessageSchema place', () => {
  const base = {
    id: 'm1',
    name: 'Ada',
    text: 'Hello',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
    role: 'basis' as const,
    replyCount: 0,
  };

  it('accepts a valid place', () => {
    expect(
      forumMessageSchema.parse({
        ...base,
        place: { lat: 1.2, lng: 3.4, label: 'Harbor' },
      }).place,
    ).toEqual({ lat: 1.2, lng: 3.4, label: 'Harbor' });
  });

  it('accepts a place that omits the label', () => {
    expect(
      forumMessageSchema.parse({
        ...base,
        place: { lat: 1.2, lng: 3.4 },
      }).place,
    ).toEqual({ lat: 1.2, lng: 3.4 });
  });

  it('accepts a null place label', () => {
    expect(
      forumMessageSchema.parse({
        ...base,
        place: { lat: 1.2, lng: 3.4, label: null },
      }).place,
    ).toEqual({ lat: 1.2, lng: 3.4, label: null });
  });

  it('throws when lat is 91', () => {
    expect(() =>
      forumMessageSchema.parse({
        ...base,
        place: { lat: 91, lng: 3.4, label: null },
      }),
    ).toThrow();
  });

  it('throws when lng is 181', () => {
    expect(() =>
      forumMessageSchema.parse({
        ...base,
        place: { lat: 1.2, lng: 181, label: null },
      }),
    ).toThrow();
  });

  it('throws when the place label is 81 characters', () => {
    expect(() =>
      forumMessageSchema.parse({
        ...base,
        place: { lat: 1.2, lng: 3.4, label: 'x'.repeat(81) },
      }),
    ).toThrow();
  });

  it('leaves omitted place undefined', () => {
    expect(forumMessageSchema.parse(base).place).toBeUndefined();
  });

  it('accepts a structured address and a null address', () => {
    const address = {
      street: 'Bahnhofstrasse',
      houseNumber: '12',
      postalCode: '8001',
      city: 'Zürich',
      country: 'CH',
    };
    expect(
      forumMessageSchema.parse({
        ...base,
        place: { lat: 47.3769, lng: 8.5417, label: "Kiki's Bakery", address },
      }).place,
    ).toEqual({ lat: 47.3769, lng: 8.5417, label: "Kiki's Bakery", address });
    expect(
      forumMessageSchema.parse({
        ...base,
        place: { lat: 47.3769, lng: 8.5417, label: "Kiki's Bakery", address: null },
      }).place,
    ).toEqual({ lat: 47.3769, lng: 8.5417, label: "Kiki's Bakery", address: null });
  });

  it('throws when an address field is missing', () => {
    expect(() =>
      forumMessageSchema.parse({
        ...base,
        place: {
          lat: 47.3769,
          lng: 8.5417,
          label: "Kiki's Bakery",
          address: {
            street: 'Bahnhofstrasse',
            houseNumber: '12',
            postalCode: '8001',
            city: 'Zürich',
          },
        },
      }),
    ).toThrow();
  });

  it('throws when empty text has a place but no photo, video, or sats', () => {
    expect(() =>
      forumMessageSchema.parse({
        ...base,
        text: '',
        hasPhoto: false,
        hasVideo: false,
        sats: 0,
        place: { lat: 1.2, lng: 3.4, label: 'Harbor' },
      }),
    ).toThrow();
  });
});

describe('accountSchema', () => {
  it('accepts a well-formed account', () => {
    expect(accountSchema.parse(account)).toEqual(account);
  });

  it('accepts the legacy address-verified flag from the api', () => {
    const linked = {
      ...account,
      lightningAddress: null,
      lightningAddressVerified: true,
    };
    expect(accountSchema.parse(linked)).toEqual(linked);
  });

  it('accepts a named account', () => {
    const named = { ...account, name: 'Ada' };
    expect(accountSchema.parse(named)).toEqual(named);
  });

  it('accepts omitted, null, and supported account preferences', () => {
    expect(accountSchema.parse(account).locale).toBeUndefined();
    expect(accountSchema.parse(account).fiat).toBeUndefined();
    expect(accountSchema.parse({ ...account, locale: null, fiat: null })).toMatchObject({
      locale: null,
      fiat: null,
    });
    expect(accountSchema.parse({ ...account, locale: 'fil', fiat: 'PHP' })).toMatchObject({
      locale: 'fil',
      fiat: 'PHP',
    });
  });

  it('rejects a non-string name', () => {
    expect(() => accountSchema.parse({ ...account, name: 1 })).toThrow();
  });

  it('rejects an empty name', () => {
    expect(() => accountSchema.parse({ ...account, name: '' })).toThrow();
  });

  it('accepts founder, fond, software developer, director, and verified roles', () => {
    expect(accountSchema.parse({ ...account, role: 'founder' }).role).toBe('founder');
    expect(accountSchema.parse({ ...account, role: 'fond' }).role).toBe('fond');
    expect(accountSchema.parse({ ...account, role: 'director' }).role).toBe('director');
    expect(accountSchema.parse({ ...account, role: 'software_developer' }).role).toBe(
      'software_developer',
    );
    expect(accountSchema.parse({ ...account, role: 'verified' }).role).toBe('verified');
  });

  it('rejects an unknown role', () => {
    expect(() => accountSchema.parse({ ...account, role: 'admin' })).toThrow();
  });

  it('rejects a non-boolean verification flag', () => {
    expect(() => accountSchema.parse({ ...account, lightningAddressVerified: 'yes' })).toThrow();
  });

  it('accepts socialRecoverySetUp true and false, and parses without it', () => {
    expect(accountSchema.parse(account).socialRecoverySetUp).toBeUndefined();
    expect(accountSchema.parse({ ...account, socialRecoverySetUp: true }).socialRecoverySetUp).toBe(
      true,
    );
    expect(
      accountSchema.parse({ ...account, socialRecoverySetUp: false }).socialRecoverySetUp,
    ).toBe(false);
    expect(() => accountSchema.parse({ ...account, socialRecoverySetUp: 'yes' })).toThrow();
  });

  it('accepts forumLawsDismissed true and false', () => {
    expect(accountSchema.parse({ ...account, forumLawsDismissed: false }).forumLawsDismissed).toBe(
      false,
    );
    expect(accountSchema.parse({ ...account, forumLawsDismissed: true }).forumLawsDismissed).toBe(
      true,
    );
  });

  it('rejects a non-boolean forumLawsDismissed flag', () => {
    expect(() => accountSchema.parse({ ...account, forumLawsDismissed: 'yes' })).toThrow();
  });

  it('accepts a null linkingKey for passkey accounts', () => {
    expect(accountSchema.parse({ ...account, linkingKey: null }).linkingKey).toBeNull();
  });

  it('accepts a null rulesAgreedAt', () => {
    expect(accountSchema.parse(account).rulesAgreedAt).toBeNull();
  });

  it('accepts a positive rulesAgreedAt timestamp', () => {
    const agreed = { ...account, rulesAgreedAt: 1_700_000_001 };
    expect(accountSchema.parse(agreed).rulesAgreedAt).toBe(1_700_000_001);
  });

  it('rejects a missing rulesAgreedAt field', () => {
    expect(() =>
      accountSchema.parse(
        Object.fromEntries(Object.entries(account).filter(([key]) => key !== 'rulesAgreedAt')),
      ),
    ).toThrow();
  });

  it('rejects a string rulesAgreedAt timestamp', () => {
    expect(() => accountSchema.parse({ ...account, rulesAgreedAt: '1700000001' })).toThrow();
  });

  it('rejects a missing viewKey', () => {
    const without: Record<string, unknown> = { ...account };
    delete without['viewKey'];
    expect(() => accountSchema.parse(without)).toThrow();
  });

  it('rejects an uppercase viewKey', () => {
    expect(() => accountSchema.parse({ ...account, viewKey: 'A'.repeat(64) })).toThrow();
  });

  it('rejects a viewKey with the wrong length', () => {
    expect(() => accountSchema.parse({ ...account, viewKey: 'a'.repeat(63) })).toThrow();
  });

  it('accepts a location string', () => {
    expect(accountSchema.parse({ ...account, location: 'Zug' }).location).toBe('Zug');
  });

  it('rejects an empty location', () => {
    expect(() => accountSchema.parse({ ...account, location: '' })).toThrow();
  });

  it('defaults omitted aboutMeHasPhoto to false', () => {
    const without: Record<string, unknown> = { ...account };
    delete without['aboutMeHasPhoto'];
    expect(accountSchema.parse(without).aboutMeHasPhoto).toBe(false);
  });

  it('accepts aboutMeHasPhoto true', () => {
    expect(accountSchema.parse({ ...account, aboutMeHasPhoto: true }).aboutMeHasPhoto).toBe(true);
  });

  it('rejects a non-boolean aboutMeHasPhoto', () => {
    expect(() => accountSchema.parse({ ...account, aboutMeHasPhoto: 'yes' })).toThrow();
  });

  it('accepts a missing notificationLevel and defaults the helper to all', () => {
    expect(accountNotificationLevel(accountSchema.parse(account))).toBe('all');
  });

  it('accepts a missing notifyHearts so older api bodies still parse', () => {
    expect(accountSchema.parse(account).notifyHearts).toBeUndefined();
  });

  it('accepts notifyHearts false', () => {
    expect(accountSchema.parse({ ...account, notifyHearts: false }).notifyHearts).toBe(false);
  });

  it('accepts all, active, mentions, and none notification levels', () => {
    expect(accountSchema.parse({ ...account, notificationLevel: 'all' }).notificationLevel).toBe(
      'all',
    );
    expect(accountSchema.parse({ ...account, notificationLevel: 'active' }).notificationLevel).toBe(
      'active',
    );
    expect(
      accountSchema.parse({ ...account, notificationLevel: 'mentions' }).notificationLevel,
    ).toBe('mentions');
    expect(accountSchema.parse({ ...account, notificationLevel: 'none' }).notificationLevel).toBe(
      'none',
    );
  });

  it('treats an unknown string notificationLevel as omitted', () => {
    const messages = accountSchema.parse({ ...account, notificationLevel: 'messages' });
    expect(messages.notificationLevel).toBeUndefined();
    expect(accountNotificationLevel(messages)).toBe('all');
    const nope = accountSchema.parse({ ...account, notificationLevel: 'nope' });
    expect(nope.notificationLevel).toBeUndefined();
    expect(accountNotificationLevel(nope)).toBe('all');
    expect(() => accountSchema.parse({ ...account, notificationLevel: 1 })).toThrow();
    expect(() => accountSchema.parse({ ...account, notificationLevel: null })).toThrow();
  });

  it('accepts omitted funding', () => {
    expect(accountSchema.parse(account).funding).toBeUndefined();
  });

  it('accepts funding null', () => {
    expect(accountSchema.parse({ ...account, funding: null }).funding).toBeNull();
  });

  it('accepts a funding object', () => {
    const funding = {
      status: 'none' as const,
      trialUtcDate: null,
      admittedAt: null,
      reviewedByName: null,
      shopPaymentDue: true,
      payoutToday: { state: 'blocked' as const, reason: 'shop_payment' },
    };
    expect(accountSchema.parse({ ...account, funding }).funding).toEqual(funding);
  });

  it('accepts an unknown shop-payment requirement', () => {
    const funding = {
      status: 'none' as const,
      trialUtcDate: null,
      admittedAt: null,
      reviewedByName: null,
      shopPaymentDue: null,
    };
    expect(accountSchema.parse({ ...account, funding }).funding).toEqual(funding);
  });

  describe('shop payment sums', () => {
    const base = {
      status: 'trial' as const,
      trialUtcDate: '2026-11-16',
      admittedAt: null,
      reviewedByName: null,
      shopPaymentDue: true,
      payoutToday: { state: 'blocked' as const, reason: 'shop_payment' },
    };

    it('accepts whole sats paid and required, including zero paid', () => {
      const funding = { ...base, shopPaymentSats: 0, shopPaymentRequiredSats: 500 };
      expect(accountSchema.parse({ ...account, funding }).funding).toEqual(funding);
    });

    it('accepts null for either sum', () => {
      const funding = { ...base, shopPaymentSats: null, shopPaymentRequiredSats: null };
      expect(accountSchema.parse({ ...account, funding }).funding).toEqual(funding);
    });

    it('leaves both sums undefined when an older api omits them', () => {
      const parsed = accountSchema.parse({ ...account, funding: base }).funding;
      expect(parsed?.shopPaymentSats).toBeUndefined();
      expect(parsed?.shopPaymentRequiredSats).toBeUndefined();
    });

    it.each([0, 150, null])('accepts %s for the sats the shop has not received', (pending) => {
      const funding = { ...base, shopPaymentPendingSats: pending };
      expect(accountSchema.parse({ ...account, funding }).funding).toEqual(funding);
    });

    it('leaves the pending sats undefined when an older api omits them', () => {
      const parsed = accountSchema.parse({ ...account, funding: base }).funding;
      expect(parsed?.shopPaymentPendingSats).toBeUndefined();
    });

    it.each([
      ['shopPaymentSats', -1],
      ['shopPaymentSats', 1.5],
      ['shopPaymentSats', '200'],
      ['shopPaymentPendingSats', -1],
      ['shopPaymentPendingSats', 1.5],
      ['shopPaymentPendingSats', '150'],
      ['shopPaymentRequiredSats', -1],
      ['shopPaymentRequiredSats', 0.5],
      ['shopPaymentRequiredSats', '500'],
    ])('rejects %s = %o', (field, value) => {
      expect(() =>
        accountSchema.parse({ ...account, funding: { ...base, [field]: value } }),
      ).toThrow();
    });
  });

  it('accepts the wallet viewer key and top-level basis payout compatibility field', () => {
    const walletViewerPublicKey = `02${'a'.repeat(64)}`;
    const grantPayoutToday = { state: 'due' as const, reason: null };
    expect(
      accountSchema.parse({ ...account, walletViewerPublicKey, grantPayoutToday }),
    ).toMatchObject({ walletViewerPublicKey, grantPayoutToday });
    expect(
      accountSchema.parse({ ...account, walletViewerPublicKey: null }).walletViewerPublicKey,
    ).toBeNull();
    expect(
      accountSchema.parse({
        ...account,
        funding: {
          status: 'none',
          trialUtcDate: null,
          admittedAt: null,
          reviewedByName: null,
          payoutToday: null,
        },
        grantPayoutToday: null,
      }),
    ).toMatchObject({ funding: { payoutToday: null }, grantPayoutToday: null });
  });

  it('rejects a garbage funding status', () => {
    expect(() =>
      accountSchema.parse({
        ...account,
        funding: { status: 'open', trialUtcDate: null, admittedAt: null, reviewedByName: null },
      }),
    ).toThrow();
  });
});

describe('accountNotificationLevel', () => {
  it('returns all when the field is missing or undefined', () => {
    expect(accountNotificationLevel(accountSchema.parse(account))).toBe('all');
    expect(
      accountNotificationLevel({
        ...accountSchema.parse(account),
        notificationLevel: undefined,
      }),
    ).toBe('all');
  });

  it('returns mentions when the account stores that level', () => {
    expect(
      accountNotificationLevel({
        ...accountSchema.parse(account),
        notificationLevel: 'mentions',
      }),
    ).toBe('mentions');
  });
});

describe('accountHeartSats', () => {
  it('defaults a missing heartSats to 1 and keeps a stored amount', () => {
    expect(accountHeartSats(accountSchema.parse(account))).toBe(1);
    expect(accountHeartSats(accountSchema.parse({ ...account, heartSats: 21 }))).toBe(21);
    expect(accountHeartSats(null)).toBe(1);
  });
});

describe('forumRepliesSchema', () => {
  const message = {
    id: 'm1',
    name: 'Ada',
    text: 'Hello',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: false,
    hasPhoto: false,
  };
  const heart = {
    accountId: 'acc_grace',
    name: 'Grace',
    sats: 21,
    createdAt: '2026-08-28T12:01:00.000Z',
    amountUsd: '0.02',
    amountChf: null,
    amountEur: '0.02',
    amountPhp: null,
  };

  it('defaults missing hearts to an empty list and keeps heart order', () => {
    expect(forumRepliesSchema.parse({ messages: [message] }).hearts).toEqual([]);
    expect(
      forumRepliesSchema.parse({
        messages: [],
        hearts: [
          {
            ...heart,
            amountUsd: undefined,
            amountChf: undefined,
            amountEur: undefined,
            amountPhp: undefined,
          },
        ],
      }).hearts[0],
    ).toEqual({ ...heart, amountUsd: null, amountChf: null, amountEur: null, amountPhp: null });
    expect(forumRepliesSchema.parse({ messages: [message], hearts: [heart] }).hearts).toEqual([
      heart,
    ]);
  });

  it('rejects a zero or fractional heart amount', () => {
    expect(() =>
      forumRepliesSchema.parse({ messages: [], hearts: [{ ...heart, sats: 0 }] }),
    ).toThrow();
    expect(() =>
      forumRepliesSchema.parse({ messages: [], hearts: [{ ...heart, sats: 1.5 }] }),
    ).toThrow();
  });
});

describe('viewProfileSchema', () => {
  const profile = {
    name: 'Ada',
    location: null,
    lightningAddress: null,
    lightningAddressVerified: false,
    createdAt: 1_700_000_000,
    hasPasskey: false,
    aboutMe: null,
    aboutMessageId: null,
    aboutMeHasPhoto: false,
  };

  it('accepts a well-formed named profile', () => {
    expect(viewProfileSchema.parse(profile)).toEqual(profile);
  });

  it('accepts null name and null lightningAddress', () => {
    const bare = { ...profile, name: null, lightningAddress: null };
    expect(viewProfileSchema.parse(bare)).toEqual(bare);
  });

  it('rejects an empty name', () => {
    expect(() => viewProfileSchema.parse({ ...profile, name: '' })).toThrow();
  });

  it('rejects an empty location', () => {
    expect(() => viewProfileSchema.parse({ ...profile, location: '' })).toThrow();
  });

  it('defaults omitted aboutMeHasPhoto to false', () => {
    const without: Record<string, unknown> = { ...profile };
    delete without['aboutMeHasPhoto'];
    expect(viewProfileSchema.parse(without).aboutMeHasPhoto).toBe(false);
  });

  it('accepts aboutMeHasPhoto true', () => {
    expect(viewProfileSchema.parse({ ...profile, aboutMeHasPhoto: true }).aboutMeHasPhoto).toBe(
      true,
    );
  });

  it('rejects a non-boolean aboutMeHasPhoto', () => {
    expect(() => viewProfileSchema.parse({ ...profile, aboutMeHasPhoto: 'yes' })).toThrow();
  });
});

describe('forumMessageSchema', () => {
  const message = {
    id: 'm1',
    name: 'Ada',
    text: 'Hello from Ada',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    payable: true,
    hasPhoto: false,
  };

  it('defaults a missing role to basis', () => {
    expect(forumMessageSchema.parse(message)).toEqual({
      ...message,
      role: 'basis',
      hasVideo: false,
      videoContentType: null,
      replyCount: 0,
      heartCount: 0,
      hearted: false,
      photoCount: 0,
    });
  });

  it('accepts founder, fond, software developer, verified, director, and moderator roles', () => {
    expect(forumMessageSchema.parse({ ...message, role: 'director' }).role).toBe('director');
    expect(forumMessageSchema.parse({ ...message, role: 'founder' }).role).toBe('founder');
    expect(forumMessageSchema.parse({ ...message, role: 'fond' }).role).toBe('fond');
    expect(forumMessageSchema.parse({ ...message, role: 'software_developer' }).role).toBe(
      'software_developer',
    );
    expect(forumMessageSchema.parse({ ...message, role: 'verified' }).role).toBe('verified');
    expect(forumMessageSchema.parse({ ...message, role: 'moderator' }).role).toBe('moderator');
  });

  it('rejects an unknown role', () => {
    expect(() => forumMessageSchema.parse({ ...message, role: 'admin' })).toThrow();
  });

  it('parses a reply with via nostr and omits via when absent', () => {
    const reply = {
      ...message,
      parentId: 'parent-1',
      via: 'nostr' as const,
      payable: false,
    };
    expect(forumMessageSchema.parse(reply).via).toBe('nostr');
    const parsed = forumMessageSchema.parse(message);
    expect(parsed.via).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, 'via')).toBe(false);
  });

  it('rejects an unknown via value', () => {
    expect(() => forumMessageSchema.parse({ ...message, via: 'something-else' })).toThrow();
  });
});

describe('hiddenMessageSchema', () => {
  const hidden = {
    id: 'h1',
    name: 'Bob',
    text: 'Hidden note',
    createdAt: '2026-08-28T12:00:00.000Z',
    sats: 0,
    hasPhoto: false,
    parentId: null,
    deletedAt: '2026-08-29T15:00:00.000Z',
    deletedBy: { id: 'acc_mod', name: 'Ada', role: 'moderator' },
  };

  it('parses a hidden note with via nostr and omits via when absent', () => {
    expect(hiddenMessageSchema.parse({ ...hidden, via: 'nostr' as const }).via).toBe('nostr');
    const parsed = hiddenMessageSchema.parse(hidden);
    expect(parsed.via).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, 'via')).toBe(false);
  });

  it('accepts another non-empty via value', () => {
    expect(hiddenMessageSchema.parse({ ...hidden, via: 'something-else' }).via).toBe(
      'something-else',
    );
  });

  it('rejects an empty via value', () => {
    expect(() => hiddenMessageSchema.parse({ ...hidden, via: '' })).toThrow();
  });
});

describe('passkeyBeginSchema', () => {
  it('accepts challengeId and a JSON options object', () => {
    expect(passkeyBeginSchema.parse({ challengeId: 'ch', options: { challenge: 'aa' } })).toEqual({
      challengeId: 'ch',
      options: { challenge: 'aa' },
    });
  });
});

describe('recoveryBeginSchema', () => {
  const begin = {
    challengeId: 'ch',
    options: { challenge: 'aa' },
    accountId: 'acc_1',
    username: 'ada',
  };

  it('accepts the begin options with the account id and username', () => {
    expect(recoveryBeginSchema.parse(begin)).toEqual(begin);
  });

  it('rejects a begin without the account', () => {
    expect(() => recoveryBeginSchema.parse({ ...begin, accountId: undefined })).toThrow();
    expect(() => recoveryBeginSchema.parse({ ...begin, username: 1 })).toThrow();
  });
});

describe('previousWalletsSchema', () => {
  const wallet = {
    sparkPubkey: `02${'a'.repeat(64)}`,
    sparkAddress: 'spark1abc',
    replacedAt: 1_761_700_000_000,
    balanceSats: 1234,
  };

  it('accepts a known, an empty and an unknown balance', () => {
    const wallets = [wallet, { ...wallet, balanceSats: 0 }, { ...wallet, balanceSats: null }];
    expect(previousWalletsSchema.parse({ wallets })).toEqual({ wallets });
    expect(previousWalletsSchema.parse({ wallets: [] })).toEqual({ wallets: [] });
  });

  it('rejects a negative, fractional or missing balance', () => {
    expect(() => previousWalletSchema.parse({ ...wallet, balanceSats: -1 })).toThrow();
    expect(() => previousWalletSchema.parse({ ...wallet, balanceSats: 1.5 })).toThrow();
    expect(() => previousWalletSchema.parse({ ...wallet, balanceSats: undefined })).toThrow();
  });
});

describe('passkeySessionSchema', () => {
  it('accepts a token plus account', () => {
    expect(
      passkeySessionSchema.parse({ token: 'tok', account: { ...account, linkingKey: null } }),
    ).toEqual({
      token: 'tok',
      account: { ...account, linkingKey: null },
    });
  });
});

describe('giftStatsSchema', () => {
  const fx = {
    quote: 'BTC-USD' as const,
    dayBasis: 'utc' as const,
    source: 'coinbase-exchange-daily-close' as const,
    quotes: [
      { code: 'USD' as const, pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' },
      { code: 'CHF' as const, pair: 'USD-CHF', source: 'ecb-daily' },
      { code: 'EUR' as const, pair: 'USD-EUR', source: 'ecb-daily' },
      { code: 'PHP' as const, pair: 'USD-PHP', source: 'ecb-daily' },
    ],
  };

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
    fx,
  };

  it('accepts a full stats payload', () => {
    expect(giftStatsSchema.parse(stats)).toEqual(stats);
  });

  it('drops byRecipient when an older api still sends it', () => {
    const parsed = giftStatsSchema.parse({
      ...stats,
      byRecipient: [
        {
          recipient: 'alice',
          giftCount: 1,
          sats: 10,
          btc: '0.00000010',
          usd: '0.01',
          chf: '0.01',
          eur: '0.01',
          php: '0.50',
        },
      ],
    });
    expect(parsed).toEqual(stats);
    expect(Object.hasOwn(parsed, 'byRecipient')).toBe(false);
  });

  it('accepts a spendOverTime day without giftCount', () => {
    const day = stats.spendOverTime[0];
    expect(day).toBeDefined();
    const withoutCount = { ...day };
    delete withoutCount.giftCount;
    const parsed = giftStatsSchema.parse({
      ...stats,
      spendOverTime: [withoutCount],
    });
    expect(parsed.spendOverTime[0]?.giftCount).toBeUndefined();
  });

  it('accepts null date range', () => {
    const empty = {
      ...stats,
      giftCount: 0,
      totalSats: 0,
      totalBtc: '0.00000000',
      totalUsd: '0.00',
      totalChf: '0.00',
      totalEur: '0.00',
      totalPhp: '0.00',
      recipientCount: 0,
      firstPaidAt: null,
      lastPaidAt: null,
      spendOverTime: [],
      byMonth: [],
    };
    expect(giftStatsSchema.parse(empty)).toEqual(empty);
  });

  it('rejects a negative sat count', () => {
    expect(() => giftStatsSchema.parse({ ...stats, totalSats: -1 })).toThrow();
  });

  it('rejects a payload missing totalBtc', () => {
    expect(() =>
      giftStatsSchema.parse(
        Object.fromEntries(Object.entries(stats).filter(([key]) => key !== 'totalBtc')),
      ),
    ).toThrow();
  });

  it('rejects a payload missing totalUsd', () => {
    expect(() =>
      giftStatsSchema.parse(
        Object.fromEntries(Object.entries(stats).filter(([key]) => key !== 'totalUsd')),
      ),
    ).toThrow();
  });

  it('rejects a payload missing fx', () => {
    expect(() =>
      giftStatsSchema.parse(
        Object.fromEntries(Object.entries(stats).filter(([key]) => key !== 'fx')),
      ),
    ).toThrow();
  });

  it('rejects a bad BTC money string', () => {
    expect(() => giftStatsSchema.parse({ ...stats, totalBtc: '0.015' })).toThrow();
  });

  it('rejects a bad USD money string', () => {
    expect(() => giftStatsSchema.parse({ ...stats, totalUsd: '1425' })).toThrow();
  });

  it('rejects a spendOverTime day with a null dollar amount', () => {
    const day = stats.spendOverTime[0];
    expect(day).toBeDefined();
    expect(() =>
      giftStatsSchema.parse({
        ...stats,
        spendOverTime: [{ ...day, usd: null }],
      }),
    ).toThrow();
  });
});

describe('walletStatsSchema', () => {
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

  it('accepts the wallet stats payload', () => {
    expect(walletStatsSchema.parse(stats)).toEqual(stats);
  });

  it('accepts the empty payload', () => {
    const empty = {
      walletCount: 0,
      fundedWalletCount: 0,
      totalSats: 0,
      totalBtc: '0.00000000',
      asOf: null,
      balanceOverTime: [],
    };
    expect(walletStatsSchema.parse(empty)).toEqual(empty);
  });

  it('rejects negative counts, a bad day, and a bad BTC string', () => {
    expect(() => walletStatsSchema.parse({ ...stats, walletCount: -1 })).toThrow();
    expect(() => walletStatsSchema.parse({ ...stats, fundedWalletCount: -1 })).toThrow();
    expect(() => walletStatsSchema.parse({ ...stats, totalSats: -1 })).toThrow();
    expect(() => walletStatsSchema.parse({ ...stats, totalBtc: '0.0008909' })).toThrow();
    expect(() =>
      walletStatsSchema.parse({
        ...stats,
        balanceOverTime: [{ ...stats.balanceOverTime[0], day: '2026-11-9' }],
      }),
    ).toThrow();
  });

  it('rejects a missing field', () => {
    expect(() =>
      walletStatsSchema.parse(
        Object.fromEntries(Object.entries(stats).filter(([key]) => key !== 'balanceOverTime')),
      ),
    ).toThrow();
  });
});

describe('walletUsageSchema', () => {
  const zero = { count: 0, sats: 0 };
  const usage = {
    releasedAt: '2026-11-09T11:17:00.000Z',
    asOf: '2026-11-12T08:00:00.000Z' as string | null,
    totals: {
      paymentCount: 1,
      volumeSats: 10,
      feeSats: 0,
      medianSats: 10,
      averageSats: 2.5,
      activeWalletCount: 1,
      sendingWalletCount: 1,
      topFiveSenderShare: 0.5,
      heartCount: 0,
      paidShopChargeCount: 0,
    },
    days: [
      {
        day: '2026-11-09',
        purposes: {
          deposit: zero,
          withdrawal: zero,
          shop_purchase: zero,
          forum_gift: { count: 1, sats: 10 },
          transfer: zero,
          fund_deposit: zero,
          fund_payout: zero,
          other: zero,
        },
        activeWalletCount: 1,
        sendingWalletCount: 1,
        receivingWalletCount: 1,
      },
    ],
    flows: [
      {
        day: '2026-11-09',
        from: 'outside' as const,
        to: 'members' as const,
        purpose: 'deposit' as const,
        count: 1,
        sats: 10,
        feeSats: 0,
      },
    ],
    amountBuckets: [
      { key: '1' as const, minSats: 1, maxSats: 1, count: 1, sats: 1 },
      { key: '100k+' as const, minSats: 100000, maxSats: null, count: 0, sats: 0 },
    ],
    hours: Array.from({ length: 24 }, (_, hourUtc) => ({ hourUtc, count: hourUtc === 0 ? 1 : 0 })),
    forum: [{ day: '2026-10-12', gifts: 0, hearts: 0, sats: 0 }],
    shopCharges: [{ day: '2026-10-26', created: 0, paid: 0 }],
  };

  it('accepts the payload and strips unknown fields', () => {
    const firstFlow = usage.flows[0];
    if (!firstFlow) {
      throw new Error('fixture has no flow');
    }
    expect(walletUsageSchema.parse(usage)).toEqual(usage);
    expect(walletUsageSchema.parse({ ...usage, extra: true, asOf: null })).toEqual({
      ...usage,
      asOf: null,
    });
    expect(
      walletUsageSchema.parse({
        ...usage,
        flows: [{ ...firstFlow, note: 'no person' }],
      }),
    ).toEqual(usage);
  });

  it('accepts a fractional average and a null top bucket', () => {
    const parsed = walletUsageSchema.parse(usage);
    expect(parsed.totals.averageSats).toBe(2.5);
    expect(parsed.amountBuckets[1]?.maxSats).toBeNull();
    expect(
      walletUsageSchema.parse({
        ...usage,
        totals: { ...usage.totals, topFiveSenderShare: 0 },
      }),
    ).toBeTruthy();
    expect(
      walletUsageSchema.parse({
        ...usage,
        totals: { ...usage.totals, topFiveSenderShare: 1 },
      }),
    ).toBeTruthy();
  });

  it('rejects a missing field, a bad day, a bad party, and a bad share', () => {
    const firstDay = usage.days[0];
    if (!firstDay) {
      throw new Error('fixture has no day');
    }
    const firstFlow = usage.flows[0];
    if (!firstFlow) {
      throw new Error('fixture has no flow');
    }
    const firstBucket = usage.amountBuckets[0];
    if (!firstBucket) {
      throw new Error('fixture has no bucket');
    }
    expect(() =>
      walletUsageSchema.parse(
        Object.fromEntries(Object.entries(usage).filter(([key]) => key !== 'totals')),
      ),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        days: [{ ...firstDay, day: '2026-11-9' }],
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        days: [
          {
            ...firstDay,
            purposes: Object.fromEntries(
              Object.entries(firstDay.purposes).filter(([key]) => key !== 'deposit'),
            ),
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        flows: [{ ...firstFlow, from: 'person' }],
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        totals: { ...usage.totals, topFiveSenderShare: -0.01 },
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        totals: { ...usage.totals, topFiveSenderShare: 1.01 },
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        totals: { ...usage.totals, medianSats: -1 },
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        hours: usage.hours.slice(0, 23),
      }),
    ).toThrow();
    expect(() =>
      walletUsageSchema.parse({
        ...usage,
        amountBuckets: [{ ...firstBucket, maxSats: -1 }],
      }),
    ).toThrow();
  });
});

describe('shopActivityShopsSchema', () => {
  const shop = {
    noteId: 'note_a',
    name: 'Corner Café',
    npub: null,
    accountId: 'acc_till',
    username: null,
    activeDays: 0,
    lastChargeDay: null,
  };

  it('accepts null npub, username, and last charge day', () => {
    const body = { windowDays: 30, today: '2026-11-14', shops: [shop] };
    expect(shopActivityShopsSchema.parse(body)).toEqual(body);
  });

  it('rejects a negative active day count and a malformed or impossible day', () => {
    expect(() =>
      shopActivityShopsSchema.parse({
        windowDays: 30,
        today: '2026-11-14',
        shops: [{ ...shop, activeDays: -1 }],
      }),
    ).toThrow();
    expect(() =>
      shopActivityShopsSchema.parse({
        windowDays: 30,
        today: '2026-11-14',
        shops: [{ ...shop, lastChargeDay: '14.11.2026' }],
      }),
    ).toThrow();
    expect(() =>
      shopActivityShopsSchema.parse({
        windowDays: 30,
        today: '2026-11-14',
        shops: [{ ...shop, lastChargeDay: '2026-02-31' }],
      }),
    ).toThrow();
    expect(() =>
      shopActivityShopsSchema.parse({ windowDays: 30, today: '2026-13-01', shops: [] }),
    ).toThrow();
  });
});

describe('shopActivitySchema', () => {
  function thirtyDays(
    start: string,
    replace?: { index: number; day?: string; shopCount?: number },
  ): { day: string; shopCount: number }[] {
    const startMs = Date.parse(`${start}T00:00:00.000Z`);
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: new Date(startMs + i * 86_400_000).toISOString().slice(0, 10),
      shopCount: 0,
    }));
    if (replace !== undefined) {
      const current = days[replace.index];
      if (current !== undefined) {
        days[replace.index] = {
          day: replace.day ?? current.day,
          shopCount: replace.shopCount ?? current.shopCount,
        };
      }
    }
    return days;
  }

  it('accepts 30 contiguous UTC days oldest first', () => {
    const body = { days: thirtyDays('2026-08-22') };
    expect(shopActivitySchema.parse(body)).toEqual(body);
  });

  it('rejects a duplicate day', () => {
    expect(() =>
      shopActivitySchema.parse({
        days: thirtyDays('2026-08-22', { index: 5, day: '2026-08-22' }),
      }),
    ).toThrow();
  });

  it('rejects a skipped day while still length 30', () => {
    expect(() =>
      shopActivitySchema.parse({
        days: thirtyDays('2026-08-22', { index: 10, day: '2026-09-02' }),
      }),
    ).toThrow();
  });

  it('rejects a length other than 30', () => {
    expect(() =>
      shopActivitySchema.parse({ days: thirtyDays('2026-08-22').slice(0, 29) }),
    ).toThrow();
  });
});

describe('accountActivitySchema', () => {
  it('accepts a received day with a null dollar amount', () => {
    const activity = {
      donatedSats: 0,
      receivedSats: 21,
      donatedOverTime: [],
      receivedOverTime: [
        {
          day: '2026-06-01',
          sats: 21,
          cumulativeSats: 21,
          btc: '0.00000000',
          cumulativeBtc: '0.00000000',
          usd: null,
          cumulativeUsd: null,
          chf: null,
          eur: null,
          php: null,
          cumulativeChf: null,
          cumulativeEur: null,
          cumulativePhp: null,
        },
      ],
      fx: {
        quote: 'BTC-USD' as const,
        dayBasis: 'utc' as const,
        source: 'coinbase-exchange-daily-close' as const,
        quotes: [
          { code: 'USD' as const, pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' },
          { code: 'CHF' as const, pair: 'USD-CHF', source: 'ecb-daily' },
          { code: 'EUR' as const, pair: 'USD-EUR', source: 'ecb-daily' },
          { code: 'PHP' as const, pair: 'USD-PHP', source: 'ecb-daily' },
        ],
      },
    };
    expect(accountActivitySchema.parse(activity)).toEqual(activity);
  });

  it('accepts signed loan balance fields and days', () => {
    const activity = {
      donatedSats: 0,
      receivedSats: 0,
      donatedOverTime: [],
      receivedOverTime: [],
      owedSats: -60,
      creditSats: 40,
      owedOverTime: [
        {
          day: '2026-06-01',
          sats: -160,
          cumulativeSats: -60,
          btc: '-0.00000160',
          cumulativeBtc: '-0.00000060',
          usd: '-0.06',
          cumulativeUsd: '-0.06',
          chf: null,
          eur: null,
          php: null,
          cumulativeChf: null,
          cumulativeEur: null,
          cumulativePhp: null,
        },
      ],
      creditOverTime: [
        {
          day: '2026-06-01',
          sats: 40,
          cumulativeSats: 40,
          btc: '0.00000040',
          cumulativeBtc: '0.00000040',
          usd: '0.04',
          cumulativeUsd: '0.04',
          chf: '0.03',
          eur: '0.04',
          php: '2.20',
          cumulativeChf: '0.03',
          cumulativeEur: '0.04',
          cumulativePhp: '2.20',
        },
      ],
      fx: {
        quote: 'BTC-USD' as const,
        dayBasis: 'utc' as const,
        source: 'coinbase-exchange-daily-close' as const,
        quotes: [
          { code: 'USD' as const, pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' },
          { code: 'CHF' as const, pair: 'USD-CHF', source: 'ecb-daily' },
          { code: 'EUR' as const, pair: 'USD-EUR', source: 'ecb-daily' },
          { code: 'PHP' as const, pair: 'USD-PHP', source: 'ecb-daily' },
        ],
      },
    };
    const parsed = accountActivitySchema.parse(activity);
    expect(parsed.owedSats).toBe(-60);
    expect(parsed.creditSats).toBe(40);
    expect(parsed.owedOverTime).toEqual(activity.owedOverTime);
    expect(parsed.creditOverTime).toEqual(activity.creditOverTime);
    expect(parsed.owedOverTime?.[0]?.sats).toBe(-160);
    expect(parsed.owedOverTime?.[0]?.cumulativeSats).toBe(-60);
    expect(parsed.owedOverTime?.[0]?.btc).toBe('-0.00000160');
    expect(parsed.owedOverTime?.[0]?.usd).toBe('-0.06');
    expect(parsed.owedOverTime?.[0]?.chf).toBeNull();
  });

  it('accepts loan days whose fiat fields are all null', () => {
    const activity = {
      donatedSats: 2100,
      receivedSats: 0,
      donatedOverTime: [
        {
          day: '2026-06-01',
          giftCount: 1,
          sats: 2100,
          cumulativeSats: 2100,
          btc: '0.00002100',
          cumulativeBtc: '0.00002100',
          usd: '2.10',
          cumulativeUsd: '2.10',
          chf: '1.70',
          eur: '1.90',
          php: '120.00',
          cumulativeChf: '1.70',
          cumulativeEur: '1.90',
          cumulativePhp: '120.00',
        },
      ],
      receivedOverTime: [],
      owedSats: -40000,
      creditSats: 0,
      owedOverTime: [
        {
          day: '2026-06-02',
          sats: 60000,
          cumulativeSats: 60000,
          btc: '0.00060000',
          cumulativeBtc: '0.00060000',
          usd: null,
          cumulativeUsd: null,
          chf: null,
          eur: null,
          php: null,
          cumulativeChf: null,
          cumulativeEur: null,
          cumulativePhp: null,
        },
        {
          day: '2026-06-05',
          sats: -100000,
          cumulativeSats: -40000,
          btc: '-0.00100000',
          cumulativeBtc: '-0.00040000',
          usd: null,
          cumulativeUsd: null,
          chf: null,
          eur: null,
          php: null,
          cumulativeChf: null,
          cumulativeEur: null,
          cumulativePhp: null,
        },
      ],
      creditOverTime: [
        {
          day: '2026-06-02',
          sats: 50000,
          cumulativeSats: 50000,
          btc: '0.00050000',
          cumulativeBtc: '0.00050000',
          usd: null,
          cumulativeUsd: null,
          chf: null,
          eur: null,
          php: null,
          cumulativeChf: null,
          cumulativeEur: null,
          cumulativePhp: null,
        },
        {
          day: '2026-06-05',
          sats: -50000,
          cumulativeSats: 0,
          btc: '-0.00050000',
          cumulativeBtc: '0.00000000',
          usd: null,
          cumulativeUsd: null,
          chf: null,
          eur: null,
          php: null,
          cumulativeChf: null,
          cumulativeEur: null,
          cumulativePhp: null,
        },
      ],
      fx: {
        quote: 'BTC-USD' as const,
        dayBasis: 'utc' as const,
        source: 'coinbase-exchange-daily-close' as const,
        quotes: [
          { code: 'USD' as const, pair: 'BTC-USD', source: 'coinbase-exchange-daily-close' },
          { code: 'CHF' as const, pair: 'USD-CHF', source: 'ecb-daily' },
          { code: 'EUR' as const, pair: 'USD-EUR', source: 'ecb-daily' },
          { code: 'PHP' as const, pair: 'USD-PHP', source: 'ecb-daily' },
        ],
      },
    };
    const parsed = accountActivitySchema.parse(activity);
    expect(parsed).toEqual(activity);
    expect(parsed.owedOverTime?.[1]?.cumulativeSats).toBe(-40000);
    expect(parsed.owedOverTime?.[1]?.usd).toBeNull();
    expect(parsed.creditOverTime?.[1]?.cumulativeUsd).toBeNull();
  });
});

describe('lnurlPayRequestSchema', () => {
  const body = {
    target: 'bob@example.com',
    minSendableMsat: 1000,
    maxSendableMsat: 100_000_000,
    commentAllowed: 0,
    description: '',
    domain: 'example.com',
  };

  it('parses the contract body', () => {
    expect(lnurlPayRequestSchema.parse(body)).toEqual(body);
  });

  it('rejects a fractional bound or an empty target', () => {
    expect(() => lnurlPayRequestSchema.parse({ ...body, minSendableMsat: 1.5 })).toThrow();
    expect(() => lnurlPayRequestSchema.parse({ ...body, target: '' })).toThrow();
  });
});

describe('lnurlInvoiceSchema', () => {
  it('parses { pr } and rejects an empty pr', () => {
    expect(lnurlInvoiceSchema.parse({ pr: 'lnbc1' })).toEqual({ pr: 'lnbc1' });
    expect(() => lnurlInvoiceSchema.parse({ pr: '' })).toThrow();
  });
});

describe('fondSummarySchema', () => {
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

  it('parses a full summary', () => {
    const full = {
      ...summary,
      onchainAddress: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
    };
    expect(fondSummarySchema.parse(full)).toEqual(full);
  });

  it('reads a missing or null on-chain address as null', () => {
    expect(fondSummarySchema.parse(summary).onchainAddress).toBeNull();
    expect(fondSummarySchema.parse({ ...summary, onchainAddress: null }).onchainAddress).toBeNull();
  });

  it('rejects a non-string on-chain address', () => {
    expect(() => fondSummarySchema.parse({ ...summary, onchainAddress: 1 })).toThrow();
  });

  it('accepts a null balance and null synced time', () => {
    const bare = { ...summary, balanceSats: null, balanceSyncedAt: null };
    expect(fondSummarySchema.parse(bare)).toEqual({ ...bare, onchainAddress: null });
  });

  it('rejects an empty username, negative sats, and a non-integer count', () => {
    expect(() => fondSummarySchema.parse({ ...summary, username: '' })).toThrow();
    expect(() => fondSummarySchema.parse({ ...summary, receivedSats: -1 })).toThrow();
    expect(() => fondSummarySchema.parse({ ...summary, payoutsPaid: 1.5 })).toThrow();
  });

  it('rejects a non-string USD figure and an empty synced time', () => {
    expect(() => fondSummarySchema.parse({ ...summary, payoutsPaidUsd: 3 })).toThrow();
    expect(() => fondSummarySchema.parse({ ...summary, balanceSyncedAt: '' })).toThrow();
  });
});

describe('fondPaymentSchema', () => {
  const payment = {
    id: 'payment-1',
    direction: 'in' as const,
    amountSats: 1_000,
    paidAt: '2026-11-11T13:31:01.000Z',
    storedFiat: null,
    counterparty: { accountId: 'acc-1', username: 'alice', name: 'Alice' },
  };

  it('parses a known counterparty and a private payment', () => {
    expect(fondPaymentSchema.parse(payment)).toEqual(payment);
    expect(fondPaymentSchema.parse({ ...payment, direction: 'out', counterparty: null })).toEqual({
      ...payment,
      direction: 'out',
      counterparty: null,
    });
  });

  it('keeps a stored USD amount as written and rejects a missing or malformed one', () => {
    for (const amount of ['0', '1', '2.5', '3.00']) {
      const storedFiat = { currency: 'USD', amount };
      expect(fondPaymentSchema.parse({ ...payment, storedFiat })).toEqual({
        ...payment,
        storedFiat,
      });
    }
    expect(() => fondPaymentSchema.parse({ ...payment, storedFiat: undefined })).toThrow();
    expect(() =>
      fondPaymentSchema.parse({ ...payment, storedFiat: { currency: 'USD' } }),
    ).toThrow();
    expect(() =>
      fondPaymentSchema.parse({ ...payment, storedFiat: { currency: 3, amount: '3.00' } }),
    ).toThrow();
    expect(() =>
      fondPaymentSchema.parse({ ...payment, storedFiat: { currency: 'usd', amount: '3.00' } }),
    ).toThrow();
    for (const amount of ['03.00', '-1.00', '3.000', '3.', '.5']) {
      expect(() =>
        fondPaymentSchema.parse({ ...payment, storedFiat: { currency: 'USD', amount } }),
      ).toThrow();
    }
  });

  it('accepts a null counterparty name and username and rejects malformed rows', () => {
    expect(
      fondPaymentSchema.parse({
        ...payment,
        counterparty: { accountId: 'acc-1', username: null, name: null },
      }).counterparty,
    ).toEqual({ accountId: 'acc-1', username: null, name: null });
    expect(
      fondPaymentSchema.parse({
        ...payment,
        counterparty: { accountId: 'acc-1', username: 'alice', name: null },
      }).counterparty,
    ).toEqual({ accountId: 'acc-1', username: 'alice', name: null });
    expect(() => fondPaymentSchema.parse({ ...payment, direction: 'sideways' })).toThrow();
    expect(() => fondPaymentSchema.parse({ ...payment, amountSats: -1 })).toThrow();
    expect(() => fondPaymentSchema.parse({ ...payment, id: '' })).toThrow();
    expect(() => fondPaymentSchema.parse({ ...payment, paidAt: '' })).toThrow();
    expect(() => fondPaymentSchema.parse({ ...payment, paidAt: '2026-11-11T13:31:01' })).toThrow();
    expect(() => fondPaymentSchema.parse({ ...payment, paidAt: '2026-11-11 13:31' })).toThrow();
    expect(
      fondPaymentSchema.parse({ ...payment, paidAt: '2026-11-11T13:31:01+01:00' }).paidAt,
    ).toBe('2026-11-11T13:31:01+01:00');
  });
});

describe('fondPaymentListSchema', () => {
  const payment = {
    id: 'payment-1',
    direction: 'in' as const,
    amountSats: 1_000,
    paidAt: '2026-11-11T13:31:01.000Z',
    storedFiat: null,
    counterparty: null,
  };

  it('parses a page with a next cursor and the end of the list', () => {
    expect(fondPaymentListSchema.parse({ payments: [payment], next: 'cursor-2' })).toEqual({
      payments: [payment],
      next: 'cursor-2',
    });
    expect(fondPaymentListSchema.parse({ payments: [], next: null })).toEqual({
      payments: [],
      next: null,
    });
  });

  it('rejects an empty cursor and a malformed payment', () => {
    expect(() => fondPaymentListSchema.parse({ payments: [], next: '' })).toThrow();
    expect(() =>
      fondPaymentListSchema.parse({ payments: [{ ...payment, amountSats: -1 }], next: null }),
    ).toThrow();
  });
});

describe('fondPayoutListSchema', () => {
  const row = { id: 'row-1', kind: 'daily', status: 'owed', utcDay: '2026-11-10' };

  it('parses every kind and status', () => {
    const payouts = [
      row,
      { ...row, id: 'r2', kind: 'moderator', status: 'issuing' },
      { ...row, id: 'r3', kind: 'welcome', status: 'invoiced', paymentHash: 'aa'.repeat(32) },
      { ...row, id: 'r4', status: 'settling', paymentHash: 'bb'.repeat(32) },
    ];
    expect(fondPayoutListSchema.parse({ payouts })).toEqual({ payouts });
  });

  it('accepts a null or absent payment hash and rejects another type', () => {
    expect(fondPayoutListSchema.parse({ payouts: [{ ...row, paymentHash: null }] })).toEqual({
      payouts: [{ ...row, paymentHash: null }],
    });
    expect(fondPayoutListSchema.parse({ payouts: [row] })).toEqual({ payouts: [row] });
    expect(() => fondPayoutListSchema.parse({ payouts: [{ ...row, paymentHash: 7 }] })).toThrow();
  });

  it('rejects an unknown kind, status, or empty id', () => {
    expect(() => fondPayoutListSchema.parse({ payouts: [{ ...row, kind: 'gift' }] })).toThrow();
    expect(() => fondPayoutListSchema.parse({ payouts: [{ ...row, status: 'paid' }] })).toThrow();
    expect(() => fondPayoutListSchema.parse({ payouts: [{ ...row, id: '' }] })).toThrow();
  });
});

describe('fondPayoutInvoiceSchema', () => {
  const invoice = {
    id: 'row-1',
    bolt11: 'lnbc1',
    paymentHash: 'aa'.repeat(32),
    sparkInvoice: 'spark1invoice',
  };

  it('parses one invoice with a Spark invoice or null', () => {
    expect(fondPayoutInvoiceSchema.parse(invoice)).toEqual(invoice);
    expect(fondPayoutInvoiceSchema.parse({ ...invoice, sparkInvoice: null })).toEqual({
      ...invoice,
      sparkInvoice: null,
    });
  });

  it('rejects an empty invoice or hash and a missing Spark invoice field', () => {
    expect(() => fondPayoutInvoiceSchema.parse({ ...invoice, bolt11: '' })).toThrow();
    expect(() => fondPayoutInvoiceSchema.parse({ ...invoice, paymentHash: '' })).toThrow();
    const withoutSparkInvoice = {
      id: invoice.id,
      bolt11: invoice.bolt11,
      paymentHash: invoice.paymentHash,
    };
    expect(() => fondPayoutInvoiceSchema.parse(withoutSparkInvoice)).toThrow();
  });
});

describe('fondDepositAddressSchema', () => {
  it('parses the stored address and rejects an empty one', () => {
    expect(fondDepositAddressSchema.parse({ address: 'bc1qx' })).toEqual({ address: 'bc1qx' });
    expect(() => fondDepositAddressSchema.parse({ address: '' })).toThrow();
  });
});
