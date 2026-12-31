import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '@/lib/api-types';
import { heldShareBoxKey, openHeldShare, sealHeldShare } from '@/lib/held-share-box';
import {
  arrangeHeldShares,
  keepHeldShare,
  listenForHeldShareLabels,
  loadHeldShares,
  relockHeldShares,
  type HeldShare,
} from '@/lib/held-shares';
import { clearSessionPhrase, rememberSessionPhrase, SESSION_PHRASE_EVENT } from '@/lib/tab-phrase';
import { useAuthStore } from '@/stores/auth-store';

const api = vi.hoisted(() => ({
  fetchHeldShareBoxes: vi.fn(),
  putHeldShareBox: vi.fn(),
  labelHeldShareBox: vi.fn(),
  deleteHeldShareBox: vi.fn(),
}));

vi.mock('@/lib/api', () => api);

/** The holder's current words (16 zero bytes). */
const WORDS =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

/** The holder's previous words. */
const OLD_WORDS = 'legal winner thank year wave sausage worth useful legal winner thank yellow';

const HOLDER = 'acc_hal';

/** Two shares of one recovery set (identifier 2864). */
const SHARES = [
  'body lily academic acid acne violence volume package glen escape prospect wealthy gesture venture legal already activity raspy camera easel',
  'body lily academic agency domain sugar learn owner kitchen exhaust aircraft sled fused dragon froth argue traveler reunion library geology',
] as const;

/** A share of another recovery set (identifier 7506). */
const OTHER_SET =
  'domain morning academic acid disease humidity peasant cleanup trend describe romp terminal should knit often alarm visitor tension universe peanut';

/**
 * A share payload.
 *
 * @param share - Share words.
 * @param owner - Owner account id.
 * @param username - Owner username.
 * @returns The payload text.
 */
function code(share: string, owner = 'acc_bob', username = 'bob'): string {
  return `21gifts-share:v1:${owner}:${username}:${share}`;
}

/**
 * One box as the api lists it.
 *
 * @param words - Words whose key seals it.
 * @param id - Box id.
 * @param text - Plaintext.
 * @returns The box.
 */
async function box(
  words: string,
  id: string,
  text: string,
): Promise<{ id: string; ciphertext: string; updatedAt: string }> {
  const key = await heldShareBoxKey(words);
  return {
    id,
    ciphertext: await sealHeldShare(key, HOLDER, id, text),
    updatedAt: '2026-10-30T12:00:00.000Z',
  };
}

