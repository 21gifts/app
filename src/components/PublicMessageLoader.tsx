'use client';

import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useFiatPreference } from '@/components/FiatPreferenceProvider';
import { ForumGoalBar } from '@/components/ForumGoalBar';
import { MessageKindTags, noteKinds } from '@/components/MessageKindTags';
import { ForumPhotoGallery } from '@/components/ForumPhotoGallery';
import { ForumVideo } from '@/components/ForumVideo';
import { useTranslations } from '@/components/LocaleProvider';
import { TranslatableNoteBody } from '@/components/TranslatableNoteBody';
import { ForumQuotedBody } from '@/components/QuotedForumNote';
import { useNumberFormat } from '@/components/NumberFormatProvider';
import { preferredFiatSuffix } from '@/components/PreferredFiatSuffix';
import { ReplyDirectionAmounts } from '@/components/ReplyDirectionAmounts';
import { ReplyHeartSenders } from '@/components/ReplyHeartSenders';
import { PublicMessageThread } from '@/components/PublicMessageThread';
import { Button, Card } from '@/components/ui';
import { useHydrateSession } from '@/hooks/useHydrateSession';
import { useActiveSession } from '@/hooks/useActiveSession';
import { useSpotRate } from '@/hooks/useSpotRate';
import {
  fetchForumMessage,
  fetchPublicMessage,
  fetchPublicReplies,
  fetchReplies,
  markNotificationsReadForMessage,
} from '@/lib/api';
import type { ForumMessage, HeartSender } from '@/lib/api-types';
import { forumPhotoSrc } from '@/lib/forum-photo';
import { formatPlacePinText } from '@/lib/forum-shop';
import { formatForumTime } from '@/lib/forum-time';
import { forumVideoSrc } from '@/lib/forum-video';
import {
  defaultFiatForLocale,
  formatBitcoin,
  type FiatCode,
  type FiatRateDay,
} from '@/lib/stats-money';
import { loginHref } from '@/lib/view-history';
import { useAuthStore } from '@/stores/auth-store';

const MESSAGE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Eager first stills on the first two cards; everything else is lazy. */
function publicStillPriority(
  cardIndex: number,
  photoIndex: number,
): { loading: 'eager' | 'lazy'; fetchPriority: 'high' | 'low' } {
  if ((cardIndex === 0 || cardIndex === 1) && photoIndex === 0) {
    return { loading: 'eager', fetchPriority: 'high' };
  }
  return { loading: 'lazy', fetchPriority: 'low' };
}

