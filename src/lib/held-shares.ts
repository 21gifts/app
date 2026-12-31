/**
 * Shares a member keeps for other members' social recovery, as encrypted
 * boxes on the api under the keeping member's own login (`/me/held-shares`).
 * Each box holds one share code, encrypted in this browser with a key derived
 * from the keeping member's 12 words ({@link heldShareBoxKey}); the api cannot
 * open a box. Beside each box the api keeps only the owner's account id the
 * app reports ({@link keepHeldShare}, {@link listenForHeldShareLabels}). A box
 * that does not open with the current words, or holds no share code, is
 * counted, never deleted on its own, and {@link relockHeldShares} moves boxes
 * from previous words to the current ones after the keeping member's own
 * recovery. When a member keeps several shares of one owner,
 * {@link arrangeHeldShares} marks the one in the box created last as current.
 */
import {
  deleteHeldShareBox,
  fetchHeldShareBoxes,
  labelHeldShareBox,
  putHeldShareBox,
} from '@/lib/api';
import {
  heldShareBoxKey,
  newHeldShareBoxId,
  openHeldShare,
  sealHeldShare,
} from '@/lib/held-share-box';
import { encodeShareCode, parseShareCode } from '@/lib/recovery-share-code';
import { peekSessionPhrase, SESSION_PHRASE_EVENT, sessionPhraseGeneration } from '@/lib/tab-phrase';
import { useAuthStore } from '@/stores/auth-store';

/** One share kept for another member, read from its box. */
export interface HeldShare {
  /** Id of the box it is stored in. */
  boxId: string;
  /** The full share payload. */
  code: string;
  /** Account the share belongs to. */
  ownerAccountId: string;
  /** That account's username. */
  ownerUsername: string;
  /** SLIP-39 identifier of the share's set. */
  identifier: number;
  /** 0 for person 1, 1 for person 2, 2 for the 21.gifts share. */
  memberIndex: number;
  /**
   * Place of its box among the member's boxes in creation order: the box's
   * index in the `GET /me/held-shares` answer (oldest first), or, for a box
   * {@link keepHeldShare} just created, the number of boxes it read before.
   * A higher number is a box created later. Never the box's `updatedAt`,
   * which a re-lock after the member's own recovery moves for every box.
   */
  order: number;
  /**
   * Set only while the member keeps more than one share of the same owner
   * account: `current` for the share in the box created last, `older` for
   * the others ({@link arrangeHeldShares}).
   */
  age?: HeldShareAge;
}

/** Whether a share is the newest of the shares a member keeps for one owner. */
export type HeldShareAge = 'current' | 'older';

/** The keeping member's boxes, read with their current words. */
export interface HeldShares {
  /** The shares that opened, in the order of {@link arrangeHeldShares}. */
  shares: HeldShare[];
  /** Ids of the boxes that do not open with the current words or hold no share code. */
  lockedIds: string[];
}

/**
 * Outcome of {@link keepHeldShare}: the kept share, or why it was refused
 * (`invalid` payload, the member's `own` share, a `duplicate` of another
 * share of the same set among the member's boxes, or `save`: boxes the api
 * did not read, a new box that could not be sealed, or one the api did not
 * store).
 */
export type KeepShareResult =
  { ok: true; share: HeldShare } | { ok: false; reason: 'invalid' | 'own' | 'duplicate' | 'save' };

/**
 * Reads every box of the signed-in member with the given key.
 *
 * @param sessionToken - Bearer session.
 * @param holderAccountId - The signed-in member.
 * @param key - The box key of the member's current words.
 * @returns The shares that opened, each with its box's index in the api's
 *   answer as `order`, in the order of {@link arrangeHeldShares} (by owner
 *   username; the newest share of an owner first and marked when there are
 *   several), and the ids of the boxes that did not open or hold no share code.
 * @throws Error from {@link fetchHeldShareBoxes} when the boxes cannot be read.
 */