beforeEach(() => {
  api.fetchHeldShareBoxes.mockReset();
  api.putHeldShareBox.mockReset().mockResolvedValue('created');
  api.labelHeldShareBox.mockReset().mockResolvedValue(undefined);
  api.deleteHeldShareBox.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('loadHeldShares', () => {
  it('lists the boxes that open by owner username, then box order, and counts the rest as locked', async () => {
    // Username order (ann, ann, zoe) runs against account id, identifier, and box id order.
    api.fetchHeldShareBoxes.mockResolvedValue([
      await box(WORDS, 'a'.repeat(32), code(SHARES[0], 'acc_aa', 'zoe')),
      await box(OLD_WORDS, 'b'.repeat(32), code(SHARES[1])),
      await box(WORDS, 'e'.repeat(32), code(OTHER_SET, 'acc_zz', 'ann')),
      await box(WORDS, 'd'.repeat(32), 'not a share code'),
      await box(WORDS, 'c'.repeat(32), code(OTHER_SET, 'acc_yy', 'ann')),
    ]);
    const held = await loadHeldShares('sess', HOLDER, await heldShareBoxKey(WORDS));
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledWith('sess');
    expect(held.shares.map((share) => share.boxId)).toEqual([
      'e'.repeat(32),
      'c'.repeat(32),
      'a'.repeat(32),
    ]);
    expect(held.shares[2]).toEqual({
      boxId: 'a'.repeat(32),
      code: code(SHARES[0], 'acc_aa', 'zoe'),
      ownerAccountId: 'acc_aa',
      ownerUsername: 'zoe',
      identifier: 2864,
      memberIndex: 0,
      order: 0,
    });
    expect(held.shares[0]).toMatchObject({ ownerAccountId: 'acc_zz', identifier: 7506 });
    expect(held.lockedIds).toEqual(['b'.repeat(32), 'd'.repeat(32)]);
  });

  it('throws when the boxes cannot be read', async () => {
    api.fetchHeldShareBoxes.mockRejectedValue(new Error('Held shares are unavailable'));
    await expect(loadHeldShares('sess', HOLDER, await heldShareBoxKey(WORDS))).rejects.toThrow(
      'Held shares are unavailable',
    );
  });

  it('marks the share of the box listed last as current, even when an older box was written later', async () => {
    // The api lists the boxes oldest first. The older box was written again
    // later (as a re-lock after the holder's own recovery does), so its
    // updatedAt is the newer one; only the list order counts.
    api.fetchHeldShareBoxes.mockResolvedValue([
      {
        ...(await box(WORDS, 'a'.repeat(32), code(OTHER_SET))),
        updatedAt: '2026-12-01T09:00:00.000Z',
      },
      await box(OLD_WORDS, 'b'.repeat(32), code(SHARES[1], 'acc_cara', 'cara')),
      {
        ...(await box(WORDS, 'c'.repeat(32), code(SHARES[0]))),
        updatedAt: '2026-10-01T09:00:00.000Z',
      },
    ]);
    const held = await loadHeldShares('sess', HOLDER, await heldShareBoxKey(WORDS));
    expect(held.shares.map(({ boxId, order, age }) => ({ boxId, order, age }))).toEqual([
      { boxId: 'c'.repeat(32), order: 2, age: 'current' },
      { boxId: 'a'.repeat(32), order: 0, age: 'older' },
    ]);
    expect(held.lockedIds).toEqual(['b'.repeat(32)]);
  });

  it('leaves a single share of an owner unmarked', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await box(WORDS, 'a'.repeat(32), code(OTHER_SET)),
      await box(WORDS, 'b'.repeat(32), code(SHARES[0], 'acc_cara', 'cara')),
    ]);
    const held = await loadHeldShares('sess', HOLDER, await heldShareBoxKey(WORDS));
    expect(held.shares.map((share) => share.ownerUsername)).toEqual(['bob', 'cara']);
    for (const share of held.shares) {
      expect('age' in share).toBe(false);
    }
  });
});