function PublicThreadCard({
  note,
  highlight,
  indent,
  rateDay,
  fiat,
  knownNotes,
  cardIndex,
}: {
  note: ForumMessage;
  highlight: boolean;
  indent: boolean;
  rateDay: FiatRateDay | null;
  fiat: FiatCode;
  knownNotes: readonly ForumMessage[];
  cardIndex: number;
}): ReactElement {
  const { t, locale } = useTranslations();
  const { numberFormat } = useNumberFormat();
  const [deadPhotoKeys, setDeadPhotoKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [videoFailed, setVideoFailed] = useState(false);
  const photoCount = note.photoCount ?? (note.hasPhoto ? 1 : 0);
  const loadedPhotoUrls = Array.from({ length: photoCount }, (_, index) => {
    if (deadPhotoKeys.has(`${note.id}:${index}`)) {
      return null;
    }
    return {
      index,
      url: forumPhotoSrc(note.id, index),
      ...publicStillPriority(cardIndex, index),
    };
  }).filter(
    (
      photo,
    ): photo is {
      index: number;
      url: string;
      loading: 'eager' | 'lazy';
      fetchPriority: 'high' | 'low';
    } => photo !== null,
  );
  const photoUrl = loadedPhotoUrls[0]?.url;
  const posterSrc =
    (note.hasPhoto || photoCount >= 1) && !deadPhotoKeys.has(`${note.id}:0`)
      ? forumPhotoSrc(note.id, 0)
      : undefined;
  const fiatSuffix = preferredFiatSuffix(note.sats, rateDay, fiat, numberFormat, note);

  const card = (
    <Card
      maxWidth="md"
      className={`items-stretch text-left${highlight ? ' ring-1 ring-app-fg' : ''}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <MessageKindTags
          kinds={noteKinds({
            parentId: note.parentId,
            text: note.text,
            goalSats: note.goalSats,
            goalRepayable: note.goalRepayable,
          })}
        >
          {note.via === 'nostr' ? (
            <span className="flex flex-wrap items-center gap-2">
              <Link
                href={`/messages/${note.id}/author?name=${encodeURIComponent(note.name)}`}
                aria-label={t('forum.authorProfile')}
                className="text-sm font-medium text-app-fg underline underline-offset-2"
              >
                {note.name}
              </Link>
              <span className="rounded-full border border-app-border-strong px-2 py-0.5 text-xs font-medium text-app-muted">
                {t('forum.via.nostr')}
              </span>
            </span>
          ) : (
            <span className="text-sm font-medium text-app-fg">{note.name}</span>
          )}
        </MessageKindTags>
        <time dateTime={note.createdAt} className="text-xs text-app-subtle">
          {formatForumTime(note.createdAt, locale)}
        </time>
      </div>
      {note.hasVideo && !videoFailed ? (
        <ForumVideo
          src={forumVideoSrc(note.id, note.videoContentType)}
          poster={posterSrc}
          preload="metadata"
          className="mx-auto block h-auto w-auto max-h-80 max-w-full shrink-0 rounded-xl object-contain"
          onError={() => {
            setVideoFailed(true);
          }}
        />
      ) : photoCount <= 1 && photoUrl !== undefined ? (
        /* eslint-disable-next-line @next/next/no-img-element -- same-origin photo URL, not next/image */
        <img
          src={photoUrl}
          alt={t('forum.photoAlt', { name: note.name })}
          className="block h-auto max-h-80 w-full shrink-0 rounded-xl object-contain"
          decoding="async"
          loading={publicStillPriority(cardIndex, 0).loading}
          fetchPriority={publicStillPriority(cardIndex, 0).fetchPriority}
          onError={() => {
            setDeadPhotoKeys((prev) => new Set(prev).add(`${note.id}:0`));
          }}
        />
      ) : photoCount > 1 && loadedPhotoUrls.length > 0 ? (
        <ForumPhotoGallery
          photos={loadedPhotoUrls}
          alt={t('forum.photoAlt', { name: note.name })}
          onPhotoError={(index) => {
            setDeadPhotoKeys((prev) => new Set(prev).add(`${note.id}:${index}`));
          }}
        />
      ) : null}
      {note.text !== '' ? (
        note.via === 'nostr' ? (
          <TranslatableNoteBody
            messageId={note.id}
            plain
            text={note.text}
            truncate={false}
            className="whitespace-pre-wrap text-sm text-app-fg"
          />
        ) : (
          <ForumQuotedBody
            text={note.text}
            knownNotes={knownNotes}
            excludeId={note.id}
            rateDay={rateDay}
            fiat={fiat}
            truncate={false}
          />
        )
      ) : null}
      {note.parentId === undefined && note.place !== undefined ? (
        <Link
          href={`/shops?pin=${encodeURIComponent(note.id)}#map`}
          className="mt-2 inline-flex items-center gap-1 text-sm text-app-fg underline"
        >
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {formatPlacePinText(note.place, locale)}
        </Link>
      ) : null}
      {note.parentId !== undefined && (note.receivedSats ?? 0) > 0 ? (
        <ReplyDirectionAmounts
          text={note.text}
          sats={note.sats}
          receivedSats={note.receivedSats}
          rateDay={rateDay}
          fiat={fiat}
          numberFormat={numberFormat}
          sent={note}
          received={{
            amountUsd: note.receivedAmountUsd,
            amountChf: note.receivedAmountChf,
            amountEur: note.receivedAmountEur,
            amountPhp: note.receivedAmountPhp,
          }}
        />
      ) : (
        <p
          className={
            fiatSuffix === null
              ? 'text-sm font-medium text-app-fg'
              : 'text-sm font-medium tabular-nums lining-nums text-app-fg'
          }
        >
          {formatBitcoin(note.sats, numberFormat)}
          {fiatSuffix}
        </p>
      )}
      {note.parentId === undefined && typeof note.goalSats === 'number' && note.goalSats > 0 ? (
        <ForumGoalBar
          sats={note.sats}
          goalSats={note.goalSats}
          rateDay={rateDay}
          goalCurrency={note.goalCurrency}
          goalAmount={note.goalAmount}
          goalAmountUsd={note.goalAmountUsd}
          goalAmountChf={note.goalAmountChf}
          goalAmountEur={note.goalAmountEur}
          goalAmountPhp={note.goalAmountPhp}
          amountUsd={note.amountUsd}
          amountChf={note.amountChf}
          amountEur={note.amountEur}
          amountPhp={note.amountPhp}
          goalRepayable={note.goalRepayable}
          goalFundedAt={note.goalFundedAt}
          goalClosedAt={note.goalClosedAt}
          goalTermDays={note.goalTermDays}
          messageId={note.id}
        />
      ) : null}
    </Card>
  );

  if (!indent) {
    return card;
  }

  return (
    <div
      className="w-full max-w-md pl-4"
      {...(highlight ? { 'data-permalink-target': 'true' } : {})}
    >
      {card}
    </div>
  );
}

