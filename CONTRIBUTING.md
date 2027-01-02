# Contributing to 21.gifts app

[REVIEW.md](REVIEW.md) is binding for every change and for every review of a change. Read it and this file at the base revision of the pull request. A pull request that changes either file does not replace that base text for the rest of its diff. The review does not change files.

[docs/fiat-amounts.md](docs/fiat-amounts.md) is binding for every amount. A committed amount keeps the fiat figures fixed when it was created. A typed amount stays that exact figure. It is never derived again from sats, from the current spot, or from a daily close. A till charge stores the figure the operator typed. The shop and the payer both show that figure. Typing 12.00 shows 12.00 on both sides, never 12.01 or 11.99.

This repository carries only frontend-specific code and docs. Protocol-level
documentation (concept, architecture, decisions) lives in
[`21gifts/api`](https://github.com/21gifts/api) —
[`CONCEPT.md`](https://github.com/21gifts/api/blob/develop/CONCEPT.md).

## Hard rule: every event reaches the user in under one second, event-based

This rule binds every change in this repository. Nothing is exempt from it without the decision that point 7 describes.

1. **Instant experience.** The user never waits for news. A new transaction, a changed status, a balance, a message,
   an approval: anything that alters what the user sees appears in the open app within one second of the moment our
   systems are able to know of it.
2. **Events from end to end.** Every link of the chain pushes. The source announces the event (a subscription, a
   stream, a webhook, a database notification), the service forwards it immediately, and the app takes it from a
   connection it keeps open (server-sent events or a WebSocket, for example) and displays it.
3. **No timer as the path.** Real events, such as a new transaction or a status change, must not arrive in the system
   or at the user through a cron job, a timer or a polling loop. Checking once a minute does not meet the rule, and
   checking more often does not either where the source can send an event.
4. **Reload compares for real.** The user may request the current state whenever they want. A reload starts a fresh
   comparison with the source immediately instead of merely returning the last stored state, and the app shows that
   the comparison is in progress until its result has arrived.
5. **Reconnect and catch up.** When the open connection breaks, it is re-established without any action of the user,
   and everything missed in between is delivered immediately.
6. **Periodic comparison only as a safety net.** A periodic comparison is allowed solely as an extra that detects lost
   events. It is no substitute for the event path, no user may depend on it, and each event it detects is logged as a
   defect of the event path.
7. **No silent exception for a source without events.** If a source provably provides no events, the pull request
   states the source, the evidence and the fastest way that remains, and the owner decides before the merge.
8. **Violations are defects, old and new.** Code that already breaks this rule is a defect awaiting repair and
   justifies nothing. A path that is added or changed and breaks the rule is a blocking defect in every review.

**What this means in this repository.** This repository is the web app. It does not meet the rule everywhere today, and
each place where it does not is a defect under point 8; the handbook marks the main ones with a **Defect** line.

- **The 21.gifts API.** It offers the app two event streams so far, for the payments of the public Fond
  (`GET /fond/payments/events`) and for the payment shown at a pay link (`GET /lnurlp/events/:username`), both
  server-sent events; beyond that it only holds some payment and message requests open.
  The app therefore reads new posts, messages, loan states and other changes by timer, or only once when a screen
  opens. That is a defect. The API must push these events to the app through a connection that stays open, as points 2
  and 5 demand. The kind of connection for them is not decided yet. An event that is missing has to be added in
  [`21gifts/api`](https://github.com/21gifts/api); neither a timer in the app nor a stream from another service is a
  substitute.
- **Held requests.** A request the API holds open counts as an event path only when the event itself releases it. A
  loop behind it that re-reads a store at an interval is polling in the sense of point 3. The API's held requests work
  that way today, so they are a defect too.
- **The in-app wallet.** Its SDK reports syncs, received payments and deposits to the app in the browser, and the
  balance and the payment list follow these reports today. Some waits still read the balance by timer, for example in
  the pay sheet when the balance is too low. That is a defect: they must act on the reports. The `synced` report is no
  pure event either: the SDK also syncs by a timer of its own, about once a minute. What only such a sync finds arrives
  by timer, and that is a defect too.
- **Reload.** Pulling down the forum does not meet point 4 today: it reads the list the API has stored and shows no
  visible progress. That is a defect.
- **Other rules stay in force.** A new external origin needs its entry in the policy
  ([Content-Security-Policy](#content-security-policy)), and pages and route handlers keep their bound
  ([Heavy test runs and response times](#heavy-test-runs-and-response-times)).

## Quick start

```bash
git clone https://github.com/21gifts/app.git
cd app
npm install
npm run dev    # → http://localhost:3000
```

## Prerequisites

| Tool    | Version                | Purpose                       |
| ------- | ---------------------- | ----------------------------- |
| Node.js | ≥ 22                   | Runtime for all tooling       |
| npm     | ≥ 10 (ships with Node) | Package manager (npm ci / CI) |

## Scripts

| Script                         | Purpose                                                                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                  | Dev server with hot reload on :3000                                                                                                           |
| `npm run build`                | Production build (standalone output)                                                                                                          |
| `npm run start`                | Serve the production build on :3000                                                                                                           |
| `npm run typecheck`            | `tsc --noEmit`                                                                                                                                |
| `npm run lint`                 | `next lint` + Prettier check + `scripts/check-scrollports.mjs` + `scripts/check-one-back.mjs`                                                 |
| `npm run lint:fix`             | Auto-fix lint findings + Prettier write                                                                                                       |
| `npm run format`               | Prettier write                                                                                                                                |
| `npm test`                     | Vitest unit tests, single run                                                                                                                 |
| `npm run test:watch`           | Vitest in watch mode                                                                                                                          |
| `npm run test:coverage`        | Vitest with the 100% coverage gate                                                                                                            |
| `npm run e2e`                  | Playwright all projects (behavior + four visual combos) against mock api (:3001) + standalone (:3000)                                         |
| `npm run e2e:behavior`         | Playwright chromium project only (behavioral specs; ignores `visual.spec.ts`)                                                                 |
| `npm run e2e:visual`           | Playwright `e2e/visual.spec.ts` (pass `--project=<combo>` to run one visual combo)                                                            |
| `npm run e2e:update-snapshots` | Rewrite Linux Chromium visual baselines                                                                                                       |
| `npm run e2e:environment`      | Playwright `e2e/shared/` against the running system named in `E2E_RUN_ENVIRONMENT` (see Live check)                                           |
| `npm run e2e:check`            | Fail if a screen lacks `page.goto`, a variant lacks its e2e needle, an endpoint lacks `request.<verb>`, or an export lacks `Function: <Name>` |
| `npm run handbook:images`      | Copy Playwright Linux visual baselines into `public/handbook-images/`                                                                         |
| `npm run screenshot:check`     | Fail on a missing or unexpected PNG, a variant with no shot in `e2e/visual.spec.ts`, or a baseline change the visual test does not need       |
| `npm run handbook:check`       | Fail if any screen, variant, export, or HTTP endpoint lacks a handbook section                                                                |

## Project structure

```
app/
├── src/
│   ├── middleware.ts            # /map redirects to /shops#map and keeps the query string; Content-Security-Policy with a per-request nonce on every other page
│   ├── instrumentation.ts       # Server/edge error reporting start (off without a DSN) + onRequestError
│   ├── instrumentation-client.ts # Browser error reporting + sampled tracing start (off without a DSN), onRouterTransitionStart
│   ├── app/
│   │   ├── layout.tsx           # Root layout: negotiated html lang, metadata, globals.css
│   │   ├── (marketing)/         # Dark landing `/`, `/about`, `/legal`, `/terms`, `/handbook`, `/handbook/{screens,functions,endpoints}`, `/stats`
│   │   ├── rules/
│   │   │   └── page.tsx         # GET /rules — public living-room rules
│   │   ├── setup/
│   │   │   ├── name/page.tsx    # GET /setup/name — first onboarding step
│   │   │   ├── username/page.tsx # GET /setup/username — unique @21.gifts handle
│   │   │   └── rules/page.tsx   # GET /setup/rules — agree to living-room rules
│   │   ├── me/
│   │   │   ├── route.ts         # GET /me same-origin proxy
│   │   │   ├── name/route.ts    # POST /me/name
│   │   │   ├── username/route.ts # POST /me/username
│   │   │   ├── location/route.ts # POST /me/location
│   │   │   ├── about/route.ts   # PUT /me/about
│   │   │   ├── about/photo/route.ts  # GET /me/about/photo same-origin proxy
│   │   │   ├── setup/skip/route.ts  # POST /me/setup/skip
│   │   │   ├── rules-agreement/route.ts  # POST /me/rules-agreement
│   │   │   ├── push-subscriptions/route.ts  # POST/DELETE /me/push-subscriptions
│   │   │   ├── forum-laws-dismissed/route.ts  # POST /me/forum-laws-dismissed
│   │   │   ├── wallet-intro-seen/route.ts  # POST /me/wallet-intro-seen (wallet tour seen)
│   │   │   ├── notification-level/route.ts  # POST /me/notification-level
│   │   │   ├── wallet-backup-seen/route.ts  # POST /me/wallet-backup-seen
│   │   │   ├── wallet/route.ts  # PUT /me/wallet (claim the in-app wallet key)
│   │   │   ├── wallet/report/route.ts  # POST /me/wallet/report (wallet data report)
│   │   │   ├── wallet/hearts/route.ts  # POST /me/wallet/hearts (heart payment lookup)
│   │   │   ├── wallet/counterparties/route.ts # POST /me/wallet/counterparties (counterparty lookup)
│   │   │   ├── events/route.ts  # POST /me/events (interaction log batch)
│   │   │   ├── recovery-share/route.ts  # PUT /me/recovery-share (the Social Recovery share 21.gifts keeps)
│   │   │   ├── held-shares/
│   │   │   │   ├── route.ts     # GET /me/held-shares (the boxes a holder keeps other members' shares in)
│   │   │   │   └── [id]/
│   │   │   │       ├── route.ts  # PUT/DELETE /me/held-shares/:id
│   │   │   │       └── owner/route.ts  # PUT /me/held-shares/:id/owner (the owner label of one box)
│   │   │   ├── previous-wallets/
│   │   │   │   ├── route.ts     # GET /me/previous-wallets (wallets a social recovery replaced)
│   │   │   │   └── [sparkPubkey]/route.ts  # DELETE /me/previous-wallets/:sparkPubkey
│   │   │   └── activity/route.ts  # GET /me/activity → api GET /me/activity
│   │   ├── push/
│   │   │   └── vapid-public/route.ts  # GET /push/vapid-public same-origin proxy
│   │   ├── lnurlpay/[pubkey]/
│   │   │   ├── route.ts         # POST in-app wallet address registration → api
│   │   │   ├── recover/route.ts # POST in-app wallet address lookup → api
│   │   │   ├── transfer/route.ts # POST in-app wallet address move to a recovered account's new wallet → api
│   │   │   └── metadata/route.ts # GET payer notes on received payments → api
│   │   ├── lnurlp/[username]/invoice/route.ts  # GET payment request for a verified in-app wallet → api, CORS *
│   │   ├── verify/[paymentHash]/route.ts       # GET payment settled check → api, CORS *
│   │   ├── contact/

│   │   │   ├── page.tsx         # GET /contact — signed-in in-app contact
│   │   │   └── submit/
│   │   │       └── route.ts     # POST /contact/submit → api POST /contact
│   │   ├── shops/
│   │   │   └── page.tsx         # GET /shops — signed-in shop listings (forum notes tagged #21GiftsShop)
│   │   ├── maps/
│   │   │   └── key/route.ts     # GET /maps/key — browser map key or null
│   │   ├── lnurl/
│   │   │   ├── pay-request/route.ts  # POST /lnurl/pay-request — outside address pay request
│   │   │   └── invoice/route.ts      # POST /lnurl/invoice — outside address invoice
│   │   ├── gifts/
│   │   │   ├── route.ts         # GET /gifts same-origin proxy
│   │   │   └── stats/
│   │   │       └── route.ts     # GET /gifts/stats same-origin proxy
│   │   ├── .well-known/
│   │   │   ├── nostr.json/route.ts  # GET/OPTIONS /.well-known/nostr.json NIP-05 CORS *
│   │   │   └── lnurlp/[username]/route.ts  # GET/OPTIONS /.well-known/lnurlp/:username LUD-16 CORS *
│   │   ├── messages/
│   │   │   ├── page.tsx         # GET /messages — signed-in PN inbox
│   │   │   ├── compose-target/route.ts  # GET /messages/compose-target platform fee note
│   │   │   └── [id]/
│   │   │       ├── page.tsx     # GET /messages/[id] — public forum note; per-note Open Graph
│   │   │       ├── invoice/route.ts  # POST /messages/:id/invoice payable-reply pay sheet
│   │   │       ├── photo/
│   │   │       │   ├── route.ts         # GET /messages/[id]/photo same-origin proxy
│   │   │       │   └── [file]/route.ts  # GET /messages/[id]/photo/{n}.jpg extra stills
│   │   │       └── [file]/route.ts      # GET /messages/[id]/video.mp4|.webm|.mov same-origin proxy
│   │   ├── public-messages/
│   │   │   └── [id]/route.ts    # GET /public-messages/:id → api GET /messages/:id
│   │   ├── translate/route.ts    # re-exports proxyTranslateAvailableGet / proxyTranslateNotePost (api GET /translate + POST /messages/:id/translate)
│   │   ├── conversations/
│   │   │   ├── route.ts         # GET/POST /conversations same-origin proxy
│   │   │   ├── moderator-group/route.ts  # GET /conversations/moderator-group
│   │   │   └── [id]/
│   │   │       ├── route.ts     # GET/POST /conversations/[id]
│   │   │       ├── invoice/route.ts  # POST /conversations/:id/invoice
│   │   │       ├── messages/[messageId]/photo/route.ts # GET conversation photo 0
│   │   │       ├── messages/[messageId]/photo/[file]/route.ts # GET extra stills 1–9
│   │   │       ├── read/route.ts # POST /conversations/[id]/read
│   │   │       └── messages/[messageId]/translate/route.ts # POST conversation translate
│   │   ├── forum/
│   │   │   ├── messages/
│   │   │   │   ├── route.ts     # GET/POST /forum/messages same-origin proxy
│   │   │   │   ├── places/route.ts  # GET /forum/messages/places
│   │   │   │   ├── shops/public/route.ts  # GET /forum/messages/shops/public (public shop list for the homepage)
│   │   │   │   └── [id]/replies/route.ts  # GET /forum/messages/[id]/replies
│   │   │   └── members/
│   │   │       └── [accountId]/
│   │   │           ├── route.ts  # GET /forum/members/:id → api GET /members/:id
│   │   │           └── activity/route.ts  # GET /forum/members/:id/activity → api GET /members/:id/activity
│   │   ├── trust/
│   │   │   ├── graph/route.ts              # GET /trust/graph → api GET /trust-chain
│   │   │   ├── proposals/route.ts          # GET /trust/proposals
│   │   │   ├── verify/route.ts             # POST /trust/verify
│   │   │   ├── propose-moderator/route.ts  # POST /trust/propose-moderator
│   │   │   ├── confirm-moderator/route.ts  # POST /trust/confirm-moderator
│   │   │   ├── reject-moderator/route.ts   # POST /trust/reject-moderator
│   │   │   └── appoint-moderator/route.ts  # POST /trust/appoint-moderator
│   │   ├── funding/
│   │   │   ├── apply/route.ts                    # POST /funding/apply
│   │   │   ├── withdraw/route.ts                 # POST /funding/withdraw (leave the grant)
│   │   │   ├── applications/route.ts             # GET /funding/applications
│   │   │   ├── applications/[accountId]/route.ts # GET /funding/applications/:id
│   │   │   ├── trial/route.ts                    # POST /funding/trial
│   │   │   ├── admit/route.ts                    # POST /funding/admit
│   │   │   └── reject/route.ts                   # POST /funding/reject
│   │   ├── fond/
│   │   │   ├── deposit-address/route.ts  # PUT /fond/deposit-address (the Fond wallet's on-chain deposit address)
│   │   │   └── payouts/
│   │   │       ├── route.ts              # GET /fond/payouts (today's open Fond rows)
│   │   │       └── [id]/invoice/route.ts # POST /fond/payouts/:id/invoice (Spark invoice or BOLT11)
│   │   ├── login/
│   │   │   └── page.tsx         # GET /login — login + signed-in form
│   │   ├── recover/
│   │   │   └── page.tsx         # GET /recover — signed-out Social Recovery: old 12 words or two share codes, new passkey, Transfer
│   │   ├── donate/
│   │   │   └── page.tsx         # GET /donate — Send help explainer, CTA to /welcome
│   │   ├── profile/
│   │   │   ├── page.tsx         # GET /profile — signed-in identity: photo, banner, About me, name, location, facts, share link
│   │   │   └── apply/page.tsx   # GET /profile/apply — redirect to /grants/apply
│   │   ├── grants/
│   │   │   ├── page.tsx         # GET /grants — grant status and the staff queue link
│   │   │   ├── apply/page.tsx   # GET /grants/apply — grant application walk
│   │   │   ├── applications/
│   │   │   │   ├── page.tsx     # GET /grants/applications — grant queue
│   │   │   │   └── [accountId]/page.tsx # GET /grants/applications/:id — principles, then truth
│   │   │   └── payments/
│   │   │       ├── amounts/page.tsx # GET /grants/payments/amounts — daily payout roster in USD
│   │   │       └── moderators/page.tsx # GET /grants/payments/moderators — moderator stipend roster
│   │   ├── loans/
│   │   │   └── repay/page.tsx   # GET /loans/repay — one repayment screen for every current loan
│   │   ├── wallet/
│   │   │   ├── page.tsx         # GET /wallet — home (balance, payments list while ready, Receive/Send), Send view with camera, Receive view
│   │   │   ├── payment/page.tsx # GET /wallet/payment?id= — one payment's details
│   │   │   └── phrase/page.tsx  # GET /wallet/phrase — add or show the recovery phrase
│   │   ├── security/
│   │   │   └── page.tsx         # GET /security — Account security: Protect my account, Help someone else, More options
│   │   ├── settings/
│   │   │   ├── page.tsx         # GET /settings — signed-in settings: Wallet, Display, Notifications, Account, About & legal
│   │   │   ├── social-recovery/page.tsx  # GET /settings/social-recovery — Secure my account (two share QRs, 21.gifts keeps the third)
│   │   │   ├── held-shares/page.tsx      # GET /settings/held-shares — shares kept for other members (encrypted boxes on the api)
│   │   │   └── previous-wallets/[sparkPubkey]/page.tsx  # GET /settings/previous-wallets/:key — Transfer remaining balance
│   │   ├── auth/passkey/replace/
│   │   │   ├── begin/route.ts   # POST /auth/passkey/replace/begin
│   │   │   └── finish/route.ts  # POST /auth/passkey/replace/finish
│   │   ├── auth/passkey/seed/
│   │   │   ├── begin/route.ts   # POST /auth/passkey/seed/begin
│   │   │   └── finish/route.ts  # POST /auth/passkey/seed/finish
│   │   ├── auth/passkey/recovery/
│   │   │   ├── begin/route.ts   # POST /auth/passkey/recovery/begin (old wallet's signed address lookup)
│   │   │   └── finish/route.ts  # POST /auth/passkey/recovery/finish (new passkey + new wallet key)
│   │   ├── members/
│   │   │   └── [accountId]/page.tsx  # GET /members/:id — signed-in member profile
│   │   ├── moderate/
│   │   │   ├── page.tsx              # GET /moderate — signed-in moderation hub
│   │   │   ├── hidden/page.tsx       # GET /moderate/hidden — hidden notes
│   │   │   ├── proposals/page.tsx    # GET /moderate/proposals — confirm/reject queue
│   │   │   ├── applications/page.tsx # GET /moderate/applications — redirect to /grants/applications
│   │   │   ├── applications/[accountId]/page.tsx # GET /moderate/applications/:id — redirect to /grants/applications/:id
│   │   │   ├── group/page.tsx        # GET /moderate/group — closed staff room
│   │   │   └── handbook/page.tsx     # GET /moderate/handbook — staff handbook
│   │   ├── trust-chain/
│   │   │   ├── page.tsx              # GET /trust-chain — signed-in Trust Chain
│   │   │   └── trust-chain-loader.tsx
│   │   ├── manifest.ts          # Web App Manifest (MetadataRoute.Manifest default export)
│   │   ├── view/

│   │   │   └── [viewKey]/page.tsx  # GET /view/:viewKey — public read-only profile
│   │   ├── view-key/
│   │   │   └── [viewKey]/
│   │   │       ├── route.ts  # GET /view-key/:viewKey → api GET /view/:viewKey
│   │   │       ├── activity/route.ts  # GET /view-key/:viewKey/activity → api GET /view/:viewKey/activity
│   │   │       └── about/photo/route.ts  # GET /view-key/:viewKey/about/photo → api GET /view/:viewKey/about/photo
│   │   ├── globals.css          # Tailwind entry — the only CSS file
│   │   ├── global-error.tsx     # Last-resort error boundary: reports the error, shows the Next.js error page
│   │   ├── monitoring/
│   │   │   ├── route.ts         # POST /monitoring — same-origin error and transaction tunnel (404 without a DSN)
│   │   │   └── csp/route.ts     # POST /monitoring/csp — Content-Security-Policy reports → Sentry security endpoint (404 without a DSN)
│   │   ├── fx/
│   │   │   └── spot/route.ts    # GET /fx/spot — current spot rate
│   │   └── healthz/
│   │       └── route.ts         # GET /healthz — container liveness probe, running version and commit
│   ├── components/
│   │   ├── HandbookCopyLink.tsx # Copy absolute #id URL beside handbook headings
│   │   ├── HandbookIntro.tsx    # Localized handbook title/intro/nav chrome
│   │   ├── LanguageSwitcher.tsx # Cookie locale override + refresh
│   │   ├── LanguagePreferenceSwitcher.tsx # Settings locale SegmentedControl (endonyms)
│   │   ├── NumberFormatSwitcher.tsx # Cookie numberFormat override (ch/us/de)
│   │   ├── FiatPicker.tsx       # CHF|EUR|USD|PHP control (settings; unsigned stats/day)
│   │   ├── FiatPreferenceSwitcher.tsx # Settings cookie fiat override (CHF|EUR|USD|PHP)
│   │   ├── LocaleProvider.tsx   # Client catalog + useTranslations
│   │   ├── NumberFormatProvider.tsx # Client number-format context + cookie write
│   │   ├── FiatPreferenceProvider.tsx # Client preferred-fiat context + cookie write
│   │   ├── NoteTranslate.tsx    # Icon-only Translate control (Languages; footer row, else under the body)
│   │   ├── TranslatableNoteBody.tsx # Exclusive original XOR translated note body
│   │   ├── LinkedText.tsx       # Autolink http(s) in note bodies; internal Link, external warning
│   │   ├── ExternalLinkWarning.tsx # Confirm overlay before leaving 21.gifts
│   │   ├── ShopStickerOverlay.tsx # Member-profile shop sticker preview, second language, PDF/PNG/JPG/SVG download
│   │   ├── AccountActivityChart.tsx # Compact Given/Received SVG from account activity series
│   │   ├── AboutMeSection.tsx   # About me heading + text or empty prompt; owner edit + copy-link
│   │   ├── ProfileScreen.tsx    # Signed-in profile card (identity only: pictures + totals + About me + name/location + public facts)
│   │   ├── LoginCard.tsx        # /login card: Log in with the quiet Recover account via Social Recovery link, account question, unknown passkey, name form, errors
│   │   ├── WalletLoginCard.tsx  # LoginCard shown in place while a signed-in screen's wallet is not open in this tab
│   │   ├── LoginBlockedNotice.tsx # Login card / profile claim / /recover body when the api refuses a session (logins closed, new version + Reload; no Reload on /recover)
│   │   ├── WalletScreen.tsx     # Wires useWallet + useWalletPhrase + useWalletSend into WalletScreenView (balance, payments list while ready, Receive/Send)
│   │   ├── SettingsScreen.tsx   # Signed-in /settings (Wallet: address, default amount, heart amount, Log in at DFX while the wallet is ready; Display; Notifications; Account; About & legal)
│   │   ├── SecurityScreen.tsx   # Signed-in /security (Protect my account, Help someone else, More options: recovery phrase, previous wallets)
│   │   ├── PreviousWalletsRow.tsx # /security previous wallets: replaced date, explorer balance (information only), Transfer remaining balance
│   │   ├── SocialRecoveryScreen.tsx # /settings/social-recovery intro, person 1 and 2 share QRs, save, done
│   │   ├── HeldSharesScreen.tsx # /settings/held-shares unlock, list, Keep a share camera, share QR, delete confirms
│   │   ├── SocialRecoveryPromptOverlay.tsx # /welcome grant dialog: Social Recovery for your grant → Secure my account
│   │   ├── RecoverScreen.tsx    # /recover views: start, scan/type, opening, blocked, refused, found, Transfer, done (Secure my account, Not now and its warning)
│   │   ├── OldWordsInput.tsx    # Old 12 words from two scanned share codes or typed (/recover, previous wallet page)
│   │   ├── RemainingBalanceScreen.tsx # /settings/previous-wallets/:key open, balance, Transfer, remove after a synced 0
│   │   ├── BusyLine.tsx         # role=status line with a spinner (recovery, setup, remaining balance)
│   │   ├── MenuAccountHeader.tsx # Menu top card: photo, name, @username (profile link), balance link, payable loan row
│   │   ├── HeaderBalance.tsx    # Signed-in header balance (₿ over fiat, link to /wallet, green bump on arrival)
│   │   ├── ReceivedNotice.tsx   # In-app banner for a payment received while the app is open
│   │   ├── WalletTour.tsx       # One-time wallet spotlight tour on /welcome (walletIntroSeen)
│   │   ├── MoveFundsSheet.tsx   # Move Bitcoin from another wallet: intro, address, waiting, arrived
│   │   ├── MoveFundsLink.tsx    # Root ?move=1 listener (kept through sign-in)
│   │   ├── WalletScreenView.tsx # Wallet home, Send and Receive views, and the visible one-step Back
│   │   ├── WalletFooterActions.tsx # Receive / Send footer buttons shared by /wallet and /welcome
│   │   ├── WalletPanelView.tsx  # Open Receive or Send view as the page body (/wallet and over /welcome)
│   │   ├── WalletReceive.tsx    # Receive view: address QR, 21.gifts address, Copy, Set an amount, Move Bitcoin from another wallet (hadExternalWallet)
│   │   ├── WalletPaymentDetails.tsx # /wallet/payment one payment: amount, status, counterparty, summary, technical details
│   │   ├── WalletBalance.tsx    # /wallet large balance (connecting / ready with ₿/fiat tap / error or setup note)
│   │   ├── WalletHistory.tsx    # /wallet payments card (newest first, paged on scroll)
│   │   ├── WalletSetupNote.tsx  # Inline wallet setup note on money screens (Try again)
│   │   ├── WalletSync.tsx       # Root-mounted wallet phrase and background setup listeners + wallet data report triggers (renders nothing)
│   │   ├── FondPayoutSync.tsx   # Root-mounted automatic Fond payout loop while the Fond wallet is ready (renders nothing)
│   │   ├── FondDepositSync.tsx  # Root-mounted Fond deposit address registration and bounded deposit claims (renders nothing)
│   │   ├── FondDeposit.tsx      # Public Fond page deposit block: Send from your wallet (signed in), Lightning / On-chain selector, address, QR, Copy
│   │   ├── SendFromWalletButton.tsx # Send from your wallet beside an address that can receive (Fond page, someone else's member profile): link to /wallet?send=<username> for a signed-in member with a ready wallet (not the receiver itself)
│   │   ├── InteractionLog.tsx   # Root-mounted interaction log: screen views, flush timer (renders nothing)
│   │   ├── WalletPay.tsx        # In-app wallet pay slot of the pay sheet (the only way to pay)
│   │   ├── PaySheet.tsx         # Bottom sheet for the last tap of every in-app wallet payment (title, amount, pay slot, success step)
│   │   ├── OpenReceive.tsx      # Add Bitcoin of the pay slot: opens Receive (forum home panel or /wallet?receive=1)
│   │   ├── WalletSend.tsx       # Wallet Send view (full-size camera, Paste, Enter manually, amount, confirm, sent)
│   │   ├── QrScanner.tsx        # Live camera QR reader (BarcodeDetector, else jsqr) filling the Send, share, and recovery camera areas
│   │   ├── TrustChainDiagram.tsx # SVG Trust Chain graph (click hop, drag, stacked neighbors)
│   │   ├── TrustChainScreen.tsx  # Signed-in /trust-chain body
│   │   ├── ModerateScreen.tsx    # Signed-in /moderate hub (Hidden notes + Open proposals + moderator staff room + Handbook)
│   │   ├── GrantsScreen.tsx      # Signed-in /grants (grant card + staff queue link)
│   │   ├── HiddenNotesScreen.tsx # Signed-in /moderate/hidden list
│   │   ├── ProposalsScreen.tsx   # Signed-in /moderate/proposals confirm/reject queue
│   │   ├── FundingApplicationsScreen.tsx # Signed-in /grants/applications grant queue
│   │   ├── FundingApplicationDetailScreen.tsx # Signed-in /grants/applications/:id principles, then truth
│   │   ├── FundingStatusCard.tsx # Grant status on /grants
│   │   ├── FundingWithdrawControl.tsx # Withdraw my application / Leave the grant under that status, with its confirm
│   │   ├── ModeratorGroupScreen.tsx # Signed-in /moderate/group closed staff room
│   │   ├── ModerateHandbookScreen.tsx # Signed-in /moderate/handbook staff chapters
│   │   ├── MemberTrustActions.tsx # Staff verify / propose / confirm / appoint on a member card
│   │   ├── LocationForm.tsx     # Profile free-text location row (pencil / clear)
│   │   ├── PushToggle.tsx       # All/Active/Mentions pill plus optional This-device On/Off pill
│   │   ├── InAppBrowserView.tsx # Shared in-app escape card (Open in browser + Copy link)
│   │   ├── ViewProfileClaim.tsx # Public view Activate banner or in-app escape under the card
│   │   ├── ViewProfileLoader.tsx # Public view fetch states + GET /view-key/:viewKey/activity
│   │   ├── ViewProfileScreen.tsx # Public read-only profile card (chart + About me + name/location/21.gifts address, copy-link)
│   │   ├── MemberProfileLoader.tsx # Signed-in member fetch states + GET /forum/members/:id/activity
│   │   ├── MemberProfileScreen.tsx # Member identity card + About me + location + 21.gifts address (Send from your wallet, QR, Shop sticker) + activity feeds
│   │   ├── UsernameSetup.tsx    # Onboarding unique @21.gifts username (no Skip)
│   │   ├── UsernameForm.tsx     # Username field + Continue (setup + overlay)
│   │   ├── RequirementsOverlay.tsx # Add name or username, agree to rules, or explain the missing wallet before retrying a post
│   │   ├── StatsDashboard.tsx   # Gift KPI cards and SVG diagrams
│   │   ├── GiftDayTable.tsx     # Per-day gift rows
│   │   ├── ForumBoard.tsx       # Public forum list + dismissible laws hint + Active/All/Most popular + Send-a-post/Ask-for-money pill + Post messenger + payable-reply pay sheet + expand/replies + copy-link + author profile links
│   │   ├── Collapse.tsx         # Folds content in and out (height + opacity), inert while folding
│   │   ├── AutoHeight.tsx       # Glides its height when the content's height changes
│   │   ├── Swap.tsx             # Fades one view out, then the next in, while the height glides
│   │   ├── MentionTextarea.tsx  # Forum composer @ suggestions (post, reply, ask text)
│   │   ├── ForumAskWizard.tsx   # Ask-for-money steps amount → photos → text → preview Post
│   │   ├── ForumGoalBar.tsx     # Top-level ask progress (Ask ₿ + fiat, orange/green overflow)
│   │   ├── ForumPhotoGallery.tsx # Horizontal snap row (data-scroll-x, 88% peek, chip, dots)
│   │   ├── ForumLoader.tsx      # Fetch/post/photo/video/feed-mode/pay/laws-dismiss/expand-replies/Ask-wizard/requirements-overlay state for /welcome and /shops
│   │   ├── ShopsScreen.tsx      # Signed-in /shops body (heading, Post/Map/Table pill, Card surface false)
│   │   ├── ShopsViewSwitch.tsx  # Post / Map / Table pill on /shops
│   │   ├── ShopsCountryFilter.tsx # Country chip in the top bar, right of the wordmark (All countries + countries with shops)
│   │   ├── ShopTable.tsx        # Shop name, place, and operator table
│   │   ├── PlaceField.tsx       # Place pin on the forum composer; shop place-and-address dialog
│   │   ├── ShopAddressFields.tsx # Five localized shop-address fields
│   │   ├── PlacePinChip.tsx     # Confirmed composer place with remove control
│   │   ├── PlacesMapScreen.tsx  # Place list embedded on the shops map tab
│   │   ├── HandbookImageViewer.tsx # handbook chapter/screen/variant gallery (viewport/theme switches)
│   │   ├── InboxLoader.tsx      # fetch/open/`?c=`/photo pick/post/fetch/revoke/open-thread showAttach state for `/messages` inbox
│   │   ├── InboxScreen.tsx      # signed-in conversation list + thread composer
│   │   ├── PublicMessageLoader.tsx # public forum note on `/messages/[id]`; signed-in uses PublicMessageThread, unsigned remains read-only
│   │   ├── PublicMessageThread.tsx # signed-in permalink ForumBoard (composerHidden, auto-expand, copy/Gift-on-payable-reply/reply/delete)
│   │   ├── RulesDocument.tsx    # Living-room rules body from catalog keys
│   │   ├── RulesSetup.tsx       # Onboarding agree control for /setup/rules
│   │   ├── ContactScreen.tsx    # In-app contact heading + composer
│   │   ├── ContactLoader.tsx    # Post + requirements-overlay state for /contact
│   │   ├── AppShell.tsx         # fill/flow page shell driven by --app-height
│   │   ├── AppHeightSync.tsx    # Client mount that syncs --app-height after hydration
│   │   ├── ScrollSurfaceGuard.tsx # Clips every scrollport except the active one
│   │   └── ui/
│   │       ├── Button.tsx       # Shared button primitive
│   │       ├── ButtonLink.tsx   # Shared pill link
│   │       ├── Card.tsx         # Shared card chrome
│   │       ├── Field.tsx        # Shared labeled field
│   │       ├── IconButton.tsx   # Shared icon button
│   │       ├── PageChrome.tsx   # Flow-mode wrapper around AppShell
│   │       ├── SegmentedControl.tsx # Mutually exclusive option group
│   │       ├── Scrollport.tsx   # The one layout scrollport
│   │       ├── Wordmark.tsx     # Text wordmark 21.gifts
│   │       └── index.ts         # Barrel export for ui primitives
│   ├── hooks/
│   │   ├── useAccountTotals.ts  # Profile given/received totals
│   │   ├── useHydrateSession.ts # Restore or hold back a stored session until its wallet is open
│   │   ├── useSpotRate.ts       # Current BTC price for live fiat amounts
│   │   ├── useFondSpotRate.ts   # The same price for the public Fond page, from its event connection, by no timer
│   │   ├── usePasskeyLogin.ts   # Register / authenticate / claim
│   │   ├── useUnreadCount.ts    # Menu badge unread
│   │   ├── useWallet.ts         # /wallet balance status, receive availability, and retry
│   │   ├── useActiveSession.ts  # Session token public pages may act with (null while a login's wallet is opening)
│   │   ├── useWalletOpen.ts     # Whether the account's wallet phrase is open in this tab
│   │   ├── useHeartContext.ts   # Gift payment hashes resolved to the heart's forum post
│   │   ├── usePaymentCounterparty.ts # Counterparty lookup for a payment
│   │   ├── useWalletHistory.ts  # /wallet payment pages, reloaded on every wallet sync
│   │   ├── useWalletSetup.ts    # Inline setup-failure state, screenshot pins, and retry
│   │   ├── useWalletPay.ts      # In-app pay path of one invoice (prepare, confirm, send, 60 s wait)
│   │   ├── useWalletPhrase.ts   # In-tab PRF recovery phrase
│   │   ├── useSocialRecoverySetup.ts # Secure my account steps: check the open wallet, split, show two QRs, save 21.gifts' share
│   │   ├── useHeldShares.ts     # Shares kept for others: list, scan and keep, show, delete
│   │   ├── usePreviousWallets.ts # GET /me/previous-wallets for the settings row (only with a verified wallet) and its retry
│   │   ├── useRecoveryFlow.ts   # /recover view from the recovery store + its actions and screenshot pins
│   │   ├── useRemainingBalance.ts # Previous wallet page steps: open, balance, Transfer, remove
│   │   ├── useWalletSend.ts     # Wallet send flow steps
│   │   ├── useWalletPanel.ts    # Receive / Send view over a page, its Back steps, scroll restore (/wallet, /welcome)
│   │   ├── useSendLink.ts       # /wallet?send=<username>: open Send with that member's address already read (Fond page, member profiles)
│   │   ├── useWalletPayment.ts  # One payment by id for /wallet/payment, re-read after each sync
│   │   ├── useIncomingPayment.ts # The payment that arrived last while the app is open, for a hold time
│   │   └── useCopied.ts         # Clipboard copy with a two-second Copied state
│   ├── lib/
│   │   ├── config.ts            # Typed NEXT_PUBLIC_* accessors (required ones throw on missing; optional ones return null)
│   │   ├── csp.ts               # Content-Security-Policy: sources, nonce, mode, header name
│   │   ├── sentry.ts            # Error reporting + browser tracing: init options, privacy scrubber, traceWallet, tunnel forwarder, CSP report forwarder
│   │   ├── countries.ts         # ISO country codes + localized country option labels
│   │   ├── locale.ts            # Supported locales + Accept-Language negotiation
│   │   ├── number-format.ts         # ch/us/de grouping + formatGroupedNumber
│   │   ├── amount-unit.ts       # saveAmountUnit: the one ordered save of account.amountUnit
│   │   ├── request-locale.ts    # Cookie/Accept-Language for the current request
│   │   ├── request-number-format.ts # Cookie numberFormat for the current request
│   │   ├── request-fiat.ts      # Cookie fiat for the current request
│   │   ├── messages.ts          # en/de/es/fil catalogs
│   │   ├── mention-caret.ts     # Active @ token under the forum composer caret
│   │   ├── mention-search.ts    # GET /forum/mentions username suggestions
│   │   ├── onboarding.ts        # nextOnboardingPath from account.setup + UI helpers
│   │   ├── prf-mnemonic.ts      # WebAuthn PRF → BIP-39 English 12 words
│   │   ├── tab-phrase.ts        # In-tab recovery phrase RAM + SESSION_PHRASE_EVENT (never localStorage)
│   │   ├── slip39.ts            # SLIP-39 split and combine on WebCrypto (2-of-3 shares of the 12 words' 16 bytes)
│   │   ├── slip39-wordlist.ts   # SLIP-39 word list (1024 words, pinned SHA-256)
│   │   ├── recovery-share-code.ts # Share QR payload `21gifts-share:v1:…`, split of the 12 words and rebuild from two codes
│   │   ├── held-share-box.ts    # Box key from the holder's 12 words (HKDF, AES-GCM), seal and open one share box (WebCrypto)
│   │   ├── held-shares.ts       # Shares kept for others as api boxes: load, keep with the owner label, label older boxes in the background, re-lock after the holder's own recovery
│   │   ├── recovery-lookup.ts   # Signed address lookup and recovery message of a social recovery
│   │   ├── recovery-flow.ts     # Signed-out recovery: open the old wallet, begin, new passkey, Transfer (words in memory only)
│   │   ├── remaining-balance.ts # Open a previous wallet from its words and move its rest to the member's wallet
│   │   ├── interaction-log.ts   # Signed-in interaction events: queue, cleaned props, POST /me/events batches
│   │   ├── move-funds.ts        # Tab-scoped move-funds request (source receive | link) + MOVE_FUNDS_EVENT
│   │   ├── dfx-login.ts         # Log in at DFX: fetch and check DFX's sign-in text, sign it with the wallet, POST /v1/auth, Buy URL with the session
│   │   ├── wallet/              # In-app Bitcoin wallet (SDK load, connect, phrase remember/unlock, pay, parse)
│   │   │   ├── wallet-open.ts   # Login-to-open gate, hydration lock, and post-login wallet opening
│   │   │   ├── wallet-sdk.ts    # Dynamic Breez SDK load + narrow WalletSdk surface
│   │   │   ├── wallet-service.ts # connect / refresh / disconnect + phrase-event listener + register / list / prepare / send / parse
│   │   │   ├── wallet-setup.ts  # Background one-time setup: connect → claim → register → refresh, retried
│   │   │   ├── wallet-phrase.ts # rememberPhraseFromPrf, unlockWalletPhrase, canUnlockWallet
│   │   │   ├── payment-display.ts # Payment title, message, and screen link for the list and /wallet/payment
│   │   │   ├── payment-fixtures.ts # Synthetic SDK payments for the history-rows pin (invariants unit-tested)
│   │   │   ├── heart-context.ts # fetchHeartPosts: gift payment hashes → POST /me/wallet/hearts
│   │   │   ├── payment-counterparty.ts # fetchPaymentCounterparties: payments → POST /me/wallet/counterparties
│   │   │   ├── wallet-report.ts # reportWallet: balance + unacknowledged payments → POST /me/wallet/report
│   │   │   ├── fond-payouts.ts  # runFondPayoutTick: list → invoice → pay sparkInvoice (bolt11 without one or when refused) once
│   │   │   ├── fond-deposits.ts # registerFondDepositAddress outcome; claimFondDeposits under a bounded fee
│   │   │   ├── invoice-pay.ts   # payInvoiceSparkFirst: Spark invoice first, its Lightning request when the wallet refuses it
│   │   │   ├── payment-failure.ts # reportPaymentFailure: payment_failed event + `Payment failed` error report
│   │   │   ├── error-cause.ts   # errorCause, CAUSE_KINDS: name, code, and cause kind of a wallet that did not open
│   │   │   └── lnurl-relay.ts   # lnurlRelayTarget: outside address or LNURL goes through the api
│   │   ├── gifts-address.ts     # Public username@21.gifts display handle
│   │   ├── bitcoin-address.ts   # isMainnetBitcoinAddress shape check before an address is shown or encoded
│   │   ├── shop-sticker.ts      # Shop-sticker SVG/PDF/PNG/JPG from the member pay QR; ?lang=Kikamba (no PDF library)
│   │   ├── shop-sticker-artwork.ts # Generated fixed sticker artwork (outlined paths); do not edit by hand
│   │   ├── missing-requirements.ts # MissingRequirementsError + 409 body parse
│   │   ├── rules-chapters.ts    # Ordered living-room rules chapter ids
│   │   ├── translate.ts         # Lookup + `{name}` interpolation (throws if missing)
│   │   ├── note-language.ts     # Small deterministic forum-note language detector
│   │   ├── note-translate.ts    # Browser translation availability cache + POST helper
│   │   ├── note-links.ts        # splitNoteLinks + isInternalAppUrl for note bodies
│   │   ├── payment-link.ts      # Generic lightning: link + smartphone detection (public pay link, move-funds)
│   │   ├── open-crypto-pay.ts   # OpenCryptoPay version 2 reader: pay request, error body, Lightning invoice, wallet details, Spark proof, status (no page, no shop)
│   │   ├── bolt11.ts            # Expiry and description hash of a mainnet BOLT11, and SHA-256 as hex
│   │   ├── spark-address.ts     # Whether a text is a plain Spark mainnet address (no invoice in it)
│   │   ├── project-donate.ts    # Donation address: platform account username @ app host
│   │   ├── utc-day.ts           # UTC YYYY-MM-DD calendar check
│   │   ├── visual-pin.ts        # The one ?visual= screenshot pin reader (Playwright builds only)
│   │   ├── account-activity.ts  # Align given/received series for the profile chart
│   │   ├── forum-time.ts        # local display timestamps for forum rows
│   │   ├── forum-feed.ts        # Client-side Active/All/Most popular forum filter and unpaid new-count
│   │   ├── forum-goal.ts        # parseForumAskAmount, forumAskPercent, and forumAskFunded (funded as the api recorded it) for top-level Asks
│   │   ├── forum-shop.ts        # API-matching shop validation rules, error mapping, and #21GiftsShop token helpers (isShopNote, stripShopHashtag, ensureShopHashtag)
│   │   ├── shop-country.ts      # /shops ?country= read and the country list with shop counts
│   │   ├── forum-unpaid-seen.ts # Last No gifts yet visit stamp in localStorage
│   │   ├── forum-photo.ts       # Client resize/JPEG encode for forum photos
│   │   ├── forum-video.ts       # Client size/MIME check + poster capture for forum videos
│   │   ├── handbook-topics.ts   # handbook image topic catalog + combo URLs
│   │   ├── screen-variant-catalog.json # screen-variant ids/labels/visual stems
│   │   ├── trust-chain.ts       # mergeTrustChain + layoutTrustChain (stack, no invented edges)
│   │   ├── app-height.ts        # --app-height bootstrap IIFE (server-safe; no hooks)
│   │   ├── scroll-surface.ts    # Which scrollport is active, and clipping of the rest
│   │   ├── motion.ts            # Shared motion time windows, settle event, and transition-end wait
│   │   └── push.ts              # Web Push subscribe helpers (VAPID bytes, SW register, enable/disable)
│   ├── stores/                  # zustand stores
│   │   ├── auth-store.ts        # Session, account, and the held-back session
│   │   ├── wallet-store.ts      # In-app wallet status, balance, and identity key
│   │   ├── ocp-payment-store.ts # Shop payments the wallet started, in localStorage with their transfer IDs
│   │   └── recovery-store.ts    # The /recover view only (words, PRF bytes, and connections stay in recovery-flow.ts)
│   ├── types/

│   │   └── env.d.ts             # Ambient ProcessEnv typings
│   └── __tests__/               # Mirror tree; one *.test.ts(x) per source file
│       ├── app/
│       │   ├── layout.test.tsx
│       │   ├── page.test.tsx
│       │   └── healthz/route.test.ts
│       ├── e2e/live-check.test.ts  # Live check: versioned files, request rules, result lines, lint rules
│       └── lib/config.test.ts
├── docs/
│   ├── ui.md                    # Visual design system (tokens, type, chrome, control grammar)
│   ├── test-results.csv         # Last result of every heavy test run (scripts/heavy-runs/)
│   ├── response-times.csv       # Last load time of every page and response time of every route handler
│   ├── csp.md                   # Content-Security-Policy: mode, reports, every source and why it is needed
│   └── handbook/                # Mandatory: every screen + exported function + endpoint
│       ├── README.md
│       ├── screens.md
│       ├── functions.md
│       ├── endpoints.md
│       └── images/              # Markdown still references images/<file>.png; PNGs are not committed
├── scripts/
│   ├── heavy-runs/              # The heavy test runs: definition (runs.json), run, enter, check
│   ├── response-times/          # The list of the response times: measure, update, check
│   ├── lists/                   # ignored_until of both lists, and the tests of the scripts
│   ├── check-handbook.mjs       # CI gate: missing heading (screen, function, or endpoint) → exit 1
│   ├── check-scrollports.mjs    # CI gate: a second layout scrollport → exit 1; detector self-test first
│   ├── check-one-back.mjs       # CI gate: a second back control → exit 1
│   ├── screen-variants.mjs      # Distinct UI states of screenshot-gated screens (e2e needles + visual args)
│   ├── build-shop-sticker-artwork.mjs # Regenerate src/lib/shop-sticker-artwork.ts (fonts → outlines)
│   ├── sync-handbook-images.mjs # Copy visual baselines → public/handbook-images/ (prebuild/predev)
│   ├── check-e2e.mjs            # CI gate: missing screen goto, variant needle, endpoint request, or Function: title → exit 1
│   ├── check-snapshot-changes.mjs # Changed baselines the visual test would still pass in their base version
│   └── check-screenshots.mjs    # CI gate: missing or unexpected PNG, variant with no visual.spec.ts shot, or needless baseline change → exit 1
├── e2e/
│   ├── smoke.spec.ts            # Playwright smoke tests (outside vitest scope)
│   ├── rules.spec.ts            # /rules living-room laws + CTAs
│   ├── contact.spec.ts          # /contact composer, validation, success
│   ├── login.spec.ts            # /login Log in + account choice + signed-in forms
│   ├── login-gate.spec.ts       # logins_closed / app_outdated notices, X-App-Build, wiped session falls back to signed out
│   ├── wallet.spec.ts           # /wallet recovery-phrase, balance, Send (camera), Receive, and Function titles
│   ├── data-collection.spec.ts  # POST /me/wallet/report, /me/wallet/hearts, /me/wallet/counterparties, and /me/events proxies, interaction log in the browser
│   ├── camera.ts                # Stubbed getUserMedia (black stream, QR stream, one QR per request, blocked, none) for camera specs
│   ├── fake-webauthn.ts         # Stubbed passkey that always succeeds with PRF output (login, login gate)
│   ├── no-prf.ts                # Stubbed passkeys without PRF output + the one no-wallet sentence
│   ├── wallet-pay.spec.ts       # In-app wallet pay slot on the gift pay sheet (pins, unavailable and failed states)
│   ├── wallet-setup.spec.ts     # Background setup, inline notes, payments list, username freeze, address proxies
│   ├── social-recovery.spec.ts  # Social Recovery on /security, setup, kept shares, /recover, previous wallets, recovery proxies
│   ├── donate.spec.ts           # /donate Send help explainer + home CTA
│   ├── i18n.spec.ts             # Accept-Language + locale cookie switcher
│   ├── functions.spec.ts        # Playwright Function: <Name> tests through Next
│   ├── messages.spec.ts         # Inbox HTML /messages vs public /messages/[id]
│   ├── proposals.spec.ts        # /moderate/proposals staff confirm/reject queue
│   ├── applications.spec.ts     # /grants grant card, queue, and review; old paths redirect
│   ├── fond-payouts.spec.ts     # /fond/payouts proxies, client calls, invoice/settle tick loop
│   ├── fond-deposits.spec.ts    # /fond/deposit-address proxy, client call, Fond address registration and claims
│   ├── profile-send.spec.ts     # Send from your wallet on /members/[accountId] and /view/[viewKey] (shown, hidden, opens Send)
│   ├── proxy.spec.ts            # Same-origin api proxy round-trips against the stub
│   ├── view.spec.ts             # /view/[viewKey] public profile
│   ├── app-env.json             # The environment the app is built and started with for Playwright
│   ├── mock-api.mjs             # Local 21.gifts api protocol stub for proxies
│   ├── shared/                  # Read-only specs of the public pages; also run by the live check
│   ├── fixtures/environment*.ts # Live check: request guard, pace, reporter (with test-environments.ts, topics.ts, csp-listener.ts)
│   ├── environment-run.spec.ts  # Proves the live check against the app of the suite and a local server
│   ├── environment-checks/      # What the request guard must stop, one check each (run by environment-run.spec.ts)
│   ├── visual.spec.ts           # Linux Chromium screenshot baselines (single source for handbook images)
│   └── visual.spec.ts-snapshots/
├── public/                      # Static assets served from /
│   ├── sw.js                    # Push-only service worker (no asset/offline cache; short-lived push-open path)
│   └── handbook-images/         # Built from visual baselines (gitignored *.png; keep .gitkeep)
├── next.config.ts               # output: 'standalone'; withSentryConfig (no upload, no token)
├── vitest.config.ts             # 100% coverage threshold
├── playwright.config.ts         # chromium; mock api :3001 + standalone :3000
├── playwright.environments.config.ts # Live check: the shared specs against a running system
├── test-environments.json       # Live check: one switch per shared spec and environment
├── allowed-requests.json        # Live check: the only requests it sends
├── live-topics.json             # Live check: areas and groups of the shared tests
├── eslint.config.mjs            # Flat config (next/core-web-vitals + next/typescript)
├── Dockerfile                   # Multi-stage build + entrypoint.sh env substitution
├── entrypoint.sh
├── README.md
├── CONTRIBUTING.md
├── REVIEW.md                 # PR review checklist
├── SECURITY.md
└── LICENSE
```

## Git workflow

### Branches

| Branch    | Purpose                                                          | Deploy target |
| --------- | ---------------------------------------------------------------- | ------------- |
| `develop` | Default branch, active development                               | none          |
| `staging` | Experimental testing (branch currently absent, no pull requests) | none          |
| `main`    | Production releases                                              | PRD           |

- Open feature work through a **feature branch and a pull request**. Feature pull requests target `develop`; they must not target `main` or `staging`.
- `main` is protected. The only pull request that may target `main` is the automatic release (`Release: develop -> main`). A push to `main` deploys nothing by itself; production runs a pinned commit of `main` ([CI / CD](#ci--cd)).
- **Hard requirement:** `staging` is the environment for experimental testing. No pull request targets `staging` at present. The product owner decides whether pull requests may target `staging` again and how experimental changes reach it; this section is updated before that changes. When the `staging` branch exists, its changes reach `develop` only through a release pull request (`Release: staging -> develop`); that release is the explicit request to target `develop`. `main` receives changes only through `Release: develop -> main`. `staging` is never released directly to `main`. An open release pull request is left unchanged. The staging release is not opened when the three-dot diff against `develop` has no file changes.
- Never force-push, never amend published commits, except publishing a rebase of `staging` onto `develop` with `git push --force-with-lease` to `staging` only.

### Commit messages

English, concise, describe _what_ changed.

```
# Good
Add /healthz route handler
Wire payable-reply invoice sheet
Fix wordmark scaling on small screens

# Bad
fix
WIP
update stuff
```

## Code style

### TypeScript

- **Strict mode**, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`
- **Explicit return types on exported functions** (enforced by ESLint)
- **No `any`** — use `unknown` and narrow
- **No `console.log`** in committed code — `console.warn` / `console.error` only, for legitimate operator-facing output
- **Named exports** — default exports only where Next.js requires them (`layout.tsx`, `page.tsx`, config files)
- **Path alias `@/`** points at `src/` (configured in `tsconfig.json` and `vitest.config.ts`)
- Every `NEXT_PUBLIC_*` variable is read through `src/lib/config.ts` — never
  `process.env` directly in components. Required accessors throw on missing
  values; explicitly optional ones (`getE2eNow`, `getBreezApiKey`,
  `getPlatformUsername`, `getSentryDsn`, `getSentryEnvironment`,
  `getSentryTracesSampleRate`) return `null`. No silent fallbacks.
- **Viewer permission checks use `roleAtLeast`** (`src/lib/roles.ts`), never an equality test on the viewer's role — a higher role must always do and see everything a lower role can. Every viewer permission check, including the daily payout roster (`canEditDailyPayoutRoster` in `src/lib/roles.ts`), is a `roleAtLeast` minimum; the roster's minimum is `initiator`. No equality checks. The rank order is basis 0, verified 1, director 2, moderator 3, fond 4, software_developer 5, initiator 6, founder 7. The director is in the closed Moderators group (`isModeratorGroupMember` in `src/lib/roles.ts`, used only where the code fetches or shows that group) but has no moderator permission, so every staff check stays `roleAtLeast(role, 'moderator')`. The software developer is in the moderators' group and has every moderator permission, but cannot edit the daily payout roster because it ranks below initiator. `fond` also ranks below initiator and cannot edit that roster.

### Styling

- **Tailwind CSS only.** No CSS files beyond `src/app/globals.css`, no CSS
  modules, no styled-components, no inline `style` attributes. The only
  exception is a `style` attribute on a `fixed` overlay that sets
  viewport-measured edges and no other property. A clamped box sets
  `top`, `bottom`, `left`, and `width` (`ForumModeSelect`, whose listbox
  always fills the measured box). A content-sized card whose
  horizontal place is already in classes sets only the measured `top` or
  only the measured `bottom` (`WalletTour`). A menu or panel sets `left`
  and `width` plus the measured `top` or `bottom` (`SignedInChrome`,
  `ShopAccountControl`). `top-full` and `bottom-full`
  do not compute those numbers.
  Script that measures an element may also write that measured `height` on
  it (`element.style`, never a JSX `style` attribute): `fitTextarea`
  (`src/lib/scroll-surface.ts`) fits a textarea to its text, and
  `AutoHeight` writes the height its content needs so that it can glide.
  No class can hold a height that is only known after layout.
- Utility classes live directly on the JSX elements.
- Visual language (shells, tokens, type, chrome, control grammar) lives in
  `docs/ui.md`. New or migrated surfaces compose those parts. Raw
  `rounded-full bg-app-btn` (or `bg-neutral-900`) outside primitives on a
  new or migrated surface is an undeclared deviation.

### One scroll surface (hard requirement)

Each page has exactly one scrollable surface. `html` and `body` are
`overflow: clip` and `height: var(--app-height)`. `--app-height` is the
visible viewport (`visualViewport.height`, otherwise `innerHeight`), never
taller. The only element that may scroll is the innermost bound
`[data-scrollport]`. Among siblings, that is the most recently bound one.
It carries `data-scroll-active`. Every other port stays clipped and carries
`data-scroll-locked`. Absence of that lock is not permission to scroll.
`ScrollSurfaceGuard` watches the document and forces any other `auto`,
`scroll`, or `overlay` overflow — class, stylesheet, or script — to clip.
Textareas grow with their text instead of scrolling. Native inputs and
selects are left alone. Clipping (`overflow: hidden` or `clip`) is not a
scrollport. Components still must not set a scrolling overflow.
A photo row may scroll sideways on `[data-scroll-x]`. That row is
`overflow-x: auto` and `overflow-y: clip`, so it is not a second page
scroll. `scripts/check-scrollports.mjs` fails CI on scrolling utilities,
arbitrary values, and assignments, and on any stylesheet scrolling overflow
except `overflow-x: clip` and `overflow-y: auto` on `[data-scrollport][data-scroll-active]` and that
one sideways row. It rejects its own detector if that check goes blind. The document lock is
`!important`. AppShell `<main>` stays free of `overflow-hidden` so the
menu hosts on the frame are not clipped. `--app-offset-top` is
`visualViewport.offsetTop` (else 0) and positions `body`
(`position: fixed; top: var(--app-offset-top); height: var(--app-height)`).
The offset is never added into the height. The document lock stops the page from
scrolling under the frame.

A box stays inside the window. Only a slide inside `[data-scroll-x]` may extend past the left or
right edge, and that row's own box stays inside. A box whose top or bottom leaves the window by more than one pixel fails the same check, except content inside `[data-scrollport]`, which may sit past the top or bottom unless it is position:fixed; a position:fixed box is still reported. Do not size a panel with `vw` or `w-screen`: that
width is the phone, which is wider than the padded column, and that is what shifts a page.
`scripts/check-scrollports.mjs` fails lint on those widths. Every visual screenshot runs
`pageFrameProblems` first, and the Visual job fails when a box sticks out or the page can scroll
sideways.

### Input feedback while entering (hard requirement)

Every rule the API enforces on a user-entered field is checked in the app while
the user enters data (on change, at the latest on blur). The message sits
directly under that field, which has `aria-invalid="true"` and
`aria-describedby` pointing to the message. When two fields share a row (for
example street and house number), their messages sit directly under that row
in field order, and each message names its field.

The step or submit button is disabled while a rule is broken, and the reason is
visible: the field message, or a summary line beside the button when that field
is not on screen. Messages state what is wrong and how to fix it, including the
concrete limit (for example, **4 digits for Switzerland**), never only **Check
the X**.

A server 400 is fallback only. Map a known API reason to its field or step and
show that reason there; never replace a known reason with generic **Could not
save** copy. Client rules live in shared API-mirroring helpers such as
`src/lib/forum-shop.ts`, with unit tests that pin the same limits.

The shop forms (and shop notes typed in the living-room composer), the profile
and account forms (including the username in `UsernameForm` and `LoginCard`),
ordinary living-room posts and the Ask wizard text, the living-room place name,
replies, the pay sheet, contact, inbox, POS, the pay link, daily payments, and
habits follow this rule.

Forms must not hide fields with errors inside a small inner scroll area. A form
that needs more room uses a dialog or sheet and still follows **One scroll
surface**.

### Components

- **App Router, server components by default.** Add `'use client'` only when
  the component actually needs state, effects, or browser APIs — and keep the
  client boundary as deep in the tree as possible.
- One component per file; co-locate route-specific components under their
  route segment.

### TSDoc

Every exported symbol carries a TSDoc block with a one-line summary plus
`@param` / `@returns` / `@throws` where applicable. `eslint-plugin-tsdoc`
flags malformed comments across `src/`.

### i18n catalogs (hard requirement)

Visitor-facing UI copy lives in `src/lib/messages.ts` as four catalogs:
English (`en`), German (`de`), Spanish (`es`), and Filipino (`fil`). **Every
catalog key must exist in all four locales** with a string that is non-empty
after trim. Adding
or renaming a key in one catalog without the others is rejected.

`MessageKey` is derived from the English catalog; `de` / `es` / `fil` use
`satisfies Messages`, so `npm run typecheck` fails on a missing key.
`src/__tests__/lib/messages.test.ts` asserts the key sets are identical and
every value is non-empty after trim; `npm test` / `npm run test:coverage`
(and CI) fail the PR when they diverge or a value is empty/whitespace.
`translate` (and `t` from `useTranslations`) throws if a key is absent at
runtime — no silent English fallback.

New or changed visitor-facing copy goes through a catalog key in the **same
PR**. Hard-coded UI strings are an undeclared deviation. Exceptions (do not
catalogize): legal body copy (English), handbook markdown bodies for Functions
and Endpoints, handbook chapter-navigation labels (English), product tokens such as `GitHub`, language-switcher endonym labels (`English` /
`Deutsch` / `Español` / `Filipino`), stats body copy (English), and
document/social metadata (`title`, `description`, Open Graph alt text —
English).

Screen-card descriptions are not part of that exception. English stays in
`docs/handbook/screens.md`. German, Spanish, and Filipino for those cards live
in `src/lib/screen-variant-descriptions-locale.json`, keyed by catalog id.
Route and variant labels stay identifiers. A missing translation throws; it
does not fall back to English. When `screens.md` has no description for an id,
every locale shows the catalog label.

### Icon controls (hard requirement)

The labeled vs icon-only table in `docs/ui.md` (control grammar) is the
**binding** rule. New work follows that table, not “everything new is an icon”.

| Labeled (`Button` / `ButtonLink` / inline `Link`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Icon-only (`IconButton`, required `aria-label`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consent (**I agree to these rules**), **Continue**, **Skip** (onboarding name), Ask-preview labeled **Post**, **Log in**, **Log in with existing account**, **Open a new account**, **Log out**, **Try again**, pay-sheet **Send {amount}** (on the posting fee **Pay {amount} and post**, on a loan that still collects **Lend {amount}**), pay-sheet **Add Bitcoin** (a secondary full-width button when the balance is too low), wallet send **Continue**, **Send**, **Done**, the confirm step's **Cancel** (a small text button under **Send**), and the base-chain confirm step's speed rows **Fast** / **Medium** / **Slow** (each with its fee), wallet **Receive** and **Send** on `/wallet` and the forum home (Receive on the left), the wallet Send camera's floating **Paste** and **Enter manually** (`Button variant="overlay"` while the picture shows, `variant="secondary" tone="dark"` until the preview plays or the picture is not showing) and its **Try again** under an alert (`variant="primary" tone="dark"`, because the camera is off), the Menu account header's balance link, the header balance link (`HeaderBalance`, ₿ and fiat to `/wallet`), the received-money banner's text link to `/wallet`, the wallet tour's **Next** / **Got it** and **Skip** (a small underlined text button), the Receive view's **Move Bitcoin from another wallet** (a small underlined text button), the `/grants` grant card's **Withdraw my application** / **Leave the grant** (a small underlined text button under the status text; its question is the shared `InlineConfirm`, whose confirm and **Cancel** stay icon-only like every delete confirm), the move-funds flow's **Start**, **Open my other wallet** (on a smartphone; a `Button` that sets `location.href` to a generic `lightning:` link) and its **Try again** after a failed request, **Copy my address** / **Copied**, **I sent it**, and **Done**, the Menu account header's profile link (photo or initial with the name and @username, to `/profile`), `/security` **Recovery phrase** and **Add recovery phrase**, wallet Receive **Copy** / **Copied** (the main action of that view, not an action inside a card), the wallet setup note's **Try again** (a secondary `Button`), **Activate**, **Reload** on the new-version notice (`login.reload`, `LoginBlockedNotice`), pay-link **Pay** (`forum.payOpenWallet` / aria `forum.payOpenWalletAria` “Pay with a Bitcoin wallet app”; a `Button` that sets `location.href` to a generic `lightning:` link, not a `ButtonLink`), pay-slot **Try again** (`wallet.payRetry`), requirements **Open your wallet** (`requirements.walletOpen`, a `ButtonLink` to `/wallet`), sentence-length empty-state CTA (**Write your About me**), wide-image confirm (**Use this crop**), **Message** (member profile DM CTA), member profile **Shop sticker** and the sticker overlay's **Download**, **Send from your wallet** (`SendFromWalletButton`, a full-width primary `ButtonLink` under the address on the public Fond page and on someone else's member profile), sentence-length links (**Open the forum**, **Open the app** (inline `text-accent` `Link` on `/legal`, not `ButtonLink`), **Ask for help**, **Send help**), marketing-shell primary, donate **Open the forum**, settings **Log in at DFX** (`settings.dfxLogin`, a `Button` in the Wallet section of `/settings`) | Actions **inside** a card: edit, delete, attach, **take a photo** (Camera icon, `camera.takePhoto` “Take a photo”, before every photo attach; `CameraPhotoButton`), send/post (forum Post-path + contact + inbox composers), copy, dismiss, **translate** (Languages icon in the footer icon row, `forum.translate`), **heart** (Heart icon, `forum.heart` “Send ₿1”) on those cards, **react** (Reply icon, `forum.react` “React”) on posts, **pay** (Gift icon, `forum.pay` “Send Bitcoin”) on payable replies, Menu **row** icons, and the signed-in Menu _trigger_ (lucide `Menu`, `aria.menu` “Menu”). The forum home **+** that opens the writer is icon-only (`IconButton size="xl"`, `forum.writerOpen` “Write a post”, lucide `Plus`). The one top-left back arrow (profile, rules-setup, and an ask-wizard step) stays icon-only. Pay-sheet dismiss is `X` with `forum.payClose` (“Close”), not a back arrow. The received-money banner's dismiss is the same ghost `X` with `wallet.receivedClose`, and the move-funds sheet's Close the same `X` with `moveFunds.close`. The wallet send amount step Close is the same `X` with `wallet.sendCancel` (“Cancel”); the wallet send confirm step has no `X` and shows **Cancel** as a labeled text button instead. The wallet Send manual-entry sheet's Close is the same `X` with `wallet.sendCancel`. Copy on a payment screen value is icon-only (`wallet.payment.copyValue`). |

Content translation **Translate** is icon-only (`IconButton` + Languages, `aria-label` = `forum.translate`). Signed forum cards (`ForumBoard`) place it in the footer icon row with the heart after Translate and before react / pay / copy. Surfaces without that row — unsigned public cards, About me, inbox, funding, and hidden notes — stack the control under the body. **Show original** / **Show translation** stay the same Languages icon. The accessible name is the only label; no visible text.

Tests locate icon **buttons** with `getByRole('button', { name })` against
the catalog `aria-label` and assert `queryByText` for the visible catalog
string is `null`. Icon **links** use `getByRole('link', { name })`.
The Profile menu row is the label only. It shows no given or received amounts.

A **new** control that is labeled when the table says icon-only (or
icon-only when the table says labeled) is an undeclared deviation.

The signed-in **Menu** trigger is icon-only: the lucide `Menu` icon with the
accessible name `aria.menu` and no visible Menu word.
**Log out**, **Continue**, **I agree to these rules**,
**Activate**, **Try again**, pay-link **Pay**, and sentence-length
links stay labeled. Shop wizard **Add a shop**, step **Next**, summary
**Post**, and **Save changes** stay labeled in that same column. The photo
step's Close (X) is icon-only, accessible name Cancel, the same dismiss as
pay-sheet Close, and it is not a second back arrow.

Reviewers follow `REVIEW.md` and `docs/ui.md`.

### One back (hard requirement)

Every screen in the app except the root info page `/` has exactly one back control. It is the top-left arrow beside the wordmark, including marketing pages, login, donate, the pay link, the public profile, setup name and username, an unsigned public note, and the 404 page. A second back arrow, back link, or back button anywhere else — in the card, footer, wizard, sheet, 404 body, or any other region — is absolutely forbidden. That arrow returns to the in-app view this tab showed immediately before the current one. It does not jump to a fixed parent and it does not leave the site. It opens that view with the client-side router (`next/link`, or `goToPreviousView` with `useRouter()`), never with a document load; when this document pushed the current entry on top of that view (`takeStepBack`), it takes the router's back step, so the arrow and the browser's back agree. A step that returns to the view it was opened from, and a redirect, use `returnToView`, so no view becomes its own back target and no second copy of it stays in the browser history. If this tab has no earlier in-app view, the arrow opens the forum (`/welcome`). The root info page `/` shows no back control at all: its header has no arrow, whatever this tab's view stack holds, and no wizard override can put one there (`hideHistoryArrow` and `hideOverride` in `MarketingHeader`); the other marketing pages (`/about`, `/stats`, `/handbook`, `/legal`, `/terms`) keep the arrow. `/welcome` itself, the forum home, never shows the arrow, whatever this tab's view stack holds; an ask-wizard step, or a wallet Receive or Send view opened over it, still uses that same slot as an in-page step. The signed-in Menu's **Home** clears this tab's view stack (`resetViewHistory`) and opens `/welcome` client-side, so the next screen's arrow returns to `/welcome`, as on a fresh tab. That clears only the in-app stack, not the browser's own history. The wordmark is not that control. A dismiss that stays on the same view is a close icon (`X`), not a back arrow. A handbook lightbox control that shows the previous image stays on the same view and is not a back control. An in-page step (wallet recovery words, the wallet Send or Receive view, a wallet send step, a later rules-setup chapter, an ask-wizard step) is the previously displayed view: the same top-left arrow performs that step and is not joined by a second arrow. A new back control anywhere but that top-left arrow is an undeclared deviation. `npm run lint` runs `scripts/check-one-back.mjs`.

### No document load inside the app (hard requirement)

The open wallet keeps its recovery phrase in the tab's memory only. A document load clears it, so the stored session is held back and the login card's passkey prompt must open the wallet before any signed-in screen appears. Only a real reload, a new tab, or closing the tab may require that login again. Moving between in-app views must therefore stay client-side: internal links use `next/link` (also inside an SVG chart), code navigates with `useRouter().push` or `replace`, or with `useRouter().back()` only for the same-document step back that `takeStepBack` claims, and an internal link never points at a path that only redirects (link to `/shops?pin=…#map`, not `/map?pin=…`). A raw `<a href="/…">`, `window.location.assign`, `location.href =`, or `location.replace` to an in-app path is an undeclared deviation. The app calls `window.location.reload()` only for **Reload** on the new-version notice (`LoginBlockedNotice`, api `app_outdated`) in the login card and the profile claim, where nobody is signed in and only a document load brings the new build. A failed or still running download or initialisation of the wallet code is started again in the same page (`loadWalletSdk`), so **Try again** on the wallet balance, the pay slot, or the wallet setup note connects again without a document load. The login card uses the PRF bytes returned by its passkey prompt (a held-back session's **Log in** asks only for that account's wallet passkey, until that prompt ended without an answer), waits for `settlePhraseDerivations`, and asks for the seed passkey again only when another passkey signed in. Never persist the recovery phrase or PRF bytes in `localStorage`, `sessionStorage`, IndexedDB, cookies, or a URL.

### Staff actions (hard requirement)

A stack of labeled actions available to accounts at least moderator on a member card is not shown as loose buttons. One closed disclosure (`staff.functions`, English "Moderator functions") is a `details` / `summary` row, not a full-width button, and reveals only the actions that viewer may take on that person. Founder-only actions such as appoint use the same disclosure. Delete on a note stays the icon in the footer icon row. Routes under `/moderate` are the opened workspace and do not wrap their own tools again. The Menu **Moderation** row stays. The staff inbox origin filter stays. Role pills are not actions. A new labeled staff-action stack on a member card that renders before this disclosure is opened is an undeclared deviation. The closed row and the screen after that control is pressed are separate screenshot states. Reviewers follow `docs/ui.md` principle **Staff action stacks stay closed.**

### Amount entry (hard requirement)

Every control where a person types an amount uses `AmountEntry`: the gift `SegmentedControl` (₿ and the member's fiat code) and the other unit directly under the field. Bitcoin entry shows the preferred fiat. Fiat entry shows the bitcoin equivalent. The last unit a signed-in member chooses is `account.amountUnit` (`btc` or `fiat`, default `btc`) and is the default on every amount field. A signed-out pay link still shows the switch, starts at ₿, and does not store the choice. The submitted amount is always whole sats. Fiat entry uses the current spot rate to turn the digits still being typed into sats. The currency that was typed is stored and shown as that exact figure, as [docs/fiat-amounts.md](docs/fiat-amounts.md) requires. While the preferred fiat has no rate, that fiat is disabled on the switch, ₿ stays, and the line under the field reads **No exchange rate yet**, so a fiat amount is only typed while it can be converted. The point of sale never answers a fiat amount with a whole-number error. A new amount field without the switch or the counter is an undeclared deviation. The daily payout roster on `/grants/payments/amounts` and the moderator roster on `/grants/payments/moderators` are not one of these fields: each amount is the USD figure spend stores and pays, so those inputs stay `Field` and the saved body stays `amountUsd`. A loan's **Pay more** field is another explicit exception: it stays in the loan unit — ₿ sats for a BTC loan or the loan currency for a fiat loan — without a unit switch. Its typed string is submitted unchanged and shown as that exact figure, with the bitcoin it buys beside it. Fiat mode is its own screenshot state. In the inbox composer the message and send stay on one row, under the photo icon row (camera and attach). The amount is the next row: the switch beside the input, the other unit under that input, and no visible label (the input keeps the accessible name).

### Shown amounts (hard requirement)

Every place that shows a bitcoin amount also shows one fiat figure. A stored string for the visitor's currency, or the currency that was typed, is that figure and is shown as-is. When no fiat string was stored, the fiat beside the bitcoin is the current spot in the visitor's currency. Bitcoin stands alone only when that spot is not available yet. A repayment due box whose payable loans were all defined in one fiat currency shows that currency alone. **Send** on that box still shows the currency together with the bitcoin being paid. A shop payment opened for an amount typed in bitcoin shows only bitcoin, even when the spot is available. The minted fallback for that amount still shows the current spot beside the bitcoin, and that spot is not stored. A till charge on that pay link still shows the stored figure, or the current spot when none was stored. The **By month** bars on `/stats` show only the unit selected on their ₿ | fiat control (user decision 2026-11-11).

Signed in, the code is the currency stored for that person. `useFiatPreference` is that code: a profile choice they already stored wins. Signed out, there is no profile currency, so the code is the one implied by the UI language (`defaultFiatForLocale`: German CHF, English USD, Spanish EUR, Filipino PHP).

The figure on a committed amount is the fiat string fixed when that amount was created, as [docs/fiat-amounts.md](docs/fiat-amounts.md) requires. A till charge shows the currency the operator typed to the shop and to the payer. Typing 12.00 shows 12.00 on both sides, never 12.01 or 11.99. The payer's display currency does not replace that figure. A typed amount is that exact string in the currency that was typed. It is never derived again from sats. A missing or null stored field is not written back and is not filled from a daily close. The fiat shown beside the bitcoin is then the current spot (`useSpotRate`, on the public Fond page `useFondSpotRate`, `GET /fx/spot`). That spot is not stored on the amount. The current spot also turns digits a person is still typing into sats, and it is the fiat counter under AmountEntry while bitcoin is still being typed. That counter is not the stored amount. The statistics pages do not reprice a committed amount from a gift day's close. A fee of ₿0 on the wallet send confirm step shows no fiat, and the **Pay {amount} and post** button on the posting fee shows its amount without fiat. A pay sheet's `WalletPay` slot shows no fee row for a fee of ₿0; a fee above ₿0 keeps the fiat fixed for that payment. Replacing a typed or frozen fiat figure with a recomputed one is an undeclared deviation. Reviewers follow `REVIEW.md`.

### Payment QR vs wallet links (hard requirement)

The in-app wallet is the only wallet. A member's only address is
`<username>@<app host>`. No screen names, links to, or opens another wallet
app on a member's behalf, and members cannot link an external address.

One exception, on one screen only: the public Fond page `/fonds/[username]`
may also show the on-chain deposit address of the in-app wallet of the one
configured Fond account (`FondDeposit`), as a `bitcoin:` QR and text, next to
the Fond's `<username>@<app host>`. The api publishes it as `onchainAddress`
after the Fond's signed-in app registered it. No other screen shows it: not a
profile, a member or public view, the wallet, Receive, the point of sale, or
anywhere else. For every member, and for the Fond on every other screen, the
only address stays `<username>@<app host>`. The Fond exception relaxes
nothing else: it names, links to, or opens no other wallet app, and members
cannot link an external address. The one member screen that opens another
wallet app is the move-funds sheet (below).

A smartphone shows the same payment QR as a desktop for the profile,
member, public view, and point of sale. The Shop sticker is
shown wherever that profile QR is shown.

A specific invoice is different. Member pay sheets — the one bottom sheet
(`PaySheet`) of a forum gift (`ForumBoard`, including the posting fee), a
money reaction (`ForumReplyPayPage`), a habit comment gift, and the inbox
(`InboxScreen`) — pay from the member's in-app wallet only
(`WalletPay`: the `sparkInvoice` when the api issued one, otherwise the
payment request, which is also paid when the wallet refuses the Spark
invoice). The wallet is open whenever the member is signed in. The
slot prepares the payment, shows its fee when it is above ₿0, then offers
**Send {amount}** (**Lend {amount}** on a loan that still collects, **Pay
{amount} and post** for a posting fee). When the balance is too low it shows
the missing amount and **Add Bitcoin**, which opens Receive.
They never mount the invoice `QrCode` and never show a button to another
wallet app, on any user agent. Without a usable wallet they say so; there is
no fallback.

The public pay link (`PayLinkScreen`, used by people without an account,
the open till and **Continue**) hands its invoice to the visitor's own
Bitcoin wallet app with a generic `lightning:` link (`lightningHref`) on
**Pay**. Desktop and iPad also show that invoice QR. A smartphone does not
mount it.

The move-funds sheet (`MoveFundsSheet`) is the one exception on a member
screen, by owner decision: on a smartphone its address step offers **Open my
other wallet**. Each time that step opens, the sheet mints ahead a Lightning
invoice with no amount to the member's own in-app wallet
(`receiveWalletInvoice`) with the localized note **Transfer to your 21.gifts
account**; the button loads until it is in. A tap hands it to the device's
Bitcoin wallet app at once, with no await before the navigation, through the
same generic `lightning:` link (`lightningHref`). An invoice close to expiry
is not handed over: the tap mints a fresh one, and the member taps again. It
names no wallet app, keeps **Copy my address** as the fallback, and on a
desktop shows the address QR and copy only. No other member screen gets a
`lightning:` link or a button to another wallet app.

Detect smartphones with `isSmartphoneUserAgent` on `navigator.userAgent`
(iPhone, iPod, or Android **with** `Mobile`). Do **not** use viewport
width: a narrow MacBook window is still a desktop. iPad is not a
smartphone.

The QR in the `/wallet` Receive view (also opened by **Add Bitcoin** when the
balance is too low) is the member's own profile QR and follows the profile
rule. The pay slot itself shows no address and no QR.

Mounting an invoice QR on a member pay sheet, mounting the public pay-link
invoice QR on a smartphone UA, adding a link or button to a named wallet
app, or adding a `lightning:` link or another-wallet button to a member
screen other than the move-funds sheet is an undeclared deviation and is
rejected. Hiding a profile, member,
public view, or point of sale QR on a smartphone UA is also rejected.
Reviewers follow `REVIEW.md`.

### Handbook (hard requirement)

The handbook under `docs/handbook/` **must exist**. Every UI screen, every
exported function/class in `src/`, and every HTTP endpoint **must** have a
complete section:

- Screens: `## Screen: /path` (one per `src/app/**/page.tsx`, plus `/404` from `not-found.tsx`)
- Screen variants: `### Variant: id` (one per **distinct UI state** of every
  screenshot-gated screen; the list in `scripts/screen-variants.mjs` is the
  source of truth. Omitting a gated state from the list is an undeclared
  deviation. `HANDBOOK_DOC_ROUTES` keep `## Screen:` prose and e2e `page.goto`
  only — no `### Variant:`, no goldens, not in `SCREEN_VARIANTS`) The `profile.chartError` chart-slot exception under Screenshot baselines is not a separate variant.
- Functions: `## Function: name` (one per `export function`,
  `export default function`, exported callable const, or `export class`)
- Endpoints: `## Endpoint: METHOD /path` (one per `src/app/**/route.ts` HTTP export)

A section is complete only if it has at least three `- **…**` bullets (Purpose,
Inputs, Returns or Actions, Used by) and enough prose to describe the behaviour.
`npm run handbook:check` (and CI) **fails the PR** when a heading is missing
(including an Endpoint heading), or a section is a stub. Adding a screen,
export, or HTTP endpoint without updating the handbook in the **same PR** is an
undeclared deviation and is rejected.

### Tests

- One `*.test.ts(x)` per source file, under `src/__tests__/` mirroring the source tree
- Every function exercised in at least one test
- Coverage gate: 100% lines, branches, functions, statements on the activated surface
  (see `vitest.config.ts`). Unreachable defensive code can be exempted with a
  `v8 ignore` annotation that names a concrete reason — never to silence the gate.
- Playwright tests live in `e2e/` and run against the mock api on :3001 plus
  the production standalone server on :3000 (`npm run e2e` builds and starts both).
- Outside CI, Playwright reuses a server on :3000 or :3001 that already
  answers its `/healthz` URL (`reuseExistingServer` in `playwright.config.ts`),
  even one from another checkout or another run. Before a local run, check that both ports
  are free (`lsof -nP -iTCP:3000 -iTCP:3001 -sTCP:LISTEN`) and wait until they
  are. Never end server processes you did not start (no `pkill -f next-server`).

### Heavy test runs and response times

Two lists hold the last real result of everything that is too slow to repeat for every change:

- `docs/test-results.csv`: one row per heavy test run. Heavy are the Playwright tests in `e2e/`;
  every other check is light. The runs are cut by topic in `scripts/heavy-runs/runs.json`: per topic
  one for the behavior and one for the screens (all four visual combos). The live loan
  (`npm run e2e:loan`) uses a deployed environment and is no run of the list.
- `docs/response-times.csv`: one row per page (`/shops`) with its load time and one per route
  handler (`GET /shops/list`) with its response time. The bound of both is 100 ms.

A row of zeros has no result yet. Values come only from a real run, through the scripts, never by
hand and never estimated. For these lists nothing is run or measured against production, a real
provider, a real wallet or a real payment.

**A pull request** renews every row it touches, on its finished state, and no other row:

- It touches a run when it changes one of its tests, with the helpers of the test file it uses, a
  baseline the test compares, or a file of its topic. It touches a page or a handler when it changes
  that code, a function that code calls itself or a component it renders itself.
- A shared file (`central` in `runs.json`, dependencies, test helpers) and a component or function more
  than three pages use touch no row by themselves. The report of a release names the runs that ran
  before the last change of a shared file; that is a note and makes none due.
- A touched run has to be green. A time over the bound is entered as it is and named in the pull
  request.
- Never run a whole suite for a pull request. One run at a time.
- CI starts no heavy test. It is red until every touched row is renewed, after the last change of
  what it covers.

**A release** into `main` is `Release: develop -> main`, always with `develop` itself as its head.
No other branch is released, and none is made for a release. It needs every row of both lists green,
within the bound and at most 72 hours old.

- The results are in `develop` before the release: each pull request brings those of the runs it
  touches. So a merge into `develop` makes no run due, and nobody holds one back for a release.
- Nothing renews a row by itself. One that no pull request renewed within 72 hours is run or measured
  again (`--due` names them), one at a time, and brought into `develop` with a pull request that
  changes nothing but the lists. It stays valid while `develop` moves on.
- When such a pull request has a conflict in `docs/test-results.csv`, take the list of `develop` and
  enter the logs again: `enter.mjs` refuses a run whose tests or topic changed meanwhile.
- `auto-release-pr.yaml` opens the release when none is open and starts `ci.yaml` for it. CI
  judges it again whenever `develop` moves. When the last run of the job is older than an hour,
  or `main` moved since, whoever releases re-runs it right before the merge: that judges the age of
  the rows and the merge into `main` again. A manual start of `ci.yaml` is always judged as a release.
  On any other branch than `develop` it is red, and so is a pull request of any other branch into
  `main`.
- Merge a release with a merge commit, never a squash: only so a later rollback on `main` stays
  visible to CI.
- When `main` has a change that `develop` lacks, a rollback included, CI refuses the release: the
  merge would not give the files that were judged. Merge `main` into `develop` first, with a pull
  request and a merge commit, and keep the two lists of `develop`.

**`ignored_until`**, the last column of both lists, takes a row out of this until a time at most 30
days ahead. The row keeps its value and every report names it. Ignore a row only for a red result, a
time over the bound or a missing measurement the pull request did not cause, and name the row and its
cause in the pull request. A green result, or a time within the bound, empties the column.

```bash
node scripts/heavy-runs/run.mjs                          # names the runs and their tests
node scripts/heavy-runs/run.mjs '<name>' | tee run.log   # one run; needs Docker
node scripts/heavy-runs/enter.mjs run.log                # enters its result
node scripts/heavy-runs/check.mjs --base origin/develop  # the runs a change touches
node scripts/heavy-runs/check.mjs                        # what a release finds due

node scripts/response-times/measure.mjs --base origin/develop # measures and enters what a change touches
node scripts/response-times/measure.mjs '<endpoint>' ...      # these; without a name every row
node scripts/response-times/check.mjs --base origin/develop   # the pages and handlers a change touches
node scripts/response-times/check.mjs                         # what a release finds due

node scripts/heavy-runs/enter.mjs --ignore 2027-01-10T00:00:00Z '<name>'         # or --unignore
node scripts/response-times/update.mjs --ignore 2027-01-10T00:00:00Z '<endpoint>'
```

A run and a measurement build the app in a container of the Playwright image, take the network away
and start the app there. A run tests it against the mock api; after a red run its output is in
`test-results/`.

The baselines are of linux/amd64. On a machine of another kind a screens run takes its browser from
a second container of linux/amd64, emulated; everything else stays native. Such a machine needs the
emulation once: `docker run --privileged --rm tonistiigi/binfmt --install amd64`. A screen must not
depend on how fast the machine is: a test captures a state that lasts, never one that passes by, and
waits for it by its cause, never for a fixed time.

A measurement sends the request of every asked handler once, against a stand-in for the api that
answers at once, and takes the time until the whole answer is there. It opens every asked page once
in a new browser profile against the mock api and takes the largest contentful paint, from the start
of the navigation. The first asked handler and the first asked page go once unmeasured before, so no
value carries the start of the server or of the browser. The time of the network and of the real api
is not in the values. A page or handler that needs more than a signed-in member and an empty JSON
body gets its entry in `scripts/response-times/visits.mjs`. An event stream has no whole answer: its time
ends with its first event, which the stand-in sends at once (`events` in the entry).

Both checks take `--due` to print only the names of the due rows. After a new or removed page or
handler run `node scripts/response-times/update.mjs`, after one of the runs
`node scripts/heavy-runs/enter.mjs --sync`: they add the new rows and remove the old ones. A new
file of `src/` needs an entry in `runs.json`: in a topic, or in `central` when several topics share
it. A new test file goes into `files` of its run. A test in `functions.spec.ts` or `visual.spec.ts`
belongs to the topic of the function, endpoint, page or state its title names; any other title needs
its first words in `words`.

### E2E (hard requirement)

Every UI screen **must** have at least one Playwright test that `page.goto`s that
path and asserts a user-visible outcome. Every entry in
`scripts/screen-variants.mjs` **must** have its `needle` string in `e2e/` (the
assertion for that state). Every HTTP endpoint discovered from
`src/app/**/route.ts` **must** have at least one Playwright
`request.get|post|put|patch|delete` of that path. Every exported function/class
**must** have a Playwright test whose title contains `Function: <Name>` and that
exercises that export through the running Next server (UI or `request`), not
only a handbook screenshot. `npm run e2e:check` scans Playwright spec files under `e2e/`
and **fails the PR** if a screen has no matching `goto`, a variant has no
`needle`, an endpoint has no matching `request.<verb>` call, or a function has
no `test('Function: <Name> …')` title. Adding a `page.tsx`, `route.ts`, or other `src/` export without an e2e
spec (`page.goto` / `request.<verb>` / `Function: <Name>`) in the **same PR**
is an undeclared deviation and is rejected. CI runs `e2e:check` in the Check
job and no Playwright test: the E2E (behavior) job checks that the results of
the touched heavy test runs and the touched response times are entered
([Heavy test runs and response times](#heavy-test-runs-and-response-times)), and
each Visual (<combo>) job is green only when that job is. While you work on one
test, start it alone: `npx playwright test --project=<project> <file>:<line>`.

### Live check

The specs in `e2e/shared/` see what a visitor without an account sees, and only
read. They run in the suite like every other spec, and the live check runs them
in a browser against a running system:

```bash
E2E_RUN_ENVIRONMENT=prd npx playwright test -c playwright.environments.config.ts
```

There is no default environment. The run starts no server and needs no
credential.

- **`test-environments.json`** has one line per shared spec, sorted by name, with
  the switches `ci`, `dev`, `stg`, and `prd`. `ci` is always `true`. A new spec
  starts with `prd` on only when its pull request names a green run against
  `prd`; otherwise all three others are `false`. Only `prd` has a public address
  (`https://21.gifts`), so a switch for `dev` or `stg` is an error until
  `REAL_ENVIRONMENTS` in `e2e/fixtures/test-environments.ts` names one.
- **`allowed-requests.json`** names every request a run may send: `GET` or `HEAD`
  of the system's own origin. A path that ends in `*` covers everything that
  starts with it. Anything else is stopped before it leaves and fails the test:
  another host, a write, an unlisted path, a WebSocket.
- **Left out on purpose** (`leftOut` in `e2e/fixtures/test-environments.ts`): the
  map libraries of other hosts, `POST /monitoring`, and the event stream of the
  Fond's payments (see **Event streams**). They are aborted and logged
  and fail no test, in the suite as well. `POST /diagnostics` stays refused: a page
  sends it only after an uncaught error, and that fails the test.
- **`live-topics.json`** lists the areas and groups. Every shared test names its
  group and a short label in plain words with `topic(...)`.
- **Rules of a shared spec:** it imports only `../fixtures/environment`, sends no
  form, signs nobody in, and writes no name, address, or id of a shop or member
  into a title or an assertion. A test that opens a page ends with a wait for
  `networkidle`, so what the page loads ahead is judged before the test ends.
  `src/__tests__/e2e/live-check.test.ts` lints the import and what would go
  around the request guard; the rest is for the review.
- **Connections:** the request guard sends every read of the browser through
  Node (`e2e/fixtures/environment-client.ts`) and connects as a browser does. It
  leaves out IPv6 addresses the machine cannot reach, gives the first address
  2 s and the last one the rest of the 30 s of a read, and keeps up to six
  connections open. It sends no read twice.
- **Limits:** one worker, no retry, 15 s per expectation, 40 s per step, 60 s per
  test, 180 s for the whole run, at most 120 reads of lists and figures a
  minute. No trace, video, or screenshot is kept, and no call log of Playwright,
  which can quote the page.
- **A red test names its reason:** its `error` holds every error of the test and
  the requests without an answer, each with its reason, for example
  `no answer within 30000 ms from <address> | <address> (no connection, after 30000 ms)`.
- **Result:** JSON lines on stdout, the `run` line last. It names the running
  build from `GET /healthz` as `app_version`; `api_version` is always `null`,
  because no public path names the build of the api. Tokens, mail addresses,
  npubs, UUIDs, and short codes are replaced with `[removed]`.
- **Exit code:** `0` passed, `1` failed, `3` nothing is switched on for the
  environment, so no test ran.
- **Event streams:** the shared tests run without them. The request guard hands on
  whole answers only, which a stream never has, and `networkidle` does not come
  while an HTTP response stays open. So a server-sent event stream of a public
  page belongs in `leftOut`, as that of the Fond's payments does; the page then
  says that it could not check for news. The specs of the suite outside
  `e2e/shared/` test the stream itself. The guard stops every WebSocket. None of
  this is a reason to leave events out of a public page
  ([hard rule on events](#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based)).

`e2e/environment-run.spec.ts` proves the run mode and its request guard without a
running system; `src/__tests__/e2e/live-check.test.ts` checks the versioned files.
This spec and `e2e/shared/` are the heavy test run `live check: behavior`; a run
against a running system has no row in the lists.

### Screenshot baselines (hard requirement)

There is **one** source for screen images: Playwright Linux Chromium baselines
under `e2e/visual.spec.ts-snapshots/`.

Every public UI screen (`src/app/**/page.tsx`, plus `/404`) **must** have a
`toHaveScreenshot('screen-…png')` (via `shotScreen`) in `e2e/visual.spec.ts`,
**except** the handbook doc routes in `HANDBOOK_DOC_ROUTES`
(`/handbook`, `/handbook/screens`, `/handbook/functions`, `/handbook/endpoints`).
Those are documentation pages, not product screens, and are not screenshot-gated.
`/handbook/screens` _shows_ product-screen goldens and is not itself a golden.
They still need `## Screen:` prose and e2e `page.goto`. They are **not** listed
in `SCREEN_VARIANTS`.
Visual specs run in four projects (`desktop-light`, `desktop-dark`,
`mobile-light`, `mobile-dark`) so each shot is stored as
`${arg}-${combo}-linux.png`. Handbook Markdown keeps `images/<name>.png`
references for product screens; those bytes are filled into
`public/handbook-images/` by `npm run handbook:images` / `prebuild` / `predev`
from the desktop-light baseline. Do not commit PNGs under
`docs/handbook/images/` or `public/handbook-images/`.

Every **distinct UI state** of every screenshot-gated screen (not
`HANDBOOK_DOC_ROUTES`) **must** be listed in `scripts/screen-variants.mjs`.
Omitting a gated state from that list is an undeclared deviation and is
rejected. Pressing a button, or any other control, that changes what is on
screen is its own distinct UI state. The baseline taken before the press does
not cover the result. That includes opening a disclosure, a menu, or a list, a
confirm or cancel step, an expanded row, and any control whose press reveals,
hides, or replaces visible content. Each of those results needs a handbook
variant, an e2e needle, a `shotScreen` call, and a Playwright Linux baseline
for every combo in `BASELINE_COMBOS`, in the same PR. Shipping only the idle
or closed shot is an undeclared deviation and is rejected.

`profile.chartError` on `/profile`, `/members/[accountId]`, and `/view/[viewKey]` is the same chart slot as `profile.chartEmpty`: one sentence, no new control, and no layout change. It is not its own screenshot variant. The default variant prose may name it. Unit tests cover the sentence, the alert role, and that in-flight and successful empty stay `profile.chartEmpty`. Other error states, including `/stats` `error`, stay their own variants. This exception does not cover a button press or any other control.

An icon-only status mark is a control when pressing it reveals or hides the
sentence that names it. That pressed result is its own distinct UI state. The
resting icon shot does not cover it. The same PR must add the handbook variant,
the e2e needle, the `shotScreen` call, and a Playwright Linux baseline for
every combo in `BASELINE_COMBOS`. Shipping the icon without that pressed
baseline is an undeclared deviation and is rejected.

`/setup/rules` is one screen with **one state per
living-room rules chapter** (`RULES_CHAPTER_IDS` in `src/lib/rules-chapters.ts`);
each chapter is a variant. Viewport and theme are combo shots of those
variants, not a substitute for a missing chapter.

Every listed variant **must** have, in the **same PR**:

- a handbook `### Variant: id` with `![…](images/<image>)`
- its `needle` string in `e2e/`
- `shotScreen` / `toHaveScreenshot('<visual>')` in `e2e/visual.spec.ts`
- a Playwright Linux baseline for **each** combo in `BASELINE_COMBOS`:
  `${visual}-${combo.id}-linux.png`

Default screen shots use the `screen-…` args; extra states use `state-…` args.
Every variant needs all four `BASELINE_COMBOS`.

A screenshot pin (`?visual=…`, the `e2e-now` session value, or any other
switch that makes a screen show fixture data or a forced state) is honoured
**only in a Playwright build**: check `getE2eNow()` (`NEXT_PUBLIC_E2E_NOW`,
unset in every deployed build) before reading the pin. `visualPin` does that
for `useWallet` (including `?visual=balance-reopening` and `?visual=balance-refreshing`), `useWalletPay`, `useWalletSetup`, `useWalletSend`, `useWalletPanel`, `useWalletPayment`, `useRecoveryFlow`, `useSocialRecoverySetup`, `useRemainingBalance`, `useIncomingPayment`, `useLoanRepay`, the login card's
wallet gate, `sendHeartTip`, `useHeartTip`, `useHeartContext`, `usePaymentCounterparty`, `PosScreen`, `MoveFundsSheet`, the settings **Log in at DFX** row (`SettingsScreen`), `payment-display`, and `wallet-open`; `useWalletHistory`, `useWalletPhrase`, and
`PasskeyRenewNotice` check `getE2eNow()` themselves. Inline scripts that run before
React check for the `e2e-now` meta tag, which only a Playwright build renders.
Do not add a second mechanism. A production build must ignore every pin, and a
unit test proves that for each new pin. A pin honoured in a deployed build is
an undeclared deviation.

Adding a screen or UI state without updating the baselines in the **same PR**
is rejected. `npm run screenshot:check` (and CI) fails when a PNG is missing or
a variant has no matching shot in `e2e/visual.spec.ts`. It also fails when an
unexpected PNG sits under `e2e/visual.spec.ts-snapshots/` (not a screen or
`SCREEN_VARIANTS` combo). Exported functions need a handbook
`## Function: <Name>` section and an e2e `Function: <Name>` needle, not a
screenshot of that markdown.
`screenshot:check` runs as its own CI job (`Screenshot baselines`, 10 minutes), so the Check job can spend its 15 minutes on coverage. The Check job keeps its name, which the guard on the base branch requires. Pixel compare
remains a gate through the heavy test runs: a changed baseline touches the screens run of its topic,
which compares it in all four combos.

A PR's snapshot diff must contain only screens whose intended appearance
changed. Do not commit a baseline whose pixels moved only as an incidental
side-effect of a shared-component tweak that was not meant to restyle that
screen.

A changed baseline is committed only when the visual test fails with its
base version. `npm run screenshot:check` enforces this
(`scripts/check-snapshot-changes.mjs`): every baseline the PR changes is
compared with its version on the base by the comparator `toHaveScreenshot`
uses (`maxDiffPixelRatio: 0`, as in `shotScreen`). When the base version
still passes, the pixels moved only by rendering noise, and the check fails
and names the file to restore (`git checkout <base> -- <file>`). A baseline
for a new screen or variant is not compared. In a pull request run the base
is the base commit the CI merge was built on; locally it is the merge base
with `origin/develop`, or `SCREENSHOT_BASE` when set. Regenerate with
`npm run e2e:update-snapshots`, which rewrites only shots that no longer
match, never with `--update-snapshots=all` and never by copying every CI
`-actual.png`.

Baselines are **Linux Chromium** (same as CI). They are skipped on macOS so
`npm run e2e` still runs the behavioral specs. FullPage shots unstick
`header.sticky` so Playwright does not paint the marketing header into every
stitch. Regenerate on Linux (`--platform linux/amd64` is required so regen
matches CI linux/amd64 Chromium):

```bash
docker run --rm --platform linux/amd64 -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.61.1-noble \
  bash -lc 'npm ci && npm run e2e:update-snapshots'
```

The workflow `.github/workflows/visual-baselines.yaml` runs that same regeneration on Linux (`workflow_dispatch`, or a push that changes the workflow file), uploads the changed snapshots, and does not gate a pull request.

### Before every push (the same checks CI runs)

```bash
npm run typecheck
npm run lint
npm run handbook:check
npm run e2e:check
npm run screenshot:check
node --test scripts/lists/lists.test.mjs
npm run test:coverage
npm run build
node scripts/heavy-runs/check.mjs --base origin/develop
node scripts/response-times/check.mjs --base origin/develop
```

CI will fail on the same conditions; catching them locally is faster.

### A38

This repository requires A38 according to the canonical A38 standard in
[DFXswiss/agent](https://github.com/DFXswiss/agent/blob/b421c4a7c957738187aa620a44e2f115dd939bd1/docs/a38.md)
at commit `b421c4a7c957738187aa620a44e2f115dd939bd1`. Repo job selection:
`.github/a38.json`. Target-branch applicability and fork workflow approval:
`.github/pr-guard.json`. `dfx pr guard` is
[wired in](https://github.com/DFXswiss/agent/blob/b421c4a7c957738187aa620a44e2f115dd939bd1/docs/a38-guard.md#how-fork-github-actions-are-meant-to-work).

This is a **public** repository. GitHub-hosted runners execute the light checks
(typecheck, handbook completeness, e2e completeness, screenshot baselines,
Vitest with the coverage gate, the production build, and the check of the
entered results of the touched heavy test runs and response times). A38 does not
replace those GitHub checks. The author report only covers the light local job
in `.github/a38.json` (`npm run lint` and the script test
`scripts/lists/lists.test.mjs`, on Node 22). Do not run Vitest, the production
build, or Playwright locally for A38.

Draft pull requests run the GitHub CI jobs. GitHub holds fork runs from
external contributors as `action_required`. Ready does not start CI. After a
fresh A38 enforce pass on the current head, `dfx pr guard` approves those
waiting initial runs, then sets Ready when the review rule below is met, the
required GitHub jobs are green, and the PR is mergeable.

Two reviews are required before Ready. One review is enough only when the
pull request opener is listed in one_review_authors in the trusted
.github/pr-guard.json on the default branch. A missing file, a missing key,
or an empty list keeps two reviews required. An entry that exists only on
the pull request head does not count.

The newest well-formed second review comment that
covers the current head returns a Ready pull request to draft when its
`blocks_merge` is true and it counts at least one defect; a newer well-formed
second review with `blocks_merge` false clears that. The merger does not click
Approve and run workflows.
Do not ask a maintainer to approve workflow runs. Post the light A38 report
on the current head. Every new head needs a new report. Authors with write
access to `21gifts/app` do not need a report.

## Docker

The app ships as a Next.js standalone server on `node:22-alpine`:

```bash
docker build -t 21gifts/app:dev .
docker run -p 3000:3000 -e NEXT_PUBLIC_API_URL=https://api.21.gifts 21gifts/app:dev
```

**One image per environment**: each environment builds its own image,
because the Breez API key (`NEXT_PUBLIC_BREEZ_API_KEY`) and the build id
(`NEXT_PUBLIC_BUILD_ID`) are baked in at `next build` (below). An image built
for one environment is not deployed to another. `NEXT_PUBLIC_APP_VERSION` is
baked in at `next build` too (from `APP_VERSION`, below). `NEXT_PUBLIC_API_URL`
and the optional variables in the table below are runtime placeholders:
`next build` inlines `NEXT_PUBLIC_*` values into the bundles, so the image is
built with literal placeholders (`__NEXT_PUBLIC_API_URL__`) and
`entrypoint.sh` substitutes the runtime values at container start. The
container refuses to start if a required variable is unset or empty. The optional variables (`OPTIONAL_VARS` in
`entrypoint.sh`) are substituted with an empty string instead, and the app
reads that empty string as unset: no donation address, no error reporting, the
SDK's default environment name, or the default trace sample rate (table below). Each deployment sets them in
its container environment.

| Variable                                | Required | Unset or empty                               |
| --------------------------------------- | -------- | -------------------------------------------- |
| `NEXT_PUBLIC_API_URL`                   | yes      | container refuses to start                   |
| `NEXT_PUBLIC_PLATFORM_USERNAME`         | no       | landing page shows no donation               |
| `NEXT_PUBLIC_SENTRY_DSN`                | no       | error reporting off                          |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`        | no       | reports use the SDK default (`production`)   |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | no       | 0.1 of browser traces (also when not 0 to 1) |

| Variable              | DEV                        | STAGING                        | PRD                    |
| --------------------- | -------------------------- | ------------------------------ | ---------------------- |
| `NEXT_PUBLIC_API_URL` | `https://dev-api.21.gifts` | `https://staging-api.21.gifts` | `https://api.21.gifts` |

`NEXT_PUBLIC_API_URL` is the **upstream api**. The browser calls same-origin
paths (`/auth/passkey/…`, `/me`, …) which the App Router proxies to that URL.

`API_INTERNAL_URL` is an optional runtime variable, read on every request: the
base URL of the same api inside the deployment's own network, for example
`http://api:3000`. With it the App Router proxy calls the api there and passes on
the client the edge named (`cf-connecting-ip`, `cf-ipcountry`, `cf-ray`), so
the api's per-address limits and logs see each client. Unset or blank uses
`NEXT_PUBLIC_API_URL` and names no client: all clients of the app then share one
limit. Set it only when both hold:

- Every request reaches the app through the edge that sets `cf-connecting-ip`
  itself, never directly from a client.
- The api trusts the app's address as a proxy (`TRUSTED_PROXY_CIDRS` of the api;
  its default covers private networks).

`APP_VERSION` is a Docker **build-arg** (default `dev`), passed by the
production build as the commit SHA. It is inlined at `next build` as
`NEXT_PUBLIC_APP_VERSION` and shown in the signed-in Menu via `getAppVersion()`.
It is not substituted at container start and is not an `entrypoint.sh`
placeholder. Local and Playwright builds without the arg show `dev`.

`NEXT_PUBLIC_BUILD_ID` is a Docker **build-arg** (default `dev`), passed by
the production build as the commit SHA (see CI / CD). `next.config.ts` inlines it at
`next build` (unset or empty → `dev`), and `getBuildId()` reads it. Passkey
begin and finish send it as `X-App-Build`; the same-origin proxy passes the
browser's value through and never sets it. When the api has
`APP_BUILD_REQUIRED` set to another value, it answers `app_outdated` and the
login card shows **A new version is ready** with **Reload**. It is not an
`entrypoint.sh` placeholder.

`NEXT_PUBLIC_BREEZ_API_KEY` is a second Docker **build-arg** (no default),
passed by the production build (see
[Breez SDK Spark](#breez-sdk-spark)). It is inlined at `next build` and is not
an `entrypoint.sh` placeholder. An unset or empty value still builds an image,
with the wallet off; the production build stops before `docker build` when the
key is missing.

`NEXT_PUBLIC_PLATFORM_USERNAME` is an optional `entrypoint.sh` placeholder,
set per deployment and read through `getPlatformUsername()`. It is the
username of the 21.gifts platform account; the landing page shows that
account's wallet address `<username>@<host>` for donations to the project.
Unset or empty hides the donation section. Playwright builds set it to
`21gifts` at build time.

### Error reporting (Sentry)

Browser and server errors go to the team's Sentry project through
`@sentry/nextjs` (`src/instrumentation.ts`, `src/instrumentation-client.ts`,
`src/app/global-error.tsx`, `src/lib/sentry.ts`). The browser also sends a
sample of performance traces, to show where the app is slow for members: page
loads, navigations, its fetch calls, and the in-app wallet's steps. Nothing
Sentry-specific is in the repository; each deployment sets three optional
variables:

| Variable                                | Meaning                                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SENTRY_DSN`                | Project DSN. **Empty or unset = error reporting and tracing off.**                                            |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`        | Environment name on each report, e.g. `staging`.                                                              |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | Share of browser traces sent, a number from 0 to 1 (e.g. `0.25`). Empty, unset, or anything else means `0.1`. |

All three are optional `entrypoint.sh` placeholders, read through
`src/lib/config.ts`. The release is `NEXT_PUBLIC_APP_VERSION`.
Without a DSN nothing starts: no SDK init, no network traffic, and
`POST /monitoring` answers 404. Local development, unit tests, and Playwright
(which sets all three empty) run with error reporting off. Source maps are not
uploaded and the build needs no token.

What a trace holds:

- Page loads and App Router navigations (`onRouterTransitionStart`), with
  their fetch spans, resource timings, and the LCP and CLS web vitals.
- One transaction per wallet step, timed with `traceWallet` (`op: wallet`):
  `wallet.sdk.load`, `wallet.connect`, `wallet.sync.first`, `wallet.balance`,
  `wallet.prepare`, `wallet.send`, `wallet.address.register`,
  `wallet.address.transfer`, and `wallet.passkey`. The only attributes are
  `route` (`spark`, `lightning`, or `onchain`), `prompt` (`login`, `unlock`,
  or `recovery`), `held` on the login prompt (whether a held-back session was
  waiting), and on every wallet span how the app is displayed (`display`:
  `standalone` or `browser`) and why the page was loaded: `load` (`navigate`, `reload`, `back_forward`, `prerender`,
  or `unknown`) and `load_trigger` (`app` when App Router fell back to a full
  page load during a client-side navigation, otherwise `other`;
  `src/lib/page-load.ts`). That lets passkey prompts be counted per page load,
  cause, and display; there is no member id on any span. A receive invoice for
  a `<username>@host` payment comes from the api, and that request is a fetch
  span. The only invoice the browser creates is the move-funds sheet's
  amountless one (`receiveWalletInvoice`), which is not a traced step, like
  `receiveWalletSparkAddress`.
- Wallet steps start their own transaction in the page's trace, so a slow
  connect does not stretch the page load, and all steps of a page share its
  sampling decision.
- Traces are sent whole (`traceLifecycle: 'static'`), so every span passes
  `beforeSendTransaction`. INP is left out: the SDK sends it as a standalone
  span, which would bypass that scrubber.

Privacy rules (this app holds wallets):

- The server sends errors only (`tracesSampleRate: 0`). No trace headers on
  any outgoing request (`tracePropagationTargets: []`), so the api and its
  CORS and proxy allow-lists see no `sentry-trace` or `baggage` header. No
  sessions, no Session Replay, no profiling, no console or log capture, no
  feedback widget.
- With a DSN set, `withSentryConfig` makes each server-rendered page carry
  `sentry-trace` and `baggage` meta tags: a random trace id, the release, the
  environment, and the DSN's public key. They hold no personal data and are
  absent without a DSN. The server samples no traces, so they say "not
  sampled"; `src/instrumentation-client.ts` removes them before the browser
  starts, so each page load starts its own trace at the configured rate.
- No personal data: no user, IP address, cookies, request bodies, query
  strings, or stack-frame local variables (`dataCollection`, the SDK 11
  successor of `sendDefaultPii: false`). Never call `setUser` with a name or
  username.
- One scrubber (`beforeSend` / `beforeSendTransaction` / `beforeBreadcrumb` in
  `src/lib/sentry.ts`) runs in the browser and on the server. It replaces
  recovery-phrase runs of 12 or more words in any letter case (they also
  cover a social recovery share), word arrays of a phrase's or a share's
  length (12, 15, 18, 20, 21, 24, or 33 words);
  `lnbc…`/`lntb…`/`lnurl…` strings and BOLT12 `lno1…`/`lni1…` strings;
  `spark1…`/`sparkrt1…`/`sp1…`/`sprt1…`/`spt1…` addresses; Bitcoin base-chain
  addresses (bech32 `bc1…`/`tb1…`/`bcrt1…`, and mixed-case base58 with a
  digit); Lightning and e-mail addresses (`name@host.tld`); hex strings of
  64+ digits; raw byte arrays (typed arrays such as `Uint8Array`); bearer
  tokens and `Authorization` headers; the stored session token
  (`21gifts.session`); URL query strings and fragments (the path stays); and
  every value under keys such as `mnemonic`, `phrase`, `words`, `seed`,
  `share`, `slip39`, `token`, `secret`, `prf`, `invoice`, `pr`, `query`, or
  `fragment`. In a
  transaction that covers its name, every span description, and all span
  data (`/pl/?lightning=…` is sent as `/pl/`). The SDK's own 16- or 32-digit
  hex ids under `event_id`, `trace_id`, `span_id`, and `parent_span_id` stay
  as they are (a random id can start with `bc1`). Of the request it keeps
  method, path, User-Agent, and Referer. Console breadcrumbs are dropped;
  `fetch`/`xhr` breadcrumbs keep method, path, and status only.
- A transaction carries no span that reaches another origin than the page
  (the wallet asking a receiver's Lightning address server or a chain
  explorer would name the receiver or an address), no web-vital element
  descriptor (`lcp.element`, `lcp.url`, `lcp.id`, `lcp.size`, `cls.source.N`), no request
  or response body size (`http.response.body.size`, `http.request.body.size`,
  their older names, and `Content-Length` header keys; the exact size of a
  member's own response depends on what it holds), and no breadcrumbs (a
  click label can spell a typed amount). Status and timing stay.
- Span names and attributes are fixed words. Never put an amount, invoice,
  address, Spark key, recovery word, PRF output, or token in one;
  `traceWallet` only accepts the names and attributes listed above.
- Browser reports go to the app's own origin, `POST /monitoring`, which
  forwards them only to the configured DSN's host and project, only when
  every item is an error or a transaction, and only up to 1 MiB (the largest
  event the Sentry server accepts). It does not pass on the visitor's IP
  address, cookies, or headers. The SDK's `tunnelRoute` option is not used: it
  only rewrites to sentry.io hosts.

Any new code that sends data to the error reporter, or adds a span, must go
through this scrubber and through `traceWallet` or the SDK's automatic spans.

### Content-Security-Policy

`src/middleware.ts` sends a Content-Security-Policy on every page and route
it matches (not on the `/map` redirect) with a per-request nonce; the sources are in `src/lib/csp.ts` and
[`docs/csp.md`](docs/csp.md) gives the reason for each one.

| Variable   | Meaning                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| `CSP_MODE` | `enforce` sends `Content-Security-Policy`. Unset or anything else sends `Content-Security-Policy-Report-Only`. |

`CSP_MODE` is a runtime variable, read on every request (not an
`entrypoint.sh` placeholder), so the same image switches by recreating the
container with it set. Violation reports go to `POST /monitoring/csp`, which
forwards them to the Sentry project's security endpoint reduced to the
directive, origins, and route name (no query, member path, sample, or referrer)
and passed through the same privacy scrubber, and answers 404 without a DSN.

Rules:

- No inline executable `<script>` without the nonce. A new inline script in a
  server component reads it from the `x-nonce` request header, as
  `RootLayout` does. JSON-LD data blocks (`type="application/ld+json"`) are
  not run and need none.
- No `eval`, `new Function`, or string timers.
- A new external origin (script, image, font, frame, socket) needs a source in
  `CSP_SOURCES` and a row in `docs/csp.md` in the same PR; the unit test fails
  otherwise.
- The Playwright server starts with `CSP_MODE=enforce` (CI always starts it
  fresh), so a spec fails when the policy blocks something the app needs.
  `e2e/csp.spec.ts` fails on any violation a public route reports; a new
  public route belongs in its `PUBLIC_PAGES`. It waits for `networkidle`, which
  an HTTP response that stays open (server-sent events or a held `fetch`) keeps
  from being reached and an open WebSocket does not. A page with such a stream
  waits for what the stream brings instead, as `/fonds/tondo-fond` does.
- A CDN or proxy feature that adds a script to the HTML (such as email
  address obfuscation) stays off; that script has no nonce
  ([`docs/csp.md`](docs/csp.md)).

## Wallet data and interaction log

Using the platform is consent to the collection described in the Terms of Use
("Wallet and data"). The app sends two first-party reports to the api, both
only for a signed-in member and both through same-origin proxies:

- **Wallet data report** (`reportWallet`, `POST /me/wallet/report`): after
  every successful wallet read while signed in (login, each sync, after a
  payment) and every five minutes while the app is open, the balance and
  every payment the api has not acknowledged yet, in requests of at most 200
  payments. The acknowledged cursor lives in tab memory only. The five-minute
  read is only a safety net behind the wallet's own events
  ([hard rule on events](#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based));
  that it does not log a payment those events missed is a defect.
- **Interaction log** (`logInteraction`, `POST /me/events`): named events
  (`screen_view`, `post_created`, `gift_sent`, `payment_sent`, `search`, …)
  with the path without query and a small flat `props` object, sent in
  batches of at most 50 every ten seconds, when the page is hidden, and on
  log out (`logout`, sent with the session it was recorded under before the
  session is cleared). Visitors without a session are not recorded.
  `payment_failed` (every wallet payment that did not go out: `stage`,
  `reason`, `method`, `flow`, `amountSats`) and `wallet_open_failed`
  (`reason` `timeout` or `error`, `stage`, `errorName`, `errorCode`,
  `causeKind`, `elapsedMs`, `connectMs`, `online`, `visibility`, `hidden`) go out in batches of their own, and so do
  the wallet tour and move-funds events (`wallet_tour_*`, `wallet_move_*`) as
  a group of their own, `recovery_done` (the sign-in that ends a social
  recovery) as another, and `wallet_opened` as another, so an api that does
  not accept those names yet cannot drop another event with them.
  `wallet_opened` is sent once each time the wallet becomes ready after an
  open: `elapsedMs` over all automatic retries and `attempts`; `loadMs`,
  `connectMs`, and `syncMs` of the attempt that worked, and `keptMs` until its
  kept balance showed (`null` when it did not); `sinceLastSyncMs` from the last
  finished sync of this wallet in this browser to the start of that attempt;
  `receivedCount`, the received, completed payments created after that sync
  among the newest 100 payments, with `receivedCapped` when that list was full
  (`false` also when the list is not known); `hidden` when the
  page was hidden at any time during the open; and `online`. A duration or
  count that is not known is `null`. It waits until the wallet is ready and the
  payment list the app reads for each open anyway is in or failed, at most 30
  seconds after ready, and is not sent when the wallet closes before.

A payment that did not go out, and a wallet that did not open, are also sent
to error reporting (`Payment failed`, one issue per stage and reason, and
`Wallet did not open`, one per reason), errors-only like every other report.
A failed read or safe update of the SDK user settings after a connection is
sent as `Wallet settings not updated`, one issue per fixed stage (`read`,
`private_mode`, or `viewer`). It carries only that stage and the same fixed
error name, error code, and cause-kind classification used by wallet-open
failures. It never carries the viewer key, wallet identity, address, SDK error
text, or thrown value.
A wallet that did not open is opened again automatically, in the same page:
a failed download of the wallet code is downloaded again, and the download
itself is not cut off by the connect deadline. Before that, a wallet code
download that breaks is tried again quietly, at most two more times and never
while the browser is offline: the screen stays at **Downloading wallet…**, and
nothing is reported unless the last try fails too. Only the first
failure sends `wallet_open_failed` and `Wallet did not open`, and nothing more
goes out until the wallet has been ready again or was disconnected.
Member state (too little balance, an amount below the minimum, no wallet
connection) and hearts (`Heart not sent`) are not sent as `Payment failed`.
Reason, stage, method, flow, and the error name and code are short codes; the
text of an SDK or api error is never sent, because it can carry invoices,
addresses, or keys. A wallet that did not open also sends where it stopped
(`stage`: `sdk_load`, `connect`, `first_sync`, or `deadline`), its cause kind
(`causeKind`: one identifier from the fixed table `CAUSE_KINDS` in
`src/lib/wallet/error-cause.ts`, such as `fetch_failed` or
`wasm_out_of_memory`, chosen on the device by matching the error's name, code,
and message against it, `unknown` when no row matches; the matched text itself
is never sent), the time since the attempt started, how long the SDK's connect
call took (`connectMs`, `null` when it had not returned), whether the browser was
online and the page visible, and whether the page was hidden at any time during
the open (`hidden`).

**Hard requirement:** neither report, nor any other request, log, or error
report, ever carries the recovery phrase, the seed, PRF output, a preimage, or
any private key. Free text that a member or a counterparty typed is not
rewritten: a payment description or comment is sent as the SDK holds it (edge
whitespace trimmed), and a search term (the lowercased prefix) passes the same
prop filter as every event prop; the app never puts one of these secrets into
either. The report payment is built field by field
(`toWalletReportPayment`) and never copies an SDK object; event props drop
secret-named keys and secret-shaped values. A change that widens either
payload adds a unit test proving the new field cannot carry one of these. No
third-party analytics; error reporting sends errors and sampled browser
performance traces, both through its scrubber.

## CI / CD

| Workflow                | Trigger                                                                           | Action                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yaml`               | PR (including drafts); `workflow_dispatch`                                        | Lint (`npm run lint` + script tests on Node 22) + Check (typecheck, handbook, e2e-check, test (100% coverage), build on Node 22) + Screenshot baselines (`npm run screenshot:check`, 10 minutes) + E2E (behavior): results of the touched heavy runs and response times (to `main`: all) + four Visual (<combo>) jobs, green only when E2E (behavior) is; Check **15 minutes**, every other job **10 minutes** |
| `auto-release-pr.yaml`  | push to `develop` or `staging`; `workflow_dispatch`                               | Open a missing release only (`staging → develop`, and `develop → main` with its checks). Leave an open release unchanged. Skip `staging → develop` when that diff has no file changes.                                                                                                                                                                                                                         |
| `a38-guard.yml`         | PR comments; `workflow_run` (completed PR CI runs); schedule; `workflow_dispatch` | `dfx pr guard` verifies the A38 report, releases held fork runs of `ci.yaml`, and sets ready; never checks out the PR code                                                                                                                                                                                                                                                                                     |
| `visual-baselines.yaml` | `workflow_dispatch`, and a push that changes this file                            | Regenerate Linux Chromium baselines, upload the artifact, and do not gate a pull request                                                                                                                                                                                                                                                                                                                       |

No workflow of this repository builds or deploys an image, and none is pushed to
a registry. The operator's separate infrastructure repository pins one full
commit SHA of `main`; a rollout there builds the image for `linux/arm64` from
this repository's `Dockerfile` at that commit and starts it. A merge into `main`
therefore reaches production only with a new pin. That build passes the
build-args `APP_VERSION` and `NEXT_PUBLIC_BUILD_ID` (both the pinned commit) and
`NEXT_PUBLIC_BREEZ_API_KEY`. DEV and staging have no deployment at present.

## Breez SDK Spark

The app reads the key as `NEXT_PUBLIC_BREEZ_API_KEY` through `getBreezApiKey()`.
It is inlined at `next build`. Unset or empty disables the in-app wallet. It
is the only wallet, so members then cannot pay from the app: the pay sheets say
that the wallet is not available here. Local use:
`NEXT_PUBLIC_BREEZ_API_KEY=<key> npm run dev`. Playwright and CI builds leave
it unset.

The production build passes the key as the Docker build-arg
`NEXT_PUBLIC_BREEZ_API_KEY`, which `next build` bakes into the app. The key
comes from the operator's deployment configuration, not from this repository,
and that build stops when it is missing. Use the production key only for
production. No workflow of this repository reads a Breez key.

## Related repos

- [`21gifts/api`](https://github.com/21gifts/api) — Backend service + canonical project docs