describe('arrangeHeldShares', () => {
  /**
   * A kept share.
   *
   * @param boxId - First character of its box id.
   * @param owner - Owner account id.
   * @param username - Owner username in its code.
   * @param order - Place of its box in creation order.
   * @returns The share.
   */
  function kept(boxId: string, owner: string, username: string, order: number): HeldShare {
    return {
      boxId: boxId.repeat(32),
      code: code(OTHER_SET, owner, username),
      ownerAccountId: owner,
      ownerUsername: username,
      identifier: 7506,
      memberIndex: 0,
      order,
    };
  }

  /**
   * Box id, age, and username of each arranged share.
   *
   * @param shares - Arranged shares.
   * @returns One `<box> <age> <username>` line per share.
   */
  function lines(shares: readonly HeldShare[]): string[] {
    return shares.map(
      (share) => `${share.boxId.slice(0, 1)} ${share.age ?? '-'} ${share.ownerUsername}`,
    );
  }

  it('marks nothing while every owner has one share, and lists them by username', () => {
    const arranged = arrangeHeldShares([
      kept('c', 'acc_cara', 'cara', 0),
      kept('b', 'acc_bob', 'bob', 1),
    ]);
    expect(lines(arranged)).toEqual(['b - bob', 'c - cara']);
    for (const share of arranged) {
      expect('age' in share).toBe(false);
    }
  });

  it('marks only the share created last of two as current and lists it first', () => {
    expect(
      lines(arrangeHeldShares([kept('a', 'acc_bob', 'bob', 0), kept('b', 'acc_bob', 'bob', 1)])),
    ).toEqual(['b current bob', 'a older bob']);
    // The input order does not matter.
    expect(
      lines(arrangeHeldShares([kept('b', 'acc_bob', 'bob', 1), kept('a', 'acc_bob', 'bob', 0)])),
    ).toEqual(['b current bob', 'a older bob']);
  });

  it('marks one current and two older among three shares of an owner, newest first', () => {
    expect(
      lines(
        arrangeHeldShares([
          kept('m', 'acc_bob', 'bob', 4),
          kept('n', 'acc_bob', 'bob', 9),
          kept('o', 'acc_bob', 'bob', 1),
        ]),
      ),
    ).toEqual(['n current bob', 'm older bob', 'o older bob']);
  });

  it('marks each owner on its own when owners are mixed', () => {
    expect(
      lines(
        arrangeHeldShares([
          kept('1', 'acc_cara', 'cara', 0),
          kept('2', 'acc_bob', 'bob', 1),
          kept('3', 'acc_dave', 'dave', 2),
          kept('4', 'acc_cara', 'cara', 3),
          kept('5', 'acc_bob', 'bob', 4),
          kept('6', 'acc_cara', 'cara', 5),
        ]),
      ),
    ).toEqual([
      '5 current bob',
      '2 older bob',
      '6 current cara',
      '4 older cara',
      '1 older cara',
      '3 - dave',
    ]);
  });

  it('groups by the owner account in the code, not the username, and places the group by its newest username', () => {
    // Bob was called zed when the older share was made; another account is
    // called bob in an even older share.
    expect(
      lines(
        arrangeHeldShares([
          kept('a', 'acc_bob', 'zed', 1),
          kept('b', 'acc_other', 'bob', 0),
          kept('c', 'acc_cara', 'cara', 2),
          kept('d', 'acc_bob', 'bob', 3),
        ]),
      ),
    ).toEqual(['b - bob', 'd current bob', 'a older zed', 'c - cara']);
  });

  it('breaks a tie of equal order by box id and drops a mark the share no longer earns', () => {
    const stale: HeldShare = { ...kept('a', 'acc_bob', 'bob', 2), age: 'older' };
    expect(lines(arrangeHeldShares([stale]))).toEqual(['a - bob']);
    expect(stale.age).toBe('older');
    expect(
      lines(arrangeHeldShares([kept('a', 'acc_bob', 'bob', 2), kept('f', 'acc_bob', 'bob', 2)])),
    ).toEqual(['f current bob', 'a older bob']);
    expect(
      lines(arrangeHeldShares([kept('f', 'acc_bob', 'bob', 2), kept('a', 'acc_bob', 'bob', 2)])),
    ).toEqual(['f current bob', 'a older bob']);
  });
});