export async function loadHeldShares(
  sessionToken: string,
  holderAccountId: string,
  key: CryptoKey,
): Promise<HeldShares> {
  const boxes = await fetchHeldShareBoxes(sessionToken);
  const shares: HeldShare[] = [];
  const lockedIds: string[] = [];
  for (const [order, box] of boxes.entries()) {
    const code = await openHeldShare(key, holderAccountId, box.id, box.ciphertext);
    const parsed = code === null ? null : parseShareCode(code);
    if (code === null || parsed === null) {
      lockedIds.push(box.id);
      continue;
    }
    shares.push({
      boxId: box.id,
      code,
      ownerAccountId: parsed.ownerAccountId,
      ownerUsername: parsed.ownerUsername,
      identifier: parsed.identifier,
      memberIndex: parsed.memberIndex,
      order,
    });
  }
  return { shares: arrangeHeldShares(shares), lockedIds };
}

/**
 * Compares two shares so that the one in the box created later comes first;
 * two shares with the same `order` (read from lists between which other boxes
 * were deleted) fall back to box id order, so the result never depends on the
 * order they came in.
 *
 * @param a - One share.
 * @param b - The other.
 * @returns A negative number when `a` is newer, positive when `b` is.
 */
function newerFirst(a: HeldShare, b: HeldShare): number {
  return b.order - a.order || b.boxId.localeCompare(a.boxId);
}

/** The shares a member keeps for one owner account, with its newest and oldest. */
interface OwnerShares {
  /** The share in the box created last. */
  newest: HeldShare;
  /** The share in the box created first. */
  oldest: HeldShare;
  /** Every share of the owner. */
  shares: HeldShare[];
}

/**
 * Puts kept shares in list order and marks which share of an owner is the
 * current one. The shares of one owner are those with the same
 * `ownerAccountId` read from their codes (not the box's owner label, not the
 * username). When the member keeps more than one share of an owner, the share
 * whose box was created last (highest `order`) is `current` and every other
 * one `older`; a single share of an owner carries no `age`. One owner's
 * shares stand together, newest first; the owners follow the username of
 * their newest share, then their oldest box. Creation order is the only
 * measure: `updatedAt` is never read, because re-locking the boxes after the
 * member's own recovery writes every box again.
 *
 * @param shares - Kept shares, in any order, each box once.
 * @returns New share objects in list order, with `age` set as above.
 */
export function arrangeHeldShares(shares: readonly HeldShare[]): HeldShare[] {
  const owners = new Map<string, OwnerShares>();
  for (const share of shares) {
    const owner = owners.get(share.ownerAccountId);
    if (owner === undefined) {
      owners.set(share.ownerAccountId, { newest: share, oldest: share, shares: [share] });
      continue;
    }
    owner.shares.push(share);
    if (newerFirst(share, owner.newest) < 0) {
      owner.newest = share;
    }
    if (newerFirst(share, owner.oldest) > 0) {
      owner.oldest = share;
    }
  }
  return [...owners.values()]
    .sort(
      (a, b) =>
        a.newest.ownerUsername.localeCompare(b.newest.ownerUsername) ||
        newerFirst(b.oldest, a.oldest),
    )
    .flatMap((owner) =>
      [...owner.shares].sort(newerFirst).map((share): HeldShare => {
        const arranged: HeldShare = { ...share };
        delete arranged.age;
        if (owner.shares.length > 1) {
          arranged.age = share === owner.newest ? 'current' : 'older';
        }
        return arranged;
      }),
    );
}

/**
 * Keeps a scanned share for another member. Refuses a share of the member's
 * own account. The member's boxes are read again first
 * ({@link loadHeldShares}): a box that already holds this share code is the
 * kept share, so a scan repeated after a lost answer never makes a second
 * box; another share whose owner and set identifier are among the opened
 * boxes is refused, so one member never keeps two shares of one set.
 * Otherwise the share goes into a new box, stored with the owner's account id;
 * the api lists that box after every box read before, so its `order` is the
 * number of those boxes.
 * Two devices that keep the same share at the same moment can each write a
 * box: both read the boxes before either write, and the api cannot refuse the
 * second because it cannot open a box to see which share it holds.
 *
 * @param sessionToken - Bearer session.
 * @param holderAccountId - The signed-in member who keeps it.
 * @param key - The box key of the member's current words.
 * @param text - The scanned payload.
 * @returns The kept share (in its existing or a new box), or why it was refused.
 */