/**
 * Client loader for `/messages/[id]`: validates the UUID, waits for session
 * hydrate, then fetches the note. A session whose wallet is open (or an
 * account that cannot hold one) uses bearer {@link fetchForumMessage} /
 * {@link fetchReplies}; a login whose wallet is still opening counts as
 * signed out here until it is open. A hidden note is still
 * 404 for a non-moderator (missing). Everyone else uses the public fetch.
 * Opening a reply UUID still shows the parent thread. Unsigned visitors keep
 * the read-only cards. When hydrate is ready, both session and account are
 * set, and the wallet is open, mounts {@link PublicMessageThread} (`ForumBoard` with `composerHidden`)
 * so copy, reply, Gift on a payable nested reply, and staff delete work.
 * Passes optional `seedReply` when the highlighted row is a hidden reply. A
 * signed-in load that reaches ready with a root marks that root's
 * notifications read once (`markNotificationsReadForMessage`); a signed-out
 * visitor does not. No OnboardingGate, top-level composer, or envelope.
 *
 * @param props - Dynamic route `id`.
 * @returns Loading, missing, error, unsigned cards, or the signed-in thread.
 */
export function PublicMessageLoader({ id }: { id: string }): ReactElement {
  const { t, locale } = useTranslations();
  const { fiat } = useFiatPreference();
  const { ready } = useHydrateSession();
  // A login whose wallet is still opening counts as signed out here: no
  // signed-in fetch and no notification marked read until it is open.
  const session = useActiveSession();
  const account = useAuthStore((state) => state.account);
  // Re-render when the URL changes. The Log in href reads the raw location,
  // which is the form the view stack records, so the login can step back here.
  usePathname();
  useSearchParams();
  const [status, setStatus] = useState<'loading' | 'missing' | 'error' | 'ready'>(() =>
    MESSAGE_ID_RE.test(id) ? 'loading' : 'missing',
  );
  const [root, setRoot] = useState<ForumMessage | null>(null);
  const [replies, setReplies] = useState<ForumMessage[]>([]);
  const [hearts, setHearts] = useState<HeartSender[]>([]);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const rateDay = useSpotRate(MESSAGE_ID_RE.test(id));
  const markedRootStampRef = useRef<string | null>(null);

  useEffect(() => {
    setHearts([]);
    if (!MESSAGE_ID_RE.test(id)) {
      setStatus('missing');
      setRoot(null);
      setReplies([]);
      setHearts([]);
      setHighlightId(null);
      return;
    }

    if (!ready) {
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setRoot(null);
    setReplies([]);
    setHearts([]);
    setHighlightId(null);

    const sessionToken = session;
    const authed = sessionToken !== null;
    const loadNote = authed
      ? (noteId: string) => fetchForumMessage(sessionToken, noteId)
      : fetchPublicMessage;
    const loadReplies = authed
      ? (rootId: string) => fetchReplies(sessionToken, rootId)
      : fetchPublicReplies;

    void (async () => {
      try {
        const next = await loadNote(id);
        if (cancelled) {
          return;
        }
        if (next === null) {
          setStatus('missing');
          return;
        }
        let rootNote = next;
        if (next.parentId !== undefined && next.parentId !== '') {
          const parent = await loadNote(next.parentId);
          if (cancelled) {
            return;
          }
          if (parent === null) {
            setStatus('missing');
            return;
          }
          rootNote = parent;
        }
        const nextReplies = await loadReplies(rootNote.id);
        if (cancelled) {
          return;
        }
        const highlight = next.parentId !== undefined && next.parentId !== '' ? id : null;
        const replies =
          highlight !== null &&
          next.deletedAt !== undefined &&
          !nextReplies.some((row) => row.id === next.id)
            ? [...nextReplies, next]
            : nextReplies;
        setRoot(rootNote);
        setReplies(replies);
        setHearts(nextReplies.hearts ?? []);
        setHighlightId(highlight);
        setStatus('ready');
        if (authed) {
          const stamp = `${sessionToken}:${id}:${rootNote.id}`;
          if (markedRootStampRef.current !== stamp) {
            markedRootStampRef.current = stamp;
            void markNotificationsReadForMessage(sessionToken, rootNote.id).catch(() => undefined);
          }
        }
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, attempt, ready, session]);

  if (status === 'missing') {
    return <p className="text-center text-sm text-app-muted">{t('view.missing')}</p>;
  }

  if (status === 'error') {
    return (
      <div className="flex flex-col items-center gap-4">
        <p role="alert" className="text-center text-sm text-app-danger">
          {t('view.error')}
        </p>
        <Button
          type="button"
          onClick={() => {
            setAttempt((n) => n + 1);
          }}
        >
          {t('view.retry')}
        </Button>
      </div>
    );
  }

  if (root === null) {
    return <p className="text-center text-sm text-app-muted">{t('forum.loading')}</p>;
  }

  const signedInThread = ready && session !== null && account !== null;
  const seedReply =
    highlightId !== null
      ? replies.find((row) => row.id === highlightId && row.deletedAt !== undefined)
      : undefined;
  const highlighted =
    highlightId !== null ? replies.find((reply) => reply.id === highlightId) : undefined;
  const hiddenNoticeSource =
    root.deletedAt !== undefined && root.deletedBy !== undefined
      ? root
      : highlighted !== undefined &&
          highlighted.deletedAt !== undefined &&
          highlighted.deletedBy !== undefined
        ? highlighted
        : null;

  return (
    <div className="flex w-full flex-col items-center gap-4">
      {hiddenNoticeSource !== null &&
      hiddenNoticeSource.deletedAt !== undefined &&
      hiddenNoticeSource.deletedBy !== undefined ? (
        <p role="status" className="text-center text-sm text-app-muted">
          {t('forum.hiddenNotice', {
            name: hiddenNoticeSource.deletedBy.name ?? t('moderate.unnamed'),
            time: formatForumTime(hiddenNoticeSource.deletedAt, locale),
          })}
        </p>
      ) : null}
      {signedInThread ? (
        <PublicMessageThread
          root={root}
          highlightId={highlightId}
          {...(seedReply !== undefined ? { seedReply } : {})}
          onRootDeleted={() => {
            setStatus('missing');
            setRoot(null);
            setReplies([]);
            setHearts([]);
          }}
        />
      ) : (
        <>
          <PublicThreadCard
            note={root}
            highlight={false}
            indent={false}
            rateDay={rateDay}
            fiat={fiat}
            knownNotes={[root, ...replies]}
            cardIndex={0}
          />
          {replies.map((reply, replyIndex) => (
            <PublicThreadCard
              key={reply.id}
              note={reply}
              highlight={highlightId === reply.id}
              indent
              rateDay={rateDay}
              fiat={fiat}
              knownNotes={[root, ...replies]}
              cardIndex={replyIndex + 1}
            />
          ))}
          <ReplyHeartSenders
            hearts={hearts}
            rateDay={rateDay}
            fiat={defaultFiatForLocale(locale)}
          />
        </>
      )}
      {ready ? (
        account === null ? (
          <Link
            href={loginHref(`${window.location.pathname}${window.location.search}`)}
            className="text-sm font-medium text-app-fg underline underline-offset-2"
          >
            {t('login.submit')}
          </Link>
        ) : null
      ) : (
        <p className="text-center text-sm text-app-muted">{t('forum.loading')}</p>
      )}
    </div>
  );
}