describe('keepHeldShare', () => {
  /** The member's one box: share 1 of set 2864, kept for Bob. */
  const keptBox = (): ReturnType<typeof box> => box(WORDS, 'a'.repeat(32), code(SHARES[0]));

  beforeEach(async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([await keptBox()]);
  });

  it('refuses text that is not a share and a share of the own account before reading the boxes', async () => {
    const key = await heldShareBoxKey(WORDS);
    expect(await keepHeldShare('sess', HOLDER, key, 'hello')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await keepHeldShare('sess', HOLDER, key, code(SHARES[0], HOLDER, 'hal'))).toEqual({
      ok: false,
      reason: 'own',
    });
    expect(api.fetchHeldShareBoxes).not.toHaveBeenCalled();
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });

  it('refuses another share of a set among the boxes it reads again', async () => {
    const key = await heldShareBoxKey(WORDS);
    expect(await keepHeldShare('sess', HOLDER, key, code(SHARES[1]))).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledWith('sess');
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });

  it('answers the box that already holds the scanned code and writes no second box', async () => {
    const key = await heldShareBoxKey(WORDS);
    expect(await keepHeldShare('sess', HOLDER, key, ` ${code(SHARES[0])}\n`)).toEqual({
      ok: true,
      share: {
        boxId: 'a'.repeat(32),
        code: code(SHARES[0]),
        ownerAccountId: 'acc_bob',
        ownerUsername: 'bob',
        identifier: 2864,
        memberIndex: 0,
        order: 0,
      },
    });
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });

  it('finds the box of a keep whose answer was lost, so the repeated scan writes none', async () => {
    const key = await heldShareBoxKey(WORDS);
    const stored: { id: string; ciphertext: string; updatedAt: string }[] = [];
    api.fetchHeldShareBoxes.mockImplementation(async () => [...stored]);
    api.putHeldShareBox.mockImplementationOnce(
      async (_session: string, id: string, ciphertext: string) => {
        stored.push({ id, ciphertext, updatedAt: '2026-10-30T12:00:00.000Z' });
        throw new Error('Could not keep the share');
      },
    );
    expect(await keepHeldShare('sess', HOLDER, key, code(OTHER_SET))).toEqual({
      ok: false,
      reason: 'save',
    });
    const again = await keepHeldShare('sess', HOLDER, key, code(OTHER_SET));
    expect(again).toMatchObject({
      ok: true,
      share: { boxId: stored[0]?.id, code: code(OTHER_SET) },
    });
    expect(api.putHeldShareBox).toHaveBeenCalledTimes(1);
    expect(stored).toHaveLength(1);
  });

  it('seals the trimmed share in a new box and puts it under a random id', async () => {
    const key = await heldShareBoxKey(WORDS);
    const result = await keepHeldShare(
      'sess',
      HOLDER,
      key,
      `  ${code(OTHER_SET, 'acc_bob', 'bob')}\n`,
    );
    expect(result).toEqual({
      ok: true,
      share: {
        boxId: expect.stringMatching(/^[0-9a-f]{32}$/),
        code: code(OTHER_SET),
        ownerAccountId: 'acc_bob',
        ownerUsername: 'bob',
        identifier: 7506,
        memberIndex: 0,
        order: 1,
      },
    });
    expect(result.ok && result.share.boxId).not.toBe('a'.repeat(32));
    const [session, id, ciphertext, owner] = api.putHeldShareBox.mock.calls[0] as [
      string,
      string,
      string,
      string,
    ];
    expect(session).toBe('sess');
    expect(owner).toBe('acc_bob');
    expect(result.ok && id === result.share.boxId).toBe(true);
    expect(await openHeldShare(key, HOLDER, id, ciphertext)).toBe(code(OTHER_SET));
    const again = await keepHeldShare('sess', HOLDER, key, code(OTHER_SET, 'acc_cara', 'cara'));
    expect(again.ok && result.ok && again.share.boxId !== result.share.boxId).toBe(true);
  });

  it('places a new box after every box it read, locked ones included, so a new share of the owner is current', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await keptBox(),
      await box(OLD_WORDS, 'b'.repeat(32), code(SHARES[1], 'acc_cara', 'cara')),
    ]);
    const key = await heldShareBoxKey(WORDS);
    const result = await keepHeldShare('sess', HOLDER, key, code(OTHER_SET));
    expect(result).toMatchObject({ ok: true, share: { ownerAccountId: 'acc_bob', order: 2 } });
    const before = await loadHeldShares('sess', HOLDER, key);
    expect(before.shares).toHaveLength(1);
    const arranged = arrangeHeldShares([...before.shares, ...(result.ok ? [result.share] : [])]);
    expect(arranged.map((share) => [share.identifier, share.age])).toEqual([
      [7506, 'current'],
      [2864, 'older'],
    ]);
  });

  it('keeps a share of another owner whose set has the same identifier', async () => {
    const key = await heldShareBoxKey(WORDS);
    const result = await keepHeldShare('sess', HOLDER, key, code(SHARES[1], 'acc_cara', 'cara'));
    expect(result).toMatchObject({
      ok: true,
      share: { ownerAccountId: 'acc_cara', identifier: 2864 },
    });
    expect(api.putHeldShareBox).toHaveBeenCalledTimes(1);
    expect(api.putHeldShareBox.mock.calls[0]?.[3]).toBe('acc_cara');
  });

  it('answers save when the boxes cannot be read again, and writes nothing', async () => {
    api.fetchHeldShareBoxes.mockRejectedValue(new Error('Held shares are unavailable'));
    const key = await heldShareBoxKey(WORDS);
    expect(await keepHeldShare('sess', HOLDER, key, code(OTHER_SET))).toEqual({
      ok: false,
      reason: 'save',
    });
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });

  it('answers save when the api does not store the box', async () => {
    api.putHeldShareBox.mockRejectedValue(new Error('Could not keep the share'));
    const key = await heldShareBoxKey(WORDS);
    expect(await keepHeldShare('sess', HOLDER, key, code(OTHER_SET))).toEqual({
      ok: false,
      reason: 'save',
    });
  });
});