export async function keepHeldShare(
  sessionToken: string,
  holderAccountId: string,
  key: CryptoKey,
  text: string,
): Promise<KeepShareResult> {
  const parsed = parseShareCode(text);
  if (parsed === null) {
    return { ok: false, reason: 'invalid' };
  }
  if (parsed.ownerAccountId === holderAccountId) {
    return { ok: false, reason: 'own' };
  }
  const code = encodeShareCode(parsed.ownerAccountId, parsed.ownerUsername, parsed.share);
  let kept: HeldShare[];
  let boxCount: number;
  try {
    const held = await loadHeldShares(sessionToken, holderAccountId, key);
    kept = held.shares;
    boxCount = held.shares.length + held.lockedIds.length;
  } catch {
    return { ok: false, reason: 'save' };
  }
  const existing = kept.find((share) => share.code === code);
  if (existing !== undefined) {
    return { ok: true, share: existing };
  }
  if (
    kept.some(
      (share) =>
        share.ownerAccountId === parsed.ownerAccountId && share.identifier === parsed.identifier,
    )
  ) {
    return { ok: false, reason: 'duplicate' };
  }
  const boxId = newHeldShareBoxId();
  try {
    const ciphertext = await sealHeldShare(key, holderAccountId, boxId, code);
    await putHeldShareBox(sessionToken, boxId, ciphertext, parsed.ownerAccountId);
  } catch {
    return { ok: false, reason: 'save' };
  }
  return {
    ok: true,
    share: {
      boxId,
      code,
      ownerAccountId: parsed.ownerAccountId,
      ownerUsername: parsed.ownerUsername,
      identifier: parsed.identifier,
      memberIndex: parsed.memberIndex,
      order: boxCount,
    },
  };
}

/**
 * Moves the member's boxes from their previous words to their current ones,
 * after the member's own social recovery: every box that opens with the
 * previous words is encrypted again with the current words and written back
 * under the same id. A box that does not open with the previous words is left
 * as it is. A box deleted while this runs is not brought back: when the api
 * answers a write with `created`, the box was gone, so it is deleted again
 * (once; a failed delete leaves it under the current words) and not counted.
 * A write whose answer is lost is not known to have created the box, so a
 * box deleted between the read and such a write can come back.
 * The boxes are read first, so a member who keeps none derives no key. Best
 * effort: it never throws, a box whose write fails is not counted, and the
 * next call moves it whenever the api did not store it (the boxes already
 * moved no longer open with the previous words). Same words, or no current
 * words in this tab, move nothing. A box is written back without an owner, so
 * the api keeps its label; once a box moved and the current words are the
 * ones in tab memory, the boxes without a label are labelled as
 * {@link listenForHeldShareLabels} does (a pass of the listener may have read
 * them while they were still under the previous words).
 *
 * @param sessionToken - Bearer session of the recovered member.
 * @param holderAccountId - The member's account.
 * @param oldWords - The member's previous 12 words.
 * @param newWords - The member's current 12 words, or `null` while the tab
 *   holds none (the next call moves the boxes).
 * @returns How many boxes were moved.
 */
export async function relockHeldShares(
  sessionToken: string,
  holderAccountId: string,
  oldWords: string,
  newWords: string | null,
): Promise<number> {
  try {
    const boxes = await fetchHeldShareBoxes(sessionToken);
    if (boxes.length === 0 || newWords === null || sameWords(oldWords, newWords)) {
      return 0;
    }
    const [oldKey, newKey] = await Promise.all([
      heldShareBoxKey(oldWords),
      heldShareBoxKey(newWords),
    ]);
    let moved = 0;
    for (const box of boxes) {
      const code = await openHeldShare(oldKey, holderAccountId, box.id, box.ciphertext);
      if (code === null) {
        continue;
      }
      let stored: 'created' | 'replaced';
      try {
        const ciphertext = await sealHeldShare(newKey, holderAccountId, box.id, code);
        stored = await putHeldShareBox(sessionToken, box.id, ciphertext);
      } catch {
        // Not sealed, not stored, or the answer was lost: the box is under the
        // previous words (the next call moves it) or already under the current ones.
        continue;
      }
      if (stored === 'created') {
        await deleteHeldShareBox(sessionToken, box.id).catch(() => undefined);
        continue;
      }
      moved += 1;
    }
    const tabWords = peekSessionPhrase();
    if (moved > 0 && tabWords !== null && sameWords(tabWords, newWords)) {
      // A label pass of this tab phrase may have read these boxes while they
      // were still under the previous words; label the moved ones now.
      await labelHeldShares(sessionToken, holderAccountId, newWords);
    }
    return moved;
  } catch {
    return 0;
  }
}