describe('relockHeldShares', () => {
  it('seals the boxes of the old words again under the same id, leaves other boxes, and goes on after a failed write', async () => {
    const boxes = [
      await box(OLD_WORDS, 'a'.repeat(32), code(SHARES[0])),
      await box(WORDS, 'b'.repeat(32), code(OTHER_SET, 'acc_cara', 'cara')),
      await box(OLD_WORDS, 'c'.repeat(32), code(OTHER_SET)),
    ];
    api.fetchHeldShareBoxes.mockResolvedValue(boxes);
    api.putHeldShareBox
      .mockRejectedValueOnce(new Error('Could not keep the share'))
      .mockResolvedValue('replaced');
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(1);
    expect(api.putHeldShareBox.mock.calls.map((call) => call[1])).toEqual([
      'a'.repeat(32),
      'c'.repeat(32),
    ]);
    // Written back without an owner, so the api keeps the stored label.
    expect(api.putHeldShareBox.mock.calls.map((call) => call.length)).toEqual([3, 3]);
    const [, id, ciphertext] = api.putHeldShareBox.mock.calls[1] as [string, string, string];
    expect(await openHeldShare(await heldShareBoxKey(WORDS), HOLDER, id, ciphertext)).toBe(
      code(OTHER_SET),
    );
    expect(api.deleteHeldShareBox).not.toHaveBeenCalled();
  });

  it('deletes again a box that was deleted after the read, and does not count it', async () => {
    const boxes = [
      await box(OLD_WORDS, 'a'.repeat(32), code(SHARES[0])),
      await box(OLD_WORDS, 'c'.repeat(32), code(OTHER_SET)),
    ];
    api.fetchHeldShareBoxes.mockResolvedValue(boxes);
    // Box a is deleted between the read and its write: the write creates it again.
    api.putHeldShareBox.mockResolvedValueOnce('created').mockResolvedValueOnce('replaced');
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(1);
    expect(api.putHeldShareBox.mock.calls.map((call) => call[1])).toEqual([
      'a'.repeat(32),
      'c'.repeat(32),
    ]);
    expect(api.deleteHeldShareBox.mock.calls).toEqual([['sess', 'a'.repeat(32)]]);
  });

  it('goes on with the next box when deleting a box created again fails', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await box(OLD_WORDS, 'a'.repeat(32), code(SHARES[0])),
      await box(OLD_WORDS, 'c'.repeat(32), code(OTHER_SET)),
    ]);
    api.putHeldShareBox.mockResolvedValueOnce('created').mockResolvedValueOnce('replaced');
    api.deleteHeldShareBox.mockRejectedValue(new Error('Could not delete the share'));
    await expect(relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).resolves.toBe(1);
    expect(api.deleteHeldShareBox.mock.calls).toEqual([['sess', 'a'.repeat(32)]]);
    expect(api.putHeldShareBox).toHaveBeenCalledTimes(2);
  });

  it('derives no key and moves nothing without boxes, without current words, or for the same words', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([]);
    const keySpy = vi.spyOn(crypto.subtle, 'deriveKey');
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(0);
    expect(keySpy).not.toHaveBeenCalled();
    api.fetchHeldShareBoxes.mockResolvedValue([
      await box(OLD_WORDS, 'a'.repeat(32), code(SHARES[0])),
    ]);
    expect(keySpy).toHaveBeenCalled();
    keySpy.mockClear();
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, null)).toBe(0);
    expect(await relockHeldShares('sess', HOLDER, ` ${WORDS} `, WORDS)).toBe(0);
    expect(await relockHeldShares('sess', HOLDER, WORDS.toUpperCase(), WORDS)).toBe(0);
    expect(keySpy).not.toHaveBeenCalled();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(4);
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });

  it('moves nothing and does not throw for old words that are not a phrase', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await box(OLD_WORDS, 'a'.repeat(32), code(SHARES[0])),
    ]);
    await expect(relockHeldShares('sess', HOLDER, 'not a phrase', WORDS)).resolves.toBe(0);
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });

  it('moves nothing when the boxes cannot be read', async () => {
    api.fetchHeldShareBoxes.mockRejectedValue(new Error('Held shares are unavailable'));
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(0);
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
  });
});

describe('listenForHeldShareLabels', () => {
  /** Unsubscribe of the listener under test. */
  let stop: () => void = () => undefined;

  /**
   * A box as the api lists it with an owner label.
   *
   * @param words - Words whose key seals it.
   * @param id - Box id.
   * @param text - Plaintext.
   * @param ownerAccountId - The label, `null` for none, `undefined` for an api that lists none.
   * @returns The box.
   */
  async function listed(
    words: string,
    id: string,
    text: string,
    ownerAccountId: string | null | undefined,
  ): Promise<Record<string, unknown>> {
    const sealed = await box(words, id, text);
    return ownerAccountId === undefined ? sealed : { ...sealed, ownerAccountId };
  }

  /**
   * Signs the holder in without touching the tab phrase.
   *
   * @param session - Session token.
   */
  function signIn(session = 'sess'): void {
    useAuthStore.setState({ session, account: { id: HOLDER } as Account });
  }

  /** Lets the background run of the listener finish its awaits. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  beforeEach(() => {
    clearSessionPhrase();
    useAuthStore.setState({ session: null, account: null });
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    clearSessionPhrase();
    useAuthStore.setState({ session: null, account: null });
  });

  it('labels only the boxes without a label, with the owner read from inside each box', async () => {
    const credentialsGet = vi.fn();
    vi.stubGlobal('navigator', { credentials: { get: credentialsGet } });
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0], 'acc_bob', 'bob'), null),
      await listed(WORDS, 'b'.repeat(32), code(SHARES[1], 'acc_cara', 'cara'), 'acc_cara'),
      await listed(OLD_WORDS, 'c'.repeat(32), code(OTHER_SET, 'acc_dan', 'dan'), null),
      await listed(WORDS, 'd'.repeat(32), '21gifts-share:v2:acc_eve:eve:words', null),
      await listed(WORDS, 'e'.repeat(32), code(OTHER_SET, HOLDER, 'hal'), null),
      await listed(WORDS, 'f'.repeat(32), code(OTHER_SET, 'acc_fay', 'fay'), null),
    ]);
    signIn();
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await vi.waitFor(() => {
      expect(api.labelHeldShareBox).toHaveBeenCalledTimes(2);
    });
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledWith('sess');
    expect(api.labelHeldShareBox.mock.calls).toEqual([
      ['sess', 'a'.repeat(32), 'acc_bob'],
      ['sess', 'f'.repeat(32), 'acc_fay'],
    ]);
    expect(api.putHeldShareBox).not.toHaveBeenCalled();
    expect(api.deleteHeldShareBox).not.toHaveBeenCalled();
    expect(credentialsGet).not.toHaveBeenCalled();
  });

  it('reads nothing while the words are not in tab memory, and starts once they arrive', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0]), null),
    ]);
    signIn();
    stop = listenForHeldShareLabels();
    useAuthStore.setState({ account: { id: HOLDER, username: 'hal' } as Account });
    window.dispatchEvent(new Event(SESSION_PHRASE_EVENT));
    await settle();
    expect(api.fetchHeldShareBoxes).not.toHaveBeenCalled();
    rememberSessionPhrase(WORDS);
    await vi.waitFor(() => {
      expect(api.labelHeldShareBox).toHaveBeenCalledWith('sess', 'a'.repeat(32), 'acc_bob');
    });
  });

  it('reads nothing without a session or an account, even with words in tab memory', async () => {
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    useAuthStore.setState({ session: 'sess' });
    useAuthStore.setState({ session: null, account: { id: HOLDER } as Account });
    await settle();
    expect(api.fetchHeldShareBoxes).not.toHaveBeenCalled();
  });

  it('runs once per words in tab memory, and again for new words or a new session', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([]);
    signIn('sess-1');
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(1);
    useAuthStore.setState({ account: { id: HOLDER, username: 'hal' } as Account });
    window.dispatchEvent(new Event(SESSION_PHRASE_EVENT));
    stop();
    stop = listenForHeldShareLabels();
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(1);
    rememberSessionPhrase(WORDS);
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(2);
    signIn('sess-2');
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(3);
    expect(api.fetchHeldShareBoxes).toHaveBeenLastCalledWith('sess-2');
  });

  it('labels nothing from an api that lists no labels, and derives no key without unlabelled boxes', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0]), undefined),
      await listed(WORDS, 'b'.repeat(32), code(SHARES[1], 'acc_cara', 'cara'), 'acc_cara'),
    ]);
    signIn();
    // The words open box a, so only the missing field keeps it from a label.
    rememberSessionPhrase(WORDS);
    const keySpy = vi.spyOn(crypto.subtle, 'deriveKey');
    stop = listenForHeldShareLabels();
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(1);
    expect(api.labelHeldShareBox).not.toHaveBeenCalled();
    expect(keySpy).not.toHaveBeenCalled();
  });

  it('labels the boxes a recovery moved, after the pass of these words read them under the previous words', async () => {
    let stored = [await listed(OLD_WORDS, 'a'.repeat(32), code(SHARES[0]), null)];
    api.fetchHeldShareBoxes.mockImplementation(async () => stored);
    api.putHeldShareBox.mockImplementation(
      async (_session: string, id: string, ciphertext: string) => {
        stored = stored.map((kept) => (kept['id'] === id ? { ...kept, ciphertext } : kept));
        return 'replaced';
      },
    );
    signIn();
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await settle();
    // The pass of these words found the box still under the previous words.
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(1);
    expect(api.labelHeldShareBox).not.toHaveBeenCalled();
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(1);
    expect(api.labelHeldShareBox.mock.calls).toEqual([['sess', 'a'.repeat(32), 'acc_bob']]);
    expect(api.putHeldShareBox).toHaveBeenCalledTimes(1);
    expect(api.putHeldShareBox.mock.calls[0]).toHaveLength(3);
  });

  it('labels nothing after a move while the tab holds no words or other words, or when nothing moved', async () => {
    const unmoved = await listed(WORDS, 'b'.repeat(32), code(SHARES[1]), null);
    api.fetchHeldShareBoxes.mockImplementation(async () => [
      await listed(OLD_WORDS, 'a'.repeat(32), code(SHARES[0]), null),
    ]);
    api.putHeldShareBox.mockResolvedValue('replaced');
    signIn();
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(1);
    rememberSessionPhrase(OLD_WORDS);
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(1);
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(2);
    rememberSessionPhrase(WORDS);
    api.fetchHeldShareBoxes.mockImplementation(async () => [unmoved]);
    expect(await relockHeldShares('sess', HOLDER, OLD_WORDS, WORDS)).toBe(0);
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(3);
    expect(api.labelHeldShareBox).not.toHaveBeenCalled();
  });

  it('swallows a refused or failed label and goes on with the next box', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0], 'acc_ann', 'ann'), null),
      await listed(WORDS, 'b'.repeat(32), code(SHARES[0], 'acc_bob', 'bob'), null),
      await listed(WORDS, 'c'.repeat(32), code(SHARES[0], 'acc_cara', 'cara'), null),
      await listed(WORDS, 'd'.repeat(32), code(SHARES[0], 'acc_dan', 'dan'), null),
    ]);
    // 404 (box gone or route missing on an older api), 409 (another owner), a lost answer.
    api.labelHeldShareBox
      .mockRejectedValueOnce(new Error('Could not label the share'))
      .mockRejectedValueOnce(new Error('Could not label the share'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    signIn();
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await vi.waitFor(() => {
      expect(api.labelHeldShareBox).toHaveBeenCalledTimes(4);
    });
    expect(api.labelHeldShareBox.mock.calls.map((call) => call[2])).toEqual([
      'acc_ann',
      'acc_bob',
      'acc_cara',
      'acc_dan',
    ]);
  });

  it('swallows boxes that cannot be read and words that give no key', async () => {
    api.fetchHeldShareBoxes.mockRejectedValueOnce(new Error('Held shares are unavailable'));
    signIn();
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(1);
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0]), null),
    ]);
    rememberSessionPhrase('not twelve words');
    await settle();
    expect(api.fetchHeldShareBoxes).toHaveBeenCalledTimes(2);
    expect(api.labelHeldShareBox).not.toHaveBeenCalled();
  });

  it('stops labelling once the session changes', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0], 'acc_ann', 'ann'), null),
      await listed(WORDS, 'b'.repeat(32), code(SHARES[0], 'acc_bob', 'bob'), null),
    ]);
    api.labelHeldShareBox.mockImplementationOnce(async () => {
      useAuthStore.setState({ session: null });
    });
    signIn();
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await vi.waitFor(() => {
      expect(api.labelHeldShareBox).toHaveBeenCalledTimes(1);
    });
    await settle();
    expect(api.labelHeldShareBox).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a sign-out', (): void => useAuthStore.setState({ session: null, account: null })],
    [
      'another account',
      (): void => useAuthStore.setState({ account: { id: 'acc_eve' } as Account }),
    ],
    ['another session', (): void => useAuthStore.setState({ session: 'sess-other' })],
    ['words cleared from tab memory', (): void => clearSessionPhrase()],
    ['other words in tab memory', (): void => rememberSessionPhrase(OLD_WORDS)],
  ])('sends no label when %s happens while a box is being opened', async (_case, change) => {
    api.fetchHeldShareBoxes.mockResolvedValue([
      await listed(WORDS, 'a'.repeat(32), code(SHARES[0], 'acc_ann', 'ann'), null),
      await listed(WORDS, 'b'.repeat(32), code(SHARES[0], 'acc_bob', 'bob'), null),
    ]);
    const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, 'decrypt').mockImplementationOnce(async (...args) => {
      const plain = await decrypt(...args);
      // Only the run that is opening this box is watched; a new run the change starts is not.
      stop();
      change();
      return plain;
    });
    signIn();
    rememberSessionPhrase(WORDS);
    stop = listenForHeldShareLabels();
    await vi.waitFor(() => {
      expect(crypto.subtle.decrypt).toHaveBeenCalledTimes(1);
    });
    await settle();
    expect(api.labelHeldShareBox).not.toHaveBeenCalled();
  });

  it('stops listening once unsubscribed', async () => {
    api.fetchHeldShareBoxes.mockResolvedValue([]);
    signIn();
    stop = listenForHeldShareLabels();
    stop();
    rememberSessionPhrase(WORDS);
    signIn('sess-2');
    await settle();
    expect(api.fetchHeldShareBoxes).not.toHaveBeenCalled();
  });
});