/**
 * Whether two phrases are the same words, ignoring spacing and case.
 *
 * @param a - One phrase.
 * @param b - The other.
 * @returns `true` for the same words.
 */
function sameWords(a: string, b: string): boolean {
  const normal = (words: string): string => words.trim().toLowerCase().split(/\s+/).join(' ');
  return normal(a) === normal(b);
}

/**
 * The last run of {@link listenForHeldShareLabels}: account, session, and
 * tab-phrase generation. The same account, session, and tab-phrase generation
 * never run twice; words remembered again start a new generation.
 */
let labelledRun: string | null = null;

/**
 * Labels the member's boxes that the api lists without an owner
 * (`ownerAccountId` `null`): each such box is opened with the member's words,
 * and the owner's account id read from its share code is sent with
 * {@link labelHeldShareBox}. Only the label is written, never a box. Boxes
 * that already have a label, or come from an api that lists no label at all,
 * are left alone, so a member without such boxes derives no key. A box that
 * does not open or holds no share code is skipped. Best effort: it never
 * throws, every failure (boxes not read, a label refused or not sent) is
 * dropped, and it stops as soon as the session, the account, or the words in
 * tab memory are no longer the ones it started with (checked before each box
 * is opened and again before its label is sent).
 *
 * @param sessionToken - Bearer session of the member.
 * @param holderAccountId - The member's account.
 * @param words - The member's 12 words from tab memory.
 * @returns Resolves when every box was tried.
 */
async function labelHeldShares(
  sessionToken: string,
  holderAccountId: string,
  words: string,
): Promise<void> {
  const current = (): boolean => {
    const { session, account } = useAuthStore.getState();
    const tabWords = peekSessionPhrase();
    return (
      session === sessionToken &&
      account?.id === holderAccountId &&
      tabWords !== null &&
      sameWords(tabWords, words)
    );
  };
  try {
    const boxes = await fetchHeldShareBoxes(sessionToken);
    const unlabelled = boxes.filter((box) => box.ownerAccountId === null);
    if (unlabelled.length === 0) {
      return;
    }
    const key = await heldShareBoxKey(words);
    for (const box of unlabelled) {
      if (!current()) {
        return;
      }
      const code = await openHeldShare(key, holderAccountId, box.id, box.ciphertext);
      const owner = code === null ? undefined : parseShareCode(code)?.ownerAccountId;
      if (owner === undefined || owner === holderAccountId) {
        continue;
      }
      if (!current()) {
        return;
      }
      await labelHeldShareBox(sessionToken, box.id, owner).catch(() => undefined);
    }
  } catch {
    // Nothing is labelled now; the next tab-phrase generation tries again.
  }
}

/**
 * Labels the signed-in member's boxes that have no owner on the api, in the
 * background, whenever the member's 12 words are already in tab memory
 * ({@link peekSessionPhrase}): when the words arrive, when the account or
 * session changes, and once at subscribe time. It never asks for a passkey
 * and shows nothing. It runs at most once per account, session, and
 * tab-phrase generation, so a failed run waits for the next login or unlock.
 *
 * @returns Unsubscribe function.
 */
export function listenForHeldShareLabels(): () => void {
  const check = (): void => {
    const { session, account } = useAuthStore.getState();
    const words = peekSessionPhrase();
    if (session === null || account === null || words === null) {
      return;
    }
    const run = `${account.id}\n${session}\n${sessionPhraseGeneration()}`;
    if (labelledRun === run) {
      return;
    }
    labelledRun = run;
    void labelHeldShares(session, account.id, words);
  };
  window.addEventListener(SESSION_PHRASE_EVENT, check);
  const unsubscribe = useAuthStore.subscribe(check);
  check();
  return () => {
    window.removeEventListener(SESSION_PHRASE_EVENT, check);
    unsubscribe();
  };
}
