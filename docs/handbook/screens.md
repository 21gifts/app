# Screens

Every variant below is captured in all four Linux Chromium combos (desktop/mobile × light/dark). Markdown images are the desktop-light shot. The other combo PNGs are visual-test baselines only.

**Signed-in header.** Signed in means the wallet's recovery phrase is in this tab's memory, except for accounts that cannot hold a wallet. After reload, in a new tab, or after reopening the app, a valid stored session without that phrase counts as signed out. The central `OnboardingGate` keeps the visitor on the requested path and shows the ordinary login card in place of every signed-in screen; **Log in** refreshes the session and derives the phrase with that passkey prompt, which asks only for the account's wallet passkey (`allowCredentials`), asking for the seed passkey again only when another passkey signed in. For a held-back session the card greets the member (**Welcome back, {name}**, the name or else the username) above **Log in with your device**, shows the muted line **Confirm to open your wallet** directly above **Log in**, keeps **Log in**, the quiet text link **Recover account via Social Recovery** (to `/recover`) under it from the start, as on `/login`, and **New to 21.gifts?** / **Open a new account**, and has no **Log out**. When the prompt for the wallet passkey ends without an answer (dismissed, or that passkey is not on this device; the browser does not tell these apart), `login.heldPasskeyMissed` stands above **Log in** (variant held-session-passkey-missed on `/welcome`) and the next **Log in** offers every passkey: whichever passkey answers it decides the account, and a different account (or a new one) replaces the held session. No-PRF shows `wallet.prfUnsupported` above **Log in**; the passkey of an unfinished social recovery (authenticate finish 409 `recovery_pending`) shows `login.recoveryPending` there and **Recover account via Social Recovery** directly under **Log in** as a secondary control in place of the quiet link (variant held-session-recovery-pending on `/welcome`); a cancelled prompt that offered every passkey or any other failure shows `login.error` there and stays on the card. While the login card shows, the signed-in Menu is absent. The guest-allowed `/welcome`, `/statistics`, and `/habit-tracker` show this card too, without their **Log in** link; only a visitor without any stored session sees their signed-out view. One-time wallet setup is not part of this gate and may continue in the background. Every signed-in screen with the Menu (`SignedInChrome`) shows one Menu button top-right (the three-line icon only, no visible word; its accessible name is **Menu**), and left of it, while the wallet is open and its balance is known, the balance as small plain text (₿ over the default fiat from the current spot, not a stored charge; no wallet button, no pill) that opens `/wallet`. While the balance is on its way (the wallet opens, or failed to open and is opened again in the background) a skeleton of the same size stands in its place; without a wallet, or after a failure that is not retried, nothing shows there. When a payment arrives while the app is open, that balance turns green for a moment with the amount under it, and a banner slides down at the top: **You received ₿…** with the current spot under the bitcoin when a rate is loaded; tapping it opens `/wallet`, the X closes it, and it goes away by itself after six seconds. Any signed-in page opened with `?move=1` opens the move-funds flow (also after signing in first, when the link was opened signed out); while that flow is open the **Menu** cannot be opened, also not by keyboard, and signing out drops a request still waiting so it never opens for the next member. Open, the Menu starts with the account header (`MenuAccountHeader`): the profile photo or the name's initial, the name and `@username` (together one link to `/profile` that closes the Menu, once the account is loaded), and in the top-right corner the wallet balance small (₿, with the default fiat from the current spot under it; a link to `/wallet`; two skeleton bars while the wallet opens; nothing while it has failed or is not available); there is no row of Received, Given, or post totals. When a repayment is payable, a row below the header's first row shows **Loan repayment due today** and the stored fiat figures together with the payable bitcoin when every payable loan was defined in fiat, with each currency summed and joined in first-seen order (for example **₱30.00 + $3.00 · ₿1'000**), otherwise **₿X** with the current spot beside it, or **You're behind on your loan** and that amount in red, plus **Send**; **Send** closes the Menu and opens `/loans/repay`. The row is absent when nothing is payable. Opened right after a page load, while the stored session is still being checked, the header already has its final size: a skeleton circle for the photo and skeleton bars for the name and `@username`, so **Home** and the rows under it do not move when the account arrives. The photo starts loading when the header chrome mounts, not when the Menu opens, and is kept for the session, so it is usually there on the first open. A divider follows, then **Home** and **Balance** (`/wallet`) as the first two rows. On a phone the open Menu is a sheet that ends above the page footer (Receive / Send or a page button) and scrolls by itself, so its last row (the version line) is reachable while the page behind stays put. The page frame uses a tighter inset (`px-3 py-2`, `px-2` below 360px) and the frame rows `px-5`, so the header fits at 320px.

**Role hierarchy.** Ranks are basis 0, verified 1, director 2, moderator 3, fond 4, software_developer 5, initiator 6, founder 7 (the same ranks as the api). The director (film director) is a member of the closed Moderators group (`isModeratorGroupMember`, at least director) but has no moderator permission: every staff screen and tool stays `roleAtLeast(role, 'moderator')`, so a director sees `/moderate` forbidden, no **Moderation** Menu row, no **Moderator functions**, no delete controls, and no inbox origin filter, and gets the Menu row **Moderators chat group** to `/moderate/group` instead. `fond` inherits every moderator right. The software developer is above fond and below initiator, is in the moderators' group, has every moderator permission, and cannot edit the daily payout roster. A named minimum means that rank or any higher rank, and an equal rank meets it. Every viewer permission check, including the daily payout roster (`canEditDailyPayoutRoster`), is a `roleAtLeast` minimum (`src/lib/roles.ts`); an equality test on the viewer's role is a defect. Do not write "moderator or initiator" or „Moderator oder Initiator“; permission checks name the minimum rank only.

## Screen: /

- **URL:** `/` — public marketing landing (no auth gate).
- **What the user sees:** Dark 21.gifts header with the wordmark top-left (`/` when unsigned, `/welcome` when a session is hydrated) and no back arrow, whatever this tab showed before, and a language switcher. The hero offers **Ask for help** (`/login`) first and **Send help** (the localized `/donate`) second, with a labeled non-interactive preview of a post. Directly under the hero, the `HomeShops` block uses the same paper, ink, and card tokens as How it works. It lists the listed 21.gifts shops from the public shop list (`GET /forum/messages/shops/public`); every one of them is paid in Bitcoin over Lightning, so there is no blockchain, asset, or activity filter. The Country filter appears only when the shops are in more than one country. Map and Table use `SegmentedControl`. The map clusters overlapping pins, draws every pin in the same color, draws no road-number shields, and the table sorts from its column headers. Below `sm`, the table shows Name and Location, with the country stacked below the name when the Country column exists. From `sm`, Country is a separate sortable column. Each shop name links to `/{npub}` on this site, and a shop with a photo shows it at the top of its map popup. Then How it works, discovery, Why, Happyland (four photographs, an unlinked source paragraph, and three observations), support for the 21.gifts project at the platform account's own address (shown only when the build names that account; distinct from `/donate`), and the FAQ with only one answer open at a time. **Install app** appears in the header and after Send help only for iPhone Safari/Chrome/Firefox/Edge (not standalone, not in-app) or when Chromium fires `beforeinstallprompt`; idle visual snapshots stay without it because the control renders `null` until after mount detection.
- **Actions:** Read the pitch, change language, open login, open Send help, optionally install the app (Chromium prompt or iPhone three-step Share sheet), jump to in-page sections, open About, open Stats, open Legal & Privacy, open Terms of Use, open the Handbook.
- **Calls:** `Home` (`src/app/(marketing)/page.tsx`) inside `MarketingLayout`, `LanguageSwitcher`, `PwaInstall`, `HappylandSection`, `HappylandPhoto`, `HomeMain`, `HomeShops`, `ProfileChromeLeft`.

### Variant: default

Desktop/wide layout (from 1024px): section nav is visible in the header (How it works, Happyland, Why, FAQ, About 21.gifts, Stats, Handbook, Log in). Happyland links to the language home plus `#happyland`, including from other marketing pages, and leaves space below the sticky header for the section heading. No hamburger. No back arrow in the header.

![21.gifts home](images/root.png)

### Variant: mobile-nav

Captured at desktop and mobile. Below 1024px the header shows the Menu button; open it to reveal the same links stacked, with Happyland immediately after How it works. Tapping Happyland closes the menu and scrolls to the existing place portrait. On desktop this is the landing without the hamburger.

![21.gifts home mobile nav](images/root-mobile-nav.png)

### Variant: language-open

Open the language switcher in the marketing header. Custom listbox (rounded panel, endonym rows with a check on the current locale) — not OS chrome.

![21.gifts home language](images/root-language.png)

### Variant: faq-account-open

The first question is open: **Do I need an account to see the forum?** The answer says you can read the forum without an account, but need to sign in to react with an amount or write something. To receive Bitcoin donations yourself, you use your own you@21.gifts wallet in this app.

![21.gifts home FAQ account open](images/root-faq-account-open.png)

### Variant: faq-share-open

The second question is open: **Does 21.gifts keep any of my donation?** The answer says 21.gifts keeps no share. A wallet or the payment network may still charge its own fees.

![21.gifts home FAQ share open](images/root-faq-share-open.png)

### Variant: faq-password-open

The third question is open: **Does 21.gifts store my password?** The answer says you do not create a password for 21.gifts. Your access stays on your device or in its sync. Once you set up Social Recovery, 21.gifts keeps one encrypted part of your 12 words, which alone opens nothing. Never share recovery words with anyone.

![21.gifts home FAQ password open](images/root-faq-password-open.png)

### Variant: faq-device-open

The fourth question is open: **What if I lose my device?** The answer says you can restore your account with your 12 words, or with Social Recovery if you set it up, and to set up Social Recovery under Account security in the menu.

![21.gifts home FAQ device open](images/root-faq-device-open.png)

### Variant: faq-recipient-open

The fifth question is open: **Who receives the Bitcoin?** The answer says the person who wrote the post. A reaction with an amount sends the Bitcoin to that person's wallet address.

![21.gifts home FAQ recipient open](images/root-faq-recipient-open.png)

### Variant: faq-bitcoin-open

The sixth question is open: **Why Bitcoin?** The answer says you can send even small amounts directly to the chosen wallet address. 21.gifts does not hold the donation. Your wallet provider may charge fees.

![21.gifts home FAQ bitcoin open](images/root-faq-bitcoin-open.png)

### Variant: faq-taxes-open

The seventh question is open: **Is this regulated, and how do taxes work?** The answer says 21.gifts does not hold the donation. Which rules and taxes apply depends on where you live and your situation.

![21.gifts home FAQ taxes open](images/root-faq-taxes-open.png)

### Variant: faq-sat-open

The eighth question is open: **What does ₿1 mean here?** The answer says that on 21.gifts, ₿1 means one sat, the smallest Bitcoin unit. One Bitcoin has 100 million sats.

![21.gifts home FAQ sat open](images/root-faq-sat-open.png)

### Variant: install-open

The hero **Install app** button on iPhone opens the dialog **Add 21.gifts to your Home Screen**.

![21.gifts home install](images/root-install-open.png)

### Variant: shops-table

The shops block under the hero is on the table. The Country filter and a Map/Table control are shown with Table selected; on a phone the control sits above the filter, and on a wider screen the filter comes first. With this fixture the columns are Name, Location, and Country. There is no Shop, Activity, or Tech provider column.

![21.gifts home shops table](images/root-shops-table.png)

### Variant: shops-country-open

The Country list is open. The option Philippines is visible. Kenya is listed. Switzerland is not, because no loaded shop is in Switzerland. Map stays selected. Map tiles are hidden.

![21.gifts home shops country open](images/root-shops-country-open.png)

### Variant: shops-country-selected

The shops block under the hero is on the table. The Country filter and a Map/Table control are shown with Table selected; on a phone the control sits above the filter, and on a wider screen the filter comes first. The Country combobox shows Philippines, the localized country name.

![21.gifts home shops country selected](images/root-shops-country-selected.png)

### Variant: shops-sorted-desc

The table is sorted by Location, descending. The Location column header has aria-sort descending, and its triangle points down. Name is not the active sort column.

![21.gifts home shops sorted descending](images/root-shops-sorted-desc.png)

### Variant: shops-sorted-name-desc

The table is sorted by Name, descending. The Name column header has aria-sort descending, and its triangle points down. Location is not the active sort column.

![21.gifts home shops sorted by name descending](images/root-shops-sorted-name-desc.png)

### Variant: shops-sorted-location-asc

The table is sorted by Location, ascending. The Location column header has aria-sort ascending, and its triangle points up. Name is not the active sort column.

![21.gifts home shops sorted by location ascending](images/root-shops-sorted-location-asc.png)

### Variant: shops-sorted-country-asc

The table is sorted by Country, ascending. From `sm`, the Country column header has aria-sort ascending, and its triangle points up. On phones the Country column is hidden; the rows remain in ascending country order, shown by the country lines under each name. Name is not the active sort column.

![21.gifts home shops sorted by country ascending](images/root-shops-sorted-country-asc.png)

### Variant: shops-sorted-country-desc

The table is sorted by Country, descending. From `sm`, the Country column header has aria-sort descending, and its triangle points down. On phones the Country column is hidden; the rows remain in descending country order, shown by the country lines under each name. Name is not the active sort column.

![21.gifts home shops sorted by country descending](images/root-shops-sorted-country-desc.png)

### Variant: shops-marker

Map stays selected. The shop marker is open and shows the cover photo and the name Sample as a link. Map tiles are hidden.

![21.gifts home shops marker](images/root-shops-marker.png)

### Variant: shops-marker-no-photo

Map stays selected. The shop marker is open and shows the name North as a link, without a photo. Map tiles are hidden.

![21.gifts home shops marker without a photo](images/root-shops-marker-no-photo.png)

### Variant: shops-cluster

Map stays selected and is zoomed out. Three Manila shops share one cluster button labelled 3 shops. The Nairobi shop stays its own pin. Map tiles are hidden.

![21.gifts home shops cluster](images/root-shops-cluster.png)

### Variant: shops-pins

Map stays selected after the cluster is opened. The three Manila shops are separate pins inside the frame. The Nairobi shop is also its own pin and sits outside this frame. The 3 shops cluster button is gone. This is a different state from the zoomed-out cluster: those shops are drawn as individual pins. Map tiles are hidden.

![21.gifts home shops pins](images/root-shops-pins.png)

### Variant: shops-attribution

Map stays selected. The attribution control is open and shows MapLibre. Map tiles are hidden. The shop pin stays visible.

![21.gifts home shops attribution](images/root-shops-attribution.png)

### Variant: shops-loading

The shop list request has not finished, so the Country filter is not shown yet. The heading is These shops accept Bitcoin through 21.gifts. Map stays selected. The place-list error is not visible. No locations published yet is not visible. The map pane is visible and masked.

![21.gifts home shops loading](images/root-shops-loading.png)

### Variant: shops-error

The shop list answers status 503. Map stays selected. The alert says Could not load places. Please try again. Try again is visible. No locations published yet is not visible. The map is masked.

![21.gifts home shops error](images/root-shops-error.png)

### Variant: shops-map-failed

The MapLibre script is aborted, the same way as the behavior test. Table is selected and the load error Could not load places. Please try again. is visible.

![21.gifts home shops map failed](images/root-shops-map-failed.png)

### Variant: shops-empty-map

The shop list is empty. No locations published yet is visible. No filter is shown. The map stays visible and is masked.

![21.gifts home shops empty map](images/root-shops-empty-map.png)

### Variant: shops-empty-table

The shop list is empty and Table is selected. No locations published yet is visible. There is no Sample shop row. No filter is shown.

![21.gifts home shops empty table](images/root-shops-empty-table.png)

### Variant: shops-filters-hidden

The loaded shops are all in one country, so no filter combobox is shown. Table is selected. The columns are Name and Location.

![21.gifts home shops filters hidden](images/root-shops-filters-hidden.png)

## Screen: /legal

- **URL:** `/legal` — imprint and privacy. `/legal.html` permanently redirects here.
- **What the user sees:** Dark 21.gifts header with one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (the localized public home when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow) and a language switcher, Legal Notice (Switzerland; a line that using 21.gifts is governed by the **Terms of Use**, linked to `/terms`) and Privacy Policy (the website runs no advertising and loads no analytics scripts; `locale` only after a language choice or to mirror the account language; `fiat` only as CHF/EUR/USD/PHP after a currency choice or to mirror the account currency; choosing `numberFormat` writes its cookie and absent means Swiss `10'000.23`; choosing light/dark writes `theme` and System removes it; a logged-in session token is stored in `localStorage`; a Social Recovery part kept for another member is encrypted in the browser with a key from the keeping member's own 12 words and stored with their account, unreadable to 21.gifts, until they delete it; while an account is recovered or a balance moved the 12 recovery words and the shares stay only in the open tab's memory; Cloudflare TLS; login on this origin; with Social Recovery set up, 21.gifts stores one of the three parts of the 12 recovery words, encrypted, with the account for the current wallet and each previous wallet until it is removed (one part alone opens nothing, any two together open the wallet, and the application never shows or sends 21.gifts' part), and after a recovery it keeps the previous wallet's key and address until it is removed and reads that wallet's balance by its address from a public blockchain explorer; **Wallet and payment data**: 21.gifts sees the balance and the complete transaction history of the in-app wallet, and the paragraph links **Wallet and data** to `/terms#wallet-and-data` for how that data is used, who in the team may see it, and what may be published). There is **no published email**; contact is in-app only via `/contact` after login. Legal body copy stays English.
- **Actions:** Change language. Signed-out choices remain cookie-only and do not write an account. Read the legal body. Open **Open the app** (`/contact`). Open **Terms of Use** (`/terms`) or **Wallet and data** (`/terms#wallet-and-data`). Header **Log in** goes to `/login`.
- **Calls:** `LegalPage` inside `MarketingLayout`, `LanguageSwitcher`.

### Variant: default

The only state: imprint plus privacy, marketing chrome.

![21.gifts legal](images/legal.png)

## Screen: /terms

- **Purpose:** Public Terms of Use of 21.gifts.
- **URL:** `/terms` — public marketing page (no auth gate). Linked from `/legal`, the marketing footer, and the last chapter of `/setup/rules`.
- **What the user sees:** Dark 21.gifts header with one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (`/` when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow) and a language switcher, heading **Terms of Use**, the muted line **Last updated: 6 October 2026**, the section heading **Wallet and data** (anchor `#wallet-and-data`), and five numbered clauses, each opening with a short bold heading: **Self-custody**, **Access to wallet data**, **Analysis of spending**, **Access by the team**, **Public assessments**. All copy comes from the catalog in the visitor's locale (German, English, Spanish, or Filipino).
- **Actions:** Change language. Read the clauses. Header **Log in** goes to `/login`.
- **Calls:** `TermsPage` inside `MarketingLayout`, `LanguageSwitcher`.

### Variant: default

The only state: title, last-updated date, the **Wallet and data** heading, and the five numbered clauses, marketing chrome.

![21.gifts terms of use](images/terms.png)

## Screen: /about

- **Purpose:** Public foundation of the house — three convictions and Matthew 10:8.
- **URL:** `/about` — public marketing page (no auth gate).
- **What the user sees:** Dark 21.gifts header with one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark and a language switcher (wordmark the localized public home when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow), kicker **The idea**, heading **What 21.gifts stands for**, a short lead, the Matthew 10:8 verse, then three numbered convictions (Giving is part of faith with 1 John 3:18; Directly from person to person; Why Bitcoin?) and **Go to the forum** (`/welcome`). Visitor copy comes from the catalog.
- **Actions:** Change language. Read the convictions. Open **Go to the forum** (`/welcome`). Header **Log in** goes to `/login`.
- **Calls:** `AboutPage` inside `MarketingLayout`, `LanguageSwitcher`, `ButtonLink`.

### Variant: default

The only state: three convictions, verse, and forum CTA, marketing chrome.

![21.gifts about](images/about.png)

## Screen: /stats/[day]

- **URL:** `/stats/YYYY-MM-DD` — public list of outbound donations that UTC day. Invalid dates 404.
- **What the user sees:** Dark 21.gifts header with one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (wordmark the localized public home when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow), an **All stats** link to `/stats` (not a second back control), heading **Donations on {day}**, a **UTC day** date input, then either the donation table (Time, Recipient, ₿, selected fiat code) with a FiatPicker **only when unsigned**, empty copy **No donations recorded on this day.**, **Loading…**, or **Try again**. Signed-in visitors still see preferred-fiat amounts and cannot change the code here. Summary `{n} donation(s) · ₿ · formatFiatDisplay(total, preferred fiat, numberFormat)`. Stats body copy stays English.
- **Actions:** Pick another UTC day in the date input (navigates to `/stats/{next}`). When unsigned, pick CHF | EUR | USD | PHP on FiatPicker (writes cookie `fiat`). Open **All stats**. Change language. Number format is a signed-in `/settings` Display row next to theme, not Menu chrome, and not on this public header. Header **Log in** goes to `/login`.
- **Calls:** `GiftDayPage`, `DayLoader`, `GiftDayTable`, `FiatPicker`, `fetchGiftDay` (`GET /gifts?day=`).
- **Auth:** None.

### Variant: default

Loaded day with at least one donation row (recipient **alice**).

![21.gifts donations on a day](images/stats-day.png)

### Variant: empty

No donations that UTC day. Copy **No donations recorded on this day.**

![21.gifts empty day](images/stats-day-empty.png)

### Variant: loading

Waiting on `GET /gifts`. Copy **Loading…**

![21.gifts day loading](images/stats-day-loading.png)

### Variant: error

Fetch failed. Button **Try again**.

![21.gifts day error](images/stats-day-error.png)

## Screen: /stats

- **URL:** `/stats` — public donation totals, a posts total, and self-reported wallet totals (no auth gate).
- **What the user sees:** Dark 21.gifts header with one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (wordmark the localized public home when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow) and a language switcher, heading **Donations**. When post stats load, a **Posts** total sits above the donation cards: living notes and replies counted together, hidden notes excluded, with a bar on each UTC day that has posts and a gap where a day has none. When wallet stats load, a **Wallets** section sits directly after **Posts** and before the gift tiles: tiles **In wallets** (BIP-177 **₿** of `totalSats` over the preferred-fiat spot in the same two-line layout as **Total spent**) and **Wallets with balance** (`fundedWalletCount`), the caption that this is the total of all 21.gifts wallets at the end of each UTC day as reported by the wallets themselves and that the fiat figures use today's spot rather than the day's price, and a line/area chart of `balanceOverTime[].totalSats` with ₿ ticks. Each chart point's `<title>` is the day, ₿, and the same spot fiat; bitcoin stands alone only while no spot is available. The wallet chart uses the gift chart's drawing, axes, and accent paint but has no `/stats/{day}` links (those are gift days). A single day is a horizontal line; an empty series omits the Wallets section, like a failed fetch. When the Wallets section is shown, **See how the wallet is used** links to `/stats/wallet`. A failed post or wallet fetch omits only its own block and still shows the gift diagrams. Four KPI cards (total spent as BIP-177 **₿** plus the selected fiat, donations, people, period), a FiatPicker (CHF | EUR | USD | PHP) above the cards **only when unsigned**, then diagrams: **Total spend over time** (one cumulative chart; days with spend are markers on the series, not a wrapping date list) and **By month**. Each diagram has a `SegmentedControl tone="gift" shell="dark"` ₿ | selected fiat control that defaults to ₿; over time switches the series, and month bars rescale with the selected unit while each label shows only that unit. A missing fiat amount on a month label is an em dash when fiat is selected. Signed-in visitors still display and scale with the preferred code and cannot change it here. Empty database copy: **No donations recorded yet.** Stats body copy stays English.
- **Actions:** Change language. Read the posts total, the wallet totals and chart, and the donation charts. Open a spend day (`/stats/{YYYY-MM-DD}`) from **Total spend over time** by clicking a day with spend. The wallet chart has no day links. Open **See how the wallet is used** (`/stats/wallet`) when the Wallets section is shown. When unsigned, pick CHF | EUR | USD | PHP on FiatPicker (writes cookie `fiat`). Switch **Total spend over time** and **By month** between ₿ and the selected fiat. **By month** labels show only the selected unit. Header **Stats** stays on this page; **Log in** goes to `/login`.
- **Calls:** `StatsPage`, `StatsLoader`, `StatsDashboard`, `FiatPicker`, `useSpotRate` (same-origin `GET /fx/spot` for the wallet fiat), `fetchGiftStats` (same-origin `GET /gifts/stats`), `fetchPostStats` (same-origin `GET /messages/stats`), `fetchWalletStats` (same-origin `GET /wallets/stats`), `LanguageSwitcher`.

### Variant: default

Loaded stats. **Posts** shows notes and replies as one total, with a bar on days that have posts and a gap on days that have none. One cumulative over-time chart is visible. Scale defaults to ₿. **By month** labels show only the ₿ amount.

When `GET /wallets/stats` fails, the **Wallets** section is omitted and the page is this default `/stats` variant. The e2e mock answers `/wallets/stats` with 503 by default, so every `/stats` variant except `wallets` and `wallets-no-rate` shows this state.

![21.gifts stats](images/stats.png)

### Variant: usd-scale

Inverted ranking fixture (June tall in ₿ / short in USD, July the reverse). **Posts** stays the same notes-and-replies total. Scale switched to USD on **Total spend over time** and **By month**. **By month** labels show only the USD amount.

![21.gifts stats USD scale](images/stats-usd-scale.png)

### Variant: wallets

Loaded gift and post stats plus the self-reported wallet series. **Wallets** shows **In wallets** ₿89'096 over **$89.10**, the current spot in the visitor's currency rather than a day's price, **Wallets with balance** 32, the UTC-day caption, the link **See how the wallet is used** to `/stats/wallet`, and the ₿ line/area chart with no gift-day links. Each point tooltip is the day, ₿, and the same spot fiat.

![21.gifts wallet stats](images/stats-wallets.png)

### Variant: wallets-no-rate

Loaded gift and post stats plus the self-reported wallet series. **Wallets** shows **In wallets** ₿89'096 with no fiat line because no spot rate is available, **Wallets with balance** 32, the UTC-day caption, the link **See how the wallet is used** to `/stats/wallet`, and the ₿ line/area chart with no gift-day links. Each point tooltip is the day and ₿ only.

![21.gifts wallet stats without spot](images/stats-wallets-no-rate.png)

### Variant: empty

Zero donations and zero posts. **Posts** shows 0 with no bars. KPI zeros and **No donations recorded yet.**

![21.gifts stats empty](images/stats-empty.png)

### Variant: loading

Waiting on `GET /gifts/stats`. Copy **Loading…**

![21.gifts stats loading](images/stats-loading.png)

### Variant: error

Fetch failed. Copy **Could not load donation stats. Please try again.** and **Try again**.

![21.gifts stats error](images/stats-error.png)

## Screen: /stats/wallet

- **URL:** `/stats/wallet` — public aggregates of how the in-app wallet is used since the production release (no auth gate, no person, account, or payment).
- **What the user sees:** Same dark marketing frame as `/stats`: one top-left arrow, wordmark, language switcher, heading **Wallet usage**. Under it, the release instant and the as-of time (or a line that figures have no as-of time), then one takeaway: payments since release, active wallets, and how many times as often the forum is paid per day as in the 28 days before. Six tiles: **Payments**, **Volume** (₿ over the preferred fiat, or ₿ alone when no spot is available), **Wallets** (wallets with a balance from `GET /wallets/stats`, plus sending wallets; the balance count is omitted when that fetch fails), **Forum payments per day** (after · before), **Paid till charges**, and **Tondo fund balance** (end of the last day, computed from fund flows starting at 0 on the release day). Then, in order: **Payments per day by purpose** (stacked bars of payment counts, one colour per purpose whose count is above 0 on any day, including a purpose paid 0 sats; legend; tooltip per day with the count and the sats plus spot fiat), **Forum payments before and after the release** (gifts and hearts, release line), **Shop till: charges created and paid** (created muted, paid on top, release line), **Payment sizes** (one bar per bucket, count labels, sats in the tooltip), **Time of day (Manila, UTC+8)** (24 bars), and **Wallets per day** only when wallet stats loaded and the series from the release day is non-empty (line = wallets with a balance, bars = active wallets that day). **Where the money comes from and where it goes** has a **Day** `FilterMenu` (**All days**, then each UTC day, newest last; the control sits on a rounded `bg-paper` plate with padding, inside `scheme-light` with the light app tokens pinned by the homepage shops filters) and an Amount/Count switch shared by two diagrams, **Tondo fund** and **Member wallets (all together)**. Each diagram stays the three-column SVG while its container is at least 520 px wide. Below that it is a **Where from** list, the account with the shared-scale total, and a **Where to** list: the same nodes and order, body text at `text-sm` or larger, and a horizontal bar on the shared scale in the purpose colour (balance rows muted and last; a balance of exactly 0 adds no row). Then **All flows** over every day (from, to, purpose, payments, sats, fee), sorted by sats descending: a table from the `sm` breakpoint up, and below `sm` one stacked entry per flow (**From → To** and the purpose, then payments, sats with fiat when a spot exists, and fee) that does not break words. A closed **How these numbers are made** explains that a payment is counted once, diagram balances start at 0 on the release day, the headline balance on `/stats` can lag, the Tondo fund pays daily, moderator and welcome gifts, days are UTC, and the time-of-day chart is Manila time. Stats body copy stays English. There is no FiatPicker.
- **Actions:** Change language. Read the tiles, charts, diagrams, and table. Open the **Day** list. Choose **All days** or one UTC day. Switch **Amount** / **Count**. Open **How these numbers are made**. Hover or focus a flow ribbon, or a row of the narrow diagram, to read its status line. Header **Stats** stays on `/stats`; this page is not a second back control. **Log in** goes to `/login`.
- **Calls:** `WalletUsagePage`, `WalletUsageLoader`, `WalletUsageDashboard`, `FilterMenu`, `WalletFlowDiagram`, `accountBalances`, `OverTimeChart`, `formatCount`, `fetchWalletUsage` (same-origin `GET /wallets/usage`), `fetchWalletStats` (same-origin `GET /wallets/stats`), `useSpotRate` (same-origin `GET /fx/spot`), `LanguageSwitcher`.

### Variant: default

All days, Amount. Tiles include 661 payments, volume ₿1'875'089 over $1'875.09, 48 wallets with a balance and 33 sending, forum pace 110 after · 3 before, 84 paid till charges, and Tondo fund balance ₿425'057 over $425.06. **Payments per day by purpose** is the stacked chart. Both flow diagrams and **All flows** are visible. **How these numbers are made** stays closed.

![21.gifts wallet usage](images/stats-wallet.png)

### Variant: day

Day 2026-11-10, still Amount. The **Tondo fund** diagram shows **Balance at start of day**. **All flows** still covers every day.

![21.gifts wallet usage one day](images/stats-wallet-day.png)

### Variant: day-open

The **Day** list is open. The option **2026-11-10** is visible. **All days**, **2026-11-09**, **2026-11-11**, and **2026-11-12** are listed. **Amount** stays selected. The menu sits on a paper plate.

![21.gifts wallet usage day list open](images/stats-wallet-day-open.png)

### Variant: count

All days, Count. Flow ribbons use payment counts. **Balance at start of day**, **Balance at end of day**, and **Fees** are absent.

![21.gifts wallet usage by count](images/stats-wallet-count.png)

### Variant: error

`GET /wallets/usage` failed. One line: **Could not load wallet usage. Please try again.** No **Try again** button. No charts.

![21.gifts wallet usage error](images/stats-wallet-error.png)

### Variant: loading

Waiting on `GET /wallets/usage`. Copy **Loading…**

![21.gifts wallet usage loading](images/stats-wallet-loading.png)

### Variant: method

All days, Amount, with **How these numbers are made** open. The note says wallet payments are counted once, flow balances start at 0 on the release day, the `/stats` headline balance can lag, the Tondo fund pays daily, moderator and welcome gifts, days are UTC, and the time-of-day chart is Manila time.

![21.gifts wallet usage method](images/stats-wallet-method.png)

### Variant: no-rate

All days, Amount, with wallet stats loaded and no spot. Volume and the Tondo fund balance show ₿ only. $1'875.09 is absent. **Wallets per day** is visible.

![21.gifts wallet usage without spot](images/stats-wallet-no-rate.png)

### Variant: no-wallets

All days, Amount. `GET /wallets/stats` failed, so **Wallets per day** is absent. Sending wallets still show 33 sending. The other charts stay.

![21.gifts wallet usage without wallet stats](images/stats-wallet-no-wallets.png)

## Screen: /trust-chain

- **URL:** `/trust-chain` — signed-in Trust Chain. Same onboarding gate as `/welcome` (`OnboardingGate screen="welcome"`). JSON is `/trust/graph` (Next.js forbids `route.ts` beside this page). Any logged-in completed account may view (not staff-only).
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` (the arrow returns to the previous in-app view, or `/welcome` when this tab has none; wordmark → `/welcome`), and Menu, inside the rounded sheet). Fill `AppShell` (`align="start"`). Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Trust Chain**, a short lead that says to click a person to load everyone linked to them and drag a person to move them, then a chain that starts with the founder. Clicking a person loads one hop of stored links (never the whole thousand-person graph at once). One next person sits to the right; several people hanging off one person stack top to bottom by descending role rank (founder, initiator, software developer, fond, moderator, director, then verified). Dragging a person moves that block; already-placed people keep their spot when a hop arrives. Below the diagram, seven short explanations: **Verified**, **Director**, **Moderator**, **Fond**, **Software Developer**, **Initiator**, and **Founder** (a director is in the closed Moderators group but has no moderator permission, and the role is set directly with no proposal step, `trustChain.explainDirector`; a fond pays the daily gifts from the 21.gifts fund; a software developer builds 21.gifts and is in the moderators' group; `software_developer` ranks above `fond` and below `initiator`; every permission whose minimum is at or below `software_developer` applies; the daily payout roster needs at least `initiator`; an initiator is named directly, with no proposal step; catalogs `trustChain.explainFond`, `trustChain.explainSoftwareDeveloper`, and `trustChain.explainInitiator`). Empty copy: **No one is on the Trust Chain yet.** Loading copy: **Loading…**. Error copy plus **Try again**.
- **Actions:** Click a person to load who they met or appointed. Drag a person to rearrange. Modifier-click a person to open the member card (`/members/{id}`). The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `TrustChainPage`, `TrustChainLoader`, `TrustChainScreen`, `TrustChainDiagram`, `layoutTrustChain`, `mergeTrustChain`, `fetchTrustChain` (same-origin `GET /trust/graph` and `GET /trust/graph?around=`), `SignedInChrome`, `OnboardingGate`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`.

### Variant: default

Founder seed **Cyrill** only. Lead tells the visitor to click a person to load everyone linked to them. Under the diagram the seven explanations: **Verified**, **Director**, **Moderator**, **Fond**, **Software Developer**, **Initiator**, and **Founder**.

![21.gifts Trust Chain](images/trust-chain.png)

### Variant: expanded

Click **Cyrill**, then **Severin**. The chain grows left to right: Cyrill appointed Severin, who verified Ada and Bob. The seven explanations stay under the diagram: **Verified**, **Director**, **Moderator**, **Fond**, **Software Developer**, **Initiator**, and **Founder**.

![21.gifts Trust Chain expanded](images/trust-chain-expanded.png)

### Variant: empty

Zero nodes. Copy **No one is on the Trust Chain yet.**

![21.gifts Trust Chain empty](images/trust-chain-empty.png)

### Variant: loading

Waiting on `GET /trust/graph`. Copy **Loading…**

![21.gifts Trust Chain loading](images/trust-chain-loading.png)

### Variant: error

Fetch failed. Copy **Could not load the Trust Chain. Please try again.** and **Try again**.

![21.gifts Trust Chain error](images/trust-chain-error.png)

### Variant: hop-error

Founder seed is on screen. Clicking that person fails the hop fetch. The diagram stays; the same error copy and **Try again** sit above it. Retry re-fetches that hop without re-fetching founder seeds; the banner stays gone only if the hop succeeds.

![21.gifts Trust Chain hop error](images/trust-chain-hop-error.png)

## Screen: /wallet

- **URL:** `/wallet` — signed-in wallet home, with a **Send** view and a **Receive** view on the same page. The recovery phrase is a separate page. When the in-app wallet is enabled by configuration and the account can produce a phrase (`walletRequired` with a `passkeyCredentialId`), the balance block sits in the centre of the home view.
- **What the user sees:** Fill `AppShell` with profile chrome left and **Menu** right. The wallet is already open here. Open **Menu** (see **Signed-in header**) for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. The heading **Wallet** is for screen readers only. While the account has no recovery phrase yet (no `passkeyCredentialId`), the home card ends with a small muted link **Back up your wallet** to **Account security** (`/security`); once the account has a phrase there is none. **Home:** with the wallet configured for an eligible account, the balance region **Balance** sits large in the centre with connecting, ready, and error states only. Connecting shows **Downloading wallet…** while the wallet code is still being downloaded (it can take a while on slow mobile data and is never cut off; a download that breaks is restarted up to two times), then **Opening your wallet…**; ready shows the Bitcoin balance as a large figure with the default fiat in small type under it once a usable rate is loaded (without a usable rate, only the Bitcoin figure). That holding is the current spot (`satsToFiatAmount`), not a stored charge; error shows a sentence and **Try again**. A visitor whose stored session has no phrase in this tab sees the login card in place of this entire page on the same `/wallet` path, so no wallet heading, balance, history, or footer actions show until login opens the wallet. One-time setup is separate and runs in the background; until verification finishes the balance stays connecting. If all quiet setup retries fail, the balance instead shows the alert **Your wallet could not be set up yet.** with a secondary **Try again** button; **Receive** and **Send** stay in place and enabled. A reload, a new tab, or reopening the app clears the tab-only phrase and brings back the in-place login card. Moving inside the app does not: the top-left arrow, the **Menu**, and in-app links open the next view client-side in the same document, so the wallet stays open and a payment does not ask for the passkey again. Without configuration there is no balance region. While the wallet is ready, the member's loan card sits between the balance and the **Payments** list whenever a loan is still collecting or being repaid. It has the same funding and due anatomy as on `/welcome`, including the muted **{amount} is waiting for a lender to set up their wallet** line when shares wait for a lender's wallet (never part of the amount to send), and **Nothing to send now** when nothing else is due. The **Payments** card under it lists payments newest first (received or sent, bitcoin plus the current spot, except a shop or till charge, which shows the currency figure stored on that charge through `useShopChargeFigure` and does not add the visitor's spot beside it; while that receipt is loading the row stays bitcoin; a missing string shows the current spot, and the row stays bitcoin only when that spot is not loaded, date, and the payer's note when there is one; a loan repayment shows the hand-with-coins icon in the accent colour, the title **Loan repayment**, and under the date the credit note text, or its author's name when the text is empty, for the member who was repaid and for the member who paid it alike; until the lookup returns it looks as before, and the `repay:` marker of a repayment paid over Lightning is never shown as its message); the next page loads when the end of the list is in view, checked again after every completed load, and the list reloads after every wallet sync. Fixed at the bottom of the screen are two large, equal buttons side by side, **Receive** on the left and **Send** on the right. Nothing sits under them: the recovery phrase is reached from **Account security** in the Menu (`/security`). **Receive** and **Send** are always enabled, also right after login while the wallet still opens: only a step that needs the open wallet waits for it. **Receive view:** the label **Receive**, the Open CryptoPay QR of the member's 21.gifts address, the address itself, a **Copy** button that says **Copied** for two seconds after a copy, and **Set an amount** to `/pos`; a member whose account once used an outside wallet (`hadExternalWallet`) also gets the text button **Move Bitcoin from another wallet** under it, which opens the move-funds flow. Without a username it says **Set a username first.** with a link to the address row of `/settings` (`/settings#address`). While the one-time setup has not registered the address yet, a spinner and **Opening your wallet…** stand where the QR and address go, and the address appears on its own once it is registered; a setup that gave up shows **Your wallet could not be set up yet.** with a secondary **Try again** there instead. **Send view:** region **Send Bitcoin** opens with the camera already live (rear camera preferred), filling the whole page area under the header row edge to edge, down to the bottom of the page frame (the picture is cropped to fill). A white square with bold corners in the middle shows where to hold the code; it is only a guide, and the whole picture is read. The line **Point the camera at a Bitcoin QR code** sits in large white type over the top of the picture. Two dark translucent buttons float over the lower part of the camera: **Paste** and **Enter manually** (side by side, or stacked on a narrow phone). **Paste** reads the clipboard (iOS shows its own small **Paste** bubble first) and sends that text on exactly as a scanned code; when the browser refuses, a short alert says **Pasting was not allowed. Use Enter manually instead.**, and an empty clipboard says **The clipboard is empty.**; either disappears after a few seconds while the camera keeps running. **Enter manually** opens a sheet from the bottom over the camera with a Close (`X`) top-left, the **Payment request or address** field (focused, so the keyboard opens), and **Continue**; Close or the top-left arrow returns to the camera. The first QR code the camera reads goes into the field exactly as if it had been typed, and **Continue** runs on it. While the text is read a spinner turns in the middle and both floating buttons wait. A blocked camera shows **Camera access was blocked. Allow it in your browser settings, or paste the payment request.** in large white type on the black area; a device without a camera, or a page that cannot use one, shows **No camera found. Paste the payment request instead.** there. **Paste** and **Enter manually** keep working in both cases. Text that cannot be used always ends in one plain alert, never in silence: over the camera in large white type with **Try again** (which clears it and starts the camera again), or under the field while the sheet is open. That includes an unexpected error while reading it (**This could not be read. Please try again.**) and, for an account that has no wallet it can use here, **Your 21.gifts wallet is not available here, so this cannot be paid.** once a step needs the wallet. The camera, **Paste**, and **Enter manually** never wait for the wallet. A Lightning address or LNURL on another host and a 21.gifts shop's open charge are read without the wallet. A text the wallet itself has to read (a payment request, a Spark address or request, a base-chain address, or an address on this app's own host) keeps the text while the wallet still opens: the camera stays off, a spinner turns in the middle with **Opening your wallet…** under it, both floating buttons wait, and the text is read on its own once the wallet is open. When the wallet could not be opened, **Your wallet could not be opened. Please try again.** shows there instead, with **Try again**, which opens the wallet again (or runs its one-time setup again) and then goes on with the same text. The camera runs only while the input step shows no alert, nothing is being read, and the sheet is closed; it stops on a scan, on a paste, on **Continue**, on the next step, on Back, and when the view closes, and it starts again when the input step comes back without an alert. **Copy** pressed again while it says **Copied** shows **Copied** for another two seconds. A request or address without an amount then asks for an amount (the amount field with the ₿ / fiat switch and **Continue**; a field that is still being typed, including this Send amount, uses the current spot); a Lightning address or LNURL receiver also shows its bounds and, when it takes one, an optional message within its limit. A receiver that takes exactly one amount, such as a shop's point-of-sale QR while a charge is open, skips the amount step and goes straight to the confirm step for that amount, without a message. For a 21.gifts shop on this app's own host (its address, its LNURL, or its `/pl/?lightning=` link), the page first asks `GET /pay/<name>` for an open charge and `POST /pay/<name>/invoice` for its Spark invoice; with one, the confirm step shows **To <name>@<host>**, the charge amount, and **Fee ₿0**, and **Send** pays that Spark invoice. Without an open charge or a Spark invoice, or when that payment cannot be prepared, the text is read as before. For a 21.gifts member on this app's own host without an open charge (also when the charge closed while it was asked), the amount and optional message are entered as for any address; **Continue** then asks `POST /pay/<name>/invoice` for a Spark invoice of exactly that amount, and with one the confirm step shows **To <name>@<host>**, the amount, and **Fee ₿0**, and **Send** pays that Spark invoice. Without a Spark invoice, or when it cannot be prepared, the member is paid over Lightning as before, with the fee the wallet quotes. The confirm step has no box and no Close: the amount sits large in the centre, like the home balance, with the default fiat in small type under it once a usable rate is loaded, except an open till charge, which shows the currency figure the shop operator typed and not that rate; under it **To …** in small type (cut short when it is long) and **Fee ₿…** in small type, with the default fiat only when the fee is above ₿0. Fixed at the bottom of the screen are one large, full-width **Send** and under it a small **Cancel** text button. The amount step never waits for the wallet. When a payment is ready to be confirmed while the wallet still opens, the confirm step already shows the large amount and **To …**, with a spinner and **Opening your wallet…** where the fee goes and **Send** disabled; once the wallet is open the fee is read and the step shows it with **Send** enabled, without a tap. When the wallet could not be opened, **Your wallet could not be opened. Please try again.** with a secondary **Try again** stands there instead. **Cancel** works throughout. When the wallet closes and opens again while a confirm step shows, that step reads its fee again the same way. For an LNURL that points at an address (`https://<host>/.well-known/lnurlp/<name>`, pasted, scanned, or inside a `/pl/?lightning=` link), **To …** names `<name>@<host>`, as for a pasted Lightning address; another LNURL names its domain. After sending: a large green check, **Sent ₿…** as the large figure with the default fiat in small type under it, except a till charge, which keeps the currency figure the operator typed, **To …** in small type, and at the bottom one large, full-width **Done**, which returns home. A base-chain Bitcoin address, pasted, scanned, or in a `bitcoin:` URI that offers no Lightning or Spark payment, asks for an amount (a URI amount is used at once); an amount below the smallest the wallet sends to that address reopens the amount step with **Enter an amount of at least ₿… · $….** Its confirm step keeps the large amount and **To …** (the address cut short), then **Fee ₿…** and **Total ₿…** in larger type with the default fiat, then the **Speed** rows **Fast**, **Medium** (chosen first), and **Slow**, each with its fee in Bitcoin and the default fiat on one line; a speed the balance does not cover is greyed out and says **Balance too low**, and the slow speed is chosen first when the medium one is not covered. Under the rows a muted line says that this network fee is much higher than the fee of other payments. **Send** sends with the chosen speed, and the payment then shows in **Payments** as sent, marked **Pending** until the network confirms it. When the fee offer ran out before **Send**, nothing is sent: the confirm step comes back with a new fee and the alert **The fee offer expired, so nothing was sent. Check the new fee and press Send again.** Text that is not a payment request, a payment request this wallet cannot pay yet, a receiver whose server this browser cannot reach, a failed send, and too little balance each show one plain alert. A Lightning address or LNURL on another host is read through the 21.gifts api instead of this browser (`POST /lnurl/pay-request`, then `POST /lnurl/invoice` for the chosen amount); the wallet then pays the returned invoice, and the steps look the same. An address the api cannot pay, an address its server does not know, and a server that did not answer the api each show one plain alert; a message longer than the receiver accepts shows an alert in the amount step. Addresses on this app's own host and Spark targets are read by the wallet as before. The Send view stays on screen while a send is in flight, while its Sent line shows, and while an input alert is up. A Send or Receive view never closes because the wallet is not ready. This page never shows the 12 words, a recovery error, a keypad, or an open charge.
- **Actions:** **Send** opens the Send view (and the camera); **Receive** opens the Receive view; there, **Move Bitcoin from another wallet** (with `hadExternalWallet`) opens the move-funds flow, which `?move=1` on this or any signed-in page also opens. On the loan card, use **Send** or the right arrow to open `/loans/repay` and use **Show loan(s)** to open its linked loan list. Tapping the ready balance swaps which of Bitcoin and fiat is the large figure; it does nothing without a usable rate. Login opening is handled by the in-place login card before this screen appears. **Try again** retries connection after a normal wallet error. The setup note's **Try again** starts the background setup again in this page. **Try again** on the **Payments** card loads the list again. **Copy** puts the 21.gifts address on the clipboard. **Set an amount** opens `/pos`. Open **Menu** (Home, Balance, Shops, Point of sale, Profile, Grants, …). Show a QR code to the camera, press **Paste**, or press **Enter manually**, type a payment request or address, and **Continue**; enter an amount and **Continue**; **Send**; **Done**. The amount step's Close (`X`, **Cancel**) and the confirm step's **Cancel** close that step, back to the field (also a confirm step reached without an amount step), except while a confirm send is in flight, when **Cancel** is disabled and the confirm step stays. Back, in the Send view, first closes the manual-entry sheet, then an open send step (while a confirm send is in flight, or while the text is read, it does nothing); on the input step it clears the field and its alert and returns home, also while a text waits for the wallet, which it then drops. In the Receive view, Back returns home. On home, the top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `AppShellFooter`, `WalletScreenView` (registers `ProfileChromeLeft` through `AppShellTopLeft`; that Back is the one on screen, not the page `WalletChromeLeft`), `SignedInChrome`, `OnboardingGate`, `WalletScreen`, `useWallet`, `WalletBalance`, `useSpotRate`, `LoansCard`, `useMyLoans`, `summarizeLoans`, `ForumGoalBar`, `forumGoalPercent`, `ButtonLink`, `WalletHistory`, `useWalletHistory`, `WalletSetupNote`, `useWalletSetup`, `useWalletPhrase`, `useWalletSend`, `useWalletPanel`, `WalletFooterActions`, `WalletPanelView`, `WalletReceive`, `WalletSend`, `QrScanner`, `parseWalletInput`, `payFromWallet`, `AmountEntry`, `lnurlRelayTarget`, `ownShop`, `fetchShopChargeInvoice`, `fetchMemberSparkInvoice`, `postLnurlPayRequest`, `postLnurlInvoice`, `QrCode`, `giftsLightningAddress`, `openCryptoPayQrValue`.

### Variant: default

Existing member with the wallet not configured (Playwright builds) and no recovery phrase yet. The home view has no balance region and holds only the small link **Back up your wallet** to **Account security** (`/security`); **Receive** and **Send** are both enabled at the bottom under the soft fade, Receive on the left, with nothing under them.

![21.gifts wallet home](images/wallet.png)

### Variant: loans

Ready wallet with **Balance ₿21'000 · $21.00**. Between the balance and **Payments**, the neutral **Your loan** card shows **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, **Due today ₿800 · $0.80** with **Send**, and the muted line **₿200 · $0.20 is waiting for a lender to set up their wallet**, which is not part of the amount to send. **Show loan** remains closed.

![21.gifts wallet loans](images/wallet-loans.png)

### Variant: loans-open

The same ready wallet and loan amounts after **Show loan** is pressed. The disclosure is open as **Hide loan** and shows the linked text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; **Balance ₿21'000 · $21.00**, **Due today ₿800 · $0.80**, **₿200 · $0.20 is waiting for a lender to set up their wallet**, and **Send** stay unchanged.

![21.gifts wallet loans open](images/wallet-loans-open.png)

### Variant: loans-collecting

Ready wallet with a single loan that is still collecting. The neutral **Your loan** card says **Not fully funded yet.**, shows its **27%** funding bar, and has a clear **Pay early or end collecting** row linking to `/loans/repay`. There is no due row; **Show loan** is closed.

![21.gifts wallet collecting loan](images/wallet-loans-collecting.png)

### Variant: loans-collecting-open

The same collecting loan after **Show loan** is pressed. **Pay early or end collecting** remains visible, the linked credit-note text is in the open list, and the toggle says **Hide loan**.

![21.gifts wallet collecting loan open](images/wallet-loans-collecting-open.png)

### Variant: loans-collecting-sunday

The collapsed collecting-only card on Sunday. It keeps **Not fully funded yet.** and the funding bar, but the action panel says **No repayments on Sundays** and omits **Pay early or end collecting**. **Show loan** remains closed.

![21.gifts wallet collecting loan Sunday](images/wallet-loans-collecting-sunday.png)

### Variant: loans-collecting-sunday-open

The same Sunday collecting card after **Show loan** is pressed. The linked credit-note text and **Hide loan** are visible; **No repayments on Sundays** remains and the collecting action stays absent.

![21.gifts wallet collecting loan Sunday open](images/wallet-loans-collecting-sunday-open.png)

### Variant: loans-closed-underfunded

A manually closed loan that did not reach its goal, shown on a weekday with **Show loan** closed. The neutral **Your loan** card says **Not fully funded yet.** and keeps its partial funding bar. Unlike a loan that is still collecting, it shows the ordinary **Repay your loan** entry linking to `/loans/repay`.

![21.gifts wallet closed underfunded loan](images/wallet-loans-closed-underfunded.png)

### Variant: loans-closed-underfunded-open

The same manually closed underfunded weekday card after **Show loan** is pressed. It keeps **Not fully funded yet.**, the partial funding bar, the linked credit-note text, and **Hide loan**; **Repay your loan** remains available.

![21.gifts wallet closed underfunded loan open](images/wallet-loans-closed-underfunded-open.png)

### Variant: loans-closed-underfunded-sunday

The same manually closed underfunded loan on Sunday with **Show loan** closed. It keeps **Not fully funded yet.** and its partial funding bar, while **No repayments on Sundays** replaces the ordinary **Repay your loan** entry. The Sunday box is therefore present for every not-funded loan, whether collecting or manually closed.

![21.gifts wallet closed underfunded loan Sunday](images/wallet-loans-closed-underfunded-sunday.png)

### Variant: loans-closed-underfunded-sunday-open

The same Sunday card after **Show loan** is pressed. **Not fully funded yet.** remains above the partial funding bar; the linked credit-note text and **Hide loan** are visible, **No repayments on Sundays** remains, and there is no repayment entry link.

![21.gifts wallet closed underfunded loan Sunday open](images/wallet-loans-closed-underfunded-sunday-open.png)

### Variant: loans-due-no-rate

The collapsed funded PHP loan has a stored due amount but no satoshi price. **Due today** shows **₱30.00** without bitcoin; the icon-only **Repayment details** link replaces **Send**.

![21.gifts wallet loan due without rate](images/wallet-loans-due-no-rate.png)

### Variant: loans-due-no-rate-open

The same no-rate due card after **Show loan** is pressed. Its linked credit-note text and **Hide loan** appear while **₱30.00** and the icon-only repayment-details link remain; there is no **Send**.

![21.gifts wallet loan due without rate open](images/wallet-loans-due-no-rate-open.png)

### Variant: loans-waiting-no-rate

The collapsed funded PHP loan has a stored waiting amount but no satoshi price. **Fully funded.** is followed by the muted **Nothing to send now** without the check, then **₱12.00 is waiting for a lender to set up their wallet** without bitcoin. The icon-only **Repayment details** link is present; there is no **Send** and no next line.

![21.gifts wallet loan waiting without rate](images/wallet-loans-waiting-no-rate.png)

### Variant: loans-waiting-no-rate-open

The same no-rate waiting card after **Show loan** is pressed. Its linked credit-note text and **Hide loan** appear while **Nothing to send now** and **₱12.00 is waiting for a lender to set up their wallet** remain without bitcoin; there is no **Send**.

![21.gifts wallet loan waiting without rate open](images/wallet-loans-waiting-no-rate-open.png)

### Variant: loans-next-no-rate

The collapsed funded PHP loan has nothing due and a stored next amount but no satoshi price. **Fully funded.** is followed by the green-check **Nothing due today**, then **Next: Monday, January 12, ₱30.00** without bitcoin. The icon-only **Repayment details** link is present; there is no **Send**.

![21.gifts wallet loan next without rate](images/wallet-loans-next-no-rate.png)

### Variant: loans-next-no-rate-open

The same no-rate next card after **Show loan** is pressed. Its linked credit-note text and **Hide loan** appear while **Nothing due today** and **Next: Monday, January 12, ₱30.00** remain without bitcoin; there is no **Send**.

![21.gifts wallet loan next without rate open](images/wallet-loans-next-no-rate-open.png)

### Variant: loans-multi

Ready wallet with **Balance ₿21'000 · $21.00** and the reported production case: **Your loans (2)** and **1 of 2 fully funded.**, with no combined bar. Each loan has its own muted, non-linked, truncated text above its own `ForumGoalBar`: the funded delivery-bike loan keeps **₱10'000.00** as its goal and receives **₱10'000.98** as its frozen collected figure; the collecting school-books loan keeps **₱15'000.00** as its goal and receives **₱480.28** as its frozen collected figure. Neither bar nor the card shows the spot for the summed goal sats (**₱27'051.19**). The card shows **Nothing due today**, **Next: Monday, November 16, ₱199.99 · ₿3'857**, and no Send. **Show loans** is closed.

![21.gifts wallet multiple loans](images/wallet-loans-multi.png)

### Variant: loans-multi-open

The same ready wallet and two PHP loans after **Show loans** is pressed. Both text plus bar rows, **Nothing due today**, and **Next: Monday, November 16, ₱199.99 · ₿3'857** stay; the list links the delivery-bike and school-books texts with their funding percentages; the toggle now says **Hide loans**.

![21.gifts wallet multiple loans open](images/wallet-loans-multi-open.png)

### Variant: loans-waiting-all

Ready wallet with **Balance ₿21'000 · $21.00**. Between the balance and **Payments**, the neutral **Your loan** card shows **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, muted **Nothing to send now** without the check, **Next: tomorrow, ₿1'000 · $1.00**, and the muted line **₿1'000 · $1.00 is waiting for 3 lenders to set up their wallets**. The right-arrow link to repayment details is present. There is no Send button; **Show loan** remains closed.

![21.gifts wallet loans waiting all](images/wallet-loans-waiting-all.png)

### Variant: loans-waiting-all-open

The same ready wallet after **Show loan** is pressed. The disclosure is open as **Hide loan** and shows the linked text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; **Balance ₿21'000 · $21.00**, muted **Nothing to send now** without the check, **Next: tomorrow, ₿1'000 · $1.00**, and **₿1'000 · $1.00 is waiting for 3 lenders to set up their wallets** stay unchanged. There is no Send button.

![21.gifts wallet loans waiting all open](images/wallet-loans-waiting-all-open.png)

### Variant: loans-waiting-fiat

Ready wallet with **Balance ₿21'000 · $21.00** and a PHP loan whose lender Farid cannot receive yet. The **Your loan** card shows **Fully funded.**, **Ask ₱300.00 · ₿12'000** with **100%**, **Due today**, **₱18.00 · ₿720**, and **Send**, and under them the muted line **₱12.00 · ₿480 is waiting for a lender to set up their wallet**: the stored fiat figure of the waiting share with its bitcoin. **Show loan** remains closed.

![21.gifts wallet loans waiting fiat](images/wallet-loans-waiting-fiat.png)

### Variant: loans-waiting-fiat-open

The same ready wallet after **Show loan** is pressed. The disclosure is open as **Hide loan** and shows the linked text **Small loan for school books for my daughter. Paid back daily over 10 days.** with **100%**; **Due today**, **₱18.00 · ₿720**, **Send**, and **₱12.00 · ₿480 is waiting for a lender to set up their wallet** stay unchanged.

![21.gifts wallet loans waiting fiat open](images/wallet-loans-waiting-fiat-open.png)

### Variant: balance-locked

Pinned fixture (`?visual=balance-locked`, Playwright builds only), not a live wallet. The ordinary `/login` card appears in place of the wallet while the path stays `/wallet`: the muted greeting **Welcome back, Ada**, heading **Log in with your device**, the muted line **Confirm to open your wallet**, primary **Log in**, the quiet text link **Recover account via Social Recovery** under it, the new-account line, and **Open a new account**. The wallet heading, balance, payment history, **Receive** / **Send** footer, and the signed-in **Menu** are absent, and there is no **Log out**: **Log in** asks only for the wallet passkey, and after a miss the next **Log in** offers every passkey, whichever answers it deciding the account. The pin represents a valid stored session whose tab does not hold the recovery phrase; in a live browser, login opens the wallet and then reveals the page.

![21.gifts wallet balance locked](images/wallet-balance-locked.png)

### Variant: balance-locked-prf-unsupported

Pinned fixture (`?visual=balance-locked-prf-unsupported`, Playwright builds only), not a live wallet. The same in-place login card stays on `/wallet`, with the alert **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** (`wallet.prfUnsupported`) inside the card, above **Log in**. No wallet content is mounted. In live use this follows a wallet-opening passkey response without PRF output; the session is held back again.

![21.gifts wallet balance locked prf unsupported](images/wallet-balance-locked-prf-unsupported.png)

### Variant: balance-locked-error

Pinned fixture (`?visual=balance-locked-error`, Playwright builds only), not a live wallet. The same in-place login card stays on `/wallet`, with **Something went wrong. Please try again.** (`login.error`) inside the card, above **Log in**. No wallet content is mounted. In live use another failure, or a cancelled prompt that offered every passkey or opened the wallet after a login, holds the session back again with this alert.

![21.gifts wallet balance locked error](images/wallet-balance-locked-error.png)

### Variant: balance-locked-closed

The in-place login card on `/wallet` (`?visual=balance-locked`) after **Log in** while logins are closed: authenticate finish answered 503 `{ "code": "logins_closed" }`. `LoginBlockedNotice` replaces the whole card: a clock and the calm line **21.gifts is updating. Please try again a little later.** (`login.closed`), nothing to press. No wallet content is mounted, and the stored session stays held back; nothing retries on its own.

![21.gifts wallet balance locked, logins closed](images/wallet-balance-locked-closed.png)

### Variant: balance-locked-outdated

The in-place login card on `/wallet` (`?visual=balance-locked`) after **Log in** from a tab that runs an older app build: authenticate begin answered 403 `{ "code": "app_outdated" }`. `LoginBlockedNotice` replaces the whole card: **A new version is ready** (`login.outdated`) and **Reload** (`login.reload`), which loads the page again so the new build runs. No wallet content is mounted.

![21.gifts wallet balance locked, new version](images/wallet-balance-locked-outdated.png)

### Variant: balance-locked-passkey-missed

The login card in place of the wallet on `/wallet` (`?visual=balance-locked`) after **Log in** when the prompt that asks only for the account's wallet passkey ended without an answer. The card stays, with **Your wallet's passkey did not answer. If it is on another device, press Log in again to choose that device or another passkey.** (`login.heldPasskeyMissed`) above **Log in**, and the next **Log in** offers every passkey. No wallet content is mounted.

![21.gifts wallet login card, wallet passkey did not answer](images/wallet-balance-locked-passkey-missed.png)

### Variant: balance-connecting

Pinned fixture (`?visual=balance-connecting`, Playwright builds only), not a live wallet. Region **Balance** shows the pending line **Opening your wallet…**.

![21.gifts wallet balance connecting](images/wallet-balance-connecting.png)

### Variant: balance-downloading

Pinned fixture (`?visual=balance-downloading`, Playwright builds only), not a live wallet. Region **Balance** shows the spinner and **Downloading wallet…**: the wallet code is still being downloaded for the first time in this page. On slow mobile data this can take longer than opening the wallet; it has no time limit, and the app never cuts it off or replaces it with a page reload. A download that breaks is restarted up to two times while this line stays, and a retry waits on the same download. Once the code is there the line turns into **Opening your wallet…**, and the 30-second limit covers only connecting.

![21.gifts wallet balance downloading](images/wallet-balance-downloading.png)

### Variant: balance-refreshing

Pinned fixture (`?visual=balance-refreshing`, Playwright builds only), not a live wallet. Region **Balance** shows the balance of the last sync in this browser, `₿21'000` with the default fiat (`$21.00`) under it, and below a small spinner with **Updating…**: the wallet is connected and still syncs. The header shows the same figure with a small spinner. **Payments** and the loans appear once the synced balance has replaced it. Without a kept balance (first open in this browser, another wallet, cleared storage) the region shows **Opening your wallet…** instead.

![21.gifts wallet balance refreshing](images/wallet-balance-refreshing.png)

### Variant: balance-ready

Pinned fixture (`?visual=balance-ready`, Playwright builds only), not a live wallet. The home view: region **Balance** shows the ready fixture `₿21'000` as the large figure with the default fiat (`$21.00`) in small type under it; **Send** and **Receive** are both enabled at the bottom.

![21.gifts wallet balance ready](images/wallet-balance-ready.png)

### Variant: balance-ready-no-rate

The same ready fixture while no usable rate is loaded (the rate request failed): only the large `₿21'000`, no fiat line, and nothing to tap.

![21.gifts wallet balance ready no rate](images/wallet-balance-ready-no-rate.png)

### Variant: balance-fiat

The same ready fixture after a tap on the balance: `$21.00` is the large figure and `₿21'000` is in small type under it. Another tap swaps them back.

![21.gifts wallet balance fiat](images/wallet-balance-fiat.png)

### Variant: receive

The Receive view after **Receive** on the ready fixture: the label **Receive**, the Open CryptoPay QR, the address `ada@21.gifts`, **Copy**, and **Set an amount**. No balance and no **Send** / **Receive** buttons.

![21.gifts wallet receive](images/wallet-receive.png)

### Variant: receive-copied

The Receive view right after **Copy**: the button shows a check mark and **Copied**. After two seconds it says **Copy** again.

![21.gifts wallet receive copied](images/wallet-receive-copied.png)

### Variant: receive-no-username

The Receive view for an account without a username: no QR, no address, and no **Copy**; **Set a username first.** links to the address row of `/settings` (`/settings#address`), above **Set an amount**.

![21.gifts wallet receive no username](images/wallet-receive-no-username.png)

### Variant: receive-opening

The Receive view opened while the one-time wallet setup has not registered the address yet (pin `?visual=setup-pending`, then **Receive**; Playwright builds only): the label **Receive**, a spinner and **Opening your wallet…** where the QR, the address, and **Copy** go, and **Set an amount** under it. The address appears on its own once it is registered.

![21.gifts wallet receive while the wallet opens](images/wallet-receive-opening.png)

### Variant: receive-setup-failed

The Receive view after the background setup gave up (pin `?visual=balance-setup-failed`, then **Receive**; Playwright builds only): the label **Receive**, then **Your wallet could not be set up yet.** with a secondary **Try again** where the QR and address go, and **Set an amount** under it.

![21.gifts wallet receive after the setup gave up](images/wallet-receive-setup-failed.png)

### Variant: balance-error

Pinned fixture (`?visual=balance-error`, Playwright builds only), not a live wallet. Region **Balance** shows the open-failed sentence and labeled **Try again**.

![21.gifts wallet balance error](images/wallet-balance-error.png)

### Variant: balance-reopening

Pinned fixture (`?visual=balance-reopening`, Playwright builds only), not a live wallet: the wallet could not be opened and is opened again in the background. Region **Balance** shows the open-failed sentence and labeled **Try again**; the header shows the balance skeleton left of **Menu**. After four seconds the fixture shows the balance on its own, without a press.

![21.gifts wallet balance error while the wallet is opened again](images/wallet-balance-reopening.png)

### Variant: setup-failed

Pinned fixture (`?visual=balance-setup-failed`, Playwright builds only), not a live wallet. The account still needs wallet verification after the background setup exhausted its quiet retries. Region **Balance** shows the alert **Your wallet could not be set up yet.** (`walletSetup.error`) followed by a secondary **Try again** button under it. The note does not cover or block the page; **Receive** and **Send** stay at the bottom, enabled.

![21.gifts wallet setup failed](images/wallet-setup-failed.png)

### Variant: setup-pending

Pinned fixture (`?visual=setup-pending`, Playwright builds only), not a live wallet. The background setup is still due: region **Balance** shows **Opening your wallet…**, and **Receive** and **Send** stay at the bottom, both enabled; a step that needs the open wallet waits for it inside the view. No dialog.

![21.gifts wallet setup pending](images/wallet-setup-pending.png)

### Variant: history-empty

Pinned fixture (`?visual=history-empty`, Playwright builds only). Ready balance, then the **Payments** card with **No payments yet.**, above **Send** and **Receive**.

![21.gifts wallet history empty](images/wallet-history-empty.png)

### Variant: history-rows

Pinned fixture (`?visual=history-rows`, Playwright builds only; ten synthetic payments that net to the ₿21'000 balance). **Payments** lists them newest first, each row a link with a chevron to its payment screen: **Gift on your post** `+₿2'100` with **Great photo!**, **Gift** `−₿5'000`, **Coffee & croissant** `+₿12'500`, **bob@example.com** `−₿10'000` with **Thanks for dinner**, **Received** `+₿21'000` with **Happy birthday!**, **Sticker pack #42** marked **Pending**, **Hardware wallet** struck through and marked **Failed**, **On-chain deposit**, **On-chain withdrawal**, and **Shop payment** `−₿1`. Each row shows its date and time. A row that is not a shop payment shows the bitcoin amount and the current spot. **Shop payment** in this fixture has no stored receipt, so it shows that same spot (₿1 · $0.00 at this rate). A stored shop figure, when the receipt has one, is shown as-is and does not add the visitor's spot. The shot is scrolled to the end of the list, so **Receive** and **Send** are slim (36 px); the other `/wallet` home shots, at the top, show them full size.
![21.gifts wallet history rows](images/wallet-history-rows.png)

### Variant: history-heart

Pinned with `?visual=history-heart` in a Playwright build only. The usual visual balance stays, and **Payments** has one payment row: a filled heart, the title **Sunday lunch**, and `−₿1` with the current spot beside it (`$0.00` at this rate).

![21.gifts wallet history heart](images/wallet-history-heart.png)

### Variant: history-heart-pending

Pinned with `?visual=history-heart-pending` in a Playwright build only. The usual visual balance stays, and **Payments** has one payment row while the post lookup has not returned: the sent direction icon, the title **Gift**, and `−₿1` with the current spot beside it (`$0.00` at this rate). There is no filled heart and no **Sunday lunch**.

![21.gifts wallet history heart pending](images/wallet-history-heart-pending.png)

### Variant: history-repayment

Pinned with `?visual=history-repayment` in a Playwright build only. The usual visual balance stays, and **Payments** has two loan repayment rows, each with the hand-with-coins icon in the accent colour and the title **Loan repayment**: one received over Lightning, `+₿2'100` with **New bike tyres** under the date, and one sent as a wallet transfer, `−₿3'000` with **Rent until payday**, each with the current spot beside it. Neither row shows **Gift on your post**, **Gift**, or the `repay:` marker.

![21.gifts wallet history repayment](images/wallet-history-repayment.png)

### Variant: history-error

Pinned fixture (`?visual=history-error`, Playwright builds only). **Payments** shows **Your payments could not be loaded. Please try again.** and **Try again**.

![21.gifts wallet history error](images/wallet-history-error.png)

### Variant: send-input

Pinned fixture (`?visual=send-input`, Playwright builds only), not a live wallet, after **Send**. Region **Send Bitcoin** is the full-size live camera (a stubbed black stream, since the test browser has no camera) from the header row to the bottom of the page frame, with the white viewfinder square, **Point the camera at a Bitcoin QR code** in large type over the top of the picture, and the floating **Paste** and **Enter manually** buttons over its lower part. The send variants below are this Send view too: the amount and confirm steps after **Send**, the alerts, the Sent line, and the sending confirm step without it, because those keep the Send view on screen.

![21.gifts wallet send input](images/wallet-send-input.png)

### Variant: send-manual

The Send view after **Enter manually**: the sheet over the bottom of the camera area with the Close (`X`) top-left, `bob@example.com` typed into the **Payment request or address** field, and **Continue** enabled. The camera is off behind the sheet.

![21.gifts wallet send manual entry](images/wallet-send-manual.png)

### Variant: send-manual-alert

The manual-entry sheet with an alert (pin `?visual=send-invalid`, then **Enter manually**): **This is not a Bitcoin payment request or address.** in the danger colour under the field instead of over the camera; the other input alerts take the same place.

![21.gifts wallet send manual alert](images/wallet-send-manual-alert.png)

### Variant: send-manual-busy

The manual-entry sheet while the typed text is read (pin `?visual=send-input-busy`, then **Enter manually**, **bob@example.com** and **Continue**): the field and **Continue** wait, and **Continue** shows a spinner.

![21.gifts wallet send manual busy](images/wallet-send-manual-busy.png)

### Variant: send-paste-denied

The Send view after **Paste** when the browser refuses the clipboard: the small alert **Pasting was not allowed. Use Enter manually instead.** above the floating buttons, over the camera, which keeps running.

![21.gifts wallet send paste denied](images/wallet-send-paste-denied.png)

### Variant: send-paste-empty

The Send view after **Paste** with an empty clipboard: the small alert **The clipboard is empty.** above the floating buttons, over the camera, which keeps running.

![21.gifts wallet send paste empty](images/wallet-send-paste-empty.png)

### Variant: send-camera-denied

The Send view when the camera is blocked: **Camera access was blocked. Allow it in your browser settings, or paste the payment request.** in large white type on the black camera area, with **Paste** and **Enter manually** still floating at the bottom.

![21.gifts wallet send camera denied](images/wallet-send-camera-denied.png)

### Variant: send-camera-unavailable

The Send view on a device without a camera: **No camera found. Paste the payment request instead.** in large white type on the black camera area, with **Paste** and **Enter manually** still floating at the bottom.

![21.gifts wallet send camera unavailable](images/wallet-send-camera-unavailable.png)

### Variant: send-camera-paused

The Send view when the camera stream is running but the preview did not start: the hint sits over the black camera area with no alert, and **Paste** and **Enter manually** are bordered buttons at the bottom.

![21.gifts wallet send camera paused](images/wallet-send-camera-paused.png)

### Variant: send-amount

Pinned fixture (`?visual=send-amount`, Playwright builds only). A receiver that asks for an amount: **To bob@example.com**, the amount field with the ₿ / fiat switch, **Between ₿1 · $0.00 and ₿1'000'000 · $1'000.00** (each bound with the default fiat), **Message (optional)**, **Continue**, and the step Close (`X`, **Cancel**).

![21.gifts wallet send amount](images/wallet-send-amount.png)

### Variant: send-amount-fiat

Same pinned amount step for a member whose amount unit is fiat: the switch is on **USD**, **2.10** is typed, and **₿2'100** shows under the field. The bounds line stays the same.

![21.gifts wallet send amount fiat](images/wallet-send-amount-fiat.png)

### Variant: send-confirm

Pinned fixture (`?visual=send-confirm`, Playwright builds only). The large **₿2'100** with **$2.10** under it, **To bob@example.com**, and **Fee ₿0** without fiat. At the bottom the large, full-width **Send** and the **Cancel** text button. No box and no Close.

![21.gifts wallet send confirm](images/wallet-send-confirm.png)

### Variant: send-sent

Pinned fixture (`?visual=send-sent`, Playwright builds only). The green check, the large **Sent ₿2'100** with **$2.10** under it, **To bob@example.com**, and the large, full-width **Done** at the bottom.

![21.gifts wallet send sent](images/wallet-send-sent.png)

### Variant: send-amount-onchain

Pinned fixture (`?visual=send-amount-onchain`, Playwright builds only). The amount step for a base-chain Bitcoin address: **To bc1qar0srr…wf5mdq**, the amount field with the ₿ / fiat switch, no bounds line and no message field, and **Continue**, in the box with Close (`X`).

![21.gifts wallet send amount onchain](images/wallet-send-amount-onchain.png)

### Variant: send-amount-onchain-min

Pinned fixture (`?visual=send-amount-onchain-min`, Playwright builds only). The same amount step after the wallet refused an amount below its minimum for this address: the alert **Enter an amount of at least ₿294 · $0.29.** under the field.

![21.gifts wallet send amount onchain min](images/wallet-send-amount-onchain-min.png)

### Variant: send-confirm-onchain

Pinned fixture (`?visual=send-confirm-onchain`, Playwright builds only). The large **₿50'000** with **$50.00** under it and **To bc1qar0srr…wf5mdq**. Under it **Fee ₿1'420 · $1.42** and **Total ₿51'420 · $51.42** in larger type, then the **Speed** rows **Fast** (₿2'840 · $2.84), **Medium** (₿1'420 · $1.42, pressed) and **Slow** (₿710 · $0.71), and the muted line that the network fee is much higher than the fee of other payments. At the bottom the large, full-width **Send** and the **Cancel** text button.

![21.gifts wallet send confirm onchain](images/wallet-send-confirm-onchain.png)

### Variant: send-confirm-onchain-fast

Pinned fixture (`?visual=send-confirm-onchain-fast`, Playwright builds only). The same confirm step after pressing **Fast**: that row is pressed, and **Fee ₿2'840 · $2.84** and **Total ₿52'840 · $52.84**.

![21.gifts wallet send confirm onchain fast](images/wallet-send-confirm-onchain-fast.png)

### Variant: send-confirm-onchain-slow

Pinned fixture (`?visual=send-confirm-onchain-slow`, Playwright builds only). The same confirm step after pressing **Slow**: that row is pressed, and **Fee ₿710 · $0.71** and **Total ₿50'710 · $50.71**.

![21.gifts wallet send confirm onchain slow](images/wallet-send-confirm-onchain-slow.png)

### Variant: send-confirm-onchain-low

Pinned fixture (`?visual=send-confirm-onchain-low`, Playwright builds only). The confirm step when the balance covers at most a ₿2'000 fee: **Fast** is disabled and says **Balance too low**; **Medium** stays pressed.

![21.gifts wallet send confirm onchain low](images/wallet-send-confirm-onchain-low.png)

### Variant: send-confirm-onchain-renewed

Pinned fixture (`?visual=send-confirm-onchain-renewed`, Playwright builds only). The confirm step after **Send** found the fee offer expired: nothing was sent, the wallet asked for a new fee, and the alert **The fee offer expired, so nothing was sent. Check the new fee and press Send again.** stands above the **Speed** rows.

![21.gifts wallet send confirm onchain renewed](images/wallet-send-confirm-onchain-renewed.png)

### Variant: send-confirm-onchain-renewing

Pinned fixture (`?visual=send-confirm-onchain-renewing`, Playwright builds only). The confirm step after **Send** found the fee offer expired, while the wallet asks for a new one: nothing was sent, the speed rows and **Send** (with its spinner) are disabled, and **Cancel** stays usable.

![21.gifts wallet send confirm onchain renewing](images/wallet-send-confirm-onchain-renewing.png)

### Variant: send-confirm-onchain-sending

Pinned fixture (`?visual=send-confirm-onchain-sending`, Playwright builds only). The confirm step after **Send**: the speed rows, **Send** with its spinner, and **Cancel** are disabled until the wallet answers.

![21.gifts wallet send confirm onchain sending](images/wallet-send-confirm-onchain-sending.png)

### Variant: send-error

Pinned fixture (`?visual=send-error`, Playwright builds only). After a receiver whose server this browser cannot reach: the plain alert **The receiver could not be reached from this browser. Please try again later.** over the black camera area, with **Try again** under it.

![21.gifts wallet send error](images/wallet-send-error.png)

### Variant: send-unsupported

Pinned fixture (`?visual=send-unsupported`, Playwright builds only). After a payment request the wallet recognises but cannot pay (for example a token invoice): the alert **This payment request cannot be paid from your wallet yet.** over the black camera area, with **Try again** under it.

![21.gifts wallet send unsupported](images/wallet-send-unsupported.png)

### Variant: send-invalid

Pinned fixture (`?visual=send-invalid`, Playwright builds only). After text that is not a payment request or address: the alert **This is not a Bitcoin payment request or address.** over the black camera area, with **Try again** under it.

![21.gifts wallet send invalid](images/wallet-send-invalid.png)

### Variant: send-failed

Pinned fixture (`?visual=send-failed`, Playwright builds only). After a prepare or send that failed or timed out: the alert **The payment could not be sent. Check your balance before you try again.** over the black camera area, with **Try again** under it.

![21.gifts wallet send failed](images/wallet-send-failed.png)

### Variant: send-insufficient

Pinned fixture (`?visual=send-insufficient`, Playwright builds only). After a payment the balance does not cover: the alert **Your wallet does not have enough Bitcoin for this payment.** over the black camera area, with **Try again** under it.

![21.gifts wallet send insufficient](images/wallet-send-insufficient.png)

### Variant: send-amount-error

Pinned fixture (`?visual=send-amount-error`, Playwright builds only). The amount step for a Lightning address after **Continue** with an amount outside the receiver's bounds: the alert **Enter an amount between ₿1 · $0.00 and ₿1'000'000 · $1'000.00.**

![21.gifts wallet send amount error](images/wallet-send-amount-error.png)

### Variant: send-amount-request

Pinned fixture (`?visual=send-amount-request`, Playwright builds only). The amount step for an address without an amount and without receiver bounds: **To sp1qexample…a9f2**, the amount field and **Continue**; no bounds line and no message field.

![21.gifts wallet send amount request](images/wallet-send-amount-request.png)

### Variant: send-amount-no-comment

Pinned fixture (`?visual=send-amount-no-comment`, Playwright builds only). The amount step for a Lightning address whose receiver takes no comment: **To bob@example.com**, the amount field, the bounds line, and **Continue**; no message field.

![21.gifts wallet send amount no comment](images/wallet-send-amount-no-comment.png)

### Variant: send-amount-min

Pinned fixture (`?visual=send-amount-min`, Playwright builds only). The same amount step after **Continue** with no usable amount: the alert **Enter an amount of at least ₿1 · $0.00.**

![21.gifts wallet send amount min](images/wallet-send-amount-min.png)

### Variant: send-confirm-sending

Pinned fixture (`?visual=send-confirm-sending`, Playwright builds only). The confirm step while the send runs: the large **Send** is disabled with a spinner, and **Cancel** is disabled; Back keeps this step.

![21.gifts wallet send confirm sending](images/wallet-send-confirm-sending.png)

### Variant: send-confirm-fixed

Pinned fixture (`?visual=send-confirm-fixed`, Playwright builds only). The confirm step reached straight from a shop's point-of-sale QR while a charge is open: the large **₿7'000** with the currency figure the shop operator typed under it (this fixture shows **$7.00** as that stored figure, not as a fresh spot price), **To shop@21.gifts** (read from the QR's `/pl/?lightning=` link), and **Fee ₿3** with the default fiat; at the bottom the large **Send** and **Cancel**. This is the Lightning payment of that charge, used when the api issues no Spark invoice for it; the fee is the Lightning fee. No amount field and no message; **Cancel** returns to the input step.

![21.gifts wallet send confirm fixed amount](images/wallet-send-confirm-fixed.png)

### Variant: send-confirm-shop

Pinned fixture (`?visual=send-confirm-shop`, Playwright builds only). The confirm step of the same point-of-sale QR when the api issued a Spark invoice for the open charge: the large **₿7'000** with the currency figure the shop operator typed under it (this fixture shows **$7.00** as that stored figure, not as a fresh spot price), **To shop@21.gifts**, and **Fee ₿0** without fiat; at the bottom the large **Send** and **Cancel**. The in-app wallet pays the shop's charge without a fee. No amount field and no message; **Cancel** returns to the input step.

![21.gifts wallet send confirm shop charge](images/wallet-send-confirm-shop.png)

### Variant: send-confirm-member

Pinned fixture (`?visual=send-confirm-member`, Playwright builds only). The confirm step after **Continue** for a 21.gifts member on this host without an open charge, when the api issued a Spark invoice for the amount entered: the large **₿2'100** with **$2.10** under it, **To alice@21.gifts**, and **Fee ₿0** without fiat; at the bottom the large **Send** and **Cancel**. The in-app wallet pays the member without a fee. **Cancel** returns to the input step.

![21.gifts wallet send confirm member](images/wallet-send-confirm-member.png)

### Variant: send-ocp-method

Pinned fixture (`?visual=send-ocp-method`, Playwright builds only). A shop's code that answers OpenCryptoPay version 2 with an open payment. The large **₿7'000** with the till's **$7.00** under it, **Example Store**, **To shop@21.gifts**, and **Way to pay** with **Spark (BTC)** chosen and **Lightning (BTC)**; **Continue** and **Cancel** at the bottom. Nothing is asked of the shop until **Continue**.

![21.gifts wallet send ocp method](images/wallet-send-ocp-method.png)

### Variant: send-ocp-method-busy

Pinned fixture (`?visual=send-ocp-method-busy`, Playwright builds only). The same step while the details of the chosen way are asked for. The large **₿7'000** with the till's **$7.00** under it, **Example Store**, **To shop@21.gifts**, and **Way to pay** with both rows disabled, **Getting the amount…**, and **Continue** disabled with a spinner.

![21.gifts wallet send ocp method busy](images/wallet-send-ocp-method-busy.png)

### Variant: send-ocp-method-gone

Pinned fixture (`?visual=send-ocp-method-gone`, Playwright builds only). After the chosen way could not pay now (`METHOD_UNAVAILABLE`, no answer, or the wallet could not prepare it) and before anything was sent. The large **₿7'000** with the till's **$7.00** under it, **Example Store**, **To shop@21.gifts**, and **Way to pay** with only **Lightning (BTC)**, chosen, and the alert **This way to pay is not available right now. Choose the other one.**

![21.gifts wallet send ocp method gone](images/wallet-send-ocp-method-gone.png)

### Variant: send-ocp-confirm

Pinned fixture (`?visual=send-ocp-confirm`, Playwright builds only). The confirm step of a shop's code that answers OpenCryptoPay version 2, after **Continue** with Spark: the large **₿7'000** with the till's **$7.00** under it, **Example Store**, **To shop@21.gifts**, **Fee ₿0**, and **With Spark (BTC)**; at the bottom the large **Send** and **Cancel**. It closes with an alert when the payment data runs out or the payment ends at the shop.

![21.gifts wallet send ocp confirm](images/wallet-send-ocp-confirm.png)

### Variant: send-ocp-sending

Pinned fixture (`?visual=send-ocp-sending`, Playwright builds only). While it is not known whether the payment left the wallet: the large **₿7'000** with **$7.00** under it, **Example Store**, a spinner, **Checking whether your payment went out. Do not pay again.**, and **Check again**, which looks at once; **Done** at the bottom.

![21.gifts wallet send ocp sending](images/wallet-send-ocp-sending.png)

### Variant: send-ocp-reporting

Pinned fixture (`?visual=send-ocp-reporting`, Playwright builds only). While the shop checks the transfer: the large **₿7'000** with **$7.00** under it, **Example Store**, a spinner, **Your payment was sent. The shop is checking it. You can close this.**, and **Check again**, which asks the shop at once; **Done** at the bottom.

![21.gifts wallet send ocp reporting](images/wallet-send-ocp-reporting.png)

### Variant: send-ocp-accepted

Pinned fixture (`?visual=send-ocp-accepted`, Playwright builds only). After the shop accepted the payment: the large **₿7'000** with **$7.00** under it, **Example Store**, a check icon, **Paid. The shop has received your payment.**; **Done** at the bottom.

![21.gifts wallet send ocp accepted](images/wallet-send-ocp-accepted.png)

### Variant: send-ocp-refused

Pinned fixture (`?visual=send-ocp-refused`, Playwright builds only). After the shop refused a transfer that left the wallet: the large **₿7'000** with **$7.00** under it, **Example Store**, a warning icon, **Your payment was sent, but the shop did not accept it. Do not pay again. Show the shop this transfer number.**, and **Transfer number** with the transfer ID, which can be selected; **Done** at the bottom.

![21.gifts wallet send ocp refused](images/wallet-send-ocp-refused.png)

### Variant: send-ocp-unconfirmed

Pinned fixture (`?visual=send-ocp-unconfirmed`, Playwright builds only). 15 minutes after the send, without a decision of the shop: the large **₿7'000** with **$7.00** under it, **Example Store**, a warning icon, **Your payment was sent, but the shop has not confirmed it. Do not pay again. Show the shop this transfer number.**, and **Transfer number** with the transfer ID, which can be selected; **Done** at the bottom.

![21.gifts wallet send ocp unconfirmed](images/wallet-send-ocp-unconfirmed.png)

### Variant: send-ocp-unsent

Pinned fixture (`?visual=send-ocp-unsent`, Playwright builds only). When nothing left the wallet: the large **₿7'000** with **$7.00** under it, **Example Store**, a warning icon, **Nothing was sent from your wallet. You can scan the code again.**; **Done** at the bottom.

![21.gifts wallet send ocp unsent](images/wallet-send-ocp-unsent.png)

### Variant: send-ocp-no-payment

Pinned fixture (`?visual=send-ocp-no-payment`, Playwright builds only). After a shop's code without an open payment (`NO_PENDING_PAYMENT`): the alert **This shop has no open payment right now. Ask the shop to enter the amount, then scan the code again.** over the black camera area, with **Try again** under it.

![21.gifts wallet send ocp no payment](images/wallet-send-ocp-no-payment.png)

### Variant: send-ocp-expired

Pinned fixture (`?visual=send-ocp-expired`, Playwright builds only). After the payment data ran out before anything was sent (`expiryDate` or `QUOTE_EXPIRED`): the alert **The time for this payment has run out. Nothing was paid. Scan the code again.** over the black camera area, with **Try again** under it.

![21.gifts wallet send ocp expired](images/wallet-send-ocp-expired.png)

### Variant: send-ocp-ended

Pinned fixture (`?visual=send-ocp-ended`, Playwright builds only). After someone else paid, or the shop cancelled, before anything was sent (`PAYMENT_NOT_PENDING` or a final status): the alert **This payment is no longer open at the shop. Nothing was paid from your wallet.** over the black camera area, with **Try again** under it.

![21.gifts wallet send ocp ended](images/wallet-send-ocp-ended.png)

### Variant: send-ocp-busy

Pinned fixture (`?visual=send-ocp-busy`, Playwright builds only). After an answer that the shop cannot give now (`TEMPORARILY_UNAVAILABLE`, `RATE_LIMITED`, `INTERNAL_ERROR`, or no readable code): the alert **The shop cannot take this payment right now. Nothing was paid. Please try again shortly.** over the black camera area, with **Try again** under it.

![21.gifts wallet send ocp busy](images/wallet-send-ocp-busy.png)

### Variant: send-ocp-no-method

Pinned fixture (`?visual=send-ocp-no-method`, Playwright builds only). After a shop that offers neither Spark nor Lightning with BTC (`METHOD_UNAVAILABLE` for the last one): the alert **This shop offers no way to pay that works with your wallet.** over the black camera area, with **Try again** under it.

![21.gifts wallet send ocp no method](images/wallet-send-ocp-no-method.png)

### Variant: send-ocp-invalid

Pinned fixture (`?visual=send-ocp-invalid`, Playwright builds only). After payment details that failed a check, such as another amount or address (also `INVALID_REQUEST`): the alert **The shop's payment details are not correct. Nothing was paid.** over the black camera area, with **Try again** under it.

![21.gifts wallet send ocp invalid](images/wallet-send-ocp-invalid.png)

### Variant: ocp-notice

The ready wallet with a shop payment of an earlier visit that the shop refused: between the balance and the loans the card **Payments at shops** with **Example Store · ₿7'000**, a warning icon, **Your payment was sent, but the shop did not accept it. Do not pay again. Show the shop this transfer number.**, **Transfer number** with the transfer ID, and **Done**, which closes it for good. A payment the shop still checks shows there too, with **Check again** instead of **Done**.

![21.gifts wallet ocp notice](images/wallet-ocp-notice.png)

### Variant: send-input-busy

Pinned fixture (`?visual=send-input-busy`, Playwright builds only). The input step while the pasted text is read: `bob@example.com` in the disabled **Payment request or address** field and **Continue** disabled with a spinner.

![21.gifts wallet send input busy](images/wallet-send-input-busy.png)

### Variant: send-amount-busy

Pinned fixture (`?visual=send-amount-busy`, Playwright builds only). The amount step while the payment is prepared: **To bob@example.com**, `2100` in the disabled amount field with $2.10 under it, and **Continue** disabled with a spinner.

![21.gifts wallet send amount busy](images/wallet-send-amount-busy.png)

### Variant: send-not-payable

Pinned fixture (`?visual=send-not-payable`, Playwright builds only). After a Lightning address or LNURL on another host that the api does not read as payable (malformed, not https, not a pay request, or on this app's own host): the alert **This address cannot receive a payment.** over the black camera area, with **Try again** under it.

![21.gifts wallet send not payable](images/wallet-send-not-payable.png)

### Variant: send-not-found

Pinned fixture (`?visual=send-not-found`, Playwright builds only). After a Lightning address on another host whose server does not know it: the alert **This address was not found.** over the black camera area, with **Try again** under it.

![21.gifts wallet send not found](images/wallet-send-not-found.png)

### Variant: send-relay-unreachable

Pinned fixture (`?visual=send-relay-unreachable`, Playwright builds only). After a Lightning address or LNURL on another host whose server did not answer the api: the alert **The receiver's server did not answer. Please try again later.** over the black camera area, with **Try again** under it. `send-error` is the same slot when this browser could not reach the receiver itself.

![21.gifts wallet send relay unreachable](images/wallet-send-relay-unreachable.png)

### Variant: send-unreadable

Pinned fixture (`?visual=send-unreadable`, Playwright builds only). After reading the text ended in an unexpected error: the alert **This could not be read. Please try again.** over the black camera area, with **Try again** under it.

![21.gifts wallet send unreadable](images/wallet-send-unreadable.png)

### Variant: send-unavailable

Pinned fixture (`?visual=send-unavailable`, Playwright builds only). A step needed the wallet for an account that has no wallet it can use here: the alert **Your 21.gifts wallet is not available here, so this cannot be paid.** over the black camera area, with **Try again** under it.

![21.gifts wallet send unavailable](images/wallet-send-unavailable.png)

### Variant: send-input-opening

Pinned fixture (`?visual=send-input-opening`, Playwright builds only). A scanned, pasted, or typed text that the wallet itself has to read, while the wallet still opens: the camera is off, a white spinner turns in the middle of the black camera area with **Opening your wallet…** under it, and **Paste** and **Enter manually** wait. The text is kept and read on its own once the wallet is open.

![21.gifts wallet send input while the wallet opens](images/wallet-send-input-opening.png)

### Variant: send-input-wallet-error

Pinned fixture (`?visual=send-input-wallet-error`, Playwright builds only). The same waiting text after the wallet could not be opened: **Your wallet could not be opened. Please try again.** over the black camera area, with **Try again** under it, which opens the wallet again and keeps the text.

![21.gifts wallet send input after the wallet could not be opened](images/wallet-send-input-wallet-error.png)

### Variant: send-confirm-opening

Pinned fixture (`?visual=send-confirm-opening`, Playwright builds only). The confirm step before its fee is known, while the wallet still opens: the large **₿2'100** with **$2.10** under it, **To bob@example.com**, then a spinner and **Opening your wallet…** where the fee goes; at the bottom **Send** is disabled and **Cancel** works. The fee and an enabled **Send** follow on their own once the wallet is open.

![21.gifts wallet send confirm while the wallet opens](images/wallet-send-confirm-opening.png)

### Variant: send-confirm-wallet-error

Pinned fixture (`?visual=send-confirm-wallet-error`, Playwright builds only). The same confirm step after the wallet could not be opened: the large amount, **To bob@example.com**, then **Your wallet could not be opened. Please try again.** with a secondary **Try again** where the fee goes; **Send** stays disabled and **Cancel** works.

![21.gifts wallet send confirm after the wallet could not be opened](images/wallet-send-confirm-wallet-error.png)

### Variant: send-comment-long

Pinned fixture (`?visual=send-comment-long`, Playwright builds only). The amount step for a Lightning address on another host (**To bob@example.com**, its bounds, **Message (optional)**) after the receiver refused the message as too long: the alert **This message is too long for the receiver.** above **Continue**.

![21.gifts wallet send comment long](images/wallet-send-comment-long.png)

### Variant: received

Pinned fixture (`?visual=wallet-received`, Playwright builds only): a payment of ₿500 arrived while the app is open. At the top centre the banner **You received ₿500** with **$0.50** under it, a green arrow-in circle on the left and a Close (X) on the right; in the header the balance (**₿21'000** over its fiat) is green with **+₿500 · $0.50** under it. The wallet home underneath is the ready balance.

![21.gifts wallet with a payment just received](images/wallet-received.png)

### Variant: received-banner

The same arrival 2.4 seconds later: the header balance is back in its normal colour without **+₿500** under it, while the banner **You received ₿500** with **$0.50** under it stays at the top centre until six seconds are up.

![21.gifts wallet, received banner after the header amount ended](images/wallet-received-banner.png)

### Variant: received-bump

The same arrival right after the banner's Close (X): no banner at the top, while the header balance is still green with **+₿500 · $0.50** under it until 2.4 seconds are up.

![21.gifts wallet, header amount after the banner was closed](images/wallet-received-bump.png)

### Variant: receive-move

The Receive view (after **Receive**) for a member whose account once used a wallet outside 21.gifts (`hadExternalWallet: true`): as in the receive shot, and under **Set an amount** the underlined text button **Move Bitcoin from another wallet**. Without that field the button is not there.

![21.gifts wallet Receive with the move offer](images/wallet-receive-move.png)

### Variant: move-intro

The move-funds flow, opened by a `?move=1` link (here `/wallet?move=1`; the parameter is removed once it opened): a sheet over the page under the header (from the bottom on a phone, centred on a wide screen) with four progress dots, the first one filled, and a Close (X). **Bring your Bitcoin here**, **Have Bitcoin in another wallet? Send it to your 21.gifts wallet. It takes about a minute and costs nothing on this side.**, three numbered lines (copy your address, choose how much and send it, come back and it shows up in your balance), and **Start**.

![21.gifts move Bitcoin, first step](images/wallet-move-intro.png)

### Variant: move-intro-receive

The same first step, opened with **Move Bitcoin from another wallet** in the Receive view (an account with `hadExternalWallet: true`): the sheet sits over the Receive view instead of the wallet home.

![21.gifts move Bitcoin, opened from Receive](images/wallet-move-intro-receive.png)

### Variant: move-address

After **Start**: two dots filled, **Send to your 21.gifts address**, the member's own address. On a desktop also **Open your other wallet on your phone, tap Send and scan this code** above the same address QR as Receive. A phone shows no QR but **Open my other wallet**: as the step opens, the member's own wallet makes a fresh payment request with no amount, with the note **Transfer to your 21.gifts account**, and once it is in, a tap opens the phone's Bitcoin wallet app with it at once, where the member enters the amount; the sheet then waits for the payment. A request close to expiry is renewed first, and the member taps again. Then **Copy my address** (also on a phone, as the fallback) and **I sent it**. No other wallet app is named. The top-left arrow goes back to the first step.

![21.gifts move Bitcoin, address step](images/wallet-move-address.png)

### Variant: move-address-copied

The address step right after **Copy my address**: the button shows a check mark and **Copied**. After two seconds it says **Copy my address** again.

![21.gifts move Bitcoin, address copied](images/wallet-move-address-copied.png)

### Variant: move-address-minting

Pinned fixture (`?visual=move-minting`, Playwright builds only): the address step on a phone as it opens, while the member's own wallet makes the payment request. The button is disabled and shows a spinner in front of **Open my other wallet**; **Copy my address** and **I sent it** stay. Once the request is in, the button can be tapped and opens the phone's Bitcoin wallet app at once.

![21.gifts move Bitcoin, making the payment request](images/wallet-move-address-minting.png)

### Variant: move-address-error

The address step on a phone when the member's wallet could not make the payment request (the wallet could not be opened in time, or the request failed): in the button's place **Your 21.gifts wallet could not create a payment request. Try again, or copy your address.** and **Try again**, which asks again. **Copy my address** and **I sent it** stay, so the address can still be copied by hand.

![21.gifts move Bitcoin, payment request failed](images/wallet-move-address-error.png)

### Variant: move-waiting

After **I sent it**: three dots filled, a spinner, **Waiting for your Bitcoin…**, and **Finish sending in your other wallet. This screen updates by itself.** There is no Back button in the sheet: the top-left arrow returns to the address step. When the payment arrives the flow moves on by itself.

![21.gifts move Bitcoin, waiting](images/wallet-move-waiting.png)

### Variant: move-arrived

Pinned fixture (`?visual=move-arrived`, Playwright builds only): the last step after ₿500 arrived. All four dots filled, a green check, **₿500 arrived**, **$0.50** under it, **Your wallet now holds ₿21'000 · $21.00. Something left over there? You can do this again any time from Receive.**, and **Done**.

![21.gifts move Bitcoin, arrived](images/wallet-move-arrived.png)

## Screen: /wallet/payment

- **URL:** `/wallet/payment?id=<payment id>` — one payment of the signed-in member's wallet, opened from a row of the **Payments** list on `/wallet`.
- **What the user sees:** The same frame as `/wallet`: one top-left arrow (the previous in-app view, the list when opened from it, or `/welcome` when this tab has none) and the wordmark, **Menu** top-right. The heading **Payment** is for screen readers only. At the top, centred: a round badge with the direction arrow, the title (a gift on your post, Gift when a gift memo was sent, Gift on your post when one was received, Shop payment for a shop memo, the paid Lightning address, the description, the on-chain direction, or Received / Sent; neither gift nor shop memo is shown as the description, and a gift memo's 64 hex digits are the payment hash when the payment has none of its own), the amount large with **+** or **−** (a failed payment struck through and muted). A shop payment shows the currency figure stored on that charge under it (`useShopChargeFigure`, then `committedFiatFigure` with the visitor's fiat as preferred). While that read is pending, on a 404, or after a failed read, and for a payment that is not a shop charge, the line under the amount is the current spot once a rate is loaded, and is left out while that rate is loading or a shop receipt is still out. A missing stored string shows that spot, and a status pill: **Completed** in green, **Pending** in the notice colour, **Failed** in red. A resolved heart replaces the direction badge and the **Gift** title with the filled heart and that post card. A payment that is still pending keeps the direction arrow and the **Gift** title and is not looked up. A loan repayment, as the member who was repaid or the member who paid it, replaces the direction badge with the hand-with-coins icon in the accent colour, shows the title **Loan repayment**, and shows the same post card for its credit note (author and text, linking to `/messages/<credit note id>`); until that lookup returns the screen looks as before. A pending send adds **Still on its way. The amount stays reserved until it arrives or comes back.**; a failed send adds **Nothing left your wallet.** A message that came with the payment (the payer's note, the zap message, or the comment sent to a Lightning address) follows in a soft box; the `repay:` marker of a loan repayment paid over Lightning is not a message, and a loan repayment shows no message box at all. A bordered list shows **Date**, **Type**, **From** (a received, completed Spark payment whose sender the api has named, as a link to that member's profile with the address `<username>@<host>`), **To** (the paid Lightning address as plain text, or a link to that member's profile when the payment names a member; first the paid Lightning address, otherwise, on a sent Spark payment, the recipient's 21.gifts address from the lookup, as a link to that member's profile), **Repayment day** (a loan repayment only: the day of the term, as **3 of 7**, or just the day when the note has no term), **Description** (only when it is not already the title, and never on a loan repayment), **Amount**, **Fee** (**Free** at ₿0; left out for a fee-less receive and for a failed payment), **Total** (a send with a fee), and **Arrived on-chain** (a deposit whose claim fee was deducted); each Bitcoin figure is bitcoin plus one fiat figure. The charge amount uses the stored shop figure. A fee uses the current spot on the fee sats. A shop total keeps the stored charge figure and adds the spot of the fee sats only, in that same currency; a fee in another currency stays beside its own bitcoin and is not a spot of the sum. Any other amount uses the current spot, and omits it only when no rate is loaded. While a shop receipt is still out, the charge amount and the total stay bitcoin. A fee of ₿0 stays Free. A loan repayment then has a **Repayment list** link to `/messages/<credit note id>/repayment-list`. Details is a button that starts closed. Pressing it shows the shortened technical values, each with a Copy icon: **Transaction** and **Output**, **Payment request**, **Payment hash**, **Proof of payment**, and **Payment ID**. **Payment request** is not shown when the other side is known and the value is a Spark payment request. A Lightning payment request stays. The api names the other side only after its own read of the wallet saw the transfer, about once a minute, so the name can be missing right after a payment: the screen asks again after 15 s, 30 s, 60 s, and 120 s while it is open, and once more each time it is opened again. Until a name arrives there is no **From** row and no looked-up **To** row, and no Spark address or Spark payment request takes their place; the Spark payment request stays only under **Details**. A Lightning, on-chain, or token payment is not looked up and keeps its rows; a payment whose other side is not a 21.gifts member never gets a name. An on-chain payment adds **View on mempool.space**, which first asks **Open external link?**. A shop payment shows that stored figure once the receipt returns and does not wait on a spot rate. This screen reads `useSpotRate`. A missing stored string shows the current spot, and the amount stays bitcoin only while that spot is not loaded. The header balance and the Menu wallet balance on this frame still use the current spot. The screen reads the payment again after each wallet sync, so a pending payment updates in place. A missing or unknown id shows **This payment could not be found.**
- **Actions:** Copy a technical value; open that profile from **From** or **To**; open a heart's post or a loan repayment's credit note from its card; open a loan repayment's **Repayment list**; open the transaction on mempool.space after the warning; go back to the previous in-app view (the list when opened from it) with the top-left arrow; open **Menu** (see **Signed-in header**).
- **Calls:** `AppShell`, `WalletChromeLeft`, `SignedInChrome`, `OnboardingGate`, `WalletPaymentDetails`, `useWalletPayment`, `getWalletPayment`, `paymentTitle`, `paymentMessage`, `paymentLookupHash`, `useHeartContext`, `ExternalLinkWarning`, `openInSystemBrowser`, `useShopChargeFigure`, `usePaymentCounterparty`, `walletReportSettled`, `fetchPaymentCounterparties`, `giftsLightningAddress`, `isSparkPaymentRequest`.
- **Defect:** A name that appears only after the api's read about once a minute breaks the [hard rule on events](../../CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based). It is not the intended design.

### Variant: default

Pinned fixture (`?visual=history-rows` with the zap's id, Playwright builds only). A received zap: **Gift on your post**, **+₿2'100** with **$2.10**, **Completed**, the message **Great photo!**, **Type** Instant payment, **Amount**, no fee row, and **Details** is closed, so the payment request, payment hash, proof of payment, and the payment id are not on this screen.

![21.gifts wallet payment zap](images/wallet-payment.png)

### Variant: default-open

The same received zap as default after pressing **Details**, so the payment request, the payment hash, the proof of payment, and the payment id are visible. **Gift on your post** stays.

![21.gifts wallet payment default open](images/wallet-payment-default-open.png)

### Variant: address-send

A payment to the Lightning address **bob@example.com** with the comment **Thanks for dinner**: **−₿10'000**, **To** bob@example.com as plain text, **Fee** ₿3, **Total** ₿10'003 (each with fiat).

![21.gifts wallet payment Lightning-address send](images/wallet-payment-address-send.png)

### Variant: address-send-open

The same Lightning-address send as address-send after pressing **Details**, so the payment request, the payment hash, the proof of payment, and the payment id are visible. **bob@example.com** stays plain text, not a link.

![21.gifts wallet payment Lightning-address send open](images/wallet-payment-address-send-open.png)

### Variant: spark-send

A sent gift of **₿5'000** titled **Gift**, **Type** Wallet transfer, **To** @alice is a link to that member's profile, **Fee** Free, and no **Total** row. **Details** is closed, so the payment request, the payment hash from the gift memo, and the payment id are not on this screen. The memo itself is not shown.

![21.gifts wallet payment wallet transfer](images/wallet-payment-spark-send.png)

### Variant: details-open

The same sent gift as spark-send after pressing **Details**, so the payment request, the payment hash from the gift memo, and the payment id are visible; the memo is not.

![21.gifts wallet payment details open](images/wallet-payment-details-open.png)

### Variant: shop

A shop payment of **₿1** titled **Shop payment**, **Type** Wallet transfer, **Fee** Free, and no **Total** row and no payment hash. **Details** is closed, so the payment request and the payment id are not on this screen. The memo itself is not shown.

![21.gifts wallet payment shop](images/wallet-payment-shop.png)

### Variant: shop-open

The same shop payment as shop after pressing **Details**, so the payment request and the payment id are visible. There is no payment hash. The memo is not shown.

![21.gifts wallet payment shop open](images/wallet-payment-shop-open.png)

### Variant: heart-payment

Pinned with `?visual=heart-payment` and id `b7e4a1c0-6f28-4a55-9c31-0d5e8a7b6c42`. A filled accent heart replaces the direction badge, there is no **Gift** title, and a bordered post card shows author **Ada** and the text **Sunday lunch**, with a chevron, linking to `/messages/11111111-1111-4111-8111-111111111111`. The amount is `−₿1`, **Type** is Wallet transfer, **To** @ada is a link to that member's profile, and **Fee** is Free. **Details** is closed, so the payment request, the payment hash, and the payment id are not on this screen.

![21.gifts wallet payment heart](images/wallet-payment-heart.png)

### Variant: heart-payment-open

The same heart as heart-payment after pressing **Details**, so the payment request, the payment hash from the gift memo, and the payment id are visible. The memo is not shown. Author **Ada** and the text **Sunday lunch** stay, with the chevron, **To** @ada stays a link to that member's profile, and there is still no **Gift** title.

![21.gifts wallet payment heart open](images/wallet-payment-heart-open.png)

### Variant: received-member-unknown

Pinned with `?visual=received-member-unknown` and id `ab12ce00-1545-4000-8000-000000000014`. This is the same payment as received-from-member while the api has not named the other side (it has not read the transfer yet, or the other side is not a 21.gifts member), so there is no **From** row and nothing takes its place. The title is **Received**, the amount is `+₿200` with its fiat figure, and the status is **Completed**. The summary has **Date**, **Type** Wallet transfer, and **Amount** with bitcoin and fiat. There is no **Fee**, **Total**, or **To** row. **Details** is closed, and the Spark payment request is under **Details**.

![21.gifts received payment without a known member](images/wallet-payment-received-member-unknown.png)

### Variant: received-member-unknown-open

Pinned with `?visual=received-member-unknown` and id `ab12ce00-1545-4000-8000-000000000014`, after pressing **Details**. This is the same payment as received-from-member while the api has not named the other side (it has not read the transfer yet, or the other side is not a 21.gifts member), so there is no **From** row and nothing takes its place. The Spark payment request and the payment ID are visible, and there is no payment hash. **Received**, `+₿200` with fiat, **Completed**, and the **Date**, **Type**, and **Amount** rows stay visible. There is no **Fee**, **Total**, or **To** row.

![21.gifts received payment without a known member with details](images/wallet-payment-received-member-unknown-open.png)

### Variant: sent-member-unknown

Pinned with `?visual=sent-member-unknown` and id `ab12ce00-1545-4000-8000-000000000015`. This is the same payment as sent-to-member while the api has not named the other side (it has not read the transfer yet, or the other side is not a 21.gifts member), so there is no **To** row and nothing takes its place. The title is **Sent**, the amount is `−₿200` with fiat, and the status is **Completed**. The summary shows **Date**, **Type** Wallet transfer, **Amount** with fiat, and **Fee** Free. There is no **From** or **Total** row. **Details** is closed, and the Spark payment request is under **Details**.

![21.gifts sent payment without a known member](images/wallet-payment-sent-member-unknown.png)

### Variant: sent-member-unknown-open

Pinned with `?visual=sent-member-unknown` and id `ab12ce00-1545-4000-8000-000000000015`, after pressing **Details**. This is the same payment as sent-to-member while the api has not named the other side (it has not read the transfer yet, or the other side is not a 21.gifts member), so there is no **To** row and nothing takes its place. The Spark payment request and the payment ID are visible, and there is no payment hash. **Sent**, `−₿200` with fiat, **Completed**, and the **Date**, **Type**, **Amount**, and **Fee** rows stay visible. There is no **From** or **Total** row.

![21.gifts sent payment without a known member with details](images/wallet-payment-sent-member-unknown-open.png)

### Variant: received-from-member

Pinned with `?visual=received-from-member` and id `ab12ce00-1545-4000-8000-000000000014`. The incoming payment shows the title **Received**, `+₿200` with its fiat figure, and the **Completed** status. The summary has **Date**, **Type** Wallet transfer, **From** alice@21.gifts linking to `/members/acc_e2e`, and **Amount** with bitcoin and fiat. There is no **Fee**, **Total**, or **To** row. **Details** is closed, so the payment ID is hidden. The Spark payment request is not shown because the other side is known. This payment has no payment hash.

![21.gifts received payment from a member](images/wallet-payment-received-from-member.png)

### Variant: received-from-member-open

The same received payment after pressing **Details**: the payment ID is visible; the Spark payment request is hidden and there is no payment hash. **Received**, `+₿200` with fiat, **Completed**, and the **Date**, **Type**, **From**, and **Amount** rows stay visible. **From** alice@21.gifts remains a link to `/members/acc_e2e`; there is no **Fee**, **Total**, or **To** row.

![21.gifts received payment from a member with details](images/wallet-payment-received-from-member-open.png)

### Variant: sent-to-member

Pinned with `?visual=sent-to-member` and id `ab12ce00-1545-4000-8000-000000000015`. The title is **Sent**, the amount is `−₿200` with fiat, and the status is **Completed**. The summary shows **Date**, **Type** Wallet transfer, **To** bob@21.gifts linking to `/members/acc_bob`, **Amount** with fiat, and **Fee** Free. There is no **From** or **Total** row. **Details** is closed and the payment ID is hidden.

![21.gifts sent payment to a member](images/wallet-payment-sent-to-member.png)

### Variant: sent-to-member-open

The same sent payment after pressing **Details**: the payment ID is visible, the Spark payment request is hidden, and there is no payment hash. **Sent**, `−₿200` with fiat, **Completed**, and the **Date**, **Type**, **To**, **Amount**, and **Fee** rows remain visible. **To** bob@21.gifts remains a member link; there is no **From** or **Total** row.

![21.gifts sent payment to a member with details](images/wallet-payment-sent-to-member-open.png)

### Variant: heart-payment-pending

Pinned with `?visual=heart-payment-pending` and id `b7e4a1c0-6f28-4a55-9c31-0d5e8a7b6c42`. The post lookup has not returned: the direction badge stays, the **Gift** title stays, and there is no post card. The amount is `−₿1`, **Type** is Wallet transfer, **To** @ada is a link to that member's profile, and **Fee** is Free. **Details** is closed, so the payment request, the payment hash, and the payment id are not on this screen.

![21.gifts wallet payment heart pending](images/wallet-payment-heart-pending.png)

### Variant: heart-payment-pending-open

The same pending heart as heart-payment-pending after pressing **Details**, so the payment request, the payment hash from the gift memo, and the payment id are visible. The memo is not shown. The direction badge stays, the **Gift** title stays, **To** @ada stays a link to that member's profile, and there is no post card.

![21.gifts wallet payment heart pending open](images/wallet-payment-heart-pending-open.png)

### Variant: repayment-payment

Pinned with `?visual=repayment-payment` and id `c2a8f5e1-3b7d-4c9a-8e21-5f6d7a8b9c03`. A loan repayment received over Lightning, for the member as giver: the hand-with-coins icon in the accent colour replaces the direction badge, the title is **Loan repayment**, the amount is `+₿2'100` with its spot, and a bordered card shows author **Ben** and the text **New bike tyres**, with a chevron, linking to `/messages/22222222-2222-4222-8222-222222222222`. There is no message box and no `repay:` marker. **Type** is Instant payment, **Repayment day** is **3 of 7**, and there is no fee row. **Repayment list** links to that note's repayment list. **Details** is closed.

![21.gifts wallet payment repayment](images/wallet-payment-repayment.png)

### Variant: repayment-payment-open

The same repayment as repayment-payment after pressing **Details**, so the payment request, the payment hash, the proof of payment, and the payment id are visible. The `repay:` marker is still not shown. The title **Loan repayment**, the card for **Ben** and **New bike tyres**, **Repayment day** **3 of 7**, and **Repayment list** stay.

![21.gifts wallet payment repayment open](images/wallet-payment-repayment-open.png)

### Variant: pending

A Lightning send still in flight (**Sticker pack #42**): the **Pending** pill with **Still on its way. The amount stays reserved until it arrives or comes back.**, its fee and total, and no proof of payment yet.

![21.gifts wallet payment pending](images/wallet-payment-pending.png)

### Variant: pending-open

The same pending Lightning send as pending after pressing **Details**, so the payment request, the payment hash, and the payment id are visible. There is no proof of payment. **Still on its way. The amount stays reserved until it arrives or comes back.** stays.

![21.gifts wallet payment pending open](images/wallet-payment-pending-open.png)

### Variant: failed

A failed Lightning send (**Hardware wallet**): the amount struck through, the **Failed** pill with **Nothing left your wallet.**, and no fee or total.

![21.gifts wallet payment failed](images/wallet-payment-failed.png)

### Variant: failed-open

The same failed Lightning send as failed after pressing **Details**, so the payment request, the payment hash, and the payment id are visible. There is no proof of payment. **Nothing left your wallet.** stays.

![21.gifts wallet payment failed open](images/wallet-payment-failed-open.png)

### Variant: deposit

An on-chain deposit: **On-chain deposit**, **Fee** ₿254, **Arrived on-chain** ₿44'000. **Details** is closed, so the **Transaction**, **Output**, and **View on mempool.space** are not on this screen.

![21.gifts wallet payment deposit](images/wallet-payment-deposit.png)

### Variant: deposit-open

The same on-chain deposit as deposit after pressing **Details**, so **Transaction**, **Output**, the payment id, and **View on mempool.space** are visible. There is no payment hash. The external-link dialog is not open.

![21.gifts wallet payment deposit open](images/wallet-payment-deposit-open.png)

### Variant: withdraw

An on-chain withdrawal: **On-chain withdrawal**, **−₿40'000**, **Fee** ₿1'840, **Total** ₿41'840. **Details** is closed, so the **Transaction** and **View on mempool.space** are not on this screen.

![21.gifts wallet payment withdrawal](images/wallet-payment-withdraw.png)

### Variant: withdraw-open

The same on-chain withdrawal as withdraw after pressing **Details**, so **Transaction**, the payment id, and **View on mempool.space** are visible. There is no **Output** and no payment hash. The external-link dialog is not open.

![21.gifts wallet payment withdrawal open](images/wallet-payment-withdraw-open.png)

### Variant: missing

An id the wallet does not know: only **This payment could not be found.**

![21.gifts wallet payment not found](images/wallet-payment-missing.png)

### Variant: load-error

The wallet is open but reading the payment failed (Playwright pin `?visual=history-error`): **This payment could not be loaded. Please try again.** in the danger colour, and **Try again**.

![21.gifts wallet payment load error](images/wallet-payment-load-error.png)

### Variant: copied

The deposit after **Details** was opened, then **Copy** on **Payment ID**: that row's icon turns into a green check for two seconds (and a screen reader hears **Copied**).

![21.gifts wallet payment copied](images/wallet-payment-copied.png)

### Variant: external-link

The deposit after **Details** was opened, then **View on mempool.space**: the **Open external link?** dialog over the screen, with **Open link** and **Close**; only **Open link** leaves 21.gifts.

![21.gifts wallet payment external link](images/wallet-payment-external-link.png)

### Variant: loading

The spot read never answers (`**/fx/spot` stays open) for a payment that is not a shop or till charge. The payment itself is known, so the large amount **+₿2'100** shows at once and no fiat line is derived from the spot. The header balance on this frame may stay a skeleton while that spot is unanswered. A shop or till charge shows the stored currency figure as soon as the receipt returns. A missing stored string stays absent, and the amount stays bitcoin.

![21.gifts wallet payment loading](images/wallet-payment-loading.png)

### Variant: locked

Opened directly (a reload or a new tab) without the wallet phrase in this tab (pin `?visual=balance-locked`, Playwright builds only): the ordinary login card appears in place of the payment, with **Log in**. Once login opens the wallet, the payment loads.

![21.gifts wallet payment locked](images/wallet-payment-locked.png)

### Variant: connecting

The same while the wallet is opening (pin `?visual=balance-connecting`): the spinner and **Opening your wallet…**.

![21.gifts wallet payment connecting](images/wallet-payment-connecting.png)

### Variant: downloading

The same while the wallet code is still downloading for the first time in this page (pin `?visual=balance-downloading`): the spinner and **Downloading wallet…**. The download has no time limit and is never replaced by a page reload.

![21.gifts wallet payment downloading](images/wallet-payment-downloading.png)

### Variant: error

The same when the wallet could not be opened (pin `?visual=balance-error`): **Your wallet could not be opened. Please try again.** and **Try again**.

![21.gifts wallet payment error](images/wallet-payment-error.png)

### Variant: prf-unsupported

The same on a phone or browser that cannot hold the wallet (pin `?visual=balance-locked-prf-unsupported`): the ordinary login card stays in place of the payment, with the no-PRF alert above **Log in**.

![21.gifts wallet payment no PRF](images/wallet-payment-prf-unsupported.png)

### Variant: locked-error

The same when opening the wallet failed for another reason (pin `?visual=balance-locked-error`): the login card stays in place of the payment, with **Something went wrong. Please try again.** (`login.error`) above **Log in**.

![21.gifts wallet payment login error](images/wallet-payment-locked-error.png)

### Variant: locked-passkey-missed

The login card in place of the payment on `/wallet/payment` (`?visual=balance-locked`) after **Log in** when the prompt that asks only for the account's wallet passkey ended without an answer. The card stays, with **Your wallet's passkey did not answer. If it is on another device, press Log in again to choose that device or another passkey.** (`login.heldPasskeyMissed`) above **Log in**, and the next **Log in** offers every passkey. The payment is not loaded.

![21.gifts wallet payment login card, wallet passkey did not answer](images/wallet-payment-locked-passkey-missed.png)

### Variant: setup-failed

The same when the background wallet setup gave up (pin `?visual=balance-setup-failed`): the balance shows **Your wallet could not be set up yet.** (`walletSetup.error`) with a secondary **Try again** under it.

![21.gifts wallet payment setup failed](images/wallet-payment-setup-failed.png)

## Screen: /loans/repay

- **URL:** `/loans/repay` — the signed-in member's one repayment screen for every loan still collecting or being repaid. It uses the ordinary top-left history arrow and **Menu**; there is no second Back control.
- **What the user sees:** The due box comes first and keeps all existing due, recipient, wallet, top-up, waiting, Sunday, success, and error states. Beneath it, **Your loan** or **Your loans** lists the plan, progress and **Repayment list**. Every loan then shows **Pay more** with the shared `AmountEntry` as a fixed loan-unit field with no switch: sats for a BTC loan or the loan currency for a fiat loan, plus the live other-unit counter, exact **Max**, and **Pay this amount**. BTC figures in validation, server-limit, confirmation, waiting, and shortfall copy carry the preferred-fiat spot whenever it is available. Fiat confirmations and waiting rows keep the trimmed typed or returned decimal verbatim with only its currency prefix beside bitcoin. Validation sits directly under the field while typing; malformed, zero, over-maximum, and rate-less amounts are disabled. A collecting loan says its first payment ends collecting, confirms that permanent consequence before paying, and also offers a final **End collecting** dialog; both dialogs say a new loan is needed to collect more. A closed loan still shows **Pay more** but no collecting controls. Maximum api refusals replace the draft with the returned limit; open earlier payments, Sunday rest, throttling, unavailable service, missing requirements, and request failures have clear inline messages. A BTC loan without an api maximum says that its repayment maximum is unavailable, not that a BTC exchange rate is missing. The empty state says **You have no loan to repay.** A failed read says **Could not load your loans.** with **Try again**.
- **Actions:** Open or close **Who gets paid**; tap **Send** once to pay all currently payable shares; when short, open **Top up your wallet**, copy the own address, or send now exactly the shares the link names. Per loan, enter a free amount, choose exact **Max**, and use **Pay this amount**; a collecting loan confirms that its first payment ends collecting and independently confirms **End collecting** as final. Open **Repayment list**, retry a failed load, use the single top-left arrow, or open **Menu**.
- **Correctness details:** A fiat loan needs both a positive `maxAmount` and a positive `maxSats` availability signal before Max or payment is enabled; a BTC maximum must likewise be positive. Zero maxima are unavailable and show the existing maximum-unavailable feedback instead of filling the field with zero. The body sent to prepay remains in the loan currency: whole sats for BTC, the trimmed loan-currency decimal for fiat. Validation compares bigint sats/cents; fiat input is limited only by `maxAmount` cents, while `maxSats` supplies availability and the bitcoin displayed beside that exact amount. Max preserves the api's exact maximum pair even when the current spot differs. If a collecting-loan pay dialog becomes invalid or payment becomes unavailable while open, its pay action disables and never changes into **End collecting permanently**. Both collecting confirmations move focus into the dialog, trap Tab and Shift+Tab, close on Escape, make the page controls behind them inert, and restore focus to their opener. The hook's active kind and message id keep prepay/close sending, failure, waiting, and shortfall inside only the matching `LoanPayMore`; the due box uses those states only for a due run. Waiting recipients and typed action errors likewise apply only to their matching loan. A final prepayment remembers the loan list before starting, so an empty refreshed list renders repayment success rather than the ordinary no-loan state.
- **Calls:** `LoanRepayPage`, `LoanRepayScreen`, `LoanPayMore`, `useMyLoans`, `useLoanRepay`, `useSpotRate`, `getRepayment`, `postRepaymentDue`, `prepayLoan`, `closeLoan`, `checkLoanAmount`, `loanMaxInput`, `isCollecting`, `payFromWallet`, `WalletOwnAddress`, `WalletSetupNote`, `GET /me/loans`, `GET /messages/:id/repayment`, and the no-body/free-amount `repayment`, `due`, and `close` POST routes.

### Variant: default

Loan A ready to pay: **Due today**, **₿1'000** with **$1.00** under it, **to 3 people**, closed **Who gets paid**, **From your wallet · ₿21'000 · $21.00**, and **Send ₿1'000 · $1.00**. **Your loan** shows the sewing-machine text, **₿30'000 · $30.00 · 30 days · ₿1'000 · $1.00 per day**, **Repaid ₿11'000 · $11.00 of ₿30'000 · $30.00**, **Day 12 of 30**, and **Repayment list**.

![21.gifts loans repay](images/loans-repay.png)

### Variant: who-open

The default state after **Who gets paid** is opened. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**; the due total remains **₿1'000 · $1.00** and the one-tap Send control remains visible.

![21.gifts loans repay recipients](images/loans-repay-who-open.png)

### Variant: ledger-loading

Loan A is ready to pay while its repayment list never arrives. The due box still says **Due today**, **₿1'000** with **$1.00** under it, and **to 3 people** from the loan; **Who gets paid** is closed. **From your wallet · ₿21'000 · $21.00** and **Send ₿1'000 · $1.00** remain. The send-now link is hidden. **Your loan** still shows the sewing-machine text and progress.

![21.gifts loans repay ledger loading](images/loans-repay-ledger-loading.png)

### Variant: ledger-loading-who-open

The same loading state after **Who gets paid** is opened. The list shows a muted **Loading who gets paid…** status line with a spinner; Bruno, Carla, and Diego are absent. The due total remains **₿1'000 · $1.00**, Send remains, and the send-now link stays hidden.

![21.gifts loans repay ledger loading who open](images/loans-repay-ledger-loading-who-open.png)

### Variant: ledger-error

Loan A is ready to pay after **GET /messages/:id/repayment** answers 500. The due box still says **Due today**, **₿1'000** with **$1.00** under it, and **to 3 people** from the loan; **Who gets paid** is closed. **From your wallet · ₿21'000 · $21.00** and **Send ₿1'000 · $1.00** remain. The send-now link is hidden.

![21.gifts loans repay ledger error](images/loans-repay-ledger-error.png)

### Variant: ledger-error-who-open

The same failed-list state after **Who gets paid** is opened. The list shows a red **Could not load who gets paid for this loan.** alert; Bruno, Carla, and Diego are absent. The due total remains **₿1'000 · $1.00**, Send remains, and the send-now link stays hidden.

![21.gifts loans repay ledger error who open](images/loans-repay-ledger-error-who-open.png)

### Variant: unavailable

Loan A still shows **Due today**, **₿1'000 · $1.00**, **to 3 people**, and the loan progress. In place of wallet balance and Send, it says **Your 21.gifts wallet is not available here, so this cannot be paid.**

![21.gifts loans repay unavailable wallet](images/loans-repay-unavailable.png)

### Variant: unavailable-who-open

The unavailable-wallet state with **Who gets paid** open. Loan A still shows **Due today**, **₿1'000** and **$1.00**, **to 3 people**, and the loan progress. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. In place of wallet balance and Send, it says **Your 21.gifts wallet is not available here, so this cannot be paid.**

![21.gifts loans repay unavailable who open](images/loans-repay-unavailable-who-open.png)

### Variant: connecting

Loan A still shows its due amount, recipients, and progress. The wallet is not ready, so the pay area has a spinner and **Checking your wallet…** instead of balance and Send controls.

![21.gifts loans repay connecting wallet](images/loans-repay-connecting.png)

### Variant: connecting-who-open

The connecting-wallet state with **Who gets paid** open. Loan A still shows its due amount, recipients, and progress. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. The pay area has a spinner and **Checking your wallet…** instead of balance and Send controls.

![21.gifts loans repay connecting who open](images/loans-repay-connecting-who-open.png)

### Variant: setup-failed

Loan A still shows its due amount, recipients, and progress. The pay area says **Your wallet could not be set up yet.** and offers **Try again**.

![21.gifts loans repay wallet setup failed](images/loans-repay-setup-failed.png)

### Variant: setup-failed-who-open

The wallet-setup-failed state with **Who gets paid** open. Loan A still shows its due amount, recipients, and progress. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. The pay area says **Your wallet could not be set up yet.** and offers **Try again**.

![21.gifts loans repay setup failed who open](images/loans-repay-setup-failed-who-open.png)

### Variant: loading

The initial `GET /me/loans` is still pending. A spinner and **Loading your loans…** appear below the signed-in header; no due or loan card is shown yet.

![21.gifts loans repay loading](images/loans-repay-loading.png)

### Variant: multi

Two payable loans are combined: **Due today**, **₿2'200** with **$2.20** under it, **to 5 people · 2 loans**, **From your wallet · ₿21'000 · $21.00**, and **Send ₿2'200 · $2.20**. **Your loans** contains the sewing-machine loan and the school-books loan; the latter shows **₱300.00 · 10 days · ₱30.00 per day**, **Repaid ₱120.00 · ₿4'800 of ₱300.00**, and **Day 5 of 10**.

![21.gifts loans repay multiple loans](images/loans-repay-multi.png)

### Variant: multi-who-open

The two-loan state with **Who gets paid** open. Rows are grouped under each loan text: Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20** for the sewing-machine loan; Elena **₱18.00** and Farid **₱12.00** for school books.

![21.gifts loans repay multiple recipients](images/loans-repay-multi-who-open.png)

### Variant: fiat

The PHP loan alone leads with its own currency: **Due today**, large **₱30.00**, **to 2 people**, **From your wallet · ₿21'000 · $21.00**, and **Send ₱30.00 · ₿1'200**. Its plan is **₱300.00 · 10 days · ₱30.00 per day** and its repaid line is **Repaid ₱120.00 · ₿4'800 of ₱300.00**.

![21.gifts loans repay fiat-defined loan](images/loans-repay-fiat.png)

### Variant: fiat-who-open

The PHP loan with **Who gets paid** open. The box still leads with **Due today**, large **₱30.00**, **to 2 people**, **From your wallet · ₿21'000 · $21.00**, and **Send ₱30.00 · ₿1'200**. The list shows Elena **₱18.00** and Farid **₱12.00**.

![21.gifts loans repay fiat who open](images/loans-repay-fiat-who-open.png)

### Variant: waiting-fiat

The PHP loan while Farid cannot receive yet. The box shows **Due today**, large **₱18.00**, **to 1 person**, and the muted note **₱12.00 · ₿480 waits for a lender who hasn't set up their wallet yet. You'll be able to send it once they do.**, which gives the stored fiat figure of the waiting share with its bitcoin. The button is **Send ₱18.00 · ₿720**.

![21.gifts loans repay waiting fiat](images/loans-repay-waiting-fiat.png)

### Variant: waiting-fiat-who-open

The PHP waiting state with **Who gets paid** open: Elena **₱18.00** is an ordinary row; Farid **₱12.00** is a muted row with **Waiting for Farid to set up their wallet** under the name, without a warning icon. The button is still **Send ₱18.00 · ₿720**.

![21.gifts loans repay waiting fiat recipient](images/loans-repay-waiting-fiat-who-open.png)

### Variant: behind

Loan A is overdue. The danger-colour heading says **You're 2 days behind**, with large **₿3'000** and muted **$3.00** under it, **to 3 people**, and **Send ₿3'000 · $3.00**. **Who gets paid** is closed (see `behind-who-open`).

![21.gifts loans repay behind](images/loans-repay-behind.png)

### Variant: behind-who-open

The behind due box with **Who gets paid** open. The danger-colour heading says **You're 2 days behind**, with large **₿3'000** and muted **$3.00** under it, **to 3 people**, and **Send ₿3'000 · $3.00**. The list shows Bruno · **Oct 5** **₿500 · $0.50**, Carla · **Oct 5** **₿300 · $0.30**, Diego · **Oct 5** **₿200 · $0.20**, Bruno · **Oct 6** **₿500 · $0.50**, Carla · **Oct 6** **₿300 · $0.30**, Diego · **Oct 6** **₿200 · $0.20**, then today's Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**.

![21.gifts loans repay behind who open](images/loans-repay-behind-who-open.png)

### Variant: waiting

Diego cannot receive yet. The box shows **Due today**, **₿800 · $0.80**, **to 2 people**, and the muted note **₿200 · $0.20 waits for a lender who hasn't set up their wallet yet. You'll be able to send it once they do.** without a warning icon. The button is **Send ₿800 · $0.80**.

![21.gifts loans repay waiting lender](images/loans-repay-waiting.png)

### Variant: waiting-who-open

The waiting state with **Who gets paid** open: Bruno **₿500 · $0.50** and Carla **₿300 · $0.30** are ordinary rows; Diego **₿200 · $0.20** is a muted row with **Waiting for Diego to set up their wallet** under the name, without a warning icon.

![21.gifts loans repay waiting recipient](images/loans-repay-waiting-who-open.png)

### Variant: waiting-all

All three lenders are unavailable. The box says **Nothing to send now** with no amount and no people count, followed by the muted note **Your lenders haven't set up their wallets yet. Today's payment waits until they do.** There is no wallet balance line or Send control.

![21.gifts loans repay all lenders waiting](images/loans-repay-waiting-all.png)

### Variant: waiting-all-who-open

The all-lenders-waiting state with **Who gets paid** open. The box still says **Nothing to send now** with no amount; Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20** are muted rows, each with its own **Waiting for … to set up their wallet** line under the name (for example **Waiting for Bruno to set up their wallet**) and no warning icon. **Your lenders haven't set up their wallets yet. Today's payment waits until they do.** remains visible, with no wallet balance line or Send control.

![21.gifts loans repay all waiting recipients](images/loans-repay-waiting-all-who-open.png)

### Variant: short

The due amount remains **₿1'000 · $1.00**, but the wallet has only **₿600**. The bordered box says **Not enough in your wallet** and **Your wallet has ₿600 · $0.60. Still missing ₿400 · $0.40.**, with **Top up your wallet**. Below it, **Send ₿500 · $0.50 now to Bruno, the rest after your top-up** offers the oldest share that fits.

![21.gifts loans repay short balance](images/loans-repay-short.png)

### Variant: short-who-open

The short-balance state with **Who gets paid** open. The due amount remains **₿1'000 · $1.00**, the wallet has only **₿600**, and the bordered box still says **Not enough in your wallet** and **Your wallet has ₿600 · $0.60. Still missing ₿400 · $0.40.**, with **Top up your wallet** and **Send ₿500 · $0.50 now to Bruno, the rest after your top-up**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**.

![21.gifts loans repay short who open](images/loans-repay-short-who-open.png)

### Variant: fee-gap

The wallet covers Loan A's due amount but not its fee. The bordered box says **Not enough in your wallet** and **Your wallet has ₿1'000 · $1.00. Still missing ₿25 · $0.03.**, with **Top up your wallet**. There is no Send control and no send-now link.

![21.gifts loans repay fee gap](images/loans-repay-fee-gap.png)

### Variant: fee-gap-who-open

The fee-only gap with **Who gets paid** open. The bordered box still says **Not enough in your wallet** and **Your wallet has ₿1'000 · $1.00. Still missing ₿25 · $0.03.**, with **Top up your wallet**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. There is no Send control and no send-now link.

![21.gifts loans repay fee gap who open](images/loans-repay-fee-gap-who-open.png)

### Variant: fee-gap-topup

The same fee-only gap after **Top up your wallet** is pressed. The box keeps **Your wallet has ₿1'000 · $1.00. Still missing ₿25 · $0.03.**, then shows **To add Bitcoin, send it to your address:**, Ada's 21.gifts address, exactly one Open CryptoPay QR, an icon-only **Copy**, and **Waiting for your top-up…**. There is still no Send control or send-now link.

![21.gifts loans repay fee gap top-up](images/loans-repay-fee-gap-topup.png)

### Variant: fee-gap-topup-who-open

The fee-only gap after **Top up your wallet** is pressed, with **Who gets paid** open. The box keeps **Your wallet has ₿1'000 · $1.00. Still missing ₿25 · $0.03.**, then shows **To add Bitcoin, send it to your address:**, Ada's 21.gifts address, exactly one Open CryptoPay QR, an icon-only **Copy**, and **Waiting for your top-up…**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. There is still no Send control or send-now link.

![21.gifts loans repay fee gap topup who open](images/loans-repay-fee-gap-topup-who-open.png)

### Variant: fee-gap-topup-copied

The fee-only top-up after its icon-only **Copy** is pressed. The box still shows **Your wallet has ₿1'000 · $1.00. Still missing ₿25 · $0.03.**, Ada's address, exactly one Open CryptoPay QR, and **Waiting for your top-up…**; the copy icon is a green check with accessible name **Copied**, with no visible Copy or Copied text. There is no Send control or send-now link.

![21.gifts loans repay copied fee gap top-up](images/loans-repay-fee-gap-topup-copied.png)

### Variant: fee-gap-topup-copied-who-open

The fee-only top-up after its icon-only **Copy** is pressed, with **Who gets paid** open. The box still shows **Your wallet has ₿1'000 · $1.00. Still missing ₿25 · $0.03.**, Ada's address, exactly one Open CryptoPay QR, and **Waiting for your top-up…**; the copy icon is a green check with accessible name **Copied**, with no visible Copy or Copied text. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. There is no Send control or send-now link.

![21.gifts loans repay fee gap topup copied who open](images/loans-repay-fee-gap-topup-copied-who-open.png)

### Variant: topup

The short-balance state after **Top up your wallet** is pressed. The box keeps **₿600 · $0.60** and **₿400 · $0.40**, then shows **To add Bitcoin, send it to your address:**, Ada's 21.gifts address, its Open CryptoPay QR, an icon-only **Copy**, and **Waiting for your top-up…**. The **Send ₿500 · $0.50 now to Bruno…** link remains below.

![21.gifts loans repay wallet top-up](images/loans-repay-topup.png)

### Variant: topup-who-open

The short-balance state after **Top up your wallet** is pressed, with **Who gets paid** open. The box keeps **₿600 · $0.60** and **₿400 · $0.40**, then shows **To add Bitcoin, send it to your address:**, Ada's 21.gifts address, its Open CryptoPay QR, an icon-only **Copy**, and **Waiting for your top-up…**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. The **Send ₿500 · $0.50 now to Bruno…** link remains below.

![21.gifts loans repay topup who open](images/loans-repay-topup-who-open.png)

### Variant: topup-copied

The short-balance top-up after its icon-only **Copy** is pressed. The box still shows **Your wallet has ₿600 · $0.60. Still missing ₿400 · $0.40.**, Ada's address, its Open CryptoPay QR, and **Waiting for your top-up…**; the copy icon is a green check with accessible name **Copied**, with no visible Copy or Copied text. The **Send ₿500 · $0.50 now to Bruno…** link remains below.

![21.gifts loans repay copied wallet top-up](images/loans-repay-topup-copied.png)

### Variant: topup-copied-who-open

The short-balance top-up after its icon-only **Copy** is pressed, with **Who gets paid** open. The box still shows **Your wallet has ₿600 · $0.60. Still missing ₿400 · $0.40.**, Ada's address, its Open CryptoPay QR, and **Waiting for your top-up…**; the copy icon is a green check with accessible name **Copied**, with no visible Copy or Copied text. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. The **Send ₿500 · $0.50 now to Bruno…** link remains below.

![21.gifts loans repay topup copied who open](images/loans-repay-topup-copied-who-open.png)

### Variant: sending

After the one-tap Send action, the due box keeps **₿1'000 · $1.00** and replaces the wallet controls with a spinner and **Sending ₿1'000 · $1.00…**. There is no confirmation step. With 61 PHP shares of one loan, the full **Send** and this sending line name only the first 60 shares the due request can return, **₱60.00 · ₿6'000**, never the 61-share payable.

![21.gifts loans repay sending](images/loans-repay-sending.png)

### Variant: sending-who-open

The sending state with **Who gets paid** open. The due box keeps **₿1'000 · $1.00** and replaces the wallet controls with a spinner and **Sending ₿1'000 · $1.00…**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. There is no confirmation step.

![21.gifts loans repay sending who open](images/loans-repay-sending-who-open.png)

### Variant: partial

Bruno's **₿500** share was sent and Carla plus Diego remain. The heading is **Still due today**, the amount is **₿500** with **$0.50** under it, and the box says **Sent ₿500 · $0.50 to Bruno** before **From your wallet · ₿21'000 · $21.00** and **Send ₿500 · $0.50**.

![21.gifts loans repay partial payment](images/loans-repay-partial.png)

### Variant: partial-who-open

The partial-payment state with **Who gets paid** open. Bruno's **₿500** share was sent and Carla plus Diego remain. The heading is **Still due today**, the amount is **₿500** with **$0.50** under it, and the box says **Sent ₿500 · $0.50 to Bruno** before **From your wallet · ₿21'000 · $21.00** and **Send ₿500 · $0.50**. The list shows Carla **₿300 · $0.30** and Diego **₿200 · $0.20**.

![21.gifts loans repay partial who open](images/loans-repay-partial-who-open.png)

### Variant: repaid

Today's shares are settled and the loan has **Repaid ₿12'000 · $12.00 of ₿30'000 · $30.00**. The `repay-repaid` pin shows the green **Repaid** result with the stored amount(s) of the shares that actually went out and their bitcoin (bitcoin with the current spot when an amount is missing), and **Next: tomorrow, ₿1'000 · $1.00 to 3 people** above the updated loan bar.

![21.gifts loans repay completed day](images/loans-repay-repaid.png)

### Variant: last-due

Loan A is on its final day: **Due today · last payment**, **₿1'000 · $1.00**, **to 3 people**, and **Send ₿1'000 · $1.00**. The loan shows **Repaid ₿29'000 · $29.00 of ₿30'000 · $30.00** and **Day 30 of 30**.

![21.gifts loans repay last payment due](images/loans-repay-last-due.png)

### Variant: last-due-who-open

The last-payment-due state with **Who gets paid** open. Loan A is on its final day: **Due today · last payment**, **₿1'000 · $1.00**, **to 3 people**, and **Send ₿1'000 · $1.00**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. The loan shows **Repaid ₿29'000 · $29.00 of ₿30'000 · $30.00** and **Day 30 of 30**.

![21.gifts loans repay last due who open](images/loans-repay-last-due-who-open.png)

### Variant: last

The final-payment completion is a green box: **That was your last payment** and **Your loan is fully repaid. Everyone got their ₿30'000 · $30.00 back. Thank you!** The finished sewing-machine loan below shows **Repaid ₿30'000 · $30.00 of ₿30'000 · $30.00**, **Day 30 of 30**, and a full progress bar.

![21.gifts loans repay last payment](images/loans-repay-last.png)

### Variant: last-multi

Two loans remain listed after a run that includes Loan A's final payment. The `repay-repaid-multi` pin makes the green box say **Repaid ₿2'200 · $2.20**, then **That was the last payment for “I need a small loan to buy a second-hand sewing machine for…”. It is fully repaid. Everyone got their ₿30'000 · $30.00 back. Thank you!** Loan A shows **Repaid ₿30'000 · $30.00 of ₿30'000 · $30.00**, **Day 30 of 30**, and a full progress bar. Loan B shows **Repaid ₱150.00 · ₿6'000 of ₱300.00**, **Day 5 of 10**, with **Next: tomorrow, ₱30.00 · ₿1'200 to 2 people** unchanged.

![21.gifts loans repay last of multiple loans](images/loans-repay-last-multi.png)

### Variant: nothing-due

The success-outline box says **Nothing due today** and **Next: tomorrow, ₿1'000 · $1.00 to 3 people**. There is no Send control. Loan A below shows **Repaid ₿12'000 · $12.00 of ₿30'000 · $30.00**.

![21.gifts loans repay nothing due](images/loans-repay-nothing-due.png)

### Variant: sunday

The due box contains only **No repayments on Sundays**. There is no amount or Send control; **Your loan** and its repayment bar remain below.

![21.gifts loans repay Sunday](images/loans-repay-sunday.png)

### Variant: unconfirmed

Loan A still shows **Due today**, **₿1'000 · $1.00**, and **to 3 people**. Instead of the wallet controls, the neutral status says **This payment is not confirmed yet. Check your balance again later.**

![21.gifts loans repay unconfirmed](images/loans-repay-unconfirmed.png)

### Variant: unconfirmed-who-open

The unconfirmed-send state with **Who gets paid** open. Loan A still shows **Due today**, **₿1'000 · $1.00**, and **to 3 people**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. Instead of the wallet controls, the neutral status says **This payment is not confirmed yet. Check your balance again later.**

![21.gifts loans repay unconfirmed who open](images/loans-repay-unconfirmed-who-open.png)

### Variant: failed

The due box keeps **₿1'000 · $1.00** and shows the red alert **Could not start the Bitcoin payment**. The ready controls return below it: **From your wallet · ₿21'000 · $21.00** and **Send ₿1'000 · $1.00**.

![21.gifts loans repay failed](images/loans-repay-failed.png)

### Variant: failed-who-open

The failed-send state with **Who gets paid** open. The due box keeps **₿1'000 · $1.00** and shows the red alert **Could not start the Bitcoin payment**. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20**. The ready controls return below it: **From your wallet · ₿21'000 · $21.00** and **Send ₿1'000 · $1.00**.

![21.gifts loans repay failed who open](images/loans-repay-failed-who-open.png)

### Variant: failed-cannot-receive

The failed-send state when the api answered `cannot_receive` for a lender's share. The due box keeps **₿1'000 · $1.00** and shows the red alert **A lender's wallet can't receive yet.** The ready controls return below it: **From your wallet · ₿21'000 · $21.00** and **Send ₿1'000 · $1.00**.

![21.gifts loans repay failed cannot receive](images/loans-repay-failed-cannot-receive.png)

### Variant: failed-cannot-receive-who-open

The same state with **Who gets paid** open. The list shows Bruno **₿500 · $0.50**, Carla **₿300 · $0.30**, and Diego **₿200 · $0.20** under the red alert **A lender's wallet can't receive yet.**

![21.gifts loans repay failed cannot receive who open](images/loans-repay-failed-cannot-receive-who-open.png)

### Variant: collecting

With Loan A still collecting, there is no due box. **Your loan** shows the sewing-machine text, **₿30'000 · $30.00 · 30 days · ₿1'000 · $1.00 per day**, **Not fully funded yet.**, and **Repayment list**; this screen does not show a funding bar. It also shows **Pay more**, a fixed ₿ field with its live USD counter, **Max**, the notice that the first payment ends collecting, **Pay this amount**, and **End collecting**.

![21.gifts loans repay collecting](images/loans-repay-collecting.png)

### Variant: collecting-connecting

With Loan A still collecting and no due box, the Pay-more-only wallet feedback shows a spinner and **Checking your wallet…** below AmountEntry. The fixed ₿ field, **Max**, the collecting notice, **Pay this amount**, and **End collecting** remain visible.

![21.gifts loans repay collecting wallet connecting](images/loans-repay-collecting-connecting.png)

### Variant: collecting-setup-failed

With Loan A still collecting and no due box, the Pay-more-only wallet feedback shows **Your wallet could not be set up yet.** and **Try again** below AmountEntry. The collecting notice and **End collecting** remain visible while payment is disabled.

![21.gifts loans repay collecting wallet setup failed](images/loans-repay-collecting-setup-failed.png)

### Variant: collecting-unavailable

With Loan A still collecting and no due box, the Pay-more-only wallet feedback says **Your wallet is not available here. Open this page in the 21.gifts app to pay.** The fixed ₿ field and collecting controls remain visible while **Pay this amount** is disabled.

![21.gifts loans repay collecting wallet unavailable](images/loans-repay-collecting-unavailable.png)

### Variant: pay-more-max

Loan A after **Max**: AmountEntry stays in the loan's fixed ₿ unit, contains the exact current maximum **19000**, shows the live **$19.00** counter, and enables **Pay this amount**. The ordinary due-payment controls remain unchanged above it.

![21.gifts loans repay pay more maximum](images/loans-repay-pay-more-max.png)

### Variant: pay-more-fiat

The PHP loan with **5.00** typed in its fixed loan-currency AmountEntry. The field label is **Amount (PHP)**, there is no unit switch, and the live counter directly under the field shows the bitcoin it buys. Max and **Pay this amount** remain beside and below the shared control.

![21.gifts loans repay pay more fiat](images/loans-repay-pay-more-fiat.png)

### Variant: pay-more-above-max

Loan A while **19001** is entered: the field is invalid, its live counter remains under the AmountEntry, **Enter at most ₿19'000 · $19.00.** sits directly below it, and **Pay this amount** is disabled.

![21.gifts loans repay pay more above maximum](images/loans-repay-pay-more-above-max.png)

### Variant: pay-more-invalid

Loan A with malformed sats input **12.5**. The standard AmountEntry marks the field invalid, shows **Enter a whole ₿ amount greater than zero.** directly below it, and disables **Pay this amount**. The same registered invalid state and currency-specific error appear when an edited amount is cleared; an untouched empty field stays quiet.

![21.gifts loans repay malformed pay more amount](images/loans-repay-pay-more-invalid.png)

### Variant: pay-more-no-rate

A PHP loan without a current conversion rate, so `totalSats`, both due sat totals, `next.sats`, and `maxSats` are null. Unknown sat figures for the due, waiting, next, total, and maximum amounts are shown without bitcoin. The screen still shows the combined stored fiat figures: **₱18.00** due, **₱12.00** waiting, and **Next: tomorrow, ₱30.00 to 1 person**, with no bitcoin figure on those amounts and no **Send**. Already repaid amounts keep their stored sats, so the progress reads **Repaid ₿6'000 · ₱120.00 of ₱300.00**. AmountEntry stays in the fixed PHP loan unit without a switch and shows **No exchange rate yet**. **Pay more** also explains **No PHP exchange rate is available now, so paying more is disabled.** Both **Max** and **Pay this amount** are disabled.

![21.gifts loans repay pay more without rate](images/loans-repay-pay-more-no-rate.png)

### Variant: pay-more-no-maximum

A BTC loan without a currently available repayment maximum. AmountEntry stays in the fixed ₿ loan unit and **Pay more** explains **No BTC repayment maximum is available now, so paying more is disabled.** It does not report a missing exchange rate. Both **Max** and **Pay this amount** are disabled.

![21.gifts loans repay pay more without maximum](images/loans-repay-pay-more-no-maximum.png)

### Variant: pay-more-fiat-no-maximum

A PHP loan whose response still has `maxSats` but has no usable `maxAmount`. AmountEntry stays in the fixed PHP loan unit and **Pay more** explains **No PHP repayment maximum is available now, so paying more is disabled.** It does not report a missing exchange rate. Both **Max** and **Pay this amount** are disabled.

![21.gifts fiat loan repay pay more without maximum](images/loans-repay-pay-more-fiat-no-maximum.png)

### Variant: pay-more-server-max

The api lowered the available maximum to **₿6'000 · $6.00**. AmountEntry is reset to **6000** in its fixed ₿ unit, keeps the live **$6.00** counter, and the red line explains that the amount was adjusted and must be reviewed before paying again.

![21.gifts loans repay adjusted server maximum](images/loans-repay-pay-more-server-max.png)

### Variant: pay-more-server-invalid

The free-payment api answered `invalid_amount`. The empty AmountEntry is marked invalid and shows the field-level **Enter a whole ₿ amount greater than zero.** feedback instead of the generic payment-error line.

![21.gifts loans repay server invalid amount](images/loans-repay-pay-more-server-invalid.png)

### Variant: pay-more-error

The free-payment request was refused because an earlier payment is still open. The red api error is visible while AmountEntry's fixed-unit field, live counter, and controls remain available for a later retry.

![21.gifts loans repay pay more api error](images/loans-repay-pay-more-error.png)

### Variant: pay-more-rate-limit

The free-payment api answered HTTP 429. The red line **Too many payment requests. Try again later.** appears below AmountEntry while its fixed-unit field, live counter, Max, and **Pay this amount** remain available for a later retry.

![21.gifts loans repay pay more rate limit](images/loans-repay-pay-more-rate-limit.png)

### Variant: pay-more-service-unavailable

The free-payment api answered HTTP 503. The red line **Repayment is temporarily unavailable. Try again later.** appears below AmountEntry while its fixed-unit field, live counter, and controls remain available.

![21.gifts loans repay pay more service unavailable](images/loans-repay-pay-more-service-unavailable.png)

### Variant: pay-more-missing-requirements

The free-payment api answered `missing_requirements`. The red line **Complete your account requirements before paying.** appears below AmountEntry while its fixed-unit field, live counter, and controls remain available.

![21.gifts loans repay pay more missing requirements](images/loans-repay-pay-more-missing-requirements.png)

### Variant: pay-more-request-failure

The free-payment request failed before wallet work began. The typed generic refusal shows **Could not start this repayment. Please try again.** below AmountEntry while its fixed-unit field, live counter, and controls remain available.

![21.gifts loans repay pay more request failure](images/loans-repay-pay-more-request-failure.png)

### Variant: pay-more-wallet-failure

The free-payment request succeeded but its wallet work failed. The red line **Could not start the Bitcoin payment** appears below AmountEntry while its fixed-unit field, live counter, and controls remain available.

![21.gifts loans repay pay more wallet failure](images/loans-repay-pay-more-wallet-failure.png)

### Variant: pay-more-cannot-receive

The free-payment outcome is `cannot_receive`. The red line **A lender's wallet can't receive yet.** appears below AmountEntry while its fixed-unit field, live counter, and controls remain available.

![21.gifts loans repay pay more lender cannot receive](images/loans-repay-pay-more-cannot-receive.png)

### Variant: pay-more-api-sunday

The free-payment api refused the request with `SUNDAY_REST`. The red line **Repayments rest on Sundays. Try again tomorrow.** appears below AmountEntry; this is the api outcome, separate from the ordinary muted Sunday state supplied with the loans list.

![21.gifts loans repay pay more api Sunday refusal](images/loans-repay-pay-more-api-sunday.png)

### Variant: pay-more-nothing-due

The typed `nothing_due` refusal shows the short red line **There is nothing left to repay.** below AmountEntry while its fixed-unit field, live counterpart, and controls remain visible.

![21.gifts loans repay pay more nothing due](images/loans-repay-pay-more-nothing-due.png)

### Variant: pay-more-sending

The free payment is being sent through the wallet. **Paying more…** and its spinner replace the pay button; AmountEntry's fixed-unit field and Max are disabled during the send, while its live counter remains visible.

![21.gifts loans repay pay more sending](images/loans-repay-pay-more-sending.png)

### Variant: pay-more-waiting

The free payment is waiting after its payable bills were sent. A muted **Waiting for Carla to set up their wallet** line keeps the returned waiting share and **₿200 · $0.20** visible beside the matching loan's active wallet status; the due box keeps its own state.

![21.gifts loans repay pay more waiting recipient](images/loans-repay-pay-more-waiting.png)

### Variant: pay-more-all-waiting

The free-payment result returned only a waiting recipient and sent zero bills, with no payable bills in the result. The run returns to the idle, nothing-payable state (`phase: 'idle'`): **Waiting for Carla to set up their wallet** with **₿200 · $0.20** remains under the matching loan, while the empty fixed-unit field, **Max**, and the disabled **Pay this amount** are ready for another input. Only this all-waiting result clears the field; a shortfall keeps the submitted amount. No **Repaid** success message appears.

![21.gifts loans repay all waiting result](images/loans-repay-pay-more-all-waiting.png)

### Variant: pay-more-unconfirmed

The matching free payment was sent but is not confirmed. **This payment is not confirmed yet. Check your balance again later.** appears in Pay more while the fixed-unit amount field and Max remain visible.

![21.gifts loans repay pay more unconfirmed](images/loans-repay-pay-more-unconfirmed.png)

### Variant: pay-more-success

After a successful free payment, the loan progress is updated to **Repaid ₿12'000 · $12.00 of ₿30'000 · $30.00** and its green bar advances. The submitted fixed-unit AmountEntry field is cleared; Max and **Pay this amount** are ready for another payment.

![21.gifts loans repay pay more success](images/loans-repay-pay-more-success.png)

### Variant: pay-more-shortfall

The wallet is **₿500 · $0.50** short for the free payment and the matching Pay-more top-up block is already open. It shows the balance and missing amount with preferred fiat, Ada's address, exactly one Open CryptoPay QR, and **Waiting for your top-up…**; the due box keeps its own Send state.

![21.gifts loans repay pay more shortfall](images/loans-repay-pay-more-shortfall.png)

### Variant: pay-more-shortfall-collapsed

The same free-payment shortfall before the top-up block is opened. The matching Pay-more block shows the balance, missing amount, and **Top up your wallet**; it has no address, QR, or waiting line yet, and the due box keeps its own Send state.

![21.gifts loans repay pay more shortfall collapsed](images/loans-repay-pay-more-shortfall-collapsed.png)

### Variant: pay-more-shortfall-copied

The opened free-payment shortfall after Ada's address is copied. Its address control reads **Copied**, the Open CryptoPay QR remains visible exactly once, and **Waiting for your top-up…** stays below it; the due box keeps its own Send state.

![21.gifts loans repay pay more shortfall copied](images/loans-repay-pay-more-shortfall-copied.png)

### Variant: pay-more-shortfall-waiting

A mixed free-payment result contains both payable bills and a waiting share. The submitted fixed-unit field keeps **22200** over its live **$22.20** counter while **Waiting for Carla to set up their wallet** with **₿200 · $0.20** appears under the matching loan. The wallet has ₿21'000 · $21.00, so the shortfall block says **Still missing ₿1'000 · $1.00** and offers **Top up your wallet**; the amount is not cleared because the result was not all-waiting.

![21.gifts loans repay mixed shortfall with waiting recipient](images/loans-repay-pay-more-shortfall-waiting.png)

### Variant: collecting-pay-confirm

A still-collecting loan after Max and **Pay this amount**: behind the modal, AmountEntry keeps its fixed ₿ unit and live counter. The modal **Pay and end collecting?** explains that this first payment ends collecting permanently and that more collecting needs a new loan. The actions are **Pay ₿18'000 · $18.00 and end collecting**, **Cancel**, and icon-only **Close**.

![21.gifts loans repay first payment confirmation](images/loans-repay-collecting-pay-confirm.png)

### Variant: collecting-close-confirm

A still-collecting loan after **End collecting**: the modal **End collecting?** says this is final and a new loan is needed for more money, with **End collecting permanently**, **Cancel**, and icon-only **Close**.

![21.gifts loans repay end collecting confirmation](images/loans-repay-collecting-close-confirm.png)

### Variant: close-sending

A still-collecting loan while its permanent close request is being sent. The fixed-unit AmountEntry field, **Max**, **Pay this amount**, and **End collecting** are disabled; a spinner and **Ending collecting…** sit below the close action, with no confirmation dialog.

![21.gifts loans repay ending collecting](images/loans-repay-close-sending.png)

### Variant: close-error

A still-collecting loan after its permanent close request failed. The red close-specific alert **Could not start this repayment. Please try again.** sits below **End collecting**; AmountEntry and both actions are available again, with no confirmation dialog.

![21.gifts loans repay end collecting error](images/loans-repay-close-error.png)

### Variant: close-rate-limit

A still-collecting loan after its permanent close request was rate limited with HTTP 429. The red alert **Too many payment requests. Try again later.** sits below **End collecting**; AmountEntry and both actions are available again.

![21.gifts loans repay end collecting rate limit](images/loans-repay-close-rate-limit.png)

### Variant: close-service-unavailable

A still-collecting loan after its permanent close request received HTTP 503. The red alert **Repayment is temporarily unavailable. Try again later.** sits below **End collecting**; AmountEntry and both actions are available again.

![21.gifts loans repay end collecting service unavailable](images/loans-repay-close-service-unavailable.png)

### Variant: close-missing-requirements

A still-collecting loan after its permanent close request received `missing_requirements`. The red alert **Complete your account requirements before paying.** sits below **End collecting**; AmountEntry and both actions are available again.

![21.gifts loans repay end collecting missing requirements](images/loans-repay-close-missing-requirements.png)

### Variant: closed-loan

A manually closed loan after collecting ended without a payment. Its ordinary fixed-unit **Pay more** AmountEntry, **Max**, and **Pay this amount** remain, while the collecting notice and **End collecting** action are absent.

![21.gifts loans repay closed loan](images/loans-repay-closed-loan.png)

### Variant: none

With no collecting or repayable loan, the screen shows only **You have no loan to repay.** under the signed-in header.

![21.gifts loans repay empty](images/loans-repay-none.png)

### Variant: load-error

When `/me/loans` fails, the screen shows the red alert **Could not load your loans.** and a secondary **Try again** button.

![21.gifts loans repay load error](images/loans-repay-load-error.png)

## Screen: /wallet/phrase

- **URL:** `/wallet/phrase` — recovery phrase only. No receive QR.
- **What the user sees:** The usual signed-in header (see **Signed-in header**): profile chrome left and **Menu** right. Heading **Wallet**. No address, no QR, and no **Set an amount**. Missing or empty `passkeyCredentialId`: the hint and **Add recovery phrase**, which runs the ceremony on this page. Set id and no words yet: **Show recovery phrase** shows the words of the open wallet from tab memory without a passkey prompt. A wallet-backed account whose wallet is not open in this tab sees the login card (`WalletLoginCard`) in place of the screen. Only where the login gate does not apply (a build without the wallet) and the phrase is not in tab memory does it run PRF get of that id, without `credentials.create` and without seed/begin, and that one prompt also keeps the phrase in tab memory. The 12 words and the warning **Keep these 12 words secret. Whoever has them can take over your whole account, not only the wallet.** replace that button. There is no confirmation and no **Continue**. An error is `role="alert"` plus a reason, a hint, and **Try again**.
- **Actions:** **Add recovery phrase** calls seed/begin and seed/finish and does not replace the login passkey. `walletBackupSeenAt` is not read and not posted. **Show recovery phrase** is the only way to see an existing phrase, reached from **Recovery phrase** on `/security`. **Try again** clears the error. Back hides the 12 words and keeps the wallet open, then the top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none, without a page load. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `WalletScreenView` `surface="phrase"`, `WalletPhraseScreen`, `WalletPhrasePage`, `useWalletPhrase`, `OnboardingGate`.

### Variant: default

No phrase yet. **Add recovery phrase** on its own page. No receive QR.

![21.gifts wallet phrase add](images/wallet-phrase-add.png)

### Variant: reveal

The passkey can already show a phrase. **Show recovery phrase** is the only control. No receive QR.

![21.gifts wallet phrase reveal](images/wallet-phrase-reveal.png)

### Variant: phrase

Pinned fixture (`?visual=phrase`, Playwright builds only): 12-word grid from a fixture mnemonic (not live PRF). A production build ignores the pin and never shows these words. No receive QR.

![21.gifts wallet phrase](images/wallet-phrase.png)

### Variant: error

Pinned fixture (`?visual=error`, Playwright builds only). Generic failure. Alert **The recovery phrase could not be created or opened. Check this device and try again.** plus hint **If this keeps happening, try another browser or the device you already used to sign in.** and labeled **Try again**. No receive QR.

![21.gifts wallet error](images/wallet-error.png)

### Variant: timeout

Pinned fixture (`?visual=timeout`, Playwright builds only). Device prompt timed out. Alert **The device prompt timed out before you finished. Try again.** plus the same muted hint and labeled **Try again**. No receive QR.

![21.gifts wallet timeout](images/wallet-timeout.png)

### Variant: prf-unsupported

Pinned fixture (`?visual=prf-unsupported`, Playwright builds only). The passkey gave no PRF output while adding or showing the phrase. Alert **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** (`wallet.prfUnsupported`) plus hint **If this keeps happening, try another browser or the device you already used to sign in.** and labeled **Try again**. No receive QR.

![21.gifts wallet prf unsupported](images/wallet-prf-unsupported.png)

## Screen: /security

- **URL:** `/security` — **Account security**, opened from its row in the Menu, from **Back up your wallet** on `/wallet`, and on return from the setup, a previous wallet's page, or the recovery phrase. Requires a name, a username, and the living-room rules agreement, like `/settings`. `#previous-wallets` scrolls to the previous wallets once they have loaded.
- **What the user sees:** Fill `AppShell` with profile chrome left and **Menu** right. Heading **Account security**, then three sections, each with a small heading; a rule separates each section from the one above it. **Protect my account:** without a verified wallet **Available once your wallet is connected.**; otherwise **Not set up yet. Two people you trust can help you get your account back.**, or, once 21.gifts keeps this wallet's share, **Set up for this wallet.**, with **Secure my account** (primary while not set up, secondary once it is, hidden without a verified wallet). **Help someone else:** **If someone chose you to help restore their account, keep their share here.** and **Shares I keep for others**. **More options:** with a recovery passkey (`passkeyCredentialId` set) the button **Recovery phrase**; without one the hint that the phrase is created on this device and the existing login passkey stays, followed by **Add recovery phrase**. After a social recovery, **Previous wallets** follows: each wallet the account used before, as a card with **Replaced on {date}**, its balance as the public explorer sees it (₿ with the current spot beside it, **Empty**, or **Balance unknown**), and **Transfer remaining balance**. The explorer can lag behind the wallet, so every wallet keeps that link and nothing here removes one. A failed list shows **Previous wallets could not be loaded.** with **Try again**; an empty list, and an account without a verified wallet, show nothing there. No key or address of a wallet is shown. No passkey prompt on this page.
- **Actions:** **Secure my account** opens `/settings/social-recovery`, **Shares I keep for others** opens `/settings/held-shares`, **Recovery phrase** and **Add recovery phrase** open `/wallet/phrase`, and **Transfer remaining balance** opens `/settings/previous-wallets/<key>`, each without a page load; their top-left arrow returns here. **Try again** under the previous wallets reads them again (`GET /me/previous-wallets`). The top-left arrow on `/security` returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `SecurityPage`, `SecurityScreen`, `PreviousWalletsRow`, `usePreviousWallets`, `fetchPreviousWallets`, `useSpotRate`, `OnboardingGate`, `ProfileChromeLeft`, `SignedInChrome`.

### Variant: default

Account with a recovery passkey and no verified wallet in this build. **Protect my account** says **Available once your wallet is connected.** with no **Secure my account**; **Help someone else** offers **Shares I keep for others**; **More options** shows **Recovery phrase**.

![21.gifts account security](images/security.png)

### Variant: no-phrase

Existing member without a recovery phrase yet. **More options** shows the add hint and **Add recovery phrase**; the rest of the page is the same as the default.

![21.gifts account security add recovery phrase](images/security-no-phrase.png)

### Variant: social-recovery-off

Account with a verified wallet, no Social Recovery yet, and no previous wallets. **Protect my account** says **Not set up yet. Two people you trust can help you get your account back.** above the primary **Secure my account**.

![21.gifts account security with Social Recovery not set up](images/security-social-recovery-off.png)

### Variant: social-recovery-on

Account whose verified wallet has Social Recovery set up. **Protect my account** says **Set up for this wallet.**; **Secure my account** is secondary, and sets it up again with new codes.

![21.gifts account security with Social Recovery set up](images/security-social-recovery-on.png)

### Variant: previous-wallets

Opened as `/security#previous-wallets` after a social recovery, so the list scrolls into view once it has loaded. Three previous wallets: **Replaced on Jan 1, 2026** with **₿21'000 · $21.00**, one replaced on Dec 1, 2025 that is **Empty**, and one from Nov 1, 2025 with **Balance unknown**. Each card has **Transfer remaining balance**; none offers a remove, because the public balance can lag behind the wallet.

![21.gifts account security previous wallets](images/security-previous-wallets.png)

### Variant: previous-wallets-error

Opened as `/security#previous-wallets` while `GET /me/previous-wallets` fails: under **Previous wallets**, the alert **Previous wallets could not be loaded.** and **Try again**.

![21.gifts account security previous wallets load error](images/security-previous-wallets-error.png)

## Screen: /settings

- **URL:** `/settings` — signed-in settings, opened from **Settings** in the Menu: the home of the member's preferences and account actions. `/profile` keeps identity only. Requires a name, a username, and the living-room rules agreement, like `/profile` (an older account that finished setup without a username still reaches it). `#address` and `#notifications` scroll to those parts. Securing the account lives on `/security`.
- **What the user sees:** Fill `AppShell` with profile chrome left and **Menu** right. Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Settings**, then five sections, each with a small heading; a rule separates each section from the one above it (Wallet, the first, has none). **Wallet:** **21.gifts address**: the member's address in monospace with an icon-only Copy, or, while no username is set, **Set a username first.** and the username field with **Continue**. Then **Default amount**: ₿ or the preferred fiat code, the unit every amount field starts in, with the line **Amount fields start in this unit.** Then **Heart amount**: the small heading, the shared `AmountEntry` with the ₿ / preferred-fiat switch beside the field and the fiat counter under it, **No exchange rate yet** while the preferred fiat has no rate, the line **Each heart you tap sends this much. The post still counts as only one heart.**, and **Save**. The `AmountEntry` label is for assistive technology only; the visible label is the small heading. While the in-app wallet is ready, **Log in at DFX** follows: the small heading, the line **Opens DFX in a new tab, signed in with your 21.gifts wallet, so you can buy Bitcoin with a bank transfer.**, and the labeled button **Log in at DFX**. That row is absent while the wallet is off, which is how this screen renders in a Playwright build. **Display:** Language (English / Deutsch / Español / Filipino), Theme (System / Light / Dark), Fiat currency (CHF / EUR / USD / PHP), and Number format (`10'000.23` / `10,000.23` / `23.000,33`); Theme and Number format each say **Saved on this device**. **Notifications:** heading **Notify me about:**, Hearts (On / Off), and Posts (All / Only to me / Only with a gift / Off) on the same line as its label, right-aligned. The label does not shrink; the pill wraps under it only when the row is too narrow. A second block, **On this device**, shows Notifications (On / Off) when Push APIs are ready, with the iPhone install hint outside the Home Screen app. **Account:** **Log out**. **About & legal:** **Handbook**, **Legal & Privacy**, **Terms of Use**, **Living room rules**, and **Contact**, then **Version {version}**.
- **Actions:** Copy puts the 21.gifts address on the clipboard; its icon turns into a check mark for two seconds. **Continue** stores a new username (`POST /me/username`), and the address appears in place of the field. **Default amount** stores `account.amountUnit` (`POST /me/amount-unit`, the same save as the switch on every amount field). **Heart amount** stores `account.heartSats` (`POST /me/heart-sats`): whole sats from 1 through 10,000,000, entered in ₿ or in the preferred fiat, where decimals are allowed. The live field error names the limits in bitcoin (**Enter an amount from ₿1 to ₿10'000'000.** in fiat mode, **Enter whole ₿ from ₿1 to ₿10'000'000.** in ₿ mode) until the value is valid. An untouched fiat draft is re-converted from the stored sats when the preferred fiat or the spot rate changes, so **Save** stores the same amount; a new fiat without a rate falls back to the stored sats in ₿. While the POST runs, the row shows **Saving…** and disables the field and **Save**. Every heart click then sends that amount; the post's heart count still rises by one. **Log in at DFX** opens a new browser tab on DFX Buy with Bitcoin on Spark, already signed in with this wallet. The new tab's link back to this page is removed right after the tab opens. While the sign-in runs, the button is disabled and the row shows **Opening DFX…**. Whether the request answers or fails, a tab the member closes during that wait is left alone and no alert is shown. If the browser blocks the new tab, nothing opens and DFX is not asked. If the sign-in fails while the tab remains open, that tab is closed. If the sign-in has not finished 15 seconds after the press, it ends, closes the tab, and shows the same alert. Leaving the page while waiting closes the tab when the sign-in settles, without navigating it or showing an alert. When the tab was blocked or the sign-in failed or timed out while its tab was still open, the button stays enabled and the row shows **DFX could not be opened. Try again. If no new tab opens, allow new tabs for this site.** The button can be pressed again. This page does not navigate. Language and Fiat currency are stored on the account and on this device; Theme and Number format only on this device. The notification controls store the level (`POST /me/notification-level`) and hearts (`POST /me/heart-notifications`) and switch push on this device on or off. **Log out** ends the session and opens `/login`. The About & legal links open their pages without a page load. The top-left arrow on `/settings` returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `SettingsPage`, `SettingsScreen`, `OnboardingGate`, `ProfileChromeLeft`, `SignedInChrome`, `UsernameForm`, `saveAmountUnit`, `saveHeartSats`, `LanguagePreferenceSwitcher`, `ThemeSwitcher`, `FiatPreferenceSwitcher`, `NumberFormatSwitcher`, `PushToggle`, `LogoutButton`, `giftsLightningAddress`, `getAppVersion`, `dfxLoginUrl`, `signWithWallet`, `visualPin`.

### Variant: default

Account with a username. **Wallet** shows the address **ada@21.gifts** with its Copy icon, and **Default amount** with ₿ pressed; then **Display**, **Notifications**, **Account**, and **About & legal** as described above.

![21.gifts settings](images/settings.png)

### Variant: no-username

Account that finished setup without a username. Under **21.gifts address**, **Set a username first.** and the username field with **Continue** stand where the address and its Copy icon go.

![21.gifts settings without a username](images/settings-no-username.png)

### Variant: address-copied

After pressing the Copy icon beside the address: the icon is a green check mark for two seconds, and screen readers hear **Copied**.

![21.gifts settings address copied](images/settings-address-copied.png)

### Variant: default-amount-fiat

After pressing the fiat code under **Default amount**: it is pressed instead of ₿, and amount fields now start in fiat.

![21.gifts settings default amount fiat](images/settings-default-amount-fiat.png)

### Variant: heart-amount

**Heart amount** under **Default amount** with the stored value 21 and a loaded USD rate. The row shows the small heading, the shared `AmountEntry` with the ₿ / preferred-fiat switch beside the field and the fiat counter **$0.02** under it, the hint **Each heart you tap sends this much. The post still counts as only one heart.**, and **Save**. The `AmountEntry` label is for assistive technology only. The fiat switch is enabled. The no-rate state is its own variant.

![21.gifts settings heart amount](images/settings-heart-amount.png)

### Variant: heart-amount-fiat

**Heart amount** with the stored value **21** and a loaded USD rate, after pressing the fiat side of the ₿ / USD switch on that row. The switch shows **USD** pressed, the field holds the exact fiat draft **0.021**, and the counter under it shows **₿21**. The hint and **Save** stay visible; the stored amount is unchanged and **Save** remains enabled.

![21.gifts settings heart amount fiat](images/settings-heart-amount-fiat.png)

### Variant: heart-amount-invalid

**Heart amount** holds **0** in ₿ mode after the stored **21** was overwritten. The live error **Enter whole ₿ from ₿1 to ₿10'000'000.** sits under the field, the field reports `aria-invalid`, and **Save** is disabled. The hint under the field stays visible. Fiat mode accepts decimals; its error **Enter an amount from ₿1 to ₿10'000'000.** names the same bitcoin limits, without calling the whole amount a whole number.

![21.gifts settings heart amount invalid](images/settings-heart-amount-invalid.png)

### Variant: heart-amount-saved

After opening `/settings` from the stored value 1, typing **21** and pressing **Save**: the success line **Saved: ₿21 · $0.02 per heart.** sits under the form, using the visitor's preferred fiat and current spot beside the bitcoin amount. The field still shows **21**, and **Save** is enabled again.

![21.gifts settings heart amount saved](images/settings-heart-amount-saved.png)

### Variant: heart-amount-error

**Save** failed because `POST /me/heart-sats` answered 500. The red `role="alert"` line **Could not save the heart amount.** sits under the hint, the field returns to the stored **1** and stays editable.

![21.gifts settings heart amount error](images/settings-heart-amount-error.png)

### Variant: heart-amount-saving

After typing **21** and pressing **Save**, while `POST /me/heart-sats` has not answered: the `role="status"` line with a spinner shows **Saving…** under the form in place of the saved confirmation. The field is disabled and **Save** stays disabled.

![21.gifts settings heart amount saving](images/settings-heart-amount-saving.png)

### Variant: heart-amount-no-rate

The preferred fiat USD has no exchange rate. **Heart amount** shows the stored value **21** in ₿. The fiat side of the ₿ / fiat switch is disabled, the line under the field says **No exchange rate yet**, and **Save** is enabled because the ₿ amount is valid. Switching the preferred fiat to one without a rate while the field was in fiat likewise falls back to the exact stored sats in ₿.

![21.gifts settings heart amount no rate](images/settings-heart-amount-no-rate.png)

### Variant: notification-level-gifted

**Notifications** section with the stored level active: Posts shows All, Only to me, Only with a gift, and Off on the same line as the label, with Only with a gift pressed.

![21.gifts settings posts only with a gift](images/settings-notification-level-gifted.png)

### Variant: notification-level-error

**Notifications** section with `role="alert"` save error after stubbing POST /me/notification-level to 500 and clicking Off on Posts. Copy **Could not save notification level.**

![21.gifts settings notification level error](images/settings-notification-level-error.png)

### Variant: heart-notify-error

**Notifications** section with `role="alert"` save error after stubbing POST /me/heart-notifications to 500 and clicking Off under Hearts. Copy **Could not save the heart setting.**

![21.gifts settings heart notify error](images/settings-heart-notify-error.png)

### Variant: push-enable-error

**On this device** block with `role="alert"` after clicking On on Notifications when Web Push is present but enabling fails. Copy **Notifications are not available in this browser.**

![21.gifts settings push enable error](images/settings-push-enable-error.png)

### Variant: dfx-login

While the in-app wallet is ready, Wallet shows **Log in at DFX** under **Heart amount**: the small heading, the hint **Opens DFX in a new tab, signed in with your 21.gifts wallet, so you can buy Bitcoin with a bank transfer.**, and the labeled button **Log in at DFX**. The button is enabled. There is no busy line and no alert. Playwright `?visual=dfx-login` shows the same row without calling the wallet or DFX, even while the wallet is off.

![21.gifts settings log in at DFX](images/settings-dfx-login.png)

### Variant: dfx-login-busy

`?visual=dfx-login-busy` shows the row with the button disabled and the status line **Opening DFX…**. There is no alert. The wallet and DFX are not called.

![21.gifts settings log in at DFX busy](images/settings-dfx-login-busy.png)

### Variant: dfx-login-error

`?visual=dfx-login-error` shows the row with the button enabled and the alert **DFX could not be opened. Try again. If no new tab opens, allow new tabs for this site.** There is no busy line. The wallet and DFX are not called.

![21.gifts settings log in at DFX error](images/settings-dfx-login-error.png)

### Variant: menu-header-account-loading

**Menu** opened right after the page loads, while the stored session is still being checked: the account header already has its final size, with a grey skeleton circle in place of the photo, and two skeleton bars for the name and `@username`. **Home** and every row below sit where they stay once the account arrives, so nothing moves. The placeholder is not a link yet; once the account is loaded, the photo or initial and the name open `/profile`.

![21.gifts settings menu with the account header loading](images/settings-menu-header-account-loading.png)

## Screen: /settings/held-shares

- **URL:** `/settings/held-shares` — the shares a signed-in member keeps for other members' Social Recovery, opened from **Shares I keep for others** on `/security`. Requires a name, a username, and the living-room rules agreement, like `/settings`.
- **What the user sees:** Fill `AppShell` with profile chrome left and **Menu** right. Heading **Shares I keep for others** and the line **Someone chose you to help restore their account. Keep their share here. Show it only to them, in person, when they ask.** above the list, while the boxes open, while the passkey is asked, and when the boxes cannot be read; the camera and a shown code keep that heading for screen readers only. The shares are kept on 21.gifts under the member's own login, each in a box that only the member's 12 words open; 21.gifts cannot read a box; it stores only the account id of the member whose share it holds. While the boxes open, **Opening your shares…** (`role="status"`). The words come from the open wallet in this tab, with no prompt; when the tab has none, **Confirm with your passkey to open the shares you keep.** and **Open my shares** ask for the passkey, the same prompt as **Show recovery phrase**, and a prompt that fails shows the recovery phrase's wording above the button. Boxes that cannot be read show **Your shares could not be loaded.** with **Try again**. Then the outcome of the last scan or delete, if any: **You now keep a share for @{username}.** (`role="status"`), or an alert that the code is not a Social Recovery code, that it is a share of the member's own account, that this account already keeps a share of that setup, that the share could not be kept, or that it could not be deleted. Then **Keep a share** (while a scanned share is kept, **Keeping the share…** in its place) and either **You keep no shares for others yet.** or one card per kept share, by username: **@username** and two icon-only controls, **Show code for @username** (QR icon) and **Delete share of @username** (trash icon). After a Social Recovery the owner hands out new shares, so a holder can keep more than one share of the same person (the same account in the share code, whatever the username): those cards stand together, the share whose box was kept last on top with the badge **Current share**, every other one below it, newest first, with **Older share**. An older share only opens the wallet the owner had before. A person of whom the member keeps one share gets no badge. Which share is the newest follows the order in which the boxes were kept, not when a box was last written, and no date is shown. Boxes that do not open with the member's current 12 words (kept under words the member had before a Social Recovery of their own) are never deleted on their own: one neutral row says how many (**1 kept share cannot be opened with your current 12 words.** or **{count} kept shares cannot be opened with your current 12 words.**) with the icon-only **Delete the shares that cannot be opened**. **Keep a share** fills the page with the camera, the same layer as the wallet Send camera, with **Point the camera at the code on the other phone** over the picture; a blocked camera or none says so in its place. **Show code** shows **Share of @username**, **Show this code only to @username in person, so they can restore their account.**, and the share's QR (**Share code**, no logo); for a share marked **Older share** the line **This is an older share of @username. A recovery usually needs the current one.** stands above the QR. Logging out, a new phone, or another browser keeps the shares; they show again once the member signs in.
- **Actions:** **Open my shares** asks for the passkey. **Keep a share** opens the camera; the first code read closes it and keeps the share (in the box that already holds that code, otherwise in a new box), or says why not. A new share of a person whose earlier share the member keeps becomes **Current share**, and the earlier one **Older share**; deleting shares until one of a person is left removes its badge. The trash icon opens the confirm **Delete the share of @username? Only do this when they ask.** with an icon-only check (**Delete**) and X (**Keep**); the trash icon of the row that cannot be opened opens **Delete the shares that cannot be opened?** with the same check and X. **Try again** reads the boxes again. The top-left arrow steps from the camera or a code back to the list; on the list it returns to the previous in-app view in this tab, or `/welcome` when this tab has none, without a page load. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `HeldSharesPage`, `HeldSharesScreen`, `useHeldShares`, `useWalletPhrase`, `heldShareBoxKey`, `loadHeldShares`, `keepHeldShare`, `arrangeHeldShares`, `fetchHeldShareBoxes`, `putHeldShareBox`, `deleteHeldShareBox`, `parseShareCode`, `BusyLine`, `QrScanner`, `QrCode`, `InlineConfirm`, `OnboardingGate`, `ProfileChromeLeft`, `SignedInChrome`.

### Variant: default

A member who keeps no shares, after the boxes opened: the title, the intro, **Keep a share**, and **You keep no shares for others yet.**

![21.gifts shares kept for others](images/settings-held-shares.png)

### Variant: unlock

No words in this tab: the title, the intro, **Confirm with your passkey to open the shares you keep.**, and **Open my shares**.

![21.gifts open the shares kept for others](images/held-shares-unlock.png)

### Variant: unlock-error

The passkey prompt of **Open my shares** failed: the alert **The recovery phrase could not be created or opened. Check this device and try again.** above **Open my shares**.

![21.gifts shares kept for others passkey error](images/held-shares-unlock-error.png)

### Variant: unlock-timeout

The passkey prompt timed out: the alert **The device prompt timed out before you finished. Try again.** above **Open my shares**.

![21.gifts shares kept for others passkey timeout](images/held-shares-unlock-timeout.png)

### Variant: unlock-prf-unsupported

The passkey gave no PRF output: the alert **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** above **Open my shares**.

![21.gifts shares kept for others without PRF](images/held-shares-unlock-prf-unsupported.png)

### Variant: unlock-busy

The passkey prompt of **Open my shares** is open: the button is disabled and shows a spinner until the prompt ends.

![21.gifts shares kept for others passkey prompt open](images/held-shares-unlock-busy.png)

### Variant: opening

The boxes are being read and opened: **Opening your shares…** under the intro.

![21.gifts shares kept for others opening](images/held-shares-opening.png)

### Variant: load-error

The boxes could not be read: the alert **Your shares could not be loaded.** and **Try again**.

![21.gifts shares kept for others not loaded](images/held-shares-load-error.png)

### Variant: list

Two kept shares, by username: **@bob** and **@cara**, each with its icon-only QR and trash controls.

![21.gifts shares kept for others list](images/held-shares-list.png)

### Variant: list-current-older

Two shares of Bob and one of Cara: Bob's share kept last on top with the badge **Current share**, his earlier share below it with **Older share**, then Cara's one share with no badge. Each card keeps its icon-only QR and trash controls.

![21.gifts current and older shares of one person](images/held-shares-list-current-older.png)

### Variant: locked

Bob's share and two boxes kept under the member's previous words: Bob's card and the row **2 kept shares cannot be opened with your current 12 words.** with its trash icon.

![21.gifts kept shares that cannot be opened](images/held-shares-locked.png)

### Variant: locked-delete-confirm

After the trash icon of that row: the confirm **Delete the shares that cannot be opened?** with an icon-only check and X; the trash icon is hidden while it is open.

![21.gifts delete kept shares that cannot be opened](images/held-shares-locked-delete-confirm.png)

### Variant: scan

After **Keep a share**: the camera fills the page with the viewfinder and **Point the camera at the code on the other phone** over the picture (a blank test camera).

![21.gifts keep a share camera](images/held-shares-scan.png)

### Variant: saving

The camera read Bob's code and its box is being stored: **Keeping the share…** in place of **Keep a share**.

![21.gifts share being kept](images/held-shares-saving.png)

### Variant: stored

The camera read Bob's code: back on the list, **You now keep a share for @bob.** and Bob's card.

![21.gifts share kept](images/held-shares-stored.png)

### Variant: refused-own

The camera read a share of the signed-in member's own account: the alert **This is a share of your own account. Only other people can keep it.**; nothing is kept.

![21.gifts own share refused](images/held-shares-refused-own.png)

### Variant: refused-duplicate

The camera read another share of Bob's setup while the member already keeps a share of that setup: the alert **This account already keeps a share of this setup for @bob. One person keeps only one share of a setup.**; Bob's one card stays.

![21.gifts second share of a setup refused](images/held-shares-refused-duplicate.png)

### Variant: save-error

21.gifts did not store the box of the scanned share: the alert **The share could not be kept. Try again.**

![21.gifts share not kept](images/held-shares-save-error.png)

### Variant: delete-error

21.gifts did not delete Bob's box: the alert **The share could not be deleted. Try again.**; both cards stay.

![21.gifts share not deleted](images/held-shares-delete-error.png)

### Variant: locked-delete-error

21.gifts did not delete the box that cannot be opened: the alert **The shares that cannot be opened could not be deleted. Try again.**; Bob's card and the row **1 kept share cannot be opened with your current 12 words.** stay.

![21.gifts shares that cannot be opened not deleted](images/held-shares-locked-delete-error.png)

### Variant: invalid

The camera read a code that is not a share: the alert **This is not a Social Recovery code.**

![21.gifts code that is not a share](images/held-shares-invalid.png)

### Variant: qr

After **Show code for @bob**: **Share of @bob**, **Show this code only to @bob in person, so they can restore their account.**, and the share's QR.

![21.gifts kept share code](images/held-shares-qr.png)

### Variant: qr-older

After **Show code for @bob** on Bob's older share: **Share of @bob**, **Show this code only to @bob in person, so they can restore their account.**, then **This is an older share of @bob. A recovery usually needs the current one.**, and the older share's QR.

![21.gifts older kept share code](images/held-shares-qr-older.png)

### Variant: delete-confirm

After **Delete share of @bob**: the confirm **Delete the share of @bob? Only do this when they ask.** with an icon-only check and X under Bob's name; his trash icon is hidden while it is open.

![21.gifts delete a kept share](images/held-shares-delete-confirm.png)

### Variant: camera-denied

After **Keep a share** with the camera blocked: **Camera access is off. Allow the camera to scan the code.** on the black camera area.

![21.gifts keep a share camera blocked](images/held-shares-camera-denied.png)

### Variant: camera-unavailable

After **Keep a share** on a device without a camera: **No camera found. Use a phone with a camera to scan the code.** on the black camera area.

![21.gifts keep a share without a camera](images/held-shares-camera-unavailable.png)

## Screen: /settings/social-recovery

- **URL:** `/settings/social-recovery` — **Secure my account**: the owner gives two people one Social Recovery share each, and 21.gifts keeps the third. Opened from **Secure my account** on `/security`, on the done step of `/recover`, or in the grant prompt on `/welcome`. Requires a name, a username, and the living-room rules agreement, like `/settings`.
- **What the user sees:** Fill `AppShell` with profile chrome left and **Menu** right. Heading **Secure my account** on every step. **Intro:** **Choose two people you trust. Each of them gets one part of your 12 words as a code. Any two parts together restore your account on a new phone. 21.gifts keeps a third part as a backup.**, the warning **Both people together can take over your account and your wallet at once, without you. Only choose people you trust with that.** in the body colour, **Both need their own 21.gifts account. They keep their part in their app while signed in.**, and **You can also do this in a video call. Never show both codes in the same call, and do not record it.** When this wallet already has Social Recovery, the intro adds **A new setup does not cancel the parts you gave out before: any two old parts still restore your account. Ask people you no longer choose to delete their old part.** Then **Continue**, which turns into **Checking your wallet…** with a spinner while the open wallet is checked. **Person 1**, then **Person 2**: **Ask person {n} to open 21.gifts, open Account security in the menu, choose “Shares I keep for others”, tap “Keep a share” and scan this code.** (person 2 adds **Person 2 must be someone other than person 1.**), that person's code as a QR (**Code for person {n}**, no logo, on the white plate), **Person {n} has scanned it**, and under **Their app refused the code?** the secondary **Start again with new codes**. After person 2, **Saving the 21.gifts backup…** with a spinner, then **Your account is secured**, **Two people and 21.gifts now each hold one part. Any two parts restore your account.**, and **Done**. An error replaces the step with its alert: **These 12 words do not open the wallet of this account. Setup stopped.** with nothing to press, or **Your wallet could not be opened. Please try again.**, **The 21.gifts backup could not be saved.**, or **Your wallet changed during setup. Start again.**, each with **Try again**. The 12 words and the shares stay in this tab's memory; there is no passkey prompt, and only the 21.gifts share is sent.
- **Actions:** **Continue** takes the 12 words of the open wallet from tab memory, checks that the open wallet is the account's verified wallet, splits the words into three shares, checks that every two of them give the words back, and shows person 1's code. **Person 1 has scanned it** shows person 2's code. **Person 2 has scanned it** stores the 21.gifts share (`PUT /me/recovery-share`) and shows the done step. **Start again with new codes** splits the same words again into a new set, for a person whose app refused the code (one person keeps only one share of a setup), and shows person 1's new code. **Try again** checks the wallet again, uploads the same share again, or, after a changed wallet, returns to the intro. **Done** returns to `/security`, where **Protect my account** now says **Set up for this wallet.**, without a page load and without a second copy of `/security` in the history. The top-left arrow steps from person 2 to person 1, and from person 1 to the intro, which drops the codes; on the intro, while checking or saving, on an error, and on the done step it returns to the previous in-app view in this tab, or `/welcome` when this tab has none, without a page load. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `SocialRecoveryPage`, `SocialRecoveryScreen`, `useSocialRecoverySetup`, `peekSessionPhrase`, `ensureWalletConnected`, `splitPhrase`, `encodeShareCode`, `putRecoveryShare`, `returnToView`, `QrCode`, `OnboardingGate`, `ProfileChromeLeft`, `SignedInChrome`.

### Variant: default

Account with a verified wallet and no Social Recovery yet: the title, the four intro lines with the warning in the body colour, and **Continue**.

![21.gifts secure my account](images/settings-social-recovery.png)

### Variant: intro-renew

Account whose wallet already has Social Recovery: the intro adds **A new setup does not cancel the parts you gave out before: any two old parts still restore your account. Ask people you no longer choose to delete their old part.** above **Continue**.

![21.gifts secure my account again](images/social-recovery-intro-renew.png)

### Variant: checking

Pinned fixture (`?visual=sr-checking`, Playwright builds only): the intro while the open wallet is checked and its words are split. **Checking your wallet…** with a spinner stands where **Continue** was.

![21.gifts secure my account checking the wallet](images/social-recovery-checking.png)

### Variant: share-1

Pinned fixture (`?visual=sr-share-1`, Playwright builds only): fixture words split with a fixed random source, not a live wallet. **Person 1**, what person 1 does, the QR **Code for person 1**, **Person 1 has scanned it**, and **Their app refused the code?** with **Start again with new codes**.

![21.gifts secure my account code for person 1](images/social-recovery-share-1.png)

### Variant: share-2

Pinned fixture (`?visual=sr-share-2`, Playwright builds only): the step after **Person 1 has scanned it**. **Person 2**, what person 2 does, **Person 2 must be someone other than person 1.**, the QR **Code for person 2**, **Person 2 has scanned it**, and **Start again with new codes**.

![21.gifts secure my account code for person 2](images/social-recovery-share-2.png)

### Variant: saving

After **Person 2 has scanned it** on the pinned person 2 step, while `PUT /me/recovery-share` has not answered: **Saving the 21.gifts backup…** with a spinner under the title; no code is shown any more.

![21.gifts secure my account saving the backup](images/social-recovery-saving.png)

### Variant: done

Pinned fixture (`?visual=sr-done`, Playwright builds only): the backup is stored. **Your account is secured**, **Two people and 21.gifts now each hold one part. Any two parts restore your account.**, and **Done**.

![21.gifts account secured](images/social-recovery-done.png)

### Variant: wallet-mismatch

Pinned fixture (`?visual=sr-mismatch`, Playwright builds only): the open wallet is not the account's verified wallet. The alert **These 12 words do not open the wallet of this account. Setup stopped.** and nothing to press; the top-left arrow leaves.

![21.gifts secure my account with another wallet](images/social-recovery-wallet-mismatch.png)

### Variant: wallet-error

After **Continue** in this build, which holds no open wallet: the alert **Your wallet could not be opened. Please try again.** and **Try again**.

![21.gifts secure my account wallet error](images/social-recovery-wallet-error.png)

### Variant: save-error

Pinned fixture (`?visual=sr-save-error`, Playwright builds only): the 21.gifts share could not be stored. The alert **The 21.gifts backup could not be saved.** and **Try again**, which uploads the same share again.

![21.gifts secure my account save error](images/social-recovery-save-error.png)

### Variant: wallet-changed

After **Person 2 has scanned it** on the pinned person 2 step, when `PUT /me/recovery-share` answered 409 because the account's wallet changed: the alert **Your wallet changed during setup. Start again.** and **Try again**, which returns to the intro.

![21.gifts secure my account wallet changed](images/social-recovery-wallet-changed.png)

## Screen: /recover

- **URL:** `/recover` — the signed-out social recovery of an account whose passkey is lost. Opened from **Recover account via Social Recovery** on the `/login` card (a quiet link under **Log in** on the idle card, a secondary control on the account question and the unknown-passkey card), and from the held card inside a signed-in screen (the same quiet link under **Log in**, a secondary control after **Log in** with the passkey of an unfinished recovery). Same chrome as `/login`, and not behind `OnboardingGate`, so the page stays open after the recovered account signs in, while its balance moves.
- **What the user sees:** Fill `AppShell` with the page-frame header (`ProfileChromeLeft` with `HomeWordmark`, the light language switcher) and the card **Recover your account** on every step. **Start:** **Meet the two people who keep your shares, or have your old 12 words ready.**, **Scan two codes**, and **Type my 12 words**. **Scan:** the camera fills the page (the wallet Send camera layer) with **Scan code 1 of 2**; after the first code the camera stays off, and a check mark, **Code 1 of 2 scanned (@username).**, **Now ask the second person to show you their code.**, and the white button **Scan the second code** stand on the black layer; that button starts the camera for the second code, with the scanned line at the bottom; a refused code stops the camera and shows its alert with **Try again**. **Type:** the field **Your 12 words** with **Separate the words with spaces.** and **Continue**. Then **Opening the old wallet…** (or **Checking the account. This can take a few minutes.** while the address service is asked again after a pause). **Account @username found.** with **Create a new passkey on this phone. It gets its own new 12 words.** and **Create new passkey**. **Move to this phone** with what moves, the checklist **Account**, **21.gifts address**, and **Balance** (a check for each part done), and **Transfer**. **Your account is back** with **You can use your account on this phone again.**, the next step of choosing two people again, then either that the two people can now delete the old share (nothing stayed in the old wallet) or the note about the balance that stayed, **Secure my account**, and **Not now**. **Not now** warns **Continue without protection?**, that the old codes no longer work for this account, with **Secure my account** and **Continue anyway**. Refusals, closed logins, an outdated build, a wallet that does not open, and passkey problems show their alert or the login card's notice, with **Try again** or **Start over** where they help. When the api refuses the new passkey's wallet because that wallet was already used, the card returns to **Account @username found.** with **This passkey belongs to a wallet that was already used. Delete old 21.gifts passkeys in your password manager or use another device. Then create the passkey again.** above **Create new passkey**. The old words, the new words, and the PRF bytes stay in this tab's memory.
- **Actions:** **Scan two codes** reads two share codes and rebuilds the old 12 words; **Scan the second code** starts the camera for the second code, so the first code, often still in front of the camera, is not read again; **Type my 12 words** takes them typed. The old wallet then opens beside any other wallet and proves the account with its signed address lookup (`POST /auth/passkey/recovery/begin`), which is asked up to three times in all, 31 s apart, while the api cannot look it up yet. **Create new passkey** makes the passkey with its PRF request, derives its 12 words, and opens its wallet. **Transfer** moves, from the first part not done: the account (`POST /auth/passkey/recovery/finish`, signed by the old wallet), the 21.gifts address (claimed by the new wallet through `POST /lnurlpay/[pubkey]/transfer`), the sign-in with the new passkey (`POST /auth/passkey/authenticate/begin` and `finish`, limited to that passkey, logged as `login` and `recovery_done`), and the whole balance (a Spark send from the old wallet). While the api has not committed the move it waits for the settle window and begins again, which may ask for the passkey once more. When `POST /auth/passkey/recovery/finish` answers that the new wallet key is already in use (409 with `code` `recovery_key_in_use`, or the exact error `Wallet key is already in use`), nothing has moved: the new wallet is closed, the old wallet stays open, and the card returns to **Create new passkey** with that alert; pressing it makes another passkey for the same begin, without scanning the codes again (an expired challenge then begins again as above). **Move the balance later** ends with the balance left in the previous wallet (movable from `/security`). **Try again** under the closed-logins notice picks the recovery up where it stopped: before the account was found it looks the account up again with the old wallet still open, and during the move it shows **Transfer** again with what is done. **Start over** drops everything and returns to the start. **Log in** after a recovery done before returns to `/login`. **Secure my account** opens `/settings/social-recovery`. **Not now** shows the warning on the same page; there **Continue anyway** opens `/welcome`. The top-left arrow steps from the camera or the words field back to the start, and from the warning back to the done step; otherwise it returns to the previous in-app view, or `/welcome` when this tab has none, without a page load, and the recovery stays in memory, so coming back resumes it. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `RecoverPage`, `RecoverScreen`, `useRecoveryFlow`, `useRecoveryStore`, `OldWordsInput`, `QrScanner`, `parseShareCode`, `phraseFromShareCodes`, `rememberOldWords`, `openAndBegin`, `openWordsWallet`, `createNewPasskey`, `transfer`, `finishWithoutBalance`, `resumeRecovery`, `resetRecovery`, `startPasskeyRecovery`, `finishPasskeyRecovery`, `startPasskeyAuthentication`, `finishPasskeyAuthentication`, `rememberPhraseFromPrf`, `LoginBlockedNotice`, `BusyLine`, `returnToView`, `ProfileChromeLeft`, `HomeWordmark`, `LanguageSwitcher`.

### Variant: default

Signed out, opened from **Recover account via Social Recovery** on `/login`. Title **Recover your account**, **Meet the two people who keep your shares, or have your old 12 words ready.**, the primary **Scan two codes**, and the secondary **Type my 12 words**.

![21.gifts recover your account](images/recover.png)

### Variant: scan

After **Scan two codes**: the camera fills the page with the hint **Scan code 1 of 2** over the picture.

![21.gifts recovery scanning code 1](images/recover-scan.png)

### Variant: scan-second

The first code was read: the camera stays off, and a check mark, **Code 1 of 2 scanned (@ada).**, **Now ask the second person to show you their code.**, and the white **Scan the second code** stand on the black layer. That button starts the camera for the second code, so the first code, often still in front of the camera, is not read again.

![21.gifts recovery after code 1](images/recover-scan-second.png)

### Variant: scan-second-camera

After **Scan the second code**: the camera runs again with the hint **Scan code 2 of 2**, and **Code 1 of 2 scanned (@ada).** stays at the bottom.

![21.gifts recovery scanning code 2](images/recover-scan-second-camera.png)

### Variant: code-invalid

The camera read a text that is not a share code: the camera stops, and the alert **This is not a Social Recovery code.** shows over the black layer with **Try again**, which starts the camera again.

![21.gifts recovery with a code that is not a share](images/recover-code-invalid.png)

### Variant: code-same

The second code read is the first one again: **That was the same code twice. Scan the other person's code.** with **Try again**; the first code stays named at the bottom.

![21.gifts recovery with the same code twice](images/recover-code-same.png)

### Variant: code-other-set

The second code belongs to another setup: **These two codes do not belong together.** with **Try again**; the first code stays named at the bottom.

![21.gifts recovery with codes of two setups](images/recover-code-other-set.png)

### Variant: camera-denied

The camera is blocked: **Camera access is off. Allow the camera, or type your 12 words.** in place of the picture.

![21.gifts recovery with a blocked camera](images/recover-camera-denied.png)

### Variant: camera-unavailable

The device has no camera: **No camera found. Type your 12 words instead.** in place of the picture.

![21.gifts recovery without a camera](images/recover-camera-unavailable.png)

### Variant: type

After **Type my 12 words**: the field **Your 12 words**, the hint **Separate the words with spaces.**, and **Continue**.

![21.gifts recovery typing the 12 words](images/recover-type.png)

### Variant: words-invalid

The typed words are not 12 valid words: the alert **These are not 12 valid words. Check the spelling.** above **Continue**.

![21.gifts recovery with invalid words](images/recover-words-invalid.png)

### Variant: no-wallet

Valid words in a build without a wallet (as in Playwright): **Recovery is not available in this version of the app.** and **Start over**. No wallet code is downloaded.

![21.gifts recovery without a wallet in this build](images/recover-no-wallet.png)

### Variant: opening

Pinned fixture (`?visual=recover-opening`, Playwright builds only): the old wallet opens and the account is looked up. **Opening the old wallet…** with a spinner.

![21.gifts recovery opening the old wallet](images/recover-opening.png)

### Variant: opening-wait

Pinned fixture (`?visual=recover-opening-wait`, Playwright builds only): the account could not be looked up yet, and it is asked again after a pause. **Checking the account. This can take a few minutes.** with a spinner.

![21.gifts recovery waiting for the account](images/recover-opening-wait.png)

### Variant: blocked-closed

Pinned fixture (`?visual=recover-blocked-closed`, Playwright builds only): logins are closed for an update. The login card's notice **21.gifts is updating. Please try again a little later.**, then **Try again**, which picks the recovery up where it stopped, and **Start over**.

![21.gifts recovery while logins are closed](images/recover-blocked-closed.png)

### Variant: blocked-outdated

Pinned fixture (`?visual=recover-blocked-outdated`, Playwright builds only): this tab runs an older build. The login card's notice **A new version is ready**, here without **Reload**: only the login card and the profile claim reload the page.

![21.gifts recovery with a new version ready](images/recover-blocked-outdated.png)

### Variant: not-found

Pinned fixture (`?visual=recover-not-found`, Playwright builds only): **These words do not belong to a 21.gifts account with a connected wallet.** and **Start over**.

![21.gifts recovery without an account](images/recover-not-found.png)

### Variant: already-done

Pinned fixture (`?visual=recover-done`, Playwright builds only): **This account was already recovered. Log in with your new passkey.**, **Log in**, which returns to `/login`, and **Start over**.

![21.gifts recovery of an account recovered before](images/recover-already-done.png)

### Variant: operator

Pinned fixture (`?visual=recover-operator`, Playwright builds only): **This account cannot be recovered here. Contact 21.gifts.** and **Start over**.

![21.gifts recovery that needs an operator](images/recover-operator.png)

### Variant: other-account

Pinned fixture (`?visual=recover-other-account`, Playwright builds only): the scanned codes name another account than the old wallet opens. **These codes belong to another account.** and **Start over**.

![21.gifts recovery with codes of another account](images/recover-other-account.png)

### Variant: unavailable

Pinned fixture (`?visual=recover-unavailable`, Playwright builds only): the account could still not be looked up after three tries. **The address service is not reachable right now. Try again in a minute.**, **Try again**, and **Start over**.

![21.gifts recovery while the address service is not reachable](images/recover-unavailable.png)

### Variant: wallet-error

Pinned fixture (`?visual=recover-wallet-error`, Playwright builds only): the old wallet did not open. **Your wallet could not be opened. Please try again.**, **Try again**, and **Start over**.

![21.gifts recovery when the old wallet does not open](images/recover-wallet-error.png)

### Variant: found

Pinned fixture (`?visual=recover-found`, Playwright builds only): **Account @ada found.**, **Create a new passkey on this phone. It gets its own new 12 words.**, and **Create new passkey**.

![21.gifts recovery account found](images/recover-found.png)

### Variant: found-busy

Pinned fixture (`?visual=recover-found-busy`, Playwright builds only): the passkey prompt is open. **Create new passkey** is disabled with a spinner.

![21.gifts recovery creating the new passkey](images/recover-found-busy.png)

### Variant: restart

Pinned fixture (`?visual=recover-restart`, Playwright builds only): the move did not go through and the recovery began again. **The move did not go through. Create the new passkey again.** above the found text and **Create new passkey**.

![21.gifts recovery started again](images/recover-restart.png)

### Variant: passkey-cancelled

Pinned fixture (`?visual=recover-cancelled`, Playwright builds only): the passkey prompt was dismissed or failed. **Could not set up a passkey. Please try again.** above **Create new passkey**.

![21.gifts recovery with a cancelled passkey](images/recover-passkey-cancelled.png)

### Variant: passkey-timeout

Pinned fixture (`?visual=recover-timeout`, Playwright builds only): the passkey prompt timed out. **The device prompt timed out before you finished. Try again.** above **Create new passkey**.

![21.gifts recovery with a passkey prompt that timed out](images/recover-passkey-timeout.png)

### Variant: prf-unsupported

Pinned fixture (`?visual=recover-prf`, Playwright builds only): the new passkey gave no PRF output. **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** above **Create new passkey**.

![21.gifts recovery on a phone that cannot hold the wallet](images/recover-prf-unsupported.png)

### Variant: new-wallet-error

Pinned fixture (`?visual=recover-new-wallet-error`, Playwright builds only): the new passkey was made, but its wallet did not open. **Your wallet could not be opened. Please try again.** above **Create new passkey**, which makes the passkey again.

![21.gifts recovery when the new wallet does not open](images/recover-new-wallet-error.png)

### Variant: key-in-use

Pinned fixture (`?visual=recover-key-in-use`, Playwright builds only): the new passkey gave a wallet that was already used, and the api refused the move. Nothing moved, and the old wallet stays open. **This passkey belongs to a wallet that was already used. Delete old 21.gifts passkeys in your password manager or use another device. Then create the passkey again.** above **Create new passkey**, which makes another passkey without scanning the codes again.

![21.gifts recovery when the new passkey gives a wallet that was already used](images/recover-key-in-use.png)

### Variant: transfer

Pinned fixture (`?visual=recover-transfer`, Playwright builds only): **Move to this phone**, what moves, the checklist **Account**, **21.gifts address**, and **Balance** with nothing checked yet, and **Transfer**.

![21.gifts recovery move to this phone](images/recover-transfer.png)

### Variant: transfer-busy

Pinned fixture (`?visual=recover-transfer-busy`, Playwright builds only): **Transfer** was just pressed and the move starts. Nothing is checked yet, and **Transfer** is disabled with a spinner.

![21.gifts recovery starting the move](images/recover-transfer-busy.png)

### Variant: transfer-progress

Pinned fixture (`?visual=recover-transfer-progress`, Playwright builds only): a press that waits for the move to be confirmed. **Account** and **21.gifts address** are checked, **Confirming the move. This can take a few minutes.**, and **Transfer** is disabled with a spinner.

![21.gifts recovery confirming the move](images/recover-transfer-progress.png)

### Variant: transfer-error

Pinned fixture (`?visual=recover-transfer-error`, Playwright builds only): **Account** is checked, **Not everything was moved yet. Tap Transfer again to continue.**, **Transfer**, and **Start over**.

![21.gifts recovery move not finished](images/recover-transfer-error.png)

### Variant: balance-error

Pinned fixture (`?visual=recover-balance-error`, Playwright builds only): the account moved and signed in, but the balance did not move. **The balance could not be moved yet.**, **Transfer**, and **Move the balance later**.

![21.gifts recovery balance not moved](images/recover-balance-error.png)

### Variant: done

Pinned fixture (`?visual=recover-complete`, Playwright builds only): **Your account is back**, **You can use your account on this phone again.**, **One more step: choose two people again, so they can help you get back in if you ever lose access.**, **Your two people can now delete your old share. They find it in Account security in the menu, under “Shares I keep for others”.**, **Secure my account**, and **Not now**. Nothing stayed in the old wallet, so the old share is no longer needed.

![21.gifts account recovered](images/recover-done.png)

### Variant: done-balance-missing

Pinned fixture (`?visual=recover-complete-missing`, Playwright builds only): the done step after **Move the balance later**, with **Some balance stayed in the previous wallet. You can move it later under Account security in the menu.** in place of the line about deleting the old share, because moving the balance can still need it.

![21.gifts account recovered with balance left behind](images/recover-done-balance-missing.png)

### Variant: done-warning

After **Not now** on the done step: **Continue without protection?**, **The codes your two people keep no longer work for this account. Until you choose two people again, they can't help you get back in if you lose access.**, the primary **Secure my account**, and the secondary **Continue anyway**, which opens `/welcome`. The top-left arrow returns to the done step.

![21.gifts warning before continuing without protection](images/recover-done-warning.png)

## Screen: /settings/previous-wallets/[sparkPubkey]

- **URL:** `/settings/previous-wallets/<key>` — **Transfer remaining balance** for one wallet the account used before a social recovery. Opened from that wallet's **Transfer remaining balance** link in the previous wallets on `/security`. Requires a name, a username, and the living-room rules agreement, like `/settings`.
- **What the user sees:** Fill `AppShell` with profile chrome left and **Menu** right. Nothing shows while the account's previous wallets are read. The title **Transfer remaining balance**, then **Scan the two codes of this wallet or type its 12 words.** with **Scan two codes** and **Type my 12 words** (the same camera and words field as `/recover`; codes of another account are refused). **Opening the old wallet…** while it opens. **In this wallet** with its synced balance in ₿ and the member's fiat at the current spot, and **Transfer** (a spinner while it moves). At 0: **This wallet is empty. You can remove it from your account.**, the secondary **Remove previous wallet**, and **Done**. After the move: **Moved to your wallet.**, **Remove previous wallet**, and **Done**. **Remove previous wallet** opens a confirm (**Remove this previous wallet from your account?**, check removes, X keeps). Errors show their alert with **Try again**. A wallet that is not the account's says so in a muted line with nothing to press; the top-left arrow leaves. No key or address is shown.
- **Actions:** Reads the previous wallets (`GET /me/previous-wallets`). The words open the wallet beside the member's own (offline key check first: words of another wallet are refused before anything connects) and read its synced balance. **Transfer** sends the whole balance to the member's own wallet (its Spark address) and reads again until a synced read gives 0, with a new idempotency key only after a send that went out. Only after a synced read of 0 can the wallet be removed: the confirmed removal calls `DELETE /me/previous-wallets/<key>` (which also drops the 21.gifts share of that wallet; its 404 means an earlier press whose answer was lost already removed it, and counts as removed), closes the wallet, and returns to `/security`, where the list loads again without it. **Done** returns to `/security` too, without a page load and without a second copy of it in the history. The top-left arrow steps from the camera or the words field back to the start; otherwise it returns to the previous in-app view, or `/welcome` when this tab has none. Leaving the page closes the wallet. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `PreviousWalletPage`, `RemainingBalanceScreen`, `useRemainingBalance`, `fetchPreviousWallets`, `openPreviousWallet`, `transferRemainingBalance`, `closePreviousWallet`, `deletePreviousWallet`, `OldWordsInput`, `InlineConfirm`, `BusyLine`, `useSpotRate`, `returnToView`, `OnboardingGate`, `ProfileChromeLeft`, `SignedInChrome`.

### Variant: default

Ada with a previous wallet, opened from its **Transfer remaining balance** link on `/security`. Title **Transfer remaining balance**, **Scan the two codes of this wallet or type its 12 words.**, **Scan two codes**, and **Type my 12 words**.

![21.gifts transfer remaining balance](images/previous-wallet.png)

### Variant: not-found

The key in the address is not one of the account's previous wallets: the muted line **This previous wallet is not on your account.** and nothing to press; the top-left arrow leaves.

![21.gifts previous wallet not on the account](images/previous-wallet-not-found.png)

### Variant: load-error

`GET /me/previous-wallets` failed: **Previous wallets could not be loaded.** and **Try again**.

![21.gifts previous wallets not loaded](images/previous-wallet-load-error.png)

### Variant: scan

After **Scan two codes**: the camera fills the page with the hint **Scan code 1 of 2**.

![21.gifts previous wallet scanning code 1](images/previous-wallet-scan.png)

### Variant: scan-second

The first code was read: the camera stays off, and a check mark, **Code 1 of 2 scanned (@ada).**, **Now ask the second person to show you their code.**, and the white **Scan the second code**, which starts the camera for code 2, stand on the black layer.

![21.gifts previous wallet after code 1](images/previous-wallet-scan-second.png)

### Variant: scan-second-camera

After **Scan the second code**: the camera runs again for code 2, with **Code 1 of 2 scanned (@ada).** at the bottom.

![21.gifts previous wallet scanning code 2](images/previous-wallet-scan-second-camera.png)

### Variant: code-invalid

The camera read a text that is not a share code: **This is not a Social Recovery code.** over the stopped camera with **Try again**.

![21.gifts previous wallet with a code that is not a share](images/previous-wallet-code-invalid.png)

### Variant: code-same

The second code read is the first one again: **That was the same code twice. Scan the other person's code.** with **Try again**.

![21.gifts previous wallet with the same code twice](images/previous-wallet-code-same.png)

### Variant: code-other-set

The second code belongs to another setup: **These two codes do not belong together.** with **Try again**.

![21.gifts previous wallet with codes of two setups](images/previous-wallet-code-other-set.png)

### Variant: code-other-account

The code belongs to another member's account: **These codes belong to another account.** with **Try again**.

![21.gifts previous wallet with codes of another account](images/previous-wallet-code-other-account.png)

### Variant: camera-denied

The camera is blocked: **Camera access is off. Allow the camera, or type your 12 words.**

![21.gifts previous wallet with a blocked camera](images/previous-wallet-camera-denied.png)

### Variant: camera-unavailable

The device has no camera: **No camera found. Type your 12 words instead.**

![21.gifts previous wallet without a camera](images/previous-wallet-camera-unavailable.png)

### Variant: type

After **Type my 12 words**: the field **Your 12 words**, its hint, and **Continue**.

![21.gifts previous wallet typing the 12 words](images/previous-wallet-type.png)

### Variant: words-invalid

The typed words are not 12 valid words: **These are not 12 valid words. Check the spelling.**

![21.gifts previous wallet with invalid words](images/previous-wallet-words-invalid.png)

### Variant: opening

Pinned fixture (`?visual=prev-opening`, Playwright builds only): the previous wallet opens and reads its balance. **Opening the old wallet…** with a spinner.

![21.gifts previous wallet opening](images/previous-wallet-opening.png)

### Variant: mismatch

Pinned fixture (`?visual=prev-mismatch`, Playwright builds only): the words open another wallet. **These words do not open this previous wallet.** and **Try again**, which returns to the start.

![21.gifts previous wallet with other words](images/previous-wallet-mismatch.png)

### Variant: wallet-error

Valid words in a build without a wallet (as in Playwright): **Your wallet could not be opened. Please try again.** and **Try again**, which opens the wallet again with the same words.

![21.gifts previous wallet that does not open](images/previous-wallet-wallet-error.png)

### Variant: balance

Pinned fixture (`?visual=prev-balance`, Playwright builds only): **In this wallet** with its synced balance **₿21'000 · $21.00** (current spot) and **Transfer**.

![21.gifts previous wallet balance](images/previous-wallet-balance.png)

### Variant: sending

Pinned fixture (`?visual=prev-sending`, Playwright builds only): the balance is being moved. **Transfer** is disabled with a spinner.

![21.gifts previous wallet moving the balance](images/previous-wallet-sending.png)

### Variant: error

Pinned fixture (`?visual=prev-error`, Playwright builds only): the balance did not move. The balance, **The balance could not be moved. Try again.**, and **Try again**.

![21.gifts previous wallet balance not moved](images/previous-wallet-error.png)

### Variant: empty

Pinned fixture (`?visual=prev-empty`, Playwright builds only): the synced read gave 0. **₿0 · $0.00**, **This wallet is empty. You can remove it from your account.**, the secondary **Remove previous wallet**, and **Done**.

![21.gifts empty previous wallet](images/previous-wallet-empty.png)

### Variant: remove-confirm

On the pinned empty wallet, after **Remove previous wallet**: the confirm **Remove this previous wallet from your account?** with the icon buttons **Remove** (check) and **Keep** (X).

![21.gifts remove previous wallet confirm](images/previous-wallet-remove-confirm.png)

### Variant: removing

On the pinned empty wallet, after the confirm, while `DELETE /me/previous-wallets/<key>` has not answered: the check shows a spinner and both buttons are disabled.

![21.gifts removing the previous wallet](images/previous-wallet-removing.png)

### Variant: remove-error

On the pinned empty wallet, after the confirm, when `DELETE` failed: **The wallet could not be removed. Try again.** inside the open confirm.

![21.gifts previous wallet not removed](images/previous-wallet-remove-error.png)

### Variant: done

Pinned fixture (`?visual=prev-done`, Playwright builds only): the move ended with a synced read of 0. **Moved to your wallet.**, **Remove previous wallet**, and **Done**.

![21.gifts remaining balance moved](images/previous-wallet-done.png)

### Variant: done-remove-confirm

On the pinned moved wallet (`?visual=prev-done`), after **Remove previous wallet**: **Moved to your wallet.** over the confirm **Remove this previous wallet from your account?** with the icon buttons **Remove** (check) and **Keep** (X), and **Done**.

![21.gifts remove previous wallet confirm after the move](images/previous-wallet-done-remove-confirm.png)

### Variant: done-removing

On the pinned moved wallet, after the confirm, while `DELETE /me/previous-wallets/<key>` has not answered: **Moved to your wallet.** stays, the check shows a spinner, and both buttons are disabled.

![21.gifts removing the previous wallet after the move](images/previous-wallet-done-removing.png)

### Variant: done-remove-error

On the pinned moved wallet, after the confirm, when `DELETE` failed: **Moved to your wallet.** stays, with **The wallet could not be removed. Try again.** inside the open confirm.

![21.gifts previous wallet not removed after the move](images/previous-wallet-done-remove-error.png)

## Screen: /login

- **URL:** `/login` — login only.
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` with `HomeWordmark` and the light language switcher inside the rounded sheet; the arrow returns to the previous in-app view, or `/welcome` when this tab has none; wordmark `/` when unsigned, `/welcome` when a session is hydrated — not the marketing header). Idle **Log in**, with the quiet text link **Recover account via Social Recovery** (to `/recover`) under it; on a login problem the same entry is a secondary control. After **Log in**, if the browser reports `NotAllowedError`, heading **Do you already have an account?** with **Log in with existing account**, **Open a new account**, **Recover account via Social Recovery**; if the passkey that answers is not an account (`Unknown credential`), the unknown-passkey card offers the same link under its buttons. **Open a new account** opens the name form. No passkey and no account until a valid name is submitted and the create ceremony is finished. In Telegram or another in-app browser, an escape card (**Open this page in your browser**) with **Open in browser** and **Copy link** instead of **Log in** and **Open a new account**. Generic error is **Something went wrong. Please try again.** A new account whose passkey gives no PRF output says **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** instead, no account is created. A leftover session whose GET `/me` is the wrong-account 403 shows **You signed in with the wrong account. Please try again with the correct account.** Both errors are terminal until **Try again**. On idle, choice, unknown, error, wrong-account, when the phone reports iOS below 18, the card shows a muted line with the installed version and that sign-in needs at least iOS 18. A new account that cannot finish uses that sentence as the alert and does not create an account. When the phone reports Android below 9, those same five variants show a muted line with the installed version and that sign-in needs at least Android 9, a new account that cannot finish uses that sentence as the alert and does not create an account. Desktop pictures of those five variants omit the muted line. Phone pictures of those five include it, because those baselines use an iPhone user agent below iOS 18. Those phone pictures are the iPhone baselines, not Android, the Android alert is variant android-version. The name, name-invalid, name-taken pictures do not show that muted line. After success the visitor goes to `/setup/name`, `/setup/username`, `/setup/rules`, or `/welcome`; with a finished setup, a safe in-app path in `?next=` (`loginReturnPath`) opens instead of `/welcome`. The recovery phrase is not part of that path.
- **Actions:** Change language. Log in with an existing passkey. **Recover account via Social Recovery**, under **Log in** and on a login problem (the account choice, an unknown passkey), opens `/recover` client-side. After `NotAllowedError`, choose an existing account or open a new one. A passkey whose social recovery is not finished yet (authenticate finish answers 409 `recovery_pending`) shows **Your account recovery is not finished yet. Open “Recover account via Social Recovery” to finish it.** with **Try again** and, under it, the link **Recover account via Social Recovery** to `/recover` (with a held-back session, the same alert and link follow its **Log in**); that passkey is never reported to the authenticator as unknown. In an in-app browser: open the page in the system browser or copy the link. After **Log in** the screen stays on `/login` until the wallet is open, then moves on as before (to the view in `?next=` when setup is finished and that is a safe in-app path, `loginReturnPath`; otherwise to the next setup step or `/welcome`); meanwhile, and while a stored session is held back, `OnboardingGate` shows `WalletLoginCard` (the same card, with any no-PRF or error alert and the quiet **Recover account via Social Recovery** link under **Log in**; for a held-back session with the greeting and without **Log out**). Change language. Log in with an existing passkey. After `NotAllowedError`, choose an existing account or open a new one. In an in-app browser: open the page in the system browser or copy the link.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `HomeWordmark`, `LoginCard`, `OnboardingGate`, `usePasskeyLogin`, `useAuthStore`, `LanguageSwitcher`, `isInAppBrowser`, `iosPasskeyBlock`, `androidPasskeyBlock`, `openInSystemBrowser`.

### Variant: idle

Logged out. Heading **Log in with your device**, the primary **Log in**, and under it the quiet text link **Recover account via Social Recovery**, which opens `/recover`; no **Open a new account** on this card (a new account starts from the account choice after **Log in**). On iOS below 18 a muted line under the heading names the installed version and the iOS 18 minimum. Desktop pictures omit that line. Phone pictures include it. Android below 9 shows the same kind of muted line in the product, while these pictures stay the iPhone baselines.

![21.gifts login idle](images/login.png)

### Variant: starting

Transient after a login click, before the ceremony finishes: spinner and **Preparing your login…**.

![21.gifts login starting](images/login-starting.png)

### Variant: error

Login begin or finish failed. Copy **Something went wrong. Please try again.** (`login.error`) and **Try again**. Phone pictures also show the muted installed-iOS line. An old-iOS register that cannot finish is variant ios-version, not this picture. No account is created there.

![21.gifts login error](images/login-error.png)

### Variant: prf-unsupported

**Open a new account** on a phone or browser whose new passkey gives no PRF output. The account is not created. Alert **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** (`wallet.prfUnsupported`) instead of the generic error, then **Try again**. A dismissed prompt or a failed request keeps its own state and copy. On iOS below 18 the old-iOS sentence (variant ios-version) takes precedence, so the phone pictures of this variant use an iPhone on iOS 18.

![21.gifts login prf unsupported](images/login-prf-unsupported.png)

### Variant: ios-version

**Open a new account** opens the name form even on iOS below 18. After a valid name is submitted and the create ceremony is dismissed, the alert is exactly **iOS 17.5.1 is installed. Sign-in needs at least iOS 18.** Button **Try again**. The muted status line is then not also shown. No account is created.

![21.gifts login ios version](images/login-ios-version.png)

### Variant: android-version

**Open a new account** opens the name form even on Android below 9. After a valid name is submitted and the create ceremony is dismissed, the alert is exactly **Android 8.1.0 is installed. Sign-in needs at least Android 9.** Button **Try again**. The muted status line is then not also shown. No account is created.

![21.gifts login android version](images/login-android-version.png)

### Variant: wrong-account

GET `/me` 403 with the api wrong-account copy, or passkey finish with that same api string. Alert **You signed in with a different account. Try again with the right one.** (`login.wrongAccount`) and **Try again**. Phone pictures also show the muted installed-iOS line. The leftover session is cleared so the visitor is not left signed in. **Try again** starts authenticate-first login.

![21.gifts login wrong-account](images/login-wrong-account.png)

### Variant: unknown

Passkey authenticate finish 400 `{ "error": "Unknown credential" }`. Heading **This passkey is not an account** (`login.unknownHeading`), muted sentence **This phone offered a passkey that 21.gifts does not recognize. Open a new account. If the phone offers that same passkey again, delete the saved 21.gifts passkey in your password settings, then try again.** (`login.unknownBody`), primary **Try again**, secondary **Open a new account**, and the secondary link **Recover account via Social Recovery** under the buttons (this card only appears after a login problem). **Open a new account** opens the name form. It does not start create immediately. Phone pictures also show the installed-iOS line. **Try again** starts authenticate-first login and does not create an account. Dismissing the create ceremony returns to the name form, not to this card. Dismissing the Try again login prompt stays on this card and does not open the account-choice card.

![21.gifts login unknown](images/login-unknown.png)

### Variant: choice

After **Log in**, the browser reports `NotAllowedError` (no discoverable passkey, or the visitor dismissed the picker). Heading **Do you already have an account?** with labeled **Log in with existing account**, **Open a new account**, and the secondary link **Recover account via Social Recovery**. Creating an account starts only after the name form, not on the choice click. **Open a new account** opens the name form. Phone pictures also show the muted installed-iOS line. On iOS below 18 the name form still opens, and submitting a valid name does not complete create; the card then shows the version sentence as the alert.

![21.gifts login choice](images/login-choice.png)

### Variant: name

Heading **Choose your name**. This name is saved in the passkey. It is also your account name and your 21.gifts username. Use 1–32 characters: letters, digits, hyphen, underscore, or dot, starting with a letter or digit. It is stored in lowercase. Label **Name**, Button **Continue**. The muted iOS or Android line is not shown.

![21.gifts login name](images/login-name.png)

### Variant: name-invalid

Pressing Continue with an empty name, or a name that after trim and lowercase does not match `/^[a-z0-9][a-z0-9._-]{0,31}$/` (a lone underscore and a leading dot are rejected), stays on this form. Alert: Use 1–32 characters: a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit. (`login.nameInvalid`). The passkey dialog does not open. The muted iOS or Android line is not shown.

![21.gifts login name invalid](images/login-name-invalid.png)

### Variant: name-taken

A valid name whose username is already in use stays on this form. Alert: That username is already in use. (`login.nameTaken`). **Continue** stays disabled until the name changes. When registration begin reports that, the passkey dialog does not open. When registration finish reports the same text after the dialog, this form shows the same alert. The muted iOS or Android line is not shown.

![21.gifts login name taken](images/login-name-taken.png)

### Variant: closed

A passkey begin or finish answered 503 `{ "code": "logins_closed" }`: operators closed new logins for an update. A clock and the calm line **21.gifts is updating. Please try again a little later.** (`login.closed`), nothing to press. Nothing retries on its own; the back arrow and a later visit stay. A held-back session stays held.

![21.gifts login closed](images/login-closed.png)

### Variant: outdated

A passkey begin or finish answered 403 `{ "code": "app_outdated" }`: this tab still runs an older app build. **A new version is ready** (`login.outdated`) and **Reload** (`login.reload`), which loads the page again so the new build runs.

![21.gifts login outdated](images/login-outdated.png)

### Variant: in-app

Telegram or another in-app WebView detected. Heading **Open this page in your browser**; no **Log in** or **Open a new account** button; **Open in browser** and **Copy link** instead.

![21.gifts login in-app](images/login-in-app.png)

### Variant: language-open

Open the light language switcher top-right. Custom listbox with endonym rows (English / Deutsch / Español / Filipino) — not a native OS select.

![21.gifts login language](images/login-language.png)

### Variant: held-session

A stored session is held back (after a reload, in a new tab, or in a reopened app; pinned with `?visual=held-session`, Playwright builds only). The card is the idle login with the muted greeting **Welcome back, Ada** above **Log in with your device**, then the muted line **Confirm to open your wallet**, **Log in**, the quiet text link **Recover account via Social Recovery** (to `/recover`), **New to 21.gifts?**, and **Open a new account**. The held card is `WalletLoginCard`, which shows that link from the start, as `/login` does, because a held member whose passkey no longer works needs it. There is no **Log out**: **Log in** is one passkey prompt for the account's wallet passkey that opens the session and the wallet. When that prompt ends without an answer, the card shows **Your wallet's passkey did not answer. If it is on another device, press Log in again to choose that device or another passkey.** above **Log in**, and the next **Log in** offers every passkey; if another account's passkey answers it, that account replaces the held session. A dismissed prompt that offered every passkey or another failure stays on this card with **Something went wrong. Please try again.** above **Log in**.

![21.gifts login for a held-back session](images/login-held-session.png)

### Variant: held-session-passkey-missed

The held-back session on `/login` (`?visual=held-session`) after **Log in** when the prompt that asks only for the account's wallet passkey ended without an answer. The card stays, with **Your wallet's passkey did not answer. If it is on another device, press Log in again to choose that device or another passkey.** (`login.heldPasskeyMissed`) above **Log in**, and the next **Log in** offers every passkey.

![21.gifts login for a held-back session, wallet passkey did not answer](images/login-held-session-passkey-missed.png)

### Variant: recovery-pending

After **Log in**, the passkey that answered belongs to a social recovery that is not finished yet (authenticate finish answers 409 `recovery_pending`). The error card shows **Your account recovery is not finished yet. Open “Recover account via Social Recovery” to finish it.**, **Try again**, and under it the secondary link **Recover account via Social Recovery**, which opens `/recover` (Try again asks the same passkey, which stays refused until the recovery is finished). No session is stored, and the passkey is not reported to the authenticator as unknown.

![21.gifts login while a recovery is not finished](images/login-recovery-pending.png)

## Screen: /donate

- **URL:** `/donate` — public, no auth gate.
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` with `HomeWordmark` and the light language switcher inside the rounded sheet; the arrow returns to the previous in-app view, or `/welcome` when this tab has none; wordmark the localized public home when unsigned, `/welcome` when a session is hydrated — not marketing header). Heading **Help someone**, short lead about writing a reaction under a post with an amount and paying from your wallet, CTA **Open the forum** (`/welcome`). No address/amount form. No QR.
- **Actions:** Change language. Open the forum. Unsigned visitors hitting `/welcome` are sent to `/login` by OnboardingGate.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `HomeWordmark`, `DonatePage`, `ButtonLink`, `LanguageSwitcher`.

### Variant: default

Heading **Help someone**, explainer lead, **Open the forum**.

![21.gifts donate](images/donate.png)

## Screen: /pl

- **URL:** `/pl?lightning=LNURL…` — public, no auth gate. `/pl` without a usable link stays on this page and does not 404.
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` with `HomeWordmark` and the light language switcher inside the rounded sheet; the arrow returns to the previous in-app view, or `/welcome` when this tab has none). The shop sticker's storefront sits above the person's name, which is the only heading. With no open payment, under it an **Amount** field and **Continue**. The field has the ₿ / fiat switch, and the other unit sits under it. With no account the switch starts at ₿ and is not stored. There is no **Pay** and no invoice QR. When a payment is active, either because `GET /pay/:username` returned an unexpired `charge` or because **Continue** opened a shop payment (or, in the fallback cases under **Shop payment**, minted an invoice), that amount field and **Continue** are gone. The page shows the same active payment: five minutes left, the sat amount, and **Pay**. A minted invoice, including a till charge shown without a shop payment, also shows the viewer's default fiat beside the sat amount, priced from the spot. A till's shop payment shows the figure stored on the charge under the bitcoin, and the current spot when none was stored. An amount the payer typed in fiat on this page shows that typed figure, exactly as typed, under the sat amount ([docs/fiat-amounts.md](../fiat-amounts.md)). That document requires an open till charge to show the figure the shop operator typed: typing 12.00 shows 12.00, never 12.01 or 11.99, and the payer's display currency does not replace it. A till charge shown without a shop payment shows that stored figure, or the current spot when none was stored. A shop payment shows the BOLT11 of the callback's Lightning detail, and its **Pay** and invoice QR stay only while it is waiting and before the invoice's deadline. **Pay** is the width of the invoice QR plate (232px plus its padding and border), centered, not the width of the page. **Pay** hands the invoice to the visitor's own Bitcoin wallet app with a generic `lightning:` link; no particular wallet is named. The fiat code is the profile cookie when set, otherwise the language default. Desktop shows the Bitcoin invoice QR only while that payment is active (for a shop payment, only while it is waiting and its invoice has not run out). A smartphone (`isSmartphoneUserAgent`, not viewport) never shows it. A bad link shows the gift glyph and **This payment link is not valid.** and no form. A shop payment of the pay link adds a status line and, while it waits, the lines of the payment methods (see **Shop payment**).
- **Actions:** With no open payment, type a whole number and press **Continue** (`forum.payContinue`). An empty or non-whole amount shows **Enter a whole number.** and keeps the form. A positive fiat amount that the spot rate cannot price in the preferred fiat (typed before that fiat changed to one without a price) shows **No {code} exchange rate yet.** and keeps the form; `{code}` is the preferred fiat. Success leaves that form and shows the active payment: the locked sat amount and **Pay** (`forum.payOpenWallet`, aria **Pay with a Bitcoin wallet app**), which sets `location.href` to `lightning:` plus the invoice (`lightningHref`), so the device opens whichever Bitcoin wallet app handles that link. A minted invoice shows the stored figure beside the sats, or the current spot when none was stored; a till's shop payment shows that same stored figure or the spot, and a figure the payer typed in fiat shows as typed (see **Shop payment**). An open till shows that exact amount with no amount step and the invoice of its shop payment; it is never minted here. Desktop shows the Bitcoin invoice QR. A smartphone does not. On an open till, a pay link that names no payment or cannot be read keeps the charge and shows **Could not create the invoice.** with **Try again**, which reads the pay link again. After **Continue**, the same sentence on the amount form shows only when the fallback mint, or the profile read after it, fails. The other outcomes of **Continue** (409, the one repeat, the start error, another payer) are under **Shop payment**. Change language from the header. With no open payment, type a whole number and press **Continue** (`forum.payContinue`). An empty or non-whole amount shows **Enter a whole number.** and keeps the form. A whole amount outside the profile window shows **Enter an amount from {min} to {max}.**, with those bounds formatted as bitcoin amounts, and keeps the form. A positive PHP amount while the gift-day request has not returned shows **The PHP exchange rate is still loading.** and keeps the form; when the request then settles, that loading alert changes in place without another press and without creating the payment: **No PHP exchange rate yet.** when the currency still cannot be priced, **Enter a whole number.** when the amount is not a safe sat count, **Enter an amount from {min} to {max}.** when that count sits outside the profile window, and the alert goes away when it is inside the window; after that request settles, a positive PHP amount when no gift day can price PHP shows **No PHP exchange rate yet.** and keeps the form. `{code}` in the product is the preferred fiat; these variants use PHP.
- **Shop payment:** The page speaks OpenCryptoPay version 2 only. One rule holds for every path: one charge or opened payment has one payable invoice. Where the page cannot be certain that no payment is open or accepted, it offers no new one and shows the error and **Try again**. An open till reads the pay link (`/.well-known/lnurlp/:username?version=2` on this site). It reads with `timeout=10`: the api holds the read until the till's payment opens (**charge**). At the same time the page opens a connection to the api (`GET /lnurlp/events/:username` with the charge's id), which names the charge's payment, its sats and its status in one message. Once it did, the page shows that payment and its invoice from the callback's Lightning detail; until then the charge stands alone with **Checking the payment…**. A payment that is accepted and not settled yet is no longer named by the pay link, but the connection tells it: a page reloaded meanwhile shows **On its way** and then **Paid ✓**. While the api has told nothing, `NO_PENDING_PAYMENT`, an unreadable pay link, or a broken connection shows **Could not create the invoice.** and **Try again**, which starts again (**charge-failed**); a till's charge is never minted here. A pay request must belong to this pay link: its `id` is the username, and its `callback` is this shop's `/lnurlp/cb/:username` on the pay link's own origin; anything else counts as unreadable. The invoice must be a Bitcoin mainnet BOLT11 for exactly the payment's sats whose description hash commits to the pay request's `metadata`; any other invoice is never shown or handed to a wallet. A payment belongs to the till on the page only when the api names it for this charge and these sats, whether the price is in bitcoin or in fiat. When the api tells other sats or another payment for this charge, that the payment closed unpaid, or that there is none, the till replaced or ended its charge: the page removes that payment and its status at once, loads the profile again once per charge, and shows the error when it still differs. **Continue** with an entered amount opens a shop payment (`POST /pay/[username]/payment`). A 409 `payment_open` loads the page again and shows the open till. A 503 `stablecoin_unavailable` or any other 4xx on the first answer means that no payment was opened, and the page mints the amount with `POST /pay/[username]/invoice`; a 409 counts as that other 4xx only when its body is readable and names another code. The mint's answer names the till charge that was involved (`charge`), also one that was paid or cancelled meanwhile. Right after the mint the page reads the profile again and shows the invoice only when that answer says `charge: null` and no till charge is pending: with a pending one, it loads the page again and shows the till; with one named only by the mint's answer, or without that field, it shows **This payment could not be started. Try again.**; and a profile that cannot be read shows **Could not create the invoice.** A 200 with a payment id is that payment, also without a readable window end (then no time left shows). A failed request, a 200 without a payment id, a 409 whose body cannot be read, an answer that takes longer than 15 s (the page then aborts it), or another 5xx is repeated once, because a payment may have been opened. From then on, until a call returns a payment, every refusal and every failure shows **This payment could not be started. Try again.** and mints nothing, for any amount; a 409 `payment_open` still shows the till. Leaving the pay link aborts a running **Continue**; a call that was still running then counts as unknown too. The page keeps that state per pay link for as long as it is open. After opening, the page reads the pay link. A pay request for another payment or other sats, or `NO_PENDING_PAYMENT`, offers no way to pay, and it does not say what became of the payment: something else can have replaced it, or a wallet has paid it from the sticker already. So the page keeps following the opened payment. Only when the api tells that it was replaced (`Cancelled`) does the amount form show with **Another payer entered an amount first. Enter yours again.** When the pay link cannot be read, the page keeps the opened payment, follows its status, and shows **Could not create the invoice.** with **Try again** (**shop-awaiting**). It never opens the payment again, because that would replace the live one. A shown shop payment has time left, the sat amount, a status line, the invoice QR off a smartphone, and **Pay**. A till's shop payment shows the figure stored on the charge under the bitcoin. A missing stored figure shows the current spot beside the bitcoin and is not written back. An amount typed in bitcoin stays bitcoin. An amount the payer typed in fiat before **Continue** shows that typed figure under the sat amount, in the currency it was typed in, with every typed digit (padded to two decimals, never rounded, `formatDefinedGoalAmount`). Under **Pay**, one line per payment method the quote marks as available, with its assets and without an amount, because only the callback tells one: **Lightning** and **Spark** with BTC, and **Ethereum**, **Arbitrum**, **Optimism**, **Polygon**, **Base**, and **BNB Smart Chain** with USDT and USDC. Any other method or asset is left out. When a line other than Lightning shows, the scan hint names what those lines take: **To pay with Spark, USDT, or USDC, scan the sticker with a wallet that supports OpenCryptoPay version 2.** The lines and the hint are hidden once the quote has run out. From the invoice's deadline (`expiryDate`) on, the invoice QR, **Pay**, and the **Lightning** line are gone, and **Pay** checks the deadline once more when it is pressed; the payment itself stays and is followed (**shop-window-passed**). When Lightning is not available under the quote (the quote says so, or the callback answers `METHOD_UNAVAILABLE`), **A Bitcoin invoice is not available for this payment right now.** shows with **Try again** in place of the invoice QR and **Pay**. When the callback answers `QUOTE_EXPIRED` or `PAYMENT_NOT_PENDING`, the page first removes everything that can be paid, then reads the pay link once and, while it still names this payment for its sats, asks once more with the new quote. When it gets no invoice then either, the lines of the payment methods and the scan hint stay away, because the api refused the payment. When then less than 30 seconds of the window are left, **Not enough time is left for this payment. A new one is needed.** shows, without **Try again**, because the api starts nothing new so close to the end (**shop-too-late**). `TEMPORARILY_UNAVAILABLE` shows **A payment may already be on its way. Wait a moment, then try again.** (**shop-invoice-busy**) and takes the lines of the payment methods and the scan hint away until the callback names an invoice again, also while **Try again** reads; `RATE_LIMITED` shows **Too many attempts. Wait a moment, then try again.** (**shop-invoice-limited**), both with **Try again**. Any other callback error shows **Could not create the invoice.** with **Try again**. No timer repeats any of these reads. **Try again** removes the invoice, reads the pay link once and, only while it still names this payment for the same sats, asks for the invoice once; another payment, other sats, or no payment removes the lines of the payment methods and the scan hint too and shows the error again, and the payment and its status stay. An invoice for other sats ends the payment of a till and its status on the page; for an entered amount it is never shown, the error shows, and the payment is followed on. Only the api's events say in which state the payment is. The invoice QR, **Pay**, the lines of the payment methods, and the scan hint show only while the newest event says that it is open, after the api compared that with its sources, and while the connection stands; until then **Checking the payment…** shows and **Pay** is disabled (**shop-checking**). A break also ends everything read before it: once the api tells again that the payment is open, the page reads the pay link and the invoice anew before it offers them. **On its way** and **Ended** show at once, with **Checking the payment…** under them for as long as the api compares that state or the connection is broken (**on-its-way-checking**). A till that runs out before the api told anything of its payment, or that the profile names although it has run out on this device, stays on screen with **Checking the payment…** and keeps its connection, because the payment can have been accepted or paid during a break; the amount form shows only once the api says that there is no payment (**charge-passed**). An event whose two statuses do not belong together counts as a broken connection. The status comes over the open connection, as soon as the api stored it, and a new connection after a break or a reload starts with the state on hand: **Waiting for payment…** (`open`), **On its way** (`accepted`), **Paid ✓** (`paid`), or **Ended** (`ended`; also a replaced, superseded, or cancelled payment). **On its way**, **Paid ✓**, and **Ended** hide the invoice QR, **Pay**, **Try again**, and the lines of the payment methods at once. The page keeps listening on **Ended**, because a transfer made in time can still move the payment; once it is paid the connection closes. **Paid ✓** stays on screen. A payment that closed without being paid leaves the screen: an entered amount returns to the amount form with the amount kept, with no alert when its time ran out (`Expired`) and with **Another payer entered an amount first. Enter yours again.** when it was replaced (`Cancelled`), and a till loads its profile again, which shows the amount form when its charge ran out. When the api no longer knows the payment of an entered amount, the amount form shows with **Another payer entered an amount first. Enter yours again.**
- **Calls:** `PayLinkPage`, `PayLinkScreen`, `PageChrome`, `ProfileChromeLeft`, `HomeWordmark`, `LanguageSwitcher`, `payLinkUsername`, `fetchShopPayLink`, `readOcpPayLink`, `readShopInvoice`, `fetchOcpInvoice`, `openShopPayment`, `startShopPayment`, `nextShopPayment`, `useShopPaymentEvents`, `GET /pay/[username]`, `POST /pay/[username]/invoice`, `POST /pay/[username]/payment`, `GET /.well-known/lnurlp/[username]`, `GET /lnurlp/cb/:username`, `GET /lnurlp/events/:username`.

### Variant: default

Scanned pay link with no open payment (`charge` null or absent). The shop sticker, the person's name, the amount field, and **Continue**. No countdown, no **Pay**, and no invoice QR.

![21.gifts pay link](images/pl.png)

### Variant: invoice

After **Continue**, the same active payment as an open till: the shop sticker, five minutes left, the locked sat amount, the viewer's default fiat beside it, and **Pay**. No amount field. Desktop shows the Bitcoin invoice QR. A smartphone shows the countdown and **Pay**, not the QR.

![21.gifts pay link invoice](images/pl-invoice.png)

### Variant: amount-invalid

**Continue** with an empty or non-whole amount shows **Enter a whole number.** The form stays. No **Pay**.

![21.gifts pay link amount invalid](images/pl-amount-invalid.png)

### Variant: rate-loading

PHP is pressed and the amount is 100. **Continue** while the spot rate (`GET /fx/spot`) has not returned. Alert **The PHP exchange rate is still loading.** The form stays. No **Pay**.

![21.gifts pay link rate loading](images/pl-rate-loading.png)

### Variant: no-rate

PHP is pressed and the amount is 100. The spot rate (`GET /fx/spot`) has settled and cannot price PHP. **No PHP exchange rate yet.** sits under the amount, and **Continue** does not mint. The form stays. No **Pay**.

![21.gifts pay link no rate](images/pl-no-rate.png)

### Variant: invalid

The gift glyph and **This payment link is not valid.** No amount field.

![21.gifts pay link invalid](images/pl-invalid.png)

### Variant: failed

The form stays, and **Could not create the invoice.** is shown under it.

![21.gifts pay link failed](images/pl-failed.png)

### Variant: charge

An open till whose payment is still opening: the api holds the read of the pay link until it is. The shop sticker's storefront above the name, then time left, the sat amount, the viewer's default fiat beside it, **Checking the payment…** until the api names the payment, and a disabled **Pay**. No invoice QR, no error, no gift glyph, and no amount field. Once the payment opens, **shop** shows.

![21.gifts pay link charge](images/pl-charge.png)

### Variant: charge-failed

An open till whose pay link names no payment or could not be read. The shop sticker, time left, the sat amount, the viewer's default fiat beside it, **Checking the payment…**, because the api can still name a payment of this charge, **Could not create the invoice.**, and **Try again**, which reads the pay link once more. No **Pay** and no invoice QR: a payment may be opening, or be accepted already, so nothing is minted.

![21.gifts pay link charge failed](images/pl-charge-failed.png)

### Variant: charge-passed

A till that ran out before the api told anything of its payment, for example because the connection was broken, or that had run out on this device already when the page loaded. The shop sticker, the sat amount, the current spot beside it (the till stored no figure), and **Checking the payment…**. No time left, no **Pay**, no invoice QR, no error, and no amount field, because the payment can already be accepted or paid. Once the api names the payment, its state shows; when the api says that there is none, the amount form shows.

![21.gifts pay link charge passed](images/pl-charge-passed.png)

### Variant: shop

An open till whose pay link carries a shop payment. The shop sticker, time left, the sat amount with the current spot under it (the till stored no fiat figure), **Waiting for payment…**, the Bitcoin invoice QR on a desktop, and **Pay**. Under **Pay**, one line per available payment method with its assets and no amount (**Lightning** and **Spark** with **BTC**; **Ethereum**, **Arbitrum**, **Optimism**, **Polygon**, **Base**, and **BNB Smart Chain** with **USDT, USDC**), and **To pay with Spark, USDT, or USDC, scan the sticker with a wallet that supports OpenCryptoPay version 2.** No amount field.

![21.gifts pay link shop payment](images/pl-shop.png)

### Variant: shop-lightning-unavailable

An open till whose shop payment cannot be paid over Lightning right now. The shop sticker, time left, the sat amount with the current spot under it (the till stored no fiat figure), **Waiting for payment…**, and **A Bitcoin invoice is not available for this payment right now.** No invoice QR and no **Pay**; **Try again** in its place asks once more. Under it, the lines of the other payment methods, without Lightning, and the scan hint.

![21.gifts pay link shop Lightning unavailable](images/pl-shop-lightning-unavailable.png)

### Variant: lightning-only

An open till whose pay link carries a shop payment with a Lightning-only quote. The shop sticker, time left, the sat amount with the current spot under it (the till stored no fiat figure), **Waiting for payment…**, the Bitcoin invoice QR on a desktop, and **Pay**. Under **Pay**, only the line **Lightning** with **BTC**, and no scan hint. No amount field.

![21.gifts pay link Lightning-only shop payment](images/pl-lightning-only.png)

### Variant: shop-invoice-failed

An open till whose shop payment's invoice could not be read from the callback's Lightning detail. The shop sticker, time left, the sat amount with the current spot under it (the till stored no fiat figure), **Waiting for payment…**, **Could not create the invoice.**, and **Try again**, which reads the pay link and the invoice once more and never mints. No **Pay** and no invoice QR. The lines of the payment methods and the scan hint stay.

![21.gifts pay link shop invoice failed](images/pl-shop-invoice-failed.png)

### Variant: shop-invoice-busy

An open till whose shop payment may already have been paid: the callback answers `TEMPORARILY_UNAVAILABLE`, for example while another transfer settles, and names no invoice. The shop sticker, time left, the sat amount and the current spot (the till stored no figure), **Waiting for payment…**, **A payment may already be on its way. Wait a moment, then try again.**, and **Try again**. No **Pay**, no invoice QR, no lines of the payment methods, and no scan hint, also while **Try again** reads: they come back with the next invoice the callback names.

![21.gifts pay link shop invoice busy](images/pl-shop-invoice-busy.png)

### Variant: shop-invoice-limited

An open till whose invoice was asked for too often: the callback answers `RATE_LIMITED`. The shop sticker, time left, the sat amount and the current spot (the till stored no figure), **Waiting for payment…**, **Too many attempts. Wait a moment, then try again.**, and **Try again**. No **Pay** and no invoice QR. The lines of the payment methods and the scan hint stay.

![21.gifts pay link shop invoice limited](images/pl-shop-invoice-limited.png)

### Variant: shop-too-late

An open till whose shop payment ends in less than 30 seconds, before the page had an invoice: the api starts nothing new any more, with any method. The shop sticker, time left, the sat amount and the current spot (the till stored no figure), **Waiting for payment…**, and **Not enough time is left for this payment. A new one is needed.** No **Try again**, no **Pay**, no invoice QR, no lines of the payment methods, and no scan hint. The page keeps following the payment.

![21.gifts pay link shop too late](images/pl-shop-too-late.png)

### Variant: shop-invoice-loading

An open till whose pay link carries a shop payment, while the callback's Lightning detail has not answered yet. The shop sticker, time left, the sat amount with the current spot under it (the till stored no fiat figure), **Waiting for payment…**, and a disabled **Pay**. No invoice QR and no error. Under **Pay**, the lines of the payment methods and the scan hint. Once the detail answers, the invoice QR shows on a desktop and **Pay** is enabled; a failed detail shows **shop-invoice-failed**.

![21.gifts pay link shop invoice loading](images/pl-shop-invoice-loading.png)

### Variant: shop-checking

An open till whose payment the api has not confirmed as open: it still compares the state with its sources, or the connection broke. The shop sticker, time left, the sat amount and the current spot (the till stored no figure), **Checking the payment…**, and a disabled **Pay**. No invoice QR, no lines of the payment methods, and no scan hint, because the payment can already be on its way with another method. Once the api tells that the payment is open, **shop** shows; any other state shows as told.

![21.gifts pay link shop checking](images/pl-shop-checking.png)

### Variant: shop-awaiting

**Continue** opened a shop payment, but its pay link could not be read. The shop sticker, time left, the sat amount typed in bitcoin and without fiat, **Waiting for payment…**, **Could not create the invoice.**, and **Try again**, which reads the pay link once. No **Pay**, no invoice QR, no stablecoin lines, and no amount field. The page follows the payment's status and never opens the payment again.

![21.gifts pay link shop awaiting](images/pl-shop-awaiting.png)

### Variant: shop-window-passed

A shop payment whose window has passed while it is still waiting. The shop sticker, the sat amount typed in bitcoin and without fiat, and **Waiting for payment…**. No time left, no invoice QR, no **Pay**, no lines of the payment methods, and no scan hint: the invoice and the quote ended with the window. The page keeps following the payment, because a transfer made in time can still move it.

![21.gifts pay link shop window passed](images/pl-shop-window-passed.png)

### Variant: shop-typed-fiat

**Continue** opened a shop payment for an amount the payer typed in fiat (for example 12.50 USD). The shop sticker, time left, the sat amount, and under it the fiat amount exactly as the payer typed it (**$12.50**: every typed digit, padded to two decimals, never rounded and never derived from the sats or the spot), **Waiting for payment…**, the Bitcoin invoice QR on a desktop, and **Pay**. Under **Pay**, the lines of the payment methods and the scan hint. No amount field. Only this typed figure is the fiat on this frame. An amount typed in bitcoin on a shop payment shows no fiat line. The minted fallback still shows the current spot beside the bitcoin. A till's payment shows the figure stored on the charge, or the current spot when none was stored.

![21.gifts pay link shop typed fiat](images/pl-shop-typed-fiat.png)

### Variant: on-its-way

The shop payment's transfer was accepted. The shop sticker, the sat amount with the current spot under it (the till stored no fiat figure, see **Shop payment**), and **On its way**. No time left, no invoice QR, no **Pay**, and no stablecoin lines.

![21.gifts pay link on its way](images/pl-on-its-way.png)

### Variant: on-its-way-checking

The same accepted payment while the api still compares that state with its sources, as after a reload, or after the connection broke. The shop sticker, the sat amount and the current spot (the till stored no figure), **On its way**, and under it **Checking the payment…**. No time left, no invoice QR, and no **Pay**. An ended payment shows the same second line under **Ended**. Once the state is compared, the line goes away, or the new state shows.

![21.gifts pay link on its way checking](images/pl-on-its-way-checking.png)

### Variant: paid

The shop payment is paid. The shop sticker, the sat amount with the current spot under it (the till stored no fiat figure, see **Shop payment**), and **Paid ✓**. No time left, no invoice QR, no **Pay**, and no stablecoin lines.

![21.gifts pay link paid](images/pl-paid.png)

### Variant: ended

The shop payment ended before it was paid, and its final status is not known yet. The shop sticker, the sat amount with the current spot under it (the till stored no fiat figure, see **Shop payment**), and **Ended**. No time left, no invoice QR, no **Pay**, and no stablecoin lines. Once the status is final, the page leaves this view for the amount form (or, for a till still in its window, reads its pay link again).

![21.gifts pay link ended](images/pl-ended.png)

### Variant: start-failed

**Continue** could not open the shop payment, also on the repeat: the first call got no clear answer (a timeout, a failed request, a 5xx other than 503 `stablecoin_unavailable`, a 200 without a payment id, or a 409 whose body cannot be read), and the repeat got none either or was refused. The form stays with the amount, and **This payment could not be started. Try again.** is shown under it. Nothing was minted, because the unclear call may have opened a payment. **Continue** tries again, with the amount in the field, under the same rule until a call returns a payment.

![21.gifts pay link start failed](images/pl-start-failed.png)

### Variant: replaced

**Continue** opened a shop payment, and then the api told that another one took its place, that it knows no such payment, or other sats for it. The form stays with the amount, and **Another payer entered an amount first. Enter yours again.** is shown under it. A pay link that names another payment or none does not show this: the opened payment can also have been paid from the sticker, so the page follows it until the api tells which it was.

![21.gifts pay link replaced](images/pl-replaced.png)

## Screen: /setup/name

- **URL:** `/setup/name` — when `account.setup === 'name'`.
- **What the user sees:** Chrome is the page-frame header (one top-left arrow that returns to the previous in-app view, or `/welcome` when this tab has none, a non-link wordmark, and Menu inside the rounded sheet). Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Your name**, name form with **Continue** and labeled **Skip**. No address form.
- **Actions:** Enter a name and **Continue**, or **Skip** (`POST /me/setup/skip`); open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**. After save or skip, the visitor is sent to the next `account.setup` path (usually `/setup/username`).
- **Calls:** `AppShell`, `ProfileChromeLeft`, `Wordmark`, `NameSetup`, `NameForm`, `SignedInChrome`, `OnboardingGate`, `skipSetup`.

### Variant: default

Signed in, no name yet. **Your name** and the name field at the top, **Continue** and labeled **Skip** pinned at the bottom of the screen. One **Menu** top-right (see **Signed-in header**); open the Menu for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**.
![21.gifts name setup](images/setup-name.png)

### Variant: empty

Blur or Continue on an empty name shows **Enter your name** (`name.errorEmpty`). **Continue** stays disabled until the draft changes. **Skip** stays available.

![21.gifts name setup empty](images/setup-name-empty.png)

### Variant: long

A name longer than 80 characters after trim shows **Name must be 1–80 characters.** (`name.errorLength`). **Continue** stays disabled until the draft changes. **Skip** stays available.

![21.gifts name setup long](images/setup-name-long.png)

### Variant: controls

A name that includes a control character shows **Name cannot include control characters.** (`name.errorControls`). **Continue** stays disabled until the draft changes. **Skip** stays available.

![21.gifts name setup controls](images/setup-name-controls.png)

### Variant: request

When POST /me/name answers 500, the form shows **Could not save your name** (`name.errorRequest`). **Continue** stays available. **Skip** stays available.

![21.gifts name setup request](images/setup-name-request.png)

## Screen: /setup/username

- **URL:** `/setup/username` — after the display name (`account.setup === 'username'`). Cannot skip.
- **What the user sees:** Chrome is the page-frame header (one top-left arrow that returns to the previous in-app view, or `/welcome` when this tab has none, a non-link wordmark, and Menu inside the rounded sheet). Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Your 21.gifts name**, hint that Bitcoin is sent to `you@21.gifts` and goes straight into the member's own wallet in this app, username field, **Continue**. No Skip.
- **Actions:** Enter a LUD-16 handle and **Continue** (`POST /me/username`). Once the account's in-app wallet is verified the username is fixed: field and **Continue** are disabled with a line that says why. Taken or invalid handles stay on this screen. After save, the visitor is sent to the next `account.setup` path (usually `/setup/rules`). There is no address step: background wallet setup registers the member's in-app wallet.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `Wordmark`, `UsernameSetup`, `UsernameForm`, `SignedInChrome`, `OnboardingGate`, `setUsername`.

### Variant: default

Signed in with a display name (or a skipped name) and no username. **Your 21.gifts name**, the username field, and **Continue**. One **Menu** top-right.
![21.gifts username setup](images/setup-username.png)

### Variant: username-frozen

Account whose in-app wallet is verified (`sparkWalletVerified`). The hint under the heading is left out, the field shows the current username and is disabled, **Continue** is disabled, and one line reads **Your username can no longer be changed because your wallet address uses it.**

![21.gifts username frozen](images/setup-username-frozen.png)

### Variant: invalid

Entering **!** shows **Use 1–32 characters: a–z, 0–9, hyphen, underscore, or dot, starting with a letter or digit** under the field, and **Continue** stays disabled.

![21.gifts username invalid](images/setup-username-invalid.png)

### Variant: empty

Blur or Continue on an empty username shows **Enter a username** (`setup.usernameEmpty`). **Continue** stays disabled until the draft changes.

![21.gifts username setup empty](images/setup-username-empty.png)

### Variant: taken

When POST /me/username answers 409 Username is already in use, the form shows **That username is already taken** (`setup.usernameTaken`). **Continue** stays disabled until the draft changes. Restoring that value does not lock again.

![21.gifts username setup taken](images/setup-username-taken.png)

### Variant: request

When POST /me/username answers 500, the form shows **Could not save your username** (`setup.usernameRequest`). **Continue** stays available.

![21.gifts username setup request](images/setup-username-request.png)

## Screen: /setup/rules

- **URL:** `/setup/rules` — when living-room rules are not yet agreed (`account.setup === 'rules'`). Name and username may already be done; username cannot be skipped; rules cannot be skipped.
- **What the user sees:** Chrome is the page-frame header (wordmark is a non-link span, plus Menu). Chapter 0 shows one arrow that returns to the previous in-app view in this tab, or `/welcome` when this tab has none. Later chapters replace it with the previous-chapter arrow. One arrow. Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Living room rules**, prompt to read this chapter, progress (`1 of 9` on the first chapter), one rules chapter at a time (lead first) without the public Contact link, and a full-width **Continue** button. The last chapter shows **I agree to these rules** instead of **Continue**, and above it the line **By continuing you accept the Terms of Use.** whose **Terms of Use** links to `/terms`. There is no checkbox and no extra step.
- **Actions:** Read the current chapter and **Continue** to advance. Chapter 0's arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. Later chapters use that same arrow for the previous chapter. One arrow. The wordmark is not that control. Changing chapter (Continue or Back) scrolls the fill inner scroller back to the top. The last **I agree to these rules** POSTs agreement, then the visitor is sent to `/welcome`. On the last chapter **Terms of Use** opens `/terms` client-side; its arrow returns here and reopens that last chapter (a reload starts at the first chapter again). Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**.
- **Calls:** `AppShell`, `Wordmark`, `RulesSetup`, `RulesDocument`, `SignedInChrome`, `OnboardingGate`, `agreeToRules` (`POST /me/rules-agreement`) on the last chapter only.

### Variant: default

Signed in with a name and username and `rulesAgreedAt` still null. First chapter (lead paragraph plus the accent-bordered **The test** callout) and **Continue** visible.

![21.gifts rules setup](images/setup-rules.png)

### Variant: law1

After one Continue: rule card with kicker **Rule 1**, heading **Only free donations**, body, and **The test** callout. Icon-only back is visible.

![21.gifts rules setup law 1](images/setup-rules-law1.png)

### Variant: law2

Rule card **Rule 2** / **Donors come first** with body and **The test** callout.

![21.gifts rules setup law 2](images/setup-rules-law2.png)

### Variant: law3

Rule card **Rule 3** / **Contact stays in the app** with body (no test callout).

![21.gifts rules setup law 3](images/setup-rules-law3.png)

### Variant: wanted

Heading **Welcome**, muted lead, and the welcome list (app-fg check glyphs, not accent).

![21.gifts rules setup wanted](images/setup-rules-wanted.png)

### Variant: allowed

Heading **Allowed**, muted lead, and the allowed list (muted check glyphs).

![21.gifts rules setup allowed](images/setup-rules-allowed.png)

### Variant: ratherNot

Heading **Better not**, muted lead, and the better-not list (minus glyphs).

![21.gifts rules setup rather not](images/setup-rules-rather-not.png)

### Variant: forbidden

Heading **Forbidden**, muted lead, and the three forbidden groups (red cross glyphs).

![21.gifts rules setup forbidden](images/setup-rules-forbidden.png)

### Variant: house

Last chapter: muted **Our house** block (body plus emphasised closing paragraph), the line **By continuing you accept the Terms of Use.** with **Terms of Use** linked to `/terms`, and **I agree to these rules**. That click POSTs agreement.

![21.gifts rules setup house](images/setup-rules-house.png)

### Variant: error

Last-chapter POST failed. Alert **Could not save your agreement**. The Terms of Use line stays above the button.

![21.gifts rules setup error](images/setup-rules-error.png)

### Variant: busy

Last-chapter POST in flight. Agree disabled with a spinner; **Our house** still visible.

![21.gifts rules setup busy](images/setup-rules-busy.png)

## Screen: /welcome

- **URL:** `/welcome` — when `account.setup` is null (name may be saved or skipped; username is required; living-room rules agreement is required). New passkey accounts reach this after name, username, rules. Their sign-up prompt already placed the recovery phrase in tab memory, so wallet setup can finish in the background during onboarding or here; the phrase itself is never shown on that path, `/welcome` — when `account.setup` is null (name and address may be saved or skipped; username is required; living-room rules agreement is required). New passkey accounts reach this after name, address, rules. The phrase is not on that path.
- **What the user sees — loans:** Directly under the welcome heading, a signed-in member with a loan still collecting or being repaid sees the loan card. It is absent when there is no such loan. The card says **Your loan** or **Your loans (N)**, then **Not fully funded yet.**, **Fully funded.**, or **X of N fully funded.** A single loan shows only its `ForumGoalBar`, with that loan's defined currency and frozen figures. Several loans show, for each loan, its non-linked truncated text in muted small type above its own `ForumGoalBar`, with the same per-loan props as the single path; there is no combined goal bar. A funded loan then shows one of: **Due today** with the stored fiat figures together with the payable bitcoin when every payable loan was defined in fiat, each currency summed and joined in first-seen order (for example **₱30.00 + $3.00 · ₿1'000**), otherwise **₿X** with the current spot beside it (bitcoin alone only while that spot is not loaded) and **Send**; **You're N days behind** with that same amount and a danger outline; **Nothing due today** with a success outline, **Next: tomorrow, ₿X** with the stored next amounts per currency (joined with `+` in first-seen order when the same day has more than one fiat currency) when every same-day loan carries one, otherwise bitcoin with the current spot (bitcoin alone only while the spot is not loaded), and a right arrow to `/loans/repay`; or **No repayments on Sundays**. Other payable states keep the neutral outline. **Show loan** / **Show loans** is closed by default; opened, it lists each loan's text and funding percentage as a link to that post. Shares waiting for a lender's wallet are a muted line **{amount} is waiting for a lender to set up their wallet** and never part of the amount to send; when nothing else is due, the row says **Nothing to send now**. A member who is owed repayments but cannot receive them yet sees a second neutral card after it: **N repayments are waiting for you — open your wallet to receive them**, their sum when the api priced it, and **Open your wallet** to `/wallet`. The signed-in **Menu** account header (see **Signed-in header**) adds its repayment row under its first row (photo, name, `@username`, and balance) only while an amount is payable.
- **What the user sees:** Chrome is the page-frame header. Once per member (`walletIntroSeen: false` on the account; missing on an older api counts as seen), as soon as the wallet is no longer opening and no other dialog, the Menu, a wallet view, or the writer is open, and **Receive** / **Send** are not folded away for a focused field, a tour explains that the app is now the wallet: it highlights the header balance, **Receive**, **Send**, and **Menu** in place, one after the other (a step whose element is not there is left out; with a failed wallet there is no header balance, so the tour runs **Receive**, **Send**, **Menu**, 1 of 3), with **Skip** and **Next** / **Got it**; either end saves that it was seen, on every device. The forum home shows no top-left arrow, whatever this tab's view history holds; only the wordmark sits top-left. An ask step uses that same slot. The Menu's **Home** clears this tab's in-app view history and opens `/welcome` client-side (the open wallet stays open), so the first screen opened from here has an arrow back to `/welcome`, as on a fresh tab. The browser's own back button is not affected. The wordmark is not that control. Menu sits inside the rounded sheet. Content scrolls inside the frame. A signed-in member has no composer on the page: a round **+** (**Write a post**, 56 px, primary colours, a shadow) floats at the bottom right of the frame, 24 px from the edge and 23 px above **Receive** / **Send** (near the frame's bottom edge without them). Tapping it opens the writer right under the header row, from the header row's bottom edge to the frame's (frame background, rounded bottom corners), with the text field focused so the keyboard comes up within the tap: a centred title **Send a post** (or **Ask for money** while Ask is chosen), the **Send a post** / **Ask for money** pill, then the composer as before (camera, photo, place, then text field and send; the Ask wizard on **Ask for money**; errors; the posting fee opens the pay sheet over it). It covers the feed and **Receive** / **Send**, scrolls inside itself when taller, and moves with the frame when the keyboard shifts the page. The top-left arrow closes it (after stepping back through any Ask step inside); there is no close or cancel button. A successful post closes it by itself and the post appears on the feed; the feed then shows its top with the new note (a posting fee that completes after the writer was closed changes neither the scroll nor the focus). Closed with the arrow, an unsent draft stays for the next opening and the feed comes back where it was. **Receive** and **Send** follow the scroll: about 80 px of scrolling down slims them from 56 px to 36 px (slightly smaller text, smaller icons, less padding), about 80 px up brings them back, with no animation while the finger moves; when the scroll stops half way they glide (320 ms) to the nearer size, and within 24 px of the top they are always full. The **+** moves with them. With reduced motion they settle without the glide. The same buttons on `/wallet` behave the same way. Only while a text field in the page has the focus (a reaction or reply text, an amount, a mention box) do the **+** fade out and **Receive** / **Send** fold away (about 280 ms, the same easing as their glide; at once with reduced motion), so the form being filled keeps the whole height above the keyboard and the **+** never lies over its send button. An open reaction form or gift amount box whose field does not have the focus leaves both in place. The page only grows downwards while they fold, so nothing under the finger moves. Once the focus has left the field, both come back, and **Receive** / **Send** follow the scroll again; when a mouse click on a control of the form takes the focus away, they come back only after that click, so it reaches the control and not the **+**. `/wallet` and every other page keep their buttons as they are. The signed-in page ends with 80 px of empty room under the last note, so at the end of the feed its controls scroll clear of the **+**. Open **Menu** (see **Signed-in header**) for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**, then a quiet **Version {version}** line (`app.version`). Gift icon with an integrated Bitcoin symbol, **Welcome, {name}** when the account has a name, or **Welcome** with no session and no empty "Welcome, ". Wallet setup may still be finishing in the background for a new account, but it never covers this non-money screen and no failure note appears here. A signed-out visit (no stored session) keeps the wordmark, shows **Log in**, and does not show the member menu. A held-back stored session is not a guest: the login card replaces the feed, and the top right shows neither **Log in** nor the member menu (variant held-session). Each note still shows its bitcoin amount. The active list loads without Authorization. Another forum mode, or a later page that returns 401, opens `/login`. No composer, reaction form, pay, or delete while signed out. **Show reactions** still loads public replies. A resolved `@username` opens that member only when a session exists; without a session the mark stays text. An author name with a non-empty `accountId` is the profile button even without a session. dismissible living-room laws hint box with an X when not yet dismissed on the account (two laws plus links to **Living room rules** `/rules` and **Contact** `/contact`; after dismiss the box is gone and the flag persists on the account), then a `ForumModeSelect` dropdown (**Active** / **No gifts yet** / **All** / **Most popular**), default **Active**, not a four-way SegmentedControl and not a two-column grid. First paint is one page of 20 notes for the selected mode; further cursor pages prefetch near the end of the visible list. Page-one polling does not replace older loaded pages. **No gifts yet** shows a count chip on the closed control for loaded zero-sat notes created after the last time that filter was opened; omitted when the count is 0 or the filter is selected. Default is **Active** (paid notes (`sats` > 0) plus unpaid moderator notes; a top-level ask with `goalSats` > 0 and zero sats is not included, newest-first feed: newest at the top). **All** shows every note newest-first. **Most popular** ranks paid notes by sats (highest first). Below the selector: clickable author name when `accountId` is set (opens `/members/:id`), including without a session; without `accountId` the name stays text, optional Founder / Moderator / Fond / Software Developer / Initiator / Director / Verified pill when the api role is one of those seven (`basis` has no pill), a `#Shop` link to `/shops` on top-level shop notes (raw `#21GiftsShop` hidden); a moderator also sees **Edit shop note** on each of those notes and can open the same five steps as on `/shops`, timestamp, the public still is `forumPhotoSrc` (`/messages/{id}/photo.jpg`, extra stills `/photo/{n}.jpg`; a blob or data URL wins for a composer preview; a deleted note does not use the public URL) then caption text below the photo, a link to `/shops?pin=<id>#map` (the label, or coordinates when the label is null) on a top-level note that has a place, optional inline `<video>` playback for notes with video (player follows the clip aspect — portrait stays portrait; the player has its own fullscreen button, including a narrow portrait clip); note and reply bodies longer than 560 characters (twice the 280-character preview) show a 280-character collapsed preview, an ellipsis, and inline **Show more** (`forum.showMore`), expanding in place with no Show less, while permalink `/messages/[id]` stays full text. Cards also show ₿ amount always, plus optional preferred-fiat `·` from the amount stored when the payment was made (a stored string as-is; a null or missing field shows the current spot, and stays off the line only when that spot is not loaded) (no FiatPicker), replyCount text, React (`forum.react`, lucide Reply) on every top-level note, copy-link control (**Copy link to this note** → origin `/l/<8 hex>` (first group of that note id); nested replies get their own copy control, **Copy link to this reply** → origin `/l/<8 hex>` (first group of that reply id)), and expand/collapse on the card body (**Show reactions** / **Hide reactions**; the footer ₿ amount and the reaction-count text also expand; React expands a collapsed card and does not collapse an expanded one; Gift on a payable reply / role / copy / delete / Translate / Heart do not; the card body remains the unique **Show reactions** / **Hide reactions** name). Expanded cards show the replies list (Gift on a payable reply, copy, and moderator trash are also on nested replies) plus an in-card reply composer (**Write a reaction** and an **Amount** field with the ₿ / fiat switch and the other unit under it; the last choice is `account.amountUnit`; empty reply text and an empty amount invoices 21 sats (pay-sheet default) (except toward an author who cannot receive yet: then it shows `forum.errorEmpty` and invoices nothing); a reply with text and an empty amount is unpaid for a verified member and for every role on their own note (that form has no **Amount** field, an empty reaction there shows `forum.errorEmpty` instead of paying, and the member's own payable reactions show no Gift: a wallet cannot pay itself), otherwise 1 sat to 21.gifts on the composer slot (`payHost: composer`); extra gifts stay on the card (`payHost: card`); an amount of 0 is billed as 1 sat); reply authors show the same Founder / Moderator / Fond / Software Developer / Initiator / Director / Verified pills (`basis` has none). Pay control / Send Bitcoin only on a payable reply (open **Show reactions**, then Gift on that reply — never on the post) (a reply whose author cannot receive yet shows it disabled with **Can't receive yet**); composer in the writer (opened with **+**): **Send a post** / **Ask for money** pill, then a row of Post-path **Take a photo** (Camera, `camera.takePhoto`; on a phone it opens the camera, photos only), **Add a photo or video** (ImagePlus), and **Add a place** (MapPin), and under that row the textarea with **Post** (Send icon) to its right (Ask path is `ForumAskWizard`), optional photo draft preview with **Remove photo** (X icon), and optional video draft preview with **Remove video** (X icon) — icon-only action controls, catalog `aria-label`s, no visible button text. In the writer the Post composer has the same two rows on a touch device (phone or tablet) as elsewhere: the photo icon row with **Take a photo**, **Add a photo or video** and **Add a place**, and below it the text field with **Post** on its right. Top-level notes with `goalSats` show `ForumGoalBar`: **Ask**, then the defined fiat amount only when the ask was defined in fiat, then `formatBitcoin(goalSats)`, then the visitor's default fiat unless the ask was defined in that same fiat. That visitor figure is the stored snapshot when the string is present. A posted ask with no stored snapshot shows the current spot beside bitcoin, and bitcoin alone only when that spot is not loaded. The unsent wizard preview uses that same spot. A legacy ask shows the current spot when it stored no snapshot, and bitcoin alone only when that spot is not loaded. Then orange 0–100, green overflow, uncapped percent. A missing name, username, or rules agreement opens `RequirementsOverlay` (no Skip) before a post or reply retries; when the api lists `lightning-address` (the member cannot receive yet), or answers a gift, paid reply, posting fee with `code` `wallet_required`, the same dialog explains that gifts and posts need the member's own 21.gifts wallet. No always-visible refresh control; there is no visible refresh chrome — while refreshing or pull-armed only a visually hidden (`sr-only`) `role="status"` (`forum.refreshing`) is mounted, and idle markup has no status node. When the visitor is scrolled down and a silent refresh found new ids, a labeled **New posts** pill appears over the feed; it is absent from idle screenshots. When an unread `moderator_appointed` notification exists, a labeled **You are a moderator** pill uses the same chrome (sticky under the frame header); if both pills show, appointment stays at `top-2` and **New posts** moves to `top-14`. Clicking the appointment pill marks that row read and stays on `/welcome`; it is omitted when the flag is falsy and absent from idle screenshots. While the tab is visible the list also silent-refetches every 30 seconds (`FORUM_LIST_POLL_MS`); hidden tabs do not poll. Clicking a role pill toggles a short explanation under that card header. Paying a payable reply asks for the amount in the reply card; **Continue** opens the pay sheet, a bottom sheet over the dimmed page (centred on a wide frame): the title **Send to {name}** (**Lend to {name}** on a loan that still collects, **Pay to post** for the posting fee) with Close (`X`) at its right, not Back, the amount large with its fiat under it, and the in-app wallet pay slot. The amount box, the reaction form, or the writer stays behind it, disabled. Close, a tap on the dimmed page, and Escape cancel at once; when the payment goes out the sheet shows a green check, **Sent to {name}** (**Lent to {name}**, **Paid and posted**) and the amount for 1.4 s, then slides away. No invoice QR and no button to another wallet app, on any device. No name or address form. No guest donate CTA. Signed-in chrome shows `IntroduceYourselfOverlay` on this screen, and on no other, when `setup` is null and `hasPosted` is false. For a grant member (admitted, or on today's trial) whose account has no Social Recovery yet (`socialRecoverySetUp` false), the same chrome shows `SocialRecoveryPromptOverlay` here, and on no other screen, once **Introduce yourself** is not shown: **Social Recovery for your grant**, **Set up Social Recovery. From 1 January 2027, grant payouts require it. Choose two people who can help you restore your account if you lose your passkey.**, an icon-only Close, and **Secure my account**. **Translate** (Languages icon) sits in the footer icon row with react / copy; **Show original** / **Show translation** stay the same Languages icon, with no visible text. Offered when the note language differs from the UI locale. Heart (lucide Heart; `forum.heartAmount` “Send ₿21” with a loaded account, otherwise `forum.heart` “Send ₿1”) is icon-only in that same footer row after Translate and before React or Gift; it shows on a note or reply that is not deleted, not the viewer's own, and whose author can receive (`payable`), including a signed-out card, and never on the external author profile; when the author cannot receive yet (`authorCanReceive: false`) the heart and its count show disabled with **Can't receive yet** before them; a signed-out or read-only tap does nothing; a payable tap vibrates and shows the filled heart and **+1** at once, before any request, for 700 ms. The pay sheet pays from the member's in-app wallet only (the `sparkInvoice` when the api issued one, otherwise the payment request, which is also paid when the wallet refuses the Spark invoice). The wallet is open whenever the member is signed in; otherwise the central gate shows the login card in place of this screen. While the wallet connects, prepares amount and fee, or finishes one-time setup in the background, the slot shows **Checking your wallet…**. A prepared payment shows one full-width button, **Send {amount}** (the amount with its fiat; **Lend {amount}** on a loan that still collects); the posting fee of a new post or reply instead says **Pay {amount} and post**, here, on the signed-in public note, and on a member profile. Only a quoted fee above ₿0 adds a **Fee {amount}** row with the default fiat above that button. Every payment waits for that explicit tap, including a zero-fee payment. After paying it says **Paying from your wallet…** and the existing long-poll closes the sheet on confirmation, with no waiting line. A send that fails or times out is not retried: the sheet keeps waiting for 60 seconds, then shows a neutral not-confirmed-yet sentence; a sheet still open 60 seconds after a successful send shows the same sentence. Too little balance shows an alert, then **Still missing: {amount}** in ₿ and fiat (absent only while the balance is unknown), then a full-width **Add Bitcoin**, with no address and no QR in the sheet; it closes the sheet and opens Receive over the forum. While this shows, the slot reads the synced balance every 4 s; once the balance covers the amount and known fee, it prepares again and stops at the same button (with the fee row only when the quoted fee is above ₿0), never paying without that tap. The author's own credit shows **Pay early or end collecting** while it is open below goal, otherwise **Repay your loan**; both open `/loans/repay`; the same wallet-pay behaviour applies to the posting fee in the composer. Without a configured wallet, or for an account that cannot hold one, the sheet says **Your 21.gifts wallet is not available here, so this cannot be paid.**; a failed connection or prepare shows **Your wallet could not prepare this payment. Please try again.** with **Try again**. If background setup exhausts its retries, this money surface instead shows the alert **Your wallet could not be set up yet.** with a secondary **Try again** button; it never appears elsewhere on the forum. Chrome is the page-frame header. The top-left arrow is omitted only when this tab has no earlier in-app view; otherwise it returns to that view. An ask step uses that same slot. The wordmark is not that control. Menu sits inside the rounded sheet. Content scrolls inside the frame. Open **Menu** for **Home**, **Shops**, **Point of sale**, Profile, **Grants**, **Wallet**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**, then a quiet **Version {version}** line (`app.version`). Gift icon with an integrated Bitcoin symbol, **Welcome, {name}** when the account has a name, or **Welcome** with no session and no empty "Welcome, ". A signed-out visit keeps the wordmark, shows **Log in**, and does not show the member menu. Each note still shows its bitcoin amount. The active list loads without Authorization. Another forum mode, or a later page that returns 401, opens `/login`. No composer, reaction form, pay, or delete while signed out. **Show reactions** still loads public replies. A resolved `@username` opens that member only when a session exists; without a session the mark stays text. An author name with a non-empty `accountId` is the profile button even without a session. dismissible living-room laws hint box with an X when not yet dismissed on the account (two laws plus links to **Living room rules** `/rules` and **Contact** `/contact`; after dismiss the box is gone and the flag persists on the account), then a `ForumModeSelect` dropdown (**Active** / **No gifts yet** / **All** / **Most popular**), default **Active**, not a four-way SegmentedControl and not a two-column grid. First paint is one page of 20 notes for the selected mode; further cursor pages prefetch near the end of the visible list. Page-one polling does not replace older loaded pages. **No gifts yet** shows a count chip on the closed control for loaded zero-sat notes created after the last time that filter was opened; omitted when the count is 0 or the filter is selected. Default is **Active** (paid notes (`sats` > 0) plus unpaid moderator notes; a top-level ask with `goalSats` > 0 and zero sats is not included, newest-first feed: newest at the top). **All** shows every note newest-first. **Most popular** ranks paid notes by sats (highest first). Below the selector: clickable author name when `accountId` is set (opens `/members/:id`), including without a session; without `accountId` the name stays text, optional Founder / Moderator / Fond / Software Developer / Initiator / Director / Verified pill when the api role is one of those seven (`basis` has no pill), a `#Shop` link to `/shops` on top-level shop notes (raw `#21GiftsShop` hidden); a moderator also sees **Edit shop note** on each of those notes and can open the same five steps as on `/shops`, timestamp, optional inline photo then caption text below the photo, a link to `/map?pin=<id>` (the name and address line from `formatPlacePinText`, or coordinates when there is neither) on a top-level note that has a place, optional inline `<video>` playback for notes with video (player follows the clip aspect — portrait stays portrait; the player has its own fullscreen button, including a narrow portrait clip); note and reply bodies longer than 560 characters (twice the 280-character preview) show a 280-character collapsed preview, an ellipsis, and inline **Show more** (`forum.showMore`), expanding in place with no Show less, while permalink `/messages/[id]` stays full text. Cards also show ₿ amount always, plus optional preferred-fiat `·` from the amount stored when the payment was made (a stored string as-is; a null or missing field uses the gift-day rate) (no FiatPicker), replyCount text, React (`forum.react`, lucide Reply) on every top-level note, copy-link control (**Copy link to this note** → origin `/l/<8 hex>` (first group of that note id); nested replies get their own copy control, **Copy link to this reply** → origin `/l/<8 hex>` (first group of that reply id)), and expand/collapse on the card body (**Show reactions** / **Hide reactions**; the footer ₿ amount and the reaction-count text also expand; React expands a collapsed card and does not collapse an expanded one; Gift on a payable reply / role / copy / delete / Translate do not; the card body remains the unique **Show reactions** / **Hide reactions** name). Expanded cards show the replies list (Gift on a payable reply, copy, and moderator trash are also on nested replies) plus an in-card reply composer (**Write a reaction** and an **Amount** field with the ₿ / fiat switch and the other unit under it; the last choice is `account.amountUnit`; empty reply text and an empty amount invoices 21 sats (pay-sheet default); a reply with text and an empty amount is unpaid for a verified member, otherwise 1 sat to 21.gifts on the composer slot (`payHost: composer`); extra gifts stay on the card (`payHost: card`); an amount of 0 is billed as 1 sat); reply authors show the same Founder / Moderator / Fond / Software Developer / Initiator / Director / Verified pills (`basis` has none). Pay control / Send Bitcoin only on a payable reply (open **Show reactions**, then Gift on that reply — never on the post); composer under the filters: **Send a post** / **Ask for money** pill, then Post-path **Add a photo or video** (ImagePlus) and **Add a place** (MapPin) left of the textarea, **Post** (Send icon) to the right (Ask path is `ForumAskWizard`), optional photo draft preview with **Remove photo** (X icon), and optional video draft preview with **Remove video** (X icon) — icon-only action controls, catalog `aria-label`s, no visible button text. Top-level notes with `goalSats` show `ForumGoalBar`: **Ask**, then the defined fiat amount only when the ask was defined in fiat, then `formatBitcoin(goalSats)`, then the visitor's default fiat unless the ask was defined in that same fiat. That visitor figure is the stored snapshot when the string is present, otherwise the gift-day rate. A legacy ask is bitcoin plus that same visitor figure. Then orange 0–100, green overflow, uncapped percent. A missing name, username, Lightning Address, or rules agreement opens `RequirementsOverlay` (no Skip) before a post or reply retries. No always-visible refresh control; there is no visible refresh chrome — while refreshing or pull-armed only a visually hidden (`sr-only`) `role="status"` (`forum.refreshing`) is mounted, and idle markup has no status node. When the visitor is scrolled down and a silent refresh found new ids, a labeled **New posts** pill appears over the feed; it is absent from idle screenshots. When an unread `moderator_appointed` notification exists, a labeled **You are a moderator** pill uses the same chrome (sticky under the frame header); if both pills show, appointment stays at `top-2` and **New posts** moves to `top-14`. Clicking the appointment pill marks that row read and stays on `/welcome`; it is omitted when the flag is falsy and absent from idle screenshots. While the tab is visible the list also silent-refetches every 30 seconds (`FORUM_LIST_POLL_MS`); hidden tabs do not poll. Clicking a role pill toggles a short explanation under that card header. Paying a payable reply opens a sheet with a Close (`X`) control, not Back, and a labeled confirm button (**Send {amount}**, **Lend {amount}** while a loan still collects, **Pay {amount} and post** on the posting fee). The sheet never shows an invoice QR. No name or address form. No guest donate CTA. Signed-in chrome may show `IntroduceYourselfOverlay` when `setup` is null and `hasPosted` is false. **Translate** (Languages icon) sits in the footer icon row with react / copy; **Show original** / **Show translation** stay the same Languages icon, with no visible text. Offered when the note language differs from the UI locale.
- **Actions:** On the loan card, use **Send** or the right arrow to open `/loans/repay` and use **Show loan(s)** to open its linked loan list; on the lender card, use **Open your wallet** to open `/wallet`; on the author's own credit, use **Pay early or end collecting** while it is open below goal, otherwise **Repay your loan**, to open that same route. In the one-time wallet tour, **Next** / **Got it** and **Skip** (Escape skips too); dismiss the living-room laws hint (permanent), tap **+** to open the writer and close it with the top-left arrow, post a text and/or photo or video message from the writer, attach/remove a photo, a video, or a place draft, expand a note to load replies and post a reply, open an author profile at `/members/:id`, open a `#Shop` tag to `/shops`, edit a shop note when the session is a moderator, copy a note link or a reply's own link to origin `/l/<8 hex>` (first group of that note or reply id), click a role pill for its explanation, pay a payable reply in-app, switch the forum view (Active / No gifts yet / All / Most popular), pull down from the top to refresh the forum list, click **You are a moderator** to mark that appointment read and hide the pill, click **New posts** or the wordmark / Menu **Home** (already on `/welcome`) to scroll to top and apply new notes (Menu **Home** also clears the in-app view history), open Menu **Home** on any other screen to clear the in-app view history and return here, leave the forum in view for 30 seconds so a visible-tab poll can pick up new ids, return to the web app to refresh the list when it becomes visible again, complete a `RequirementsOverlay` for a missing name, username, or rules agreement (a missing wallet is explained there, not filled in), open the rules or contact pages, retry a failed load; open **Menu** (see **Signed-in header**) for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**, then a quiet **Version {version}** line (`app.version`); dismiss `IntroduceYourselfOverlay` for this mount (Close) or **Write an introduction** (dismisses, opens the writer and focuses its text field via `requestForumCompose` / `FORUM_COMPOSE_EVENT`); dismiss `SocialRecoveryPromptOverlay` for this visit (Close) or open `/settings/social-recovery` with **Secure my account**.
- **Calls:** `PageChrome`, `AppShell`, `ProfileChromeLeft`, `ForumHomeWordmark`, `WelcomeScreen`, `LoansCard`, `LenderWaitingCard`, `useMyLoans`, `summarizeLoans`, `ButtonLink`, `ForumLoader`, `ForumBoard`, `AppShellOverlay`, `WalletFooterActions`, `useAppHeight`, `ShopNoteEditControl`, `ForumModeSelect`, `ForumAskWizard`, `ForumGoalBar`, `forumGoalPercent`, `parseForumAskAmount`, `RequirementsOverlay`, `SegmentedControl`, `SignedInChrome`, `IntroduceYourselfOverlay`, `SocialRecoveryPromptOverlay`, `WalletTour`, `OnboardingGate`, `prepareForumPhoto`, `prepareForumVideo`, `forumPhotoSrc`, `fetchMessagePhoto`, `forumVideoSrc`, `fetchReplies`, `visibleForumMessages`, `hasUnseenForumPosts`, `unpaidNewCount`, `useSpotRate`, `fetchFxSpot`, `spotRateDay`, `satsToFiatAmount`, `fetchNotifications`, `markNotificationRead`, `WalletPay`, `useWalletPay`, the wallet payment primitive, `fetchGiftStats`, `latestRateDay`.
- **Defect:** The refetch every 30 seconds, the balance read every 4 s, the payment confirmation through held requests with a 2 s pause between them, and a refresh without visible progress break the [hard rule on events](../../CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based). They are not the intended design.

### Variant: default

Gift icon with an integrated Bitcoin symbol, **Welcome, Ada**, without the living-room laws hint (`forumLawsDismissed`), **Active** selected. Paid notes newest-first (Ada ₿5 then Carol ₿21); Bob's unpaid note is not visible. No composer on the page: the **+** (**Write a post**) floats at the bottom right; the writer holds **Send a post** / **Ask for money** and the composer. React (`forum.react`) on every top-level note. Posts do not show Send Bitcoin; Gift appears on a payable reply after **Show reactions** (a reply whose author cannot receive yet shows it disabled with **Can't receive yet**). Heart (`forum.heartAmount` “Send ₿21” with a loaded account, otherwise `forum.heart` “Send ₿1”) sits after Translate and before React or Gift on a note or reply that is not deleted, not the viewer's own, and whose author can receive (`payable`), including a signed-out card, and never on the external author profile; when the author cannot receive yet (`authorCanReceive: false`) the heart and its count show disabled with **Can't receive yet** before them; a signed-out or read-only tap does nothing; a payable tap vibrates and shows the filled heart and **+1** at once, before any request, for 700 ms. Founder / Moderator / Fond / Software Developer / Initiator / Director / Verified pills beside the name when the api role is one of those seven; `basis` has no pill (Carol is `verified`, Ada is `moderator`; Bob is `basis` and hidden on Active). One **Menu** top-right (see **Signed-in header**); open the Menu for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**.

![21.gifts welcome](images/welcome.png)

### Variant: loans-collecting

Under **Welcome, Ada**, a neutral **Your loan** card shows **Not fully funded yet.** and one `ForumGoalBar`: **Ask ₿30'000 · $30.00** and **60%**. The clear **Pay early or end collecting** row links to `/loans/repay`; there is no due row. **Show loan** is closed.

![21.gifts welcome collecting loan](images/welcome-loans-collecting.png)

### Variant: loans-collecting-open

The collecting card after **Show loan** is pressed. It keeps **Not fully funded yet.**, **Ask ₿30'000 · $30.00** with **60%**, and **Pay early or end collecting**, then shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **60%**; the toggle now says **Hide loan**. There is no due row.

![21.gifts welcome collecting loan open](images/welcome-loans-collecting-open.png)

### Variant: loans-collecting-sunday

The collapsed collecting-only card on Sunday. It keeps **Not fully funded yet.** and its funding bar, replaces the collecting action with **No repayments on Sundays**, and omits **Pay early or end collecting**.

![21.gifts welcome collecting loan Sunday](images/welcome-loans-collecting-sunday.png)

### Variant: loans-collecting-sunday-open

The same Sunday collecting card after **Show loan** is pressed. The linked credit-note text and **Hide loan** are visible; **No repayments on Sundays** remains and the collecting action stays absent.

![21.gifts welcome collecting loan Sunday open](images/welcome-loans-collecting-sunday-open.png)

### Variant: loans-closed-underfunded

A manually closed loan that did not reach its goal, shown on a weekday with **Show loan** closed. The neutral **Your loan** card says **Not fully funded yet.** and keeps its partial funding bar. Unlike a loan that is still collecting, it shows the ordinary **Repay your loan** entry linking to `/loans/repay`.

![21.gifts welcome closed underfunded loan](images/welcome-loans-closed-underfunded.png)

### Variant: loans-closed-underfunded-open

The same manually closed underfunded weekday card after **Show loan** is pressed. It keeps **Not fully funded yet.**, the partial funding bar, the linked credit-note text, and **Hide loan**; **Repay your loan** remains available.

![21.gifts welcome closed underfunded loan open](images/welcome-loans-closed-underfunded-open.png)

### Variant: loans-closed-underfunded-sunday

The same manually closed underfunded loan on Sunday with **Show loan** closed. It keeps **Not fully funded yet.** and its partial funding bar, while **No repayments on Sundays** replaces the ordinary **Repay your loan** entry. The Sunday box is shown for the manually closed not-funded state as well as the collecting state.

![21.gifts welcome closed underfunded loan Sunday](images/welcome-loans-closed-underfunded-sunday.png)

### Variant: loans-closed-underfunded-sunday-open

The same Sunday card after **Show loan** is pressed. **Not fully funded yet.** remains above the partial funding bar; the linked credit-note text and **Hide loan** are visible, **No repayments on Sundays** remains, and the repayment entry link stays absent.

![21.gifts welcome closed underfunded loan Sunday open](images/welcome-loans-closed-underfunded-sunday-open.png)

### Variant: loans-due

The collapsed neutral **Your loan** card says **Fully funded.**, then shows **Ask ₿30'000 · $30.00** with **100%**, **Due today**, **₿1'000 · $1.00**, and **Send**. **Show loan** remains closed.

![21.gifts welcome loan due](images/welcome-loans-due.png)

### Variant: loans-open

The due card after **Show loan** is pressed. It keeps **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, **Due today**, **₿1'000 · $1.00**, and **Send**, then shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; the toggle now says **Hide loan**.

![21.gifts welcome open loan](images/welcome-loans-open.png)

### Variant: loans-behind

The **Your loan** card says **Fully funded.**, shows **Ask ₿30'000 · $30.00** with **100%**, and has a danger outline. Its due row says **You're 2 days behind** in red, shows **₿3'000 · $3.00**, and offers **Send**; **Show loan** remains closed.

![21.gifts welcome loan behind](images/welcome-loans-behind.png)

### Variant: loans-behind-open

The behind card after **Show loan** is pressed. It keeps **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, the danger outline, **You're 2 days behind** in red, **₿3'000 · $3.00**, and **Send**, then shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; the toggle now says **Hide loan**.

![21.gifts welcome loan behind open](images/welcome-loans-behind-open.png)

### Variant: loans-nothing-due

The **Your loan** card says **Fully funded.**, shows **Ask ₿30'000 · $30.00** with **100%**, and has a success outline. Its row shows a green check with **Nothing due today**, then **Next: tomorrow, ₿1'000 · $1.00**, plus the right-arrow link to repayment details. There is no Send button; **Show loan** remains closed.

![21.gifts welcome loan nothing due](images/welcome-loans-nothing-due.png)

### Variant: loans-nothing-due-open

The nothing-due card after **Show loan** is pressed. It keeps **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, the success outline, a green check with **Nothing due today**, **Next: tomorrow, ₿1'000 · $1.00**, and the right-arrow link. There is no Send button. The list shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; the toggle now says **Hide loan**.

![21.gifts welcome loan nothing due open](images/welcome-loans-nothing-due-open.png)

### Variant: loans-waiting-all

The **Your loan** card says **Fully funded.**, shows **Ask ₿30'000 · $30.00** with **100%**, and has a neutral outline. Its row shows muted **Nothing to send now** without the check, then **Next: tomorrow, ₿1'000 · $1.00**, plus the right-arrow link to repayment details, and the muted line **₿1'000 · $1.00 is waiting for 3 lenders to set up their wallets**. There is no Send button; **Show loan** remains closed.

![21.gifts welcome loan waiting all](images/welcome-loans-waiting-all.png)

### Variant: loans-waiting-all-open

The waiting-all card after **Show loan** is pressed. It keeps **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, the neutral outline, muted **Nothing to send now** without the check, **Next: tomorrow, ₿1'000 · $1.00**, the right-arrow link, and **₿1'000 · $1.00 is waiting for 3 lenders to set up their wallets**. There is no Send button. The list shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; the toggle now says **Hide loan**.

![21.gifts welcome loan waiting all open](images/welcome-loans-waiting-all-open.png)

### Variant: loans-waiting

Diego cannot receive yet. The collapsed neutral **Your loan** card says **Fully funded.**, shows **Ask ₿30'000 · $30.00** with **100%**, **Due today**, **₿800 · $0.80**, and **Send**, and under them the muted line **₿200 · $0.20 is waiting for a lender to set up their wallet**, which is not part of the amount to send. **Show loan** remains closed.

![21.gifts welcome loan waiting](images/welcome-loans-waiting.png)

### Variant: loans-waiting-open

The same card after **Show loan** is pressed. **Due today**, **₿800 · $0.80**, **Send**, and the waiting line stay; the list shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**, and the toggle now says **Hide loan**.

![21.gifts welcome loan waiting open](images/welcome-loans-waiting-open.png)

### Variant: lender-waiting

Ada has no loan of her own but is owed repayments she cannot receive yet. Under the welcome heading, a neutral card says **3 repayments are waiting for you — open your wallet to receive them**, shows **₿1'500 · $1.50**, and offers **Open your wallet**, which opens `/wallet`. There is no loan card.

![21.gifts welcome lender waiting](images/welcome-lender-waiting.png)

### Variant: lender-waiting-unpriced

The lender card when the api could not price the waiting repayments (`sats: null`, for example a fiat share without a rate). It says **1 repayment is waiting for you — open your wallet to receive it**, shows no amount, and offers **Open your wallet**. There is no loan card.

![21.gifts welcome lender waiting unpriced](images/welcome-lender-waiting-unpriced.png)

### Variant: loans-lender-waiting

Ada repays a PHP loan and is also owed repayments she cannot receive yet. The **Your loan** card says **Fully funded.**, shows **Ask ₱300.00 · ₿12'000** with **100%**, **Due today**, **₱18.00 · ₿720**, and **Send**, and under them the muted line **₱12.00 · ₿480 is waiting for a lender to set up their wallet**: the stored fiat figure of the waiting share with its bitcoin. Below the loan card, the lender card says **2 repayments are waiting for you — open your wallet to receive them**, shows **₿900 · $0.90**, and offers **Open your wallet**.

![21.gifts welcome loan and lender waiting](images/welcome-loans-lender-waiting.png)

### Variant: loans-lender-waiting-open

The same two cards after **Show loan** is pressed. **Due today**, **₱18.00 · ₿720**, **Send**, and the waiting line **₱12.00 · ₿480 is waiting for a lender to set up their wallet** stay; the list shows the linked loan text **Small loan for school books for my daughter. Paid back daily over 10 days.** with **100%**, and the toggle now says **Hide loan**. The lender card below is unchanged.

![21.gifts welcome loan and lender waiting open](images/welcome-loans-lender-waiting-open.png)

### Variant: loans-sunday

The **Your loan** card says **Fully funded.**, shows **Ask ₿30'000 · $30.00** with **100%**, has a neutral outline, and says **No repayments on Sundays**. There is no amount or Send control; **Show loan** is closed.

![21.gifts welcome loan Sunday](images/welcome-loans-sunday.png)

### Variant: loans-sunday-open

The Sunday card after **Show loan** is pressed. It keeps **Fully funded.**, **Ask ₿30'000 · $30.00** with **100%**, the neutral outline, and **No repayments on Sundays**. There is no amount or Send control. The list shows the linked loan text **I need a small loan to buy a second-hand sewing machine for my repair stall.** with **100%**; the toggle now says **Hide loan**.

![21.gifts welcome loan Sunday open](images/welcome-loans-sunday-open.png)

### Variant: loans-due-no-rate

The collapsed funded PHP loan has a stored due amount but no satoshi price. **Due today** shows **₱30.00** without bitcoin; the icon-only **Repayment details** link replaces **Send**.

![21.gifts welcome loan due without rate](images/welcome-loans-due-no-rate.png)

### Variant: loans-due-no-rate-open

The same no-rate due card after **Show loan** is pressed. Its linked credit-note text and **Hide loan** appear while **₱30.00** and the icon-only repayment-details link remain; there is no **Send**.

![21.gifts welcome loan due without rate open](images/welcome-loans-due-no-rate-open.png)

### Variant: loans-waiting-no-rate

The collapsed funded PHP loan has a stored waiting amount but no satoshi price. **Fully funded.** is followed by the muted **Nothing to send now** without the check, then **₱12.00 is waiting for a lender to set up their wallet** without bitcoin. The icon-only **Repayment details** link is present; there is no **Send** and no next line.

![21.gifts welcome loan waiting without rate](images/welcome-loans-waiting-no-rate.png)

### Variant: loans-waiting-no-rate-open

The same no-rate waiting card after **Show loan** is pressed. Its linked credit-note text and **Hide loan** appear while **Nothing to send now** and **₱12.00 is waiting for a lender to set up their wallet** remain without bitcoin; there is no **Send**.

![21.gifts welcome loan waiting without rate open](images/welcome-loans-waiting-no-rate-open.png)

### Variant: loans-next-no-rate

The collapsed funded PHP loan has nothing due and a stored next amount but no satoshi price. **Fully funded.** is followed by the green-check **Nothing due today**, then **Next: Monday, January 12, ₱30.00** without bitcoin. The icon-only **Repayment details** link is present; there is no **Send**.

![21.gifts welcome loan next without rate](images/welcome-loans-next-no-rate.png)

### Variant: loans-next-no-rate-open

The same no-rate next card after **Show loan** is pressed. Its linked credit-note text and **Hide loan** appear while **Nothing due today** and **Next: Monday, January 12, ₱30.00** remain without bitcoin; there is no **Send**.

![21.gifts welcome loan next without rate open](images/welcome-loans-next-no-rate-open.png)

### Variant: loans-multi

The reported production case: **Your loans (2)** and **1 of 2 fully funded.**, with no combined bar. Each loan has its own muted, non-linked, truncated text above its own `ForumGoalBar`: the funded loan keeps **₱10'000.00** as its goal and receives **₱10'000.98** as its frozen collected figure; the collecting loan keeps **₱15'000.00** as its goal and receives **₱480.28** as its frozen collected figure. Neither bar nor the card shows the spot for the summed goal sats (**₱27'051.19**). The funded loan is not payable yet, so the card shows **Nothing due today**, **Next: Monday, November 16, ₱199.99 · ₿3'857**, and no Send. **Show loans** is closed.

![21.gifts welcome multiple loans](images/welcome-loans-multi.png)

### Variant: loans-multi-open

The same two PHP loans after **Show loans** is pressed. Both text plus bar rows and **Nothing due today** stay; the list links the delivery-bike and school-books texts with their funding percentages; the toggle now says **Hide loans**.

![21.gifts welcome multiple loans open](images/welcome-loans-multi-open.png)

### Variant: menu-loan-due

Open **Menu** with Loan A payable. Under its first row, the account header shows **Loan repayment due today**, **₿1'000 · $1.00**, and **Send**. Send closes the Menu and opens `/loans/repay`.

![21.gifts welcome menu loan due](images/welcome-menu-loan-due.png)

### Variant: menu-loan-behind

Open **Menu** with Loan A two days behind. The account header's repayment row says **You're behind on your loan** and shows **₿3'000 · $3.00** in the danger colour, with **Send** to `/loans/repay`.

![21.gifts welcome menu loan behind](images/welcome-menu-loan-behind.png)

### Variant: software-developer

One author row on the welcome forum. The author's role is `software_developer`. Beside the name, a clickable **Software Developer** role pill (like Moderator and Fond) whose press reveals its hint (not shown in this shot). It is the one role pill; no second Verified pill appears. The pill shows the account's api role, because the api sends `role: 'software_developer'`.

![21.gifts welcome software developer](images/welcome-software-developer.png)

### Variant: held-session

A signed-in member reloaded the page (pinned with `?visual=held-session`, Playwright builds only): the stored session is held back until the wallet is open again, so the forum home shows the login card in place of the feed, not the guest view. The card greets **Welcome back, Ada** above **Log in with your device**, with the muted line **Confirm to open your wallet** above **Log in**, the quiet text link **Recover account via Social Recovery** under it, **New to 21.gifts?**, and **Open a new account**, and no **Log out**. The top right shows neither **Log in** nor the **Menu**. One tap on **Log in**, one passkey prompt, and the member is back on `/welcome`, signed in with the wallet open. A visitor without any stored session still sees the guest forum with **Log in** top right.

![21.gifts welcome for a held-back session](images/welcome-held-session.png)

### Variant: held-session-closed

The held-back session on `/welcome` (`?visual=held-session`) after **Log in** while logins are closed: authenticate finish answered 503 `{ "code": "logins_closed" }`. `LoginBlockedNotice` replaces the login card in place of the feed: a clock and **21.gifts is updating. Please try again a little later.** (`login.closed`), nothing to press. The session stays held back, and the top right still shows neither **Log in** nor the **Menu**.

![21.gifts welcome for a held-back session, logins closed](images/welcome-held-session-closed.png)

### Variant: held-session-outdated

The held-back session on `/welcome` (`?visual=held-session`) after **Log in** from a tab that runs an older app build: authenticate begin answered 403 `{ "code": "app_outdated" }`. `LoginBlockedNotice` replaces the login card: **A new version is ready** (`login.outdated`) and **Reload** (`login.reload`), which loads the page again so the new build runs.

![21.gifts welcome for a held-back session, new version](images/welcome-held-session-outdated.png)

### Variant: held-session-recovery-pending

The held-back session on `/welcome` (`?visual=held-session`) after **Log in** with the passkey of a social recovery that is not finished yet: authenticate finish answered 409 `{ "code": "recovery_pending" }`. The card stays, greeting **Welcome back, Ada**, with **Your account recovery is not finished yet. Open “Recover account via Social Recovery” to finish it.** (`login.recoveryPending`) above **Log in** in place of **Something went wrong. Please try again.**, and the secondary **Recover account via Social Recovery** directly under **Log in**, which opens `/recover`; **New to 21.gifts?** and **Open a new account** follow. The passkey is not reported to the authenticator as unknown, the session stays held back, and the top right still shows neither **Log in** nor the **Menu**.

![21.gifts welcome for a held-back session, unfinished recovery](images/welcome-held-session-recovery-pending.png)

### Variant: held-session-passkey-missed

The held-back session on `/welcome` (`?visual=held-session`) after **Log in** when the prompt that asks only for the account's wallet passkey ended without an answer: it was dismissed, or that passkey is not on this device. The card stays, greeting **Welcome back, Ada**, with **Your wallet's passkey did not answer. If it is on another device, press Log in again to choose that device or another passkey.** (`login.heldPasskeyMissed`) above **Log in**. The next **Log in** offers every passkey, so another device, another passkey, or another account can still answer, and the quiet **Recover account via Social Recovery** link, **New to 21.gifts?**, and **Open a new account** follow. The session stays held back, and the top right still shows neither **Log in** nor the **Menu**.

![21.gifts welcome for a held-back session, wallet passkey did not answer](images/welcome-held-session-passkey-missed.png)

### Variant: wallet-buttons

Signed in with the wallet open (Playwright pin `?visual=balance-ready`, honoured only in a Playwright build): the forum home as in the default shot, plus **Receive** (left, arrow pointing in) and **Send** (right, arrow pointing out) at full size, fixed at the bottom of the screen under a soft fade, with the **+** (**Write a post**) 23 px above **Send**.

![21.gifts welcome with Receive and Send](images/welcome-wallet-buttons.png)

### Variant: wallet-buttons-slim

The same page scrolled down by more than 80 px: **Receive** and **Send** are slim (36 px tall, slightly smaller text and icons, less padding around them), and the **+** has moved down with them, still 23 px above **Send**.

![21.gifts welcome with slim Receive and Send](images/welcome-wallet-buttons-slim.png)

### Variant: reaction-form

Signed in with the wallet open (`?visual=balance-ready`) after **React** on another member's post (Carol's): the post is expanded with its reaction form (**Amount** with the ₿ / fiat switch, **Write a reaction**, and the send button), and no field has the focus yet. The **+** and **Receive** / **Send** stay in place: only a focused field moves them aside. At the end of the feed the 80 px clearance lets the form's controls scroll clear of the **+**.

![21.gifts welcome with a reaction form open and no field focused](images/welcome-reaction-form.png)

### Variant: reaction-open

Signed in with the wallet open (`?visual=balance-ready`) after **React** on another member's post (Carol's) and a tap into its text field: the post is expanded with its reaction form (**Amount** with the ₿ / fiat switch, **Write a reaction**, and the send button) and its text field has the focus. The **+** is gone and **Receive** / **Send** have folded away, so the page reaches down to the frame's bottom edge and nothing lies over the send button. Leaving the field brings both back, also while the form stays open.

![21.gifts welcome with a reaction form open](images/welcome-reaction-open.png)

### Variant: wallet-setup-pending

Signed in while the background wallet setup is still due (Playwright pin `?visual=setup-pending`): **Receive** and **Send** are both enabled at the bottom of the forum home; a step that needs the open wallet waits for it inside the view. No dialog.

![21.gifts welcome while wallet setup is pending](images/welcome-wallet-setup-pending.png)

### Variant: wallet-receive

After **Receive**: the wallet's Receive view over the forum home (label **Receive**, the address QR, **ada@21.gifts**, **Copy**, **Set an amount**), with the top-left arrow and without the feed or the bottom buttons.

![21.gifts welcome receive view](images/welcome-wallet-receive.png)

### Variant: wallet-receive-opening

The `/wallet` variant `receive-opening` over the forum home (pin `?visual=setup-pending`, then **Receive**; Playwright builds only): the same Receive view as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet receive while the wallet opens](images/welcome-wallet-receive-opening.png)

### Variant: wallet-receive-setup-failed

The `/wallet` variant `receive-setup-failed` over the forum home (pin `?visual=balance-setup-failed`, then **Receive**; Playwright builds only): the same Receive view as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet receive after the setup gave up](images/welcome-wallet-receive-setup-failed.png)

### Variant: wallet-send-camera

After **Send** (pin `?visual=send-input`, which opens the Send view on its own): the full-size camera over the forum home (a stubbed black stream in the test browser) with the viewfinder, **Point the camera at a Bitcoin QR code** over the top of the picture, and **Paste** and **Enter manually** floating over its lower part; the top-left arrow closes it.

![21.gifts welcome send camera](images/welcome-wallet-send-camera.png)

### Variant: wallet-send-camera-denied

The same Send view when the camera is blocked: **Camera access was blocked. Allow it in your browser settings, or paste the payment request.** in white on the black camera area, with **Paste** and **Enter manually** still at the bottom.

![21.gifts welcome send camera denied](images/welcome-wallet-send-camera-denied.png)

### Variant: wallet-send-manual

The Send view after **Enter manually**: the sheet over the bottom of the camera area with the Close (`X`), `bob@example.com` typed into **Payment request or address**, and **Continue**.

![21.gifts welcome send manual entry](images/welcome-wallet-send-manual.png)

### Variant: wallet-send-manual-alert

The `/wallet` variant `send-manual-alert` over the forum home: the manual-entry sheet with the input alert under the field.

![21.gifts welcome wallet send manual alert](images/welcome-wallet-send-manual-alert.png)

### Variant: wallet-send-manual-busy

The `/wallet` variant `send-manual-busy` over the forum home: the manual-entry sheet while the typed text is read.

![21.gifts welcome wallet send manual busy](images/welcome-wallet-send-manual-busy.png)

### Variant: wallet-send-paste-denied

The `/wallet` variant `send-paste-denied` in the Send view a `?visual=send-input` pin opens over the forum home: the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send paste denied](images/welcome-wallet-send-paste-denied.png)

### Variant: wallet-send-paste-empty

The `/wallet` variant `send-paste-empty` in the Send view a `?visual=send-input` pin opens over the forum home: the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send paste empty](images/welcome-wallet-send-paste-empty.png)

### Variant: wallet-send-camera-unavailable

The `/wallet` variant `send-camera-unavailable` in the Send view a `?visual=send-input` pin opens over the forum home: the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send camera unavailable](images/welcome-wallet-send-camera-unavailable.png)

### Variant: wallet-send-camera-paused

The `/wallet` variant `send-camera-paused` over the forum home: the hint sits over the black camera area with no alert, and **Paste** and **Enter manually** are bordered buttons at the bottom.

![21.gifts welcome wallet send camera paused](images/welcome-wallet-send-camera-paused.png)

### Variant: wallet-send-amount

The `/wallet` variant `send-amount` in the Send view the `?visual=send-amount` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount](images/welcome-wallet-send-amount.png)

### Variant: wallet-send-amount-fiat

The `/wallet` variant `send-amount-fiat` in the Send view the `?visual=send-amount-fiat` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount fiat](images/welcome-wallet-send-amount-fiat.png)

### Variant: wallet-send-confirm

The `/wallet` variant `send-confirm` in the Send view the `?visual=send-confirm` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm](images/welcome-wallet-send-confirm.png)

### Variant: wallet-send-sent

The `/wallet` variant `send-sent` in the Send view the `?visual=send-sent` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send sent](images/welcome-wallet-send-sent.png)

### Variant: wallet-send-unsupported

The `/wallet` variant `send-unsupported` in the Send view the `?visual=send-unsupported` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send unsupported](images/welcome-wallet-send-unsupported.png)

### Variant: wallet-send-unreadable

The `/wallet` variant `send-unreadable` in the Send view the `?visual=send-unreadable` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send unreadable](images/welcome-wallet-send-unreadable.png)

### Variant: wallet-send-input-opening

The `/wallet` variant `send-input-opening` in the Send view the `?visual=send-input-opening` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send input while the wallet opens](images/welcome-wallet-send-input-opening.png)

### Variant: wallet-send-input-wallet-error

The `/wallet` variant `send-input-wallet-error` in the Send view the `?visual=send-input-wallet-error` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send input after the wallet could not be opened](images/welcome-wallet-send-input-wallet-error.png)

### Variant: wallet-send-confirm-opening

The `/wallet` variant `send-confirm-opening` in the Send view the `?visual=send-confirm-opening` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm while the wallet opens](images/welcome-wallet-send-confirm-opening.png)

### Variant: wallet-send-confirm-wallet-error

The `/wallet` variant `send-confirm-wallet-error` in the Send view the `?visual=send-confirm-wallet-error` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm after the wallet could not be opened](images/welcome-wallet-send-confirm-wallet-error.png)

### Variant: wallet-send-invalid

The `/wallet` variant `send-invalid` in the Send view the `?visual=send-invalid` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send invalid](images/welcome-wallet-send-invalid.png)

### Variant: wallet-send-failed

The `/wallet` variant `send-failed` in the Send view the `?visual=send-failed` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send failed](images/welcome-wallet-send-failed.png)

### Variant: wallet-send-insufficient

The `/wallet` variant `send-insufficient` in the Send view the `?visual=send-insufficient` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send insufficient](images/welcome-wallet-send-insufficient.png)

### Variant: wallet-send-amount-error

The `/wallet` variant `send-amount-error` in the Send view the `?visual=send-amount-error` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount error](images/welcome-wallet-send-amount-error.png)

### Variant: wallet-send-amount-request

The `/wallet` variant `send-amount-request` in the Send view the `?visual=send-amount-request` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount request](images/welcome-wallet-send-amount-request.png)

### Variant: wallet-send-amount-no-comment

The `/wallet` variant `send-amount-no-comment` in the Send view the `?visual=send-amount-no-comment` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount no comment](images/welcome-wallet-send-amount-no-comment.png)

### Variant: wallet-send-amount-min

The `/wallet` variant `send-amount-min` in the Send view the `?visual=send-amount-min` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount min](images/welcome-wallet-send-amount-min.png)

### Variant: wallet-send-confirm-sending

The `/wallet` variant `send-confirm-sending` in the Send view the `?visual=send-confirm-sending` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm sending](images/welcome-wallet-send-confirm-sending.png)

### Variant: wallet-send-confirm-fixed

The `/wallet` variant `send-confirm-fixed` in the Send view the `?visual=send-confirm-fixed` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm fixed](images/welcome-wallet-send-confirm-fixed.png)

### Variant: wallet-send-confirm-shop

The `/wallet` variant `send-confirm-shop` in the Send view the `?visual=send-confirm-shop` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm shop](images/welcome-wallet-send-confirm-shop.png)

### Variant: wallet-send-confirm-member

The `/wallet` variant `send-confirm-member` in the Send view the `?visual=send-confirm-member` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm member](images/welcome-wallet-send-confirm-member.png)

### Variant: wallet-send-ocp-method

The `/wallet` variant `send-ocp-method` in the Send view the `?visual=send-ocp-method` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp method](images/welcome-wallet-send-ocp-method.png)

### Variant: wallet-send-ocp-method-busy

The `/wallet` variant `send-ocp-method-busy` in the Send view the `?visual=send-ocp-method-busy` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp method busy](images/welcome-wallet-send-ocp-method-busy.png)

### Variant: wallet-send-ocp-method-gone

The `/wallet` variant `send-ocp-method-gone` in the Send view the `?visual=send-ocp-method-gone` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp method gone](images/welcome-wallet-send-ocp-method-gone.png)

### Variant: wallet-send-ocp-confirm

The `/wallet` variant `send-ocp-confirm` in the Send view the `?visual=send-ocp-confirm` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp confirm](images/welcome-wallet-send-ocp-confirm.png)

### Variant: wallet-send-ocp-sending

The `/wallet` variant `send-ocp-sending` in the Send view the `?visual=send-ocp-sending` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp sending](images/welcome-wallet-send-ocp-sending.png)

### Variant: wallet-send-ocp-reporting

The `/wallet` variant `send-ocp-reporting` in the Send view the `?visual=send-ocp-reporting` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp reporting](images/welcome-wallet-send-ocp-reporting.png)

### Variant: wallet-send-ocp-accepted

The `/wallet` variant `send-ocp-accepted` in the Send view the `?visual=send-ocp-accepted` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp accepted](images/welcome-wallet-send-ocp-accepted.png)

### Variant: wallet-send-ocp-refused

The `/wallet` variant `send-ocp-refused` in the Send view the `?visual=send-ocp-refused` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp refused](images/welcome-wallet-send-ocp-refused.png)

### Variant: wallet-send-ocp-unconfirmed

The `/wallet` variant `send-ocp-unconfirmed` in the Send view the `?visual=send-ocp-unconfirmed` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp unconfirmed](images/welcome-wallet-send-ocp-unconfirmed.png)

### Variant: wallet-send-ocp-unsent

The `/wallet` variant `send-ocp-unsent` in the Send view the `?visual=send-ocp-unsent` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp unsent](images/welcome-wallet-send-ocp-unsent.png)

### Variant: wallet-send-ocp-no-payment

The `/wallet` variant `send-ocp-no-payment` in the Send view the `?visual=send-ocp-no-payment` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp no payment](images/welcome-wallet-send-ocp-no-payment.png)

### Variant: wallet-send-ocp-expired

The `/wallet` variant `send-ocp-expired` in the Send view the `?visual=send-ocp-expired` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp expired](images/welcome-wallet-send-ocp-expired.png)

### Variant: wallet-send-ocp-ended

The `/wallet` variant `send-ocp-ended` in the Send view the `?visual=send-ocp-ended` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp ended](images/welcome-wallet-send-ocp-ended.png)

### Variant: wallet-send-ocp-busy

The `/wallet` variant `send-ocp-busy` in the Send view the `?visual=send-ocp-busy` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp busy](images/welcome-wallet-send-ocp-busy.png)

### Variant: wallet-send-ocp-no-method

The `/wallet` variant `send-ocp-no-method` in the Send view the `?visual=send-ocp-no-method` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp no method](images/welcome-wallet-send-ocp-no-method.png)

### Variant: wallet-send-ocp-invalid

The `/wallet` variant `send-ocp-invalid` in the Send view the `?visual=send-ocp-invalid` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send ocp invalid](images/welcome-wallet-send-ocp-invalid.png)

### Variant: wallet-send-amount-onchain

The `/wallet` variant `send-amount-onchain` in the Send view the `?visual=send-amount-onchain` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount onchain](images/welcome-wallet-send-amount-onchain.png)

### Variant: wallet-send-amount-onchain-min

The `/wallet` variant `send-amount-onchain-min` in the Send view the `?visual=send-amount-onchain-min` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount onchain min](images/welcome-wallet-send-amount-onchain-min.png)

### Variant: wallet-send-confirm-onchain

The `/wallet` variant `send-confirm-onchain` in the Send view the `?visual=send-confirm-onchain` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain](images/welcome-wallet-send-confirm-onchain.png)

### Variant: wallet-send-confirm-onchain-fast

The `/wallet` variant `send-confirm-onchain-fast` in the Send view the `?visual=send-confirm-onchain-fast` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain fast](images/welcome-wallet-send-confirm-onchain-fast.png)

### Variant: wallet-send-confirm-onchain-slow

The `/wallet` variant `send-confirm-onchain-slow` in the Send view the `?visual=send-confirm-onchain-slow` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain slow](images/welcome-wallet-send-confirm-onchain-slow.png)

### Variant: wallet-send-confirm-onchain-low

The `/wallet` variant `send-confirm-onchain-low` in the Send view the `?visual=send-confirm-onchain-low` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain low](images/welcome-wallet-send-confirm-onchain-low.png)

### Variant: wallet-send-confirm-onchain-renewed

The `/wallet` variant `send-confirm-onchain-renewed` in the Send view the `?visual=send-confirm-onchain-renewed` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain renewed](images/welcome-wallet-send-confirm-onchain-renewed.png)

### Variant: wallet-send-confirm-onchain-renewing

The `/wallet` variant `send-confirm-onchain-renewing` in the Send view the `?visual=send-confirm-onchain-renewing` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain renewing](images/welcome-wallet-send-confirm-onchain-renewing.png)

### Variant: wallet-send-confirm-onchain-sending

The `/wallet` variant `send-confirm-onchain-sending` in the Send view the `?visual=send-confirm-onchain-sending` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send confirm onchain sending](images/welcome-wallet-send-confirm-onchain-sending.png)

### Variant: wallet-send-input-busy

The `/wallet` variant `send-input-busy` in the Send view the `?visual=send-input-busy` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send input busy](images/welcome-wallet-send-input-busy.png)

### Variant: wallet-send-amount-busy

The `/wallet` variant `send-amount-busy` in the Send view the `?visual=send-amount-busy` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send amount busy](images/welcome-wallet-send-amount-busy.png)

### Variant: wallet-send-error

The `/wallet` variant `send-error` in the Send view the `?visual=send-error` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send error](images/welcome-wallet-send-error.png)

### Variant: wallet-send-not-payable

The `/wallet` variant `send-not-payable` in the Send view the `?visual=send-not-payable` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send not payable](images/welcome-wallet-send-not-payable.png)

### Variant: wallet-send-not-found

The `/wallet` variant `send-not-found` in the Send view the `?visual=send-not-found` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send not found](images/welcome-wallet-send-not-found.png)

### Variant: wallet-send-relay-unreachable

The `/wallet` variant `send-relay-unreachable` in the Send view the `?visual=send-relay-unreachable` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send relay unreachable](images/welcome-wallet-send-relay-unreachable.png)

### Variant: wallet-send-comment-long

The `/wallet` variant `send-comment-long` in the Send view the `?visual=send-comment-long` pin opens over the forum home (Playwright builds only): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet send comment long](images/welcome-wallet-send-comment-long.png)

### Variant: wallet-receive-copied

The `/wallet` variant `receive-copied` after **Receive** over the forum home (pin `?visual=balance-ready`): the same view and step as on `/wallet`, with the top-left arrow, without the feed or the bottom buttons.

![21.gifts welcome wallet receive copied](images/welcome-wallet-receive-copied.png)

### Variant: home-from-menu

Signed in. The member opened **Shops** from the Menu (its arrow returns to `/welcome`), then chose Menu **Home**. The forum home shows the wordmark top-left and no arrow. The in-app view history now holds only `/welcome`, so the next screen's arrow returns here. The rest is the default welcome.

![21.gifts welcome after Menu Home](images/welcome-home-from-menu.png)

### Variant: daily-payout-stopped

Signed in, no grant application. The notice title is **Daily payout stopped**, then **Your daily payout has stopped because you have not applied for the 21 gifts grant. Apply so a moderator can review your posts.**, then the large **Apply for the 21 gifts grant** link to `/grants/apply`. Applications are open to every verified member. The living room underneath is the default welcome.

![21.gifts welcome daily payout stopped](images/welcome-daily-payout-stopped.png)

### Variant: renew

Signed in, no seed yet. The dialog explains that the device will ask for a passkey and that nothing changes until the member confirms. **Continue** is the only action. There is no close control.

![21.gifts welcome renew](images/welcome-renew.png)

### Variant: renew-passkey

Pinned fixture (`?visual=renew-passkey`, Playwright builds only). After **Continue**. The dialog says the device is showing the passkey prompt. The member confirms that prompt on the device. There is no second button.

![21.gifts welcome renew passkey](images/welcome-renew-passkey.png)

### Variant: renew-ok

Pinned fixture (`?visual=renew-ok`, Playwright builds only). The passkey was renewed. The dialog says it worked. **OK** closes it and the living room is usable.

![21.gifts welcome renew ok](images/welcome-renew-ok.png)

### Variant: renew-failed

The renewal did not work. **OK** confirms that and closes the dialog. The renew does not start again. The account still has no seed.

![21.gifts welcome renew failed](images/welcome-renew-failed.png)

### Variant: renew-failed-prf-unsupported

The renewal did not work because the passkey gave no PRF output. The dialog says **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** (`wallet.prfUnsupported`). **OK** confirms that and closes the dialog. The renew does not start again. The account still has no seed.

![21.gifts welcome renew failed prf unsupported](images/welcome-renew-failed-prf-unsupported.png)

### Variant: sunday

Device-local Sunday, with the writer opened from **+**. The composer is gone from the writer. The sentence **Writing is paused on Sunday.** stands in its place. Notes stay readable.

![21.gifts welcome sunday](images/welcome-sunday.png)

### Variant: signed-out

No session. Heading **Welcome**, wordmark, **Log in**, no member menu. Each note still shows its bitcoin amount. The active list is the public page. An author name with `accountId` is the profile button. No composer.

![21.gifts welcome signed out](images/welcome-signed-out.png)

### Variant: mention

A post whose author is the member button contains `@ada`, and that mark is the same member button.

![21.gifts welcome mention](images/welcome-mention.png)

### Variant: mention-suggest

The post composer contains `@` and the People list is open, with `@ada` and `@adam`.

![21.gifts welcome mention suggestions](images/welcome-mention-suggest.png)

### Variant: mention-suggest-reply

A note is expanded, its reaction field contains `@`, and the People list is open.

![21.gifts welcome reply mention suggestions](images/welcome-mention-suggest-reply.png)

### Variant: mention-suggest-ask

Ask for money is on the text step, the message contains `@`, and the People list is open.

![21.gifts welcome ask mention suggestions](images/welcome-mention-suggest-ask.png)

### Variant: mention-inserted

Choosing `@ada` from that open list writes `@ada ` into the post composer and closes the list.

![21.gifts welcome mention inserted](images/welcome-mention-inserted.png)

### Variant: mention-inserted-reply

Choosing `@ada` from that open list writes `@ada ` into the reaction field and closes the list.

![21.gifts welcome reply mention inserted](images/welcome-mention-inserted-reply.png)

### Variant: mention-inserted-ask

Choosing `@ada` from that open list writes `@ada ` into the ask message and closes the list.

![21.gifts welcome ask mention inserted](images/welcome-mention-inserted-ask.png)

### Variant: laws

First visit: the dismissible living-room laws hint box is visible (two laws plus links to **Living room rules** and **Contact**). Idle screenshots after dismiss omit it.

![21.gifts welcome laws](images/welcome-laws.png)

### Variant: first-post-free

A member below verified who has never posted a top-level note (their About me note does not count) sees **Your first post is free.** (`forum.firstPostFree`) in muted text under the message composer in the writer, below Post. Post then creates the note directly, with no invoice and no pay sheet, and shows it as after a paid post: the feed switches to All and the composer clears. If the api no longer allows the free post (for example another first post got there first), the same Post opens the normal 1-sat posting fee instead. Verified members never see the line; they already post without a fee.

![21.gifts welcome first post free](images/welcome-first-post-free.png)

### Variant: moderation

A moderator sees an icon-only Delete post control in the note footer icon row with copy; confirming wraps to the next line. Other roles do not see it. The server independently checks the live role.

![21.gifts moderation](images/welcome-moderation.png)

### Variant: delete-confirm

Delete post opens an inline confirmation: Delete this post and its reactions from 21.gifts? Confirm deletion (check) and Cancel deletion (X) are icon-only controls. Cancel sends no request.

![21.gifts delete-confirm](images/welcome-delete-confirm.png)

### Variant: deleting

While DELETE is pending, confirmation and cancellation are disabled and a spinner replaces the check. Successful deletion removes the post; stale refresh payloads cannot restore it in this session.

![21.gifts deleting](images/welcome-deleting.png)

### Variant: delete-error

A failed deletion keeps the post and confirmation visible with an error and retry. Already missing posts (404) are removed from the local view.

![21.gifts delete-error](images/welcome-delete-error.png)

### Variant: delete-open-credit

A credit post that has received sats and is not fully repaid cannot be deleted. The api refuses with 409, and the confirmation stays open with This credit is not fully repaid yet and cannot be deleted. instead of the retry error. The post stays on the board.

![21.gifts delete-open-credit](images/welcome-delete-open-credit.png)

### Variant: reply-moderation

A moderator who expands a note sees an icon-only Delete reaction control on each nested reply. Ordinary members do not. Parent still has Delete post.
![21.gifts reply-moderation](images/welcome-reply-moderation.png)

### Variant: reply-own-note

A Basis member expands their own note. The reaction form has the text field and send only: no Amount field, because a member cannot gift themselves. Send posts the reaction unpaid, with no pay sheet.
![21.gifts reply-own-note](images/welcome-reply-own-note.png)

### Variant: reply-delete-confirm

Delete reaction opens inline confirmation: Delete this reaction from 21.gifts? Confirm deletion (check) and Cancel deletion (X) are icon-only. Cancel sends no request. The parent post stays.

![21.gifts reply-delete-confirm](images/welcome-reply-delete-confirm.png)

### Variant: reply-deleting

While DELETE of the reply is pending, confirmation and cancellation on that reply are disabled and a spinner replaces the check.

![21.gifts reply-deleting](images/welcome-reply-deleting.png)

### Variant: reply-delete-error

A failed reply deletion keeps the reply and confirmation visible with `Could not delete the reaction. Please try again.` and retry.

![21.gifts reply-delete-error](images/welcome-reply-delete-error.png)

### Variant: all

Click **All** — Bob's unpaid note (`Does anyone have spare sats this week?`) is visible with Ada and Carol; list order newest-first (Ada, Carol, Bob).

![21.gifts welcome all](images/welcome-all.png)

### Variant: goal-50

On **All**: top-level Ada note with `sats: 10500` and `goalSats: 21000`. The ask is defined in bitcoin, so the bar shows **Ask ₿21'000 · $21.00** and the note amount **₿10'500 · $10.50** (the viewer's USD from the current spot). Progress bar at **50%** (orange half-fill). A **Donation** tag sits beside the name. Pressing it explains that a donation is not paid back. The bar does not repeat that sentence. Composer **Send a post** / **Ask for money** pill visible. Gift still not on the post.

![21.gifts welcome goal 50](images/welcome-goal-50.png)

### Variant: goal-100

On **All**: top-level Ada note with `sats: 21000` and `goalSats: 21000`. The ask is defined in bitcoin, so the bar shows **Ask ₿21'000 · $21.00** and the note amount is that same pair. Full orange track, label **100%**, no green overflow.

![21.gifts welcome goal 100](images/welcome-goal-100.png)

### Variant: goal-110

On **All**: top-level Ada note with `sats: 23100` and `goalSats: 21000`. The ask is defined in bitcoin, so `ForumGoalBar` names **Ask ₿21'000 · $21.00** (the viewer's USD from the current spot; this fixture stores no snapshot). The note amount is **₿23'100 · $23.10**. Full orange track plus green overflow (10% of track width past the right edge), label **110%**.

![21.gifts welcome goal 110](images/welcome-goal-110.png)

### Variant: goal-fiat

On **All**: a top-level English note defined as **$1.50**, with frozen **₿1'000** and no second dollar amount, because the viewer's currency is the definition currency. Label **0%**. The note matches the UI language, so the card does not offer Translate. The received amount is **₿0 · $0.00**.

![21.gifts welcome goal fiat](images/welcome-goal-fiat.png)

### Variant: goal-php

On **All**: a top-level English note defined as **₱200.00**, with frozen **₿1'000**. The viewer's default fiat is USD, not pesos, so the bar also shows the dollar amount stored for that viewer, **$1.50**. Label **0%**. The note matches the UI language, so the card does not offer Translate. The received amount is **₿0 · $0.00**.

![21.gifts welcome goal php](images/welcome-goal-php.png)

### Variant: goal-credit

On **All**: top-level note by another member, Maria (`accountId: acc_maria`), with `sats: 10500`, `goalSats: 21000`, `goalRepayable: true`, and `goalTermDays: 30`. A **Loan** tag beside the name explains the credit when pressed. The ask is defined in bitcoin, so the loan block under the text: a small muted **Loan request** label with the hand-and-coins icon and the ask **₿21'000 · $21.00** on the right, the orange bar at **50%**, and **₿10'500 · $10.50 of ₿21'000 · $21.00 lent**. Its bottom row has **Repayment list** (a link to /messages/<id>/repayment-list) on the left and a secondary **Lend** button with the same icon on the right. The repayment plan is not on this card, and the feed reads no repayment ledger for it. The note amount is **₿10'500 · $10.50**. Composer **Send a post** / **Ask for money** pill visible.

![21.gifts welcome goal credit](images/welcome-goal-credit.png)

### Variant: loan-tag-open

Same note as **goal-credit**, after **Loan** is pressed. A line under the name says a loan is paid back and each giver gets back what they gave.

![21.gifts welcome loan tag open](images/welcome-loan-tag-open.png)

### Variant: donation-tag-open

On **All**: a top-level Ada note with `sats: 10500` and `goalSats: 21000`, after **Donation** is pressed. A line under the name says a donation is a gift and is not paid back.

![21.gifts welcome donation tag open](images/welcome-donation-tag-open.png)

### Variant: repay-today

On **All**: Ada's own filled credit (`accountId` matches the signed-in account, `sats` equals `goalSats`). The loan block reads **Fully funded** under a full orange bar at **100%**; the feed does not read the repayment ledger, so it does not say how much is paid back. There is no **Lend** on a full loan or on her own note. **Repay your loan** is a link to `/loans/repay`. **Repayment list** is also a link. The day list is not on this card.

![21.gifts welcome repay today](images/welcome-repay-today.png)

### Variant: repay-collecting

On **All**: Ada's own credit is still collecting at **50%**. There is no **Lend** on her own note. **Pay early or end collecting** is a clear link to `/loans/repay`, where paying ends collecting after confirmation; **Repayment list** remains a link.

![21.gifts welcome repay collecting](images/welcome-repay-collecting.png)

### Variant: repay-closed

On **All**: Ada's own credit is manually closed at **50%** (`goalClosedAt` is present). There is no **Lend** and collecting has ended, so **Repay your loan** links to `/loans/repay`; **Repayment list** remains a link.

![21.gifts welcome repay closed underfunded loan](images/welcome-repay-closed.png)

### Variant: loan-lend

Maria's loan that still collects (`sats: 10500` of `goalSats: 21000`, 30 days), after **Lend** in its loan block is pressed. The card opens its money reaction: the amount field reads **Amount to lend** and has the focus, then the reaction line and **Post**.

![21.gifts welcome loan lend](images/welcome-loan-lend.png)

### Variant: loan-lend-cannot-receive

The same collecting loan by a member who cannot receive yet (`authorCanReceive: false`). **Lend** in the loan block shows disabled and opens nothing, and the action row shows **Can't receive yet**.

![21.gifts welcome loan lend cannot receive](images/welcome-loan-lend-cannot-receive.png)

### Variant: loan-pay

The same loan after **₿210** and `Count me in!` were posted. The pay sheet slides up over the dimmed forum: **Lend to Maria**, **₿210** large with **$0.21** under it, and the full-width wallet button **Lend ₿210 · $0.21** (the in-app wallet confirm view). The muted note **You are lending to Maria. Once the loan is fully funded, you get it back in 30 daily payments.** stays on the page, at the top of the disabled reaction form behind the sheet; the sheet itself shows no notice.

![21.gifts welcome loan pay](images/welcome-loan-pay.png)

### Variant: loan-heart-closed

Maria's collecting loan is still shown from the open list response, but the heart invoice answers `credit_closed`. The heart rolls back and a red line under it says **This loan is no longer collecting and cannot receive more money.** This is the heart-specific refusal state, separate from an author wallet that cannot receive.

![21.gifts welcome closed loan heart refusal](images/welcome-loan-heart-closed.png)

### Variant: loan-heart-refreshed-closed

After that refused heart, an authoritative refresh marks Maria's below-goal loan closed. The red **This loan is no longer collecting and cannot receive more money.** alert remains, while the heart and **Lend** controls have disappeared.

![21.gifts welcome refreshed closed loan heart refusal](images/welcome-loan-heart-refreshed-closed.png)

### Variant: loan-pay-closed

The same stale-open loan after **Lend**, **₿210**, and `Count me in!` are submitted and the contribution invoice answers `credit_closed`. No pay sheet opens; the reaction's amount form stays on the card and shows the red line **This loan is no longer collecting and cannot receive more money.**

![21.gifts welcome closed loan payment refusal](images/welcome-loan-pay-closed.png)

### Variant: loan-initial-closed

Maria's below-goal loan is authoritative as soon as it loads (`goalClosedAt` is present at **₿10'500 · $10.50 of ₿21'000 · $21.00**). The initial card has no **Lend**, heart, amount entry, or pay sheet.

![21.gifts welcome initially closed loan](images/welcome-loan-initial-closed.png)

### Variant: loan-pay-full

Maria's loan once it is full (`sats` equals `goalSats`): there is no **Lend**, so the money reaction is opened with **React** and keeps the label **Amount**. After **₿210** is posted the pay sheet reads **Send to Maria**, **₿210** large with **$0.21** under it, and the full-width wallet button **Send ₿210 · $0.21**. Behind it, at the top of the disabled reaction form, the note says **This loan is already fully funded. What you send now is a gift to Maria.**

![21.gifts welcome loan pay full](images/welcome-loan-pay-full.png)

### Variant: ask-credit-amount

Credit, step **1 of 9**. **Ask for money** is selected. **Credit** is pressed under **One-time** / **Daily** (**One-time** pressed). The heading is **How much?** **21000** is typed in bitcoin, with the preferred-fiat counterpart under the field. **Continue** is enabled. There is no checkbox and no **Post** on this step. Choosing **Donation** leaves this path and returns to the four-step ask.

![21.gifts welcome ask credit amount](images/welcome-ask-credit-amount.png)

### Variant: ask-credit-amount-fiat

Credit, step **1 of 9**, with the amount switch on **USD**. **Credit** and **One-time** are pressed. **1000** was typed in bitcoin, then the switch moved to fiat, so the field shows **1.00** and **₿1'000** under it. **Continue** is enabled.

![21.gifts welcome ask credit amount fiat](images/welcome-ask-credit-amount-fiat.png)

### Variant: ask-credit-amount-daily

Credit, step **1 of 9**, with **Daily** pressed and **Credit** pressed. **21000** is typed in bitcoin. **Continue** is enabled. One-time / Daily is still not stored.

![21.gifts welcome ask credit amount daily](images/welcome-ask-credit-amount-daily.png)

### Variant: ask-credit-empty

Credit, step **1 of 9**, before an amount is typed. **Credit** and **One-time** are pressed. The ask field is empty and **Continue** is disabled. The counter reads **1 of 9**, not 1 of 4.

![21.gifts welcome ask credit empty](images/welcome-ask-credit-empty.png)

### Variant: ask-credit-empty-daily

Credit, step **1 of 9**, with **Daily** and **Credit** pressed and the ask field still empty. **Continue** is disabled. The counter reads **1 of 9**. One-time / Daily is still not stored.

![21.gifts welcome ask credit empty daily](images/welcome-ask-credit-empty-daily.png)

### Variant: ask-credit-error-ask

Credit, step **1 of 9**, with **0** typed in bitcoin. **Credit** and **One-time** are pressed. **Continue** stays disabled. The counter reads **1 of 9**.

![21.gifts welcome ask credit error ask](images/welcome-ask-credit-error-ask.png)

### Variant: ask-credit-error-ask-daily

Credit, step **1 of 9**, with **Daily** and **Credit** pressed and **0** typed. **Continue** stays disabled. The counter reads **1 of 9**.

![21.gifts welcome ask credit error ask daily](images/welcome-ask-credit-error-ask-daily.png)

### Variant: ask-credit-currency-btc

Credit, step **2 of 9**. Heading **How the amount is fixed**. The screen says: **This credit is fixed in bitcoin. Payments stay in bitcoin, with no conversion.** Then: **A rising bitcoin price can hurt you significantly, because you bear the full price movement.** The button is **Continue**. There is no checkbox.

![21.gifts welcome ask credit currency btc](images/welcome-ask-credit-currency-btc.png)

### Variant: ask-credit-currency-fiat

Credit, step **2 of 9**, after the amount switch is **USD** and **1000** is typed. Heading **How the amount is fixed**. The screen says: **This credit is fixed in US dollars. Payments are bitcoin and stay bitcoin. Each payment is only priced in US dollars at the rate when it is made. Nothing is exchanged.** Then: **You receive the amount in bitcoin. If the bitcoin price falls before you spend it on what you planned, you bear the full price risk.** The button is **Continue**. Swiss francs, euros, and Philippine pesos use the same sentences with that currency name. There is no checkbox.

![21.gifts welcome ask credit currency fiat](images/welcome-ask-credit-currency-fiat.png)

### Variant: ask-credit-term

Credit, step **3 of 9**. Heading **How long is the credit repaid?** The choices are **30 days** (pressed), **1 year**, **2 years**, and **Custom**. **Continue** is enabled. There is no checkbox.

![21.gifts welcome ask credit term](images/welcome-ask-credit-term.png)

### Variant: ask-credit-term-custom

Credit, step **3 of 9**, with **Custom** pressed. Heading **How long is the credit repaid?** A field **Number of days** shows **45**, so **Continue** is enabled. **Continue** stays disabled while that field is empty or not a whole number from 1 to 3650.

![21.gifts welcome ask credit term custom](images/welcome-ask-credit-term-custom.png)

### Variant: ask-credit-plan-btc

Credit, step **4 of 9**, for **21000** bitcoin over **30 days**. Heading **How repayment works**. The screen says: **Repayment is due every day. It starts the day after the credit has been fully given, but never before November 16, 2026. A credit fully given before November 16 starts repaying on November 16. A credit fully given on November 16 starts repaying on November 17.** Then: **To repay per day: ₿700 · $0.70 per day for 30 days.** A chart draws each day as a bar and the debt as a line from day 1 down to the last day. The button is **Continue**. Any remainder that does not divide evenly is added to the last day. There is no checkbox.

![21.gifts welcome ask credit plan btc](images/welcome-ask-credit-plan-btc.png)

### Variant: ask-credit-plan-fiat

Credit, step **4 of 9**, for **1000** US dollars over **30 days**. Same heading and the same start rule with the November 16, 2026 floor and both November examples. The daily line is **To repay per day: $33.33 · ₿33'333 per day for 29 days, then $33.43 · ₿33'343 on the last day.** The same chart shows the daily bars and the debt falling from day 1 to the last day. The button is **Continue**.

![21.gifts welcome ask credit plan fiat](images/welcome-ask-credit-plan-fiat.png)

### Variant: ask-credit-confirm-want

Credit, step **5 of 9**, bitcoin. Heading **Take this credit**. The screen repeats every condition: **Amount owed: ₿21'000 · $21.00.** The bitcoin definition and the rising-price warning. **Repayment term: 30 days.** The start rule: the day after the credit is fully given, never before November 16, 2026, with both November examples. **To repay per day: ₿700 · $0.70 per day for 30 days.** The chart is repeated. The button **I want to take this credit.** is the confirmation. There is no checkbox.

![21.gifts welcome ask credit confirm want](images/welcome-ask-credit-confirm-want.png)

### Variant: ask-credit-confirm-want-fiat

Credit, step **5 of 9**, US dollars. Heading **Take this credit**. The screen repeats every condition: **Amount owed: $1'000.00 · ₿1'000'000.** The sentence that payments stay bitcoin and are only priced in US dollars at the rate of each payment, and that nothing is exchanged. The sentence that the author receives the amount in bitcoin and bears the full price risk if the price falls before they spend it. **Repayment term: 30 days.** The start rule with the November 16, 2026 floor and both November examples, and **To repay per day: $33.33 · ₿33'333 per day for 29 days, then $33.43 · ₿33'343 on the last day.** The chart is repeated. The button **I want to take this credit.** is the confirmation. There is no checkbox.

![21.gifts welcome ask credit confirm want fiat](images/welcome-ask-credit-confirm-want-fiat.png)

### Variant: ask-credit-confirm-can-btc

Credit, step **6 of 9**, bitcoin. Heading **Can you repay it?** The sentence is **I can repay the amount owed on this plan: ₿700 · $0.70 per day for 30 days.** The button **I can repay this.** is the confirmation. There is no checkbox.

![21.gifts welcome ask credit confirm can btc](images/welcome-ask-credit-confirm-can-btc.png)

### Variant: ask-credit-confirm-can-fiat

Credit, step **6 of 9**, US dollars. Heading **Can you repay it?** The sentence is **I can repay the amount owed on this plan: $33.33 · ₿33'333 per day for 29 days, then $33.43 · ₿33'343 on the last day.** The button **I can repay this.** is the confirmation. There is no checkbox.

![21.gifts welcome ask credit confirm can fiat](images/welcome-ask-credit-confirm-can-fiat.png)

### Variant: ask-credit-photos

Credit, step **7 of 9**. Heading **Add photos**. The One-time / Daily and Donation / Credit pills are not on this step. A photo is optional. **Continue** goes to the message. The counter reads **7 of 9**.

![21.gifts welcome ask credit photos](images/welcome-ask-credit-photos.png)

### Variant: ask-credit-text

Credit, step **8 of 9**. Heading **Write a message**. The message can be empty; **Continue** still opens the preview. **Post** on the next step stays disabled until there is text, a photo, or a video. The counter reads **8 of 9**.

![21.gifts welcome ask credit text](images/welcome-ask-credit-text.png)

### Variant: ask-credit-preview

Credit, step **9 of 9**, bitcoin, after the message **Need help with a train ticket**. Heading **Preview**. **One-time** and **Credit** are pressed. The card shows the author, the message, and the goal bar at **0%**: **Ask ₿21'000 · $21.00**, a **Loan** tag, and **To repay per day: ₿700 · $0.70 per day for 30 days.** The ask line appends the viewer's USD from the spot rate while the wizard is still a preview. The daily plan shows bitcoin and the current spot, and bitcoin alone only when that spot is not loaded. **Post** is the only submit. It sends `goalRepayable: true` and `goalTermDays: 30` with the ask amount. The counter reads **9 of 9**.

![21.gifts welcome ask credit preview](images/welcome-ask-credit-preview.png)

### Variant: ask-credit-preview-loan-open

Same preview as **ask-credit-preview**, after the **Loan** tag is pressed. Its explanation is visible (`role="status"`).

![21.gifts welcome ask credit preview loan open](images/welcome-ask-credit-preview-loan-open.png)

### Variant: ask-credit-preview-daily

Credit, step **9 of 9**, with **Daily** and **Credit** pressed, after the same bitcoin ask and message. The preview shows a **Loan** tag and **To repay per day: ₿700 per day for 30 days.** The ask line may still append the viewer's fiat from the spot. The daily plan shows bitcoin and the current spot, and bitcoin alone only when that spot is not loaded. **Post** is the only submit. One-time / Daily is not stored.

![21.gifts welcome ask credit preview daily](images/welcome-ask-credit-preview-daily.png)

### Variant: ask-credit-preview-fiat

Credit, step **9 of 9**, after a **1000** US-dollar ask and the same message. **Credit** is pressed. The preview shows a **Loan** tag, the dollar amount, and the daily dollar plan (**To repay per day: $33.33 · ₿33'333 per day for 29 days, then $33.43 · ₿33'343 on the last day.**). **Post** is the only submit. The counter reads **9 of 9**.

![21.gifts welcome ask credit preview fiat](images/welcome-ask-credit-preview-fiat.png)

### Variant: ask-credit-posting

Credit, step **9 of 9**, while **Post** is in flight. The preview still shows the bitcoin credit (a **Loan** tag, **₿700 · $0.70 per day for 30 days**). **Post** is disabled and a spinner replaces the label. The counter reads **9 of 9**.

![21.gifts welcome ask credit posting](images/welcome-ask-credit-posting.png)

### Variant: ask-credit-posting-daily

Credit, step **9 of 9**, with **Daily** pressed, while **Post** is in flight. The goal bar still shows the repayment plan. **Post** is disabled. One-time / Daily is not stored. The counter reads **9 of 9**.

![21.gifts welcome ask credit posting daily](images/welcome-ask-credit-posting-daily.png)

### Variant: ask-credit-error-request

Credit, step **9 of 9**, after **Post** fails. The preview stays, with **Could not post your message** under it. **Credit** stays pressed. The counter reads **9 of 9**.

![21.gifts welcome ask credit error request](images/welcome-ask-credit-error-request.png)

### Variant: ask-credit-error-request-daily

Credit, step **9 of 9**, with **Daily** pressed, after **Post** fails. The same error stays on the credit preview. **Daily** and **Credit** stay pressed. The counter reads **9 of 9**.

![21.gifts welcome ask credit error request daily](images/welcome-ask-credit-error-request-daily.png)

### Variant: ask-amount

**Ask for money** selected. Step 1 of 4: **How much?** with the **One-time** / **Daily** pill above the amount (**One-time** pressed), a **Donation** / **Credit** pill under it (**Donation** pressed by default), and **1000** typed in bitcoin so the preferred-fiat counterpart (**$1.00**) shows under the field. Continue is enabled. No Post submit on this step. Only **Credit** is posted as `goalRepayable` true.

![21.gifts welcome ask amount](images/welcome-ask-amount.png)

### Variant: ask-amount-fiat

**Ask for money** selected. Step 1 of 4 with **One-time** pressed and the amount switch on **USD**. **1000** was typed in bitcoin, then the switch moved to fiat, so the field shows **1.00** and **₿1'000** under it. Continue is enabled.

![21.gifts welcome ask amount fiat](images/welcome-ask-amount-fiat.png)

### Variant: ask-daily

**Ask for money** selected. Step 1 of 4 with **Daily** pressed on the pill above the amount and **1000** typed in bitcoin so **$1.00** shows under the field. Continue is enabled.

![21.gifts welcome ask daily](images/welcome-ask-daily.png)

### Variant: ask-empty

**Ask for money** just opened. Step 1 of 4, **One-time** pressed, amount empty, **Continue** disabled. No bitcoin line yet.

![21.gifts welcome ask empty](images/welcome-ask-empty.png)

### Variant: ask-empty-daily

**Ask for money** just opened. Step 1 of 4, **Daily** pressed, amount empty, **Continue** disabled.

![21.gifts welcome ask empty daily](images/welcome-ask-empty-daily.png)

### Variant: ask-photos

Ask step 2 of 4: **Add photos** with **Take a photo** (camera, photos only), attach, and Continue. Photos are optional.

![21.gifts welcome ask photos](images/welcome-ask-photos.png)

### Variant: ask-one-photo

Ask step 2 of 4 with one selected photo and **Remove photo**. **Continue** stays enabled.

![21.gifts welcome ask one photo](images/welcome-ask-one-photo.png)

### Variant: ask-several-photos

Ask step 2 of 4 with two selected photos. Each has **Remove photo**.

![21.gifts welcome ask several photos](images/welcome-ask-several-photos.png)

### Variant: ask-video

Ask step 2 of 4 with a selected video and **Remove video**.

![21.gifts welcome ask video](images/welcome-ask-video.png)

### Variant: ask-preparing

Ask step 2 of 4 while the photo is still preparing. No thumbnail yet. **Continue** stays disabled.

![21.gifts welcome ask preparing](images/welcome-ask-preparing.png)

### Variant: ask-unsupported

Ask step 2 of 4 after a file that is not a JPEG, PNG, WebP, MP4, WebM, or MOV. The error sits under the step. No thumbnail.

![21.gifts welcome ask unsupported](images/welcome-ask-unsupported.png)

### Variant: ask-too-large

Ask step 2 of 4 after a photo over 1 MB. The error sits under the step. No thumbnail.

![21.gifts welcome ask too large](images/welcome-ask-too-large.png)

### Variant: ask-too-many

Ask step 2 of 4 after more than 10 photos. The first ten thumbnails stay, and **You can add up to 10 photos** sits under them.

![21.gifts welcome ask too many](images/welcome-ask-too-many.png)

### Variant: ask-text

Ask step 3 of 4: **Write a message** textarea and Continue.

![21.gifts welcome ask text](images/welcome-ask-text.png)

### Variant: ask-text-filled

Ask step 3 of 4 with **Need help with a train ticket** typed in the message field. **Continue** stays enabled.

![21.gifts welcome ask text filled](images/welcome-ask-text-filled.png)

### Variant: ask-text-empty

Ask step 3 of 4 after **Continue** with an empty message and no photo. **Enter a message or add a photo or video** sits under the field, which is linked to it with `aria-describedby` and marked `aria-invalid`. **Continue** is disabled. The empty step before that press does not cover this.

![21.gifts welcome ask text empty](images/welcome-ask-text-empty.png)

### Variant: ask-shop-elsewhere

Ask step 3 of 4 with **Need help at #21GiftsShop** in the message field. The live shop guidance sits directly below the field, which is linked to it with `aria-describedby` and marked `aria-invalid`; **Continue** stays disabled. The same visible reason disables **Post** on the preview step.

![21.gifts welcome ask shop elsewhere](images/welcome-ask-shop-elsewhere.png)

### Variant: ask-preview

Ask step 4 of 4: the **One-time** / **Daily** pill (**One-time** pressed), the **Donation** / **Credit** pill under it (**Donation** pressed by default), then a preview card with photo, caption, a **Donation** tag, `ForumGoalBar` at 0 collected versus **₿1'000** (fiat **$1.00**), labeled **Post**. This is the only Ask submit. The step label **4 of 4** sits on the right of the **Preview** heading. Only **Credit** is posted as `goalRepayable` true.

![21.gifts welcome ask preview](images/welcome-ask-preview.png)

### Variant: ask-preview-donation-open

Same preview as **ask-preview**, after the **Donation** tag on the card is pressed. Its explanation is visible (`role="status"`).

![21.gifts welcome ask preview donation open](images/welcome-ask-preview-donation-open.png)

### Variant: ask-preview-fiat

Ask step 4 of 4 after the amount was defined in USD. The preview shows **$1.00 · ₿1'000**, not bitcoin first. **Post** is the only submit.

![21.gifts welcome ask preview fiat](images/welcome-ask-preview-fiat.png)

### Variant: ask-preview-daily

Ask step 4 of 4 with **Daily** pressed, the same photo, caption, and goal bar as the one-time preview.

![21.gifts welcome ask preview daily](images/welcome-ask-preview-daily.png)

### Variant: ask-preview-text

Ask step 4 of 4, **One-time** pressed, caption only. No photo. **Post** is enabled.

![21.gifts welcome ask preview text](images/welcome-ask-preview-text.png)

### Variant: ask-preview-text-daily

Ask step 4 of 4, **Daily** pressed, caption only.

![21.gifts welcome ask preview text daily](images/welcome-ask-preview-text-daily.png)

### Variant: ask-preview-one-photo

Ask step 4 of 4, **One-time** pressed, one photo and no caption. **Post** is enabled.

![21.gifts welcome ask preview one photo](images/welcome-ask-preview-one-photo.png)

### Variant: ask-preview-one-photo-daily

Ask step 4 of 4, **Daily** pressed, one photo and no caption.

![21.gifts welcome ask preview one photo daily](images/welcome-ask-preview-one-photo-daily.png)

### Variant: ask-preview-several

Ask step 4 of 4, **One-time** pressed, two photos and no caption.

![21.gifts welcome ask preview several](images/welcome-ask-preview-several.png)

### Variant: ask-preview-several-daily

Ask step 4 of 4, **Daily** pressed, two photos and no caption.

![21.gifts welcome ask preview several daily](images/welcome-ask-preview-several-daily.png)

### Variant: ask-preview-several-text

Ask step 4 of 4, **One-time** pressed, two photos and the caption **Need help with a train ticket**.

![21.gifts welcome ask preview several text](images/welcome-ask-preview-several-text.png)

### Variant: ask-preview-several-text-daily

Ask step 4 of 4, **Daily** pressed, two photos and the caption.

![21.gifts welcome ask preview several text daily](images/welcome-ask-preview-several-text-daily.png)

### Variant: ask-preview-video

Ask step 4 of 4, **One-time** pressed, a video and no caption.

![21.gifts welcome ask preview video](images/welcome-ask-preview-video.png)

### Variant: ask-preview-video-daily

Ask step 4 of 4, **Daily** pressed, a video and no caption.

![21.gifts welcome ask preview video daily](images/welcome-ask-preview-video-daily.png)

### Variant: ask-preview-video-text

Ask step 4 of 4, **One-time** pressed, a video and the caption **Need help with a train ticket**.

![21.gifts welcome ask preview video text](images/welcome-ask-preview-video-text.png)

### Variant: ask-preview-video-text-daily

Ask step 4 of 4, **Daily** pressed, a video and the caption.

![21.gifts welcome ask preview video text daily](images/welcome-ask-preview-video-text-daily.png)

### Variant: ask-posting

Ask step 4 of 4, **One-time** pressed, while **Post** is in flight. The button stays disabled.

![21.gifts welcome ask posting](images/welcome-ask-posting.png)

### Variant: ask-posting-daily

Ask step 4 of 4, **Daily** pressed, while **Post** is in flight.

![21.gifts welcome ask posting daily](images/welcome-ask-posting-daily.png)

### Variant: ask-error-request

Ask step 4 of 4, **One-time** pressed, after the post fails. **Could not post your message** sits under the preview.

![21.gifts welcome ask error request](images/welcome-ask-error-request.png)

### Variant: ask-error-request-daily

Ask step 4 of 4, **Daily** pressed, after the post fails.

![21.gifts welcome ask error request daily](images/welcome-ask-error-request-daily.png)

### Variant: ask-open

**All**, not Active. Dana's zero-sat **Ask for money** is defined in bitcoin, so the bar shows **₿1'000 · $1.00** (the viewer's USD from the current spot; this fixture stores no snapshot). Photo and caption sit with `ForumGoalBar` at 0%. A zero-sat ask is absent from Active, so this shot opens **All**.

![21.gifts welcome ask open](images/welcome-ask-open.png)

### Variant: filter-open

The forum view dropdown is open on the default Active feed. **Active** is checked. **No gifts yet**, **All**, and **Most popular** are listed under it. The list stays open.

![21.gifts welcome filter open](images/welcome-filter-open.png)

### Variant: unpaid

Click **No gifts yet** (German: **Noch ohne Geschenk**) — only loaded notes with exactly zero sats appear. Bob is visible; paid Ada and Carol are hidden. This includes notes without a receiving wallet. The four filters are a dropdown; Active is shown closed; open it and choose **No gifts yet**. Active remains the default.

![21.gifts welcome without gifts](images/welcome-unpaid.png)

### Variant: unpaid-new-count

Active is shown closed; last-visit stamp older than Bob's unpaid note; the count chip `1` sits on that closed control.

![21.gifts welcome unpaid new count](images/welcome-unpaid-new-count.png)

### Variant: empty-unpaid

No zero-sat notes remain in the loaded list. **Every loaded message has already received Bitcoin.** appears; the filters and the **+** remain available. An entirely empty forum still uses the general empty state.

![21.gifts welcome no remaining zero-sat notes](images/welcome-empty-unpaid.png)

### Variant: popular

Click **Most popular** — paid notes ordered by sats (Carol ₿21, then Ada ₿5). Unpaid Bob is hidden.

![21.gifts welcome popular](images/welcome-popular.png)

### Variant: empty-paid

Copy **No message has received Bitcoin yet.** Active selected, unpaid notes hidden, the **+** visible (no composer on the page).

![21.gifts welcome empty paid](images/welcome-empty-paid.png)

### Variant: empty

Empty copy **No messages yet — be the first to write one.** plus the **+** (no composer on the page; the **Send a post** / **Ask for money** pill, the camera + attach row, textarea and Post are in the writer).

![21.gifts welcome empty](images/welcome-empty.png)

### Variant: loading

Loading copy **Loading…** while the messages fetch is in flight.

![21.gifts welcome loading](images/welcome-loading.png)

### Variant: error

Load error **Could not load messages. Please try again.** plus **Try again**. Shown only when the page itself cannot be read (a failed request or an invalid envelope). One note that cannot be shown, such as an empty About me note, is left out of the list and does not cause this error in any mode.

![21.gifts welcome error](images/welcome-error.png)

### Variant: validation-error

Click **Post** with an empty composer and no photo or video → **Enter a message or add a photo or video**, and **Post** stays off. The composer does not cut the draft.

![21.gifts welcome validation error](images/welcome-validation-error.png)

### Variant: error-ask

**Ask for money**, with **One-time** pressed on the pill above the amount, type **0**: **Continue** stays disabled (the field is numeric; 0 is not a whole-sat ask).

![21.gifts welcome ask error](images/welcome-error-ask.png)

### Variant: error-ask-daily

**Ask for money**, with **Daily** pressed on the pill above the amount, type **0**: **Continue** stays disabled.

![21.gifts welcome ask daily error](images/welcome-error-ask-daily.png)

### Variant: expanded

On **All**, click **Show reactions** on a note — the note's ₿ amount and the reaction-count text also expand — card expands (`aria-expanded`), replies list loads via `fetchReplies`, and the in-card reply composer shows **Write a reaction** plus an **Amount** sats field. Gift-only replies render as **send ₿…** plus the same optional preferred-fiat `·` as notes (a stored string as-is, the current spot when that stored field is null or missing, and bitcoin alone only while that spot is not loaded); a reply with text and a gift shows both. Reply authors show the same Founder / Moderator / Fond / Software Developer / Initiator / Director / Verified pills as notes (`basis` has none); clicking a pill toggles the same short explanation. Empty reply text and an empty amount invoices 21 sats (pay-sheet default) (except toward an author who cannot receive yet: then it shows `forum.errorEmpty` and invoices nothing) and opens the pay sheet; a reply with text and an empty amount is unpaid for a verified member and for every role on their own note (that form has no **Amount** field, an empty reaction there shows `forum.errorEmpty` instead of paying, and the member's own payable reactions show no Gift: a wallet cannot pay itself), otherwise 1 sat to 21.gifts; an amount of 0 is billed as 1 sat.

![21.gifts welcome expanded](images/welcome-expanded.png)

### Variant: expanded-hearts

On **All**, expand Ada's note, which shows **♡ 2**. Under the replies, **Hearts (2)** lists Grace with her Moderator pill and **₿21** and then a deleted account with **₿1'000**, each with its time and newest first. A note without paid hearts shows no Hearts section.

![21.gifts welcome expanded hearts](images/welcome-expanded-hearts.png)

### Variant: expanded-hearts-role

On **All**, expand Ada's note. In **Hearts (2)**, press Grace's **Moderator** pill; the hint **This person helps keep the living room in order.** appears under that heart row. The sats and times in the list stay visible.

![21.gifts welcome expanded hearts role](images/welcome-expanded-hearts-role.png)

### Variant: expanded-gifts

On **All**, expand Ada's note. The thread shows a gift-only reply (**send ₿21**) and a text reply with the gift amount under the body. The in-card composer still has **Write a reaction** and **Amount**.

![21.gifts welcome expanded gifts](images/welcome-expanded-gifts.png)

### Variant: expanded-received

On **All**, expand Ada's note. Cyrill's reply **You got it right.** shows two lines under a left rule: **sent ₿21'000 · $18.14** and **received ₿100 · $0.09**. The note footer is **₿21'000 · $18.14**, the same gift as the sent line, not a second payment. The later **₿100 · $0.09** is not added to either figure.

![21.gifts welcome expanded received](images/welcome-expanded-received.png)

### Variant: expanded-donated

Expand Ada's note. Cyrill's reply has no text. It shows **send ₿21'000 · $18.14** and no received line. The note footer is **₿21'000 · $18.14**, the same gift, not a second payment. Nothing on this reply is added into ₿21'100.

![21.gifts welcome expanded donated](images/welcome-expanded-donated.png)

### Variant: expanded-text

Expand Ada's note. Cyrill's reply is the sentence **You got it right.** It sent nothing and received nothing, so no amount line sits under the sentence. The note footer is **₿0**, because this reply did not add a gift. Ada stays on the feed because she is a moderator.

![21.gifts welcome expanded text](images/welcome-expanded-text.png)

### Variant: expanded-received-only

Expand Ada's note. Cyrill's reply **You got it right.** sent nothing. Under the sentence is only **received ₿100 · $0.09**. That 100 is not the note total. The note footer stays **₿0**.

![21.gifts welcome expanded received only](images/welcome-expanded-received-only.png)

### Variant: expanded-external

On **All**, expand Ada's note. The thread shows two replies from **Robin**, who has no 21.gifts account: a gift-only reply (**send ₿69**) and a text reply containing `https://example.com/hello`. Each author line shows an **External** button next to the name (same slot as a role pill); clicking it opens a short hint that the person wrote from another app, not from a 21.gifts account, and is shown because they sent bitcoin to a post. The name itself is a **View profile** button that opens `/messages/<id>/author`. This shot stays on the thread. The URL is visible as plain text — not a clickable link, no autolink, no quoted-note embed.

![21.gifts welcome expanded external](images/welcome-expanded-external.png)

### Variant: reaction-draft

On **Active**, expand Bob's note. Ada, a basis member, has typed **21** in **Amount** (the line under it shows **$0.02**) and **This is my answer** in **Your reaction**. Bob's note and the existing **21.gifts** reply stay on screen. **Post** is still enabled.

![21.gifts welcome reaction draft](images/welcome-reaction-draft.png)

### Variant: reaction-submitting

Same draft, with the payment request still in flight. The reply **Post** control is disabled and shows its spinner. The typed sentence and **21** stay in the fields.

![21.gifts welcome reaction submitting](images/welcome-reaction-submitting.png)

### Variant: reaction-pay

The invoice has been minted. The pay sheet slides up over the dimmed thread: **Send to Bob** with Close (`X`) at its right, **₿21** large with **$0.02** under it, then the pay slot. The note stays in the window. The reaction form stays under it, disabled, with **This is my answer** still in the field.

![21.gifts welcome reaction pay](images/welcome-reaction-pay.png)

### Variant: reaction-pay-sheet

The same sheet, with the thread behind it scrolled so the disabled reaction form sits in the middle of the window. The pay slot says **Your 21.gifts wallet is not available here, so this cannot be paid.** No invoice QR on any device, no copy of the reaction in the sheet, and no waiting line. Close sits at the right of the title and is not the top-left back arrow.

![21.gifts welcome reaction pay sheet](images/welcome-reaction-pay-sheet.png)

### Variant: reaction-wallet-pay-preparing

Pinned fixture (`?visual=wallet-pay-preparing`, Playwright builds only, invoice with a `sparkInvoice`). The pay sheet over the dimmed thread (**Send to Bob**, **₿21** large with **$0.02** under it, Close (`X`) at the right of the title) shows the in-app wallet slot, with no invoice QR: a spinner and **Checking your wallet…**.

![21.gifts welcome reaction wallet pay preparing](images/welcome-reaction-wallet-pay-preparing.png)

### Variant: reaction-wallet-pay-confirm

Pinned fixture (`?visual=wallet-pay-confirm`, Playwright builds only, invoice with a `sparkInvoice`). The pay sheet over the dimmed thread (**Send to Bob**, **₿21** large with **$0.02** under it, Close (`X`) at the right of the title) shows the in-app wallet slot, with no invoice QR: the full-width **Send ₿21 · $0.02**, and no fee row for the quoted fee of ₿0.

![21.gifts welcome reaction wallet pay confirm](images/welcome-reaction-wallet-pay-confirm.png)

### Variant: reaction-wallet-pay-paying

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only, invoice with a `sparkInvoice`). The pay sheet over the dimmed thread (**Send to Bob**, **₿21** large with **$0.02** under it, Close (`X`) at the right of the title) shows the in-app wallet slot, with no invoice QR: a spinner and **Paying from your wallet…**, with no waiting line under it.

![21.gifts welcome reaction wallet pay paying](images/welcome-reaction-wallet-pay-paying.png)

### Variant: reaction-wallet-pay-insufficient

Pinned fixture (`?visual=wallet-pay-insufficient`, Playwright builds only, invoice with a `sparkInvoice`). The pay sheet over the dimmed thread (**Send to Bob**, **₿21** large with **$0.02** under it, Close (`X`) at the right of the title) shows the in-app wallet slot, with no invoice QR: the alert that the wallet lacks Bitcoin, then **Still missing: ₿21 · $0.02** (the amount plus the known fee minus the balance; the pin shows the full amount), then the full-width secondary **Add Bitcoin**. No address and no QR in the sheet.

![21.gifts welcome reaction wallet pay insufficient](images/welcome-reaction-wallet-pay-insufficient.png)

### Variant: reaction-wallet-pay-unconfirmed

Pinned fixture (`?visual=wallet-pay-unconfirmed`, Playwright builds only, invoice with a `sparkInvoice`). The pay sheet over the dimmed thread (**Send to Bob**, **₿21** large with **$0.02** under it, Close (`X`) at the right of the title) shows the in-app wallet slot, with no invoice QR: the neutral not-confirmed-yet sentence.

![21.gifts welcome reaction wallet pay unconfirmed](images/welcome-reaction-wallet-pay-unconfirmed.png)

### Variant: reaction-pay-kept

The same sheet, with the thread behind it scrolled so the reaction form sits at the top of the window. The form keeps **This is my answer** in the disabled **Your reaction** field and **21** in the disabled **Amount** field; the sheet repeats neither.

![21.gifts welcome reaction pay kept](images/welcome-reaction-pay-kept.png)

### Variant: reaction-error

The payment request failed. The alert says **Could not post your message**. The typed sentence is still in the field, and no pay sheet is open.

![21.gifts welcome reaction error](images/welcome-reaction-error.png)

### Variant: reaction-deleted

The payment request failed because the note was deleted. The alert says **This note was deleted.**, the typed sentence is still in the field, and no pay sheet is open.

![21.gifts welcome reaction deleted](images/welcome-reaction-deleted.png)

### Variant: reaction-rate-limit

The payment request was rate-limited. The alert says **Too many messages. Please wait a moment and try again.** The typed sentence is still in the field.

![21.gifts welcome reaction rate limit](images/welcome-reaction-rate-limit.png)

### Variant: reaction-author-wallet

The payment request failed because Bob's wallet cannot receive it (the api answers with `code` `cannot_receive`). The alert says **The author's wallet cannot receive this Bitcoin payment**. The typed sentence is still in the field, and no pay sheet is open.

![21.gifts welcome reaction author wallet](images/welcome-reaction-author-wallet.png)

### Variant: reaction-paid

The payment was detected. Ada's reply **This is my answer** is in the thread, and the composer is empty again.

![21.gifts welcome reaction paid](images/welcome-reaction-paid.png)

### Variant: quoted-note

Signed-in founder Cyrill, living-room laws dismissed, Active. Only Riana Rosello's paid 21-sat verified note is in the list; the card is expanded. Cyrill's reply shows `just for information:` and a nested technical-note post (photo, caption starting **A Quick Technical Note**, Founder pill, ₿43). The raw `https://21.gifts/messages/d8cd22dd-d5c4-46a8-82ed-38b4d2f551ec` URL is not visible.

![21.gifts welcome quoted note](images/welcome-quoted-note.png)

### Variant: copy

Click **Copy link to this note** — control sets `data-copied` after writing `origin /l/<8 hex>` (first group of that note id) to the clipboard.

![21.gifts welcome copy](images/welcome-copy.png)

### Variant: reply-copy

Signed-in `/welcome` on the default filter; expand Ada's note to show its reply.

- **Trigger:** Click **Copy link to this reply** on a nested reply.
- **Result:** The control sets `data-copied` on that reply's own button after writing the reply's own `origin /l/<8 hex>` (first group of that reply id) permalink to the clipboard — the note's own copy button is unaffected.
- **Scope:** Every reply row has this control regardless of whether Gift or moderator delete are also visible on that row.

![21.gifts welcome reply copy](images/welcome-reply-copy.png)

### Variant: translate

Signed-in `/welcome` with one paid German note. **Translate** is visible in the footer icon row with react / copy. English notes on other fixtures still hide it.

![21.gifts welcome translate](images/welcome-translate.png)

### Variant: translate-loading

Same German note after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts welcome translate loading](images/welcome-translate-loading.png)

### Variant: translate-done

Same German note after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts welcome translate done](images/welcome-translate-done.png)

### Variant: translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts welcome translate hidden](images/welcome-translate-hidden.png)

### Variant: translate-error

Same German note after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts welcome translate error](images/welcome-translate-error.png)

### Variant: heart-needs-balance

Same signed-in German note after opening `?visual=heart-needs-balance` (a ready wallet below the stored heart amount) and clicking Send ₿1. No press and no **+1**; nothing is sent. Copy **A Bitcoin balance is required for this.**

![21.gifts welcome heart needs balance](images/welcome-heart-needs-balance.png)

### Variant: heart-cannot-receive

Signed-in note by another member after opening `?visual=heart-cannot-receive` (Playwright builds only) and clicking Send ₿1. The api refused the heart because the author cannot receive (`cannot_receive`), so the tap is rolled back and the catalog line **The author's wallet cannot receive this Bitcoin payment** shows under the heart, in the place of the balance-required line.

A heart invoice refused with `credit_closed` uses that same inline alert position and the localized **This loan is no longer collecting and cannot receive more money.** copy instead of the generic payment error.

![21.gifts welcome heart cannot receive](images/welcome-heart-cannot-receive.png)

### Variant: heart-cannot-receive-refreshed

The heart-cannot-receive state on Erin's note. After the refused heart, a refresh reports that the author cannot receive yet (`authorCanReceive: false`). The heart and its count show disabled with **Can't receive yet**, and the line **The author's wallet cannot receive this Bitcoin payment** stays under the heart until the next tap.

![21.gifts welcome heart cannot receive refreshed](images/welcome-heart-cannot-receive-refreshed.png)

### Variant: heart-cannot-receive-older-api

The heart-cannot-receive state on Erin's note, refreshed by an older api that sends `payable: false` without `authorCanReceive`. The heart is gone, there is no **Can't receive yet** label, and the line **The author's wallet cannot receive this Bitcoin payment** stays until the next tap.

![21.gifts welcome heart cannot receive older api](images/welcome-heart-cannot-receive-older-api.png)

### Variant: heart-paid

Same signed-in German note after opening `?visual=heart-paid` and clicking Send ₿1. The filled heart and **+1** that every tap shows are held for the shot.

![21.gifts welcome heart paid](images/welcome-heart-paid.png)

### Variant: note-truncated

Signed-in `/welcome` with one paid note whose body is longer than 560 characters. Collapsed 280-character preview, ellipsis, and **Show more** are visible; the distinctive tail is hidden.

![21.gifts welcome note truncated](images/welcome-note-truncated.png)

### Variant: note-whole

Signed-in `/welcome` with one paid note longer than the 280-character preview and at most 560 characters. The whole body is visible, including the distinctive tail. **Show more** is absent.

![21.gifts welcome note whole](images/welcome-note-whole.png)

### Variant: note-video-paused

Signed-in /welcome with one note whose text is **A clip** and whose picture is a video. The play button and the fullscreen button sit on that picture. The picture is centered.

![21.gifts welcome note video paused](images/welcome-note-video-paused.png)

### Variant: note-video-playing

Same note after **Play**. The play button is gone. The fullscreen button stays on the picture.

![21.gifts welcome note video playing](images/welcome-note-video-playing.png)

### Variant: translate-long-loading

Signed-in `/welcome` with one paid German note longer than 560 characters. After clicking **Translate** while POST `/translate` hangs, the original body is fully visible, including its tail, **Show more** is gone, and the control is busy.

![21.gifts welcome translate long loading](images/welcome-translate-long-loading.png)

### Variant: translate-long-done

Same long German note after a successful translation. The translated body is fully visible, including its tail. **Show more** is absent. The Languages icon is named **Show original**.

![21.gifts welcome translate long done](images/welcome-translate-long-done.png)

### Variant: new-posts

Visitor is scrolled down the forum list. A silent refresh found a newer note id. Labeled **New posts** pill is visible; the new note text is not yet in the list.

![21.gifts welcome new posts](images/welcome-new-posts.png)

### Variant: moderator-appointed

Signed-in member with an unread `moderator_appointed` notification. Labeled **You are a moderator** pill is visible under the frame header. Idle screenshots omit the pill. When **New posts** is also shown, this pill stays at `top-2` and **New posts** moves to `top-14` (not a separate variant).

![21.gifts welcome moderator appointed](images/welcome-moderator-appointed.png)

### Variant: photo

On **All** (unpaid photo-only notes are hidden on Active): photo-only forum row from Ada with inline image (**Photo from Ada**), and the **+** that opens the writer (no composer on the page).

![21.gifts welcome photo](images/welcome-photo.png)

### Variant: photos

On **All**: photo-only forum row from Ada with two stills (**Photo from Ada** twice, `photoCount: 2`) in `ForumPhotoGallery` (horizontal snap row, `data-scroll-x`, 88% peek, `1/2` chip, dots), and the **+** that opens the writer (no composer on the page).

![21.gifts welcome photos](images/welcome-photos.png)

### Variant: photo-and-text

After a successful post of caption **Hello with this photo.** plus a JPEG: the row shows **Photo from Ada**, then that text below the photo; the successful post closed the writer and cleared its draft, and the **+** is back.

![21.gifts welcome photo and text](images/welcome-photo-and-text.png)

### Variant: photos-and-text

On **All**: forum row from Ada with two stills (**Photo from Ada**) in `ForumPhotoGallery` (horizontal snap row, `data-scroll-x`, 88% peek, `1/2` chip, dots) and caption **Hello with these photos.** below the photos; the successful post closed the writer, and the **+** is back.

![21.gifts welcome photos and text](images/welcome-photos-and-text.png)

### Variant: composer-text

Typed caption **Caption before attaching a photo.** in the composer; no preview yet; camera + attach row, then textarea + Post idle.

![21.gifts welcome composer text](images/welcome-composer-text.png)

### Variant: keyboard-viewport

Signed-in `/welcome` with the writer open and its text field focused while `visualViewport.height` is 60% of `innerHeight` and `offsetTop` is 15% (iPhone Safari software-keyboard geometry). The AppShell frame matches that visible height. It does not stay at `innerHeight`, so the page does not scroll under the frame. The writer ends at the frame's bottom edge, so it shrinks with the frame.

![21.gifts welcome keyboard viewport](images/welcome-keyboard-viewport.png)

### Variant: writer

Signed-in `/welcome` on a touch device after a tap on the **+**: the writer under the header row with the centred title **Send a post**, the **Send a post** / **Ask for money** pill, and the Post composer: the photo icon row with **Take a photo**, **Add a photo or video** and **Add a place**, and below it the focused text field **Write a message** with **Post** on its right. The feed and **Receive** / **Send** are covered; the top-left arrow closes the writer.

![21.gifts welcome writer](images/welcome-writer.png)

### Variant: writer-ask

The writer after a tap on **Ask for money**: the title reads **Ask for money**, and the first Ask step (**How much?**) replaces the Post composer.

![21.gifts welcome writer on Ask for money](images/welcome-writer-ask.png)

### Variant: writer-validation-error

The writer after a tap on **Post** with an empty text field: **Enter a message or add a photo or video** shows under the composer, and the writer stays open.

![21.gifts welcome writer with the empty-post error](images/welcome-writer-validation-error.png)

### Variant: writer-place-open

The writer after a tap on **Add a place**: the place panel opens under the composer (in the test build without a map key it says **The map is not available.**).

![21.gifts welcome writer with the place panel open](images/welcome-writer-place-open.png)

### Variant: composer-photo

JPEG preview (**Selected photo**) and **Remove photo**; textarea empty.

![21.gifts welcome composer photo](images/welcome-composer-photo.png)

### Variant: place

One unpaid note on **All** with a place. The card shows a MapPin link **Happyland** to `/shops?pin=m-place#map`.

![21.gifts welcome place](images/welcome-place.png)

### Variant: place-coords

One unpaid note on **All** whose place has no label. The card shows a MapPin link **14.60000, 120.98000** to `/shops?pin=m-place#map`. The same link is what a member profile and your own profile show on a top-level note.

![21.gifts welcome place coordinates](images/welcome-place-coords.png)

### Variant: composer-place

**Add a place** is open as a dialog and the map key is empty, so it says
**The map is not available.** The pinned **Use this place** control is visible and disabled.

![21.gifts welcome composer place](images/welcome-composer-place.png)

### Variant: composer-place-too-long

**Add a place** is open and the map key is empty. The place name is longer than 80 characters. **Keep the place name to 80 characters** sits under the field, and **Use this place** stays off. Needle `Keep the place name to 80 characters`.

![21.gifts welcome composer place too long](images/welcome-composer-place-too-long.png)

### Variant: composer-place-controls

**Add a place** is open and the map key is empty. The place name is short and contains a control character. **The place name cannot include control characters** sits under the field, and **Use this place** stays off. Needle `The place name cannot include control characters`.

![21.gifts welcome composer place controls](images/welcome-composer-place-controls.png)

### Variant: composer-place-map

**Add a place** is open as a dialog with a map key. The map frame is visible; **Use this place** is
pinned below it and disabled until the map is clicked.

![21.gifts welcome composer place map](images/welcome-composer-place-map.png)

### Variant: composer-place-confirm

**Add a place** is open as a dialog with a map. A click has set a pin, **Place name** is **Stall**,
and **Use this place** is visible and enabled. The pin is not confirmed yet.

![21.gifts welcome composer place confirm](images/welcome-composer-place-confirm.png)

### Variant: composer-place-set

A confirmed pin **Stall** shows on a line of its own between the photo row and the text field, with **Remove place** at its right end. It does not cover the text field or **Post**. The panel is closed.

![21.gifts welcome composer place set](images/welcome-composer-place-set.png)

### Variant: composer-place-reopen

After **Stall** was confirmed and the dialog closed, **Add a place** was pressed again. The
**Add a place** dialog is open with that pin and the icon-only **Remove place** button in its footer.

![21.gifts welcome composer place reopen](images/welcome-composer-place-reopen.png)

### Variant: composer-place-pending

**Add a place** is open as a dialog, the key has arrived, and the map script has not loaded.
**Loading the map.** is where the map would be. The place name field and disabled **Use this
place** control are visible. **The map is not available.** is not shown.

![21.gifts welcome composer place pending](images/welcome-composer-place-pending.png)

### Variant: composer-place-unlabeled

**Add a place** is open as a dialog with a map. A click has set a pin and the place name is still
empty. **Use this place** is visible and enabled.

![21.gifts welcome composer place unlabeled](images/welcome-composer-place-unlabeled.png)

### Variant: composer-place-set-coords

A confirmed pin with no name shows as **14.50000, 120.90000** on a line of its own between the photo row and the text field, with **Remove place** at its right end. The panel is closed.

![21.gifts welcome composer place set coordinates](images/welcome-composer-place-set-coords.png)

### Variant: composer-photos

Two JPEG previews (**Selected photo**) and per-index **Remove photo**; textarea empty.

![21.gifts welcome composer photos](images/welcome-composer-photos.png)

### Variant: composer-photo-and-text

Preview plus caption **Caption with selected photo.**, ready to Post.

![21.gifts welcome composer photo and text](images/welcome-composer-photo-and-text.png)

### Variant: composer-photos-and-text

Two JPEG previews plus caption **Caption with selected photos.**, ready to Post.

![21.gifts welcome composer photos and text](images/welcome-composer-photos-and-text.png)

### Variant: composer-video

MP4 preview in the composer and **Remove video**; textarea empty.

![21.gifts welcome composer video](images/welcome-composer-video.png)

### Variant: composer-video-and-text

Video preview plus caption **Caption with selected video.**, ready to Post.

![21.gifts welcome composer video and text](images/welcome-composer-video-and-text.png)

### Variant: composer-text-after-remove

After **Remove photo**, caption **Caption kept after removing photo.** remains; preview gone.

![21.gifts welcome composer text after remove](images/welcome-composer-text-after-remove.png)

### Variant: preparing-photo

Attach in flight (Post disabled + spinner, no preview yet). Native file picker is OS chrome and is not a variant.

![21.gifts welcome preparing photo](images/welcome-preparing-photo.png)

### Variant: preparing-photo-and-text

Same spinner, caption **Caption while the photo is preparing.** already in the textarea.

![21.gifts welcome preparing photo and text](images/welcome-preparing-photo-and-text.png)

### Variant: posting-photo-and-text

Post in flight: spinner on **Post**, composer disabled, preview and caption **Caption while the post is in flight.** still shown.

![21.gifts welcome posting photo and text](images/welcome-posting-photo-and-text.png)

### Variant: photo-loading

Forum row for Ada with caption **Caption waiting for the photo to load.** and `hasPhoto`. The still is already an `<img>` whose `src` is `/messages/{id}/photo.jpg` while the bytes load. A failed load removes that img, so the row is text-only — not a separate variant.

![21.gifts welcome photo loading](images/welcome-photo-loading.png)

### Variant: error-unsupported

Attach a GIF → **Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video**.

![21.gifts welcome error unsupported](images/welcome-error-unsupported.png)

### Variant: error-unsupported-with-text

Same alert with caption **Caption with an unsupported photo.** still in the composer.

![21.gifts welcome error unsupported with text](images/welcome-error-unsupported-with-text.png)

### Variant: error-too-large

Encoded JPEG over 1 MB → **Keep photos under 1 MB and videos under 32 MB**.

![21.gifts welcome error too large](images/welcome-error-too-large.png)

### Variant: error-too-many

Eleven files → **You can add up to 10 photos**.

![21.gifts welcome error too many](images/welcome-error-too-many.png)

### Variant: error-too-large-with-text

Same alert with caption **Caption with a photo that is too large.** still in the composer.

![21.gifts welcome error too large with text](images/welcome-error-too-large-with-text.png)

### Variant: error-too-many-with-text

Same 11-file tooMany alert with caption **Caption with too many photos.** still in the composer.

![21.gifts welcome error too many with text](images/welcome-error-too-many-with-text.png)

### Variant: error-request-photo-and-text

POST fails after caption+JPEG → **Could not post your message**; preview and caption remain.

![21.gifts welcome error request photo and text](images/welcome-error-request-photo-and-text.png)

### Variant: error-shop-elsewhere

A verified member types **Cafe Luna is open every day. #21GiftsShop** in the living-room composer.
The live hint **Shop notes need the shop name and full address. Post this shop from Shops.** appears
directly under the composer without an alert role, the textarea is marked invalid and described by
the hint, and **Post** is disabled. No POST request is sent.

![21.gifts welcome shop elsewhere error](images/welcome-error-shop-elsewhere.png)

### Variant: menu-open

Open **Menu** top-right → Menu starts with the account header (photo or initial, name, @username, balance), then Home, Balance, Shops, Point of sale, Profile, Grants, Account security, Settings, Living room rules, Habit-Tracker, Trust Chain, Statistics, Notifications, Messages, Contact, optional Install, Log out, then a quiet **Version {version}** line (`app.version`)). Profile is one line (User + Profile; no given or received amounts). Notifications shows an unread count on the right only when `unreadCount` > 0 (Ada’s default shot is 0, so no count). Messages shows a count on the right only when inbox unread > 0; Ada’s default shots are 0 so no number. Ada’s default welcome-menu shot shows Profile with no amounts. Living room rules and Contact each have an icon, optional **Install app** when an install offer exists, Log out, then a quiet **Version {version}** line (`app.version`). Language, theme, and number format live on `/settings`, not in this Menu. The Profile link’s accessible name is Profile. Tapping the account header's photo or initial, or its name or @username, also opens `/profile` and closes the Menu (one link, accessible name **Open your profile** followed by the name and @username); the balance in its top-right corner still opens `/wallet`. Other accessible names are unchanged. No English / Deutsch / Español / Filipino option rows. No native language select.
![21.gifts welcome menu](images/welcome-menu.png)

### Variant: menu-lifted

Open **Menu** on a wide frame whose window is too short for the ordinary dropdown but still tall enough for the compact menu once it moves up. The panel is a fixed 18rem overlay. Its top stays inside the window, it does not scroll, and **Habit-Tracker** and **Log out** stay on screen. This is not the narrow sheet.

![21.gifts welcome menu lifted](images/welcome-menu-lifted.png)

### Variant: menu-tall-sheet

Open **Menu** on a wide frame shorter than the compact menu even with its top on the window. The wide menu uses the same full-width sheet as a narrow frame. The page underneath is hidden. The sheet scrolls inside its own border, as on a phone, so the lower rows come into view while the page behind stays put.

![21.gifts welcome menu tall sheet](images/welcome-menu-tall-sheet.png)

### Variant: menu-header-balance

The open Menu with the wallet open (pin `?visual=balance-ready`): the account header shows the balance **₿21'000** with its fiat small in the top-right corner, a link to `/wallet`.

![21.gifts welcome menu header balance](images/welcome-menu-header-balance.png)

### Variant: menu-header-no-rate

The open Menu with the wallet open (pin `?visual=balance-ready`) while the spot rate cannot be read: the balance **₿21'000** shows only the Bitcoin figure, without a fiat line.

![21.gifts welcome menu header without a rate](images/welcome-menu-header-no-rate.png)

### Variant: menu-header-connecting

The open Menu while the wallet opens (pin `?visual=balance-connecting`): two skeleton bars hold the balance corner (`role="status"`, **Opening your wallet…**).

![21.gifts welcome menu header connecting](images/welcome-menu-header-connecting.png)

### Variant: menu-header-refreshing

The open Menu while the wallet still syncs and this browser kept its last balance (pin `?visual=balance-refreshing`): the corner shows **₿21'000** with its fiat and a small spinner left of it.

![21.gifts welcome menu header refreshing](images/welcome-menu-header-refreshing.png)

### Variant: menu-header-photo

The open Menu for a member with a profile photo: the round photo replaces the initial at the start of the account header. Together with the name it is one link to `/profile`.

![21.gifts welcome menu header photo](images/welcome-menu-header-photo.png)

### Variant: menu-sheet-end

The open Menu scrolled to its end. On a phone the Menu is a sheet that stops above the bottom of the page frame and scrolls inside its own border, so the last rows (**Log out** and the **Version {version}** line) come into view while the page behind stays put; on a desktop the panel is short enough to show whole.

![21.gifts welcome menu sheet end](images/welcome-menu-sheet-end.png)

### Variant: menu-unread

Open **Menu** with `unreadCount` 3 stubbed on `GET /forum/notifications` → Notifications shows **3** on the right (`nav.notificationsUnread`, accessible name Notifications, 3 unread). Messages shows a count on the right only when inbox unread > 0; Ada’s default inbox unread is 0 so no number. Other Menu rows match `menu-open`. The installed PWA home-screen badge is the sum of notification unread, inbox unread, and staff-room unread (0 or 1). The Menu still splits the counts (Notifications vs Messages vs Moderation).

![21.gifts welcome menu unread](images/welcome-menu-unread.png)

### Variant: menu-inbox-unread

Open **Menu** with two unread inbox rows stubbed on `GET /conversations` → Messages shows **2** on the right (`nav.inboxUnread`, accessible name Messages, 2 unread). Notifications stay at count 0. Other Menu rows match `menu-open`.

![21.gifts welcome menu inbox unread](images/welcome-menu-inbox-unread.png)

### Variant: menu-moderation-unread

Staff (moderator) Open **Menu** with `GET /conversations/moderator-group` stubbed unread true → Moderation shows **1** on the right (`nav.moderateUnread`, accessible name Moderation, 1 unread). Notifications and Messages stay at count 0. **Statistics** is already on the member menu (no unread count, immediately after Trust Chain). The only staff extra versus `menu-open` is **Moderation**.

![21.gifts welcome menu moderation unread](images/welcome-menu-moderation-unread.png)

### Variant: menu-staff

Staff (moderator) in a standalone display, so **Install app** is absent. Open **Menu**. Rows: **Home**, **Balance**, **Shops**, **Point of sale**, **Profile**, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Moderation** with no unread count, **Notifications**, **Messages**, **Contact**, **Log out**, then **Version dev**.

![21.gifts welcome menu staff](images/welcome-menu-staff.png)

### Variant: menu-director

A director (role `director`: a member of the closed Moderators group without any moderator permission) in a standalone display, so **Install app** is absent. Open **Menu**. Rows: **Home**, **Balance**, **Shops**, **Point of sale**, **Profile**, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Moderators chat group** (lucide `Users`, `/moderate/group`) with no unread count, **Notifications**, **Messages**, **Contact**, **Log out**, then **Version dev**. The group row sits where staff see **Moderation**; a director gets no **Moderation** row, because `/moderate` is the staff hub and stays forbidden for a director, so the row opens the group directly. Staff keep `menu-staff` and never get this row.

![21.gifts welcome menu director](images/welcome-menu-director.png)

### Variant: menu-director-unread

The director's open **Menu** with `GET /conversations/moderator-group` stubbed unread true → **Moderators chat group** shows **1** on the right (`moderate.groupUnread`, accessible name Moderators chat group, 1 unread). The count is the staff-room unread only; a director never fetches open proposals. Other rows match `menu-director`.

![21.gifts welcome menu director unread](images/welcome-menu-director-unread.png)

### Variant: pay-composer

Empty forum, basis account posts **Hello gifts**. The 1-sat compose invoice stays on the composer (`payHost` `'composer'`), not on a listed note. The pay sheet slides up over the writer, which stays open behind the dimmed page: **Pay to post**, **₿1** large with its fiat under it, and the in-app wallet pay slot (here **Your 21.gifts wallet is not available here, so this cannot be paid.**, because this build has no wallet configured) on every device, with no invoice QR and no waiting line.

![21.gifts welcome pay composer](images/welcome-pay-composer.png)

### Variant: composer-wallet-pay-preparing

Pinned fixture (`?visual=wallet-pay-preparing`, Playwright builds only, posting-fee invoice with a `sparkInvoice`). After **Post** on a new note, the pay sheet over the writer (**Pay to post**, **₿1** large with its fiat under it) shows the in-app wallet slot, with no invoice QR: a spinner and **Checking your wallet…**.

![21.gifts welcome composer wallet pay preparing](images/welcome-composer-wallet-pay-preparing.png)

### Variant: composer-wallet-pay-confirm

Pinned fixture (`?visual=wallet-pay-confirm`, Playwright builds only, posting-fee invoice with a `sparkInvoice`). After **Post** on a new note, the pay sheet over the writer (**Pay to post**, **₿1** large with its fiat under it) shows the in-app wallet slot, with no invoice QR: the full-width **Pay ₿1 and post**, with no fee row for the quoted fee of ₿0 (the posting fee of a new post or reply pays and posts in one tap; a gift says **Send {amount}**).

![21.gifts welcome composer wallet pay confirm](images/welcome-composer-wallet-pay-confirm.png)

### Variant: composer-wallet-pay-paying

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only, posting-fee invoice with a `sparkInvoice`). After **Post** on a new note, the pay sheet over the writer (**Pay to post**, **₿1** large with its fiat under it) shows the in-app wallet slot, with no invoice QR: a spinner and **Paying from your wallet…**, with no waiting line.

![21.gifts welcome composer wallet pay paying](images/welcome-composer-wallet-pay-paying.png)

### Variant: composer-wallet-pay-insufficient

Pinned fixture (`?visual=wallet-pay-insufficient`, Playwright builds only, posting-fee invoice with a `sparkInvoice`). After **Post** on a new note, the pay sheet over the writer (**Pay to post**, **₿1** large with its fiat under it) shows the in-app wallet slot, with no invoice QR: the alert that the wallet lacks Bitcoin, then **Still missing:** with the amount plus the known fee minus the balance in ₿ and fiat (the pin shows the full amount), then the full-width secondary **Add Bitcoin**, which closes the writer and the sheet and opens Receive over the forum. No address and no QR in the sheet.

![21.gifts welcome composer wallet pay insufficient](images/welcome-composer-wallet-pay-insufficient.png)

### Variant: composer-wallet-pay-unconfirmed

Pinned fixture (`?visual=wallet-pay-unconfirmed`, Playwright builds only, posting-fee invoice with a `sparkInvoice`). After **Post** on a new note, the pay sheet over the writer (**Pay to post**, **₿1** large with its fiat under it) shows the in-app wallet slot, with no invoice QR: the neutral not-confirmed-yet sentence.

![21.gifts welcome composer wallet pay unconfirmed](images/welcome-composer-wallet-pay-unconfirmed.png)

### Variant: pay-sheet-success

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only, posting-fee invoice with a `sparkInvoice`), with the page clock held. The posting fee for **Hello gifts** went out, so the payment flow closed the sheet, not the member: in place of the pay step the sheet shows its success step, a green check, **Paid and posted** and **₿1** large with its fiat under it, with no button. The writer has closed and the forum behind the dimmed page shows **All** with the new post. After 1.4 s the sheet slides away; a tap on the dimmed page or Escape lets it go at once. A gift says **Sent to {name}**, a loan **Lent to {name}**, and a payment without a name **Sent**.

![21.gifts welcome pay sheet success](images/welcome-pay-sheet-success.png)

### Variant: pay-amount

Payable reply after **Show reactions**, Gift opened, amount filled, not submitted. Amount CTA is **Continue** (`forum.payContinue`) on every user-agent. Live equivalent in the preferred fiat (no picker). No error and no pay sheet yet. The post itself does not show Send Bitcoin.

![21.gifts welcome pay amount](images/welcome-pay-amount.png)

### Variant: wallet-pay-unavailable

Payable reply, Gift amount submitted, live (no pin). The pay sheet slides up over the dimmed forum: **Send to Carol** with Close (`X`) at its right, not Back, **₿21** large with **$0.02** under it, then the sentence **Your 21.gifts wallet is not available here, so this cannot be paid.**, because this build has no wallet configured. The amount box stays in Carol's reply card behind it, disabled. No waiting line, no invoice QR and no button to another wallet app, on desktop and on a smartphone alike.

![21.gifts welcome wallet pay unavailable](images/welcome-wallet-pay-unavailable.png)

### Variant: pay-rate-loading

Payable reply after **Show reactions**. **Gift** is open, the amount is **1.00** USD, and **Continue** was pressed while the gift-day rate was still loading. The sheet shows **The USD exchange rate is still loading.** **Continue** is disabled. The filled amount before that press does not cover this.

![21.gifts welcome pay rate loading](images/welcome-pay-rate-loading.png)

### Variant: reply-rate-loading

**Show reactions** is open. The reaction amount is **1.00** USD, and **Post** was pressed while the gift-day rate was still loading. The composer shows **The USD exchange rate is still loading.** **Post** is disabled. The quiet amount before that press does not cover this.

![21.gifts welcome reply rate loading](images/welcome-reply-rate-loading.png)

### Variant: wallet-pay-preparing

Pinned fixture (`?visual=wallet-pay-preparing`, Playwright builds only). The same sheet (**Send to Carol**, **₿21**, **$0.02**) while the wallet connects, setup finishes, or the slot reads the fee: spinner and **Checking your wallet…**.

![21.gifts welcome wallet pay preparing](images/welcome-wallet-pay-preparing.png)

### Variant: wallet-pay-confirm

Pinned fixture (`?visual=wallet-pay-confirm`, Playwright builds only). The same sheet with the full-width primary **Send ₿21 · $0.02**, with no fee row for the quoted fee of ₿0 (a fee above ₿0 shows **Fee {amount}** with the default fiat above the button). No invoice QR and no button to another wallet app.

![21.gifts welcome wallet pay confirm](images/welcome-wallet-pay-confirm.png)

### Variant: wallet-pay-paying

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only). The same sheet with a spinner and **Paying from your wallet…**; there is no waiting line. When the existing long-poll sees the payment, the sheet shows its success step (green check, **Sent to Carol**, the amount) for about 1.4 s, then slides away (the same success step as `pay-sheet-success`, here **Sent to Carol**).

![21.gifts welcome wallet pay paying](images/welcome-wallet-pay-paying.png)

### Variant: wallet-pay-insufficient

Pinned fixture (`?visual=wallet-pay-insufficient`, Playwright builds only). The same sheet with the alert **Your wallet does not have enough Bitcoin for this payment.**, then **Still missing: ₿21 · $0.02** (the amount plus the known fee minus the balance; the pin shows the full amount), then the full-width secondary **Add Bitcoin**. No address and no QR in the sheet. The pin counts the wallet as ready, so **Receive** / **Send** sit at the bottom of the forum behind the dimmed page. **Add Bitcoin** closes the sheet and opens Receive over the forum. While this view shows, the slot reads the synced balance every 4 s, also when the wallet reports no payment; once the balance covers amount and the known fee, the slot prepares again and stops at **Send ₿21 · $0.02** (`wallet-pay-confirm`). It never pays without that tap.

![21.gifts welcome wallet pay insufficient](images/welcome-wallet-pay-insufficient.png)

### Variant: wallet-pay-failed

Pinned fixture (`?visual=wallet-pay-failed`, Playwright builds only). The wallet could not connect or could not prepare this payment: the same sheet with the alert **Your wallet could not prepare this payment. Please try again.** and a full-width secondary **Try again**, which reconnects or prepares again. No invoice QR and no button to another wallet app.

![21.gifts welcome wallet pay failed](images/welcome-wallet-pay-failed.png)

### Variant: wallet-pay-setup-failed

Pinned fixture (`?visual=wallet-pay-setup-failed`, Playwright builds only). The account still needs wallet verification and its background setup exhausted all quiet retries. In the pay sheet, the pay slot shows the alert **Your wallet could not be set up yet.** (`walletSetup.error`) followed by a secondary **Try again** button under it. The sheet stays open; there is no invoice QR, button to another wallet app, or page-covering setup UI.

![21.gifts welcome wallet pay setup failed](images/welcome-wallet-pay-setup-failed.png)

### Variant: wallet-pay-unconfirmed

Pinned fixture (`?visual=wallet-pay-unconfirmed`, Playwright builds only). 60 seconds after a send (failed, timed out, or sent) without a confirmation that closed the sheet: the same sheet with the neutral sentence **This payment is not confirmed yet. Check your balance again later.** No alert and no retry.

![21.gifts welcome wallet pay unconfirmed](images/welcome-wallet-pay-unconfirmed.png)

### Variant: pay-author-wallet

Payable reply, Gift amount submitted, but the author's wallet cannot mint a zap invoice. The amount box stays as it was and shows **The author's wallet cannot receive this Bitcoin payment**. Amount CTA is **Continue** (`forum.payContinue`) on every user-agent. No pay sheet opens.

![21.gifts welcome pay author wallet](images/welcome-pay-author-wallet.png)

### Variant: author-cannot-receive

A note by a member who has no verified wallet yet (`authorCanReceive: false`). The action row shows the small muted label **Can't receive yet** before the heart, and the heart with its count is disabled, so nobody starts a payment that can only fail.

![21.gifts welcome author cannot receive](images/welcome-author-cannot-receive.png)

### Variant: author-cannot-receive-open

The same note after **Show reactions**. The reaction **Amount** field is disabled (text still posts), and a reply by another member who cannot receive yet shows **Can't receive yet** with a disabled **Send Bitcoin** gift that opens no sheet.

![21.gifts welcome author cannot receive open](images/welcome-author-cannot-receive-open.png)

### Variant: pay-deleted

Payable reply, Gift amount submitted, but the note was deleted. The amount box stays as it was and shows **This note was deleted.** No pay sheet opens.

![21.gifts welcome pay deleted](images/welcome-pay-deleted.png)

### Variant: role-hint

Carol's **Verified** tag clicked; the explanation under that card header is visible (**A moderator has met this person in real life and confirmed they are real.**). Bob stays without a pill; Ada still shows **Moderator**.

![21.gifts welcome role hint](images/welcome-role-hint.png)

### Variant: overlay-wallet

Named member with living-room rules agreed whose wallet is not set up (the api lists `lightning-address` as missing). Composer filled, **Post** clicked. `RequirementsOverlay` dialog **Your wallet is not set up** with the sentence **Gifts and posts need your own 21.gifts wallet, and it is not set up yet. Open your wallet to set it up.** and the labeled link **Open your wallet** to `/wallet`. No form and no **Skip**. Close (X) is present.

![21.gifts welcome overlay wallet](images/welcome-overlay-wallet.png)

### Variant: overlay-username

Named member with living-room rules agreed and no username. Composer filled, **Post** clicked. `RequirementsOverlay` dialog **Add your 21.gifts name** with `UsernameForm variant=overlay`. No **Skip**. Close (X) is present.

![21.gifts welcome overlay username](images/welcome-overlay-username.png)

### Variant: overlay-introduce

Named member with living-room rules agreed and `hasPosted` false. After login on `/welcome` (the only screen that shows it), `IntroduceYourselfOverlay` dialog **Introduce yourself** with body copy and **Write an introduction**. Close (X) is icon-only.

- **Actions:** Close dismisses this mount only. **Write an introduction** (`Button` `type="button"` `size="lg"`) dismisses the overlay, opens the writer and focuses its text field (`requestForumCompose` / `FORUM_COMPOSE_EVENT`). It stays on `/welcome`; the dialog never opens on `/wallet`, the point of sale, the profile, messages, or the setup flow.

![21.gifts welcome overlay introduce](images/welcome-overlay-introduce.png)

### Variant: overlay-social-recovery

Admitted grant member who has posted and has no Social Recovery yet (`socialRecoverySetUp` false). On `/welcome`, the only screen that shows it, `SocialRecoveryPromptOverlay` dialog **Social Recovery for your grant** with its body and **Secure my account**. Close (X) is icon-only.

- **Actions:** Close dismisses it for this visit; it shows again on the next visit while Social Recovery is missing. **Secure my account** (`Button` `type="button"` `size="lg"`) closes it and opens `/settings/social-recovery` without a page load. When **Introduce yourself** also applies, that dialog comes first, and this one shows in the same visit once that dialog is closed, by its Close or by **Write an introduction** (which also opens the writer under this one).

![21.gifts welcome overlay Social Recovery](images/welcome-overlay-social-recovery.png)

### Variant: overlay-external-link

Named member with living-room rules dismissed and a paid forum note whose body is `New:` plus `https://example.com/phish`. Clicking that URL opens `ExternalLinkWarning` dialog **Open external link?** with the catalog body, the destination URL as `break-all` text, labeled **Open link**, and icon-only Close. Internal 21.gifts URLs on the same board do not open this overlay.

- **Actions:** Close dismisses without opening. **Open link** (`Button` `type="button"` `size="lg"`) confirms and hands the https URL to `openInSystemBrowser`.

![21.gifts welcome overlay external link](images/welcome-overlay-external-link.png)

### Variant: shop-tag

Ada's paid note includes `#21GiftsShop`. The card shows a `#Shop` pill linking to `/shops` and the visible body hides the raw hashtag. Other welcome chrome matches default.

![21.gifts welcome shop-tag](images/welcome-shop-tag.png)

### Variant: shop-edit

A moderator session. One top-level shop note **Cafe Luna**. The footer shows **Edit shop note** after copy. The editor is closed.

![21.gifts welcome shop edit](images/welcome-shop-edit.png)

### Variant: shop-edit-open

A moderator clicked **Edit shop note** on Cafe Luna. Step **1 / 5 · Photos** is open and **History** says there are no edits yet. The photo step dismisses with an icon-only Close (X). Its accessible name is Cancel. There is no visible Cancel word.

![21.gifts welcome shop edit open](images/welcome-shop-edit-open.png)

### Variant: shop-edit-photos-unsupported

Step **1 / 5 · Photos** is open after an unsupported file was selected. The picker shows
**Use a JPEG, PNG, or WebP photo** and no new preview.

![21.gifts welcome shop edit photos unsupported](images/welcome-shop-edit-photos-unsupported.png)

### Variant: shop-edit-photos-too-large

Step **1 / 5 · Photos** is open after an oversized photo was selected. The picker shows
**Keep photos under 1 MB** and no new preview.

![21.gifts welcome shop edit photos too large](images/welcome-shop-edit-photos-too-large.png)

### Variant: shop-edit-photos-too-many

Step **1 / 5 · Photos** is open after 11 photos were selected. Ten previews remain and the picker
shows **You can add up to 10 photos**.

![21.gifts welcome shop edit photos too many](images/welcome-shop-edit-photos-too-many.png)

### Variant: shop-edit-photos-format-or-size

The moderator added a photo and pressed **Save changes**, but the photo API rejected its format or
size. The editor returned to step **1 / 5 · Photos** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts welcome shop edit photos format or size](images/welcome-shop-edit-photos-format-or-size.png)

### Variant: shop-edit-place

The same moderator pressed **Next**. Step **2 / 5 · Place** is open. **History** still says there are no edits yet. The photo step's Close (X) is gone. The top-left arrow returns to the photo step.

![21.gifts welcome shop edit place](images/welcome-shop-edit-place.png)

### Variant: shop-edit-place-open

From step **2 / 5 · Place**, the moderator pressed **Edit place**. The **Shop place and address**
form sheet is open with the existing pin, shop name, and full address. Its inner body is the active
scroll surface; the header Close and pinned footer **Use this place** stay visible.

![21.gifts welcome shop edit place open](images/welcome-shop-edit-place-open.png)

### Variant: shop-edit-place-unavailable-open

The **Shop place and address** form is open from step **2 / 5 · Place** without an available map.
**The map is not available.** is visible where the map would be, and **Use this place** is
disabled.

![21.gifts welcome shop edit place unavailable open](images/welcome-shop-edit-place-unavailable-open.png)

### Variant: shop-edit-place-name-address

The place form is open with **Bahnhofstrasse Bakery** as **Shop name** and **Bahnhofstrasse 12,
8001 Zürich, Switzerland** as the address. The live field error
**The shop name must not contain the street or the postal code.** is visible and
**Use this place** is disabled.

![21.gifts welcome shop edit place name address](images/welcome-shop-edit-place-name-address.png)

### Variant: shop-edit-place-field-invalid

The place form is open with house number **abc**, postal code **80**, and city **1234**. The live
house-number, postal-code, and city errors are visible together, and **Use this place** is disabled.

![21.gifts welcome shop edit place field invalid](images/welcome-shop-edit-place-field-invalid.png)

### Variant: shop-edit-text

**Next** again. Step **3 / 5 · Text** is open. The shop text is already filled.

![21.gifts welcome shop edit text](images/welcome-shop-edit-text.png)

### Variant: shop-edit-text-error

Step **3 / 5 · Text** contains **Fresh bread every morning.** with a rejected control character.
The live error **The shop text must not contain control characters other than line breaks.** is
visible and **Next** is disabled.

![21.gifts welcome shop edit text error](images/welcome-shop-edit-text-error.png)

### Variant: shop-edit-text-not-longer

Step **3 / 5 · Text** has a complete place named **Kiki's Bakery and Coffee House Zurich** and
text **Fresh bread every morning.** The live error
**The shop text must be longer than the shop name.** is visible and **Next** is disabled.

![21.gifts welcome shop edit text not longer](images/welcome-shop-edit-text-not-longer.png)

### Variant: shop-edit-user

**Next** again. Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. **Type or pick the 21.gifts username to continue.** is under the field. **Next** is disabled. **History** still says there are no edits yet.

![21.gifts welcome shop edit user](images/welcome-shop-edit-user.png)

### Variant: shop-edit-user-suggest

Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled. **History** still says there are no edits yet.

![21.gifts welcome shop edit user suggest](images/welcome-shop-edit-user-suggest.png)

### Variant: shop-edit-user-chosen

Step **4 / 5 · 21.gifts user** is open. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert. **History** still says there are no edits yet.

![21.gifts welcome shop edit user chosen](images/welcome-shop-edit-user-chosen.png)

### Variant: shop-edit-user-checking

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup is
still running, so **Checking that account…** is visible and **Next** is disabled. **History** still
says there are no edits yet.

![21.gifts welcome shop edit user checking](images/welcome-shop-edit-user-checking.png)

### Variant: shop-edit-user-missing

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup
returned no account. **No account with that username. Check the spelling of the 21.gifts
username.** is visible and **Next** is disabled. **History** still says there are no edits yet.

![21.gifts welcome shop edit user missing](images/welcome-shop-edit-user-missing.png)

### Variant: shop-edit-user-invalid

Step **4 / 5 · 21.gifts user** is open with **@_** in the username field. **Use 1–32 characters:
a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.** is visible and **Next**
is disabled. **History** still says there are no edits yet.

![21.gifts welcome shop edit user invalid](images/welcome-shop-edit-user-invalid.png)

### Variant: shop-edit-summary

**Next** again. Step **5 / 5 · Summary** is open. The card lists Photos **None**, Place
**Happyland** with **Bahnhofstrasse 12, 8001 Zürich, Switzerland**, Text **Cafe Luna is open every
morning.**, and 21.gifts user **@ada**.

![21.gifts welcome shop edit summary](images/welcome-shop-edit-summary.png)

### Variant: shop-edit-photo-busy

A moderator chose a photo on step **1 / 5 · Photos**. The photo is still being prepared. **Take a photo**, **Add a photo or video**, Close (X), and **Next** are disabled until it is ready.

![21.gifts welcome shop edit photo busy](images/welcome-shop-edit-photo-busy.png)

### Variant: shop-edit-photo-unsupported

A moderator chose a file that is not a JPEG, PNG, or WebP on step **1 / 5 · Photos**. **Use a JPEG, PNG, or WebP photo** is shown. No photo was added.

![21.gifts welcome shop edit photo unsupported](images/welcome-shop-edit-photo-unsupported.png)

### Variant: shop-edit-photo-too-large

A moderator chose a photo over 1 MB on step **1 / 5 · Photos**. **Keep photos under 1 MB** is shown. No photo was added.

![21.gifts welcome shop edit photo too large](images/welcome-shop-edit-photo-too-large.png)

### Variant: shop-edit-photo-too-many

A moderator chose eleven photos on step **1 / 5 · Photos**. Ten were added. The eleventh was not. **You can add up to 10 photos** is shown.

![21.gifts welcome shop edit photo too many](images/welcome-shop-edit-photo-too-many.png)

### Variant: wallet-tour-balance

A member whose account has not seen the wallet tour yet (`walletIntroSeen: false`), signed in with the wallet open (`?visual=balance-ready`, Playwright builds only), on the forum home: the header balance (**₿21'000** over its fiat) inside a white ring, the rest of the window dimmed, and under it the card **1 of 4**, **21.gifts is now your wallet**, **Your Bitcoin lives right here in the app. Your balance is always up here; tap it to see your payments.**, **Skip**, and **Next**.

![21.gifts wallet tour, the header balance highlighted](images/welcome-wallet-tour-balance.png)

### Variant: wallet-tour-receive

The same tour, after **Next**: **Receive** at the bottom inside the white ring and the card above it: **2 of 4**, **Receive**, **Get Bitcoin from anyone with your own 21.gifts address or its QR code.**, **Skip**, **Next**.

![21.gifts wallet tour, Receive highlighted](images/welcome-wallet-tour-receive.png)

### Variant: wallet-tour-send

The same tour, after **Next** again: **Send** inside the ring and the card above it: **3 of 4**, **Send**, **Pay people and shops: scan a QR code or paste an address. Sending to other members is free.**, **Skip**, **Next**.

![21.gifts wallet tour, Send highlighted](images/welcome-wallet-tour-send.png)

### Variant: wallet-tour-menu

The same tour, the last step: the Menu icon top right inside the ring and the card under it: **4 of 4**, **Everything else**, **Your profile, your wallet details and your loans are in the Menu.**, **Skip**, and **Got it**, which ends the tour (there is no card after it).

![21.gifts wallet tour, Menu highlighted](images/welcome-wallet-tour-menu.png)

### Variant: wallet-tour-short

The tour when its targets are missing: without an open wallet there is no header balance and no **Receive** or **Send**, so those steps are left out and only the Menu step is shown: the Menu icon top right inside the ring and the card **1 of 1**, **Everything else**, **Skip**, and **Got it**.

![21.gifts wallet tour with only the Menu step](images/welcome-wallet-tour-short.png)

### Variant: wallet-tour-error

The tour when the wallet failed to open (`?visual=balance-error`, Playwright builds only): the header shows no balance, so that step is left out, while **Receive** and **Send** stay in the footer. The tour starts on **Receive** at the bottom inside the white ring with the card above it: **1 of 3**, **Receive**, **Get Bitcoin from anyone with your own 21.gifts address or its QR code.**, **Skip**, **Next**; **Send** and **Menu** follow as 2 and 3 of 3.

![21.gifts wallet tour with a failed wallet, Receive highlighted](images/welcome-wallet-tour-error.png)

### Variant: shop-edit-save-rejected

The moderator changed **Shop text**, entered **luna** on step **4 / 5 · 21.gifts user**, and
pressed **Save changes**. The client lookup was inconclusive, then the API rejected the account
update. The editor returns to step **4 / 5 · 21.gifts user** and shows **No account with that
username. Check the spelling of the 21.gifts username.**

![21.gifts welcome shop edit save rejected](images/welcome-shop-edit-save-rejected.png)

### Variant: overlay-username-invalid

Entering **.alice** in the dialog **Add your 21.gifts name** immediately shows **Use 1–32 characters: a–z, 0–9, hyphen, underscore, or dot, starting with a letter or digit** under the field, and **Continue** stays disabled.

![21.gifts welcome overlay username invalid](images/welcome-overlay-username-invalid.png)

### Variant: install-open

On iPhone, **Menu** then **Install app** opens the dialog **Add 21.gifts to your Home Screen**.

![21.gifts welcome install](images/welcome-install-open.png)

### Variant: shop-edit-account-required

The moderator changed **Shop text**, entered **luna** on step **4 / 5 · 21.gifts user**, and
pressed **Save changes**. The API rejected the save because the shop note needs a shop account.
The editor returns to step **4 / 5 · 21.gifts user** with **@luna** in the field and shows
**Type or pick the 21.gifts username to continue.** **Next** is disabled.

![21.gifts welcome shop edit account required](images/welcome-shop-edit-account-required.png)

### Variant: shop-edit-saving

A moderator opened **Edit shop note** on Cafe Luna, changed the text, and **Save changes** has not returned. The editor stays on **5 / 5 · Summary**. **Save changes** is disabled. **Saving this shop note.** is visible. There is no alert.

![21.gifts welcome shop edit saving](images/welcome-shop-edit-saving.png)

### Variant: shop-edit-photo-preparing

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. The editor stays on **1 / 5 · Photos**. **Wait until this photo is ready.** is visible. **Next** and **Cancel** stay enabled. **Add a photo or video** is disabled. There is no alert.

![21.gifts welcome shop edit photo preparing](images/welcome-shop-edit-photo-preparing.png)

### Variant: shop-edit-photo-preparing-place

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **2 / 5 · Place**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts welcome shop edit photo preparing place](images/welcome-shop-edit-photo-preparing-place.png)

### Variant: shop-edit-photo-preparing-text

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **3 / 5 · Text**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts welcome shop edit photo preparing text](images/welcome-shop-edit-photo-preparing-text.png)

### Variant: shop-edit-photo-preparing-user

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **4 / 5 · 21.gifts user**. **Wait until this photo is ready.** is visible. The username field shows **@**. **Next** is disabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts welcome shop edit photo preparing user](images/welcome-shop-edit-photo-preparing-user.png)

### Variant: shop-edit-photo-preparing-summary

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **5 / 5 · Summary**. **Wait until this photo is ready.** is visible. The 21.gifts user is **@ada**. **Save changes** is disabled. There is no alert.

![21.gifts welcome shop edit photo preparing summary](images/welcome-shop-edit-photo-preparing-summary.png)

### Variant: shop-edit-history-loading

A moderator opened **Edit shop note** on Cafe Luna. The history request has not returned. **Loading the history.** is under **History**. There is no alert. The photo step stays open.

![21.gifts welcome shop edit history loading](images/welcome-shop-edit-history-loading.png)

### Variant: shop-edit-save-error

A moderator opened **Edit shop note** on Cafe Luna, changed the text, and **Save changes** failed. The editor stays open. The alert **Could not save this shop note** is visible.

![21.gifts welcome shop edit save error](images/welcome-shop-edit-save-error.png)

### Variant: shop-edit-history-error

A moderator opened **Edit shop note** on Cafe Luna. The history request failed. The alert **Could not load the history** is visible. **Loading the history.** is not shown. The photo step stays open.

![21.gifts welcome shop edit history error](images/welcome-shop-edit-history-error.png)

### Variant: shop-edit-place-map-loading

A moderator opened **Edit shop note** on Cafe Luna and opened **Shop place and address** from **2 / 5 · Place**. The map key has not returned. **Loading the map.** is where the map would be. **The map is not available.** is not shown.

![21.gifts welcome shop edit place map loading](images/welcome-shop-edit-place-map-loading.png)

## Screen: /[npub]

- **URL:** `/{npub}` — public shop identity. The one root segment must be a Nostr npub matching `^npub1[02-9ac-hj-np-z]{58}$` or 64 lowercase hex. Static routes such as `/shops`, `/messages`, and `/about` keep their App Router precedence. Invalid or unknown values render the existing `/404` screen. A known hex key follows api `GET /shops/:hex` and the app answers 308 to the canonical `/{npub}`.
- **What the user sees:** `PublicMessageChrome`, so the frame has the one shared top-left history arrow and an unsigned language switcher or the signed-in Menu. A listed shop with a pin shows its name, description, `ForumPhotoGallery`, the postal address as text, an optional one-marker Google map, the link **View forum note**, optional verified Nostr address, full npub with icon-only **Copy**, and, when `payUsername` is not null, the payment block last: heading **21.gifts address**, the `username@domain` address line, then the Open CryptoPay QR with the 21.gifts logo. A listed shop with no pin shows the overline **Shop** above the name, then the description, that payment block, the forum-note link, the optional verified Nostr address, the npub copy control, and the photo last, with no address heading and no map. Without a Google Maps key there is no map frame; the address remains. A map script that fails to load, or a key Google rejects, removes the map frame too, so the page looks the same as without a key. The QR stays visible on smartphone. API 410 shows only **This shop is no longer listed.**, never the hidden name. Only an exact answer shows the shop: status 200 for an npub whose `shop.npub` is that same npub, or a 301 to a valid npub for a hex key. API 503, any other status (including another 2xx such as 201), a 200 for a hex key, a 200 for a different npub, or an unusable response shows `shop.error` (**Could not load this shop. Please try again.**) plus **Try again**.
- **Inputs / metadata:** Server `GET /shops/:npub` without a session, limited to 2.5 seconds (`API_FETCH_TIMEOUT_MS`); a timeout shows the retryable error. A relative photo path resolves against the api base URL and a photo that is not http(s) is dropped (`resolveShopPhotoUrl`), for the gallery and for `og:image`. `generateMetadata` and the page share one request-cached api call, so both see the same answer. Metadata uses the same 2.5-second abort as a public note, with shop name, description cut like a public note (`ogDescriptionText`: trimmed, name fallback, 300 code units), first photo or `/og.png`, and canonical `/{npub}` relative to root `metadataBase`. When the shop has a pin, the client asks same-origin `GET /maps/key` through `fetchMapsKey`; a non-empty key draws only this shop at zoom 14. A shop with no pin skips that request. The payment heading is server-rendered; the address line `giftsLightningAddress(payUsername, window.location.hostname)` and the QR `openCryptoPayQrValue(payUsername, window.location.hostname)` appear only after mount, so the server and the browser render the same HTML on every host.
- **Actions / calls:** Open `/messages/{messageId}`, copy the npub (`NpubCopyButton`), scan the `QrCode`, change language or use the signed-in Menu, retry via `router.refresh`, and use the one header back arrow. Calls `ShopPage`, `ShopScreen`, `PublicMessageChrome`, `ForumPhotoGallery`, `GoogleMapCanvas`, `fetchMapsKey`, `NpubCopyButton`, `QrCode`, `giftsLightningAddress`, and `openCryptoPayQrValue`.

### Variant: default

Listed **Cafe Luna** with description, one photo, full address, forum-note link, NIP-05, npub copy control, and the payment block (`luna@21.gifts` plus Open CryptoPay QR with logo). No maps key, so no map frame. The address remains visible.

![21.gifts public shop](images/npub.png)

### Variant: signed-in

Same listed **Cafe Luna** as the default, with the **Menu** control instead of the language switcher. Description, one photo, full address, forum-note link, NIP-05, npub copy control, and the payment block (`luna@21.gifts` plus Open CryptoPay QR with logo). No maps key, so no map frame.

![21.gifts public shop signed in](images/npub-signed-in.png)

### Variant: map

The same listed shop with a browser maps key. A deterministic map frame draws exactly one marker for the shop; it never loads the full places list.

![21.gifts public shop map](images/npub-map.png)

### Variant: copied

After pressing the icon-only **Copy** control, its check icon has the accessible name **Copied**. The npub remains visible.

![21.gifts public shop copied](images/npub-copied.png)

### Variant: photos

Listed **Twin Gallery** with two different photos. The gallery shows the first photo with the second peeking in on the right, the position badge **1/2**, and two dot controls below; the first dot (**Photo 1 of 2**) is current.

![21.gifts public shop with two photos](images/npub-photos.png)

### Variant: photo-2

After pressing the second dot (**Photo 2 of 2**), the gallery shows the second photo at full width, the badge reads **2/2**, and the second dot is current.

![21.gifts public shop second photo](images/npub-photo-2.png)

### Variant: no-payment

Listed **Quiet Shop** with `payUsername: null` and `nip05: null`. Address, forum link, and npub remain; the verified-address section and the whole payment block (heading, address, QR) are absent.

![21.gifts public shop without payment](images/npub-no-payment.png)

### Variant: no-pin

Listed **Roadside Stall**. The overline **Shop** sits above the name. Then the description and the payment block (heading, address, QR), then the forum-note link, NIP-05, the npub copy control, and the photo last. There is no pin, so there is no **Address** heading, no street lines, no map, and no request for a maps key.

![21.gifts public shop without a pin](images/npub-no-pin.png)

### Variant: gone

API 410. The page says **This shop is no longer listed.** and shows no shop name or other hidden shop data.

![21.gifts unlisted shop](images/npub-gone.png)

### Variant: error

API 503. Alert **Could not load this shop. Please try again.** and labeled **Try again** button; never a blank page.

![21.gifts shop unavailable](images/npub-error.png)

## Screen: /shops

- **URL:** `/shops` — signed-in shop listings. Same onboarding gate as `/welcome` (`OnboardingGate screen="welcome"`). There is no `route.ts` beside this page.
- **What the user sees:** Flow `AppShell` (`align="start"`) with one top-left arrow (`ProfileChromeLeft`; previous in-app view, or `/welcome` when this tab has none) and wordmark → `/welcome` top-left and one **Menu** top-right (see **Signed-in header**); open the Menu for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. The compact **Country** chip sits in that header row to the right of the wordmark and shows **All countries** or the chosen country (on narrow views below `sm` the closed chip shows a globe icon instead of the label and badge); its list adds every country that has a shop, named in the UI language with its shop count, such as **Philippines (3)**, sorted by name. Heading **Shops**, lead **Add a shop with photos, a place, text, and an optional 21.gifts user. It appears here and in the forum with a #Shop tag.** The country of a shop is the country its pin lies in, which the api reads from the coordinates, never from the place text; a shop without a pin, or with a pin in the open sea, appears only under **All countries**. Choosing a country shows only that country's shops on every option: **Post** and **Table** load only those shops, and **Map** keeps only those shops' pins and fits the map to them. The choice is in the address (`/shops?country=PH`), so the link can be shared and browser Back and Forward return to the previous choice; a code that names no country shows **All countries**. When the chosen country has no shop left, each option shows its usual empty copy. After a shop is added, or a moderator saves a shop or its pin, the counts reload, and a filtered option reloads its shops, so a new or moved pin lands under the country it now lies in. Under the lead a pill offers **List**, **Map**, **Table**, and **Post**. **List** is selected: each row is a shop page from the public directory, not a forum note. **Post** is the forum-note list. `/shops#map` opens **Map**, `/shops#table` opens **Table**, and `/shops#post` opens **Post**. No hash or an unknown hash opens **List**. Choosing an option writes that hash; **List** clears it. **Map** is the place list, without a second Map heading. An old `/map` address opens this option and keeps `?pin=`. With a map key, several pins and no matching `?pin=` frame every pin. One pin, or a matching `?pin=`, stays centered on that pin. **Table** has columns **Name**, **Place**, and **Operator**. A place opens **Map** on this page with that pin selected (`/shops?pin=<id>#map`), under **All countries** so the pin is always on the map (Back returns to the filtered view), and an operator opens that member, both without a page load. Browser Back returns to the **Post** or **Table** view the place was opened from. **Show more** loads the next page. A page with no shop rows still shows **Show more** when another page exists, and does not say there are no shops. If the next page fails, the rows stay and **Try again** reloads it. **Map** can also be empty, loading, or in error, using the place-map copy, still without a second Map heading. There is no Active / No gifts yet / All / Most popular control. On **Post**, a closed **Add a shop** button sits under the pill. It opens five steps: photos, place, text, an optional 21.gifts user, then a summary whose **Post** sends the note. The text step lists people as soon as `@` is typed. There is no **Ask for money** pill. A moderator also sees **Edit shop note** on each shop card, and on a shop pin in **Map** and beside the name in **Table**. The list is every top-level note from `GET /messages?hashtag=21GiftsShop&mode=all` (app proxy `/forum/messages`), newest first, including notes with zero sats. The composer does not show the hashtag; submit appends `#21GiftsShop`. The living-room laws hint is absent. Shop cards show a `#Shop` pill (link `/shops`) and hide the raw token. A moderator footer has **Add an account** beside **Add a place**. A saved account is an `@username` link to `/members/{id}` under the text. When that page is empty, empty copy **No shops yet — add the first one.** immediately. Loading copy: **Loading…**. Error copy plus **Try again**. Every pay sheet on this screen (a gift, a paid reaction, or a paid reply) follows the same in-app wallet rule as the forum pay sheet on `/welcome`: it pays from the in-app wallet only (the `sparkInvoice`, otherwise the `pr`, which is also paid when the wallet refuses the Spark invoice); without a usable wallet it shows the unavailable or failed state, never an invoice QR or a link to another wallet app.
- **Actions:** Post a shop (text and/or photo or video) and attach or remove an optional place. Expand a note, open Menu including **Shops**. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. From the place step of **Add a shop** or **Edit shop note**, that same arrow returns to the previous step and is disabled while the note is sending. The form has no **Back** button. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `SignedInChrome`, `OnboardingGate`, `ShopsScreen`, `ShopsCountryFilter`, `ForumModeSelect`, `ShopsViewSwitch`, `ForumLoader`, `ForumBoard`, `forumPhotoSrc`, `PlacesMapScreen`, `ShopTable`, `WalletPay`, `useWalletPay`, the wallet payment primitive.

### Variant: default

Heading **Shops**, each row is a shop page rather than a forum note, the **List** / **Map** / **Table** / **Post** pill with **List** selected. One row **Cafe Luna** links to the shop page. **Add a shop** is absent. There is no `#Shop` pill and no raw `#21GiftsShop`. Laws hint absent.

![21.gifts shops](images/shops.png)

### Variant: expanded-hearts

On **Post**, expand **Cafe Luna**, which shows **♡ 2**. Under the reply, **Hearts (2)** lists Grace with her Moderator pill and **₿21** and then a deleted account with **₿1'000**, each with its time and newest first.

![21.gifts shops expanded hearts](images/shops-expanded-hearts.png)

### Variant: expanded-hearts-role

On **Post**, expand **Cafe Luna**. In **Hearts (2)**, press Grace's **Moderator** pill; the hint **This person helps keep the living room in order.** appears under that heart row. The sats and times in the list stay visible.

![21.gifts shops expanded hearts role](images/shops-expanded-hearts-role.png)

### Variant: heart-needs-balance

Shop post feed with **Cafe Luna** after opening `?visual=heart-needs-balance` (a ready wallet below the stored heart amount) and clicking Send ₿1. No press and no **+1**; nothing is sent. Copy **A Bitcoin balance is required for this.**

![21.gifts shops heart needs balance](images/shops-heart-needs-balance.png)

### Variant: heart-cannot-receive

Signed-in shop note by another member after opening `?visual=heart-cannot-receive` (Playwright builds only) and clicking Send ₿1. The api refused the heart because the author cannot receive (`cannot_receive`), so the tap is rolled back and the catalog line **The author's wallet cannot receive this Bitcoin payment** shows under the heart, in the place of the balance-required line.

![21.gifts shops heart cannot receive](images/shops-heart-cannot-receive.png)

### Variant: heart-cannot-receive-refreshed

The heart-cannot-receive state on a shop note. After the refused heart, a refresh reports that the author cannot receive yet (`authorCanReceive: false`). The heart and its count show disabled with **Can't receive yet**, and the line **The author's wallet cannot receive this Bitcoin payment** stays under the heart until the next tap.

![21.gifts shops heart cannot receive refreshed](images/shops-heart-cannot-receive-refreshed.png)

### Variant: heart-cannot-receive-older-api

The heart-cannot-receive state on a shop note, refreshed by an older api that sends `payable: false` without `authorCanReceive`. The heart is gone, there is no **Can't receive yet** label, and the line **The author's wallet cannot receive this Bitcoin payment** stays until the next tap.

![21.gifts shops heart cannot receive older api](images/shops-heart-cannot-receive-older-api.png)

### Variant: author-cannot-receive

A shop note by a member who has no verified wallet yet (`authorCanReceive: false`). The action row shows the small muted label **Can't receive yet** before the heart, and the heart with its count is disabled.

![21.gifts shops author cannot receive](images/shops-author-cannot-receive.png)

### Variant: author-cannot-receive-open

The same shop note after **Show reactions**. The reaction amount field is disabled (text still posts), and a reply by another member who cannot receive yet shows **Can't receive yet** with a disabled **Send Bitcoin** gift that opens no sheet.

![21.gifts shops author cannot receive open](images/shops-author-cannot-receive-open.png)

### Variant: heart-paid

Same Cafe Luna post after opening `?visual=heart-paid` and clicking Send ₿1. The filled heart and **+1** that every tap shows are held for the shot.

![21.gifts shops heart paid](images/shops-heart-paid.png)

### Variant: repay-collecting

A signed-in member's own shop note is a credit still collecting at **50%** (`accountId` matches the signed-in account, and `goalClosedAt` is absent). There is no **Lend** on her own note. **Pay early or end collecting** is a clear link to `/loans/repay`, where paying ends collecting after confirmation; **Repayment list** remains a link.

![21.gifts shops repay collecting](images/shops-repay-collecting.png)

### Variant: repay-closed

The same own shop note is a credit manually closed at **50%** (`goalClosedAt` is present). There is no **Lend** and collecting has ended, so **Repay your loan** links to `/loans/repay`; **Repayment list** remains a link.

![21.gifts shops repay closed underfunded loan](images/shops-repay-closed.png)

### Variant: no-pin

Heading **Shops**, the **List** pill selected. One row **Roadside Stall** links to the shop page and has no place line under the name. **Add a shop** is absent.

![21.gifts shops without a pin](images/shops-no-pin.png)

### Variant: mention-suggest

**Add a shop** is open on **3 / 5 · Text**. **Shop text** contains `@` and the People list is open, with `@ada`.

![21.gifts shops mention suggestions](images/shops-mention-suggest.png)

### Variant: mention-suggest-reply

A shop note is expanded, its reaction field contains `@`, and the People list is open. **Add a shop** stays closed.

![21.gifts shops reply mention suggestions](images/shops-mention-suggest-reply.png)

### Variant: mention-inserted

Choosing `@ada` from that open list writes `@ada ` into **Shop text** and closes the list.

![21.gifts shops mention inserted](images/shops-mention-inserted.png)

### Variant: mention-inserted-reply

Choosing `@ada` from that open list writes `@ada ` into the reaction field and closes the list.

![21.gifts shops reply mention inserted](images/shops-mention-inserted-reply.png)

### Variant: sunday

Device-local Sunday. The **List** / **Map** / **Table** / **Post** pill stays. **Add a shop** is gone. **Writing is paused on Sunday.** The note **Cafe Luna** stays.

![21.gifts shops sunday](images/shops-sunday.png)

### Variant: country-open

The closed **Country** select was pressed and its list is open over the **Post** / **Map** / **Table** pill: **All countries** with a check, then **Kenya (1)** and **Philippines (1)**, sorted by name, each with its shop count. **Post** stays selected.

![21.gifts shops country list open](images/shops-country-open.png)

### Variant: country

**Philippines (1)** was chosen from the **Country** list while **Table** was selected. The select shows **Philippines (1)** and the address is `/shops?country=PH#table`. The table lists only the shop in the Philippines, **Sari-sari Manila**; the shop in Kenya is gone.

![21.gifts shops filtered by country](images/shops-country.png)

### Variant: country-empty

A shared link chose a country without shops (`/shops?country=CH#table`). The select shows **Switzerland (0)** and its list also offers **Kenya (1)** and **Philippines (1)**. **Table** shows the usual empty copy **No shops yet — add the first one.**

![21.gifts shops country without shops](images/shops-country-empty.png)

### Variant: country-loading

`/shops?country=PH#table` while the pins for the counts are still loading (or could not be loaded). The select shows **Philippines** without a count; the table already lists only **Sari-sari Manila**.

![21.gifts shops country before the counts load](images/shops-country-loading.png)

### Variant: country-post

`/shops?country=PH` on **Post**. The select shows **Philippines (1)**. The post list shows only the shop in the Philippines, **Sari-sari Manila**; the shop in Kenya is gone. **Add a shop** stays.

![21.gifts shops posts filtered by country](images/shops-country-post.png)

### Variant: country-map

`/shops?country=PH#map` on **Map**. The select shows **Philippines (1)**. The place list keeps only **Ada · Manila**; the pin in Nairobi is gone. No map key, so the frame stays empty.

![21.gifts shops map filtered by country](images/shops-country-map.png)

### Variant: map

The **Map** option is selected. The post composer is gone. The place list is visible without a second **Map** heading. No map key, so the frame stays empty.

![21.gifts shops map](images/shops-map.png)

### Variant: map-staff

A moderator session. **Map** is selected. The pin is a shop, so **Edit shop note** sits beside **Ada · Happyland**. No map key, so the frame stays empty. No second **Map** heading.

![21.gifts shops map staff](images/shops-map-staff.png)

### Variant: map-edit-open

A moderator clicked **Edit shop note** beside **Ada · Happyland**. Step **1 / 5 · Photos** is open. **History** says there are no edits yet. The photo step dismisses with an icon-only Close (X). Its accessible name is Cancel. There is no visible Cancel word. **Map** stays selected. No map key, so the frame stays empty. No second **Map** heading.

![21.gifts shops map edit open](images/shops-map-edit-open.png)

### Variant: map-edit-photos-unsupported

Step **1 / 5 · Photos** is open on **Map** after an unsupported file was selected. The picker
shows **Use a JPEG, PNG, or WebP photo** and no new preview.

![21.gifts shops map edit photos unsupported](images/shops-map-edit-photos-unsupported.png)

### Variant: map-edit-photos-too-large

Step **1 / 5 · Photos** is open on **Map** after an oversized photo was selected. The picker shows
**Keep photos under 1 MB** and no new preview.

![21.gifts shops map edit photos too large](images/shops-map-edit-photos-too-large.png)

### Variant: map-edit-photos-too-many

Step **1 / 5 · Photos** is open on **Map** after 11 photos were selected. Ten previews remain and
the picker shows **You can add up to 10 photos**.

![21.gifts shops map edit photos too many](images/shops-map-edit-photos-too-many.png)

### Variant: map-edit-photos-format-or-size

The moderator added a photo and pressed **Save changes**, but the photo API rejected its format or
size. The editor returned to step **1 / 5 · Photos** on **Map** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts shops map edit photos format or size](images/shops-map-edit-photos-format-or-size.png)

### Variant: map-edit-place

The same moderator pressed **Next**. Step **2 / 5 · Place** is open on the map. **History** still says there are no edits yet. The photo step's Close (X) is gone. **Map** stays selected. No map key, so the frame stays empty. No second **Map** heading.

![21.gifts shops map edit place](images/shops-map-edit-place.png)

### Variant: map-edit-place-open

From step **2 / 5 · Place**, the moderator pressed the place button. The **Shop place and
address** form sheet is open with the existing pin, shop name, and full address. Its inner body is
the active scroll surface; the header Close and pinned footer **Use this place** stay visible.
**Map** stays selected, with no second **Map** heading.

![21.gifts shops map edit place open](images/shops-map-edit-place-open.png)

### Variant: map-edit-place-unavailable-open

The **Shop place and address** form is open from step **2 / 5 · Place** without an available map.
**The map is not available.** is visible where the map would be, **Use this place** is disabled,
and **Map** stays selected.

![21.gifts shops map edit place unavailable open](images/shops-map-edit-place-unavailable-open.png)

### Variant: map-edit-place-name-address

The place form is open on **Map** with **Bahnhofstrasse Bakery** as **Shop name** and
**Bahnhofstrasse 12, 8001 Zürich, Switzerland** as the address. The live field error
**The shop name must not contain the street or the postal code.** is visible and
**Use this place** is disabled.

![21.gifts shops map edit place name address](images/shops-map-edit-place-name-address.png)

### Variant: map-edit-place-field-invalid

The place form is open on **Map** with house number **abc**, postal code **80**, and city **1234**.
The live house-number, postal-code, and city errors are visible together, and
**Use this place** is disabled.

![21.gifts shops map edit place field invalid](images/shops-map-edit-place-field-invalid.png)

### Variant: map-edit-text

**Next** again. Step **3 / 5 · Text** is open. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit text](images/shops-map-edit-text.png)

### Variant: map-edit-text-error

Step **3 / 5 · Text** is open on **Map** and contains **Fresh bread every morning.** with a
rejected control character. The live error
**The shop text must not contain control characters other than line breaks.** is visible and
**Next** is disabled.

![21.gifts shops map edit text error](images/shops-map-edit-text-error.png)

### Variant: map-edit-text-not-longer

Step **3 / 5 · Text** is open on **Map** with a place named
**Kiki's Bakery and Coffee House Zurich** and text **Fresh bread every morning.** The live error
**The shop text must be longer than the shop name.** is visible and **Next** is disabled.

![21.gifts shops map edit text not longer](images/shops-map-edit-text-not-longer.png)

### Variant: map-edit-user

**Next** again. Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. **Type or pick the 21.gifts username to continue.** is under the field. **Next** is disabled. **History** still says there are no edits yet. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit user](images/shops-map-edit-user.png)

### Variant: map-edit-user-suggest

Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled. **History** still says there are no edits yet. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit user suggest](images/shops-map-edit-user-suggest.png)

### Variant: map-edit-user-chosen

Step **4 / 5 · 21.gifts user** is open. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert. **History** still says there are no edits yet. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit user chosen](images/shops-map-edit-user-chosen.png)

### Variant: map-edit-user-checking

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup is
still running, so **Checking that account…** is visible and **Next** is disabled. **History** still
says there are no edits yet. **Map** stays selected, with no second **Map** heading.

![21.gifts shops map edit user checking](images/shops-map-edit-user-checking.png)

### Variant: map-edit-user-missing

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup
returned no account. **No account with that username. Check the spelling of the 21.gifts
username.** is visible and **Next** is disabled. **History** still says there are no edits yet.
**Map** stays selected, with no second **Map** heading.

![21.gifts shops map edit user missing](images/shops-map-edit-user-missing.png)

### Variant: map-edit-user-invalid

Step **4 / 5 · 21.gifts user** is open on **Map** with **@_** in the username field. **Use 1–32
characters: a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.** is visible
and **Next** is disabled. **History** still says there are no edits yet.

![21.gifts shops map edit user invalid](images/shops-map-edit-user-invalid.png)

### Variant: map-edit-summary

**Next** again. Step **5 / 5 · Summary** is open. The card lists Photos **None**, Place **Kiki's
Bakery** with **Bahnhofstrasse 12, 8001 Zürich, Switzerland**, Text **Cafe Luna is open every
morning.**, and 21.gifts user **@ada**. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit summary](images/shops-map-edit-summary.png)

### Variant: map-edit-photo-busy

A moderator chose a photo on step **1 / 5 · Photos** in the map's shop editor. The photo is still being prepared. **Take a photo**, **Add a photo or video**, Close (X), and **Next** are disabled until it is ready.

![21.gifts shops map edit photo busy](images/shops-map-edit-photo-busy.png)

### Variant: map-edit-photo-unsupported

A moderator chose a file that is not a JPEG, PNG, or WebP on step **1 / 5 · Photos** in the map's shop editor. **Use a JPEG, PNG, or WebP photo** is shown. No photo was added.

![21.gifts shops map edit photo unsupported](images/shops-map-edit-photo-unsupported.png)

### Variant: map-edit-photo-too-large

A moderator chose a photo over 1 MB on step **1 / 5 · Photos** in the map's shop editor. **Keep photos under 1 MB** is shown. No photo was added.

![21.gifts shops map edit photo too large](images/shops-map-edit-photo-too-large.png)

### Variant: map-edit-photo-too-many

A moderator chose eleven photos on step **1 / 5 · Photos** in the map's shop editor. Ten were added. The eleventh was not. **You can add up to 10 photos** is shown.

![21.gifts shops map edit photo too many](images/shops-map-edit-photo-too-many.png)

### Variant: map-edit-save-rejected

A moderator opened **Edit shop note** on **Map**, changed **Shop text**, entered **luna** on step
**4 / 5 · 21.gifts user**, and pressed **Save changes**. The client lookup was inconclusive, then
the API rejected the account update. The editor returns to step **4 / 5 · 21.gifts user** and
shows **No account with that username. Check the spelling of the 21.gifts username.** **Map**
stays selected.

![21.gifts shops map edit save rejected](images/shops-map-edit-save-rejected.png)

### Variant: map-edit-account-required

A moderator opened **Edit shop note** on **Map**, changed **Shop text**, entered **luna** on step
**4 / 5 · 21.gifts user**, and pressed **Save changes**. The API rejected the save because the shop
note needs a shop account. The editor returns to step **4 / 5 · 21.gifts user** with **@luna** in
the field and shows **Type or pick the 21.gifts username to continue.** **Next** is disabled. **Map** stays
selected.

![21.gifts shops map edit account required](images/shops-map-edit-account-required.png)

### Variant: map-edit-saving

A moderator opened **Edit shop note** on **Map**, changed the text, and **Save changes** has not returned. The editor stays on **5 / 5 · Summary**. **Save changes** is disabled. **Saving this shop note.** is visible. There is no alert. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit saving](images/shops-map-edit-saving.png)

### Variant: map-edit-photo-preparing

A moderator opened **Edit shop note** on **Map** and chose a photo that is still being prepared. The editor stays on **1 / 5 · Photos**. **Wait until this photo is ready.** is visible. **Next** and **Cancel** stay enabled. **Add a photo or video** is disabled. There is no alert. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit photo preparing](images/shops-map-edit-photo-preparing.png)

### Variant: map-edit-photo-preparing-place

A moderator opened **Edit shop note** on **Map** and chose a photo that is still being prepared. **Next** moved the editor to **2 / 5 · Place**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit photo preparing place](images/shops-map-edit-photo-preparing-place.png)

### Variant: map-edit-photo-preparing-text

A moderator opened **Edit shop note** on **Map** and chose a photo that is still being prepared. **Next** moved the editor to **3 / 5 · Text**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit photo preparing text](images/shops-map-edit-photo-preparing-text.png)

### Variant: map-edit-photo-preparing-user

A moderator opened **Edit shop note** on **Map** and chose a photo that is still being prepared. **Next** moved the editor to **4 / 5 · 21.gifts user**. **Wait until this photo is ready.** is visible. The username field shows **@**. **Next** is disabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit photo preparing user](images/shops-map-edit-photo-preparing-user.png)

### Variant: map-edit-photo-preparing-summary

A moderator opened **Edit shop note** on **Map** and chose a photo that is still being prepared. **Next** moved the editor to **5 / 5 · Summary**. **Wait until this photo is ready.** is visible. The 21.gifts user is **@ada**. **Save changes** is disabled. There is no alert. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit photo preparing summary](images/shops-map-edit-photo-preparing-summary.png)

### Variant: map-edit-history-loading

A moderator opened **Edit shop note** beside **Ada · Happyland**. The history request has not returned. **Loading the history.** is under **History**. There is no alert. The photo step stays open. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit history loading](images/shops-map-edit-history-loading.png)

### Variant: map-edit-save-error

A moderator opened **Edit shop note** on **Map**, changed the text, and **Save changes** failed. The editor stays open. The alert **Could not save this shop note** is visible. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit save error](images/shops-map-edit-save-error.png)

### Variant: map-edit-history-error

A moderator opened **Edit shop note** beside **Ada · Happyland**. The history request failed. The alert **Could not load the history** is visible. **Loading the history.** is not shown. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit history error](images/shops-map-edit-history-error.png)

### Variant: map-edit-place-map-loading

A moderator opened **Edit shop note** on **Map** and opened **Shop place and address** from **2 / 5 · Place**. The map key has not returned. **Loading the map.** is where the map would be. **The map is not available.** is not shown. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit place map loading](images/shops-map-edit-place-map-loading.png)

### Variant: map-edit-load-failed

A moderator clicked **Edit shop note** beside **Ada · Happyland**. The note did not load. The alert **Could not load this shop note** is visible. The editor is not open. **Map** stays selected. No second **Map** heading.

![21.gifts shops map edit load failed](images/shops-map-edit-load-failed.png)

### Variant: map-with-key

**Map** is selected and a map key is set. The stub map surface is in the frame, still without a second **Map** heading. The place list stays.

![21.gifts shops map with key](images/shops-map-with-key.png)

### Variant: map-pin

`/shops?pin=m-pin#map`. **Map** is selected. The row **Ada · Happyland** is semibold. No map key, so the frame stays empty. No second **Map** heading.

![21.gifts shops map pin](images/shops-map-pin.png)

### Variant: map-pin-with-key

`/shops?pin=m-pin#map` with a map key. **Map** is selected. The stub map surface is in the frame. **Ada · Happyland** is semibold. No second **Map** heading.

![21.gifts shops map pin with key](images/shops-map-pin-with-key.png)

### Variant: map-coords

**Map** is selected. One pin with no label and no map key. The row reads **Ada · 14.60000, 120.98000** and is not semibold. The frame stays empty. No second **Map** heading.

![21.gifts shops map coordinates](images/shops-map-coords.png)

### Variant: map-coords-pin

`/shops?pin=m-pin#map`. **Map** is selected. The coordinate row **Ada · 14.60000, 120.98000** is semibold. No map key, so the frame stays empty. No second **Map** heading.

![21.gifts shops map coordinates pin](images/shops-map-coords-pin.png)

### Variant: map-coords-with-key

**Map** is selected and a map key is set. The pin has no label. The frame shows the stub map surface. The row reads **Ada · 14.60000, 120.98000** and is not semibold. No second **Map** heading.

![21.gifts shops map coordinates with key](images/shops-map-coords-with-key.png)

### Variant: map-coords-pin-with-key

`/shops?pin=m-pin#map` with a map key and no label. **Map** is selected. The frame shows the stub map surface. The coordinate row is semibold. No second **Map** heading.

![21.gifts shops map coordinates pin with key](images/shops-map-coords-pin-with-key.png)

### Variant: table

The **Table** option is selected. Headers **Name**, **Place**, and **Operator**. One row
**Happyland**, place **Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland**, operator
**@luna**.

![21.gifts shops table](images/shops-table.png)

### Variant: table-staff

A moderator session. **Table** is selected. **Edit shop note** sits beside the name **Happyland**.
Place **Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** and operator **@luna** stay.

![21.gifts shops table staff](images/shops-table-staff.png)

### Variant: table-edit-open

A moderator clicked **Edit shop note** beside **Happyland**. Step **1 / 5 · Photos** is open in the
table. **History** says there are no edits yet. The photo step dismisses with an icon-only Close
(X). Its accessible name is Cancel. There is no visible Cancel word. Place
**Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** and operator **@luna** stay.

![21.gifts shops table edit open](images/shops-table-edit-open.png)

### Variant: table-edit-photos-unsupported

Step **1 / 5 · Photos** is open on **Table** after an unsupported file was selected. The picker
shows **Use a JPEG, PNG, or WebP photo** and no new preview.

![21.gifts shops table edit photos unsupported](images/shops-table-edit-photos-unsupported.png)

### Variant: table-edit-photos-too-large

Step **1 / 5 · Photos** is open on **Table** after an oversized photo was selected. The picker
shows **Keep photos under 1 MB** and no new preview.

![21.gifts shops table edit photos too large](images/shops-table-edit-photos-too-large.png)

### Variant: table-edit-photos-too-many

Step **1 / 5 · Photos** is open on **Table** after 11 photos were selected. Ten previews remain and
the picker shows **You can add up to 10 photos**.

![21.gifts shops table edit photos too many](images/shops-table-edit-photos-too-many.png)

### Variant: table-edit-photos-format-or-size

The moderator added a photo and pressed **Save changes**, but the photo API rejected its format or
size. The editor returned to step **1 / 5 · Photos** on **Table** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts shops table edit photos format or size](images/shops-table-edit-photos-format-or-size.png)

### Variant: table-edit-place

The same moderator pressed **Next**. Step **2 / 5 · Place** is open in the table. **History** still
says there are no edits yet. The photo step's Close (X) is gone. Place
**Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** and operator **@luna** stay.

![21.gifts shops table edit place](images/shops-table-edit-place.png)

### Variant: table-edit-place-open

From step **2 / 5 · Place**, the moderator pressed the place button. The **Shop place and
address** form sheet is open with the existing pin, shop name, and full address. Its inner body is
the active scroll surface; the header Close and pinned footer **Use this place** stay visible.
**Table** stays selected.

![21.gifts shops table edit place open](images/shops-table-edit-place-open.png)

### Variant: table-edit-place-unavailable-open

The **Shop place and address** form is open from step **2 / 5 · Place** without an available map.
**The map is not available.** is visible where the map would be, **Use this place** is disabled,
and **Table** stays selected.

![21.gifts shops table edit place unavailable open](images/shops-table-edit-place-unavailable-open.png)

### Variant: table-edit-place-name-address

The place form is open on **Table** with **Bahnhofstrasse Bakery** as **Shop name** and
**Bahnhofstrasse 12, 8001 Zürich, Switzerland** as the address. The live field error
**The shop name must not contain the street or the postal code.** is visible and
**Use this place** is disabled.

![21.gifts shops table edit place name address](images/shops-table-edit-place-name-address.png)

### Variant: table-edit-place-field-invalid

The place form is open on **Table** with house number **abc**, postal code **80**, and city
**1234**. The live house-number, postal-code, and city errors are visible together, and
**Use this place** is disabled.

![21.gifts shops table edit place field invalid](images/shops-table-edit-place-field-invalid.png)

### Variant: table-edit-text

**Next** again. Step **3 / 5 · Text** is open. **History** still says there are no edits yet. Place
**Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** and operator **@luna** stay.

![21.gifts shops table edit text](images/shops-table-edit-text.png)

### Variant: table-edit-text-error

Step **3 / 5 · Text** is open on **Table** and contains **Fresh bread every morning.** with a
rejected control character. The live error
**The shop text must not contain control characters other than line breaks.** is visible and
**Next** is disabled.

![21.gifts shops table edit text error](images/shops-table-edit-text-error.png)

### Variant: table-edit-text-not-longer

Step **3 / 5 · Text** is open on **Table** with a place named
**Kiki's Bakery and Coffee House Zurich** and text **Fresh bread every morning.** The live error
**The shop text must be longer than the shop name.** is visible and **Next** is disabled.

![21.gifts shops table edit text not longer](images/shops-table-edit-text-not-longer.png)

### Variant: table-edit-user

**Next** again. Step **4 / 5 · 21.gifts user** is open. The username field already shows @luna.
**History** still says there are no edits yet. Place
**Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** and operator **@luna** stay.

![21.gifts shops table edit user](images/shops-table-edit-user.png)

### Variant: table-edit-user-suggest

Step **4 / 5 · 21.gifts user** is open on **Table** after the stored username is cleared. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled. **History** still says there are no edits yet. **Table** stays selected.

![21.gifts shops table edit user suggest](images/shops-table-edit-user-suggest.png)

### Variant: table-edit-user-chosen

Step **4 / 5 · 21.gifts user** is open on **Table**. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert. **History** still says there are no edits yet. **Table** stays selected.

![21.gifts shops table edit user chosen](images/shops-table-edit-user-chosen.png)

### Variant: table-edit-user-checking

Step **4 / 5 · 21.gifts user** is open after the username was changed from **luna** to
**@missing**. The live lookup is still running, so **Checking that account…** is visible and
**Next** is disabled. **History** still says there are no edits yet. **Table** stays selected.

![21.gifts shops table edit user checking](images/shops-table-edit-user-checking.png)

### Variant: table-edit-user-missing

Step **4 / 5 · 21.gifts user** is open after the username was changed from **luna** to
**@missing**. The live lookup returned no account. **No account with that username. Check the
spelling of the 21.gifts username.** is visible and **Next** is disabled. **History** still says
there are no edits yet. **Table** stays selected.

![21.gifts shops table edit user missing](images/shops-table-edit-user-missing.png)

### Variant: table-edit-user-invalid

Step **4 / 5 · 21.gifts user** is open on **Table** after the username was changed from **luna**
to **@_**. **Use 1–32 characters: a-z, 0-9, hyphen, underscore, or dot, starting with a letter or
digit.** is visible and **Next** is disabled. **History** still says there are no edits yet.

![21.gifts shops table edit user invalid](images/shops-table-edit-user-invalid.png)

### Variant: table-edit-summary

**Next** again. Step **5 / 5 · Summary** is open. **Save changes** is the button on the card. Place
**Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** and operator **@luna** stay.

![21.gifts shops table edit summary](images/shops-table-edit-summary.png)

### Variant: table-edit-photo-busy

A moderator chose a photo on step **1 / 5 · Photos** in the table row. The photo is still being prepared. **Take a photo**, **Add a photo or video**, Close (X), and **Next** are disabled until it is ready.

![21.gifts shops table edit photo busy](images/shops-table-edit-photo-busy.png)

### Variant: table-edit-photo-unsupported

A moderator chose a file that is not a JPEG, PNG, or WebP on step **1 / 5 · Photos** in the table row. **Use a JPEG, PNG, or WebP photo** is shown. No photo was added.

![21.gifts shops table edit photo unsupported](images/shops-table-edit-photo-unsupported.png)

### Variant: table-edit-photo-too-large

A moderator chose a photo over 1 MB on step **1 / 5 · Photos** in the table row. **Keep photos under 1 MB** is shown. No photo was added.

![21.gifts shops table edit photo too large](images/shops-table-edit-photo-too-large.png)

### Variant: table-edit-photo-too-many

A moderator chose eleven photos on step **1 / 5 · Photos** in the table row. Ten were added. The eleventh was not. **You can add up to 10 photos** is shown.

![21.gifts shops table edit photo too many](images/shops-table-edit-photo-too-many.png)

### Variant: table-edit-save-rejected

A moderator opened **Edit shop note** on **Table**, changed **Shop text**, changed **luna** to
**luna-new** on step **4 / 5 · 21.gifts user**, and pressed **Save changes**. The client lookup was
inconclusive, then the API rejected the account update. The editor returns to step
**4 / 5 · 21.gifts user** and shows **No account with that username. Check the spelling of the
21.gifts username.** **Table** stays selected.

![21.gifts shops table edit save rejected](images/shops-table-edit-save-rejected.png)

### Variant: table-edit-account-required

A moderator opened **Edit shop note** on **Table**, changed **Shop text**, entered **luna** on
step **4 / 5 · 21.gifts user**, and pressed **Save changes**. The API rejected the save because
the shop note needs a shop account. The editor returns to step **4 / 5 · 21.gifts user** with
**@luna** in the field and shows **Type or pick the 21.gifts username to continue.** **Next** is disabled.
**Table** stays selected.

![21.gifts shops table edit account required](images/shops-table-edit-account-required.png)

### Variant: table-edit-saving

A moderator opened **Edit shop note** on **Table**, changed the text, and **Save changes** has not returned. The editor stays on **5 / 5 · Summary**. **Save changes** is disabled. **Saving this shop note.** is visible. There is no alert. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit saving](images/shops-table-edit-saving.png)

### Variant: table-edit-photo-preparing

A moderator opened **Edit shop note** on **Table** and chose a photo that is still being prepared. The editor stays on **1 / 5 · Photos**. **Wait until this photo is ready.** is visible. **Next** and **Cancel** stay enabled. **Add a photo or video** is disabled. There is no alert. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit photo preparing](images/shops-table-edit-photo-preparing.png)

### Variant: table-edit-photo-preparing-place

A moderator opened **Edit shop note** on **Table** and chose a photo that is still being prepared. **Next** moved the editor to **2 / 5 · Place**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit photo preparing place](images/shops-table-edit-photo-preparing-place.png)

### Variant: table-edit-photo-preparing-text

A moderator opened **Edit shop note** on **Table** and chose a photo that is still being prepared. **Next** moved the editor to **3 / 5 · Text**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit photo preparing text](images/shops-table-edit-photo-preparing-text.png)

### Variant: table-edit-photo-preparing-user

A moderator opened **Edit shop note** on **Table** and chose a photo that is still being prepared. **Next** moved the editor to **4 / 5 · 21.gifts user**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit photo preparing user](images/shops-table-edit-photo-preparing-user.png)

### Variant: table-edit-photo-preparing-summary

A moderator opened **Edit shop note** on **Table** and chose a photo that is still being prepared. **Next** moved the editor to **5 / 5 · Summary**. **Wait until this photo is ready.** is visible. **Save changes** is disabled. There is no alert. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit photo preparing summary](images/shops-table-edit-photo-preparing-summary.png)

### Variant: table-edit-history-loading

A moderator opened **Edit shop note** on **Table**. The history request has not returned. **Loading the history.** is under **History**. There is no alert. The photo step stays open. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit history loading](images/shops-table-edit-history-loading.png)

### Variant: table-edit-save-error

A moderator opened **Edit shop note** on **Table**, changed the text, and **Save changes** failed. The editor stays open. The alert **Could not save this shop note** is visible. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit save error](images/shops-table-edit-save-error.png)

### Variant: table-edit-history-error

A moderator opened **Edit shop note** on **Table**. The history request failed. The alert **Could not load the history** is visible. **Loading the history.** is not shown. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit history error](images/shops-table-edit-history-error.png)

### Variant: table-edit-place-map-loading

A moderator opened **Edit shop note** on **Table** and opened **Shop place and address** from **2 / 5 · Place**. The map key has not returned. **Loading the map.** is where the map would be. **The map is not available.** is not shown. **Table** stays selected. Place **Happyland** and operator **@luna** stay.

![21.gifts shops table edit place map loading](images/shops-table-edit-place-map-loading.png)

### Variant: add-photos

**Add a shop** is open on step **1 / 5 · Photos**. **Next** is the only labeled button; above it are the icon-only **Take a photo** (camera, photos only) and **Add a photo or video**. The shop list is empty.

![21.gifts shops add photos](images/shops-add-photos.png)

### Variant: add-photos-unsupported

**Add a shop** is open on step **1 / 5 · Photos** after an unsupported file was selected. The
picker shows **Use a JPEG, PNG, or WebP photo, or an MP4, WebM, or MOV video** and no preview.

![21.gifts shops add photos unsupported](images/shops-add-photos-unsupported.png)

### Variant: add-photos-too-large

**Add a shop** is open on step **1 / 5 · Photos** after an oversized photo was selected. The
picker shows **Keep photos under 1 MB and videos under 32 MB** and no preview.

![21.gifts shops add photos too large](images/shops-add-photos-too-large.png)

### Variant: add-photos-too-many

**Add a shop** is open on step **1 / 5 · Photos** after 11 photos were selected. Ten previews
remain and the picker shows **You can add up to 10 photos**.

![21.gifts shops add photos too many](images/shops-add-photos-too-many.png)

### Variant: add-photos-format-or-size

A complete shop with a photo was submitted, but the post API rejected the media format or size.
**Add a shop** returned to step **1 / 5 · Photos** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB, or an MP4, WebM, or MOV video under 32 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts shops add photos format or size](images/shops-add-photos-format-or-size.png)

### Variant: add-place

**Add a shop** is open on step **2 / 5 · Place**. **Add a place** is closed. The visible reason
**Add the shop's place and address.** explains why **Next** is disabled. The shop list is empty.

![21.gifts shops add place](images/shops-add-place.png)

### Variant: add-place-unavailable

**Add a shop** is open on step **2 / 5 · Place** after the place form was opened and closed
without an available map. **The map is unavailable, so a shop place cannot be added.** remains
visible and **Next** is disabled.

![21.gifts shops add place unavailable](images/shops-add-place-unavailable.png)

### Variant: add-place-unavailable-open

From **Add a shop** step **2 / 5 · Place**, the **Shop place and address** form is open without an
available map. **The map is not available.** is visible where the map would be, and
**Use this place** is disabled.

![21.gifts shops add place unavailable open](images/shops-add-place-unavailable-open.png)

### Variant: add-place-empty

**Shop place and address** is open as a modal dialog with a map. No field has been touched, so
required-field errors are quiet. The footer says which fields must be filled, and **Use this place**
is visible and disabled.

![21.gifts shops add place empty](images/shops-add-place-empty.png)

### Variant: add-place-hint

**Shop place and address** is open as a modal dialog with a map. **Shop name** is **Kiki's Bakery**.
The address fields are still empty. The footer lists the fields to fill, and **Use this place**
stays disabled.

![21.gifts shops add place hint](images/shops-add-place-hint.png)

### Variant: add-place-name-address

**Shop place and address** is open as a modal dialog with a map. **Shop name** is **Bahnhofstrasse
Bakery**. Street **Bahnhofstrasse**, house number **12**, postal code **8001**, city **Zürich**, and
country **Switzerland** are filled. The field error
**The shop name must not contain the street or the postal code.** is visible. **Use this place**
stays disabled.

![21.gifts shops add place name address](images/shops-add-place-name-address.png)

### Variant: add-place-field-invalid

**Shop place and address** is open as a modal dialog with a map. **Shop name** is **Kiki's Bakery**.
Street **Bahnhofstrasse**, house number **abc**, postal code **80**, city **1234**, and country
**Switzerland** are filled. Concrete messages for house number, postal code, and city are visible
together. **Use this place** stays disabled.

![21.gifts shops add place field invalid](images/shops-add-place-field-invalid.png)

### Variant: add-place-complete

**Shop place and address** is open as a modal dialog with a map. **Shop name** is **Kiki's Bakery**.
Street **Bahnhofstrasse**, house number **12**, postal code **8001**, city **Zürich**, and country
**Switzerland** are filled. **Use this place** is enabled. The pin is not confirmed yet.

![21.gifts shops add place complete](images/shops-add-place-complete.png)

### Variant: add-text

**Add a shop** is open on step **3 / 5 · Text**. A complete pin **Kiki's Bakery** is already set.
The shop text is empty. The concrete minimum-length message and live **0 / 1000** counter are
visible. **Next** is disabled.

![21.gifts shops add text](images/shops-add-text.png)

### Variant: add-description-error

**Add a shop** is open on step **3 / 5 · Text**. A complete pin **Kiki's Bakery** is already set.
The shop text contains a rejected control character. The concrete error is visible under the text
field before submission. **Next** is disabled.

![21.gifts shops add description error](images/shops-add-description-error.png)

### Variant: add-text-not-longer

**Add a shop** is open on step **3 / 5 · Text**. A complete pin
**Kiki's Bakery and Coffee House Zurich** is already set. The shop text is
**Fresh bread every morning.** The field error
**The shop text must be longer than the shop name.** and live counter are visible. **Next** is
disabled.

![21.gifts shops add text not longer](images/shops-add-text-not-longer.png)

### Variant: add-user

**Add a shop** is open on step **4 / 5 · 21.gifts user**. The username field shows **@**. **Type or pick the 21.gifts username to continue.** is under the field. **Next** is disabled.

![21.gifts shops add user](images/shops-add-user.png)

### Variant: add-user-suggest

**Add a shop** is open on step **4 / 5 · 21.gifts user**. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled.

![21.gifts shops add user suggest](images/shops-add-user-suggest.png)

### Variant: add-user-chosen

**Add a shop** is open on step **4 / 5 · 21.gifts user**. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert.

![21.gifts shops add user chosen](images/shops-add-user-chosen.png)

### Variant: add-user-checking

**Add a shop** is open on step **4 / 5 · 21.gifts user** with **@missing** in the username field.
The live lookup is still running, so **Checking that account…** is visible and **Next** is
disabled.

![21.gifts shops add user checking](images/shops-add-user-checking.png)

### Variant: add-user-missing

**Add a shop** is open on step **4 / 5 · 21.gifts user** with **@missing** in the username field.
The live lookup returned no account. **No account with that username. Check the spelling of the
21.gifts username.** is visible and **Next** is disabled.

![21.gifts shops add user missing](images/shops-add-user-missing.png)

### Variant: add-user-invalid

**Add a shop** is open on step **4 / 5 · 21.gifts user**. The username is **@_**, the format error
is visible under the field, and **Next** is disabled.

![21.gifts shops add user invalid](images/shops-add-user-invalid.png)

### Variant: add-summary

**Add a shop** is open on step **5 / 5 · Summary**. Photos were skipped. The 21.gifts user is **@ada**. The summary
shows **Kiki's Bakery** and **Bahnhofstrasse 12, 8001 Zürich, Switzerland**. The shop text is
**Fresh bread every morning.** **Post** is the only button on the card, and it is enabled.

![21.gifts shops add summary](images/shops-add-summary.png)

### Variant: add-post-rejected

**Add a shop** is open on step **5 / 5 · Summary**. **Post** was pressed and rejected because the
server was unavailable. The summary stays open and the generic post error is visible.

![21.gifts shops add post rejected](images/shops-add-post-rejected.png)

### Variant: add-account-required

**Add a shop** reached step **5 / 5 · Summary** with **@luna**, and **Post** was pressed. The API
rejected the post because the shop note needs a shop account. The editor returns to step
**4 / 5 · 21.gifts user** with **@luna** in the field and shows **Type or pick the 21.gifts username to continue.** **Next** is disabled.

![21.gifts shops add account required](images/shops-add-account-required.png)

### Variant: table-more

**Table** is selected. One row **Cafe Luna** is shown, and **Show more** is under the table. The
composer is gone.

![21.gifts shops table more](images/shops-table-more.png)

### Variant: table-next

**Show more** has loaded the next page. **Cafe Luna** stays, **Other stall** is added, and **Show more** is gone.

![21.gifts shops table next](images/shops-table-next.png)

### Variant: table-more-error

The next page failed. **Cafe Luna** stays. The forum error and **Try again** sit under the table, and **Show more** is still there.

![21.gifts shops table more error](images/shops-table-more-error.png)

### Variant: table-more-empty

**Table** is selected. The page has no shop rows, but another page exists. **Show more** is shown. The empty sentence is not.

![21.gifts shops table more empty](images/shops-table-more-empty.png)

### Variant: table-empty

**Table** is selected and there are no shop notes. Empty copy **No shops yet — add the first one.** The composer is gone.

![21.gifts shops table empty](images/shops-table-empty.png)

### Variant: table-loading

**Table** is selected and the page has not arrived. **Loading…** The composer is gone.

![21.gifts shops table loading](images/shops-table-loading.png)

### Variant: table-error

**Table** is selected and the first page failed. **Could not load messages. Please try again.** and **Try again**. The composer is gone.

![21.gifts shops table error](images/shops-table-error.png)

### Variant: list-more

**List** is selected. One row **Cafe Luna** links to the shop page, and **Show more** is under the list. There is no composer.

![21.gifts shops list more](images/shops-list-more.png)

### Variant: list-next

**Show more** has loaded the next page. **Cafe Luna** stays, **Other stall** is added, and **Show more** is gone.

![21.gifts shops list next](images/shops-list-next.png)

### Variant: list-more-error

The next page failed. **Cafe Luna** stays. **Could not load shops. Please try again.** and **Try again** sit under the list, and **Show more** is still there.

![21.gifts shops list more error](images/shops-list-more-error.png)

### Variant: list-more-empty

**List** is selected. The page has no shop rows, but another page exists. **Show more** is shown. The empty sentence is not.

![21.gifts shops list more empty](images/shops-list-more-empty.png)

### Variant: list-empty

**List** is selected and there are no shops. Empty copy **No shops yet — add the first one.** The composer is absent.

![21.gifts shops list empty](images/shops-list-empty.png)

### Variant: list-loading

**List** is selected and the page has not arrived. **Loading…** The composer is absent.

![21.gifts shops list loading](images/shops-list-loading.png)

### Variant: list-error

**List** is selected and the first page failed. **Could not load shops. Please try again.** and **Try again**. The composer is absent.

![21.gifts shops list error](images/shops-list-error.png)

### Variant: map-empty

**Map** is selected and there are no places. **No places yet.** No second **Map** heading. The composer is gone.

![21.gifts shops map empty](images/shops-map-empty.png)

### Variant: map-loading

**Map** is selected and places have not arrived. **Loading…** No second **Map** heading.

![21.gifts shops map loading](images/shops-map-loading.png)

### Variant: map-error

**Map** is selected and places failed. **Could not load places. Please try again.** and **Try again**. No second **Map** heading.

![21.gifts shops map error](images/shops-map-error.png)

### Variant: empty

Empty copy **No shops yet — add the first one.** Composer still present.

![21.gifts shops empty](images/shops-empty.png)

### Variant: loading

**Loading…**

![21.gifts shops loading](images/shops-loading.png)

### Variant: error

**Could not load messages. Please try again.** and **Try again**.

![21.gifts shops error](images/shops-error.png)

### Variant: place

One shop note with a place. The card shows a MapPin link **Happyland** to `/shops?pin=m-place#map`. The raw `#21GiftsShop` token stays hidden.

One shop note with a place. The card shows a MapPin link
**Happyland · Bahnhofstrasse 12, 8001 Zürich, Switzerland** to `/map?pin=m-place`. The raw
`#21GiftsShop` token stays hidden.

![21.gifts shops place](images/shops-place.png)

### Variant: place-coords

One shop note whose place has no label. The card shows a MapPin link **14.60000, 120.98000** to `/shops?pin=m-place#map`. The raw `#21GiftsShop` token stays hidden.

![21.gifts shops place coordinates](images/shops-place-coords.png)

### Variant: composer-place

**Add a shop**, then **Next**, opens step **2 / 5 · Place**. **Shop place and address** is open as a
dialog on an empty shop list and the map key is empty, so it says **The map is not available.** The
pinned confirm control is disabled.

![21.gifts shops composer place](images/shops-composer-place.png)

### Variant: composer-place-map

**Shop place and address** is open as a dialog on an empty shop list with a map key. The map frame
is visible and **Use this place** is pinned and disabled because the map has not been clicked yet.

![21.gifts shops composer place map](images/shops-composer-place-map.png)

### Variant: composer-place-confirm

**Shop place and address** is open as a dialog with a map. A click has set a pin, **Shop name** is
**Stall**, and the full address is filled. **Use this place** is visible and enabled. The pin is not
confirmed yet.

![21.gifts shops composer place confirm](images/shops-composer-place-confirm.png)

### Variant: composer-place-set

A pin named **Stall** with a complete address was confirmed, then the **Shop place and address**
dialog closed. That name is not shown. The shop dialog has no **Remove place**; reopening it shows
the pin and **Use this place**. **Next** stays enabled. The shop list is still empty.

![21.gifts shops composer place set](images/shops-composer-place-set.png)

### Variant: composer-place-pending

**Shop place and address** is open as a dialog on an empty shop list, the key has arrived, and
the map script has not loaded. **Loading the map.** is where the map would be. The **Shop name**
field and disabled **Use this place** control are visible. **The map is not available.** is not
shown. The shop list is still empty.

![21.gifts shops composer place pending](images/shops-composer-place-pending.png)

### Variant: composer-place-unlabeled

**Shop place and address** is open as a dialog with a map. A click has set a pin and **Shop name**
is still empty. The footer lists the fields that remain to fill. **Use this place** is visible and
disabled. The shop list is still empty.

![21.gifts shops composer place unlabeled](images/shops-composer-place-unlabeled.png)

### Variant: staff-place

A moderator session. One Cafe Luna shop note with no pin. **Edit shop note** is on the note. The note footer shows **Add a place** and **Add an account**. The map panel is closed. The account panel is closed.

![21.gifts shops staff place](images/shops-staff-place.png)

### Variant: edit-open

A moderator clicked **Edit shop note** on Cafe Luna. Step **1 / 5 · Photos** is open. The photo step dismisses with an icon-only Close (X). Its accessible name is Cancel. There is no visible Cancel word. **Next** is labeled. **History** is under the card.

![21.gifts shops edit open](images/shops-edit-open.png)

### Variant: edit-photos-unsupported

Step **1 / 5 · Photos** is open after an unsupported file was selected. The picker shows
**Use a JPEG, PNG, or WebP photo** and no new preview.

![21.gifts shops edit photos unsupported](images/shops-edit-photos-unsupported.png)

### Variant: edit-photos-too-large

Step **1 / 5 · Photos** is open after an oversized photo was selected. The picker shows
**Keep photos under 1 MB** and no new preview.

![21.gifts shops edit photos too large](images/shops-edit-photos-too-large.png)

### Variant: edit-photos-too-many

Step **1 / 5 · Photos** is open after 11 photos were selected. Ten previews remain and the picker
shows **You can add up to 10 photos**.

![21.gifts shops edit photos too many](images/shops-edit-photos-too-many.png)

### Variant: edit-photos-format-or-size

The moderator added a photo and pressed **Save changes**, but the photo API rejected its format or
size. The editor returned to step **1 / 5 · Photos** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts shops edit photos format or size](images/shops-edit-photos-format-or-size.png)

### Variant: edit-place

The same moderator pressed **Next**. Step **2 / 5 · Place** is open. The photo step's Close (X) is gone. The top-left arrow returns to the photo step.

![21.gifts shops edit place](images/shops-edit-place.png)

### Variant: edit-place-open

From step **2 / 5 · Place**, the moderator pressed the place button. The **Shop place and
address** form sheet is open with the existing pin, shop name, and full address. Its inner body is
the active scroll surface; the header Close and pinned footer **Use this place** stay visible.

![21.gifts shops edit place open](images/shops-edit-place-open.png)

### Variant: edit-place-unavailable-open

The **Shop place and address** form is open from step **2 / 5 · Place** without an available map.
**The map is not available.** is visible where the map would be, and **Use this place** is
disabled.

![21.gifts shops edit place unavailable open](images/shops-edit-place-unavailable-open.png)

### Variant: edit-place-name-address

The place form is open with **Bahnhofstrasse Bakery** as **Shop name** and **Bahnhofstrasse 12,
8001 Zürich, Switzerland** as the address. The live field error
**The shop name must not contain the street or the postal code.** is visible and
**Use this place** is disabled.

![21.gifts shops edit place name address](images/shops-edit-place-name-address.png)

### Variant: edit-place-field-invalid

The place form is open with house number **abc**, postal code **80**, and city **1234**. The live
house-number, postal-code, and city errors are visible together, and **Use this place** is disabled.

![21.gifts shops edit place field invalid](images/shops-edit-place-field-invalid.png)

### Variant: edit-text

**Next** again. Step **3 / 5 · Text** is open. The shop text is already filled.

![21.gifts shops edit text](images/shops-edit-text.png)

### Variant: edit-text-error

Step **3 / 5 · Text** contains **Fresh bread every morning.** with a rejected control character.
The live error **The shop text must not contain control characters other than line breaks.** is
visible and **Next** is disabled.

![21.gifts shops edit text error](images/shops-edit-text-error.png)

### Variant: edit-text-not-longer

Step **3 / 5 · Text** has a complete place named **Kiki's Bakery and Coffee House Zurich** and
text **Fresh bread every morning.** The live error
**The shop text must be longer than the shop name.** is visible and **Next** is disabled.

![21.gifts shops edit text not longer](images/shops-edit-text-not-longer.png)

### Variant: edit-user

**Next** again. Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. **Type or pick the 21.gifts username to continue.** is under the field. **Next** is disabled. **History** still says there are no edits yet.

![21.gifts shops edit user](images/shops-edit-user.png)

### Variant: edit-user-suggest

Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled. **History** still says there are no edits yet.

![21.gifts shops edit user suggest](images/shops-edit-user-suggest.png)

### Variant: edit-user-chosen

Step **4 / 5 · 21.gifts user** is open. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert. **History** still says there are no edits yet.

![21.gifts shops edit user chosen](images/shops-edit-user-chosen.png)

### Variant: edit-user-checking

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup is
still running, so **Checking that account…** is visible and **Next** is disabled. **History** still
says there are no edits yet.

![21.gifts shops edit user checking](images/shops-edit-user-checking.png)

### Variant: edit-user-missing

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup
returned no account. **No account with that username. Check the spelling of the 21.gifts
username.** is visible and **Next** is disabled. **History** still says there are no edits yet.

![21.gifts shops edit user missing](images/shops-edit-user-missing.png)

### Variant: edit-user-invalid

Step **4 / 5 · 21.gifts user** is open with **@_** in the username field. **Use 1–32 characters:
a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.** is visible and **Next**
is disabled. **History** still says there are no edits yet.

![21.gifts shops edit user invalid](images/shops-edit-user-invalid.png)

### Variant: edit-summary

**Next** again. Step **5 / 5 · Summary** is open. The 21.gifts user is **@ada**. **Save changes** is the button on the card. **History** is under the card.

![21.gifts shops edit summary](images/shops-edit-summary.png)

### Variant: edit-photo-busy

A moderator chose a photo on step **1 / 5 · Photos** in the Post list. The photo is still being prepared. **Take a photo**, **Add a photo or video**, Close (X), and **Next** are disabled until it is ready.

![21.gifts shops edit photo busy](images/shops-edit-photo-busy.png)

### Variant: edit-photo-unsupported

A moderator chose a file that is not a JPEG, PNG, or WebP on step **1 / 5 · Photos** in the Post list. **Use a JPEG, PNG, or WebP photo** is shown. No photo was added.

![21.gifts shops edit photo unsupported](images/shops-edit-photo-unsupported.png)

### Variant: edit-photo-too-large

A moderator chose a photo over 1 MB on step **1 / 5 · Photos** in the Post list. **Keep photos under 1 MB** is shown. No photo was added.

![21.gifts shops edit photo too large](images/shops-edit-photo-too-large.png)

### Variant: edit-photo-too-many

A moderator chose eleven photos on step **1 / 5 · Photos** in the Post list. Ten were added. The eleventh was not. **You can add up to 10 photos** is shown.

![21.gifts shops edit photo too many](images/shops-edit-photo-too-many.png)

### Variant: edit-save-error

A moderator opened **Edit shop note** on Cafe Luna, changed the text, and **Save changes** failed. The editor stays open. The alert **Could not save this shop note** is visible.

![21.gifts shops edit save error](images/shops-edit-save-error.png)

### Variant: edit-saving

A moderator opened **Edit shop note** on Cafe Luna, changed the text, and **Save changes** has not returned. The editor stays on **5 / 5 · Summary**. **Save changes** is disabled. **Saving this shop note.** is visible. There is no alert.

![21.gifts shops edit saving](images/shops-edit-saving.png)

### Variant: edit-photo-preparing

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. The editor stays on **1 / 5 · Photos**. **Wait until this photo is ready.** is visible. **Next** and **Cancel** stay enabled. **Add a photo or video** is disabled. There is no alert.

![21.gifts shops edit photo preparing](images/shops-edit-photo-preparing.png)

### Variant: edit-photo-preparing-place

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **2 / 5 · Place**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts shops edit photo preparing place](images/shops-edit-photo-preparing-place.png)

### Variant: edit-photo-preparing-text

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **3 / 5 · Text**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts shops edit photo preparing text](images/shops-edit-photo-preparing-text.png)

### Variant: edit-photo-preparing-user

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **4 / 5 · 21.gifts user**. **Wait until this photo is ready.** is visible. The username field shows **@**. **Next** is disabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts shops edit photo preparing user](images/shops-edit-photo-preparing-user.png)

### Variant: edit-photo-preparing-summary

A moderator opened **Edit shop note** on Cafe Luna and chose a photo that is still being prepared. **Next** moved the editor to **5 / 5 · Summary**. **Wait until this photo is ready.** is visible. The 21.gifts user is **@ada**. **Save changes** is disabled. There is no alert.

![21.gifts shops edit photo preparing summary](images/shops-edit-photo-preparing-summary.png)

### Variant: edit-history-loading

A moderator opened **Edit shop note** on Cafe Luna. The history request has not returned. **Loading the history.** is under **History**. There is no alert. The photo step stays open.

![21.gifts shops edit history loading](images/shops-edit-history-loading.png)

### Variant: edit-place-map-loading

A moderator opened **Edit shop note** on Cafe Luna and opened **Shop place and address** from **2 / 5 · Place**. The map key has not returned. **Loading the map.** is where the map would be. **The map is not available.** is not shown.

![21.gifts shops edit place map loading](images/shops-edit-place-map-loading.png)

### Variant: edit-save-rejected

A moderator opened **Edit shop note** on Cafe Luna, changed **Shop text**, entered **luna** on
step **4 / 5 · 21.gifts user**, and pressed **Save changes**. The client lookup was inconclusive,
then the API rejected the account update. The editor returns to step **4 / 5 · 21.gifts user** and
shows **No account with that username. Check the spelling of the 21.gifts username.**

![21.gifts shops edit save rejected](images/shops-edit-save-rejected.png)

### Variant: edit-account-required

A moderator opened **Edit shop note** on Cafe Luna, changed **Shop text**, entered **luna** on
step **4 / 5 · 21.gifts user**, and pressed **Save changes**. The API rejected the save because
the shop note needs a shop account. The editor returns to step **4 / 5 · 21.gifts user** with
**@luna** in the field and shows **Type or pick the 21.gifts username to continue.** **Next** is disabled.

![21.gifts shops edit account required](images/shops-edit-account-required.png)

### Variant: edit-history-error

A moderator opened **Edit shop note** on Cafe Luna. The history request failed. The alert **Could not load the history** is visible. The photo step stays open and still dismisses with an icon-only Close (X). Its accessible name is Cancel. There is no visible Cancel word.

![21.gifts shops edit history error](images/shops-edit-history-error.png)

### Variant: staff-place-unavailable

A moderator session. **Add a place** on the Cafe Luna note is open as a dialog and the map key is
missing. It says **The map is not available.** There is no map frame; **Use this place** remains
visible and disabled.

![21.gifts shops staff place unavailable](images/shops-staff-place-unavailable.png)

### Variant: staff-place-set

A moderator session. The Cafe Luna note has place **Happyland**. The card shows the MapPin link **Happyland** plus footer **Edit place** and **Add an account**. The map panel is closed. The account panel is closed.

![21.gifts shops staff place set](images/shops-staff-place-set.png)

### Variant: staff-place-edit

A moderator session. The Cafe Luna note has place **Happyland**. **Edit place** is open as a
dialog. The map frame is visible. There is no **Remove place**. The pin is not changed yet.

![21.gifts shops staff place edit](images/shops-staff-place-edit.png)

### Variant: staff-place-edit-error

A moderator session. **Edit place** is open on the Cafe Luna note, the map is visible, **Shop name** is **Happyland**, and the full address is filled. **Use this place** was pressed. The save failed, so the alert **The place could not be saved. Please try again.** is visible. There is no **Remove place**. **Use this place** stays.

![21.gifts shops staff place edit error](images/shops-staff-place-edit-error.png)

### Variant: staff-place-edit-rejected

A moderator session. **Edit place** is open on a shop note (text **Fresh bread every morning.**).
**Shop name** is **Happyland**, the full address is filled, and **Use this place** was pressed. The
stored shop text changed on the server, so the alert **The shop name must be shorter than the shop text. Shorten the name or edit the shop text first.** is visible in the dialog footer. The dialog stays open
with **Use this place**.

![21.gifts shops staff place edit rejected](images/shops-staff-place-edit-rejected.png)

### Variant: staff-place-edit-unavailable

A moderator session. The Cafe Luna note has place **Happyland**. **Edit place** is open as a
dialog and the map key is missing. It says **The map is not available.** There is no **Remove place**
and no map frame. **Use this place** is visible and disabled.

![21.gifts shops staff place edit unavailable](images/shops-staff-place-edit-unavailable.png)

### Variant: staff-place-map

A moderator session. **Add a place** on the Cafe Luna note is open as a dialog with a map key. The
map frame is visible and **Use this place** is pinned and disabled because the map has not been
clicked yet.

![21.gifts shops staff place map](images/shops-staff-place-map.png)

### Variant: staff-place-map-loading

A moderator session. **Add a place** on the Cafe Luna note is open as a dialog. The map key has not returned. **Loading the map.** is where the map frame would be. **The map is not available.** is not shown. **Tap the map to set the pin.** is not shown. **Use this place** is disabled.

![21.gifts shops staff place map loading](images/shops-staff-place-map-loading.png)

### Variant: staff-place-confirm

A moderator session. **Add a place** on the Cafe Luna note is open as a dialog with a map. A click
has set a pin, **Shop name** is **Happyland**, and the full address is filled. **Use this place** is
visible and enabled. The pin is not saved yet.

![21.gifts shops staff place confirm](images/shops-staff-place-confirm.png)

### Variant: staff-place-unlabeled

A moderator session. **Add a place** on the Cafe Luna note is open as a dialog with a map. A click
has set a pin and **Shop name** is still empty. The footer lists the fields that remain to fill.
**Use this place** is visible and disabled.

![21.gifts shops staff place unlabeled](images/shops-staff-place-unlabeled.png)

### Variant: staff-place-hint

A moderator session. **Add a place** on the Cafe Luna note is open as a dialog with a map. A click
has set a pin and **Shop name** is **Happyland**, but the address is still empty. The footer lists
the address fields that remain to fill. **Use this place** is visible and disabled.

![21.gifts shops staff place hint](images/shops-staff-place-hint.png)

### Variant: staff-place-name-address

A moderator opened **Edit place** on the Cafe Luna note. **Shop place and address** is open with
**Bahnhofstrasse Bakery** in **Shop name** and **Bahnhofstrasse 12, 8001 Zürich, Switzerland** as
the address. The live error **The shop name must not contain the street or the postal code.** is
visible, and **Use this place** is disabled.

![21.gifts shops staff place name address](images/shops-staff-place-name-address.png)

### Variant: staff-place-field-invalid

A moderator opened **Edit place** on the Cafe Luna note. **House number** contains **abc**,
**Postal code** contains **80**, and **City** contains **1234**. The live errors **The house number
must start with a digit, for example 12 or 12a.**, **The postal code must have 4 digits for
Switzerland and Liechtenstein.**, and **The city must contain a letter.** are visible together;
**Use this place** is disabled.

![21.gifts shops staff place field invalid](images/shops-staff-place-field-invalid.png)

### Variant: staff-place-set-coords

A moderator session. The Cafe Luna note has a saved pin with no name. The card shows the coordinate link **14.50000, 120.90000** and footer **Edit place** and **Add an account**. The map panel is closed. The account panel is closed.

![21.gifts shops staff place set coordinates](images/shops-staff-place-set-coords.png)

### Variant: staff-place-error

A moderator session. **Add a place** on the Cafe Luna note is open. A pin, **Shop name**
**Happyland**, and the full address are set, and **Use this place** was pressed. The save failed,
so the alert **The place could not be saved. Please try again.** is visible and **Use this place**
stays.

![21.gifts shops staff place error](images/shops-staff-place-error.png)

### Variant: staff-account

A moderator session. One Cafe Luna shop note. **Add an account** is open. The username field is `@`. The People list shows `@ada` Ada Lovelace and `@adam` Adam. **Save account** is visible and disabled, and the hint **Type or pick the 21.gifts username to continue.** is shown under the field. There is no alert.

![21.gifts shops staff account](images/shops-staff-account.png)

### Variant: staff-account-required

A moderator session. One Cafe Luna shop note. **Add an account** is open. The username was edited
and cleared, so the field is **@** again. **Type or pick the 21.gifts username to continue.** is
the field error. **Save account** is disabled. There is no alert. The People list still shows
**@ada** Ada Lovelace and **@adam** Adam.

![21.gifts shops staff account required](images/shops-staff-account-required.png)

### Variant: staff-account-chosen

A moderator session. One Cafe Luna shop note. **Add an account** is open. Choosing `@ada` from the People list writes `@ada` into the username field and keeps the list on that prefix. **Save account** is visible. There is no alert.

![21.gifts shops staff account chosen](images/shops-staff-account-chosen.png)

### Variant: staff-account-checking

A moderator session. One Cafe Luna shop note. **Add an account** is open with **@missing** in the
username field. The live lookup is still running, so **Checking that account…** is visible and
**Save account** is disabled.

![21.gifts shops staff account checking](images/shops-staff-account-checking.png)

### Variant: staff-account-missing

A moderator session. One Cafe Luna shop note. **Add an account** is open with **@missing** in the
username field. The live lookup returned no account. **No account with that username. Check the
spelling of the 21.gifts username.** is visible and **Save account** is disabled.

![21.gifts shops staff account missing](images/shops-staff-account-missing.png)

### Variant: staff-account-invalid

A moderator session. One Cafe Luna shop note. **Add an account** is open with **@_** in the
username field. **Use 1–32 characters: a-z, 0-9, hyphen, underscore, or dot, starting with a
letter or digit.** is visible and **Save account** is disabled.

![21.gifts shops staff account invalid](images/shops-staff-account-invalid.png)

### Variant: staff-account-set

A moderator session. The Cafe Luna note includes `shopAccount: { id: 'acc-luna', username: 'luna', name: 'Luna' }`. The card shows the `@luna` link to `/members/acc-luna` and footer **Edit account**. The account panel is closed.

![21.gifts shops staff account set](images/shops-staff-account-set.png)

### Variant: staff-account-error

A moderator session. **Add an account** is open on the Cafe Luna note. The live lookup found the account **@missing**, but it was removed before Save. The save returned 404, so the fallback alert **No account with that username. Check the spelling of the 21.gifts username.** is visible. **Save account** stays disabled, matching the live missing-account state.

![21.gifts shops staff account error](images/shops-staff-account-error.png)

## Screen: /rules

- **URL:** `/rules` — public living-room rules. App chrome (semantic tokens; not the dark marketing shell). No auth gate to view; chrome depends on hydrated session.
- **What the user sees:** Chrome is the page-frame header (wordmark + menu/language inside the rounded sheet). Page heading **Living room rules**, then the lead paragraph with the accent-bordered **The test** callout, three rule cards (kicker **Rule n**, title, body, and a **The test** callout on rules 1 and 2), the Welcome / Allowed / Better not / Forbidden lists as bordered cards with check / minus / cross glyphs (Forbidden has three subheads), the muted **Our house** closing block, and one CTA **Contact 21.gifts** (`/contact`). There is no second back in the document. Unsigned (no session): one top-left arrow that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, wordmark → `/` (the wordmark is not that control), LanguageSwitcher. Hydrated session: `ProfileChromeLeft` (the same arrow; wordmark → `/welcome`) + `SignedInChrome` (Menu with the account header, then **Home** and **Balance**). `IntroduceYourselfOverlay` never opens here; only `/welcome` shows it. Chrome is the page-frame header (wordmark + menu/language inside the rounded sheet). Page heading **Living room rules**, then the lead paragraph with the accent-bordered **The test** callout, three rule cards (kicker **Rule n**, title, body, and a **The test** callout on rules 1 and 2), the Welcome / Allowed / Better not / Forbidden lists as bordered cards with check / minus / cross glyphs (Forbidden has three subheads), the muted **Our house** closing block, and one CTA **Contact 21.gifts** (`/contact`). There is no second back in the document. Unsigned (no session): one top-left arrow that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, wordmark → the localized public home `/{locale}` (the wordmark is not that control), LanguageSwitcher. Hydrated session: `ProfileChromeLeft` (the same arrow; wordmark → `/welcome`) + `SignedInChrome` (Menu with **Home** first). Signed-in chrome may show `IntroduceYourselfOverlay` when `setup` is null and `hasPosted` is false.
- **Actions:** Change language (unsigned), or open **Menu** (signed-in). The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. Read the rules. Open contact. There is no second forum CTA. Dismiss `IntroduceYourselfOverlay` for this mount (Close) or **Write an introduction** (dismisses, focuses the welcome composer via `requestForumCompose` / `FORUM_COMPOSE_EVENT`; `router.push('/welcome')` only when the path is not already `/welcome`).
- **Calls:** `RulesPageChrome`, `PageChrome`, `AppShell`, `Wordmark`, `ProfileChromeLeft`, `SignedInChrome`, `RulesPage`, `RulesDocument`, `LanguageSwitcher`, `HomeWordmark`, `IntroduceYourselfOverlay`.
- **Auth:** None required to view; chrome depends on hydrated session.

### Variant: default

Full rules body with rule card **Only free donations** visible.

![21.gifts living room rules](images/rules.png)

### Variant: signed-in

Hydrated Ada session: one top-left arrow (previous in-app view, or `/welcome` when this tab has none) + wordmark → `/welcome`. The wordmark is not that control. **Menu** top-right (account header, then **Home** and **Balance**). Rule card **Only free donations** still visible.

![21.gifts living room rules signed in](images/rules-signed-in.png)

## Screen: /habit-tracker

- **URL:** `/habit-tracker` — public habit tracker. Every member's habits, periods, and comments. Signed-out visitors (no stored session) can read it; a held-back stored session gets the login card in place of the list, with neither **Log in** nor Menu top right. `OnboardingGate screen="welcome"` with `allowGuest`. HTML `/habit-tracker` is the page, not a GET proxy (Next.js forbids `route.ts` beside this page). JSON is `GET /habits` and `POST /habits`.
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft`, inside the rounded sheet; top right **Log in** without a stored session, Menu with an open wallet, and neither while a session is held back, when the login card replaces the list). The page is a server component; `HabitTrackerTopRight` is the client boundary for that corner. Fill `AppShell` (`align="center"`). Heading **Habit-Tracker**. The schedule line says each habit is daily or weekly in the time zone chosen when it was created, a week can be rated from Monday 08:00 in that zone. People are grouped under their `ownerName`. Each habit is the same note card as a living-room note: name, a Daily or Weekly chip, an Archived chip when it has a last period, the public description when one is set, and one row per period (the date, then Achieved, Partially achieved, Not achieved, or Not rated yet). Comments are public and are not forum posts. Internal notes render only for the owner (`Internal notes:` plus the text). A signed-out visitor uses the header **Log in** and gets no second sign-in link, no add form, no rating pill, and no **Send Bitcoin**. A session sees an add form (Name, Description, Internal notes, a Daily | Weekly pill, **Add habit**). On each of their open habits every returned period is that same pill (Achieved, Partially achieved, Not achieved; nothing pressed when that period is not rated yet). A saved rating leaves that choice pressed. An archived habit keeps those period rows, its comments, and **Send Bitcoin** on someone else's comment, and shows the Archived chip, with no rating pill, Edit, or Archive. **Edit** opens Name, Description, and Internal notes. **Save** and **Cancel** are icons; their accessible names are Save and Cancel, and the word Save is not visible. **Archive** opens the same inline confirm as deleting a note: the sentence, then a check named Confirm archive and an X named Cancel archive. A signed-in account sees **Write a comment** and **Post** on each habit. On the device's local Sunday those controls and **Delete comment** are removed and **Writing is paused on Sunday.** stands in their place. Add, the rating pill, Edit, and Archive stay on Sunday. **Send Bitcoin** (the same Gift control as a forum reply) is on someone else's comment and opens the same amount sheet; on a comment whose author cannot receive yet (`canReceive: false`) it shows disabled next to **Can't receive yet** and opens no sheet. On Sunday that gift shows **Zapping is paused on Sunday.** Menu row **Habit-Tracker** (`nav.habitTracker`, lucide `ListChecks`, `/habit-tracker`) sits immediately after **Living room rules** for every signed-in account.
- **Actions:** Read the list. Sign in. Add a habit. Edit name, description, and internal notes. Rate any returned period on an open habit Achieved, Partially achieved, or Not achieved. An archived habit stays read-only for rating, edit, and archive, and keeps its comments and gift. Archive after confirm. A failed save keeps the list and shows **Could not load or save the tracker. Please try again.** with **Try again** above it. A failed edit keeps that form open under the alert. A failed archive keeps the confirmation open under the alert. A failed add keeps the entered form under the alert. A failed comment keeps that draft under the alert. Saving a new habit, saving an edit, posting a comment, and confirming a comment deletion each leave their own result. An account at least moderator (moderator, fond, software developer, initiator, and founder) sees **Delete comment** before that confirm. **Try again** reloads and does not send that same action again. A different session may send it. **Try again**, and a later load after the session changes, keep that list when the next `GET /habits` also fails. The full-screen error is only when nothing has loaded. Add, comment, delete, and the invoice send `Time-Zone`. Edit, log, and archive do not. Post a comment. Delete a comment when the account is at least moderator (moderator, fond, software developer, initiator, and founder), after the same inline confirm. The check is named Confirm deletion and the X is named Cancel deletion. On the device's local Sunday comment, delete, and the gift are paused. Add, rating, Edit, and Archive are not. Open **Send Bitcoin** (not on a comment whose author cannot receive yet), enter an amount, press **Continue**, and pay in the same pay sheet as a forum reply (**Send to {name}**), with the amount box disabled behind it. **Continue** stays disabled until the spot rate read has settled. **Continue** stays disabled and shows a spinner while the invoice request is in flight. A settled request with no usable rate still allows **Continue**, and the fiat line stays absent. An amount that is not a whole number of sats from 1 through 10,000,000 shows `Expected a JSON body with an integer "amountSats"` and does not open the invoice. A payment that cannot be started shows **Could not start the Bitcoin payment**. Too many payments shows **Too many payments. Please wait a moment and try again.** A wallet that cannot receive the payment shows **The author's wallet cannot receive this Bitcoin payment**. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `HabitTrackerTopRight`, `HabitTrackerPage`, `MemberHabits`, `HabitComments`, `ForumPaySheet`, `useSpotRateState`, `SundayWritingGate`, `SignedInChrome`, `OnboardingGate`, `fetchMemberHabits`, `postMemberHabit`.
- **Auth:** No bearer required to read the page or `GET /habits`. `POST /habits` needs a bearer. `OnboardingGate screen="welcome"` with `allowGuest`. The page does not pay an invoice.

### Variant: default

Signed-out list. Heading **Habit-Tracker**, Ada's habit **Walk** with description **Outside**. The header **Log in** is the only sign-in control. No rating buttons and no **Send Bitcoin**.

![21.gifts habit tracker](images/habit-tracker.png)

### Variant: empty

Signed-out page with **No habits yet.** The schedule line names the daily or weekly cadence and Monday 08:00. It does not name a comment window.

![21.gifts habit tracker empty](images/habit-tracker-empty.png)

### Variant: loading

Signed-out page. **Loading…** while `GET /habits` is in flight.

![21.gifts habit tracker loading](images/habit-tracker-loading.png)

### Variant: error

Signed-out page. **Could not load or save the tracker. Please try again.** and **Try again**.

![21.gifts habit tracker error](images/habit-tracker-error.png)

### Variant: signed-in

Ada's session. **Menu** is top-right. Her habit shows **Internal notes:** and **secret**, the rating pill **Achieved**, and **Add habit**. Bea's comment shows **Send Bitcoin**.

![21.gifts habit tracker signed in](images/habit-tracker-signed-in.png)

### Variant: menu-open

Ada's session. **Menu** is open on this page. **Habit-Tracker** is in the menu. The closed signed-in page does not cover this.

![21.gifts habit tracker menu open](images/habit-tracker-menu-open.png)

### Variant: add-weekly

Ada's session. **Weekly** is selected on the new-habit cadence. The signed-in page shows **Daily** selected and does not cover this.

![21.gifts habit tracker add weekly](images/habit-tracker-add-weekly.png)

### Variant: rated-achieved

Ada's session. She pressed **Achieved** on her open habit and the tracker returned that status. **Achieved** is pressed. The signed-in page shows the period not rated yet and does not cover this.

![21.gifts habit tracker rated achieved](images/habit-tracker-rated-achieved.png)

### Variant: rated-partial

Ada's session. She pressed **Partially achieved** on her open habit and the tracker returned that status. **Partially achieved** is pressed. The achieved rating does not cover this.

![21.gifts habit tracker rated partial](images/habit-tracker-rated-partial.png)

### Variant: rated-missed

Ada's session. She pressed **Not achieved** on her open habit and the tracker returned that status. **Not achieved** is pressed. The other ratings do not cover this.

![21.gifts habit tracker rated missed](images/habit-tracker-rated-missed.png)

### Variant: donate

Ada's session on someone else's comment. **Send Bitcoin** is open. **Amount** and **Continue** are visible.

![21.gifts habit tracker donate](images/habit-tracker-donate.png)

### Variant: donate-rate-pending

Ada's session on someone else's comment. **Send Bitcoin** is open while the spot rate is still loading. The amount is **1.00** in USD. Under the amount is **No exchange rate yet**. **Continue** stays available. The payment error for a settled missing rate is not shown, and no bitcoin equivalent line is shown.

![21.gifts habit tracker donate rate pending](images/habit-tracker-donate-rate-pending.png)

### Variant: donate-rate-loading

Ada's session on someone else's comment. **Send Bitcoin** is open, the amount is **1.00** USD, and **Continue** was pressed while the gift-day rate was still loading. The sheet shows **The USD exchange rate is still loading.** **Continue** is disabled. The sheet from before that press does not cover this.

![21.gifts habit tracker donate rate loading](images/habit-tracker-donate-rate-loading.png)

### Variant: donate-fiat

Ada's session on someone else's comment. **Send Bitcoin** is open and the amount switch is on **USD**. The field shows the fiat figure, and the bitcoin equivalent sits under it.

![21.gifts habit tracker donate fiat](images/habit-tracker-donate-fiat.png)

### Variant: donate-invoice

Ada's session after **Continue** on someone else's comment. The pay sheet slides up over the dimmed page: **Send to Bea**, **₿21** large with **$0.02** under it, and the in-app wallet pay slot; in this build the wallet is not configured, so it says **Your 21.gifts wallet is not available here, so this cannot be paid.** The amount box stays under the comment, disabled. No invoice QR. The raw invoice is not shown.

![21.gifts habit tracker donate invoice](images/habit-tracker-donate-invoice.png)

### Variant: donate-habit-amount

Ada's session. **Send Bitcoin** is open and the amount is 0. **Expected a JSON body with an integer "amountSats"** sits under the amount, and **Continue** is already off. No payment starts.

![21.gifts habit tracker donate habit amount](images/habit-tracker-donate-habit-amount.png)

### Variant: donate-request

Ada's session. **Send Bitcoin** is open. **Continue** was pressed and the payment could not be started. The sheet shows **Could not start the Bitcoin payment**.

![21.gifts habit tracker donate request](images/habit-tracker-donate-request.png)

### Variant: donate-request-pending

Ada's session. **Send Bitcoin** is open. **Continue** was pressed and the payment request has not finished. **Continue** stays disabled and shows a spinner. The failed-request sheet does not cover this.

![21.gifts habit tracker donate request pending](images/habit-tracker-donate-request-pending.png)

### Variant: donate-rate-limit

Ada's session. **Send Bitcoin** is open. **Continue** was pressed and the payment was refused for too many payments. The sheet shows **Too many payments. Please wait a moment and try again.**

![21.gifts habit tracker donate rate limit](images/habit-tracker-donate-rate-limit.png)

### Variant: donate-author-wallet

Ada's session. **Send Bitcoin** is open. **Continue** was pressed and the author's wallet cannot receive the payment. The sheet shows **The author's wallet cannot receive this Bitcoin payment**.

![21.gifts habit tracker donate author wallet](images/habit-tracker-donate-author-wallet.png)

### Variant: comment-cannot-receive

Ada's session. A comment by a member who cannot receive yet (`canReceive: false`) shows the label **Can't receive yet** and a disabled **Send Bitcoin** gift; it opens no sheet.

![21.gifts habit tracker comment cannot receive](images/habit-tracker-comment-cannot-receive.png)

### Variant: comment-cannot-receive-sunday

The comment-cannot-receive state on the device's local Sunday. The disabled gift and its **Can't receive yet** label sit in the zap gate, so **Zapping is paused on Sunday.** stands in their place.

![21.gifts habit tracker comment cannot receive sunday](images/habit-tracker-comment-cannot-receive-sunday.png)

### Variant: sunday

Ada's session on the device's local Sunday. **Add habit**, **Edit**, **Archive**, and the rating pill stay. **Write a comment**, **Post**, and **Delete comment** are gone, and **Writing is paused on Sunday.** stands in their place. **Send Bitcoin** is gone, and **Zapping is paused on Sunday.** stands in its place.

![21.gifts habit tracker sunday](images/habit-tracker-sunday.png)

### Variant: editing

Ada's session after **Edit** on her open habit. Name, Description, and Internal notes are open. **Save** and **Cancel** are icons. The word Save is not visible.

![21.gifts habit tracker editing](images/habit-tracker-editing.png)

### Variant: archive-confirm

Ada's session after **Archive** on her open habit. The card shows **Archive this habit? Its history stays visible.** with icon buttons named Confirm archive and Cancel archive. The words are not on the buttons.

![21.gifts habit tracker archive confirm](images/habit-tracker-archive-confirm.png)

### Variant: delete-comment

Ada's session, at least a moderator, before **Delete comment** is pressed. The trash control named Delete comment is on someone else's comment. The confirmation is not open.

![21.gifts habit tracker delete comment](images/habit-tracker-delete-comment.png)

### Variant: delete-comment-confirm

Ada's session, at least a moderator, after **Delete comment** on someone else's comment. The card shows **Delete this comment from the Habit-Tracker?** with icon buttons named Confirm deletion and Cancel deletion.

![21.gifts habit tracker delete comment confirm](images/habit-tracker-delete-comment-confirm.png)

### Variant: delete-comment-error

Ada's session, at least a moderator. **Confirm deletion** was pressed and the save failed. The alert **Could not load or save the tracker. Please try again.** and **Try again** sit above the list. The confirmation is closed, the comment is still there, and **Delete comment** is visible again. The edit form and the archive confirmation are not open.

![21.gifts habit tracker delete comment error](images/habit-tracker-delete-comment-error.png)

### Variant: archived

Ada's session after **Confirm archive**. The habit shows the **Archived** chip, the period row (including **Not rated yet**), the comment, and **Send Bitcoin**. The rating pill, **Edit**, and **Archive** are gone.

![21.gifts habit tracker archived](images/habit-tracker-archived.png)

### Variant: save-error

Ada's session. A rating failed while the list was already loaded. The alert **Could not load or save the tracker. Please try again.** and **Try again** sit above the habit list, which stays visible. The edit form and the archive confirmation are not open. This is not the signed-out load failure.

![21.gifts habit tracker save error](images/habit-tracker-save-error.png)

### Variant: edit-save-error

Ada's session. **Edit** is open and **Save** failed. The same alert and **Try again** sit above the list. Name, Description, Internal notes, **Save**, and **Cancel** stay open. The archive confirmation is not open.

![21.gifts habit tracker edit save error](images/habit-tracker-edit-save-error.png)

### Variant: archive-confirm-error

Ada's session. **Confirm archive** was pressed and the save failed. The same alert and **Try again** sit above the list. **Archive this habit? Its history stays visible.** stays, with Confirm archive and Cancel archive. The edit form is not open.

![21.gifts habit tracker archive confirm error](images/habit-tracker-archive-confirm-error.png)

### Variant: add-error

Ada's session. **Add habit** was pressed with Name **Stretch** and the save failed. No habit was stored. The alert **Could not load or save the tracker. Please try again.** and **Try again** stay above **No habits yet.** The Name field still shows **Stretch**. The edit form and the archive confirmation are not open.

![21.gifts habit tracker add error](images/habit-tracker-add-error.png)

### Variant: add-name-empty

Ada's session. **Add habit** was pressed with an empty Name. **Enter a habit name** sits under the field and **Add habit** stays off. No habit was stored. Needle `Enter a habit name`.

![21.gifts habit tracker add name empty](images/habit-tracker-add-name-empty.png)

### Variant: add-name-too-long

Ada's session. The add Name is longer than 80 characters. **Keep the habit name to 80 characters** shows under the field before **Add habit** is pressed, and **Add habit** stays off. Needle `Keep the habit name to 80 characters`.

![21.gifts habit tracker add name too long](images/habit-tracker-add-name-too-long.png)

### Variant: comment-error

Ada's session. **Post** was pressed with the draft **still here** and the save failed. The same alert and **Try again** stay. **Write a comment** still shows **still here**. The edit form and the archive confirmation are not open.

![21.gifts habit tracker comment error](images/habit-tracker-comment-error.png)

### Variant: comment-empty

Ada's session. **Post** was pressed with an empty comment on her open habit. **Enter a comment** sits under **Write a comment** and **Post** stays off. Needle `Enter a comment`.

![21.gifts habit tracker comment empty](images/habit-tracker-comment-empty.png)

### Variant: add-saved

Ada's session after **Add habit** saved **Stretch**. That habit is on the list and the add form Name field is empty.

![21.gifts habit tracker add saved](images/habit-tracker-add-saved.png)

### Variant: edit-saved

Ada's session after **Save** on an open edit. The habit name is **Stretch**. The edit form is closed.

![21.gifts habit tracker edit saved](images/habit-tracker-edit-saved.png)

### Variant: comment-posted

Ada's session after **Post**. The new comment **kept this** is on the habit.

![21.gifts habit tracker comment posted](images/habit-tracker-comment-posted.png)

### Variant: comment-deleted

Ada's session, at least a moderator, after **Confirm deletion**. The comment is gone and the card says **No comments yet.**

![21.gifts habit tracker comment deleted](images/habit-tracker-comment-deleted.png)

## Screen: /contact

- **URL:** `/contact` — signed-in in-app contact (the only way to reach 21.gifts). Same onboarding gate as `/welcome` (`account.setup` null; name may be skipped; username and living-room rules agreement required).
- **What the user sees:** Fill `AppShell` with one top-left arrow (`ProfileChromeLeft`; previous in-app view, or `/welcome` when this tab has none) and wordmark → `/welcome` top-left and one **Menu** top-right (see **Signed-in header**); open the Menu for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Contact**, lead **Write to 21.gifts here — there is no email address. This is the only way to reach us.**, link to **Living room rules**, composer textarea with an icon-only **Send** control (`contact.send` catalog `aria-label`, no visible Send text). A missing name, username, or rules agreement opens `RequirementsOverlay` (no Skip) before the send retries. A wallet is not required for contact. A successful send opens the official 21.gifts thread in `/messages`. `IntroduceYourselfOverlay` never opens here; only `/welcome` shows it.
- **Actions:** Send a message, complete a `RequirementsOverlay` for a missing name, username, or rules agreement, open the rules; the top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none; open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `ContactPage`, `ContactLoader`, `ContactScreen`, `RequirementsOverlay`, `SignedInChrome`, `OnboardingGate`, `postContact` (`POST /contact/submit`), `fetchConversations`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`.

### Variant: default

Idle composer with lead and rules link.

![21.gifts contact](images/contact.png)

### Variant: validation-error

Click **Send** with an empty composer → **Enter a message**. **Send** stays off.

![21.gifts contact validation error](images/contact-validation-error.png)

### Variant: success

After a successful send the app navigates to `/messages?c=` and shows the official **21.gifts** thread (the message body, not a dead-end thank-you sentence). Composer visible with the photo icon row (**Take a photo** and ImagePlus attach) above the message. The message and send share one row; the amount sits under the message.

![21.gifts contact success](images/contact-success.png)

## Screen: /members/[accountId]

- **Purpose:** Signed-in member identity card (public profile photo and wide image above the heading when stored — on someone else's card a missing slot draws nothing and is not an add button; the owner gets **Add a wide image** and **Add a profile photo** — chart, About me inside the card — not a forum post, name, location, public `username@21.gifts`, role pill, copy-profile-link, and clickable post/reply counts from `postCount` / `replyCount`) with on-demand activity feeds below the card. When the shown account has role `fond` and a username, one full-width primary **Fond overview** `ButtonLink` (`size="lg"`) sits directly under the name row and links to `/fonds/<username>`; every other role and a missing username show no link. A successful empty series and in-flight activity show `profile.chartEmpty` (**No gifts yet.**); a thrown activity load shows `profile.chartError` (**Could not load gifts.**); the gift chart never says **Loading…** and has no retry control. Directly under it, `LoanBalanceChart` shows the sats the member still owes and the sats still owed to them: empty or in-flight renders nothing, a thrown load is `profile.loanChartError`, and the line includes zero and may fall below zero. Location is read-only on someone else's card. When the signed-in account id matches, the owner edits the centered name, location, About me, profile photo, and wide image on this same card, including the same press results as `/profile`. Own profiles use this route too (forum author names navigate here, not `/profile`). When the viewer is a moderator and the subject is someone else, staff Trust Chain actions (Verify, Propose, Confirm, or Appoint) and the already-on-chain link sit behind the closed **Moderator functions** disclosure, not always visible. About me is not a `ForumBoard` post; **Translate** (Languages icon) sits on the About me text when `profileMessage.id` is set, and in the footer icon row with react / copy on feed notes and replies via `TranslatableNoteBody` (`controlSlotId`), which portals `NoteTranslate`, when the language differs from the UI locale. Heart (lucide Heart; `forum.heartAmount` “Send ₿21” with a loaded account, otherwise `forum.heart` “Send ₿1”) is icon-only in that same footer row after Translate and before React or Gift; it shows on a note or reply that is not deleted, not the viewer's own, and whose author can receive (`payable`), including a signed-out card, and never on the external author profile; when the author cannot receive yet (`authorCanReceive: false`) the heart and its count show disabled with **Can't receive yet** before them; a signed-out or read-only tap does nothing; a payable tap vibrates and shows the filled heart and **+1** at once, before any request, for 700 ms. The in-card reply composer includes an **Amount** sats field; empty text and an empty amount invoices 21 sats (except toward an author who cannot receive yet: then it shows `forum.errorEmpty` and invoices nothing); a reply with text and an empty amount is unpaid for a verified member and for every role on their own note (that form has no **Amount** field, an empty reaction there shows `forum.errorEmpty` instead of paying, and the member's own payable reactions show no Gift: a wallet cannot pay itself), otherwise 1 sat to 21.gifts on the composer slot (`payHost: composer`, `payMessageId` = compose-target note); extra gifts and Gift-open stay on the card (`payHost: card`); an amount of 0 is billed as 1 sat. Posts, replies, shops, and credits use `forumPhotoSrc` (`/messages/{id}/photo.jpg`, extra stills `/photo/{n}.jpg`). About me stays a `fetchMessagePhoto` blob. Top-level posts with a positive `goalSats` show `ForumGoalBar` (orange through 100%, in-flow green overflow, uncapped percent), same as `/welcome`. ForumBoard does not paint photos on nested replies. A missing name or rules agreement on a reply opens `RequirementsOverlay` (no Skip); a missing wallet is explained in the same dialog. `IntroduceYourselfOverlay` never opens here; only `/welcome` shows it. When a username is set, a centered `QrCode` (label `profile.giftsQr`) under the address encodes `openCryptoPayQrValue` (`https://<domain>/pl/?lightning=` plus the uppercase LNURL of `https://<domain>/.well-known/lnurlp/<local>`), including on a smartphone. A missing username shows no QR. Without a receiving address (`lightningAddress: null`), **Can't receive yet** replaces the address, the QR, and **Shop sticker**. When the member can receive and the viewer is someone else, signed in, with a ready wallet, **Send from your wallet** (`SendFromWalletButton`, the same link as on the public Fond page) sits directly under the address and opens the wallet's Send flow for it (`/wallet?send=<username>`). When the member can receive, under that QR a labeled **Shop sticker** button (`profile.shopSticker`, `Button size="sm" variant="secondary"`) opens `ShopStickerOverlay`: a preview of a printable shop-window sticker carrying the same `openCryptoPayQrValue`, and a download as PDF (vector, 134.4 mm), PNG or JPG (3000 px), or SVG. The files are made in the browser (`shopStickerBlob`); nothing is sent to the api. Every pay sheet on this screen (a gift, a paid reaction, or a paid reply) follows the same in-app wallet rule as the forum pay sheet on `/welcome`: it pays from the in-app wallet only (the `sparkInvoice`, otherwise the `pr`, which is also paid when the wallet refuses the Spark invoice); without a usable wallet it shows the unavailable or failed state, never an invoice QR or a link to another wallet app.
- **Inputs:** Bearer session; `accountId` UUID; `GET /forum/members/:id` for the profile and activity counts; `GET /forum/members/:id/activity` (gift and loan series) even before the member's wallet is verified; `GET /fx/spot` (via `useSpotRate`) so an unsent preview can use the current spot; a feed amount or a posted ask with a passed stored object shows that stored string as-is, and a null or missing field shows the current spot, and stays off the line only when that spot is not loaded (no FiatPicker on the chart or the feed — member profiles are always signed-in); on-demand `GET /forum/members/:id/posts` or `GET /forum/members/:id/replies` for the selected feed.
- **Actions:** The card shows the gift chart and, directly under it, `LoanBalanceChart`. On the signed-in member's own credit, use **Pay early or end collecting** while it is open below goal, otherwise **Repay your loan**, to open `/loans/repay`. Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**, then a quiet **Version {version}** line (`app.version`); the top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none; expand role hint; copy the profile link (`profile.copyLink` **Copy link to this profile** → origin `/l/` plus the first 8 hex chars of the account id); Message on the card when another member has a `profileMessage`; translate a foreign-language About me text when `profileMessage.id` is set, and a foreign-language feed note or reply (**Translate**, Languages icon, / Show original / Show translation); click **1 post** or **N posts** (`profile.postCount`) or **1 reaction** or **N reactions** (`profile.replyCount`) to open that `ForumBoard` feed below the card, or click the pressed count again to collapse it. Posts show React and do not show Send Bitcoin; a payable reply card in the replies feed shows Gift (a reply whose author cannot receive yet shows it disabled with **Can't receive yet**). Expanding a reply with a `parentId` navigates to `/messages/{parentId}`. Verified members may post unpaid replies, and so may every role on their own note (no **Amount** field there); below verified a text reply to someone else's note invoices 1 sat to 21.gifts on the composer slot (`payHost: composer`, `payMessageId` = compose-target note); extra gifts and Gift-open stay on the card (`payHost: card`). When a listed feed is shorter than its count, a muted `profile.activityLatest` truncation line shows the displayed and total counts. Posts, replies, shops, and credits use `forumPhotoSrc`; About me stays a `fetchMessagePhoto` blob. Complete a `RequirementsOverlay` for a missing name or rules agreement before a reply. Staff viewing another member can open **Verify** (`/members/[accountId]/verify`; it does not post from the card), Propose, Confirm, or Appoint after opening the closed **Moderator functions** disclosure; already-on-chain is a link behind the same disclosure. When a username is set, press **Shop sticker**, pick PDF, PNG, JPG, or SVG, and **Download** the file `21gifts-shop-sticker-<username>.<format>`; a failure shows an alert and the next try clears it. The identity card has no edit when the viewer is someone else. When the signed-in account id matches, name and location edit on this card. A moderator sees **Edit shop note** on a shop post in the posts feed.
- **Shop activity:** The `profile.shopCount` Shops button sits after reactions, renders only when optional `shopCount > 0`, and opens the on-demand shops `ForumBoard` from `GET /forum/members/:id/shops`. It behaves like the posts feed, including top-level expansion and moderator shop-note editing; shop notes are not removed from Posts.
- **Credit activity:** The `profile.creditCount` Credits button sits after shops, renders only when optional `creditCount > 0`, and opens the on-demand credits `ForumBoard` from `GET /forum/members/:id/credits`. It behaves like the posts feed, including top-level expansion, photos, truncation, empty state, and shared pay/expand state, and does not pass `shopNoteEdit`. Credit notes remain in Posts.

- **Used by:** Route `/members/[accountId]` (`MemberProfilePage` / `MemberProfileLoader` / `MemberProfileScreen`).
- **Auth:** Bearer; `OnboardingGate screen="profile"`.

### Variant: default

Member identity card with About me inside the card when `aboutMe` is set; location is read-only on someone else's card; Message on the card when another member has a `profileMessage`. Not a forum post. A successful empty series and in-flight activity show `profile.chartEmpty` (**No gifts yet.**); a thrown activity load shows `profile.chartError` (**Could not load gifts.**); the gift chart never says **Loading…** and has no retry control. Directly under it, `LoanBalanceChart` shows the sats the member still owes and the sats still owed to them: empty or in-flight renders nothing, a thrown load is `profile.loanChartError`, and the line includes zero and may fall below zero.

![21.gifts member profile](images/members.png)

### Variant: fond

Member card whose shown account has role `fond` and username `tondo-fond`. The **Fond** role pill sits beside the name, and one full-width primary **Fond overview** `ButtonLink` (size `lg`) sits directly under the name row, above location, gifts, counts, and the activity feeds. The link goes to `/fonds/tondo-fond`. The same card is not shown for any other role, and a `fond` account without a username has no link. The back control and the rest of the layout stay unchanged.

![21.gifts member profile fond](images/members-fond.png)

### Variant: software-developer

Member identity card for a member whose role is `software_developer`. Beside the name, a clickable **Software Developer** role pill. It is the one role pill; no second Verified pill appears. About me and Message stay as on the default member card. The pill shows the account's api role.

![21.gifts member software developer](images/members-software-developer.png)

### Variant: send-from-wallet

A signed-in member whose wallet is ready opens someone else's profile, and that person can receive. In the **21.gifts address** block, directly under `carol@21.gifts`, the full-width primary pill **Send from your wallet** (`SendFromWalletButton`, `wallet.sendFromWallet`) sits above the Open CryptoPay QR and **Shop sticker**. It is a client-side link to `/wallet?send=carol`, which opens the existing Send flow of the wallet with that address already read, on the amount step. It is not shown on your own profile, signed out, while the wallet is connecting, failed, or not available, or when the member cannot receive yet (**Can't receive yet**).

![21.gifts member profile with Send from your wallet](images/members-send-from-wallet.png)

### Variant: images

Member card with both public pictures above the heading: the wide image and the round profile photo overlapping its lower edge. Neither is the About me photo. No add buttons.

![21.gifts member profile images](images/members-images.png)

### Variant: photo-only

Member card with only the round profile photo above the heading, centered. No wide image and no add button.

![21.gifts member profile photo](images/members-photo-only.png)

### Variant: banner-only

Member card with only the wide image above the heading. No round photo and no add button.

![21.gifts member wide image](images/members-banner-only.png)

### Variant: posts-open

Identity card with counts; posts button pressed; post card 'Second post from Carol.' in the feed.

![21.gifts member posts open](images/members-posts-open.png)

### Variant: pay-rate-loading

Posts are open. A payable reply has **Gift** open, the amount is **1.00** USD, and **Continue** was pressed while the gift-day rate was still loading. The sheet shows **The USD exchange rate is still loading.** **Continue** is disabled.

![21.gifts member pay rate loading](images/members-pay-rate-loading.png)

### Variant: reply-rate-loading

Posts are open and Carol's note is expanded. The reaction amount is **1.00** USD, and **Post** was pressed while the gift-day rate was still loading. The composer shows **The USD exchange rate is still loading.** **Post** is disabled.

![21.gifts member reply rate loading](images/members-reply-rate-loading.png)

### Variant: mention-suggest-reply

Posts are open, Carol's note is expanded, its reaction field contains `@`, and the People list is open.

![21.gifts member reply mention suggestions](images/members-mention-suggest-reply.png)

### Variant: mention-inserted-reply

Choosing `@ada` from that open list writes `@ada ` into the reaction field and closes the list.

![21.gifts member reply mention inserted](images/members-mention-inserted-reply.png)

### Variant: posts-open-photo

Identity card; posts pressed; profile note hidden; the listed post has `hasPhoto` and shows the inline photo (`Photo from Carol`) above the text, same ForumBoard paint as `/welcome` `photo`.

![21.gifts member posts open with photo](images/members-posts-open-photo.png)

### Variant: posts-open-goal-110

Identity card; posts pressed; profile note hidden; the listed post has `sats: 23100` and `goalSats: 21000`. The ask is defined in bitcoin, so `ForumGoalBar` names **Ask ₿21'000 · $21.00** and the note amount is **₿23'100 · $23.10** (the viewer's USD from the current spot). Full orange plus in-flow green overflow and label **110%**, same as `/welcome` `goal-110`.

![21.gifts member posts open with 110 percent goal](images/members-posts-open-goal-110.png)

### Variant: posts-open-goal-fiat

Identity card; posts pressed; the listed English post is defined as **$1.50** with frozen **₿1'000** and label **0%**. No second dollar amount. The note matches the UI language, so the card does not offer Translate. The received amount is **₿0 · $0.00**.

![21.gifts member posts open with fiat goal](images/members-posts-open-goal-fiat.png)

### Variant: posts-open-goal-credit

Identity card; posts pressed; the listed post has `sats: 10500`, `goalSats: 21000`, `goalRepayable: true`, and `goalTermDays: 30`. The ask is defined in bitcoin, so the loan block under the text: a small muted **Loan request** label with the hand-and-coins icon and the ask **₿21'000 · $21.00** on the right, the orange bar at **50%**, and **₿10'500 · $10.50 of ₿21'000 · $21.00 lent**, the note amount **₿10'500 · $10.50**, and a **Loan** tag. The block offers **Repayment list**, a link to /messages/<id>/repayment-list, and **Lend**. The repayment plan and the day list are not on this card.

![21.gifts member posts open with credit goal](images/members-posts-open-goal-credit.png)

### Variant: posts-open-loan-lend

Signed-in Ada on Carol's profile; posts pressed; Carol's one post is a loan that still collects (`sats: 10500` of `goalSats: 21000`, 30 days). After **Lend** in its loan block is pressed, the card opens its money reaction: the amount field reads **Amount to lend** and has the focus, then the reaction line and **Post**.

![21.gifts member posts loan lend](images/members-posts-open-loan-lend.png)

### Variant: posts-open-loan-lend-cannot-receive

Signed-in Ada on Carol's profile; posts pressed; Carol's collecting loan has `authorCanReceive: false`. **Lend** in the loan block shows disabled and opens nothing, and the action row shows **Can't receive yet**.

![21.gifts member posts loan lend cannot receive](images/members-posts-open-loan-lend-cannot-receive.png)

### Variant: posts-open-loan-pay

The same loan after **₿210** and `Count me in!` were posted. The pay sheet slides up over the dimmed profile: **Lend to Carol**, **₿210** large with **$0.21** under it, and the full-width wallet button **Lend ₿210 · $0.21** (the in-app wallet confirm view). The muted note **You are lending to Carol. Once the loan is fully funded, you get it back in 30 daily payments.** stays at the top of the disabled reaction form behind the sheet, scrolled to the top of the window.

![21.gifts member posts loan pay](images/members-posts-open-loan-pay.png)

### Variant: posts-open-loan-heart-closed

Ada is on Carol's posts list while Carol's loan still looks open, but the heart invoice answers `credit_closed`. The heart rolls back and the profile card shows the red line **This loan is no longer collecting and cannot receive more money.**

![21.gifts member posts closed loan heart refusal](images/members-posts-open-loan-heart-closed.png)

### Variant: posts-open-loan-heart-refreshed-closed

After that refused heart, Carol's refreshed post authoritatively closes the below-goal loan. The red **This loan is no longer collecting and cannot receive more money.** alert remains on the profile card, while the heart and **Lend** controls have disappeared.

![21.gifts member posts refreshed closed loan heart refusal](images/members-posts-open-loan-heart-refreshed-closed.png)

### Variant: posts-open-loan-pay-closed

The same profile loan after **Lend**, **₿210**, and `Count me in!` are submitted and the contribution invoice answers `credit_closed`. The amount form stays open without a pay sheet and shows **This loan is no longer collecting and cannot receive more money.** in red.

![21.gifts member posts closed loan payment refusal](images/members-posts-open-loan-pay-closed.png)

### Variant: posts-open-loan-initial-closed

Ada sees Carol's posts list with a below-goal loan that arrives with authoritative `goalClosedAt`: **₿10'500 · $10.50 of ₿21'000 · $21.00**. The initial profile card has no **Lend**, heart, amount entry, or pay sheet.

![21.gifts member posts initially closed loan](images/members-posts-open-loan-initial-closed.png)

### Variant: posts-open-loan-pay-full

Carol's loan once it is full (`sats` equals `goalSats`): the loan block reads **Fully funded** and offers no **Lend**, so the money reaction is opened with **React** and keeps the label **Amount**. After **₿210** is posted, the pay sheet reads **Send to Carol**, **₿210** large with **$0.21** under it, and the full-width wallet button **Send ₿210 · $0.21**. Behind it, at the top of the disabled reaction form, the note says **This loan is already fully funded. What you send now is a gift to Carol.**

![21.gifts member posts loan pay full](images/members-posts-open-loan-pay-full.png)

### Variant: posts-open-loan-lent

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only), with the page clock held. Carol's loan (`sats: 10500` of `goalSats: 21000`) after **Lend**, **₿210** and `Count me in!` were posted; the payment poll then sees the loan's sats rise, so the payment flow closed the sheet, not the member. In place of the pay step the sheet over the dimmed profile shows its success step, a green check, **Lent to Carol** and **₿210** large with **$0.21** under it, with no button. Behind it the loan block counts **₿10'710 · $10.71 of ₿21'000 · $21.00 lent**, and the reaction form, now empty, stays disabled while the success step shows. After 1.4 s the sheet slides away; a tap on the dimmed page or Escape lets it go at once.

![21.gifts member posts loan lent](images/members-posts-open-loan-lent.png)

### Variant: posts-open-loan-tag-open

Same post as **posts-open-goal-credit**, after **Loan** is pressed. A line under the name says a loan is paid back.

![21.gifts member posts loan tag open](images/members-posts-open-loan-tag-open.png)

### Variant: posts-open-donation-tag-open

Same post as **posts-open-goal-110**, after **Donation** is pressed. A line under the name says a donation is a gift and is not paid back.

![21.gifts member posts donation tag open](images/members-posts-open-donation-tag-open.png)

### Variant: posts-open-repay-today

Identity card of the signed-in member; posts pressed; the listed post is her own filled credit (`accountId` matches the signed-in account, `sats` equals `goalSats`). The loan block reads **Fully funded** at **100%**, without **Lend**. **Repay your loan** is a link to `/loans/repay`. **Repayment list** is also a link. The day list is not on this card.

![21.gifts member posts repay today](images/members-posts-open-repay-today.png)

### Variant: posts-open-repay-collecting

Identity card of the signed-in member; posts pressed; the listed post is her own credit at **50%** and still has no `goalClosedAt`. There is no **Lend**. **Pay early or end collecting** is a link to `/loans/repay`; **Repayment list** remains a link.

![21.gifts member posts repay collecting](images/members-posts-open-repay-collecting.png)

### Variant: posts-open-repay-closed

Identity card of the signed-in member; posts pressed; the listed own credit is manually closed at **50%** with `goalClosedAt`. There is no **Lend**. **Repay your loan** links to `/loans/repay`; **Repayment list** remains a link.

![21.gifts member posts repay closed underfunded loan](images/members-posts-open-repay-closed.png)

### Variant: posts-open-photos

Identity card; posts pressed; profile note hidden; the listed post has `hasPhoto` and `photoCount: 2` and shows two stills (`Photo from Carol`) in `ForumPhotoGallery` (horizontal snap row, `data-scroll-x`, 88% peek, `1/2` chip, dots) above the text, same ForumBoard paint as `/welcome` `photos`.

![21.gifts member posts open with photos](images/members-posts-open-photos.png)

### Variant: replies-open

Identity card; replies pressed; no pinned profile-note card; reply card 'A reply from Carol.'

![21.gifts member replies open](images/members-replies-open.png)

### Variant: replies-open-hearts

Identity card; posts pressed; the profile note **Hello from my profile note.** shows **♡ 2**; **Show reactions** is pressed; the reply card **A reply from Carol.**; below it **Hearts (2)** with Grace's Verified pill and **₿21**, then a deleted account and **₿1'000**, newest first with times.

![21.gifts member replies open hearts](images/members-replies-open-hearts.png)

### Variant: replies-open-hearts-role

The same Hearts list with Grace's **Verified** pill pressed. The hint **A moderator has met this person in real life and confirmed they are real.** appears under her heart row. The deleted row below keeps its placeholder and **₿1'000**.

![21.gifts member replies open hearts role](images/members-replies-open-hearts-role.png)

### Variant: shops-open

Identity card; **1 shop** pressed; no pinned profile-note card; shop card 'A shop from Carol.'

![21.gifts member shops open](images/members-shops-open.png)

### Variant: credits-open

Identity card; **1 credit** pressed; no pinned profile-note card; credit card 'A credit from Carol.'

![21.gifts member credits open](images/members-credits-open.png)

### Variant: posts-loading

Identity card; posts count pressed; feed shows Loading…; no pinned profile-note card.

![21.gifts member posts loading](images/members-posts-loading.png)

### Variant: replies-loading

Identity card; replies count pressed; feed shows Loading…; no pinned profile-note card.

![21.gifts member replies loading](images/members-replies-loading.png)

### Variant: shops-loading

Identity card; **1 shop** pressed; feed shows Loading…; no pinned profile-note card.

![21.gifts member shops loading](images/members-shops-loading.png)

### Variant: credits-loading

Identity card; **1 credit** pressed; feed shows Loading…; no pinned profile-note card.

![21.gifts member credits loading](images/members-credits-loading.png)

### Variant: posts-error

Identity card; posts count pressed; feed error `Could not load messages. Please try again.` and Try again; no pinned profile-note card. Shown only when the list itself cannot be read; one note that cannot be shown (an empty About me note) is left out and the other posts render.

![21.gifts member posts error](images/members-posts-error.png)

### Variant: replies-error

Identity card; replies count pressed; feed error and Try again; no pinned profile-note card.

![21.gifts member replies error](images/members-replies-error.png)

### Variant: shops-error

Identity card; **1 shop** pressed; feed error `Could not load messages. Please try again.` and Try again; no pinned profile-note card.

![21.gifts member shops error](images/members-shops-error.png)

### Variant: credits-error

Identity card; **1 credit** pressed; feed error `Could not load messages. Please try again.` and Try again; no pinned profile-note card.

![21.gifts member credits error](images/members-credits-error.png)

### Variant: posts-truncated

Identity card; posts count 3 pressed; one listed post; muted `Showing the latest 1 of 3.`; no pinned profile-note card.

![21.gifts member posts truncated](images/members-posts-truncated.png)

### Variant: replies-truncated

Identity card; replies count 3 pressed; one listed reply; muted `Showing the latest 1 of 3.`; no pinned profile-note card.

![21.gifts member replies truncated](images/members-replies-truncated.png)

### Variant: shops-truncated

Identity card; **3 shops** pressed; one listed shop note; muted `Showing the latest 1 of 3.`; no pinned profile-note card.

![21.gifts member shops truncated](images/members-shops-truncated.png)

### Variant: credits-truncated

Identity card; **3 credits** pressed; one listed credit note `A credit from Carol.` with `sats: 10500`, `goalSats: 21000`, `goalRepayable: true`, and `goalTermDays: 30`. The ask is defined in bitcoin, so the loan block under the text: a small muted **Loan request** label with the hand-and-coins icon and the ask **₿21'000 · $21.00** on the right, the orange bar at **50%**, and **₿10'500 · $10.50 of ₿21'000 · $21.00 lent**, the note amount **₿10'500 · $10.50**, and a **Loan** tag. The block offers **Repayment list**, a link to /messages/<id>/repayment-list, and **Lend**. The repayment plan and the day list are not on this card. Muted `Showing the latest 1 of 3.`; no pinned profile-note card.

![21.gifts member credits truncated](images/members-credits-truncated.png)

### Variant: note-null

Member identity card only (`profileMessage: null`, `aboutMe` null); copy-profile-link still on the card; no About me heading; no forum card. A member who saved an empty About me looks the same: a profile note with no text, no media, and 0 sats reads as no note, so the profile does not fail to load.

![21.gifts member profile without note](images/members-note-null.png)

### Variant: missing

Malformed or unknown id → **This profile could not be found.**

![21.gifts member profile missing](images/members-missing.png)

### Variant: error

Failed fetch → error copy and **Try again**.

![21.gifts member profile error](images/members-error.png)

### Variant: own

Signed-in visitor viewing their own `/members/:id` card.

![21.gifts member profile own](images/members-own.png)

### Variant: overlay-wallet

Named visitor with living-room rules agreed whose wallet is not set up (the api lists `lightning-address` as missing). Posts feed open, listed note expanded, reply filled with the **Amount** field visible, **Post** clicked. `RequirementsOverlay` dialog **Your wallet is not set up** with the sentence that gifts and posts need the member's own 21.gifts wallet and the labeled link **Open your wallet** to `/wallet`. No form and no **Skip**. Close (X) is present.

![21.gifts member overlay wallet](images/members-overlay-wallet.png)

### Variant: overlay-username

Named visitor with living-room rules agreed and no username. Posts feed open, listed note expanded, reply filled with the **Amount** field visible, **Post** clicked. `RequirementsOverlay` dialog **Add your 21.gifts name** with `UsernameForm variant=overlay`. No **Skip**. Close (X) is present.

![21.gifts member overlay username](images/members-overlay-username.png)

### Variant: translate

Signed-in `/members/:id` with a German post in the posts feed. **Translate** is visible in the footer icon row with react / copy.

![21.gifts member translate](images/members-translate.png)

### Variant: translate-loading

Same German post after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts member translate loading](images/members-translate-loading.png)

### Variant: translate-done

Same German post after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts member translate done](images/members-translate-done.png)

### Variant: translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts member translate hidden](images/members-translate-hidden.png)

### Variant: translate-error

Same German post after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts member translate error](images/members-translate-error.png)

### Variant: heart-needs-balance

Same German post in the posts feed after opening `?visual=heart-needs-balance` (a ready wallet below the stored heart amount) and clicking Send ₿1. No press and no **+1**; nothing is sent. Copy **A Bitcoin balance is required for this.**

![21.gifts member heart needs balance](images/members-heart-needs-balance.png)

### Variant: heart-cannot-receive

Signed-in Ada on Carol's profile, posts pressed, after opening `?visual=heart-cannot-receive` (Playwright builds only) and clicking Send ₿1 on Carol's note. The api refused the heart because the author cannot receive (`cannot_receive`), so the tap is rolled back and the catalog line **The author's wallet cannot receive this Bitcoin payment** shows under the heart, in the place of the balance-required line.

![21.gifts member heart cannot receive](images/members-heart-cannot-receive.png)

### Variant: posts-open-cannot-receive

Signed-in Ada on Carol's profile, posts pressed. Carol cannot receive yet (`lightningAddress: null` on the card, `authorCanReceive: false` on her post): **Can't receive yet** replaces the address, the QR and **Shop sticker**, and her ordinary post shows **Can't receive yet** before a disabled heart with its count.

![21.gifts member posts cannot receive](images/members-posts-open-cannot-receive.png)

### Variant: posts-open-cannot-receive-reactions

The same post after **Show reactions**: the reaction amount field is disabled, and **Write a reaction** and **Post** still send text.

![21.gifts member posts cannot receive reactions](images/members-posts-open-cannot-receive-reactions.png)

### Variant: cannot-receive

Profile of a member who cannot receive yet (`lightningAddress: null` on the member card). The gifts block shows the label **Can't receive yet** in place of the 21.gifts address, the Open CryptoPay QR, and **Shop sticker**.

![21.gifts member cannot receive](images/members-cannot-receive.png)

### Variant: heart-paid

Same German post after opening `?visual=heart-paid` and clicking Send ₿1. The filled heart and **+1** that every tap shows are held for the shot.

![21.gifts member heart paid](images/members-heart-paid.png)

### Variant: about-translate

Signed-in `/members/:id` with a German About me. **Translate** is visible under the About me body.

![21.gifts member about translate](images/members-about-translate.png)

### Variant: about-translate-loading

Same German About me after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts member about translate loading](images/members-about-translate-loading.png)

### Variant: about-translate-done

Same German About me after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts member about translate done](images/members-about-translate-done.png)

### Variant: about-translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts member about translate hidden](images/members-about-translate-hidden.png)

### Variant: about-translate-error

Same German About me after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts member about translate error](images/members-about-translate-error.png)

### Variant: staff-verify

Signed-in **moderator** viewing another member who is **basis**. Staff card with the closed **Moderator functions** disclosure, a `details` / `summary` row (`data-testid="state-members-staff-verify"`); Verify is not visible until it is opened. The pressed result is **staff-verify-open**.

![21.gifts member staff verify](images/members-staff-verify.png)

### Variant: staff-verify-open

Same moderator and basis member after pressing **Moderator functions**. The disclosure is expanded and shows **Verify** as a link to `/members/[accountId]/verify`. The question is not on this page. Viewport capture after scrolling **Verify** into view: the member card scrolls inside the page frame, and a full-page stitch leaves **Verify** below the fold. The closed shot does not cover this result.

![21.gifts member staff verify open](images/members-staff-verify-open.png)

### Variant: sunday

Device-local Sunday. **Moderator functions** is open. **Verify** is gone. **Writing is paused on Sunday.**

![21.gifts member sunday](images/members-accountId-sunday.png)

### Variant: funding-reviewed

Member identity card with a **Verified** role pill and, beside it, one icon-only funding-program button when `fundingReviewedAt` is a number. The accessible name is **Takes part in the 21.gifts funding program since {date}**, or the same sentence with **reviewed by {name}** when the API sends `fundingReviewedByName`. The member card and the own profile name the person who admitted them when the API sends that name. The sentence is not visible until the icon is pressed. The resting shot does not cover the press.

![21.gifts member funding reviewed](images/members-funding-reviewed.png)

### Variant: funding-program-open

Same card after pressing the funding-program icon. One status line **Takes part in the 21.gifts funding program since {date}**. No second line.

![21.gifts member funding program open](images/members-funding-program-open.png)

### Variant: sticker-open

Desktop member card after pressing **Shop sticker** under the Open CryptoPay QR: `ShopStickerOverlay` (scrim `bg-app-overlay`, `Card maxWidth="xl"`, icon-only **Close**) with the title **Shop sticker**, the lead **Print it for a shop window. The QR code pays {handle}.**, a closed **Second language** menu showing **None (English only)**, a preview of the printable sticker for this member (orange band with the Bitcoin mark and the English scan text only, no second-language headline, sari-sari shop with the 21.gifts sign, the member's QR with the orange Open CryptoPay mark), the **File format** choice PDF | PNG | JPG | SVG (PDF selected), and a labeled **Download**. Escape also closes. Mobile combos (iPhone UA) open the same dialog as desktop. The closed card does not cover this result. These shots use the English UI. Without a known `lang`, the sticker is English only.

![21.gifts member shop sticker open](images/members-sticker-open.png)

### Variant: sticker-kikamba

`/members/[accountId]?lang=Kikamba` opens `ShopStickerOverlay` immediately. The preview is the English/Kikamba sticker (Kikamba instead of TINATANGGAP DITO / Filipino scan text). Same chrome: **Second language** showing **Kikamba** above the preview, PDF selected, **Download** below it. Mobile combos match desktop. Needle `state-members-sticker-kikamba`.

![21.gifts shop sticker Kikamba](images/members-sticker-kikamba.png)

### Variant: sticker-lang

Same overlay after opening **Second language**. The list opens downward over the preview. Options, top to bottom: **None (English only)** (selected), **Spanish**, **German**, **French**, **Filipino**, **Kikamba**. The dialog stays open. Mobile combos match desktop. Needle `state-members-sticker-lang`. These shots use the English UI.

![21.gifts shop sticker language menu](images/members-sticker-lang.png)

### Variant: sticker-busy

Same overlay while **Download** is making the file (here PNG, whose canvas encode is still running): **Download** is disabled until `shopStickerBlob` settles; the preview, the format choice and **Close** stay usable. Mobile combos open the same overlay as desktop.

![21.gifts member shop sticker busy](images/members-sticker-busy.png)

### Variant: sticker-failed

Same overlay after **Download** failed (here PNG with a browser that cannot encode the canvas): `role="alert"` **Could not create the file. Please try again.** above **Download**; the next try clears it. Mobile combos open the same overlay as desktop.

![21.gifts member shop sticker failed](images/members-sticker-failed.png)

### Variant: shop-edit

A moderator viewing another member. The posts feed is open and holds one shop post **Cafe Luna**. The footer shows **Edit shop note**. The editor is closed. The identity card has no edit.

![21.gifts member shop edit](images/members-shop-edit.png)

### Variant: shop-edit-open

The same moderator clicked **Edit shop note**. Step **1 / 5 · Photos** is open. **History** says there are no edits yet. The photo step dismisses with an icon-only Close (X). Its accessible name is Cancel. There is no visible Cancel word. The closed pencil does not cover this result.

![21.gifts member shop edit open](images/members-shop-edit-open.png)

### Variant: shop-edit-photos-unsupported

Step **1 / 5 · Photos** is open after an unsupported file was selected. The picker shows
**Use a JPEG, PNG, or WebP photo** and no new preview.

![21.gifts member shop edit photos unsupported](images/members-shop-edit-photos-unsupported.png)

### Variant: shop-edit-photos-too-large

Step **1 / 5 · Photos** is open after an oversized photo was selected. The picker shows
**Keep photos under 1 MB** and no new preview.

![21.gifts member shop edit photos too large](images/members-shop-edit-photos-too-large.png)

### Variant: shop-edit-photos-too-many

Step **1 / 5 · Photos** is open after 11 photos were selected. Ten previews remain and the picker
shows **You can add up to 10 photos**.

![21.gifts member shop edit photos too many](images/members-shop-edit-photos-too-many.png)

### Variant: shop-edit-photos-format-or-size

The moderator added a photo and pressed **Save changes**, but the photo API rejected its format or
size. The editor returned to step **1 / 5 · Photos** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts member shop edit photos format or size](images/members-shop-edit-photos-format-or-size.png)

### Variant: shop-edit-place

The same moderator pressed **Next**. Step **2 / 5 · Place** is open. **History** still says there are no edits yet. The photo step's Close (X) is gone. The closed pencil does not cover this result.

![21.gifts member shop edit place](images/members-shop-edit-place.png)

### Variant: shop-edit-place-open

From step **2 / 5 · Place**, the moderator pressed **Edit place**. The **Shop place and address**
form sheet is open with the existing pin, shop name, and full address. Its inner body is the active
scroll surface; the header Close and pinned footer **Use this place** stay visible.

![21.gifts member shop edit place open](images/members-shop-edit-place-open.png)

### Variant: shop-edit-place-unavailable-open

The **Shop place and address** form is open from step **2 / 5 · Place** without an available map.
**The map is not available.** is visible where the map would be, and **Use this place** is
disabled.

![21.gifts member shop edit place unavailable open](images/members-shop-edit-place-unavailable-open.png)

### Variant: shop-edit-place-name-address

The place form is open with **Bahnhofstrasse Bakery** as **Shop name** and **Bahnhofstrasse 12,
8001 Zürich, Switzerland** as the address. The live field error
**The shop name must not contain the street or the postal code.** is visible and
**Use this place** is disabled.

![21.gifts member shop edit place name address](images/members-shop-edit-place-name-address.png)

### Variant: shop-edit-place-field-invalid

The place form is open with house number **abc**, postal code **80**, and city **1234**. The live
house-number, postal-code, and city errors are visible together, and **Use this place** is disabled.

![21.gifts member shop edit place field invalid](images/members-shop-edit-place-field-invalid.png)

### Variant: shop-edit-text

**Next** again. Step **3 / 5 · Text** is open.

![21.gifts member shop edit text](images/members-shop-edit-text.png)

### Variant: shop-edit-text-error

Step **3 / 5 · Text** contains **Fresh bread every morning.** with a rejected control character.
The live error **The shop text must not contain control characters other than line breaks.** is
visible and **Next** is disabled.

![21.gifts member shop edit text error](images/members-shop-edit-text-error.png)

### Variant: shop-edit-text-not-longer

Step **3 / 5 · Text** has a complete place named **Kiki's Bakery and Coffee House Zurich** and
text **Fresh bread every morning.** The live error
**The shop text must be longer than the shop name.** is visible and **Next** is disabled.

![21.gifts member shop edit text not longer](images/members-shop-edit-text-not-longer.png)

### Variant: shop-edit-user

**Next** again. Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. **Type or pick the 21.gifts username to continue.** is under the field. **Next** is disabled.

![21.gifts member shop edit user](images/members-shop-edit-user.png)

### Variant: shop-edit-user-suggest

Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled.

![21.gifts member shop edit user suggest](images/members-shop-edit-user-suggest.png)

### Variant: shop-edit-user-chosen

Step **4 / 5 · 21.gifts user** is open. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert.

![21.gifts member shop edit user chosen](images/members-shop-edit-user-chosen.png)

### Variant: shop-edit-user-checking

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup is
still running, so **Checking that account…** is visible and **Next** is disabled.

![21.gifts member shop edit user checking](images/members-shop-edit-user-checking.png)

### Variant: shop-edit-user-missing

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup
returned no account. **No account with that username. Check the spelling of the 21.gifts
username.** is visible and **Next** is disabled.

![21.gifts member shop edit user missing](images/members-shop-edit-user-missing.png)

### Variant: shop-edit-user-invalid

Step **4 / 5 · 21.gifts user** is open with **@_** in the username field. **Use 1–32 characters:
a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.** is visible and **Next**
is disabled.

![21.gifts member shop edit user invalid](images/members-shop-edit-user-invalid.png)

### Variant: shop-edit-summary

**Next** again. Step **5 / 5 · Summary** is open. The card lists Photos **None**, Place
**Happyland** with **Bahnhofstrasse 12, 8001 Zürich, Switzerland**, Text **Cafe Luna is open every
morning.**, and 21.gifts user **@ada**.

![21.gifts member shop edit summary](images/members-shop-edit-summary.png)

### Variant: shop-edit-photo-busy

The same moderator chose a photo on step **1 / 5 · Photos**. The photo is still being prepared. **Take a photo**, **Add a photo or video**, Close (X), and **Next** are disabled until it is ready. The closed pencil does not cover this result.

![21.gifts member shop edit photo busy](images/members-shop-edit-photo-busy.png)

### Variant: shop-edit-photo-unsupported

The same moderator chose a file that is not a JPEG, PNG, or WebP on step **1 / 5 · Photos**. **Use a JPEG, PNG, or WebP photo** is shown. No photo was added. The closed pencil does not cover this result.

![21.gifts member shop edit photo unsupported](images/members-shop-edit-photo-unsupported.png)

### Variant: shop-edit-photo-too-large

The same moderator chose a photo over 1 MB on step **1 / 5 · Photos**. **Keep photos under 1 MB** is shown. No photo was added. The closed pencil does not cover this result.

![21.gifts member shop edit photo too large](images/members-shop-edit-photo-too-large.png)

### Variant: shop-edit-photo-too-many

The same moderator chose eleven photos on step **1 / 5 · Photos**. Ten were added. The eleventh was not. **You can add up to 10 photos** is shown. The closed pencil does not cover this result.

![21.gifts member shop edit photo too many](images/members-shop-edit-photo-too-many.png)

### Variant: banner-not-wide

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Choosing a square photo for the empty wide image opens the header cropper (Drag the photo to choose the wide image, Use this crop). Add a wide image is gone. Add a profile photo stays.

![21.gifts member profile](images/members-banner-not-wide.png)

### Variant: banner-crop-saving

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Same header cropper while PUT /banners/me has not answered. Use this crop is disabled and shows a spinner. Add a profile photo is disabled and does not spin.

![21.gifts member profile](images/members-banner-crop-saving.png)

### Variant: banner-crop-save-error

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. PUT /banners/me answers 500 after Use this crop. Alert Could not save. Please try again. The cropper stays open.

![21.gifts member profile](images/members-banner-crop-save-error.png)

### Variant: banner-crop-too-large

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Use this crop encodes a JPEG over 1 MB. Alert Keep photos under 1 MB. The cropper stays open.

![21.gifts member profile](images/members-banner-crop-too-large.png)

### Variant: picture-unsupported

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Choosing a file that is not a JPEG, PNG, or WebP for the profile photo. Alert Use a JPEG, PNG, or WebP photo. Both add buttons stay.

![21.gifts member profile](images/members-picture-unsupported.png)

### Variant: picture-too-large

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Choosing a profile photo whose encoded JPEG is over 1 MB. Alert Keep photos under 1 MB. Both add buttons stay.

![21.gifts member profile](images/members-picture-too-large.png)

### Variant: picture-save-error

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. PUT /pictures/me answers 500 after a JPEG is chosen. Alert Could not save. Please try again.

![21.gifts member profile](images/members-picture-save-error.png)

### Variant: picture-saving

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Add a profile photo is disabled and shows a spinner while PUT /pictures/me has not answered.

![21.gifts member profile](images/members-picture-saving.png)

### Variant: images-editing

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Stored portrait, wide image, and About me photo. Edit About me shows Remove profile photo, Remove wide image, Remove photo, and Add a photo. The header replace controls stay because the slots are stored.

![21.gifts member profile](images/members-images-editing.png)

### Variant: about-editing

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Empty About me. Write your About me opens the textarea. The editor shows one Add a photo. The header keeps one Add a profile photo and one Add a wide image. Those empty adds are not repeated in the editor.

![21.gifts member profile](images/members-about-editing.png)

### Variant: about-banner-crop

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. About me editor with the header wide-image cropper open (Drag the photo to choose the wide image). Add a profile photo stays. The editor does not add another wide-image control.

![21.gifts member profile](images/members-about-banner-crop.png)

### Variant: about-banner-crop-saving

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. That header cropper while PUT /banners/me has not answered. Use this crop spins and is disabled. Save About me stays enabled and does not spin.

![21.gifts member profile](images/members-about-banner-crop-saving.png)

### Variant: about-banner-crop-save-error

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. That header cropper after PUT /banners/me answers 500. Alert Could not save. Please try again. The cropper stays open.

![21.gifts member profile](images/members-about-banner-crop-save-error.png)

### Variant: about-banner-crop-too-large

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. That header cropper after Use this crop encodes a JPEG over 1 MB. Alert Keep photos under 1 MB. The cropper stays open.

![21.gifts member profile](images/members-about-banner-crop-too-large.png)

### Variant: about-save-error

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Empty About me editor after PUT /me/about answers 500. Alert Could not save. Please try again.

![21.gifts member profile](images/members-about-save-error.png)

### Variant: name-editing

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. The name pencil opens the name field. The role and funding marks move under that field.

![21.gifts member profile](images/members-name-editing.png)

### Variant: location-editing

Signed-in owner on /members/:id, where the account id matches. Copy link still writes the short /l/ link. Edit location opens the location field. The resting "Not set" line is gone.

![21.gifts member profile](images/members-location-editing.png)

### Variant: role-open

Public card on /members/:id. The Verified role pill is pressed and its sentence is visible. Copy link writes the short /l/ link.

![21.gifts member profile](images/members-role-open.png)

### Variant: shop-edit-save-rejected

The moderator changed **Shop text**, entered **luna** on step **4 / 5 · 21.gifts user**, and
pressed **Save changes**. The client lookup was inconclusive, then the API rejected the account
update. The editor returns to step **4 / 5 · 21.gifts user** and shows **No account with that
username. Check the spelling of the 21.gifts username.**

![21.gifts member shop edit save rejected](images/members-shop-edit-save-rejected.png)

### Variant: overlay-username-invalid

Entering **.alice** in the **Add your 21.gifts name** dialog on an open member note immediately shows **Use 1–32 characters: a–z, 0–9, hyphen, underscore, or dot, starting with a letter or digit** under the field, and **Continue** stays disabled.

![21.gifts member overlay username invalid](images/members-overlay-username-invalid.png)

### Variant: shop-edit-account-required

The moderator changed **Shop text**, entered **luna** on step **4 / 5 · 21.gifts user**, and
pressed **Save changes**. The API rejected the save because the shop note needs a shop account.
The editor returns to step **4 / 5 · 21.gifts user** with **@luna** in the field and shows
**Type or pick the 21.gifts username to continue.** **Next** is disabled.

![21.gifts member shop edit account required](images/members-shop-edit-account-required.png)

### Variant: shop-edit-saving

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts, changed the text, and **Save changes** has not returned. The editor stays on **5 / 5 · Summary**. **Save changes** is disabled. **Saving this shop note.** is visible. There is no alert.

![21.gifts member shop edit saving](images/members-shop-edit-saving.png)

### Variant: shop-edit-photo-preparing

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts and chose a photo that is still being prepared. The editor stays on **1 / 5 · Photos**. **Wait until this photo is ready.** is visible. **Next** and **Cancel** stay enabled. **Add a photo or video** is disabled. There is no alert.

![21.gifts member shop edit photo preparing](images/members-shop-edit-photo-preparing.png)

### Variant: shop-edit-photo-preparing-place

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts and chose a photo that is still being prepared. **Next** moved the editor to **2 / 5 · Place**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts member shop edit photo preparing place](images/members-shop-edit-photo-preparing-place.png)

### Variant: shop-edit-photo-preparing-text

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts and chose a photo that is still being prepared. **Next** moved the editor to **3 / 5 · Text**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts member shop edit photo preparing text](images/members-shop-edit-photo-preparing-text.png)

### Variant: shop-edit-photo-preparing-user

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts and chose a photo that is still being prepared. **Next** moved the editor to **4 / 5 · 21.gifts user**. **Wait until this photo is ready.** is visible. The username field shows **@**. **Next** is disabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts member shop edit photo preparing user](images/members-shop-edit-photo-preparing-user.png)

### Variant: shop-edit-photo-preparing-summary

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts and chose a photo that is still being prepared. **Next** moved the editor to **5 / 5 · Summary**. **Wait until this photo is ready.** is visible. The 21.gifts user is **@ada**. **Save changes** is disabled. There is no alert.

![21.gifts member shop edit photo preparing summary](images/members-shop-edit-photo-preparing-summary.png)

### Variant: shop-edit-history-loading

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts. The history request has not returned. **Loading the history.** is under **History**. There is no alert. The photo step stays open.

![21.gifts member shop edit history loading](images/members-shop-edit-history-loading.png)

### Variant: shop-edit-save-error

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts, changed the text, and **Save changes** failed. The editor stays open. The alert **Could not save this shop note** is visible.

![21.gifts member shop edit save error](images/members-shop-edit-save-error.png)

### Variant: shop-edit-history-error

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts. The history request failed. The alert **Could not load the history** is visible. **Loading the history.** is not shown. The photo step stays open.

![21.gifts member shop edit history error](images/members-shop-edit-history-error.png)

### Variant: shop-edit-place-map-loading

A moderator viewing another member opened **Edit shop note** on Cafe Luna in Carol's posts and opened **Shop place and address** from **2 / 5 · Place**. The map key has not returned. **Loading the map.** is where the map would be. **The map is not available.** is not shown.

![21.gifts member shop edit place map loading](images/members-shop-edit-place-map-loading.png)

## Screen: /members/[accountId]/verify

- **Purpose:** The stored-name check only. Heading **Verify**. A moderator who is not the subject, and a basis member with a stored name that is not only whitespace, sees that name as an underlined link to the member card, the question under it, then **Yes** and **No**. A blank name shows the missing sentence and neither button. A signed-in viewer who cannot verify sees **You cannot verify this member.** Loading is **Loading…**. A failed load is the profile error plus **Try again**. An unknown id or a missing member is **This profile could not be found.** A failed verify stays on the page with **Could not update this member. Please try again.** **Yes** and **No** remain. On the device-local Sunday the question and the name stay, **Writing is paused on Sunday.** is shown, and neither button is visible. No in-card back. No Cancel. Chrome back does not post. No route.ts beside the page.
- **Actions:** **Yes** posts the untrimmed stored name and then opens `/members/[accountId]`. While that post is in flight, **Yes** shows a spinner and both buttons are disabled. **No** opens `/members/[accountId]` and does not post. **Try again** repeats a failed load. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. There is no Cancel control.
- **Used by:** route `/members/[accountId]/verify` (`MemberVerifyPage` / `MemberVerifyScreen`). The **Verify** link on `/members/[accountId]` is shown only to a moderator viewing another basis member, inside **Moderator functions**.

### Variant: default

Stored name **Ada** as a link, the question, **Yes** and **No**.

![21.gifts member verify](images/members-verify.png)

### Variant: unnamed

Basis member with no stored name. **Verification needs a stored name that identifies this person.** Neither **Yes** nor **No**.

![21.gifts member verify unnamed](images/members-verify-unnamed.png)

### Variant: loading

Heading **Verify** and **Loading…** while the member fetch has not settled.

![21.gifts member verify loading](images/members-verify-loading.png)

### Variant: error

Member fetch failed. **Could not load this profile. Please try again.** and **Try again**.

![21.gifts member verify error](images/members-verify-error.png)

### Variant: missing

Unknown id or a missing member. **This profile could not be found.**

![21.gifts member verify missing](images/members-verify-missing.png)

### Variant: forbidden

Signed-in viewer who cannot verify. **You cannot verify this member.** The question is absent.

![21.gifts member verify forbidden](images/members-verify-forbidden.png)

### Variant: sunday

Device-local Sunday. The question and **Ada** stay. **Writing is paused on Sunday.** Neither button is visible.

![21.gifts member verify sunday](images/members-verify-sunday.png)

### Variant: failed

The write failed. **Could not update this member. Please try again.** **Yes** and **No** remain.

![21.gifts member verify failed](images/members-verify-failed.png)

### Variant: deciding

Verify POST in flight. **Yes** disabled with a spinner; **No** disabled. The name **Ada** and the question stay.

![21.gifts member verify deciding](images/members-verify-deciding.png)

## Screen: /pos

- **Purpose:** Signed-in point of sale. With no charge, this page is only the Open CryptoPay QR and **Set an amount**. The keypad is `/pos/amount`. Confirming there returns here. The button is then **Cancel**, with the countdown and the amount in bitcoin, and the currency figure stored with the charge when it was typed in a currency. The saved unit is `account.amountUnit`. What is charged is still whole sats. Typed in a currency, the till sends that currency and the typed digits with the create, the api stores them with the charge and returns them on every read, and this page shows that exact figure on the open charge, the paid confirmation and the history row of that charge, also after a reload or in another tab; beside a charge stored without a figure (typed in bitcoin) stands the current spot in the viewer's currency, which is not written onto the charge. Typing 12.00 shows 12.00 on this till, never 12.01 or 11.99. For five minutes `GET /.well-known/lnurlp/:username` pins min and max to that amount. A payer who scans the QR with the in-app wallet (`/wallet`, **Send**) goes straight to confirming that amount, with this member's address as the recipient; there is no amount to type. A payer whose 21.gifts in-app wallet scans the QR (or pastes this address) pays the charge with a Spark invoice the api issues for it, without a fee; any other wallet pays over Lightning. A payment of that invoice pays the charge it was issued for the moment this tab's wallet reports it, also when a newer charge is open by then (the History row turns **Paid ✓**), unless the api shows that charge paid or cancelled. A payment pays a charge only when something ties it to that charge: it paid the charge's Spark invoice with the charge's amount, or the api returns the charge `paid` (it knows the Lightning invoices it handed out for the charge). Amount and time alone are never enough: a payment of the same amount that names no charge (the static sticker QR, a grant or welcome payment, a payment from another member) does not confirm the charge, which stays open, and shows under **History** as **Received** once the api lists it. A Lightning payment the member's wallet in this tab receives that could be the charge's (its amount, or that amount after the fee, made from the second the charge was created to one minute after its end) makes the page ask `GET /pos/charge` at once and then 2 seconds after each ask has answered, one ask at a time for a payment (a newer one asks at once), until a read shows the charge paid, cancelled or gone before its end, and at most until one minute after that payment. When the charge is paid, the whole window turns green: a check draws itself in pulsing rings, **Paid**, the amount in bitcoin and the currency figure stored with the charge at the same size (without one, the current spot), **The amount has arrived in your wallet.**, and **Done**; a phone vibrates once. A charge the api returns as `paid` (it keeps showing one for a minute) opens the same confirmation. **Done** closes it, and the page offers **Set an amount** again with that charge paid in **History**. The page reads `GET /pos/charge` on open, right before each create, on **Try again** after a failed load, when the session or the language changes, when the charge runs out, when the tab becomes visible again, after every read of the member's wallet in this tab (a payment it receives, each wallet sync, and the five-minute wallet refresh; quiet once the till has an answer), after **Cancel**, once after a create or cancel whose answer was lost, once after a create the api refuses because a payment is already open (another tab's charge then shows), once after a payment that names a charge no read listed (quiet once the till has an answer), every 2 seconds while a Lightning payment that names no charge could be the open charge's (quiet), and when the confirmation is closed (**Done**). Cancel or expiry clears the pin. The page keeps the open charge and Cancel until it is paid or a read no longer returns it. The member's own wallet receives the payment. Under the QR and the charge, **History** lists past charges, newest first: **Paid ✓** with the time it was paid, **Expired**, or **Cancelled**, the amount in bitcoin with the currency figure stored with that charge, and the date and time the charge was created. Payments that reached the member's wallet without a charge (`received` of `GET /pos/charge`: for example the static sticker QR paid with an amount the customer typed, but also a grant or a payment from another member; the api lists those of the last 24 hours, at most 20) stand in the same list by the time they arrived: a green arrow with **Received**, the amount in bitcoin with the current spot beside it (none is stored with such a payment, and the spot is not written onto it), and the date and time with **Instant payment** (Lightning) or **Wallet transfer** (Spark). Such a payment is not a paid charge: no **Paid** confirmation, no vibration, and nothing to tap. One that arrives while the list is shown eases into it like a new reply. An api that does not send `received` yet gives none, and an entry that is not a usable payment is left out. The list is the latest till answer, with a charge the member's wallet saw paid already shown as paid, so it changes with every answer the page applies and the moment the wallet sees the payment. Without past charges and received payments it says **No payments yet.** The api returns at most its newest 20 charges, and the list shows those. A missing username links to the address row of `/settings` (`/settings#address`); with a username but no verified wallet (`sparkWalletVerified`), `pos.needWallet` links to `/wallet` while setup remains pending. While setup is due, the address and QR are hidden because the address is not registered yet. If background setup has exhausted its retries, the inline `walletSetup.error` note and **Try again** replace that link, and the address and QR remain hidden. The api answers a charge with 400 and `code` `wallet_required` when the wallet is not set up, or `cannot_receive` when it cannot receive; the page shows the `pos.needWallet` alert or **Your wallet cannot receive this payment right now. Please try again later.**
- **Layout:** `AppShell` fill with profile chrome. `Card` `surface={false}`: heading, centered truncated address, Open CryptoPay QR, content-width **Set an amount** when no charge is open, otherwise the open charge (countdown, including 0:00, bitcoin, the currency figure stored with it, and **Cancel**), or, once paid, the full-screen green confirmation (`PosPaidOverlay`: check in pulsing rings, **Paid**, bitcoin and the currency figure stored with the charge at the same size, the arrival sentence, and **Done**) over everything. Below, once the till has loaded, a top border and the **History** section (`PosHistory`): small uppercase heading, then muted rounded rows, or one centered sentence when empty. A charge row: status left, bitcoin right with `·` and the currency figure stored with that charge (or the current spot when none is stored), creation date and time under them. A received row: a green arrow and **Received** left, bitcoin right with `·` and the current spot, and under them the date and time it arrived with `·` and **Instant payment** or **Wallet transfer**. Rows are ordered by time, newest first: a charge by its creation, a received payment by its arrival. No keypad on this page. While wallet verification is pending, the `pos.needWallet` link occupies the message area; after background setup gives up, the setup note with its **Try again** button occupies it instead.
- **Actions:** **Set an amount** opens `/pos/amount`. **Cancel** clears the charge. **Done** closes the paid confirmation and leaves this till, the one already under it. Menu row `pos.nav`. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none, whether or not a charge was just created: `/pos/amount` does not stay behind as that view, so after Menu → **Point of sale** → **Set an amount** → **Create payment** the arrow and the browser back on `/pos` open `/welcome`. One arrow. The wordmark is not that control.
- **Auth:** Bearer session via `OnboardingGate screen="profile"`.
- **Used by:** Route `/pos`.
- **Defect:** Asking the api every 2 seconds whether a Lightning payment paid the charge breaks the [hard rule on events](../../CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based). It is not the intended design.

### Variant: default

Signed-in Ada with a username and a verified wallet, no open charge and no past charge. Heading **Point of sale**, address `alice@21.gifts`, Open CryptoPay QR, **Set an amount**, and **History** with **No payments yet.** No keypad. Desktop, iPad, and smartphone all show the QR.

![21.gifts point of sale](images/pos.png)

### Variant: open

Signed-in Ada who typed $5.00 on **Set an amount** and pressed **Create payment**: a pending charge of ₿5’000 with 5:00 left. Countdown, the sat amount, **$5.00** (the figure the operator typed, stored with the charge, not a spot price) under it, and **Cancel** stay up. The amount form is gone. The open charge is not in **History**, which says **No payments yet.** Desktop, iPad, and smartphone all show the Open CryptoPay QR.

![21.gifts point of sale open](images/pos-open.png)

### Variant: cancelled

The charge of **open** after **Cancel**. The countdown and **Cancel** are gone and **Set an amount** is back. **History** lists the charge as **Cancelled** with ₿5’000 · **$5.00**, the figure the operator typed, and the date and time it was created.

![21.gifts point of sale cancelled](images/pos-cancelled.png)

### Variant: open-cancel-failed

The charge of **open** when **Cancel** fails. The charge stays with the countdown, ₿5’000, **$5.00** (the figure the operator typed) and **Cancel**. Alert **Point of sale is unavailable.** **History** says **No payments yet.**

![21.gifts point of sale open cancel failed](images/pos-open-cancel-failed.png)

### Variant: cancelled-read-failed

The charge of **open** after **Cancel** went through, when the read after it fails. The till drops the charge itself: the countdown and **Cancel** are gone, **Set an amount** is back, and **History** lists the charge as **Cancelled** with ₿5’000 · **$5.00**. Alert **Point of sale is unavailable.**

![21.gifts point of sale cancelled read failed](images/pos-cancelled-read-failed.png)

### Variant: open-spot

Signed-in Ada with a pending charge of ₿2’100 and 5:00 left that was typed in bitcoin, so the api stored no currency figure with it. Countdown, the sat amount, **$2.10** (the current spot in Ada's currency, not stored) under it, and **Cancel**. **History** says **No payments yet.**

![21.gifts point of sale open spot](images/pos-open-spot.png)

### Variant: cancelled-spot

The charge of **open-spot** after **Cancel**. The countdown and **Cancel** are gone and **Set an amount** is back. **History** lists the charge as **Cancelled** with ₿2’100 · $2.10, the current spot, because no figure is stored with it.

![21.gifts point of sale cancelled spot](images/pos-cancelled-spot.png)

### Variant: paid

Signed-in Ada whose charge of ₿21 the api has marked paid. The whole window is green: a disc in the page colour (white, dark in the dark theme) with a green check, **Paid** very large, ₿21 and **$0.02** the same size, **The amount has arrived in your wallet.**, then **Done**. **Done** is focused and closes the confirmation, leaving the till that was already under it. No figure is stored with this charge, so **$0.02** is the current spot in Ada's currency. Nothing of the till shows through.

![21.gifts point of sale paid](images/pos-paid.png)

### Variant: paid-closed

The same paid charge after **Done**. The confirmation is gone. Heading **Point of sale**, the address, the Open CryptoPay QR, and **Set an amount**; no countdown and no **Cancel**. **History** lists the charge as **Paid ✓ 12:00 PM** with ₿21 · $0.02, the current spot, because no figure is stored with it.

![21.gifts point of sale paid closed](images/pos-paid-closed.png)

### Variant: paid-fiat

Signed-in Ada who typed $5.00 on **Set an amount** and pressed **Create payment**; the wallet then reported the payment. The same green full-screen confirmation as **paid**, with ₿5’000 and **$5.00** the same size, **$5.00** under the bitcoin: the figure the operator typed, stored with the charge, not a price taken from the current spot.

![21.gifts point of sale paid fiat](images/pos-paid-fiat.png)

### Variant: paid-fiat-closed

The charge of **paid-fiat** after **Done**. The confirmation is gone and **Set an amount** is back. **History** lists the charge as **Paid ✓ 12:01 PM** with ₿5’000 · **$5.00**, the figure the operator typed.

![21.gifts point of sale paid fiat closed](images/pos-paid-fiat-closed.png)

### Variant: history

Signed-in Ada with no open charge and three past charges, scrolled to **History**: **Paid ✓ 12:00 PM** in green with ₿2’100, then **Expired** with ₿500, then **Cancelled** with ₿42, each with the date and time it was created, newest first. None of these charges has a currency figure stored with it, so each shows the current spot beside the bitcoin ($2.10, $0.50, $0.04), not written onto the charge. **Set an amount** stays above.

![21.gifts point of sale history](images/pos-history.png)

### Variant: received

The same three past charges as **history**, plus two payments that reached the wallet without a charge, all in one list by time, newest first: **Received** with a green arrow and ₿1’000 · $1.00, received Sep 20 at 12:06 PM as an **Instant payment**; then **Paid ✓ 12:00 PM** with ₿2’100; then **Received** with ₿250 · $0.25, received Sep 19 at 10:15 AM as a **Wallet transfer**; then **Expired** and **Cancelled**. A received payment has no stored currency figure, so it shows the current spot beside the bitcoin, not written onto it. No **Paid** confirmation; **Set an amount** stays above.

![21.gifts point of sale with payments received without a charge](images/pos-received.png)

### Variant: loading

The till request has not returned. Heading **Point of sale**, the address, and the spinner. No **Set an amount** yet.

![21.gifts point of sale loading](images/pos-loading.png)

### Variant: error

The till request failed. Alert **Point of sale is unavailable.**

![21.gifts point of sale error](images/pos-error.png)

### Variant: cancel-failed

The charge of **open-spot** (₿2’100 with 5:00 left, read from the api) when **Cancel** fails: no figure is stored with it, so **$2.10**, the current spot, stands under the bitcoin. The charge and **Cancel** stay. Alert **Point of sale is unavailable.**

![21.gifts point of sale cancel failed](images/pos-cancel-failed.png)

### Variant: refresh-failed

The open charge, read from the api, has already run out (0:00). The sat amount stays with **$0.02**, the current spot, because no figure is stored with the charge. Refreshing it fails. **Cancel** stays. Alert **Point of sale is unavailable.**

![21.gifts point of sale refresh failed](images/pos-refresh-failed.png)

### Variant: need-username

Setup is finished and the username is empty. Link **Set a username first.** to the address row of `/settings` (`/settings#address`). No address and no amount form. Under it, **History** with **No payments yet.**

![21.gifts point of sale need username](images/pos-need-username.png)

### Variant: need-wallet

Username set, wallet not verified (`sparkWalletVerified` is not true) in a build or an account body where the background setup does not apply (as in this fixture), so the address and QR still show. Link **Set up your wallet first.** to `/wallet`. No amount form. Under it, **History** with **No payments yet.**

![21.gifts point of sale need wallet](images/pos-need-wallet.png)

### Variant: setup-pending

Pinned fixture (`?visual=setup-pending`, Playwright builds only): the background wallet setup is still due. The till hides the unregistered address and QR and shows **Set up your wallet first.** to `/wallet`. No amount form. Under it, **History** with **No payments yet.**

![21.gifts point of sale setup pending](images/pos-setup-pending.png)

### Variant: setup-failed

Pinned fixture (`?visual=pos-setup-failed`, Playwright builds only). The username is set, the wallet is not verified, and background setup exhausted all quiet retries. The till hides the unregistered address and QR, then shows the alert **Your wallet could not be set up yet.** (`walletSetup.error`) followed by a secondary **Try again** button under it in place of the pending-wallet link. No amount form. Under it, **History** with **No payments yet.**

![21.gifts point of sale setup failed](images/pos-setup-failed.png)

## Screen: /pos/amount

- **Purpose:** Choose the sat amount for the till. No QR, no address, and no other till action. Confirming creates the charge and returns to `/pos`, which then shows **Cancel**, the countdown, and the amount in bitcoin, with the figure stored with the charge when it was typed in a currency. Opened from `/pos`, that return is a step back in this tab's history (`returnToView`), so this page leaves no entry behind for the arrow or the browser back on `/pos`. Opened any other way (a direct link, after a reload), it replaces itself with `/pos`. A positive fiat amount that the spot rate cannot price in the preferred fiat (typed before that fiat changed to one without a price) shows **No {code} exchange rate yet.** `{code}` is CHF, EUR, USD, or PHP. An empty bitcoin amount still shows **Enter a whole number.**
- **Layout:** `AppShell` fill. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. It does not jump to `/pos`. `Card` `surface={false}`: heading **Amount**. While the till request is out, a spinner and no keypad. If that request fails, the alert, **Try again**, and no keypad. Otherwise the keypad and **Create payment**. Bitcoin has no decimal key. Fiat shows the number-format decimal (dot for Swiss and US, comma for German; no cookie means Swiss) and keeps two fraction digits. A member who cannot charge, or who already has an open charge, is sent back to `/pos` the same way, once. A charge this tab's wallet saw paid whose confirmation is not closed yet sends the member back to `/pos`, which shows it full screen; a closed confirmation, or a charge only the api reports paid, does not.
- **Actions:** **Create payment**. The fiat on the switch uses the current spot rate (`GET /fx/spot` through `useSpotRate`); without a price for that fiat it is disabled and the amount is typed in ₿. A fiat amount that still cannot be converted shows **This amount cannot be converted to bitcoin. Enter it in ₿.** instead of **Enter a whole number.** A charge the api answers with `code` `wallet_required` shows the `pos.needWallet` alert, one with `cannot_receive` shows **Your wallet cannot receive this payment right now. Please try again later.**; the keypad stays. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none.
- **Auth:** Bearer session via `OnboardingGate screen="profile"`.
- **Used by:** Route `/pos/amount`.

### Variant: default

Signed-in Ada, no open charge. Heading **Amount**, the unit switch, the keypad, and **Create payment**. The heading is the only **Amount**. No QR.

![21.gifts point of sale amount](images/pos-amount.png)

### Variant: loading

The till request has not returned. Heading **Amount** and the spinner. No keypad and no QR.

![21.gifts point of sale amount loading](images/pos-amount-loading.png)

### Variant: error

The till request failed. Heading **Amount**. Alert **Point of sale is unavailable.** **Try again** loads the till once more. No keypad and no QR.

![21.gifts point of sale amount error](images/pos-amount-error.png)

### Variant: bad-amount

**Create payment** while the amount is still empty. Alert **Enter a whole number.** The keypad stays and has no decimal key. No QR.

![21.gifts point of sale bad amount](images/pos-bad-amount.png)

### Variant: fiat

Signed-in Ada with CHF and fiat entry. `GET /fx/spot` prices 1 BTC at CHF 80'000. **CHF** is pressed and the keypad shows a decimal key. `68` shows **₿85'000** under the amount: the sats **Create payment** will charge at the current spot rate.
PHP is pressed and the amount is 100. **Create payment** while the spot rate (`GET /fx/spot`) has not returned. Alert **The PHP exchange rate is still loading.** **Create payment** stays disabled. The keypad stays. No QR.

![21.gifts point of sale amount in CHF](images/pos-amount-fiat.png)

### Variant: fiat-no-rate

Signed-in Ada with CHF and fiat entry, but `GET /fx/spot` has no CHF price. **CHF** is shown disabled and **₿** is pressed, so there is no decimal key. `68` shows **No exchange rate yet** under the amount. **Create payment** charges ₿68. A fiat amount cannot be typed, so it never reaches **Enter a whole number.**
PHP is pressed and the amount is 100. The spot rate (`GET /fx/spot`) has settled and cannot price PHP. **No PHP exchange rate yet.** sits under the amount, and **Create payment** does not open a charge. The keypad stays. No QR.

![21.gifts point of sale amount without a CHF rate](images/pos-amount-fiat-no-rate.png)

### Variant: cannot-convert

Signed-in Ada in CHF with a spot rate. **Create payment** with `9999999999999` CHF: that is more sats than a whole number can hold, so the amount cannot be converted. Alert **This amount cannot be converted to bitcoin. Enter it in ₿.** No charge is sent. The keypad stays. No QR.

![21.gifts point of sale amount that cannot be converted](images/pos-cannot-convert.png)

### Variant: create-outside

**Create payment** with `21`. The till answers that the amount is outside the wallet. Alert **Amount is outside the wallet range.** The keypad stays. No QR.

![21.gifts point of sale create outside](images/pos-create-outside.png)

### Variant: create-already

**Create payment** with `21`. The till answers that a payment is already open. Alert **A payment is already open.** The keypad stays. No QR.

![21.gifts point of sale create already](images/pos-create-already.png)

### Variant: create-failed

**Create payment** with `21`. The till does not answer. Alert **Point of sale is unavailable.** The keypad stays. No QR.

![21.gifts point of sale create failed](images/pos-create-failed.png)

### Variant: create-wallet-required

**Create payment** with `21`. The till answers 400 with `code` `wallet_required` (the member's wallet is not set up). The `pos.needWallet` alert appears. The keypad stays. No QR.

![21.gifts point of sale create wallet required](images/pos-create-wallet-required.png)

### Variant: create-cannot-receive

**Create payment** with `21`. The till answers 400 with `code` `cannot_receive`. Alert **Your wallet cannot receive this payment right now. Please try again later.** The keypad stays. No QR.

![21.gifts point of sale create cannot receive](images/pos-create-cannot-receive.png)

## Screen: /profile

- **Purpose:** Signed-in profile after onboarding: compact dual-line Given/Received activity chart (no chart FiatPicker; populated ₿ | selected fiat `SegmentedControl tone="gift"`), then `LoanBalanceChart` directly under it (Debt and Credit; empty or in-flight renders nothing; a thrown load shows `profile.loanChartError`; the axis includes zero and may fall below zero; missing loan fields stay hidden) inside the identity card, a resting header when a profile photo or wide image is stored (round photo and wide image are different pictures, and neither is the About me photo; a missing wide image or profile photo is an icon-only camera then the button **Add a wide image** or **Add a profile photo**: **Take a wide photo** (back camera) or **Take a profile photo** (front camera)), About me inside the same card (not a forum post; Languages **Translate** on the filled read-only text when `aboutMessageId` is set; owner empty prompt + **Write your About me** when `aboutMe` is null and `aboutMeHasPhoto` is false; filled text and/or photo otherwise; the editor keeps **Take a photo** and **Add a photo**, and a stored profile photo or wide image keeps replace and remove; empty profile-photo and wide-image adds stay on the header), copy-profile-link on the card, edit the centered name (role pill (a software developer shows one Software Developer pill) and funding-program icon in that same row, the same marks a visitor sees) and the centered location (Ort), then the same public facts a visitor sees on `/members/:id` (`username@21.gifts`, pay QR, Shop sticker, Posts/Reactions counts, and the activity feed; no Message button and no staff actions; without a receiving address (`lightningAddress: null`) **Can't receive yet** replaces the address, the QR, and the sticker). The card holds identity only: notifications, language, theme, fiat currency, number format, and the default amount are on `/settings`. Chrome is the page-frame header (icon-only back + wordmark + Menu inside the rounded sheet). Menu starts with the account header, then **Home** and **Balance**; the Profile row shows no given or received amounts. `IntroduceYourselfOverlay` never opens here; only `/welcome` shows it. Every pay sheet on this screen (a gift, a paid reaction, or a paid reply) follows the same in-app wallet rule as the forum pay sheet on `/welcome`: it pays from the in-app wallet only (the `sparkInvoice`, otherwise the `pr`, which is also paid when the wallet refuses the Spark invoice); without a usable wallet it shows the unavailable or failed state, never an invoice QR or a link to another wallet app.
- **Inputs:** Session account (name + location + `viewKey` + `aboutMe` + `aboutMeHasPhoto` + living-room rules agreement) via `OnboardingGate` / `useAuthStore`; The card is `GET /forum/members/:id` via `fetchMember`. Given, Received, outstanding debt, and outstanding credit are `GET /forum/members/:id/activity` via `fetchMemberActivity`, the same series a visitor loads. Fetch even before the wallet is verified. About me save is `PUT /me/about` (`putAboutMe`). The profile photo is `GET`/`PUT` `/pictures/me`. The wide image is `GET`/`PUT` `/banners/me`. Neither slot is filled from the About me photo. Location save is `POST /me/location` (`setLocation`).
- **Actions:** Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile (current), **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out** (best-effort Web Push unsubscribe while the session is still valid), then a quiet **Version {version}** line (`app.version`); the top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none; write or edit About me; empty profile-photo and wide-image adds use the labeled header buttons, and the editor does not repeat those adds while the slot is empty; the editor keeps **Take a photo** and **Add a photo**; a stored profile photo or wide image keeps its replace icon and remove control; copy the profile link (`profile.copyLink` **Copy link to this profile** → origin `/view/<viewKey>`, URL/key not shown); save name; save or clear location; when the gift series or the loan series has data, toggle that chart between ₿ and the selected fiat.
- **Shop activity:** The shared `MemberProfileScreen` facts place `profile.shopCount` after Reactions only when optional `shopCount > 0`; it opens the same shops feed as the member page.
- **Credit activity:** The shared `MemberProfileScreen` facts place `profile.creditCount` after shops only when optional `creditCount > 0`; it opens the same credits feed as the member page. That feed follows the posts feed, including top-level expansion, photos, truncation, empty state, and shared pay/expand state, and does not enable shop-note editing. Credit notes remain in Posts.
- **Used by:** Route `/profile` (`ProfilePage`).

### Variant: default

Above the heading, **Take a wide photo** then **Add a wide image**, and **Take a profile photo** then **Add a profile photo**, when those pictures are not stored. Heading **Profile**, then inside the single `max-w-sm` identity card: no chart FiatPicker. When the series is empty, `profile.chartEmpty` (`role="status"`, **No gifts yet.**) with no axis/SVG / no ₿|fiat scale; otherwise a compact Given/Received chart (legend left, ₿ | selected fiat `SegmentedControl tone="gift"` right; no chart title heading); directly under it, `LoanBalanceChart` (empty or in-flight renders nothing, error `profile.loanChartError`, populated Debt and Credit with the same ₿ | fiat scale, axis through zero and below); About me with empty prompt **Tell others who you are.** and **Write your About me** when `aboutMe` is null (not a forum post); icon-only **Copy link to this profile**; a centered name with the pencil beside it and, in that same row, the role pill when the api role is verified or above, so a software developer shows one Software Developer pill because the api sends `role: 'software_developer'`, and the funding-program icon when `fundingReviewedAt` is a number (pressing it reveals that one sentence); a centered location (**Location** / **Ort**, unset shows **Not set**), then the public member facts (`username@21.gifts`, pay QR and **Shop sticker** when a username is set, including on a smartphone, and **Posts** / **Reactions** count buttons that open the same activity feed as `/members/:id`), and nothing after them: no settings rows; no **View key** heading and no visible URL/key text. No second panel below the card. Icon-only back and wordmark in the page-frame header (the arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none); one **Menu** in that same header row (account header, then **Home** and **Balance**; log out, then a quiet **Version {version}** line (`app.version`); the Profile row shows no given or received amounts). Neither chart swaps to **Loading…**. A failed activity load is `profile.chartError` on the gift chart and `profile.loanChartError` on the loan chart.
![21.gifts profile](images/profile.png)

### Variant: sunday

Device-local Sunday. The name, the empty About me sentence, the address, and the add-picture buttons stay. The pencils and **Write your About me** are gone. **Writing is paused on Sunday.**

![21.gifts profile sunday](images/profile-sunday.png)

### Variant: cannot-receive

Own profile of a member who cannot receive yet (`lightningAddress: null` on the own member card). The public facts show the label **Can't receive yet** in place of the 21.gifts address, the Open CryptoPay QR, and **Shop sticker**.

![21.gifts profile cannot receive](images/profile-cannot-receive.png)

### Variant: sticker-open

**Shop sticker** is open (`ShopStickerOverlay`, preview for `alice@21.gifts`) on desktop and mobile (smartphone UA). The closed **Second language** menu shows **None (English only)** above the preview, and the preview is the English-only sticker. File format and **Download** sit below the preview. Needle `state-profile-sticker-open`. These shots use the English UI. Without a known `lang`, the sticker is English only.

![21.gifts profile shop sticker](images/profile-sticker-open.png)

### Variant: sticker-kikamba

`/profile?lang=Kikamba` opens `ShopStickerOverlay` immediately. The preview is the English/Kikamba sticker (Kikamba instead of TINATANGGAP DITO / Filipino scan text). Same chrome: **Second language** showing **Kikamba** above the preview, PDF selected, **Download** below it. Mobile combos match desktop. Needle `state-profile-sticker-kikamba`.

![21.gifts shop sticker Kikamba](images/profile-sticker-kikamba.png)

### Variant: sticker-lang

Same overlay after opening **Second language**. The list opens downward over the preview. Options, top to bottom: **None (English only)** (selected), **Spanish**, **German**, **French**, **Filipino**, **Kikamba**. The dialog stays open. Mobile combos match desktop. Needle `state-profile-sticker-lang`. These shots use the English UI.

![21.gifts profile shop sticker language menu](images/profile-sticker-lang.png)

### Variant: funding-program-press

The funding-program icon is pressed and the participation sentence is visible. Needle `state-profile-funding-program-press`.

![21.gifts profile funding program](images/profile-funding-program-press.png)

### Variant: software-developer

Account whose role is `software_developer`. Beside the centered name, a clickable Software Developer role pill, then the pencil. It is the one role pill; no second Verified pill appears. The rest of the public card matches the default profile, including the edit controls. The pill shows the account's api role.

![21.gifts profile software developer](images/profile-software-developer.png)

### Variant: posts-open

**14 posts** is pressed and the feed shows **Second post from Ada.** Needle `Second post from Ada.`

![21.gifts profile posts](images/profile-posts-open.png)

### Variant: posts-open-repay-collecting

**14 posts** is pressed and the feed shows Ada's own credit at **50%**, still without `goalClosedAt`. There is no **Lend**. **Pay early or end collecting** links to `/loans/repay`; **Repayment list** remains a link.

![21.gifts profile posts repay collecting](images/profile-posts-open-repay-collecting.png)

### Variant: posts-open-repay-closed

**14 posts** is pressed and the feed shows Ada's own manually closed credit at **50%** with `goalClosedAt`. There is no **Lend**. **Repay your loan** links to `/loans/repay`; **Repayment list** remains a link.

![21.gifts profile posts repay closed underfunded loan](images/profile-posts-open-repay-closed.png)

### Variant: mention-suggest-reply

Posts are open, Ada's note is expanded, its reaction field contains `@`, and the People list is open.

![21.gifts profile reply mention suggestions](images/profile-mention-suggest-reply.png)

### Variant: mention-inserted-reply

Choosing `@ada` from that open list writes `@ada ` into the reaction field and closes the list.

![21.gifts profile reply mention inserted](images/profile-mention-inserted-reply.png)

### Variant: replies-open

**1 reaction** is pressed and the feed shows **A reply from Ada.** Needle `A reply from Ada.`

![21.gifts profile reactions](images/profile-replies-open.png)

### Variant: replies-open-hearts

The posts feed is open and **Second post from Ada.** shows **♡ 2**. **Show reactions** is pressed; under the reply, **Hearts (2)** lists Grace with her Moderator pill and **₿21**, then a deleted account with **₿1'000**, newest first with times.

![21.gifts profile replies open hearts](images/profile-replies-open-hearts.png)

### Variant: replies-open-hearts-role

The same Hearts list with Grace's **Moderator** pill pressed. The hint **This person helps keep the living room in order.** appears under her heart row. The deleted row below keeps its placeholder and **₿1'000**.

![21.gifts profile replies open hearts role](images/profile-replies-open-hearts-role.png)

### Variant: shops-open

**1 shop** is pressed and the feed shows **A shop from Ada.** Needle `A shop from Ada.`

![21.gifts profile shops](images/profile-shops-open.png)

### Variant: credits-open

**1 credit** is pressed and the feed shows **A credit from Ada.** Needle `A credit from Ada.`

![21.gifts profile credits](images/profile-credits-open.png)

### Variant: receive

Filtered receive series with three UTC days (including a zero-gap day) and received total ₿1'500. Chart shows day ticks such as **2026-06-01**; Given stays flat at zero with a visible legend. Under that chart, Debt falls from ₿100'000 through ₿60'000 to ₿-20'000 and Credit rises from ₿20'000 to ₿120'000 then falls to ₿-30'000. Both lines are drawn, and the axis shows **₿-30'000**.

![21.gifts profile receive](images/profile-receive.png)

### Variant: usd-scale

Same receive stub as **receive**, with the fiat scale selected and USD pressed (`Given and received in USD`). The loan chart under it stays on ₿ and draws the same Debt and Credit lines, including **₿-30'000**.

![21.gifts profile USD scale](images/profile-usd-scale.png)

### Variant: single-day

One receive day (₿21 on **2026-06-01**). Chart draws a horizontal single-point line. Under it, Debt falls from ₿100'000 through ₿60'000 to ₿-20'000 and Credit rises from ₿20'000 to ₿120'000 then falls to ₿-30'000 across **2026-06-01**, **2026-06-02**, and **2026-06-03**.

![21.gifts profile single day](images/profile-single-day.png)

### Variant: large-usd

Two-day series with cumulative USD **1425.00**, scale switched to USD so the axis shows **$1'425** (Swiss default grouping). The loan chart under it stays on ₿: Debt falls from ₿100'000 to ₿-20'000 and Credit rises to ₿120'000 then falls to ₿-30'000.

![21.gifts profile large USD](images/profile-large-usd.png)

### Variant: given-received

Both series non-zero: received ₿1,500 over three UTC days and given ₿2,100 on **2026-06-02**. Chart shows Given and Received together. Under it, Debt falls from ₿100'000 through ₿60'000 to ₿-20'000 and Credit rises from ₿20'000 to ₿120'000 then falls to ₿-30'000. Needle `state-profile-given-received`.

![21.gifts profile given and received](images/profile-given-received.png)

### Variant: about-filled

Owner card with a real bio not equal to the display name. Seed GET /me with `name: 'Ada'`, `aboutMe: 'I build on Bitcoin'`, setup complete. Shows filled About me text plus the icon-only pencil (`Edit About me`), not the empty CTA (`Tell others who you are.` / **Write your About me**).

![21.gifts profile About me filled](images/profile-about-filled.png)

### Variant: translate

Signed-in `/profile` with a German About me and a non-empty `aboutMessageId`. **Translate** is visible under the About me body.

![21.gifts profile about translate](images/profile-about-translate.png)

### Variant: translate-loading

Same German About me after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts profile about translate loading](images/profile-about-translate-loading.png)

### Variant: translate-done

Same German About me after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts profile about translate done](images/profile-about-translate-done.png)

### Variant: translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts profile about translate hidden](images/profile-about-translate-hidden.png)

### Variant: translate-error

Same German About me after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts profile about translate error](images/profile-about-translate-error.png)

### Variant: about-photo

Owner card with bio and photo. Seed GET /me with `aboutMe: 'I build on Bitcoin'`, `aboutMeHasPhoto: true`. Stub GET `/me/about/photo` 200 JPEG. Shows the stored image (`About me photo`, the whole picture, `object-contain`, `max-h-80`, not a cover crop), the bio text, and the icon-only pencil (`Edit About me`), not the empty CTA. No stored profile photo and no stored wide image, so the header shows **Take a wide photo** then **Add a wide image**, and **Take a profile photo** then **Add a profile photo**.

![21.gifts profile About me photo](images/profile-about-photo.png)

### Variant: images

Owner card with three different pictures at once. Stub GET `/pictures/me` with a square portrait, GET `/banners/me` with a wide scene, and GET `/me/about/photo` with a third photograph. The wide image is the card header, the profile photo is the round picture on its lower edge, and the About me photo stays under the bio. Seed `aboutMe: 'I build on Bitcoin'` and `aboutMeHasPhoto: true`. All three images are inside the viewport.

![21.gifts profile images](images/profile-images.png)

### Variant: photo-only

Round profile photo only. Stub GET `/pictures/me` with the square portrait. No wide image, so **Take a wide photo** and **Add a wide image** sit above the round photo. Needle `state-profile-photo-only`.

![21.gifts profile photo only](images/profile-photo-only.png)

### Variant: banner-only

Wide image only. Stub GET `/banners/me` with the wide scene. No profile photo, so **Take a profile photo** and **Add a profile photo** sit under the banner. Needle `state-profile-banner-only`.

![21.gifts profile banner only](images/profile-banner-only.png)

### Variant: banner-not-wide

Choosing a square portrait for the wide image opens the 5:2 cropper (**Drag the photo to choose the wide image**, labeled **Use this crop**, X with accessible name **Cancel crop**). The camera and **Add a wide image** are hidden. The camera and **Add a profile photo** stay. Needle `state-profile-banner-not-wide`.

![21.gifts profile banner not wide](images/profile-banner-not-wide.png)

### Variant: banner-crop-saving

The wide-image cropper stays open while PUT `/banners/me` has not answered. **Use this crop** is disabled and shows a spinner. The camera and **Add a wide image** stay hidden. The camera and **Add a profile photo** stay, disabled, without a spinner. Needle `state-profile-banner-crop-saving`.

![21.gifts profile banner crop saving](images/profile-banner-crop-saving.png)

### Variant: banner-crop-save-error

PUT `/banners/me` answers 500 after **Use this crop**. Alert **Could not save. Please try again.** The cropper stays open (**Drag the photo to choose the wide image**, **Use this crop**, X with accessible name **Cancel crop**). Needle `state-profile-banner-crop-save-error`.

![21.gifts profile banner crop save error](images/profile-banner-crop-save-error.png)

### Variant: banner-crop-too-large

**Use this crop** encodes a JPEG over 1 MB. Alert **Keep photos under 1 MB**. The cropper stays open. Needle `state-profile-banner-crop-too-large`.

![21.gifts profile banner crop too large](images/profile-banner-crop-too-large.png)

### Variant: picture-unsupported

Choosing a file that is not a JPEG, PNG, or WebP for the profile photo. Alert **Use a JPEG, PNG, or WebP photo**. Both add buttons stay. Needle `state-profile-picture-unsupported`.

![21.gifts profile picture unsupported](images/profile-picture-unsupported.png)

### Variant: picture-too-large

Choosing a photo whose encoded JPEG is over 1 MB. Alert **Keep photos under 1 MB**. Both add buttons stay. Needle `state-profile-picture-too-large`.

![21.gifts profile picture too large](images/profile-picture-too-large.png)

### Variant: picture-save-error

PUT `/pictures/me` answers 500 after a JPEG is chosen. Alert **Could not save. Please try again.** The camera and the profile-photo button stay. Needle `state-profile-picture-save-error`.

![21.gifts profile picture save error](images/profile-picture-save-error.png)

### Variant: picture-saving

The camera is disabled too. The profile-photo button is disabled and shows a spinner while PUT `/pictures/me` has not answered. Needle `state-profile-picture-saving`.

![21.gifts profile picture saving](images/profile-picture-saving.png)

### Variant: images-editing

Owner editor opened from variant **images**. The same three stubs are loaded (square portrait, wide scene, About me photo) and the seed is `aboutMe: 'I build on Bitcoin'` with `aboutMeHasPhoto: true`. **Edit About me** opens the textarea. The editor shows the round profile photo beside **Remove profile photo**, the wide image beside **Remove wide image**, and the About me photo beside **Remove photo**. The three icon-only cameras remain, each followed by its attach: **Take a photo** (`camera.takePhoto`) then **Add a photo** (`profile.about.attach`), **Take a profile photo** (`profile.about.portraitCamera`, front camera) then **Add a profile photo** (`profile.about.portrait`), and **Take a wide photo** (`profile.about.bannerCamera`) then **Add a wide image** (`profile.about.banner`). Needle `Remove profile photo`.

![21.gifts profile images editing](images/profile-images-editing.png)

### Variant: about-editing

Owner in the About me textarea editor. From the empty CTA, click **Write your About me** (empty→Write is enough). Needle: `getByRole('textbox', { name: 'About me' })` / **Save About me** icon button. Save/cancel are icon-only IconButtons (`getByRole` + catalog text is not visible). textarea uses `text-base`. The empty editor shows one icon-only camera **Take a photo** (`camera.takePhoto`) then **Add a photo** (`profile.about.attach`). The header already shows **Take a wide photo** then the labeled **Add a wide image**, and **Take a profile photo** then the labeled **Add a profile photo**, so the editor does not repeat those while the slots are empty. No picture is stored yet, so **Remove profile photo**, **Remove wide image**, and **Remove photo** are absent.

![21.gifts profile About me editing](images/profile-about-editing.png)

### Variant: about-long

The About me editor is open with more than 8000 characters shows **About me must be at most 8000 characters.** (`profile.about.errorLength`). **Save About me** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile About me long](images/profile-about-long.png)

### Variant: about-controls

The About me editor is open with a control character shows **About me cannot include control characters other than line breaks.** (`profile.about.errorControls`). **Save About me** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile About me controls](images/profile-about-controls.png)

### Variant: about-banner-crop

About me editor with the wide-image cropper in the profile header. From the empty CTA, **Write your About me**, then a square portrait on the header input `profile-banner`. The header **Take a wide photo** and the labeled **Add a wide image** are replaced by the 5:2 cropper (**Drag the photo to choose the wide image**, **Use this crop**, X with accessible name **Cancel crop**). **Take a profile photo** and **Add a profile photo** stay. The editor shows only **Take a photo** then **Add a photo**. Needle `state-profile-about-banner-crop`.

![21.gifts profile About me banner crop](images/profile-about-banner-crop.png)

### Variant: about-banner-crop-saving

Same header cropper while PUT `/banners/me` has not answered. **Use this crop** is disabled and shows a spinner. **Save About me** stays enabled and is not the spinning control. Needle `state-profile-about-banner-crop-saving`.

![21.gifts profile About me banner crop saving](images/profile-about-banner-crop-saving.png)

### Variant: about-banner-crop-save-error

Same header cropper after PUT `/banners/me` answers 500. Alert **Could not save. Please try again.** The cropper stays open. Needle `state-profile-about-banner-crop-save-error`.

![21.gifts profile About me banner crop save error](images/profile-about-banner-crop-save-error.png)

### Variant: about-banner-crop-too-large

Same header cropper after **Use this crop** encodes a JPEG over 1 MB. Alert **Keep photos under 1 MB**. The cropper stays open. Needle `state-profile-about-banner-crop-too-large`.

![21.gifts profile About me banner crop too large](images/profile-about-banner-crop-too-large.png)

### Variant: about-save-error

Owner editor with `role="alert"` save error after stubbing PUT /me/about to 500, opening the editor from empty, and clicking Save. Copy **Could not save. Please try again.**

![21.gifts profile About me save error](images/profile-about-save-error.png)

### Variant: name-editing

Signed-in owner on /profile. Copy link writes /view/:viewKey. The name pencil opens the name field. The role and funding marks move under that field.

![21.gifts profile name editing](images/profile-name-editing.png)

### Variant: location-editing

Signed-in owner on /profile. Copy link writes /view/:viewKey. Edit location opens the location field. The resting "Not set" line is gone.

![21.gifts profile location editing](images/profile-location-editing.png)

### Variant: role-open

Signed-in owner on /profile with the Verified role. The role pill is pressed and its sentence is visible. Copy link writes /view/:viewKey.

![21.gifts profile role open](images/profile-role-open.png)

### Variant: location-edit

**Edit location** opens the field with the placeholder **City or country**.

![21.gifts profile location edit](images/profile-location-edit.png)

### Variant: name-empty

The name editor is open and the field is cleared shows **Enter your name** (`name.errorEmpty`). **Save** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile name empty](images/profile-name-empty.png)

### Variant: name-long

The name editor is open with a name longer than 80 characters shows **Name must be 1–80 characters.** (`name.errorLength`). **Save** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile name long](images/profile-name-long.png)

### Variant: name-controls

The name editor is open with a control character in the name shows **Name cannot include control characters.** (`name.errorControls`). **Save** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile name controls](images/profile-name-controls.png)

### Variant: name-request

The name editor is open. When POST /me/name answers 500, the form shows **Could not save your name** (`name.errorRequest`). **Save** stays available. The alert is in the window.

![21.gifts profile name request](images/profile-name-request.png)

### Variant: location-long

The location editor is open with more than 80 characters shows **Location must be at most 80 characters.** (`location.errorLength`). **Save** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile location long](images/profile-location-long.png)

### Variant: location-controls

The location editor is open with a control character shows **Location cannot include control characters.** (`location.errorControls`). **Save** stays disabled until the draft changes. The alert is in the window.

![21.gifts profile location controls](images/profile-location-controls.png)

### Variant: location-request

The location editor is open. When POST /me/location answers 500, the form shows **Could not save your location** (`location.errorRequest`). **Save** stays available. The alert is in the window.

![21.gifts profile location request](images/profile-location-request.png)

## Screen: /grants

- **Purpose:** Signed-in grants page. `GrantsScreen` shows `FundingStatusCard`, a visible **Today's payout** panel with exactly one sentence from `funding.payoutToday` whenever `funding` is an object (an explicit null stays unavailable), or from `grantPayoutToday` only when `funding` is null or absent, then the public **Grant places** panel (`GrantPlacesPanel`: free places, admissions, that applications stay open, and the 20-shop goal that opens the next round). Missing/null or unknown payout data shows **Today's payout status is not available.** While the payout is blocked by the shop payment (`shop_payment`) and `funding` carries both `shopPaymentSats` and `shopPaymentRequiredSats`, the linked sentence names the sum the payments in 21.gifts shops yesterday and today must reach together (half the daily gift, **Your payments in 21.gifts shops yesterday and today must add up to at least {required}, half of your daily gift.**), and plain text after it in the same paragraph names what was spent so far and what is still missing (**Spent so far: {paid}. Still missing: {missing}.**; missing is the required sum minus the paid sum, never below ₿0). While the same block also carries `shopPaymentPendingSats` above 0 (shop payments that are sent but that the shop's wallet has not received yet), that amount is named on its own and never added to what was spent: **Spent so far: {paid}. {pending} is paid and waiting for the shop to receive it. It counts as soon as it arrives.** when paid and pending together reach the required sum, and with **Once it has arrived, {missing} is still missing.** after it when they do not (missing is then required minus paid minus pending). Each of these amounts is bitcoin with the current spot in the visitor's currency beside it (`useSpotRate`, read only while those amounts show); bitcoin stands alone while no spot is available. When either sum is null or absent, or the payout comes from `grantPayoutToday`, the sentence is **Your payments in 21.gifts shops yesterday and today must add up to at least half of your daily gift.** without a figure; a pending amount in `funding` then follows as **{pending} is paid and waiting for the shop to receive it. It counts as soon as it arrives.** Without a pending amount (null, absent, or 0) nothing is added. The only title is the page `h1` **21 gifts grant**. A signed-in account also sees a secondary large **Goals** link to `/grants/goals`, under the grant card and above the staff queue. A missing account shows no link. A viewer at least initiator (`canEditDailyPayoutRoster`), meaning initiator and founder, also sees three secondary large links, **Daily payment text** to `/grants/payments/comment`, **Daily payment amounts** to `/grants/payments/amounts`, and **Moderator payments** to `/grants/payments/moderators`. Those links do not load the roster. A moderator, a fond, or a software developer does not see them. An account at least moderator (`roleAtLeast(role, 'moderator')`), including a fond, a software developer, an initiator, and a founder, with at least one open application sees a secondary large **Open application (1)** link when the count is one and **Open applications (N)** otherwise (`funding.applications.openCount`) to `/grants/applications`. When none are open, the sentence **No open applications.** is plain text, not a link. While the count is loading, the sentence is **Loading…**. When the load fails, the error sentence and **Try again** are shown, not the applications link. The profile no longer shows this card. Under the pending, trial, or admitted status text, a small underlined text button (`FundingWithdrawControl`) offers the way out of the grant: **Withdraw my application** for pending, **Leave the grant** for trial and admitted. None and rejected do not show it. Pressing it opens a bordered question (`InlineConfirm`) in its place; nothing is sent before its confirm action. After `POST /funding/withdraw` answers, the card shows the status-none state with **Apply for the 21 gifts grant**, the **Grant places** panel loads again, so a freed place shows without a page load, and **Today's payout** takes its new line from `GET /me` (`refreshOwnerAccount`), because the withdraw answer carries no `payoutToday`.
- **Inputs:** Session account via `OnboardingGate screen="profile"` / `useAuthStore`.
- **Actions:** Read verification, grant status, and exactly one reason for today's payout. The payout sentence reuses the existing destination that fixes the step: Trust Chain, apply, wallet, Social Recovery, shops, or the forum composer; a pending application is information only. A basis account reads that it is not verified yet and does not open Apply. A verified account with status pending, trial, or admitted reads that copy, then opens **Withdraw my application** (pending) or **Leave the grant** (trial, admitted), reads the question and what it changes, and confirms with the same label or closes it with **Cancel**. While the request runs, both actions are disabled and the confirm action spins; a second tap sends nothing. A 409 loads the account again and shows its state without an error; a 401 signs out to the login card; any other failure shows the error inside the open question. A verified account with status none or rejected reads the daily-gift sentence, opens About, or opens Apply. Every visitor reads the free grant places of the current round. Signed-in accounts open **Goals** (`/grants/goals`). A viewer at least initiator (initiator and founder) opens **Daily payment text**, **Daily payment amounts**, or **Moderator payments**. An account at least moderator, including a fond, a software developer, an initiator, and a founder, opens **Open application (1)** or **Open applications (N)** only when N is at least 1. **Try again** repeats the load after an error.
- **Used by:** Route `/grants` (`GrantsPage`).

### Variant: default

Verified owner with `funding.status` **none**. Page `h1` **21 gifts grant**, **Admitted members receive the daily gift. Apply so a moderator can review your posts.**, the **About** link, and the large **Apply for the 21 gifts grant** link. The payout value is absent, so **Today's payout** shows **Today's payout status is not available.** Under it the **Grant places** panel reads **10 of 10 places are free.**, **Moderators have admitted 0 people in this round.**, the open-applications sentence, and **When 20 shops are active, the grant program opens for more people.** Then **Goals**.

![21.gifts grants](images/grants.png)

### Variant: places-full

Verified owner with status none when every place of the round is taken. **Today's payout** shows **Payout made today.** The card still offers **Apply for the 21 gifts grant**. The **Grant places** panel reads **0 of 10 places are free.** and **All 10 places of this round are taken. Applications stay open.**, then the 20-shop goal. Needle `state-grants-places-full`.

![21.gifts grants places full](images/grants-places-full.png)

### Variant: places-error

Verified owner with status none when `GET /funding/places` fails. **Today's payout** shows **Your welcome gift was paid today.** The card and **Apply for the 21 gifts grant** stay. The panel shows **Could not load the grant places. Please try again.** and **Try again**. Needle `state-grants-places-error`.

![21.gifts grants places error](images/grants-places-error.png)

### Variant: places-loading

Verified owner with status none while `GET /funding/places` has not answered. **Today's payout** shows **All conditions are met. Today's payout is on its way.** The card and **Apply for the 21 gifts grant** stay. The **Grant places** panel shows **Loading…**. Needle `state-grants-places-loading`.

![21.gifts grants places loading](images/grants-places-loading.png)

### Variant: funding-not-verified

Basis owner. Grant section on `/grants`. Copy **You are not verified yet.** plus how in-person verification works. No apply button. **Today's payout** links **A moderator must verify you in person first.** to `/trust-chain`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts profile funding not verified](images/profile-funding-not-verified.png)

### Variant: funding-pending

Verified owner with `funding.status` **pending**. Copy **Your application is open. A moderator will review your posts.** Under it, the small underlined text button **Withdraw my application**. **Today's payout** shows the one line **You must be admitted to the grant program. Your application is being reviewed.** without a link. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts profile funding pending](images/profile-funding-pending.png)

### Variant: funding-trial

Verified owner with `funding.status` **trial**. Copy **You are on a one-day trial. Review repeats tomorrow.** Under it, the small underlined text button **Leave the grant**. **Today's payout** shows **All conditions are met, but payouts are paused right now.** The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts profile funding trial](images/profile-funding-trial.png)

### Variant: funding-admitted

Verified owner with `funding.status` **admitted**. Copy **You are admitted to daily 21.gifts grant payouts.** plus **Takes part in the 21.gifts funding program since {date}**. Under it, the small underlined text button **Leave the grant**. **Today's payout** links **Set up your wallet to receive payouts.** to `/wallet`. When `reviewedByName` is set, the participation sentence names the reviewer. Trial, pending, and rejected do not show a name. The funding-program icon on the public facts is closed here. The pressed result is **funding-program-open**. The **Grant places** panel under the card reads **10 of 10 places are free.**
![21.gifts profile funding admitted](images/profile-funding-admitted.png)

### Variant: funding-program-open

Admitted owner on `/grants`. The participation sentence **Takes part in the 21.gifts funding program since {date}** is visible on the grant card, with **Leave the grant** under it. **Today's payout** links **Secure your account to receive payouts.** to `/settings/social-recovery`. Viewport capture after scrolling the participation line into view. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts profile funding program open](images/profile-funding-program-open.png)

### Variant: withdraw-confirm

Admitted owner after **Leave the grant**. In place of that button, the bordered question **Leave the grant?** with the muted line **Your daily payout stops today. Your place becomes free for someone else. You can apply again later, but a place is not guaranteed.**, then the confirm action (check icon, accessible name **Leave the grant**) and **Cancel** (X icon). Nothing has been sent yet. **Today's payout** links **Set up your wallet to receive payouts.** to `/wallet`. The **Grant places** panel under the card reads **10 of 10 places are free.** Needle `state-grants-withdraw-confirm`.

![21.gifts grants leave the grant question](images/grants-withdraw-confirm.png)

### Variant: withdraw-confirm-trial

Owner on a one-day trial after **Leave the grant**. Under **You are on a one-day trial. Review repeats tomorrow.**, the same question **Leave the grant?** and muted line as for an admitted owner, with the confirm action **Leave the grant** and **Cancel**. **Today's payout** shows **All conditions are met, but payouts are paused right now.** Needle `state-grants-withdraw-confirm-trial`.

![21.gifts grants leave the grant question on a trial](images/grants-withdraw-confirm-trial.png)

### Variant: withdraw-confirm-pending

Owner with an open application after **Withdraw my application**. Under **Your application is open. A moderator will review your posts.**, the bordered question **Withdraw your application?** with the muted line **A moderator will no longer review it. You can apply again later.**, then the confirm action (accessible name **Withdraw my application**) and **Cancel**. **Today's payout** shows the one line **You must be admitted to the grant program. Your application is being reviewed.** without a link. Needle `state-grants-withdraw-confirm-pending`.

![21.gifts grants withdraw application question](images/grants-withdraw-confirm-pending.png)

### Variant: withdraw-busy

Admitted owner after the confirm action of **Leave the grant?**, while `POST /funding/withdraw` has not answered. The confirm action shows a spinner, and both actions are disabled; another tap sends nothing. A trial owner sees the same question and spinner under the trial status text. Needle `state-grants-withdraw-busy`.

![21.gifts grants leaving the grant](images/grants-withdraw-busy.png)

### Variant: withdraw-error

Admitted owner after the confirm action of **Leave the grant?** when `POST /funding/withdraw` failed (403, 404 while the api does not have the endpoint, 503, or no connection). The question stays open with **Could not leave the grant. Please try again.** under it, and both actions are enabled again for another try or **Cancel**. A trial owner sees the same question and error under the trial status text. Needle `state-grants-withdraw-error`.

![21.gifts grants leave the grant error](images/grants-withdraw-error.png)

### Variant: withdraw-busy-pending

Owner with an open application after the confirm action of **Withdraw your application?**, while `POST /funding/withdraw` has not answered. The confirm action (**Withdraw my application**) shows a spinner, and both actions are disabled; another tap sends nothing. Needle `state-grants-withdraw-busy-pending`.

![21.gifts grants withdrawing the application](images/grants-withdraw-busy-pending.png)

### Variant: withdraw-error-pending

Owner with an open application after the confirm action of **Withdraw your application?** when `POST /funding/withdraw` failed. The question stays open with **Could not withdraw your application. Please try again.** under it, and both actions are enabled again for another try or **Cancel**. Needle `state-grants-withdraw-error-pending`.

![21.gifts grants withdraw application error](images/grants-withdraw-error-pending.png)

### Variant: open-applications

Moderator on `/grants` with two open grant applications. Today's payout is blocked by the shop payment, with ₿200 paid and ₿500 required, at a spot of $100'000 per bitcoin. **Today's payout** links **Your payments in 21.gifts shops yesterday and today must add up to at least ₿500 · $0.50, half of your daily gift.** to `/shops`, followed in the same paragraph by **Spent so far: ₿200 · $0.20. Still missing: ₿300 · $0.30.** The grant card is shown, and **Open applications (2)** links to `/grants/applications`. When the list is empty this control is the sentence **No open applications.** and not a link; that state is **no-applications**. Needle `state-grants-open-applications`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants open applications](images/grants-open-applications.png)

### Variant: shop-payment-pending-below

Admitted owner whose payout today is blocked by the shop payment, with ₿100 paid, ₿150 sent but not yet received by the shop, and ₿500 required, at a spot of $100'000 per bitcoin. **Today's payout** links **Your payments in 21.gifts shops yesterday and today must add up to at least ₿500 · $0.50, half of your daily gift.** to `/shops`, followed in the same paragraph by **Spent so far: ₿100 · $0.10. ₿150 · $0.15 is paid and waiting for the shop to receive it. It counts as soon as it arrives. Once it has arrived, ₿250 · $0.25 is still missing.** Needle `state-grants-shop-payment-pending-below`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants shop payment on its way, below the minimum](images/grants-shop-payment-pending-below.png)

### Variant: shop-payment-pending-reached

Admitted owner whose payout today is blocked by the shop payment, with ₿0 paid, ₿500 sent but not yet received by the shop, and ₿500 required, at a spot of $100'000 per bitcoin. After the linked sentence with **₿500 · $0.50**, the same paragraph reads **Spent so far: ₿0 · $0.00. ₿500 · $0.50 is paid and waiting for the shop to receive it. It counts as soon as it arrives.** Nothing is named as missing. Needle `state-grants-shop-payment-pending-reached`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants shop payment on its way, reaching the minimum](images/grants-shop-payment-pending-reached.png)

### Variant: shop-payment-pending-no-sums

Admitted owner whose payout today is blocked by the shop payment while the paid and required sums are unknown and ₿500 is sent but not yet received by the shop, at a spot of $100'000 per bitcoin. **Today's payout** links **Your payments in 21.gifts shops yesterday and today must add up to at least half of your daily gift.** to `/shops`, followed in the same paragraph by **₿500 · $0.50 is paid and waiting for the shop to receive it. It counts as soon as it arrives.** Needle `state-grants-shop-payment-pending-no-sums`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants shop payment on its way without the sums](images/grants-shop-payment-pending-no-sums.png)

### Variant: no-applications

Moderator on `/grants` when no grant application is open. **Today's payout** links **You must post at least one note with a photo today.** to `/welcome` and requests the existing composer. The sentence **No open applications.** is plain text, not a button or link. Needle `state-grants-no-applications`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants no applications](images/grants-no-applications.png)

### Variant: applications-loading

Moderator on `/grants` while open applications are still loading. `funding.status` is none, so **Today's payout** links **You must be admitted to the grant program.** to `/grants/apply`. Copy **Loading…** is plain text, not a link. Needle `state-grants-applications-loading`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants applications loading](images/grants-applications-loading.png)

### Variant: applications-error

Moderator on `/grants` when the open-application load fails. The missing payout value shows **Today's payout status is not available.** Copy **Could not load open applications. Please try again.** and button **Try again**. Not a link to the queue. Needle `state-grants-applications-error`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants applications error](images/grants-applications-error.png)

### Variant: daily-payments

Founder on `/grants` sees **Today's payout status is not available.**, a secondary **Goals** link, secondary **Daily payment text**, **Daily payment amounts**, and **Moderator payments** links, plus **Open applications (2)**. Needle `Daily payment text`. The **Grant places** panel under the card reads **10 of 10 places are free.**

![21.gifts grants daily payments](images/grants-daily-payments.png)

## Screen: /grants/goals

- **Purpose:** Signed-in grant goal. States that the 10-active-shop goal is reached and the grant program is open again, then the public **Grant places** panel (free places, admissions, and the 20-shop goal for the next round), that a shop is active with at least one transaction on 5 of the last 7 days, and what a transaction is. Shows how many shops meet that rule and a 7-day shop chart. The chart is not the public statistics series.
- **Inputs:** Session via `OnboardingGate screen="profile"` / `useAuthStore`. `GET /funding/goal` when a session exists. Public `GET /funding/places` for the panel.
- **Actions:** Read the goal, the transaction definition, the qualifying count, and the chart. **Try again** repeats the load after an error. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Used by:** Route `/grants/goals` (`GrantGoalsPage`). The **Goals** link on `/grants` opens it.

### Variant: default

Signed-in page with the goal and the places loaded. Heading **Goals**. Copy **Goal reached: 10 active shops. The grant program is open again.** The **Grant places** panel reads **10 of 10 places are free.** and **When 20 shops are active, the grant program opens for more people.** A shop is active on 5 of the last 7 days. The transaction sentence names https://21.gifts/pos. The count and **Shops per UTC day** chart are shown. The lighter bar is today, still open.

![21.gifts grant goals](images/grants-goals.png)

### Variant: loading

Signed-in page while `GET /funding/goal` has not returned. Heading, the goal-reached sentence, the places panel, the 5-of-the-last-7 sentence, and the transaction sentence stay. The measurement says **Loading…**. No chart. Needle `state-grants-goals-loading`.

![21.gifts grant goals loading](images/grants-goals-loading.png)

### Variant: error

Signed-in page when `GET /funding/goal` fails. Heading, the places panel, and the three sentences stay. Copy **Could not load the shop goal. Please try again.** and button **Try again**. No chart. Needle `state-grants-goals-error`.

![21.gifts grant goals error](images/grants-goals-error.png)

### Variant: places-full

Signed-in page when every place of the round is taken (`placesLeft` 0). The **Grant places** panel reads **0 of 10 places are free.** and **All 10 places of this round are taken. Applications stay open.**, then the 20-shop sentence. The goal measurement still loads.

![21.gifts grant goals places full](images/grants-goals-places-full.png)

### Variant: places-error

Signed-in page when `GET /funding/places` fails. The panel shows **Could not load the grant places. Please try again.** and **Try again**. The goal measurement still loads on its own.

![21.gifts grant goals places error](images/grants-goals-places-error.png)

### Variant: places-loading

Signed-in page while `GET /funding/places` has not answered. The goal measurement is loaded. The **Grant places** panel shows **Loading…**. Needle `state-grants-goals-places-loading`.

![21.gifts grant goals places loading](images/grants-goals-places-loading.png)

## Screen: /grants/payments/comment

- **Purpose:** Signed-in editor for the daily payout comment only. A viewer at least initiator (initiator and founder) loads `GET /funding/daily-roster`. Everyone else who is signed in, including a fond and a software developer, sees the heading plus **You cannot change daily payments.** and this page does not fetch. The comment is text until the pencil opens it. An empty comment shows **Not set**. This page has no default-amount sentence, no payments switch, no recipients, and no Add. There is no `route.ts` beside this page; JSON lives under `/funding/daily-roster`. Amounts are `/grants/payments/amounts`.
- **Inputs:** Session account via `OnboardingGate screen="welcome"` / `useAuthStore`. Roster from `GET /funding/daily-roster` for a viewer at least initiator (initiator and founder).
- **Actions:** The comment is text until the pencil (**Edit comment**) opens it. The check (**Save**) stores it and the X (**Cancel**) restores the stored comment. Neither word is shown. A save in flight replaces the check with a spinner. **Try again** repeats a failed load. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Used by:** Route `/grants/payments/comment` (`DailyPaymentCommentPage`). The **Daily payment text** link on `/grants` is shown only to a viewer at least initiator (initiator and founder).

### Variant: default

Founder with a stored comment. Heading **Daily payment text**. Comment **Daily gift** is text, with the pencil **Edit comment** on the same line, to the right of the text. No recipients and no payments switch. Needle `Edit comment`.

![21.gifts daily payment text](images/grants-payments-comment.png)

### Variant: empty

Founder with an empty comment. The muted sentence is **Not set**, and the pencil **Edit comment** stays on that line. Needle `Not set`.

![21.gifts daily payment text empty](images/grants-payments-comment-empty.png)

### Variant: loading

Founder waiting on `GET /funding/daily-roster`. Heading **Daily payment text**. Copy **Loading…**. Needle `state-grants-payments-comment-loading`.

![21.gifts daily payment text loading](images/grants-payments-comment-loading.png)

### Variant: error

Founder when the roster load fails. Copy **Could not load daily payments. Please try again.** and button **Try again**. Needle `Could not load daily payments. Please try again.`

![21.gifts daily payment text error](images/grants-payments-comment-error.png)

### Variant: forbidden

Moderator on the direct URL. Heading **Daily payment text** and **You cannot change daily payments.** No roster request. Needle `You cannot change daily payments.`

![21.gifts daily payment text forbidden](images/grants-payments-comment-forbidden.png)

### Variant: invalid

Founder opens the comment with the pencil and presses the check. Spend rejects it. The field stays open. Alert **The comment is not valid.** Needle `The comment is not valid.`

![21.gifts daily payment text invalid](images/grants-payments-comment-invalid.png)

### Variant: save-error

Founder opens the comment and presses the check. The roster call fails for any other reason, including `Forbidden`. The field stays open. Alert **Could not save. Please try again.** Needle `Could not save. Please try again.`

![21.gifts daily payment text save error](images/grants-payments-comment-save-error.png)

### Variant: pending

Founder opened the comment with the pencil and pressed the check. The roster call has not returned. The check (accessible name **Save**) shows a spinner and is disabled, as is **Cancel**. There is no **Add** on this page and no alert. Needle `state-grants-payments-comment-pending`.

![21.gifts daily payment text pending](images/grants-payments-comment-pending.png)

### Variant: editing

Founder presses the pencil **Edit comment**. The stored comment **Daily gift** is in the open field **Comment**. The check (**Save**) is enabled. **Cancel** is enabled. There is no alert, no spinner, and no **Edit comment** pencil. Needle `getByRole('textbox', { name: 'Comment' })`.

![21.gifts daily payment text editing](images/grants-payments-comment-editing.png)

## Screen: /grants/payments/amounts

- **Purpose:** Signed-in editor for daily payout amounts only. A viewer at least initiator (initiator and founder) loads `GET /funding/daily-roster`. Everyone else who is signed in, including a fond and a software developer, sees the heading plus **You cannot change daily payments.** and this page does not fetch. Under the heading, the loaded editor says everyone in the grant program receives the roster `defaultAmountUsd` by default, formatted with `formatUsdDisplay`, and that the page is only for entering a different amount by hand. Someone who should receive the default does not need to be listed. The figure is not written into the catalog. Recipient amounts are the USD figure spend stores (`amountUsd`), typed in `Field`, not `AmountEntry`. The total is that USD sum via `formatUsdDisplay` (visitor grouping, two decimals). The comment is not on this page. There is no `route.ts` beside this page; JSON lives under `/funding/daily-roster`.
- **Inputs:** Session account via `OnboardingGate screen="welcome"` / `useAuthStore`. Roster from `GET /funding/daily-roster` for a viewer at least initiator (initiator and founder).
- **Actions:** Turn payments **On** or **Off**. **Add** a recipient. A recipient row shows the formatted amount, a pencil (**Edit** plus the shown name), and a trash (**Delete** plus the shown name) on one line. The shown name is the display name, or Unnamed when the name is null or blank. The add form's first field is Person. Typing `@` opens the first page of people. Further letters keep only usernames that start that way. Choosing one fills `@username` and leaves the list open. No address is typed or shown. The pencil opens the amount field; the check saves and the X cancels. **Try again** repeats a failed load. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Used by:** Route `/grants/payments/amounts` (`DailyPaymentAmountsPage`). The **Daily payment amounts** link on `/grants` is shown only to a viewer at least initiator (initiator and founder).

### Variant: default

Founder with a loaded roster. Heading **Daily payment amounts**. The note begins **Everyone in the grant program receives $1.00 by default.** The row name Ada is a link to `/members/acc_ada`. A row without a name shows Unnamed and is not a link. Pencil accessible names are **Edit Ada** and **Edit Unnamed**. Payments **On** is pressed. The total is the USD sum, for this roster `$1.30`. The comment is not shown. Needle `Everyone in the grant program receives`.

![21.gifts daily payment amounts](images/grants-payments-amounts.png)

### Variant: empty

Founder with an empty recipient list. The note begins **Everyone in the grant program receives $1.00 by default.** Sentence **No recipients**. The add form stays. Needle `No recipients`.

![21.gifts daily payment amounts empty](images/grants-payments-amounts-empty.png)

### Variant: loading

Founder waiting on `GET /funding/daily-roster`. Heading **Daily payment amounts**. Copy **Loading…**. Needle `state-grants-payments-amounts-loading`.

![21.gifts daily payment amounts loading](images/grants-payments-amounts-loading.png)

### Variant: error

Founder when the roster load fails. Copy **Could not load daily payments. Please try again.** and button **Try again**. Needle `Could not load daily payments. Please try again.`

![21.gifts daily payment amounts error](images/grants-payments-amounts-error.png)

### Variant: forbidden

Moderator on the direct URL. Heading **Daily payment amounts** and **You cannot change daily payments.** No roster request. Needle `You cannot change daily payments.`

![21.gifts daily payment amounts forbidden](images/grants-payments-amounts-forbidden.png)

### Variant: invalid

Founder, type 0 in the add amount. **Enter an amount greater than zero** shows under the field and **Add** stays off. The shown amount, pencil, and trash share one line. The pencil's accessible name is **Edit** plus the shown name. The trash is **Delete** plus that shown name. Needle `Enter an amount greater than zero`.

![21.gifts daily payment amounts invalid](images/grants-payments-amounts-invalid.png)

### Variant: off

Founder with payments switched off. **Off** is pressed and **On** is not. Needle `state-grants-payments-amounts-off`.

![21.gifts daily payment amounts off](images/grants-payments-amounts-off.png)

### Variant: invalid-switch

Founder turns payments off and spend rejects the switch. Alert **The payments switch is not valid.** **On** stays pressed. Needle `The payments switch is not valid.`

![21.gifts daily payment amounts invalid switch](images/grants-payments-amounts-invalid-switch.png)

### Variant: duplicate

Founder types `@`, picks **@cara**, and spend answers that the person is already listed. Alert **That person is already listed.** Needle `That person is already listed.`

![21.gifts daily payment amounts duplicate](images/grants-payments-amounts-duplicate.png)

### Variant: unknown

Founder opens a row with the pencil and presses the check. Spend does not list that address. The field stays open. Alert **That recipient is not on the list.** Needle `That recipient is not on the list.`

![21.gifts daily payment amounts unknown](images/grants-payments-amounts-unknown.png)

### Variant: save-error

Founder opens a row and presses the check. The amount update fails for any other reason, including `Forbidden`. The field stays open. Alert **Could not save. Please try again.** Needle `Could not save. Please try again.`

![21.gifts daily payment amounts save error](images/grants-payments-amounts-save-error.png)

### Variant: pending

Founder opened a row with the pencil and pressed the check. The amount update has not returned. The check (accessible name **Save**) shows a spinner and is disabled, as are **Cancel**, **On**, **Off**, **Add**, and the other row buttons. There is no alert. Needle `state-grants-payments-amounts-pending`.

![21.gifts daily payment amounts pending](images/grants-payments-amounts-pending.png)

### Variant: editing

Founder presses the row pencil **Edit Ada**. The amount field **USD Ada** is open and enabled. The check (**Save**) is enabled. **Cancel** is enabled. There is no alert and no spinner. Needle `state-grants-payments-amounts-editing`.

![21.gifts daily payment amounts editing](images/grants-payments-amounts-editing.png)

### Variant: suggest

Founder types `@`. The suggestion list shows **@cara** and the name Cara, and stays open. Needle `@cara`

![21.gifts daily payment amounts suggest](images/grants-payments-amounts-suggest.png)

### Variant: chosen

Founder types `@` and presses **@cara**. The Person field shows `@cara`. The list stays open and that row is selected. There is no alert. Needle `state-grants-payments-amounts-chosen`.

![21.gifts daily payment amounts chosen](images/grants-payments-amounts-chosen.png)

### Variant: pick-person

Founder types a valid amount and presses Add without choosing a person. Alert **Choose a person.** **Add** stays disabled until a person is chosen. Needle `Choose a person.`

![21.gifts daily payment amounts pick person](images/grants-payments-amounts-pick-person.png)

### Variant: invalid-person

Founder types `@`, picks **@cara**, and spend answers that the person or amount is not valid. Alert **Choose a person and a valid amount.** Needle `Choose a person and a valid amount.`

![21.gifts daily payment amounts invalid person](images/grants-payments-amounts-invalid-person.png)

### Variant: unknown-person

Founder types `@`, picks **@cara**, and spend answers that the person was not found. Alert **That person was not found.** Needle `That person was not found.`

![21.gifts daily payment amounts unknown person](images/grants-payments-amounts-unknown-person.png)

### Variant: no-lightning

Founder types `@`, picks **@cara**, and spend answers that the person has no Lightning address. Alert **This person's wallet cannot receive Bitcoin payments yet.** Needle `This person's wallet cannot receive Bitcoin payments yet.`

![21.gifts daily payment amounts no lightning](images/grants-payments-amounts-no-lightning.png)

## Screen: /grants/payments/moderators

- **Purpose:** Signed-in editor for moderator stipend amounts only. A viewer at least initiator (initiator and founder) loads `GET /funding/daily-roster`. Everyone else who is signed in, including a fond and a software developer, sees the heading plus **You cannot change daily payments.** and this page does not fetch. There is no default-amount sentence. Moderator amounts are the USD figure the roster stores (`amountUsd`), typed in `Field`, not `AmountEntry`. The total is that USD sum via `formatUsdDisplay` (visitor grouping, two decimals). The comment, the recipient list, and the daily payments switch are not on this page. There is no `route.ts` beside this page; JSON lives under `/funding/daily-roster`.
- **Inputs:** Session account via `OnboardingGate screen="welcome"` / `useAuthStore`. Roster from `GET /funding/daily-roster` for a viewer at least initiator (initiator and founder).
- **Actions:** Turn moderator payments **On** or **Off**. **Add** a moderator. A moderator row shows the formatted amount, a pencil (**Edit** plus the shown name), and a trash (**Delete** plus the shown name) on one line. The shown name is the display name, or Unnamed when the name is null or blank. The add form's first field is Person. Typing `@` opens the first page of people. Further letters keep only usernames that start that way. Choosing one fills `@username` and leaves the list open. No address is typed or shown. The pencil opens the amount field; the check saves and the X cancels. **Try again** repeats a failed load. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control.
- **Used by:** Route `/grants/payments/moderators` (`DailyPaymentModeratorsPage`). The **Moderator payments** link on `/grants` is shown only to a viewer at least initiator (initiator and founder).

### Variant: default

Founder with a loaded roster. Heading **Moderator payments**. The list label is **Moderators**. There is no default-amount sentence. The row name Ada is a link to `/members/acc_ada`. A row without a name shows Unnamed and is not a link. Pencil accessible names are **Edit Ada** and **Edit Unnamed**. Payments **On** is pressed. The total is the USD sum, for this roster `$1.30`. The comment is not shown. Needle `Moderators`.

![21.gifts moderator payments](images/grants-payments-moderators.png)

### Variant: empty

Founder with an empty moderator list. There is no default-amount sentence. Sentence **No moderators**. The add form stays. Needle `No moderators`.

![21.gifts moderator payments empty](images/grants-payments-moderators-empty.png)

### Variant: loading

Founder waiting on `GET /funding/daily-roster`. Heading **Moderator payments**. Copy **Loading…**. Needle `state-grants-payments-moderators-loading`.

![21.gifts moderator payments loading](images/grants-payments-moderators-loading.png)

### Variant: error

Founder when the roster load fails. Copy **Could not load daily payments. Please try again.** and button **Try again**. Needle `Could not load daily payments. Please try again.`

![21.gifts moderator payments error](images/grants-payments-moderators-error.png)

### Variant: forbidden

Moderator on the direct URL. Heading **Moderator payments** and **You cannot change daily payments.** No roster request. Needle `You cannot change daily payments.`

![21.gifts moderator payments forbidden](images/grants-payments-moderators-forbidden.png)

### Variant: invalid

Founder, add amount 0, alert **The amount is not valid.** The shown amount, pencil, and trash share one line. The pencil's accessible name is **Edit** plus the shown name. The trash is **Delete** plus that shown name. Needle `The amount is not valid.`

![21.gifts moderator payments invalid](images/grants-payments-moderators-invalid.png)

### Variant: off

Founder with payments switched off. **Off** is pressed and **On** is not. Needle `state-grants-payments-moderators-off`.

![21.gifts moderator payments off](images/grants-payments-moderators-off.png)

### Variant: invalid-switch

Founder turns payments off and spend rejects the switch. Alert **The payments switch is not valid.** **On** stays pressed. Needle `The payments switch is not valid.`

![21.gifts moderator payments invalid switch](images/grants-payments-moderators-invalid-switch.png)

### Variant: duplicate

Founder types `@`, picks **@cara**, and spend answers that the person is already listed. Alert **That person is already listed.** Needle `That person is already listed.`

![21.gifts moderator payments duplicate](images/grants-payments-moderators-duplicate.png)

### Variant: unknown

Founder opens a row with the pencil and presses the check. Spend does not list that address. The field stays open. Alert **That recipient is not on the list.** Needle `That recipient is not on the list.`

![21.gifts moderator payments unknown](images/grants-payments-moderators-unknown.png)

### Variant: save-error

Founder opens a row and presses the check. The amount update fails for any other reason, including `Forbidden`. The field stays open. Alert **Could not save. Please try again.** Needle `Could not save. Please try again.`

![21.gifts moderator payments save error](images/grants-payments-moderators-save-error.png)

### Variant: pending

Founder opened a row with the pencil and pressed the check. The amount update has not returned. The check (accessible name **Save**) shows a spinner and is disabled, as are **Cancel**, **On**, **Off**, **Add**, and the other row buttons. There is no alert. Needle `state-grants-payments-moderators-pending`.

![21.gifts moderator payments pending](images/grants-payments-moderators-pending.png)

### Variant: editing

Founder presses the row pencil **Edit Ada**. The amount field **USD Ada** is open and enabled. The check (**Save**) is enabled. **Cancel** is enabled. There is no alert and no spinner. Needle `state-grants-payments-moderators-editing`.

![21.gifts moderator payments editing](images/grants-payments-moderators-editing.png)

### Variant: suggest

Founder types `@`. The suggestion list shows **@cara** and the name Cara, and stays open. Needle `@cara`

![21.gifts moderator payments suggest](images/grants-payments-moderators-suggest.png)

### Variant: chosen

Founder types `@` and presses **@cara**. The Person field shows `@cara`. The list stays open and that row is selected. There is no alert. Needle `state-grants-payments-moderators-chosen`.

![21.gifts moderator payments chosen](images/grants-payments-moderators-chosen.png)

### Variant: pick-person

Founder types a valid amount and presses Add without choosing a person. Alert **Choose a person.** Needle `Choose a person.`

![21.gifts moderator payments pick person](images/grants-payments-moderators-pick-person.png)

### Variant: invalid-person

Founder types `@`, picks **@cara**, and spend answers that the person or amount is not valid. Alert **Choose a person and a valid amount.** Needle `Choose a person and a valid amount.`

![21.gifts moderator payments invalid person](images/grants-payments-moderators-invalid-person.png)

### Variant: unknown-person

Founder types `@`, picks **@cara**, and spend answers that the person was not found. Alert **That person was not found.** Needle `That person was not found.`

![21.gifts moderator payments unknown person](images/grants-payments-moderators-unknown-person.png)

### Variant: no-lightning

Founder types `@`, picks **@cara**, and spend answers that the person has no Lightning address. Alert **This person's wallet cannot receive Bitcoin payments yet.** Needle `This person's wallet cannot receive Bitcoin payments yet.`

![21.gifts moderator payments no lightning](images/grants-payments-moderators-no-lightning.png)

## Screen: /profile/apply

- **Purpose:** Permanent redirect to `/grants/apply`. That page shows the apply walk to a verified account with status `none` or `rejected`. Pending, trial, and admitted keep their copy. A basis account sees **You are not verified yet.** and does not post. This path renders no grant UI of its own.
- **Inputs:** None. The browser lands on `/grants/apply`.
- **Actions:** `redirect('/grants/apply')`.
- **Used by:** Old links to `/profile/apply`.

### Variant: redirect

Opening `/profile/apply` lands on the apply walk at its first step, **First, write a short About me so people can get to know you.**

![21.gifts apply](images/profile-apply.png)

## Screen: /grants/apply

- **Purpose:** Signed-in applications screen. Applications are open to every verified member. A verified account with status `none` or `rejected` sees the apply walk: About me, photo, and location steps, then the two questions. Pending, trial, and admitted keep their copy. A basis account sees **You are not verified yet.** and does not post. Admission is limited per round on the staff side; the free places are on `/grants` and `/grants/goals`.
- **Inputs:** Account and funding status from the auth store; the member's posts for the questions.
- **Actions:** Fill About me, photo, and location; answer whether the posts match the core principles and whether they are true. Yes on the truth question posts the application and returns to `/grants`: a step back when this page was opened from `/grants` (`returnToView`), otherwise a replace, so `/grants` does not lead back to this page. Pending, trial, and admitted read their status. A basis account reads **You are not verified yet.** and does not post. The top-left arrow returns to the previous in-app view or `/welcome`. No second arrow. The wordmark is not that control.
- **Used by:** Route `/grants/apply` (`FundingApplyPage`).

### Variant: default

Verified member, funding none, no About me yet. Heading **Apply for the 21 gifts grant**. The first step **First, write a short About me so people can get to know you.**

![21.gifts apply](images/profile-apply.png)

### Variant: about

Verified username joey-rosima with status none or rejected sees the first apply step, First, write a short About me so people can get to know you.

![21.gifts apply about](images/grants-apply-about.png)

### Variant: about-long

The first apply step is open. More than 8000 characters in About me shows **About me must be at most 8000 characters.** (`profile.about.errorLength`). **Save About me** stays disabled until the draft changes. The step still says First, write a short About me so people can get to know you. The alert is in the window.

![21.gifts apply about long](images/grants-apply-about-long.png)

### Variant: about-controls

The first apply step is open. A control character in About me shows **About me cannot include control characters other than line breaks.** (`profile.about.errorControls`). **Save About me** stays disabled until the draft changes. The step still says First, write a short About me so people can get to know you. The alert is in the window.

![21.gifts apply about controls](images/grants-apply-about-controls.png)

### Variant: sunday

On Sunday the About-me step shows Writing is paused on Sunday and hides Save.

![21.gifts apply sunday](images/grants-apply-sunday.png)

### Variant: photo

After a real About me, the next step asks for a photo.

![21.gifts apply photo](images/profile-apply-photo.png)

### Variant: photo-long

The photo step is open after a real About me. More than 8000 characters in the editor shows **About me must be at most 8000 characters.** (`profile.about.errorLength`). **Save About me** stays disabled until the draft changes. The step still says Next, add a photo to your About me. The alert is in the window.

![21.gifts apply photo long](images/profile-apply-photo-long.png)

### Variant: photo-controls

The photo step is open after a real About me. A control character in About me shows **About me cannot include control characters other than line breaks.** (`profile.about.errorControls`). **Save About me** stays disabled until the draft changes. The step still says Next, add a photo to your About me. The alert is in the window.

![21.gifts apply photo controls](images/profile-apply-photo-controls.png)

### Variant: location

After About me and a photo, the next step asks for the place you live.

![21.gifts apply location](images/profile-apply-location.png)

### Variant: location-long

The location step is open. More than 80 characters shows **Location must be at most 80 characters.** (`location.errorLength`). **Save** stays disabled until the draft changes. The step still says Next, add the place you live. The alert is in the window.

![21.gifts apply location long](images/profile-apply-location-long.png)

### Variant: location-controls

The location step is open. A control character shows **Location cannot include control characters.** (`location.errorControls`). **Save** stays disabled until the draft changes. The step still says Next, add the place you live. The alert is in the window.

![21.gifts apply location controls](images/profile-apply-location-controls.png)

### Variant: question

Filled profile asks whether the posts match the core principles of 21.gifts.

![21.gifts apply question](images/grants-apply-question.png)

### Variant: truth

After Yes, the walk asks whether the posts correspond to the truth.

![21.gifts apply truth](images/grants-apply-truth.png)

### Variant: translate

A German living-room post on the walk offers Translate.

![21.gifts apply translate](images/profile-apply-translate.png)

### Variant: translate-loading

Translate is busy and stays on the walk.

![21.gifts apply translate loading](images/profile-apply-translate-loading.png)

### Variant: translate-done

The walk shows the English note and Show original.

![21.gifts apply translate done](images/profile-apply-translate-done.png)

### Variant: translate-hidden

Show original returns the German note and offers Show translation.

![21.gifts apply translate hidden](images/profile-apply-translate-hidden.png)

### Variant: translate-error

A failed translate shows Could not translate this note. Please try again.

![21.gifts apply translate error](images/profile-apply-translate-error.png)

### Variant: forbidden

A basis account sees **You are not verified yet.** and does not post.

![21.gifts apply forbidden](images/profile-apply-forbidden.png)

### Variant: pending

An open application says a moderator will review the posts.

![21.gifts apply pending](images/profile-apply-pending.png)

### Variant: trial

A one-day trial says review repeats tomorrow.

![21.gifts apply trial](images/profile-apply-trial.png)

### Variant: admitted

An admitted member sees the daily 21.gifts grant payout sentence.

![21.gifts apply admitted](images/profile-apply-admitted.png)

### Variant: empty-posts

A filled profile with no living-room posts says No living-room posts.

![21.gifts apply empty posts](images/profile-apply-empty-posts.png)

### Variant: loading

Posts have not loaded yet, so the walk shows Loading….

![21.gifts apply loading](images/profile-apply-loading.png)

### Variant: error

A failed post load says Could not load this application. Please try again.

![21.gifts apply error](images/profile-apply-error.png)

### Variant: applying

Both Yes answers are in flight and the Yes button is disabled.

![21.gifts apply applying](images/profile-apply-applying.png)

### Variant: apply-failed

A failed POST says Could not submit your application. Please try again.

![21.gifts apply failed](images/profile-apply-apply-failed.png)

### Variant: unmet

No on the first question says When your posts match, you can apply again.

![21.gifts apply unmet](images/profile-apply-unmet.png)

## Screen: /messages

- **URL:** `/messages` — signed-in private-message inbox. Same onboarding gate as `/welcome`. Public notes stay at `/messages/[id]`.

- **What the user sees:** Fill `AppShell` (`align="center"`) with `MessagesChromeLeft` + wordmark → `/welcome` top-left and one **Menu** top-right; open it for **Home**, **Shops**, **Point of sale**, Profile, **Grants**, **Wallet**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Wordmark → `/welcome`. A thread opened from the list returns to the list; it does not always go to `/messages`. Heading **Messages**. Members see the unfiltered inbound list (all origins) with no `SegmentedControl`. Moderators see **Direct** | **Contact** | **Damus** (default **Direct**, one row) and a list of that origin only. Origin labels on rows stay for everyone. A `moderator_group` row is never listed; the closed staff room lives on `/moderate/group`. Member empty copy is **No private messages yet.** without the control; staff empty stays per-filter (**No private messages yet.** / **No contact messages yet.** / **No Damus messages yet.**) with the control visible. **Loading…** and **Try again** hide the control. Unread inbound rows are semibold with `text-app-fg` last text and a tabular-nums lining-nums unread-message count right of the name before the time when the derived count is greater than zero (`inbox.threadUnread` accessible name `{name}, {count} unread`; no visible word Unread); read inbound last text is a muted left preview; outbound last text is a filled right chip (`You: {text}`); gift-only last messages show the formatted amount. Open a thread (`?c=`) for the newest 20 messages, oldest-first within the page and a 8000-character composer plus an amount field with the ₿ / fiat switch and the other unit under it (no filter) with ImagePlus attach (JPEG/PNG/WebP max 10, photo-only send, stills in bubbles; the list has no attach): incoming bubbles are full-width muted note cards, sent bubbles are filled `app-btn` on the right labelled **You**. A pasted `https://21.gifts/messages/<uuid>` in a bubble unfurls as a nested quoted-note card (`ForumQuotedBody` / `fetchPublicMessage`). The bubble remainder uses conversation translate; nested forum quotes stay forum notes. The conversation list does not offer Translate. Older pages prepend near the oldest bubble. The open thread starts scrolled to the bottom (newest + composer) and stays there while the scroller is within 80px of the bottom, including when older pages prepend and when stills on the loaded page finish. Scrolling up unsticks; further prepends keep the same messages in view. A new newest message re-sticks. An open pay sheet is included in that bottom pin. Returning via the top-left arrow scrolls the conversation list to the top once when that previous view is the list. Opening a thread POSTs `/conversations/:id/read` and refreshes the home-screen badge. The open-thread heading is only the counterpart name + origin caption (no in-card back); the origin label sits under it, not inside the h1. Signed-in chrome may show `IntroduceYourselfOverlay` when `setup` is null and `hasPosted` is false. Every settled sats amount in an open thread also shows the preferred-fiat suffix stored when the payment was made (a stored string as-is; the gift-day rate when that field is null or missing). Unpaid invoice previews still use the latest gift-day rate. A message whose `giftFor` points at another message renders as a footer inside that message instead of as a separate row. An open thread shows new messages without a reload, about every 5 seconds while the tab is visible, and once when the tab becomes visible again. A hidden tab does not poll.
- **Actions:** Open a thread, send a reply, attach JPEG/PNG/WebP stills on an open thread. A blank message with a typed amount (0 is billed as 1 sat) or with a photo sends; a blank message with a blank amount and no photo asks for a message and leaves Send off. After the send finishes, the cleared composer stays quiet until the next blur or send. Return via the top-left arrow (when the previous view is the list, the list starts at the top), or to the forum when this tab has no earlier view. Open the counterpart (and incoming author) name to `/members/:id` when `accountId` is present. Open **Menu** for **Home**, **Shops**, **Point of sale**, Profile, **Grants**, **Wallet**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**. Member-profile Message and `/contact` send land here; dismiss `IntroduceYourselfOverlay` for this mount or follow **Write an introduction** to `/welcome`. Leave an open thread visible so new messages appear without a reload.
- **Calls:** `AppShell`, `MessagesChromeLeft`, `ProfileChromeLeft`, `MessagesPage`, `InboxLoader`, `InboxScreen`, `ForumQuotedBody`, `SignedInChrome`, `IntroduceYourselfOverlay`, `OnboardingGate`, `fetchConversations`, `fetchConversation`, `fetchModeratorGroup` (`isModeratorGroupMember(role)`, unlisted `?c=` only), `fetchConversationMessagePhoto`, `fetchPublicMessage`, `postConversationMessage`, `prepareForumPhoto`, `postConversationInvoice`, `markConversationRead`, `refreshUnreadAppBadge`.

- **What the user sees:** Fill `AppShell` (`align="center"`) with `MessagesChromeLeft` + wordmark → `/welcome` top-left and one **Menu** top-right (see **Signed-in header**); open the Menu for **Home**, **Balance**, **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Wordmark → `/welcome`. A thread opened from the list returns to the list; it does not always go to `/messages`. Heading **Messages**. Members see the unfiltered inbound list (all origins) with no `SegmentedControl`. Moderators see **Direct** | **Contact** | **Damus** (default **Direct**, one row) and a list of that origin only. Origin labels on rows stay for everyone. A `moderator_group` row is never listed; the closed staff room lives on `/moderate/group`. Member empty copy is **No private messages yet.** without the control; staff empty stays per-filter (**No private messages yet.** / **No contact messages yet.** / **No Damus messages yet.**) with the control visible. **Loading…** and **Try again** hide the control. Unread inbound rows are semibold with `text-app-fg` last text and a tabular-nums lining-nums unread-message count right of the name before the time when the derived count is greater than zero (`inbox.threadUnread` accessible name `{name}, {count} unread`; no visible word Unread); read inbound last text is a muted left preview; outbound last text is a filled right chip (`You: {text}`); gift-only last messages show the formatted amount. Open a thread (`?c=`) for the newest 20 messages, oldest-first within the page and a 8000-character composer plus an amount field with the ₿ / fiat switch and the other unit under it (no filter) with **Take a photo** (Camera) and ImagePlus attach in an icon row above the message and send row (JPEG/PNG/WebP from the gallery, any photo the browser can decode from the camera, max 10, photo-only send, stills in bubbles; the list has no attach): incoming bubbles are full-width muted note cards, sent bubbles are filled `app-btn` on the right labelled **You**. A pasted `https://21.gifts/messages/<uuid>` in a bubble unfurls as a nested quoted-note card (`ForumQuotedBody` / `fetchPublicMessage`). The bubble remainder uses conversation translate; nested forum quotes stay forum notes. The conversation list does not offer Translate. Older pages prepend near the oldest bubble. The open thread starts scrolled to the bottom (newest + composer) and stays there while the scroller is within 80px of the bottom, including when older pages prepend and when stills on the loaded page finish. Scrolling up unsticks; further prepends keep the same messages in view. A new newest message re-sticks. The pay sheet lies over the thread, so it does not move that pin. Returning via the top-left arrow scrolls the conversation list to the top once when that previous view is the list. Opening a thread POSTs `/conversations/:id/read` and refreshes the home-screen badge. The open-thread heading is only the counterpart name + origin caption (no in-card back); the origin label sits under it, not inside the h1. `IntroduceYourselfOverlay` never opens here; only `/welcome` shows it. Every settled sats amount in an open thread also shows the preferred-fiat suffix stored when the payment was made (a stored string as-is; the spot rate when that field is null or missing). Unpaid invoice previews still use the current spot rate. A message whose `giftFor` points at another message renders as a footer inside that message instead of as a separate row. An open thread shows new messages without a reload, about every 5 seconds while the tab is visible, and once when the tab becomes visible again. A hidden tab does not poll. The inbox pay sheet pays from the member's in-app wallet only, like the forum pay sheet on `/welcome` (the `sparkInvoice` when the api issued one, otherwise the payment request, which is also paid when the wallet refuses the Spark invoice); without a usable wallet it says so, and it shows no invoice QR and no button to another wallet app on any device. When the open thread has `canReceive: false`, **Amount** is disabled and **Can't receive yet** shows under it; text and photos still send.
- **Actions:** Open a thread, send a reply, take a photo with the camera or attach JPEG/PNG/WebP stills from the gallery on an open thread, return via the top-left arrow (when the previous view is the list, the list starts at the top), or to the forum when this tab has no earlier view. Open the counterpart (and incoming author) name to `/members/:id` when `accountId` is present. Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**. Member-profile Message and `/contact` send land here. Leave an open thread visible so new messages appear without a reload. On a thread with `canReceive: false` the amount cannot be set; a text or photo reply still sends.
- **Calls:** `AppShell`, `MessagesChromeLeft`, `ProfileChromeLeft`, `MessagesPage`, `InboxLoader`, `InboxScreen`, `ForumQuotedBody`, `SignedInChrome`, `OnboardingGate`, `fetchConversations`, `fetchConversation`, `fetchModeratorGroup` (`isModeratorGroupMember(role)`, unlisted `?c=` only), `fetchConversationMessagePhoto`, `fetchPublicMessage`, `postConversationMessage`, `prepareForumPhoto`, `postConversationInvoice`, `markConversationRead`, `refreshUnreadAppBadge`, `WalletPay`, `useWalletPay`, `payFromWallet`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`.
- **Defect:** New messages that show about every 5 seconds break the [hard rule on events](../../CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based). It is not the intended design.

### Variant: default

Member list. No chooser. All inbound origins: **Bob**, official **21.gifts**, and **npub1abc…xyz**.

![21.gifts inbox](images/messages.png)

### Variant: unread

Member list with an unread Direct row **Bob** (`unread: true`, `unreadMessageCount: 2`; `inbox.threadUnread`, accessible name **Bob, 2 unread**): semibold name, visible **2** with tabular-nums lining-nums, and `text-app-fg` last text. No visible word Unread. Other rows remain read/muted.

![21.gifts inbox unread](images/messages-unread.png)

### Variant: translate

Signed-in `/messages` list with one German conversation preview. The list does not offer Translate.

![21.gifts inbox, German preview](images/messages-translate.png)

### Variant: contact

Staff (moderator). Contact selected. List shows official **21.gifts**. Chooser present. No pinned Staff room / Moderators row.

![21.gifts inbox contact](images/messages-contact.png)

### Variant: damus

Staff (moderator). Damus selected. List shows **npub1abc…xyz**. Chooser present. No pinned Staff room / Moderators row.

![21.gifts inbox damus](images/messages-damus.png)

### Variant: sent-preview

Member. No chooser. Loaded list whose last text is the viewer's own send (**Bob**, `Hello team`). Preview **You: Hello team** as a compact filled chip on the right of the muted row, not muted body text.

![21.gifts inbox sent preview](images/messages-sent-preview.png)

### Variant: empty

Member. No threads. Copy **No private messages yet.** Chooser absent.

![21.gifts inbox empty](images/messages-empty.png)

### Variant: loading

Waiting on `GET /conversations`. Copy **Loading…** Chooser absent.

![21.gifts inbox loading](images/messages-loading.png)

### Variant: error

List fetch failed. Button **Try again**. Chooser absent.

![21.gifts inbox error](images/messages-error.png)

### Variant: thread

Open official thread. Heading **21.gifts** (a profile control when the api sent `accountId`), origin **Contact** under the heading, inbound **Hello team** as a full-width muted note card and a sent filled `app-btn` bubble on the right labelled **You**, composer visible: the photo icon row (**Take a photo** and ImagePlus attach), then the message and send on one row, then the **Amount** field (₿ | fiat, other unit under it) on the next row. Chooser absent.

![21.gifts inbox thread](images/messages-thread.png)

### Variant: thread-cannot-receive

Open thread with a member who cannot receive yet (`canReceive: false` on the conversation). The **Amount** field under the composer is disabled and the label **Can't receive yet** shows under it. Text messages still send.

![21.gifts inbox thread cannot receive](images/messages-thread-cannot-receive.png)

### Variant: thread-send-empty

Open thread. **Send** was pressed with an empty message, no photo, and no amount. **Enter a message** sits under the composer, linked with `aria-describedby` and `aria-invalid`. **Send** is disabled. The resting empty composer does not cover this.

![21.gifts inbox thread send empty](images/messages-thread-send-empty.png)

### Variant: thread-translate

Open thread with a German incoming message. **Translate** is visible under the body.

![21.gifts inbox thread translate](images/messages-thread-translate.png)

### Variant: thread-translate-loading

Same German incoming message after clicking **Translate** while the conversation translate POST hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts inbox thread translate loading](images/messages-thread-translate-loading.png)

### Variant: thread-translate-done

Same German incoming message after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts inbox thread translate done](images/messages-thread-translate-done.png)

### Variant: thread-translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts inbox thread translate hidden](images/messages-thread-translate-hidden.png)

### Variant: thread-translate-error

Same German incoming message after the conversation translate POST fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts inbox thread translate error](images/messages-thread-translate-error.png)

### Variant: sent-sats

Member list. One conversation (**Bob**), gift-only last preview **₿21** (empty lastText, lastFromMe, lastSats 21). Chooser absent.

![21.gifts inbox sent sats](images/messages-sent-sats.png)

### Variant: thread-gift

Open official thread. fromMe gift-only bubble **send ₿21**. Composer still visible: the photo icon row (**Take a photo** and ImagePlus attach) above the message row, **Amount** on the row under the message. Chooser absent.

![21.gifts inbox thread gift](images/messages-thread-gift.png)

### Variant: thread-text-sats

Open thread. Inbound **Hi** with amount **₿21** under the body. Composer visible: the photo icon row (**Take a photo** and ImagePlus attach) above the message row, **Amount** on the row under the message.

![21.gifts inbox thread text sats](images/messages-thread-text-sats.png)

### Variant: thread-pay-sheet

Open thread, Amount **21** submitted. The pay sheet slides up over the dimmed thread: **Send to 21.gifts** with Close (`X`) at its right, **₿21** large with **$0.02** under it (the default fiat from the current spot rate), then the in-app wallet pay slot; this build has no wallet configured, so it says **Your 21.gifts wallet is not available here, so this cannot be paid.** Close dismisses the sheet and stays on this thread. It is not the top-left back arrow. The composer amount row stays on the page with **21**, disabled behind the sheet. Composer behind the sheet includes the camera and ImagePlus attach. Captured at desktop and mobile (same variant, four combos): no invoice QR on any device and no waiting line.

![21.gifts inbox thread pay sheet](images/messages-thread-pay-sheet.png)

### Variant: thread-wallet-pay-preparing

Pinned fixture (`?visual=wallet-pay-preparing`, Playwright builds only, invoice with a `sparkInvoice`). The inbox pay sheet (**Send to 21.gifts**, **₿21**, **$0.02**) shows the in-app wallet slot, with no invoice QR: a spinner and **Checking your wallet…**.

![21.gifts inbox thread wallet pay preparing](images/messages-thread-wallet-pay-preparing.png)

### Variant: thread-wallet-pay-confirm

Pinned fixture (`?visual=wallet-pay-confirm`, Playwright builds only, invoice with a `sparkInvoice`). The inbox pay sheet (**Send to 21.gifts**, **₿21**, **$0.02**) shows the in-app wallet slot, with no invoice QR: the full-width **Send ₿21 · $0.02**, and no fee row for the quoted fee of ₿0.

![21.gifts inbox thread wallet pay confirm](images/messages-thread-wallet-pay-confirm.png)

### Variant: thread-wallet-pay-paying

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only, invoice with a `sparkInvoice`). The inbox pay sheet (**Send to 21.gifts**, **₿21**, **$0.02**) shows the in-app wallet slot, with no invoice QR: a spinner and **Paying from your wallet…**, with no waiting line.

![21.gifts inbox thread wallet pay paying](images/messages-thread-wallet-pay-paying.png)

### Variant: thread-wallet-pay-insufficient

Pinned fixture (`?visual=wallet-pay-insufficient`, Playwright builds only, invoice with a `sparkInvoice`). The inbox pay sheet (**Send to 21.gifts**, **₿21**, **$0.02**) shows the in-app wallet slot, with no invoice QR: the alert that the wallet lacks Bitcoin, then **Still missing:** with the amount plus the known fee minus the balance in ₿ and fiat (the pin shows the full amount), then the full-width secondary **Add Bitcoin**, which opens `/wallet` with Receive open. No address and no QR in the sheet.

![21.gifts inbox thread wallet pay insufficient](images/messages-thread-wallet-pay-insufficient.png)

### Variant: thread-wallet-pay-unconfirmed

Pinned fixture (`?visual=wallet-pay-unconfirmed`, Playwright builds only, invoice with a `sparkInvoice`). The inbox pay sheet (**Send to 21.gifts**, **₿21**, **$0.02**) shows the in-app wallet slot, with no invoice QR: the neutral not-confirmed-yet sentence.

![21.gifts inbox thread wallet pay unconfirmed](images/messages-thread-wallet-pay-unconfirmed.png)

### Variant: thread-pay-sheet-success

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only, invoice with a `sparkInvoice`), with the page clock held. Open thread, Amount **21** submitted, and the payment poll sees the new gift, so the inbox closed the payment, not the member: in place of the pay step the inbox pay sheet shows its success step, a green check, **Sent to 21.gifts** and **₿21** large with **$0.02** under it, with no button. Behind the dimmed thread the gift (**send ₿21**) has joined the thread, and the composer's **Amount** is empty and stays disabled while the success step shows. After 1.4 s the sheet slides away; a tap on the dimmed page or Escape lets it go at once.

![21.gifts inbox thread pay sheet success](images/messages-thread-pay-sheet-success.png)

### Variant: thread-wallet-required

Open thread, Amount **21** submitted, and the api answers the invoice with 400 and `code` `wallet_required` because the member's own wallet is not set up. No pay sheet opens; under the composer the wallet-required alert link leads to `/wallet`.

![21.gifts inbox thread wallet required](images/messages-thread-wallet-required.png)

### Variant: thread-rate-loading

Open thread. The amount is **1.00** USD, and **Send** was pressed while the gift-day rate was still loading. The composer shows **The USD exchange rate is still loading.** **Send** is disabled. The quiet amount before that press does not cover this.

![21.gifts inbox thread rate loading](images/messages-thread-rate-loading.png)

### Variant: thread-rate-loading-too-many

Open thread. The amount is **1.00** USD, and **Send** was pressed while the gift-day rate was still loading. Eleven JPEGs are then chosen. The composer still shows **The USD exchange rate is still loading.** and **Send** stays disabled. A second alert says **You can add up to 10 photos.** Ten selected photos stay. An unsupported or oversized photo uses that same second alert and does not clear the loading sentence.

![21.gifts inbox thread rate loading too many](images/messages-thread-rate-loading-too-many.png)

### Variant: thread-quoted-note

Open Direct thread. Incoming bubble text includes a public forum note URL; the nested quoted-note card shows **A Quick Technical Note** and hides the raw `https://21.gifts/messages/<uuid>` URL.

![21.gifts inbox thread quoted note](images/messages-thread-quoted-note.png)

### Variant: thread-composer-photo

Open Direct thread. One JPEG selected in the composer; **Remove photo** visible; textarea empty. Amount field still visible.

![21.gifts inbox thread composer photo](images/messages-thread-composer-photo.png)

### Variant: thread-composer-photos

Open Direct thread. Two JPEGs selected in the composer; two **Selected photo** thumbs. Amount field still visible.

![21.gifts inbox thread composer photos](images/messages-thread-composer-photos.png)

### Variant: thread-photo

Open Direct thread. Incoming bubble is a still with no text. Image alt **Photo from Bob**. Composer with attach visible.

![21.gifts inbox thread photo](images/messages-thread-photo.png)

### Variant: thread-preparing-photo

Open Direct thread. JPEG attach in flight; **Send** disabled; no **Selected photo** yet. Amount field visible.

![21.gifts inbox thread preparing photo](images/messages-thread-preparing-photo.png)

### Variant: thread-error-unsupported

Open Direct thread. Attach a GIF → **Use a JPEG, PNG, or WebP photo**. No **Selected photo**.

![21.gifts inbox thread error unsupported](images/messages-thread-error-unsupported.png)

### Variant: thread-error-too-large

Open Direct thread. Encoded JPEG over 1 MB → **Keep photos under 1 MB**.

![21.gifts inbox thread error too large](images/messages-thread-error-too-large.png)

### Variant: thread-error-too-many

Open Direct thread. Eleven files → **You can add up to 10 photos**.

![21.gifts inbox thread error too many](images/messages-thread-error-too-many.png)

### Variant: thread-mention-suggest

Open thread. The message field contains `@` and the People list is open. Choosing a person does not notify them.

![21.gifts inbox thread mention suggestions](images/messages-thread-mention-suggest.png)

### Variant: thread-mention-inserted

Open thread. Choosing `@ada` from that list writes `@ada ` into the message field and closes the list.

![21.gifts inbox thread mention inserted](images/messages-thread-mention-inserted.png)

### Variant: thread-mention

Open thread. The incoming message **Hello @ada** stores a profile mark. **View profile** on that name opens the member. It does not notify them.

![21.gifts inbox thread mention](images/messages-thread-mention.png)

## Screen: /notifications

- **URL:** `/notifications` — signed-in notifications for living-room posts, replies, payments, moderator appointment, and moderator proposal. A heart row opens `/messages/{parentId}` and is marked read, the same as a zap. Same onboarding gate as `/welcome`. Public notes stay at `/messages/[id]`. JSON is `/forum/notifications` (Next.js forbids `route.ts` beside this page).
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` (the arrow returns to the previous in-app view, or `/welcome` when this tab has none; wordmark → `/welcome`), and Menu, inside the rounded sheet). Fill `AppShell` (`align="center"`). Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, and **Log out**. Heading **Notifications**, then (once the list has loaded) a segmented control **For you** | **Living room** (group name **Notification view**). **For you** is selected on load and lists rows the api marks `personal` (a mention of the member, a heart, a moderator appointment or proposal, a reply to or payment on the member's own note); **Living room** lists every other row (other members' posts, replies, and payments; a row without `personal` from an older api counts as Living room). Each option shows its own unread count as a chip when above zero, with the accessible name **For you, {count} unread** / **Living room, {count} unread**. The choice is not stored. The shown view is a list of posts, replies, payments, hearts, moderator appointment, and moderator proposal (actor `{name} posted` / `{name} replied` / `{name} sent bitcoin` / `{name} sent you a heart` / `{name} proposed a moderator`, or **You are a moderator** without `{name}`; post or reply text or **Photo** / **Photo reaction**; zap amount as stored; appointment or proposal with empty text has no body line; time), the view's empty copy **Nothing for you yet.** or **Nothing from the living room yet.**, **Loading…**, or **Try again** (loading and error show no view control). Inside the shown view, unread rows (`readAt` absent) are a section headed **Unread** above rows that already have `readAt`, headed **Already seen**. Each section keeps the fetched order, and a section with no rows is omitted. Unread rows are semibold; read rows muted. No composer. `IntroduceYourselfOverlay` never opens here; only `/welcome` shows it. Visiting this screen / mark-all-read treats notification unread as 0; the badge becomes remaining inbox unread plus remaining staff-room unread (0 or 1). Visiting this screen does not clear staff-room unread. Under the list, in every state, a small muted underlined link **Notification settings**.
- **Actions:** **For you** and **Living room** switch the shown view on the page; switching sends no request and marks nothing read. **Notification settings** opens the Notifications section of `/settings` (`/settings#notifications`) without a page load. Click a `moderator_proposal` row to open `/moderate/proposals` (does **not** mark that notification read). Click a `moderator_appointed` row to open `/welcome` (mark that notification read). Click a `forum_reply` or `forum_mention` row to open `/messages/{replyId}`, and a `forum_post`, `zap`, or `heart` row to open `/messages/{parentId}` (mark that notification read; ids are URI-encoded). The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Open **Menu** (see **Signed-in header**) for **Home**, **Balance** (`/wallet`), **Shops**, **Point of sale**, Profile, **Grants**, **Account security**, **Settings**, **Living room rules**, **Habit-Tracker**, **Trust Chain**, **Statistics**, **Notifications**, **Messages**, **Contact**, optional **Install app**, or **Log out**. Visiting this screen / mark-all-read treats notification unread as 0; the badge becomes remaining inbox unread plus remaining staff-room unread (0 or 1). Visiting this screen does not clear staff-room unread.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `NotificationsPage`, `NotificationsLoader`, `NotificationsScreen`, `SignedInChrome`, `OnboardingGate`, `fetchNotifications`, `fetchConversations`, `fetchModeratorGroup`, `markNotificationRead`, `markAllNotificationsRead`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`.

### Variant: default

Loaded list, **For you** selected: one unread reply to the member's own note (actor **Bob**, copy **Bob replied**). **For you** shows the chip **1** (accessible name **For you, 1 unread**); **Living room** shows **2** for two unread posts by other members that this view does not list.

![21.gifts notifications](images/notifications.png)

### Variant: empty

No notifications. **For you** is selected with copy **Nothing for you yet.** Neither option shows a count.

![21.gifts notifications empty](images/notifications-empty.png)

### Variant: empty-living-room

No notifications, after pressing **Living room**: **Living room** is selected with copy **Nothing from the living room yet.** and no list. Neither option shows a count.

![21.gifts notifications empty living room](images/notifications-empty-living-room.png)

### Variant: for-you-empty

Loaded list with only rows that are not personal, for example while the api does not send `personal` yet: **For you** is selected with copy **Nothing for you yet.** and no list; **Living room** shows the chip **2** (accessible name **Living room, 2 unread**).

![21.gifts notifications for you empty](images/notifications-for-you-empty.png)

### Variant: living-room

After pressing **Living room** on the default list: **Living room** is selected and lists the two unread posts by other members (**Olga posted**, **Otto posted**) under **Unread**. Bob's reply stays under **For you**, which keeps its chip **1**.

![21.gifts notifications living room](images/notifications-living-room.png)

### Variant: living-room-empty

After pressing **Living room** when every row is personal: **Living room** is selected with copy **Nothing from the living room yet.** and no list; **For you** keeps its unread chip.

![21.gifts notifications living room empty](images/notifications-living-room-empty.png)

### Variant: loading

Waiting on `GET /forum/notifications`. Copy **Loading…**

![21.gifts notifications loading](images/notifications-loading.png)

### Variant: error

List fetch failed. Button **Try again**. Copy **Could not load notifications. Please try again.**

![21.gifts notifications error](images/notifications-error.png)

### Variant: moderator-proposal

Unread `moderator_proposal` row under **For you** (actor **Bob**, copy **Bob proposed a moderator**; chip **1** on **For you**).

![21.gifts notifications moderator proposal](images/notifications-moderator-proposal.png)

## Screen: /statistics

- **URL:** `/statistics` — people-count and shop-activity charts for every visitor, signed-in or not. `OnboardingGate screen="welcome"` with `allowGuest`. A signed-out visitor is not sent to `/login`. Incomplete signed-in setup still is. HTML `/statistics` is the chart page, not a GET proxy (Next.js forbids `route.ts` beside this page). JSON is `GET /gifts/stats`. Not a second moderation hub. No daily funding goal on this page.
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` (the arrow returns to the previous in-app view, or `/welcome` when this tab has none; wordmark → `/welcome`), and **Log in** without a stored session, Menu with an open wallet, or neither while a session is held back, inside the rounded sheet). Fill `AppShell` (`align="center"`). Heading **Statistics**. Signed-out top-right is **Log in**, not Menu. Only an active session whose wallet is open shows Menu. A held-back stored session gets the login card in place of the page, with neither **Log in** nor Menu top right. Signed-out visitors and members see the **People paid** panel: yesterday's person count, the measurement paragraph, and the **People by UTC day** chart (lighter bar is today, no goal line). Both also see an **Active shops** panel under it: one explainer and the **Shops by UTC day** chart. The shop chart has no goal line and no link. The people panel is always open. No **Tap to close**. No Goal, percent, progress bar, or goal line. No Hidden notes, Open proposals, Moderators chat group, or Handbook controls. When `roleAtLeast(role, 'moderator')` and yesterday's person count is a number, a closed **Moderator functions** disclosure (`StaffFunctions`, catalog `staff.functions`) sits between the people chart and the shop panel; opening it shows **Show payout per person** (`moderate.payouts.link`) to `/moderate/payouts`. Basis, verified, and director never see **Moderator functions**. A signed-out visitor never sees **Moderator functions**. Menu row **Statistics** (`nav.statistics`, lucide `BarChart3`, `/statistics`) for a signed-in account, immediately after Trust Chain. Menu row **Moderation** stays staff-only immediately after Statistics.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Signed-out visitors open **Log in**. A session opens **Menu**. No note list on this page. The shop chart has no drill-down. Staff may open **Moderator functions** then **Show payout per person**.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `StatisticsPage`, `StatisticsScreen`, `PeopleCountChart`, `ShopActivityChart`, `StaffFunctions`, `SignedInChrome`, `OnboardingGate`, `fetchGiftStats`, `fetchShopActivity`.
- **Auth:** No bearer required to read the page. Fetch `GET /gifts/stats` and `GET /shops/activity` with or without a session. `OnboardingGate screen="welcome"` with `allowGuest`. Each request fails on its own. Closed **Moderator functions** only when `roleAtLeast(role, 'moderator')` and yesterday's count is a number.

### Variant: default

Staff (moderator) page with heading **Statistics**, the **People paid** panel always open (yesterday count, measurement paragraph, 30-UTC-day chart). Closed **Moderator functions** sits between the people chart and the shop chart; **Show payout per person** is not visible yet. The shop chart sits under that disclosure (**Shops by UTC day**). The people panel is not a toggle.

![21.gifts statistics](images/statistics.png)

### Variant: loading

Staff (moderator) page. Both panels show **Loading…** while their own request is in flight: the people panel (group **People paid**) for `GET /gifts/stats`, and the shop panel (group **Active shops**) for `GET /shops/activity`. One panel can finish while the other is still loading. **Moderator functions** is not shown.

![21.gifts statistics loading](images/statistics-loading.png)

### Variant: error

Staff (moderator) page. The people panel shows **Could not load payouts. Please try again.** and **Try again**. The shop panel under it still shows **Shops by UTC day**. The two panels fail independently. **Moderator functions** is not shown.

![21.gifts statistics error](images/statistics-error.png)

### Variant: member

A basis account sees both charts and both explainers. No **Moderator functions**. No **This page is for moderators.**

![21.gifts statistics member](images/statistics-member.png)

### Variant: signed-out

No session. Top-right is **Log in** instead of Menu. Both charts. No **Moderator functions**.

![21.gifts statistics signed out](images/statistics-signed-out.png)

### Variant: staff-open

A founder clicks **Moderator functions**, then **Show payout per person** is visible.

![21.gifts statistics staff open](images/statistics-staff-open.png)

### Variant: shop-error

Staff (moderator) page. The people chart stays up (**People by UTC day**). Closed **Moderator functions** sits between the people chart and the shop panel; **Show payout per person** is not visible yet. The shop panel under it shows **Could not load shop activity. Please try again.** and **Try again**.

![21.gifts statistics shop error](images/statistics-shop-error.png)

### Variant: both-error

Staff (moderator) page. The people panel shows **Could not load payouts. Please try again.** and the shop panel shows **Could not load shop activity. Please try again.** **Moderator functions** is not shown.

![21.gifts statistics both error](images/statistics-both-error.png)

## Screen: /moderate

- **URL:** `/moderate` — signed-in moderation hub for moderators. Same onboarding gate as `/welcome` (`OnboardingGate screen="welcome"`). HTML `/moderate` is the hub, not a GET proxy; this page does not fetch hidden notes, proposals, applications, or gift stats. The Open proposals count comes from `useUnreadCount` (`GET /trust/proposals`); the queue itself is `/moderate/proposals`. JSON for hidden notes lives under `/forum/messages/hidden`; JSON for open proposals lives under `/trust/proposals`; JSON for grant applications lives under `/funding/applications` (Next.js forbids `route.ts` beside this page).
- **What the user sees:** Chrome is the page-frame header (`ProfileChromeLeft` (the arrow returns to the previous in-app view, or `/welcome` when this tab has none; wordmark → `/welcome`), and Menu, inside the rounded sheet). Fill `AppShell` (`align="center"`). Heading **Moderation**. Staff (moderator) see a labeled **Goals** `ButtonLink` (`variant="secondary"` `size="lg"`) to `/grants/goals` (first tool), a labeled **Hidden notes** `ButtonLink` (`variant="secondary"` `size="lg"`) to `/moderate/hidden`, a labeled **Open proposals** `ButtonLink` (`variant="secondary"` `size="lg"`) to `/moderate/proposals` that shows a count when `proposalCount` > 0 (`moderate.proposals.unread`, accessible name like Open proposals, 1 unread), **Moderators chat group** `ButtonLink` → `/moderate/group`, **Handbook** `ButtonLink` → `/moderate/handbook`, **Show payout per person** `ButtonLink` → `/moderate/payouts`, and **Show activity per shop** `ButtonLink` → `/moderate/shops` (last tool). Hub **Moderators chat group** ButtonLink shows a count when staff-room unread (`moderationUnreadCount - proposalCount`) is greater than zero (`moderate.groupUnread`, accessible name like Moderators chat group, 1 unread); href stays `/moderate/group`. Non-staff signed-in visitors, including a director (a member of the closed Moderators group without any moderator permission), see the heading plus **This page is for moderators.** and no tools list. Menu row **Statistics** sits before Moderation. A director has no **Moderation** row; in that place the director's Menu has **Moderators chat group** (`moderate.groupLabel`, lucide `Users`) straight to `/moderate/group` (see `/welcome` variants `menu-director` and `menu-director-unread`). Menu row **Moderation** (`nav.moderate`, lucide `Shield`, `/moderate`) only when `roleAtLeast(role, 'moderator')`, after **Statistics**. Staff Menu row **Moderation** shows a count when staff-room unread plus open-proposal count is greater than zero (`nav.moderateUnread`, accessible name like Moderation, 1 unread); href stays `/moderate`. Menu has no Open proposals row.
- **Actions:** Open **Goals** to `/grants/goals`. Open **Hidden notes** to `/moderate/hidden`. Open **Open proposals** to `/moderate/proposals`. Moderators also open **Moderators chat group** to `/moderate/group`. Open **Handbook** to `/moderate/handbook`. Open **Show payout per person** to `/moderate/payouts`. Open **Show activity per shop** to `/moderate/shops`. The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Open **Menu**. No list fetch and no un-hide control on this page. Hub does not fetch proposals, applications, or gift stats itself (Open proposals count comes from `useUnreadCount`).
- **Calls:** `AppShell`, `ProfileChromeLeft`, `ModeratePage`, `ModerateScreen`, `SignedInChrome`, `OnboardingGate`, `useUnreadCount`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`. Hub tools only when `roleAtLeast(role, 'moderator')`; others see forbidden copy and do not fetch. This page does not call `GET /gifts/stats`.

### Variant: default

Staff (moderator) hub with heading **Moderation**, labeled **Goals** control → `/grants/goals`, labeled **Hidden notes** control → `/moderate/hidden`, labeled **Open proposals** control → `/moderate/proposals`, **Moderators chat group** control → `/moderate/group`, **Handbook** control → `/moderate/handbook`, **Show payout per person** → `/moderate/payouts`, and **Show activity per shop** → `/moderate/shops`. No goal widget.

![21.gifts moderation](images/moderate.png)

### Variant: group-unread

Staff hub with an unread Moderators chat group. **Moderators chat group** control shows **1** and accessible name **Moderators chat group, 1 unread** (`moderate.groupUnread`). Goals, Hidden notes, Open proposals, Handbook, Show payout per person, and Show activity per shop unchanged.

![21.gifts moderation group unread](images/moderate-group-unread.png)

### Variant: proposals-unread

Staff hub with one open proposal. **Open proposals** control shows **1** and accessible name **Open proposals, 1 unread** (`moderate.proposals.unread`). Goals, Hidden notes, Moderators chat group, Handbook, Show payout per person, and Show activity per shop unchanged.

![21.gifts moderation proposals unread](images/moderate-proposals-unread.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No tools list.

![21.gifts moderation forbidden](images/moderate-forbidden.png)

## Screen: /moderate/payouts

- **URL:** `/moderate/payouts` — signed-in staff table of daily-grant payouts per person. Same onboarding gate as `/moderate` (`OnboardingGate screen="welcome"`). HTML `/moderate/payouts` is the table, not a GET proxy. JSON is `GET /funding/payout-days`. Hub is `/moderate`.
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Payout per person**. Staff see the lead (seven UTC days, today on the right, moderator stipends excluded), a legend (**Not entitled**, **Entitled, not collected**, **Payout received**, **Welcome gift**), then a table: **Name** plus seven day columns, oldest on the left and today on the right (the last header also says **today**). Cells are color blocks: black not entitled, white entitled but not collected, green payout received, amber for a welcome gift alone, and a split green/amber cell when both were received. A name with an account id links to `/members/{id}`. Empty copy **Nobody was entitled in these seven days.** Loading… or error plus **Try again**. Non-staff see the heading plus **This page is for moderators.** and no table.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Open a member when the row has an account id. **Try again** after a load error. Open **Menu**.
- **Calls:** `PayoutsPage`, `FundingPayoutsScreen`, `fetchFundingPayoutDays`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`. The table fetches only when `roleAtLeast(role, 'moderator')`.

### Variant: default

Staff table with one person, Ada: amber for a welcome gift alone, white for entitled but not collected, a split green/amber cell when both were received, and black for the remaining days. Today is the rightmost column.

![21.gifts payout per person](images/moderate-payouts.png)

### Variant: empty

Staff page when nobody was entitled. Sentence **Nobody was entitled in these seven days.** No table.

![21.gifts payout per person empty](images/moderate-payouts-empty.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No table.

![21.gifts payout per person forbidden](images/moderate-payouts-forbidden.png)

### Variant: loading

Staff page while the table is loading. Copy **Loading…**.

![21.gifts payout per person loading](images/moderate-payouts-loading.png)

### Variant: error

Staff page when the load fails. Copy **Could not load the payout table. Please try again.** and button **Try again**.

![21.gifts payout per person error](images/moderate-payouts-error.png)

## Screen: /moderate/shops

- **URL:** `/moderate/shops` — signed-in staff table of POS activity per shop. Same onboarding gate as `/moderate` (`OnboardingGate screen="welcome"`). HTML `/moderate/shops` is the table, not a GET proxy. JSON is `GET /shops/activity/shops`. Hub is `/moderate`.
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Activity per shop**. Staff see the lead (POS charges by the till account of each shop over the window, shops without a charge marked inactive), then a table with **Shop**, **Till account**, **Active days**, and **Last charge**, one row per shop in the api order (never used first, then oldest last charge first). The shop name links to the shop page `/{npub}` when the shop has an npub. The till account is `@username`, or the account id when the account has no username. Active days read `N / 30` from `windowDays`; a shop with `0` active days shows that figure and **Inactive** in the danger color. The last charge day is a medium localized date in UTC, or **Never**. Empty copy **No shops yet.** Loading… or error plus **Try again**. Non-staff, and staff the api answers with 403, see the heading plus **This page is for moderators.** and no table.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Open a shop page when the row has an npub. **Try again** after a load error. Open **Menu**.
- **Calls:** `ShopActivityPage`, `ShopActivityShopsScreen`, `fetchShopActivityShops`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`. The table fetches only when `roleAtLeast(role, 'moderator')`.

### Variant: default

Staff table with three shops in the api order: Bakery (no npub, no username, never charged), Kiosk (last charge in July), both marked **Inactive** with `0 / 30`, then Corner Café with `12 / 30` and a last charge the day before today.

![21.gifts activity per shop](images/moderate-shops.png)

### Variant: empty

Staff page when there is no shop. Sentence **No shops yet.** No table.

![21.gifts activity per shop empty](images/moderate-shops-empty.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No table.

![21.gifts activity per shop forbidden](images/moderate-shops-forbidden.png)

### Variant: loading

Staff page while the table is loading. Copy **Loading…**.

![21.gifts activity per shop loading](images/moderate-shops-loading.png)

### Variant: error

Staff page when the load fails. Copy **Could not load shop activity. Please try again.** and button **Try again**.

![21.gifts activity per shop error](images/moderate-shops-error.png)

## Screen: /moderate/hidden

- **URL:** `/moderate/hidden` — signed-in hidden-notes list for moderators. Same onboarding gate as `/welcome` (`OnboardingGate screen="welcome"`). HTML `/moderate/hidden` is the hidden-notes page, not a GET proxy. JSON is `/forum/messages/hidden` (Next.js forbids `route.ts` beside this page).
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Hidden notes**. Staff (moderator) see the lead copy about a soft hide (the note and its untagged direct replies leave the living room; not a hard delete), then the hidden-note list newest-hidden first (author, a non-interactive **External** badge next to the name when the row has a `via` value, text with Languages **Translate** outside the name link, **Hidden by {name}** / **Unnamed**, created and hidden times), empty copy **No hidden notes.**, **Loading…**, or **Try again**. Non-staff signed-in visitors see the heading plus **This page is for moderators.** and no list. No un-hide control. No hidden photo/video fetch.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). The row stays the link to the note. When `accountId` is set, the name beside that link is the member button. External rows stay text. Tap the rest of the row to open `/messages/:id`. **Translate** (Languages icon) sits under the note text when it differs from the UI locale (staff permalink shows the note plus who hid it and when). Open **Menu**. Staff **Try again** on list error. No un-hide control on this page.

- **Calls:** `AppShell`, `ProfileChromeLeft`, `HiddenNotesPage`, `HiddenNotesScreen`, `SignedInChrome`, `OnboardingGate`, `listHiddenMessages`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`. List only when `roleAtLeast(role, 'moderator')`; others see forbidden copy and do not fetch.

### Variant: default

Staff (moderator) loaded list with at least one hidden note (author **Bob**, text **Hidden note**, **Hidden by Ada**).

![21.gifts hidden notes](images/moderate-hidden.png)

### Variant: translate

Staff `/moderate/hidden` with one German hidden note. **Translate** is visible under the body.

![21.gifts hidden notes translate](images/hidden-translate.png)

### Variant: translate-loading

Same German hidden note after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts hidden notes translate loading](images/hidden-translate-loading.png)

### Variant: translate-done

Same German hidden note after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts hidden notes translate done](images/hidden-translate-done.png)

### Variant: translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts hidden notes translate hidden](images/hidden-translate-hidden.png)

### Variant: translate-error

Same German hidden note after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts hidden notes translate error](images/hidden-translate-error.png)

### Variant: external

Staff (moderator) loaded list with one hidden note written without a 21.gifts account (author **Robin**, text **Hidden external note**, the non-interactive **External** badge next to the name, **Hidden by Ada**).

![21.gifts hidden notes external](images/moderate-hidden-external.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No list.

![21.gifts hidden notes forbidden](images/moderate-hidden-forbidden.png)

### Variant: empty

Staff (moderator) loaded list with zero hidden notes. Copy **No hidden notes.**

![21.gifts hidden notes empty](images/moderate-hidden-empty.png)

### Variant: loading

Staff (moderator) waiting on `GET /forum/messages/hidden`. Copy **Loading…**

![21.gifts hidden notes loading](images/moderate-hidden-loading.png)

### Variant: error

Staff (moderator) list fetch failed. Button **Try again**.

![21.gifts hidden notes error](images/moderate-hidden-error.png)

## Screen: /moderate/proposals

- **URL:** `/moderate/proposals` — signed-in staff confirm/reject queue. Same onboarding gate as `/moderate`. JSON is `/trust/proposals`. Hub is `/moderate`.
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Open proposals**. Staff rows: subject name (link `/members/{id}`), **Proposed by {name}**, time, **Reject** on every open row, **Confirm as moderator** only when not self-proposed, or **Waiting for another moderator to confirm.** plus **Reject** when self-proposed. Empty / Loading… / error+Try again. Failed confirm or reject: **Could not update this member. Please try again.** Non-staff: heading + forbidden copy, no list. Menu: **Moderation** only (no Open proposals row).
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Staff confirm, reject, or Try again. Busy disables Confirm and Reject. Open Menu.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `ProposalsPage`, `ProposalsScreen`, `SignedInChrome`, `OnboardingGate`, `fetchTrustProposals`, `postTrustConfirm`, `postTrustReject`.
- **Auth:** Bearer; list only when `roleAtLeast(role, 'moderator')`.

### Variant: default

Staff (moderator) loaded queue with at least one open proposal (subject **Rose**, **Proposed by Bob**, **Confirm as moderator**, **Reject**).

![21.gifts open proposals](images/moderate-proposals.png)

### Variant: sunday

Device-local Sunday. **Rose** stays. **Confirm as moderator** and **Reject** are gone. **Writing is paused on Sunday.**

![21.gifts open proposals sunday](images/moderate-proposals-sunday.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No list.

![21.gifts open proposals forbidden](images/moderate-proposals-forbidden.png)

### Variant: empty

Staff (moderator) loaded list with zero open proposals. Copy **No open proposals.**

![21.gifts open proposals empty](images/moderate-proposals-empty.png)

### Variant: loading

Staff (moderator) waiting on `GET /trust/proposals`. Copy **Loading…**

![21.gifts open proposals loading](images/moderate-proposals-loading.png)

### Variant: error

Staff (moderator) list fetch failed. Copy **Could not load open proposals. Please try again.** Button **Try again**.

![21.gifts open proposals error](images/moderate-proposals-error.png)

### Variant: waiting-confirm

Staff (moderator) row they proposed themselves. Copy **Waiting for another moderator to confirm.** No Confirm button. **Reject** visible.

![21.gifts open proposals waiting confirm](images/moderate-proposals-waiting-confirm.png)

### Variant: confirm-error

Staff (moderator) Confirm as moderator failed. Copy **Could not update this member. Please try again.**

![21.gifts open proposals confirm error](images/moderate-proposals-confirm-error.png)

### Variant: reject-error

Staff (moderator) Reject failed. Copy **Could not update this member. Please try again.** Confirm still visible (someone else proposed).

![21.gifts open proposals reject error](images/moderate-proposals-reject-error.png)

### Variant: reject-error-self

Staff (moderator) Reject failed on a row they proposed themselves. Copy **Waiting for another moderator to confirm.** and **Could not update this member. Please try again.** No Confirm button. **Reject** visible.

![21.gifts open proposals reject error self](images/moderate-proposals-reject-error-self.png)

### Variant: confirming

Staff (moderator) Confirm as moderator POST in flight. Confirm and Reject disabled; spinner on Confirm; proposal row still visible.

![21.gifts open proposals confirming](images/moderate-proposals-confirming.png)

### Variant: rejecting

Staff (moderator) Reject POST in flight. Confirm and Reject disabled; spinner on Reject; proposal row still visible.

![21.gifts open proposals rejecting](images/moderate-proposals-rejecting.png)

### Variant: rejecting-self

Staff (moderator) Reject POST in flight on a row they proposed themselves. Copy **Waiting for another moderator to confirm.** No Confirm button. Reject disabled with spinner; proposal row still visible.

![21.gifts open proposals rejecting self](images/moderate-proposals-rejecting-self.png)

## Screen: /moderate/applications

- **Purpose:** Permanent redirect to `/grants/applications`. This path renders no queue UI.
- **Inputs:** None. The browser lands on `/grants/applications`.
- **Actions:** `redirect('/grants/applications')`.
- **Used by:** Old links to `/moderate/applications`.

### Variant: redirect

Opening `/moderate/applications` lands on the grants application queue.

![21.gifts open applications](images/moderate-applications.png)

## Screen: /moderate/applications/[accountId]

- **Purpose:** Permanent redirect to `/grants/applications/[accountId]`. This path renders no review UI.
- **Inputs:** `accountId` from the path. The browser lands on `/grants/applications/{accountId}`.
- **Actions:** `redirect` to that grants review path.
- **Used by:** Old links to `/moderate/applications/[accountId]`.

### Variant: redirect

Opening `/moderate/applications/[accountId]` lands on the grants review.

![21.gifts grant application](images/moderate-applications-accountId.png)

## Screen: /grants/applications

- **URL:** `/grants/applications` — signed-in staff grant-application queue. Same onboarding gate as `/moderate`. JSON is `/funding/applications`. Hub is `/grants`.
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Open applications**. Staff rows: applicant name (link `/grants/applications/{id}`), applied time. Empty / Loading… / error+Try again. Non-staff: heading + forbidden copy, no list. Menu includes **Grants**.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Open an applicant to `/grants/applications/{id}`. Staff **Try again** on list error. Open Menu.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `FundingApplicationsPage`, `FundingApplicationsScreen`, `SignedInChrome`, `OnboardingGate`, `fetchFundingApplications`.
- **Auth:** Bearer; list only for at least moderator.

### Variant: default

Staff (founder) loaded queue with at least one open application (subject **Rose**).

![21.gifts open applications](images/moderate-applications.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No list.

![21.gifts open applications forbidden](images/moderate-applications-forbidden.png)

### Variant: empty

Staff (founder) loaded list with zero open applications. Copy **No open applications.**

![21.gifts open applications empty](images/moderate-applications-empty.png)

### Variant: loading

Staff (founder) waiting on `GET /funding/applications`. Copy **Loading…**

![21.gifts open applications loading](images/moderate-applications-loading.png)

### Variant: error

Staff (founder) list fetch failed. Copy **Could not load open applications. Please try again.** Button **Try again**.

![21.gifts open applications error](images/moderate-applications-error.png)

## Screen: /grants/applications/[accountId]

- **URL:** `/grants/applications/[accountId]` — signed-in staff grant-application review. Same onboarding gate as `/moderate`. JSON is `/funding/applications/:accountId`.
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Grant application**. Staff see the applicant name, then two questions and the living-room posts (Languages **Translate** on the post text; the applicant name stays plain; each post keeps its own time). The first question asks whether the profile posts match the core principles and links to `/about`. **Yes** opens the truth question. **Yes** there admits. **No** on either question rejects, while the grant is open. There is no separate application time. Empty posts / Loading… / error+Try again. Failed decision: **Could not update this member. Please try again.** Non-staff: heading + forbidden copy, no fetch.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Staff **Yes** on the truth question posts admit; **No** posts reject. Either decision returns to `/grants/applications`: a step back when this page was opened from the queue (`returnToView`), otherwise a replace, so the queue does not lead back to the decided application. Try again. Open Menu.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `FundingApplicationDetailPage`, `FundingApplicationDetailScreen`, `SignedInChrome`, `OnboardingGate`, `fetchFundingApplication`, `postFundingAdmit`, `postFundingReject`.
- **Auth:** Bearer; review only for at least moderator.

### Variant: default

Staff (founder) loaded application for **Rose**. Question **Do their profile posts match the core principles of 21.gifts?** **Yes** / **No**. No application time under the name. The post keeps its own time.

![21.gifts grant application](images/moderate-applications-accountId.png)

### Variant: sunday

Device-local Sunday. The application stays readable. **Yes** and **No** are gone. **Writing is paused on Sunday.**

![21.gifts grant application sunday](images/grants-applications-accountId-sunday.png)

### Variant: truth

**Yes** on the principles question. Copy **Do these posts, to your knowledge, correspond to the truth?** The About link is gone. **Yes** admits. **No** rejects.

![21.gifts grant application truth](images/grants-applications-accountId-truth.png)

### Variant: translate

Staff `/grants/applications/:accountId` with a German reviewed post. **Translate** is visible under the body.

![21.gifts grant application translate](images/applications-detail-translate.png)

### Variant: translate-loading

Same German post after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts grant application translate loading](images/applications-detail-translate-loading.png)

### Variant: translate-done

Same German post after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts grant application translate done](images/applications-detail-translate-done.png)

### Variant: translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts grant application translate hidden](images/applications-detail-translate-hidden.png)

### Variant: translate-error

Same German post after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts grant application translate error](images/applications-detail-translate-error.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No fetch.

![21.gifts grant application forbidden](images/moderate-applications-accountId-forbidden.png)

### Variant: empty

Staff (founder) loaded application for **Rose** with zero living-room posts. Copy **No living-room posts.** The principles question and **Yes** / **No** are still visible.

![21.gifts grant application empty](images/moderate-applications-accountId-empty.png)

### Variant: loading

Staff (founder) waiting on `GET /funding/applications/:accountId`. Copy **Loading…**

![21.gifts grant application loading](images/moderate-applications-accountId-loading.png)

### Variant: error

Staff (founder) detail fetch failed. Copy **Could not load this application. Please try again.** Button **Try again**.

![21.gifts grant application error](images/moderate-applications-accountId-error.png)

### Variant: decide-failed

Staff (founder) Reject POST failed after **No**. Copy **Could not update this member. Please try again.**

![21.gifts grant application decide failed](images/moderate-applications-accountId-decide-failed.png)

### Variant: decide-full

Staff (founder) Admit after **Yes** and **Yes** when the api answers 409 **All grant places are taken**. Copy **All places of this round are taken. Nobody else can be admitted until the next round opens.** The member stays on the detail page; the grant is unchanged.

![21.gifts grant application decide full](images/moderate-applications-accountId-decide-full.png)

### Variant: deciding

Staff (founder) Reject POST in flight. **No** disabled with a spinner; application still visible.

![21.gifts grant application deciding](images/moderate-applications-accountId-deciding.png)

## Screen: /moderate/group

- **URL:** `/moderate/group` — signed-in closed moderator group thread. Same onboarding gate as `/welcome` (`OnboardingGate screen="welcome"`). HTML `/moderate/group` is the group page, not a GET proxy. JSON is `/conversations/moderator-group` (Next.js forbids `route.ts` beside this page).
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Moderators chat group**. Moderators group members (`isModeratorGroupMember`: at least director, so the director as well as every moderator) fetch the singleton group then the newest 20-message page and reuse `InboxScreen` (no origin filter; no in-card back). The loaded heading is the catalog label **Moderators chat group** (never the api row name); the composer has **Take a photo** (camera) and **Add a photo** (JPEG/PNG/WebP, up to 10) and no **Amount** field (no gifts). A pasted `https://21.gifts/messages/<uuid>` unfurls as a nested quoted-note card. The bubble remainder uses conversation translate; nested forum quotes stay forum notes. There is no conversation list. The loaded staff-room thread starts scrolled to the bottom (newest + composer) and stays there while the scroller is within 80px of the bottom, including when older pages prepend and when stills on the loaded page finish. Scrolling up unsticks; further prepends keep the same messages in view. A new newest message re-sticks. Older pages prepend near the oldest bubble. After a successful group+thread load, opening the room POSTs `/conversations/:id/read` (same as opening an inbox thread), bumps the badge epoch, and refreshes the home-screen badge with staff-room unread 0. Other signed-in visitors see heading **Moderators chat group** plus **This room is for moderators.** and do not fetch. Loading **Loading…**. Error **Try again**. Empty thread: composer visible, no messages. A thread message that another message's `giftFor` points at shows that gift attached under it as a compact `role="note"` line (name, ₿ amount, preferred-fiat suffix, time) instead of as its own bubble. Every sats amount in the thread (gift-only, text+sats, and the nested line) shows the same preferred-fiat suffix the forum already shows, (a stored string as-is; the spot rate when that field is null or missing). The open room shows new messages without a reload, about every 5 seconds while the tab is visible, and once when the tab becomes visible again. A hidden tab does not poll.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Open **Menu**. Group members (the director included) attach photos, send a reply (text and/or photos), and **Try again** on fetch error. A director reaches this room from the Menu row **Moderators chat group**; staff reach it from the **Moderation** hub. After a successful group+thread load, opening the room POSTs `/conversations/:id/read` (same as opening an inbox thread), bumps the badge epoch, and refreshes the home-screen badge with staff-room unread 0. Leave the room open so new messages appear without a reload.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `ModeratorGroupPage`, `ModeratorGroupScreen`, `InboxScreen`, `ForumQuotedBody`, `SignedInChrome`, `OnboardingGate`, `fetchModeratorGroup`, the newest 20-message page via `fetchConversation`, `fetchConversationMessagePhoto`, `fetchPublicMessage`, `postConversationMessage`, `prepareForumPhoto`, `markConversationRead`, `refreshUnreadAppBadge`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`. Thread only when `isModeratorGroupMember(role)` (at least director; the api answers `GET /conversations/moderator-group` for the same members); others see forbidden copy and do not fetch.
- **Defect:** New messages that show about every 5 seconds break the [hard rule on events](../../CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based). It is not the intended design.

### Variant: default

Moderator. Loaded group thread with message **Hello mods**. Composer visible. No origin filter.

![21.gifts moderator group](images/moderate-group.png)

### Variant: sunday

Device-local Sunday. The moderator thread is not loaded and the composer is gone. The sentence **The moderator chat is paused on Sunday.** stands in their place.

![21.gifts moderator group sunday](images/moderate-group-sunday.png)

### Variant: stipend

Moderator. Loaded group thread with **Rose Otero**'s message **Great work today, moderators!**
and the paid stipend as a footer line inside that bubble (not a separate bubble): **21.gifts**,
the ₿ amount plus preferred-fiat suffix, and the payment time. Composer visible.

![21.gifts moderator group stipend](images/moderate-group-stipend.png)

### Variant: forbidden

Signed-in visitor below director (verified or basis). Heading **Moderators chat group**. Copy **This room is for moderators.** No thread fetch.

![21.gifts moderator group forbidden](images/moderate-group-forbidden.png)

### Variant: empty

Moderator. Group exists, zero messages. Composer **Your message** visible.

![21.gifts moderator group empty](images/moderate-group-empty.png)

### Variant: send-empty

Moderator. Empty thread after **Send** with no message and no photo. **Enter a message** sits under the composer, linked with `aria-describedby` and `aria-invalid`. **Send** is disabled. The untouched empty thread does not cover this.

![21.gifts moderator group send empty](images/moderate-group-send-empty.png)

### Variant: loading

Moderator waiting on `GET /conversations/moderator-group`. Copy **Loading…**

![21.gifts moderator group loading](images/moderate-group-loading.png)

### Variant: error

Moderator fetch failed. Button **Try again**.

![21.gifts moderator group error](images/moderate-group-error.png)

### Variant: composer-photo

Moderator. Empty thread. One JPEG selected in the composer; **Remove photo** visible; textarea empty.

![21.gifts moderator group composer photo](images/moderate-group-composer-photo.png)

### Variant: composer-photos

Moderator. Empty thread. Two JPEGs selected in the composer; two **Selected photo** thumbs.

![21.gifts moderator group composer photos](images/moderate-group-composer-photos.png)

### Variant: quoted-note

Moderator. Loaded group thread whose body is a public forum note URL. Nested quoted-note card shows **A Quick Technical Note**; the raw URL is hidden.

![21.gifts moderator group quoted note](images/moderate-group-quoted-note.png)

### Variant: photo

Moderator. Loaded group thread with one attached still and no text. Image alt **Photo from Ada**.

![21.gifts moderator group photo](images/moderate-group-photo.png)

### Variant: preparing-photo

Moderator. Empty thread. JPEG attach in flight; **Send** disabled; no **Selected photo** yet.

![21.gifts moderator group preparing photo](images/moderate-group-preparing-photo.png)

### Variant: error-unsupported

Moderator. Empty thread. Attach a GIF → **Use a JPEG, PNG, or WebP photo**. No **Selected photo**.

![21.gifts moderator group error unsupported](images/moderate-group-error-unsupported.png)

### Variant: error-too-large

Moderator. Empty thread. Encoded JPEG over 1 MB → **Keep photos under 1 MB**.

![21.gifts moderator group error too large](images/moderate-group-error-too-large.png)

### Variant: error-too-many

Moderator. Empty thread. Eleven files → **You can add up to 10 photos**.

![21.gifts moderator group error too many](images/moderate-group-error-too-many.png)

### Variant: mention-suggest

Moderator. Loaded group thread. The message field contains `@` and the People list is open. Choosing a person does not notify them.

![21.gifts moderator group mention suggestions](images/moderate-group-mention-suggest.png)

### Variant: mention-inserted

Moderator. Choosing `@ada` from that list writes `@ada ` into the message field and closes the list.

![21.gifts moderator group mention inserted](images/moderate-group-mention-inserted.png)

### Variant: mention

Moderator. The incoming message **Hello @ada** stores a profile mark. **View profile** on that name opens the member. It does not notify them.

![21.gifts moderator group mention](images/moderate-group-mention.png)

### Variant: translate

Moderator. One incoming German message. **Translate** is visible. The German text stays.

![21.gifts moderator group translate](images/moderate-group-translate.png)

### Variant: translate-loading

Moderator. **Translate** was pressed and the request has not returned. The button is busy.

![21.gifts moderator group translate loading](images/moderate-group-translate-loading.png)

### Variant: translate-done

Moderator. The message shows the English translation and **Show original**.

![21.gifts moderator group translate done](images/moderate-group-translate-done.png)

### Variant: translate-hidden

Moderator. **Show original** was pressed. The German text is back, with **Show translation**.

![21.gifts moderator group translate hidden](images/moderate-group-translate-hidden.png)

### Variant: translate-error

Moderator. Translation failed. The alert says the note could not be translated, and **Translate** is still there.

![21.gifts moderator group translate error](images/moderate-group-translate-error.png)

## Screen: /moderate/handbook

- **URL:** `/moderate/handbook` — signed-in staff handbook of how 21.gifts works. Same onboarding gate as `/welcome` (`OnboardingGate screen="welcome"`). HTML `/moderate/handbook` is the handbook page, not a GET proxy. Hub is `/moderate`.
- **What the user sees:** Fill `AppShell` (`align="center"`) with one top-left arrow (`ProfileChromeLeft`) that returns to the previous in-app view in this tab, or `/welcome` when this tab has none, plus wordmark → `/welcome`. The wordmark is not that control. One **Menu** sits top-right. No in-card back. Heading **Handbook**. Staff (moderator) see TOC **Chapters** and three chapters **21.gifts login** (`#login`), **Verified** (`#verified`), and **Official funding program** (`#funding`). Each chapter heading is a permalink with a copy-link control (`handbook.copyLink`). Non-staff signed-in visitors see the heading plus **This page is for moderators.** and no chapters. No fetch.
- **Actions:** The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control (wordmark → `/welcome`). Open a chapter permalink (`#login`, `#verified`, `#funding`) or copy its absolute URL. Open **Menu**. No fetch.
- **Calls:** `AppShell`, `ProfileChromeLeft`, `ModerateHandbookPage`, `ModerateHandbookScreen`, `SignedInChrome`, `OnboardingGate`, `HandbookCopyLink`.
- **Auth:** Bearer session; `OnboardingGate screen="welcome"`. Chapters only when `roleAtLeast(role, 'moderator')`; others see forbidden copy.

### Variant: default

Staff (moderator) handbook with heading **Handbook**, TOC **Chapters**, and chapters **21.gifts login**, **Verified**, **Official funding program**, each with a copy-link control.

![21.gifts moderation handbook](images/moderate-handbook.png)

### Variant: forbidden

Signed-in basis account. Copy **This page is for moderators.** No chapters.

![21.gifts moderation handbook forbidden](images/moderate-handbook-forbidden.png)

## Screen: /messages/[id]

- **Purpose:** Public HTML thread by forum message UUID. Unsigned visitors see a read-only thread. A top-level note with a positive `goalSats` shows `ForumGoalBar` (orange through 100%, green overflow; not on replies). Signed-in (hydrated session and account): same per-note actions as `/welcome` (React on the root note, copy link on the root note and on every reply, Gift on a payable nested reply (disabled with **Can't receive yet**, opening no sheet, when that reply's author cannot receive yet), expand/replies + reply composer (a reaction to an author who cannot receive yet never invoices a gift: an empty one shows `forum.errorEmpty` and invoices nothing, one with text posts unpaid or pays only the 1 sat posting fee), staff delete, **Edit shop note** on a top-level shop note when the viewer is a moderator, author link when `accountId`). On the signed-in thread only, Heart (lucide Heart; `forum.heartAmount` “Send ₿21” with a loaded account, otherwise `forum.heart` “Send ₿1”) is icon-only in the card footer after Translate and before React or Gift; it pays the account's stored `heartSats` (default 1) and still counts **+1**. It shows on a note or reply that is not deleted, not the viewer's own, and whose author can receive (`payable`), including a signed-out card, and never on the external author profile; when the author cannot receive yet (`authorCanReceive: false`) the heart and its count show disabled with **Can't receive yet** before them; a read-only tap does nothing; a payable tap vibrates and shows the filled heart and **+1** at once, before any request, for 700 ms. An account at least moderator opening a soft-hidden note (root or highlighted reply) sees the note plus `forum.hiddenNotice` (who hid it and when) instead of `view.missing`; React/Gift/Delete/reply composer are omitted on that card. A reply to the viewer's own note is posted unpaid, with no **Amount** field and no Gift on their own reactions. A compose-fee reply invoices 1 sat to 21.gifts on the composer slot (`payHost: composer`, `payMessageId` = compose-target note) even though the top-level composer is hidden; extra gifts and Gift-open stay on the card (`payHost: card`). Still no `OnboardingGate`, no top-level composer, no envelope, no FiatPicker, no feed filters. Auto-expand when signed in. Fill `AppShell` (`align="center"`) via `PublicMessageChrome`. No auth gate to view; chrome depends on hydrated session. Unsigned (no session): `ProfileChromeLeft` with wordmark → `/` and one arrow to the previous in-app view, or `/welcome` when this tab has none, plus light LanguageSwitcher. Hydrated session: `ProfileChromeLeft` (the same arrow; wordmark → `/welcome`) + `SignedInChrome` (Menu with the account header, then **Home** and **Balance**). Amounts are `formatBitcoin` plus optional preferred-fiat `·` `formatFiatDisplay` of the amount stored when the payment was made (a stored string as-is; a null or missing field shows the current spot, and stays off the line only when that spot is not loaded). A posted goal bar uses the frozen snapshot when that string exists, and shows the current spot beside bitcoin when it does not (bitcoin alone only when that spot is not loaded). The unsent wizard preview uses that same spot. The pay sheet and an unpaid invoice preview still use the spot rate. Signed-in: **Translate** (Languages icon) sits in the footer icon row with react / copy. Unsigned `PublicThreadCard` stacks Translate under the body (no footer row). **Show original** / **Show translation** stay the same Languages icon, with no visible text. Offered when the note language differs from the UI locale. Every pay sheet on this screen (a gift, a paid reaction, or a paid reply) follows the same in-app wallet rule as the forum pay sheet on `/welcome`: it pays from the in-app wallet only (the `sparkInvoice`, otherwise the `pr`, which is also paid when the wallet refuses the Spark invoice); without a usable wallet it shows the unavailable or failed state, never an invoice QR or a link to another wallet app.
- **Inputs:** Dynamic route `id` (UUID). After hydrate: any session loads `GET /forum/messages/:id` (`fetchForumMessage`) and Bearer replies (a hidden note is still 404 for a non-moderator). No session uses `GET /public-messages/:id` and public replies. A `via === 'nostr'` name links to `/messages/[id]/author`; any other unsigned name stays text. A session shows the member link for a 21.gifts author (`accountId` wins over `via`) on the note, a reaction, a quote name (the rest of the quote still opens the note), and the same on hidden notes and the pin list. A signed-in name with no account and `via === 'nostr'` opens `/messages/[id]/author`. The public note video has its own fullscreen button, including a narrow portrait clip. If the opened note has `parentId`, a second GET loads that parent, then its replies. Opening a reply UUID shows the parent post and all live replies; opening a parent UUID shows that post and all live replies. Opening a hidden reply UUID as staff still shows the parent, live replies, AND the opened hidden reply (merged if Bearer replies omit it). Both URLs stay valid (no redirect). Signed-in also auto-expands via Bearer `GET /forum/messages/:id/replies`. Live notes use `forumPhotoSrc`; a deleted staff row still loads via `fetchMessagePhoto` as a blob. Invalid UUID → missing without a fetch. A replies 404 after a successful parent GET is an error, not empty. Server `generateMetadata` loads api `GET /messages/:id` (via `loadPublicMessageForOg`) and sets Open Graph / Twitter tags. Unsigned/non-staff hidden ids stay `view.missing`.
- **Actions:** Change language (unsigned), or open **Menu** (signed-in). The top-left arrow returns to the previous in-app view in this tab, or `/welcome` when this tab has none. One arrow. The wordmark is not that control. Unsigned **Log in** → `/login?next=<this note>` (`login.submit`, `loginHref`) below the thread; once signed in with a finished setup, the login returns to this note instead of `/welcome`. Signed-in visitors have no second back link below the thread, plus the per-note actions above (React on the root note, copy link on the root note and on every reply, Gift on a payable nested reply (disabled when its author cannot receive yet), expand/replies + reply composer (no gift invoice toward an author who cannot receive yet), staff delete, **Edit shop note** on a top-level shop note when the viewer is a moderator, author link when `accountId`). A compose-fee reply invoices 1 sat to 21.gifts on the composer slot (`payHost: composer`); extra gifts stay on the card (`payHost: card`). On fetch error, **Try again**. States reuse `view.missing` / `view.error`+retry / `forum.loading`.

- **Used by:** Route `/messages/[id]` (`PublicMessagePage`). Shared links copied from the forum board.
- **Calls:** `PublicMessagePage`, `PublicMessageChrome`, `PublicMessageLoader`, `PublicThreadCard`, `PublicMessageThread`, `forumPhotoSrc`, `ForumGoalBar`, `forumGoalPercent`, `ForumQuotedBody`, `NoteTranslate`, `LanguageSwitcher`, `WalletPay`, `useWalletPay`, the wallet payment primitive.

### Variant: default

Valid known UUID. Thread may be parent-only when replies are empty. Card with author name, timestamp, text (`Hello from Ada`), sats via `formatBitcoin` plus optional preferred-fiat `·` `formatFiatDisplay` of the amount stored when the payment was made (the current spot when that string is missing; that spot is not written onto the payment), optional photo or clip-aspect `<video>`. Auth CTA below the card.

![21.gifts public message](images/messages-id.png)

### Variant: mention-suggest

Signed in. The root note is expanded, the reaction field contains `@`, and the People list is open.

![21.gifts public message mention suggestions](images/messages-id-mention-suggest.png)

### Variant: mention-inserted

Choosing `@ada` from that open list writes `@ada ` into the reaction field and closes the list.

![21.gifts public message mention inserted](images/messages-id-mention-inserted.png)

### Variant: place

Unsigned permalink of Ada's note **Hello from Ada** with a place. The card shows a MapPin link **Happyland** to `/shops?pin=<id>#map`.

![21.gifts public message place](images/messages-id-place.png)

### Variant: place-coords

Unsigned permalink of the same note with no place label. The MapPin link reads **14.60000, 120.98000**.

![21.gifts public message place coordinates](images/messages-id-place-coords.png)

### Variant: goal-110

Unsigned permalink of a top-level Ada note with `sats: 23100` and `goalSats: 21000`. The ask is defined in bitcoin, so `ForumGoalBar` names **Ask ₿21'000 · $21.00** and the note amount is **₿23'100 · $23.10** (the viewer's USD from the current spot). Full orange track plus green overflow (10% of track width past the right edge), label **110%**. Auth CTA below the card. No composer Ask.

![21.gifts public message goal 110](images/messages-id-goal-110.png)

### Variant: goal-fiat

Unsigned permalink of an English note defined as **$1.50** with frozen **₿1'000** and label **0%**. No second dollar amount. The note matches the UI language, so the card does not offer Translate. The received amount is **₿0 · $0.00**. No composer Ask.

![21.gifts public message fiat goal](images/messages-id-goal-fiat.png)

### Variant: goal-credit

Unsigned permalink of a top-level Ada note with `sats: 10500`, `goalSats: 21000`, `goalRepayable: true`, and `goalTermDays: 30`. The ask is defined in bitcoin, so the note amount is **₿10'500 · $10.50** and the loan block under the text: a small muted **Loan request** label with the hand-and-coins icon and the ask **₿21'000 · $21.00** on the right, the orange bar at **50%**, and **₿10'500 · $10.50 of ₿21'000 · $21.00 lent**, with a **Loan** tag. Signed out there is no **Lend**. No composer Ask.

![21.gifts public message credit goal](images/messages-id-goal-credit.png)

### Variant: loan-tag-open

Same unsigned credit, after **Loan** is pressed. A line under the name says a loan is paid back.

![21.gifts public message loan tag open](images/messages-id-loan-tag-open.png)

### Variant: donation-tag-open

Same unsigned note as **goal-110**, after **Donation** is pressed. A line under the name says a donation is a gift and is not paid back.

![21.gifts public message donation tag open](images/messages-id-donation-tag-open.png)

### Variant: credit-ledger

Unsigned permalink of a filled credit. The loan block reads **Fully funded · being repaid** with a green bar at the paid-back share (**0%**: no share is paid yet); the note page takes that share from the ledger it already reads below. Under the block, **Given** lists Bea @bea at ₿20 and Cara @cara at ₿1. **Paid back** shows a chart from 1 Nov 2026 to 2 Nov 2026, bars for each day's amount and a line from the whole debt down to zero, and **Each share is one bitcoin payment to that person.** **First repayment day: November 1, 2026.** The day rows are not on this page. **Repayment list** links to /messages/<id>/repayment-list.

![21.gifts public message credit ledger](images/messages-id-credit-ledger.png)

### Variant: loan-repaid

Unsigned permalink of a filled credit whose two shares are both paid. The loan block shows a full green bar at **100%** and **Paid back** in green with a check. Below it, **Given** lists Bea @bea and **Paid back** shows the plan chart from 27 Sep 2026 to 28 Sep 2026; the day rows are on the repayment list, not on this page.

![21.gifts public message loan repaid](images/messages-id-loan-repaid.png)

### Variant: loan-lend

Signed-in permalink of Maria's loan that still collects (`sats: 10500` of `goalSats: 21000`, 30 days). The note page opens the card already, so pressing **Lend** in the loan block puts the focus in the reaction's amount field **Amount to lend**.

![21.gifts public message loan lend](images/messages-id-loan-lend.png)

### Variant: loan-lend-cannot-receive

Signed-in permalink of Maria's collecting loan with `authorCanReceive: false`. **Lend** in the loan block shows disabled and opens nothing, and the action row shows **Can't receive yet**.

![21.gifts public message loan lend cannot receive](images/messages-id-loan-lend-cannot-receive.png)

### Variant: loan-pay

Signed-in permalink of Maria's loan that still collects (`sats: 10500` of `goalSats: 21000`, 30 days), after **Lend**, **₿210** and `Count me in!` were posted. The pay sheet slides up over the dimmed permalink: **Lend to Maria**, **₿210** large with **$0.21** under it, and the full-width wallet button **Lend ₿210 · $0.21**. The muted note **You are lending to Maria. Once the loan is fully funded, you get it back in 30 daily payments.** stays at the top of the disabled reaction form behind the sheet.

![21.gifts public message loan pay](images/messages-id-loan-pay.png)

### Variant: loan-heart-closed

The signed-in permalink still has an open copy of Maria's loan, but the heart invoice answers `credit_closed`. The heart rolls back and the permalink shows the red line **This loan is no longer collecting and cannot receive more money.** under it.

![21.gifts public message closed loan heart refusal](images/messages-id-loan-heart-closed.png)

### Variant: loan-heart-refreshed-closed

After that refused heart, the permalink refreshes to Maria's authoritatively closed below-goal loan. The red **This loan is no longer collecting and cannot receive more money.** alert remains, while the heart and **Lend** controls have disappeared.

![21.gifts public message refreshed closed loan heart refusal](images/messages-id-loan-heart-refreshed-closed.png)

### Variant: loan-pay-closed

The same permalink after **Lend**, **₿210**, and `Count me in!` are submitted and the contribution invoice answers `credit_closed`. No pay sheet opens; the reaction amount form remains visible with the red line **This loan is no longer collecting and cannot receive more money.**

![21.gifts public message closed loan payment refusal](images/messages-id-loan-pay-closed.png)

### Variant: loan-initial-closed

The signed-in permalink loads Maria's below-goal loan with authoritative `goalClosedAt`, at **₿10'500 · $10.50 of ₿21'000 · $21.00**. The already-open note has no **Lend**, heart, amount entry, or pay sheet.

![21.gifts public message initially closed loan](images/messages-id-loan-initial-closed.png)

### Variant: loan-pay-full

Signed-in permalink of Maria's loan once it is full (`sats` equals `goalSats`): the loan block reads **Fully funded** and offers no **Lend**, and the open card's amount field keeps the label **Amount**. After **₿210** is posted, the pay sheet reads **Send to Maria**, **₿210** large with **$0.21** under it, and the full-width wallet button **Send ₿210 · $0.21**. Behind it, at the top of the disabled reaction form, the note says **This loan is already fully funded. What you send now is a gift to Maria.**

![21.gifts public message loan pay full](images/messages-id-loan-pay-full.png)

### Variant: loan-lent

Pinned fixture (`?visual=wallet-pay-paying`, Playwright builds only), with the page clock held. Signed-in permalink of Maria's loan (`sats: 10500` of `goalSats: 21000`) after **Lend**, **₿210** and `Count me in!` were posted; the payment poll then sees the loan's sats rise, so the payment flow closed the sheet, not the member. In place of the pay step the sheet over the dimmed permalink shows its success step, a green check, **Lent to Maria** and **₿210** large with **$0.21** under it, with no button. Behind it the loan block counts **₿10'710 · $10.71 of ₿21'000 · $21.00 lent**, and the reaction form, now empty, stays disabled while the success step shows. After 1.4 s the sheet slides away; a tap on the dimmed page or Escape lets it go at once.

![21.gifts public message loan lent](images/messages-id-loan-lent.png)

### Variant: photos

Unsigned permalink. Ada note with `photoCount` 2 and empty text. `ForumPhotoGallery` is a horizontal snap row (`data-scroll-x`, 88% peek) with a `1/2` chip and dots.

![21.gifts public message photos](images/messages-id-photos.png)

### Variant: note-video-paused

Unsigned permalink of Ada's note **A clip**. The picture is a video. The play button and the fullscreen button sit on that picture. The picture is centered.

![21.gifts public message note video paused](images/messages-id-note-video-paused.png)

### Variant: note-video-playing

Same public note after **Play**. The play button is gone. The fullscreen button stays on the picture.

![21.gifts public message note video playing](images/messages-id-note-video-playing.png)

### Variant: signed-in

Hydrated Ada session: one top-left arrow (previous in-app view, or `/welcome` when this tab has none) + wordmark → `/welcome`. The wordmark is not that control. **Menu** top-right (account header, then **Home** and **Balance**). Thread card **Hello from Ada**, React, copy link, and **Write a reaction** (auto-expanded). No heart, because this is the viewer's own note. Posts do not show Gift or an envelope.

![21.gifts public message signed in](images/messages-id-signed-in.png)

### Variant: pay-rate-loading

Signed-in thread. A payable reply has **Gift** open, the amount is **1.00** USD, and **Continue** was pressed while the gift-day rate was still loading. The sheet shows **The USD exchange rate is still loading.** **Continue** is disabled.

![21.gifts public message pay rate loading](images/messages-id-pay-rate-loading.png)

### Variant: reply-rate-loading

Signed-in thread. The reaction amount is **1.00** USD, and **Post** was pressed while the gift-day rate was still loading. The composer shows **The USD exchange rate is still loading.** **Post** is disabled.

![21.gifts public message reply rate loading](images/messages-id-reply-rate-loading.png)

### Variant: shop-edit

A moderator session on a top-level shop note **Cafe Luna**. The footer shows **Edit shop note**. The editor is closed.

![21.gifts public message shop edit](images/messages-id-shop-edit.png)

### Variant: shop-edit-open

The same moderator clicked **Edit shop note**. Step **1 / 5 · Photos** is open. **History** says there are no edits yet. The photo step dismisses with an icon-only Close (X). Its accessible name is Cancel. There is no visible Cancel word. The closed pencil does not cover this result.

![21.gifts public message shop edit open](images/messages-id-shop-edit-open.png)

### Variant: shop-edit-photos-unsupported

Step **1 / 5 · Photos** is open after an unsupported file was selected. The picker shows
**Use a JPEG, PNG, or WebP photo** and no new preview.

![21.gifts public message shop edit photos unsupported](images/messages-id-shop-edit-photos-unsupported.png)

### Variant: shop-edit-photos-too-large

Step **1 / 5 · Photos** is open after an oversized photo was selected. The picker shows
**Keep photos under 1 MB** and no new preview.

![21.gifts public message shop edit photos too large](images/messages-id-shop-edit-photos-too-large.png)

### Variant: shop-edit-photos-too-many

Step **1 / 5 · Photos** is open after 11 photos were selected. Ten previews remain and the picker
shows **You can add up to 10 photos**.

![21.gifts public message shop edit photos too many](images/messages-id-shop-edit-photos-too-many.png)

### Variant: shop-edit-photos-format-or-size

The moderator added a photo and pressed **Save changes**, but the photo API rejected its format or
size. The editor returned to step **1 / 5 · Photos** and shows
**Use a JPEG, PNG, or WebP photo under 1 MB.** on its own line, then **Remove or replace the marked files to continue.** The rejected photo has a red outline, and **Next** stays disabled.

![21.gifts public message shop edit photos format or size](images/messages-id-shop-edit-photos-format-or-size.png)

### Variant: shop-edit-place

The same moderator pressed **Next**. Step **2 / 5 · Place** is open. **History** still says there are no edits yet. The photo step's Close (X) is gone. The closed pencil does not cover this result.

![21.gifts public message shop edit place](images/messages-id-shop-edit-place.png)

### Variant: shop-edit-place-open

From step **2 / 5 · Place**, the moderator pressed **Edit place**. The **Shop place and address**
form sheet is open with the existing pin, shop name, and full address. Its inner body is the active
scroll surface; the header Close and pinned footer **Use this place** stay visible.

![21.gifts public message shop edit place open](images/messages-id-shop-edit-place-open.png)

### Variant: shop-edit-place-unavailable-open

The **Shop place and address** form is open from step **2 / 5 · Place** without an available map.
**The map is not available.** is visible where the map would be, and **Use this place** is
disabled.

![21.gifts public message shop edit place unavailable open](images/messages-id-shop-edit-place-unavailable-open.png)

### Variant: shop-edit-place-name-address

The place form is open with **Bahnhofstrasse Bakery** as **Shop name** and **Bahnhofstrasse 12,
8001 Zürich, Switzerland** as the address. The live field error
**The shop name must not contain the street or the postal code.** is visible and
**Use this place** is disabled.

![21.gifts public message shop edit place name address](images/messages-id-shop-edit-place-name-address.png)

### Variant: shop-edit-place-field-invalid

The place form is open with house number **abc**, postal code **80**, and city **1234**. The live
house-number, postal-code, and city errors are visible together, and **Use this place** is disabled.

![21.gifts public message shop edit place field invalid](images/messages-id-shop-edit-place-field-invalid.png)

### Variant: shop-edit-text

**Next** again. Step **3 / 5 · Text** is open. **History** still says there are no edits yet.

![21.gifts public message shop edit text](images/messages-id-shop-edit-text.png)

### Variant: shop-edit-text-error

Step **3 / 5 · Text** contains **Fresh bread every morning.** with a rejected control character.
The live error **The shop text must not contain control characters other than line breaks.** is
visible and **Next** is disabled.

![21.gifts public message shop edit text error](images/messages-id-shop-edit-text-error.png)

### Variant: shop-edit-text-not-longer

Step **3 / 5 · Text** has a complete place named **Kiki's Bakery and Coffee House Zurich** and
text **Fresh bread every morning.** The live error
**The shop text must be longer than the shop name.** is visible and **Next** is disabled.

![21.gifts public message shop edit text not longer](images/messages-id-shop-edit-text-not-longer.png)

### Variant: shop-edit-user

**Next** again. Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. **Type or pick the 21.gifts username to continue.** is under the field. **Next** is disabled. **History** still says there are no edits yet.

![21.gifts public message shop edit user](images/messages-id-shop-edit-user.png)

### Variant: shop-edit-user-suggest

Step **4 / 5 · 21.gifts user** is open. The username field shows **@**. The People list shows **@ada** Ada Lovelace and **@adam** Adam. **Next** is disabled. **History** still says there are no edits yet.

![21.gifts public message shop edit user suggest](images/messages-id-shop-edit-user-suggest.png)

### Variant: shop-edit-user-chosen

Step **4 / 5 · 21.gifts user** is open. Choosing **@ada** from the People list writes **@ada** into the username field and keeps the list on that prefix. **Next** is enabled. There is no alert. **History** still says there are no edits yet.

![21.gifts public message shop edit user chosen](images/messages-id-shop-edit-user-chosen.png)

### Variant: shop-edit-user-checking

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup is
still running, so **Checking that account…** is visible and **Next** is disabled. **History** still
says there are no edits yet.

![21.gifts public message shop edit user checking](images/messages-id-shop-edit-user-checking.png)

### Variant: shop-edit-user-missing

Step **4 / 5 · 21.gifts user** is open with **@missing** in the username field. The live lookup
returned no account. **No account with that username. Check the spelling of the 21.gifts
username.** is visible and **Next** is disabled. **History** still says there are no edits yet.

![21.gifts public message shop edit user missing](images/messages-id-shop-edit-user-missing.png)

### Variant: shop-edit-user-invalid

Step **4 / 5 · 21.gifts user** is open with **@_** in the username field. **Use 1–32 characters:
a-z, 0-9, hyphen, underscore, or dot, starting with a letter or digit.** is visible and **Next**
is disabled. **History** still says there are no edits yet.

![21.gifts public message shop edit user invalid](images/messages-id-shop-edit-user-invalid.png)

### Variant: shop-edit-summary

**Next** again. Step **5 / 5 · Summary** is open. The card lists Photos **None**, Place
**Happyland** with **Bahnhofstrasse 12, 8001 Zürich, Switzerland**, Text **Cafe Luna is open every
morning.**, and 21.gifts user **@ada**. **Save changes** is the button on the card. **History** still
says there are no edits yet.

![21.gifts public message shop edit summary](images/messages-id-shop-edit-summary.png)

### Variant: shop-edit-photo-busy

The same moderator chose a photo on step **1 / 5 · Photos**. The photo is still being prepared. **Take a photo**, **Add a photo or video**, Close (X), and **Next** are disabled until it is ready. The closed pencil does not cover this result.

![21.gifts public message shop edit photo busy](images/messages-id-shop-edit-photo-busy.png)

### Variant: shop-edit-photo-unsupported

The same moderator chose a file that is not a JPEG, PNG, or WebP on step **1 / 5 · Photos**. **Use a JPEG, PNG, or WebP photo** is shown. No photo was added. The closed pencil does not cover this result.

![21.gifts public message shop edit photo unsupported](images/messages-id-shop-edit-photo-unsupported.png)

### Variant: shop-edit-photo-too-large

The same moderator chose a photo over 1 MB on step **1 / 5 · Photos**. **Keep photos under 1 MB** is shown. No photo was added. The closed pencil does not cover this result.

![21.gifts public message shop edit photo too large](images/messages-id-shop-edit-photo-too-large.png)

### Variant: shop-edit-photo-too-many

The same moderator chose eleven photos on step **1 / 5 · Photos**. Ten were added. The eleventh was not. **You can add up to 10 photos** is shown. The closed pencil does not cover this result.

![21.gifts public message shop edit photo too many](images/messages-id-shop-edit-photo-too-many.png)

### Variant: shop-edit-save-rejected

The moderator changed **Shop text**, entered **luna** on step **4 / 5 · 21.gifts user**, and
pressed **Save changes**. The client lookup was inconclusive, then the API rejected the account
update. The editor returns to step **4 / 5 · 21.gifts user** and shows **No account with that
username. Check the spelling of the 21.gifts username.**

![21.gifts public message shop edit save rejected](images/messages-id-shop-edit-save-rejected.png)

### Variant: shop-edit-account-required

The moderator changed **Shop text**, entered **luna** on step **4 / 5 · 21.gifts user**, and
pressed **Save changes**. The API rejected the save because the shop note needs a shop account.
The editor returns to step **4 / 5 · 21.gifts user** with **@luna** in the field and shows
**Type or pick the 21.gifts username to continue.** **Next** is disabled.

![21.gifts public message shop edit account required](images/messages-id-shop-edit-account-required.png)

### Variant: shop-edit-saving

A moderator on the public top-level shop note Cafe Luna changed the text, and **Save changes** has not returned. The editor stays on **5 / 5 · Summary**. **Save changes** is disabled. **Saving this shop note.** is visible. There is no alert.

![21.gifts public message shop edit saving](images/messages-id-shop-edit-saving.png)

### Variant: shop-edit-photo-preparing

A moderator on the public top-level shop note Cafe Luna chose a photo that is still being prepared. The editor stays on **1 / 5 · Photos**. **Wait until this photo is ready.** is visible. **Next** and **Cancel** stay enabled. **Add a photo or video** is disabled. There is no alert.

![21.gifts public message shop edit photo preparing](images/messages-id-shop-edit-photo-preparing.png)

### Variant: shop-edit-photo-preparing-place

A moderator on the public top-level shop note Cafe Luna chose a photo that is still being prepared. **Next** moved the editor to **2 / 5 · Place**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts public message shop edit photo preparing place](images/messages-id-shop-edit-photo-preparing-place.png)

### Variant: shop-edit-photo-preparing-text

A moderator on the public top-level shop note Cafe Luna chose a photo that is still being prepared. **Next** moved the editor to **3 / 5 · Text**. **Wait until this photo is ready.** is visible. **Next** stays enabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts public message shop edit photo preparing text](images/messages-id-shop-edit-photo-preparing-text.png)

### Variant: shop-edit-photo-preparing-user

A moderator on the public top-level shop note Cafe Luna chose a photo that is still being prepared. **Next** moved the editor to **4 / 5 · 21.gifts user**. **Wait until this photo is ready.** is visible. The username field shows **@**. **Next** is disabled. The photo step's Close (X) is gone. The top-left arrow (**Back**) stays enabled. There is no alert.

![21.gifts public message shop edit photo preparing user](images/messages-id-shop-edit-photo-preparing-user.png)

### Variant: shop-edit-photo-preparing-summary

A moderator on the public top-level shop note Cafe Luna chose a photo that is still being prepared. **Next** moved the editor to **5 / 5 · Summary**. **Wait until this photo is ready.** is visible. The 21.gifts user is **@ada**. **Save changes** is disabled. There is no alert.

![21.gifts public message shop edit photo preparing summary](images/messages-id-shop-edit-photo-preparing-summary.png)

### Variant: shop-edit-history-loading

A moderator on the public top-level shop note Cafe Luna opened **Edit shop note**. The history request has not returned. **Loading the history.** is under **History**. There is no alert. The photo step stays open.

![21.gifts public message shop edit history loading](images/messages-id-shop-edit-history-loading.png)

### Variant: shop-edit-save-error

A moderator on the public top-level shop note Cafe Luna changed the text, and **Save changes** failed. The editor stays open. The alert **Could not save this shop note** is visible.

![21.gifts public message shop edit save error](images/messages-id-shop-edit-save-error.png)

### Variant: shop-edit-history-error

A moderator on the public top-level shop note Cafe Luna opened **Edit shop note**. The history request failed. The alert **Could not load the history** is visible. **Loading the history.** is not shown. The photo step stays open.

![21.gifts public message shop edit history error](images/messages-id-shop-edit-history-error.png)

### Variant: shop-edit-place-map-loading

A moderator on the public top-level shop note Cafe Luna opened **Shop place and address** from **2 / 5 · Place**. The map key has not returned. **Loading the map.** is where the map would be. **The map is not available.** is not shown.

![21.gifts public message shop edit place map loading](images/messages-id-shop-edit-place-map-loading.png)

### Variant: sunday

Device-local Sunday. **Hello from Ada** stays. **Write a reaction** is gone. **Writing is paused on Sunday.**

![21.gifts public message sunday](images/messages-id-sunday.png)

### Variant: hidden

Hydrated session with a role at least moderator on a soft-hidden note. Thread shows the original body plus **This note was hidden by {name} on {time}.** React, Gift, delete, and the reply composer are omitted.

![21.gifts public message hidden](images/messages-id-hidden.png)

### Variant: missing

Unknown or malformed id. Copy **This profile could not be found.**

![21.gifts public message missing](images/messages-id-missing.png)

### Variant: loading

Waiting on the public message fetch. Copy **Loading…**

![21.gifts public message loading](images/messages-id-loading.png)

### Variant: error

Public message fetch failed. Copy **Could not load this profile. Please try again.** and **Try again**.

![21.gifts public message error](images/messages-id-error.png)

### Variant: translate

Public German note. Body is the German fixture; **Translate** is visible.

![21.gifts public message translate](images/messages-id-translate.png)

### Variant: translate-loading

After clicking **Translate** while POST `/translate` hangs. The control is busy.

![21.gifts public message translate loading](images/messages-id-translate-loading.png)

### Variant: translate-done

After successful translation: **Show original**; the German original is not shown.

![21.gifts public message translate done](images/messages-id-translate-done.png)

### Variant: translate-hidden

After **Show original**: the Languages icon is named **Show translation** and has no visible text.

![21.gifts public message translate hidden](images/messages-id-translate-hidden.png)

### Variant: translate-error

After POST /translate 502: **Could not translate this note. Please try again.**

![21.gifts public message translate error](images/messages-id-translate-error.png)

### Variant: heart-needs-balance

Same signed-in public thread after opening `?visual=heart-needs-balance` (a ready wallet below the stored heart amount) and clicking Send ₿1. No press and no **+1**; nothing is sent. Copy **A Bitcoin balance is required for this.**

![21.gifts public message heart needs balance](images/messages-id-heart-needs-balance.png)

### Variant: heart-cannot-receive

Signed-in permalink of another member's note after opening `?visual=heart-cannot-receive` (Playwright builds only) and clicking Send ₿1. The api refused the heart because the author cannot receive (`cannot_receive`), so the tap is rolled back and the catalog line **The author's wallet cannot receive this Bitcoin payment** shows under the heart, in the place of the balance-required line.

![21.gifts public message heart cannot receive](images/messages-id-heart-cannot-receive.png)

### Variant: author-cannot-receive

Signed-in permalink of a note by a member who has no verified wallet yet (`authorCanReceive: false`). The action row shows **Can't receive yet** before the heart, the heart with its count is disabled, and the open card's reaction amount field is disabled (text still posts).

![21.gifts public message author cannot receive](images/messages-id-author-cannot-receive.png)

### Variant: heart-paid

Same signed-in public thread after opening `?visual=heart-paid` and clicking Send ₿1. The filled heart and **+1** that every tap shows are held for the shot.

![21.gifts public message heart paid](images/messages-id-heart-paid.png)

### Variant: thread

Parent Ada “Hello from Ada” plus gift reply Pater Severin (empty text, sats 3000) showing `formatBitcoin` (`₿3'000`). Opened on the parent UUID.

![21.gifts public message thread](images/messages-id-thread.png)

### Variant: external-reply

Unsigned permalink card (`PublicThreadCard`). Parent Ada “Hello from Ada” plus two replies from **Robin**, who has no 21.gifts account: a gift-only reply (`₿69`) and a text reply containing `https://example.com/hello`. Each name is a **View profile** control to `/messages/<id>/author`. This shot stays on the thread. **External** stays a non-interactive span next to the name (same slot as a role pill; not a button, no hint). The URL is visible as plain text — not a clickable link, no autolink, no quoted-note embed.

![21.gifts public message external reply](images/messages-id-external-reply.png)

### Variant: quoted-note

Public permalink of Riana Rosello's note. Cyrill's reply shows `just for information:` plus the same nested technical-note post (photo, caption, Founder, ₿43). Raw URL not visible.

![21.gifts public message quoted note](images/messages-id-quoted-note.png)

### Variant: reply

Same thread opened on the reply UUID. Parent + gift; permalink target ring (`data-permalink-target="true"`, `ring-1 ring-app-fg`) on the gift reply.

![21.gifts public message reply](images/messages-id-reply.png)

### Variant: reply-hearts

Unsigned public thread with replies expanded. The parent note shows **♡ 2**. **Hearts (2)** lists Grace, linked to `/members/acc_grace`, with her Moderator pill and **₿21**, then a deleted account with the translated placeholder and **₿1'000**. Each row shows its time; an empty hearts list renders no section.

![21.gifts public message reply hearts](images/messages-id-reply-hearts.png)

### Variant: reply-hearts-role

The same unsigned thread with Grace's **Moderator** pill in **Hearts (2)** pressed. The hint **This person helps keep the living room in order.** appears under her row. The deleted account below keeps its placeholder and **₿1'000**.

![21.gifts public message reply hearts role](images/messages-id-reply-hearts-role.png)

### Variant: reply-received

Unsigned permalink of Cyrill's reply **You got it right.** The parent **Hello from Ada** shows **₿21'000 · $18.14**. The reply shows **sent ₿21'000 · $18.14** and **received ₿100 · $0.09** on two lines under a left rule. Nothing on the page is **₿21'100**.

![21.gifts public message reply received](images/messages-id-reply-received.png)

## Screen: /messages/[id]/repayment-list

- **Purpose:** The repayment list for one credit note: who gave, the chart, and the plan. Partial rows use their remaining `dueSats` and stored `amount - paidAmount`; when positive `paidSats` have no usable `paidAmount`, the row, chart, split, and still-owed total fall back to the remaining bitcoin and current spot instead of showing the original fiat. A fully given plan of more than 7 dated days is grouped by calendar month and lists only the days that differ from that month's usual amount; the pictured 2-day state still lists each day. The day rows render only here. The note, the forum, and a profile show a link instead of those rows. Nothing renders until the public ledger loads. A failed read stays blank. Chrome is PublicMessageChrome. There is no second back control.
- **Inputs:** Dynamic route `id`. Loads `GET /messages/:id/repayment` through `getRepayment`. No session is required to view. Chrome follows the hydrated session.
- **Actions:** The top-left arrow is the existing ProfileChromeLeft control (previous in-app view, or `/welcome` when this tab has none). No other control. Names are text.
- **Used by:** Route `/messages/[id]/repayment-list` (`RepaymentListPage`). The **Repayment list** link on a collapsed `ForumGoalBar` and on `CreditLedger` summary.
- **Auth:** None required to view. Chrome depends on the hydrated session. No OnboardingGate.

### Variant: default

Unsigned. **Given** lists Bea @bea at ₿20 and Cara @cara at ₿1. **Paid back** shows the chart from 1 Nov 2026 to 2 Nov 2026, then **Each share is one bitcoin payment to that person.** **First repayment day: November 1, 2026.**, then 1 Nov 2026 with Bea's ₿10 **Due**, and 2 Nov 2026 with Bea's ₿10 and Cara's ₿1 **Scheduled**. This page has no **Repayment list** link.

![21.gifts repayment list](images/messages-id-repayment-list.png)

### Variant: signed-in

Same loaded list as the default, with the **Menu** control. **Given** lists Bea @bea at ₿20 and Cara @cara at ₿1. **Paid back** shows the chart from 1 Nov 2026 to 2 Nov 2026, then **Each share is one bitcoin payment to that person.** **First repayment day: November 1, 2026.**, then 1 Nov 2026 with Bea's ₿10 **Due**, and 2 Nov 2026 with Bea's ₿10 and Cara's ₿1 **Scheduled**. This page has no **Repayment list** link.

![21.gifts repayment list signed in](images/messages-id-repayment-list-signed-in.png)

### Variant: partial-btc

Unsigned manually closed BTC credit with one partly repaid due share. Bruno originally owed ₿500 and already received ₿100, so the day row, **Still owed**, split, and chart show the remaining **₿400** with current spot, never the original ₿500. The row remains **Due**.

![21.gifts repayment list partial bitcoin](images/messages-id-repayment-list-partial-btc.png)

### Variant: partial-fiat

Unsigned PHP credit with one partly repaid due share. The stored original is ₱12.50 and the stored paid amount is ₱2.50, so the day row, **Still owed**, split, and chart show the exact remaining **₱10.00**, never ₱12.50. The bitcoin remainder is ₿400 and the row remains **Due**.

![21.gifts repayment list partial fiat](images/messages-id-repayment-list-partial-fiat.png)

### Variant: partial-fiat-fallback

The same partial PHP credit without a usable stored `paidAmount`. Because ₿100 was already paid, the remaining row, **Still owed**, split, and chart fall back to **₿400 · $0.40** at the current spot. They do not show the original ₱12.50 as still owed.

![21.gifts repayment list partial fiat fallback](images/messages-id-repayment-list-partial-fiat-fallback.png)

### Variant: loading

Unsigned chrome only. The repayment request has not returned, so **Given**, the chart, and the day rows are absent. A failed read is this same blank screen: nothing is added and the layout does not change, so it is not a separate variant.

![21.gifts repayment list loading](images/messages-id-repayment-list-loading.png)

### Variant: empty

Unsigned. The ledger loaded with no givers and no repayment rows. **Given** shows **No one has given yet.** **Paid back** shows **Each share is one bitcoin payment to that person.** and **The days are fixed once the credit is fully given. Repayment starts the day after that, but never before November 16, 2026. Until then this is the plan for what has been given.** No chart and no day rows.

![21.gifts repayment list empty](images/messages-id-repayment-list-empty.png)

### Variant: overview

Unsigned. A fully given plan of eight dated days for one person. Bea @bea is shown at ₿81 · $0.08. **Paid back** shows **Each share is one bitcoin payment to that person.** and **First repayment day: November 1, 2026.** The chart runs from 1 Nov 2026 to 8 Nov 2026. **Still owed** is ₿81 · $0.08, then **Nov 1, 2026 – Nov 8, 2026** and **0 of 8 days paid.** **Next repayment** is Nov 1, 2026 with Bea's ₿10 · $0.01 **Scheduled**. **Each day** lists Bea @bea at ₿10 · $0.01 · 8 days · ₿81 · $0.08, then **Together** at that same daily amount over 8 days. **November 2026** says **8 days · Scheduled**, **7 days at ₿10 · $0.01 a day.**, and **Bea @bea ₿10 · $0.01.** The different day is Nov 8, 2026 with Bea's ₿11 · $0.01 **Scheduled**. The note reads **Nov 8, 2026: Bea @bea ₿11 · $0.01 ₿11 · $0.01. All other days are ₿10 · $0.01.** This page has no **Repayment list** link.

![21.gifts repayment list overview](images/messages-id-repayment-list-overview.png)

### Variant: waiting

Unsigned. The 2-day plan of the default state, where Bea @bea cannot receive yet. Her due line on Nov 1, 2026 shows ₿10 · $0.01 with the muted status **Waiting** instead of **Due**, and the muted line **Waiting for Bea @bea to set up their wallet** under her name. The two Nov 2, 2026 lines stay **Scheduled**.

![21.gifts repayment list waiting](images/messages-id-repayment-list-waiting.png)

### Variant: waiting-long

Unsigned. A fully given plan of ten dated days from Oct 29 to Nov 7, 2026 for Bea @bea, who cannot receive yet; the first four days are due and waiting. **Still owed** is ₿100 · $0.10, then **Oct 29, 2026 – Nov 7, 2026** and **0 of 10 days paid.** **Next repayment** is Oct 29, 2026 with Bea's ₿10 · $0.01, the muted line **Waiting for Bea @bea to set up their wallet**, and the muted status **Waiting**. **October 2026** says **3 days · Waiting**, because every share of that month waits, and under its usual split repeats **Waiting for Bea @bea to set up their wallet**. **November 2026** says **7 days** and **6 days at ₿10 · $0.01 a day.**; Nov 1, 2026, the waiting day of that month, is listed apart with Bea's ₿10 · $0.01, the same waiting line, and **Waiting**.

![21.gifts repayment list waiting long plan](images/messages-id-repayment-list-waiting-long.png)

## Screen: /messages/[id]/author

- **Purpose:** External author profile card for a forum note whose author has no 21.gifts account. Not a member page and not a dialog. Heading is `profile.title` (**Profile** / **Profil** / **Perfil** / **Profile**), not the person's name. Name section always: heading `name.heading`, truncated name, **External** span (not a button). Optional checked Nostr address (`forum.externalProfileNip05`) when published. Payment address (`forum.externalProfileLud16`) only when it differs ignoring case. Nostr key (`forum.externalProfileNpub`) with the centered secondary IconButton copy control when a profile has loaded; addresses and the key are `break-all`, the name truncates. No photo, pay, outbound link, location, chart, about, message, hint paragraph, or close control. Count buttons appear when both `postCount` and `replyCount` are numbers; the feed is read-only under the card (no pay, no composer, no react); a post opens `/messages/{id}`; a reply opens `/messages/{parentId}`; a shorter list shows `profile.activityLatest`; loading uses `forum.loading`; failure uses `forum.error` and `view.retry`. If either count is absent, no buttons. Loading and a null fetch show the title, the fallback name (or Unnamed), and the External span, and omit the address sections. Body is `ExternalAuthorProfile` inside `PublicMessageChrome`.
- **Shop activity:** The posts/reactions gate is unchanged: both `postCount` and `replyCount` must be numbers, and the preceding no-buttons statement applies to those two. Independently, `profile.shopCount` sits after reactions and renders only when optional `shopCount > 0`, so Shops can show alone; it loads the read-only external shops feed and opens a shop at `/messages/{id}` like a post.
- **Credit activity:** The posts/reactions gate is unchanged. Independently, `profile.creditCount` sits after shops and renders only when optional `creditCount > 0`, including when `shopCount` is 0 or post and reply counts are absent. It loads the read-only external credits feed and opens a credit note at `/messages/{id}` like a post. No composer and no shop-note edit.
- **Inputs:** Dynamic route `id` (forum message id, not validated as a UUID) and optional `name` query (`string` or first array entry, trimmed; blank becomes `''`). Profile from `GET /public-messages/:id/external-profile` (`fetchExternalAuthorProfile`). Posts from `GET /public-messages/:id/external-posts`, replies from `GET /public-messages/:id/external-replies`, shops from `GET /public-messages/:id/external-shops`, and credits from `GET /public-messages/:id/external-credits`, no Bearer.
- **Actions:** The top-left arrow is the existing `ProfileChromeLeft` control (previous in-app view, or `/welcome` when this tab has none). Unsigned chrome is wordmark href `/` plus `LanguageSwitcher`. Signed-in chrome is `ProfileChromeLeft` plus `SignedInChrome`. Copy the npub (icon-only **Copy** → **Copied**). Open and close the count buttons; those clicks GET `/public-messages/:id/external-posts`, `/public-messages/:id/external-replies`, `/public-messages/:id/external-shops`, or `/public-messages/:id/external-credits`. No pay, no outbound link, no close control.
- **Used by:** Route `/messages/[id]/author` (`ExternalAuthorPage`). `ForumBoard`, `QuotedForumNote`, and `PublicMessageLoader` name controls.
- **Auth:** None required to view; chrome depends on hydrated session. No `OnboardingGate`. Not a `/members` page.

### Variant: default

Signed-out loaded card. Heading **Profile**, name **Robin**, **External**, **Verified Nostr address** `robin@nostr.example`, **Payment address on their profile** `pay@ln.example`, **Nostr key** `npub1example`, icon-only **Copy**. No photo, pay, outbound link, hint paragraph, or close control. Closed buttons are **1 post** and **1 reaction**; the feed is closed.

![21.gifts external author profile](images/messages-id-author.png)

### Variant: signed-in

Same loaded card with the **Menu** control. Heading **Profile**, **Robin**, **External**, `robin@nostr.example`, `pay@ln.example`, `npub1example`, icon-only **Copy**. Closed buttons are **1 post** and **1 reaction**; the feed is closed.

![21.gifts external author profile signed in](images/messages-id-author-signed-in.png)

### Variant: loading

Title **Profile**, name **Robin**, **External**, and no address yet because the profile request has not returned.

![21.gifts external author profile loading](images/messages-id-author-loading.png)

### Variant: posts-open

Pressed **1 post** button with the note text `Robin wrote a note` under the card. The feed is read-only.

![21.gifts external author posts open](images/messages-id-author-posts-open.png)

### Variant: replies-open

Pressed **1 reaction** button with the note text `Robin wrote a reaction` under the card. The feed is read-only.

![21.gifts external author replies open](images/messages-id-author-replies-open.png)

### Variant: shops-open

Pressed **1 shop** button with the note text `Robin wrote a shop note` under the card. The feed is read-only.

![21.gifts external author shops open](images/messages-id-author-shops-open.png)

### Variant: credits-open

Pressed **1 credit** button with the note text `Robin wrote a credit note` under the card. The feed is read-only.

![21.gifts external author credits open](images/messages-id-author-credits-open.png)

### Variant: posts-loading

Pressed **1 post**. The feed under the card shows Loading…. No note text yet.

![21.gifts external author posts loading](images/messages-id-author-posts-loading.png)

### Variant: replies-loading

Pressed **1 reaction**. The feed under the card shows Loading…. No note text yet.

![21.gifts external author replies loading](images/messages-id-author-replies-loading.png)

### Variant: shops-loading

Pressed **1 shop**. The feed under the card shows Loading…. No note text yet.

![21.gifts external author shops loading](images/messages-id-author-shops-loading.png)

### Variant: credits-loading

Pressed **1 credit**. The feed under the card shows Loading…. No note text yet.

![21.gifts external author credits loading](images/messages-id-author-credits-loading.png)

### Variant: posts-error

Pressed **1 post**. The feed shows `Could not load messages. Please try again.` and **Try again**.

![21.gifts external author posts error](images/messages-id-author-posts-error.png)

### Variant: replies-error

Pressed **1 reaction**. The feed shows `Could not load messages. Please try again.` and **Try again**.

![21.gifts external author replies error](images/messages-id-author-replies-error.png)

### Variant: shops-error

Pressed **1 shop**. The feed shows `Could not load messages. Please try again.` and **Try again**.

![21.gifts external author shops error](images/messages-id-author-shops-error.png)

### Variant: credits-error

Pressed **1 credit**. The feed shows `Could not load messages. Please try again.` and **Try again**.

![21.gifts external author credits error](images/messages-id-author-credits-error.png)

### Variant: posts-truncated

Pressed **2 posts**. One note, `Robin wrote a note`, and the muted line `Showing the latest 1 of 2.`

![21.gifts external author posts truncated](images/messages-id-author-posts-truncated.png)

### Variant: replies-truncated

Pressed **2 reactions**. One note, `Robin wrote a reaction`, and the muted line `Showing the latest 1 of 2.`

![21.gifts external author replies truncated](images/messages-id-author-replies-truncated.png)

### Variant: shops-truncated

Pressed **2 shops**. One note, `Robin wrote a shop note`, and the muted line `Showing the latest 1 of 2.`

![21.gifts external author shops truncated](images/messages-id-author-shops-truncated.png)

### Variant: credits-truncated

Pressed **2 credits**. One note, `Robin wrote a credit note`, and the muted line `Showing the latest 1 of 2.`

![21.gifts external author credits truncated](images/messages-id-author-credits-truncated.png)

### Variant: copied

Pressed **Copy**. The icon is the check and the accessible name is **Copied**. The key is still `npub1example`.

![21.gifts external author profile copied](images/messages-id-author-copied.png)

### Variant: posts-empty

Pressed **0 posts**. The feed shows `No messages yet — be the first to write one.` The **0 reactions** button stays closed.

![21.gifts external author posts empty](images/messages-id-author-posts-empty.png)

### Variant: replies-empty

Pressed **0 reactions**. The feed shows `No messages yet — be the first to write one.` The **0 posts** button stays closed.

![21.gifts external author replies empty](images/messages-id-author-replies-empty.png)

### Variant: posts-external

Pressed **1 post**, then **External** on that note. The hint is `Wrote from another app, not from a 21.gifts account. Shown here because this person sent bitcoin to a post.`

![21.gifts external author posts external](images/messages-id-author-posts-external.png)

### Variant: replies-external

Pressed **1 reaction**, then **External** on that note. The same hint is open. **1 post** stays closed.

![21.gifts external author replies external](images/messages-id-author-replies-external.png)

### Variant: posts-translate

Pressed **1 post**. The note is German and **Translate** is visible.

![21.gifts external author posts translate](images/messages-id-author-posts-translate.png)

### Variant: posts-translate-loading

Pressed **Translate** while the request hangs. The control is busy.

![21.gifts external author posts translate loading](images/messages-id-author-posts-translate-loading.png)

### Variant: posts-translate-done

After a successful translation. The control is **Show original** and the German original is not shown.

![21.gifts external author posts translate done](images/messages-id-author-posts-translate-done.png)

### Variant: posts-translate-hidden

After **Show original**. The Languages icon is named **Show translation**.

![21.gifts external author posts translate hidden](images/messages-id-author-posts-translate-hidden.png)

### Variant: posts-translate-error

After a failed translation. The feed shows `Could not translate this note. Please try again.`

![21.gifts external author posts translate error](images/messages-id-author-posts-translate-error.png)

### Variant: replies-translate

Pressed **1 reaction**. The note is German and **Translate** is visible. **1 post** stays closed.

![21.gifts external author replies translate](images/messages-id-author-replies-translate.png)

### Variant: replies-translate-loading

Pressed **Translate** on that reaction while the request hangs. The control is busy.

![21.gifts external author replies translate loading](images/messages-id-author-replies-translate-loading.png)

### Variant: replies-translate-done

After a successful translation of that reaction. The control is **Show original**.

![21.gifts external author replies translate done](images/messages-id-author-replies-translate-done.png)

### Variant: replies-translate-hidden

After **Show original** on that reaction. The Languages icon is named **Show translation**.

![21.gifts external author replies translate hidden](images/messages-id-author-replies-translate-hidden.png)

### Variant: replies-translate-error

After a failed translation of that reaction. The feed shows `Could not translate this note. Please try again.`

![21.gifts external author replies translate error](images/messages-id-author-replies-translate-error.png)

## Screen: /fonds/[username]

- **URL:** `/fonds/<username>` — public Fond page (no auth gate), e.g. `/fonds/tondo-fond`.
- **What the user sees:** Unsigned public chrome like `/view/[viewKey]`: one top-left back arrow (previous in-app view, or `/welcome` when this tab has none) beside the home wordmark, and the light language switcher top-right. The card shows the Fond handle as its heading with the existing **Fond** role pill (`ForumRoleTag`; pressing it reveals the Fond hint). Under it, three KPI tiles in the `StatsDashboard` card style: **Received** (`receivedSats`), **Paid out** (`paidOutSats`) with **Fees** (`feesSats`) as a secondary line, and **Balance** (`balanceSats`) with **as of <time>** from `balanceSyncedAt` (`formatForumTime`); a null balance shows an em dash and **not reported yet**. Under the tiles: the deposit block (`FondDeposit`), headed **Top up this Fond**: for a signed-in member whose wallet is ready (not the Fond account itself) first the full-width primary **Send from your wallet** (`SendFromWalletButton`), then an **Instant payment** | **On-chain deposit** selector (the wallet's names for Lightning and on-chain; **Instant payment** pressed on every load), then for Instant payment the Fond's `username@21.gifts` address, its Open CryptoPay QR, and the icon-only **Copy** (`WalletOwnAddress`), and for On-chain deposit a QR of `bitcoin:<address>` (no amount), the address in mono type broken across lines, the icon-only **Copy** of the bare address, and **On-chain deposits need confirmations on the Bitcoin network, usually 3, before they show in the balance.** The address is the summary's `onchainAddress`; while it is null or not a plausible mainnet address the block is Instant payment alone, without the selector. Then **3 grant payouts paid (3.00 USD)** from `payoutsPaid` and the stored `payoutsPaidUsd`. Below that, **Payments** lists completed Fond payments newest first: each row has **Received** / **Sent**, a signed ₿ amount, its date/time, and the counterparty, in the row presentation of the wallet history. Rows carry no fee. A paid grant payout with `storedFiat` also shows that stored USD amount exactly as stored (`"1"` → **$1**, `"2.5"` → **$2.5**, `"3.00"` → **$3.00**); every other payment shows the current spot in the visitor's currency beside ₿, and ₿ alone only while there is no spot. A direct member transfer (`category = member`) links the member's name, or `@username` when the name is empty, to `/members/<accountId>`; every other category shows **Private**. **Show more** appends the next cursor page, and an empty list shows **No payments yet.** A new payment appears at its place in the loaded list by itself, and so do the new totals. Each time the page is opened or connects again, **Checking for new payments…** stands above the rows until the api has compared them with their source. Every KPI figure uses `formatBitcoin` with the visitor's preferred fiat under it from the current spot (`useFiatPreference` + `useFondSpotRate`, `formatFiatDisplay`), including the **Fees** line; the spot is read only, never stored. A new price appears by itself in the totals and the rows, over the same event connection as the payments. It is also read when the page opens, when it comes to the front again, with each event of the payments, and with **Show more** and **Try again**, never by a timer.
- **Inputs:** Dynamic route `username`. The same-origin proxy `GET /fonds/:username/summary` reads public api `GET /fond/summary` (including `onchainAddress`, null when absent); the proxy answers 404 when the api has no Fond or when the body's `username` is not this handle, and passes a 503 `{ error }` through. Client fetch: `fetchFondSummary`. The same-origin proxy `GET /fonds/:username/payments?before=<cursor>` first checks that the summary names this handle, then forwards the query to public api `GET /fond/payments`; client fetch: `fetchFondPayments`. New payments are announced over the event stream `GET /fonds/:username/payments/events` (`useFondPaymentEvents`), which passes public api `GET /fond/payments/events` on; every loaded page and the summary are then read again. A payment row with `storedFiat` shows `storedFiat.amount` unchanged via `formatStoredFiat`; a row without one shows the spot from `GET /fx/spot`.
- **Actions:** The top-left arrow returns to the previous in-app view, or `/welcome` when this tab has none. Change language. Press the **Fond** pill for its hint. Switch the deposit block between **Instant payment** and **On-chain deposit**, and copy the shown address. A signed-in member with a ready wallet presses **Send from your wallet** to open `/wallet?send=<username>`: the existing Send flow with the Fond's address already read (amount in `AmountEntry`, confirm, **Sent**). On a 503, **Try again** refetches. A 404 shows **This Fond could not be found.** On a payments failure, **Try again** retries the list or the next page. When the comparison failed, **Check again** starts another one; a broken event connection also comes back by itself. **Show more** fetches the next page and appends it. First-page and cursor requests are scoped to the current Fond handle; after the handle changes, an old response or error is ignored and the new handle can page normally. There is no second back control and no write action.
- **Used by:** Route `/fonds/[username]` (`FondPage` → `FondSummaryLoader`).

### Variant: default

`/fonds/tondo-fond` with the api's totals and a spot of $100'000 per bitcoin. The heading reads **tondo-fond** with the **Fond** pill; **Received** ₿210'000 ($210.00), **Paid out** ₿21'000 ($21.00) with **Fees** ₿210 ($0.21), **Balance** ₿189'000 ($189.00) with the synced time, then **Top up this Fond** with **Instant payment** pressed: **tondo-fond@21.gifts**, its QR, and the copy icon; and **3 grant payouts paid (3.00 USD)** below it. **Payments** shows newest first: a **Received** ₿21'000 ($21.00) **Private** row, a **Received** ₿10'000 ($10.00) row linked to Alice, and a **Sent** ₿5'000 row with the stored **$3.00**. The rows show no fee. **Show more** follows.

![21.gifts public Fond page](images/fonds-username.png)

### Variant: deposit-onchain

**On-chain deposit** is pressed in the deposit block. It shows **Scan the code or send to this Bitcoin address:**, the address `bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr` in mono type over several lines, the QR of `bitcoin:bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr`, the copy icon, and **On-chain deposits need confirmations on the Bitcoin network, usually 3, before they show in the balance.**

![21.gifts public Fond page on-chain deposit](images/fonds-deposit-onchain.png)

### Variant: deposit-lightning-only

The summary has no `onchainAddress` (the api has none registered yet, or does not send it). The deposit block shows **Top up this Fond** and the Fond's 21.gifts address with its QR and copy icon, without the **Instant payment** | **On-chain deposit** selector.

![21.gifts public Fond page Lightning deposit only](images/fonds-deposit-lightning-only.png)

### Variant: deposit-lightning-copied

With **Instant payment** pressed, the copy icon under the QR was pressed: `tondo-fond@21.gifts` is on the clipboard and the icon is a green check named **Copied** for two seconds.

![21.gifts public Fond page Lightning address copied](images/fonds-deposit-lightning-copied.png)

### Variant: deposit-onchain-copied

With **On-chain deposit** pressed, the copy icon under the QR was pressed: the bare address `bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr` is on the clipboard and the icon is a green check named **Copied** for two seconds.

![21.gifts public Fond page on-chain address copied](images/fonds-deposit-onchain-copied.png)

### Variant: deposit-send

A signed-in member whose wallet is ready opens `/fonds/tondo-fond`. Under **Top up this Fond** there is also the full-width primary **Send from your wallet**; below it, as before, the **Instant payment** | **On-chain deposit** selector, **tondo-fond@21.gifts**, its QR, and the copy icon. The button opens the wallet's Send flow with the Fond's address already read (`/wallet?send=tondo-fond`). Signed out, while the wallet is still opening, or signed in as the Fond itself, the block stays as in the default variant.

![21.gifts public Fond page with Send from your wallet](images/fonds-deposit-send.png)

### Variant: balance-null

The same page while the api has not synced a wallet balance (`balanceSats` and `balanceSyncedAt` null). The **Balance** tile shows an em dash and **not reported yet**; the other tiles keep their figures.

![21.gifts public Fond page with no reported balance](images/fonds-balance-null.png)

### Variant: payments-empty

The api returns an empty first payment page with `next: null`. The **Payments** section shows **No payments yet.** and no **Show more** button; the totals above stay visible.

![21.gifts public Fond page with no payments](images/fonds-payments-empty.png)

### Variant: payments-empty-cursor

The api returns an empty first payment page with `next: '<cursor>'`. The **Payments** section shows no empty sentence and the **Show more** button; the totals above stay visible.

![21.gifts public Fond page with an empty first page and a cursor](images/fonds-payments-empty-cursor.png)

### Variant: payments-empty-cursor-loading

The first payment page is empty and carries `next: '<cursor>'`; **Show more** was pressed and the request carrying `before` never answers. The **Payments** section shows no rows and no **No payments yet.** sentence; the **Show more** button stays in place and is disabled.

![21.gifts public Fond page while loading more payments from an empty first page](images/fonds-payments-empty-cursor-loading.png)

### Variant: payments-loading

The first payment page is still in flight while the summary and totals are already showing. The **Payments** section shows **Loading…** with no rows and no **Show more** button.

![21.gifts public Fond page while payments load](images/fonds-payments-loading.png)

### Variant: payments-error

The first payment page answers 503 `{ "error": "Fond payments are unavailable" }`, or a 200 body fails `fondPaymentListSchema` (a malformed `storedFiat`, or a `paidAt` that is not an ISO 8601 datetime with an offset). The **Payments** section shows **Could not load the Fond payments. Please try again.** and **Try again**; the totals above stay visible.

![21.gifts public Fond page with a payments error](images/fonds-payments-error.png)

### Variant: payments-checking

The list is loaded, and the event stream `GET /fonds/tondo-fond/payments/events` has not answered yet: the api still compares the payments with their source. **Checking for new payments…** stands above the three rows; the rows and **Show more** stay usable.

![21.gifts public Fond page while new payments are looked for](images/fonds-payments-checking.png)

### Variant: payments-check-failed

The event stream answers 503, the api could not compare the payments with their source, or the read after an event failed. **Could not check for new payments. The list may be out of date.** and **Check again** stand above the three rows, which stay visible.

![21.gifts public Fond page after a failed check for new payments](images/fonds-payments-check-failed.png)

### Variant: payments-load-more-expanded

**Show more** was pressed on `/fonds/tondo-fond`; the second fixture page is appended and its newest **Received** row appears under the first three. The cursor is now null, so the button is gone.

![21.gifts public Fond page after loading more payments](images/fonds-payments-load-more-expanded.png)

### Variant: payments-load-more-continues

**Show more** was pressed on `/fonds/tondo-fond`; the request carrying `before` appends one more **Received** row and returns another cursor. The appended row appears under the first three, and **Show more** stays enabled because another page follows.

![21.gifts public Fond page after loading more payments with another page](images/fonds-payments-load-more-continues.png)

### Variant: payments-load-more-loading

**Show more** was pressed on `/fonds/tondo-fond`; the request carrying `before` never answers. The three loaded rows stay visible; below them the **Show more** button stays in place and is disabled, and no separate in-flight text appears.

![21.gifts public Fond page while loading more payments](images/fonds-payments-load-more-loading.png)

### Variant: payments-load-more-error

**Show more** was pressed and the request carrying `before` answers 503. The three loaded rows stay visible; below them the **Payments** section shows **Could not load the Fond payments. Please try again.** and only **Try again** is shown.

![21.gifts public Fond page after a failed load more](images/fonds-payments-load-more-error.png)

### Variant: payments-empty-cursor-error

The first page returns no payment rows but does return a cursor. After **Show more** is pressed, the request carrying `before` answers 503; no rows are visible, and the **Payments** section shows **Could not load the Fond payments. Please try again.** with **Try again**.

![21.gifts public Fond page after a failed empty cursor page](images/fonds-payments-empty-cursor-error.png)

### Variant: error

The api answers 503. The card shows the alert **Could not load the Fond. Please try again.** and **Try again**.

![21.gifts public Fond page error](images/fonds-error.png)

### Variant: role-hint

The **Fond** pill is clicked on `/fonds/tondo-fond`; the hint **This account pays the daily gifts from the 21.gifts fund.** is visible under the handle.

![21.gifts fonds role hint](images/fonds-role-hint.png)

### Variant: missing

The api answers 404 and the page shows **This Fond could not be found.**

![21.gifts fonds missing](images/fonds-missing.png)

### Variant: loading

Waiting on the Fond summary fetch shows **Loading…**

![21.gifts fonds loading](images/fonds-loading.png)

## Screen: /view/[viewKey]

- **Purpose:** Public copy of the signed-in profile card (heading Profile, AccountActivityChart Given/Received with no FiatPicker (the preferred code is the Settings Display row when signed in, otherwise the cookie or the locale default); empty = `profile.chartEmpty` with no SVG / no ₿|fiat scale; a failed activity load is `profile.chartError`; populated ₿ | selected fiat; then `LoanBalanceChart` directly under the gift chart (Debt and Credit; the loan chart does not mount FiatPicker; empty or in-flight renders nothing for both signed-in and unsigned; a failed load is `profile.loanChartError`; the axis includes 0 and may fall below zero); About me inside the identity card — not a forum post; Languages **Translate** when `aboutMessageId` is set; with the photo when `aboutMeHasPhoto` — name + location + public `username@21.gifts` (`view.noGiftsAddress` when unset)). Copy-profile-link on the card writes the current view URL. Capability URL `/view/<64-hex>`; key/URL not shown as visible text. No `OnboardingGate` on this route. When the shown account has role `fond` and a username, one full-width primary **Fond overview** `ButtonLink` (`size="lg"`) sits directly under the name row and links to `/fonds/<username>`; every other role and a missing username show no link. When a username is set, a centered `QrCode` (label `profile.giftsQr`) under the address encodes `openCryptoPayQrValue` (`https://<domain>/pl/?lightning=` plus the uppercase LNURL of `https://<domain>/.well-known/lnurlp/<local>`), including on a smartphone. A missing username shows no QR. When `lightningAddressVerified` is false, **Can't receive yet** replaces the address and the QR. Otherwise a signed-in member with a ready wallet who is not this person gets **Send from your wallet** (`SendFromWalletButton`) directly under the address, which opens the wallet's Send flow for it (`/wallet?send=<username>`); a signed-out visitor does not. A visitor sees no edit and no Message. Edits appear only when the signed-in account id matches. The card has no back, menu, or logout.
- **Inputs:** Dynamic route `viewKey` (must be 64 lowercase hex). Profile from same-origin `GET /view-key/:viewKey` (`fetchViewProfile`); Given, Received, outstanding debt, and outstanding credit from `GET /view-key/:viewKey/activity` (`fetchViewActivity`). Fetch even when the profile has no wallet yet; activity failure keeps the card and the gift chart shows `profile.chartError` while the loan chart shows `profile.loanChartError`. Identity still `GET /view-key/:viewKey`.
- **Actions:** The top-left arrow returns to the previous in-app view, or `/welcome` when this tab has none. Change language (`HomeWordmark` beside that arrow: `/` when unsigned, `/welcome` when a session is hydrated; light language switcher top-right). Copy the profile link on the card (`profile.copyLink` **Copy link to this profile** → the current view URL). On profile fetch error, **Try again**. Empty series shows `profile.chartEmpty` with no FiatPicker. A failed activity load is `profile.chartError` on the gift chart and `profile.loanChartError` on the loan chart. A filled gift or loan series can switch that chart's scale between ₿ and the selected fiat. When the card is ready and `hasPasskey` is false in a real browser: yellow banner under the card via `ViewProfileClaim` with **Action required, the account must be activated** and **Activate** — including when another 21.gifts account is already signed in. **Activate** clears that session (if any) then starts `register(viewKey)`. In Telegram or another in-app browser, the shared escape card (**Open this page in your browser**, **Open in browser**, **Copy link**) appears on mount instead of the banner. Hidden when the profile already has a passkey. After a successful claim → `/setup/rules`. The card has no back, menu, or logout. A visitor sees no edit and no Message. Name, location, and About me edit only when the signed-in account id matches; Message appears only for someone else's profile note. After **Log in instead** on an already-claimed profile, a spinner shows while that login runs, and a failed or unknown attempt keeps the claim alert and **Try again**, also over a held-back session. Once the login succeeds it opens the wallet: the shared login card (`WalletLoginCard`) stands in place until it is open, and stays with its no-PRF or error alert while that session is held back. Staff Trust Chain actions stay off while the card is still the public payload, including after a failed member refetch. They appear only after that refetch replaces the card.
- **Used by:** Route `/view/[viewKey]` (`ViewProfilePage`).

### Variant: default

Valid known key. Heading **Profile**, no FiatPicker; empty series shows `profile.chartEmpty` (**No gifts yet.**, no legend/SVG / no ₿|fiat scale; never **Loading…** on the chart) (a failed activity load is `profile.chartError` on the gift chart and `profile.loanChartError` on the loan chart; `LoanBalanceChart` sits directly under the gift chart, empty or in-flight renders nothing, and its axis includes zero and may fall below zero), About me inside the card when `aboutMe` is a string (not a forum post), icon-only **Copy link to this profile**, name, location, and 21.gifts address, yellow **Action required, the account must be activated** / **Activate** banner under the card when unclaimed (even if signed in), no visible view-key URL/text. The card has no back control; the page header has the one top-left arrow. This shot draws Debt and Credit under the gift chart: debt ₿100'000, ₿60'000, then ₿-20'000, and credit ₿20'000, ₿120'000, then ₿-30'000.

![21.gifts public view profile](images/view-viewKey.png)

### Variant: fond

Public view-key card whose profile has role `fond` and username `tondo-fond`. The **Fond** role pill sits beside the name, and one full-width primary **Fond overview** `ButtonLink` (size `lg`) sits directly under the name row, above location, gifts, and the QR. The link goes to `/fonds/tondo-fond`. The account has a passkey, so no claim banner follows the card. The same card is not shown for any other role, and a `fond` profile without a username has no link. The back control and the rest of the layout stay unchanged.

![21.gifts public view fond](images/view-fond.png)

### Variant: replies-open-hearts

A signed-in member opens the profile through its view key. The posts feed is open and **Second post from Ada.** shows **♡ 2**. **Show reactions** is pressed; under the reply, **Hearts (2)** lists Grace with her Moderator pill and **₿21**, then a deleted account with **₿1'000**, newest first with times.

![21.gifts public view replies open hearts](images/view-replies-open-hearts.png)

### Variant: replies-open-hearts-role

The same view-key profile and Hearts list with Grace's **Moderator** pill pressed. The hint **This person helps keep the living room in order.** appears under her heart row. The sats and times remain visible.

![21.gifts public view replies open hearts role](images/view-replies-open-hearts-role.png)

### Variant: repay-collecting

A signed-in member opens her own profile through its view key and presses **14 posts**. Her own credit is still collecting at **50%** (`accountId` matches the signed-in account, and `goalClosedAt` is absent). There is no **Lend** on her own note. **Pay early or end collecting** is a clear link to `/loans/repay`; **Repayment list** remains a link.

![21.gifts public view repay collecting](images/view-repay-collecting.png)

### Variant: repay-closed

The same own credit is manually closed at **50%** (`goalClosedAt` is present). There is no **Lend** and collecting has ended, so **Repay your loan** links to `/loans/repay`; **Repayment list** remains a link.

![21.gifts public view repay closed underfunded loan](images/view-repay-closed.png)

### Variant: cannot-receive

Public profile of a member who cannot receive yet (`lightningAddressVerified: false`). The gifts block shows the label **Can't receive yet** in place of the 21.gifts address and the Open CryptoPay QR.

![21.gifts public view cannot receive](images/view-cannot-receive.png)

### Variant: send-from-wallet

A signed-in member whose wallet is ready opens someone else's profile link, and that person can receive. The card is the same member card as on `/members/[accountId]`: directly under `carol@21.gifts` in the **21.gifts address** block, the full-width primary pill **Send from your wallet** (`SendFromWalletButton`) sits above the Open CryptoPay QR. It opens the wallet's Send flow for that address (`/wallet?send=carol`). A signed-out visitor sees no such button.

![21.gifts public view with Send from your wallet](images/view-send-from-wallet.png)

### Variant: about-filled

Valid known key with a filled About me (`aboutMe` is a real bio, not a name-copy). Same card as default plus the About me heading and body text. Copy-profile-link remains. A visitor sees no edit. The owner edits when the signed-in account id matches.

![21.gifts public view about filled](images/view-about-filled.png)

### Variant: translate

Public `/view/:viewKey` with a German About me and a non-empty `aboutMessageId`. **Translate** is visible under the About me body.

![21.gifts public view about translate](images/view-about-translate.png)

### Variant: translate-loading

Same German About me after clicking **Translate** while POST `/translate` hangs. The control is busy (`aria-busy`) with a spinner.

![21.gifts public view about translate loading](images/view-about-translate-loading.png)

### Variant: translate-done

Same German About me after a successful translation. Translated body plus **Show original**; the German original is not shown.

![21.gifts public view about translate done](images/view-about-translate-done.png)

### Variant: translate-hidden

After **Show original**: translated body hidden, the Languages icon is named **Show translation** and has no visible text.

![21.gifts public view about translate hidden](images/view-about-translate-hidden.png)

### Variant: translate-error

Same German About me after POST /translate fails. Alert **Could not translate this note. Please try again.** and the Translate control remains.

![21.gifts public view about translate error](images/view-about-translate-error.png)

### Variant: about-photo

Valid known key with About me text and photo (`aboutMe: 'I build on Bitcoin'`, `aboutMeHasPhoto: true`). Same card as default plus the About me heading, bio, and photo (`About me photo`, the whole picture, `object-contain`, `max-h-80`, not a cover crop). Copy-profile-link remains. A visitor sees no edit. The owner edits when the signed-in account id matches.

![21.gifts public view about photo](images/view-about-photo.png)

### Variant: images

Public share link whose profile id is set and both public pictures are stored. The wide image and the round profile photo sit above the heading. Neither is the About me photo. No add buttons. The claim banner stays under the card when `hasPasskey` is false. A visitor sees no edit.

![21.gifts public view profile images](images/view-images.png)

### Variant: photo-only

Same share link with only the round profile photo above the heading, centered. No wide image and no add button. A visitor sees no edit.

![21.gifts public view profile photo](images/view-photo-only.png)

### Variant: banner-only

Same share link with only the wide image above the heading. No round photo and no add button. A visitor sees no edit.

![21.gifts public view wide image](images/view-banner-only.png)

### Variant: missing

Unknown or malformed key. Copy **This profile could not be found.**

![21.gifts public view missing](images/view-missing.png)

### Variant: loading

Waiting on the profile fetch. Copy **Loading…**

![21.gifts public view loading](images/view-loading.png)

### Variant: error

Profile fetch failed. Copy **Could not load this profile. Please try again.** and **Try again**.

![21.gifts public view error](images/view-error.png)

### Variant: claimed

Valid known key whose profile already has a passkey (`hasPasskey: true`). Same read-only card as default, no yellow activation banner, no **Activate** button.

![21.gifts public view claimed](images/view-claimed.png)

### Variant: claim-prf-unsupported

Unclaimed profile after **Activate** on a phone or browser whose new passkey gives no PRF output. Under the card, the alert **This phone or browser cannot hold a 21.gifts wallet. Please use an up-to-date phone or browser that supports passkeys.** (`wallet.prfUnsupported`) instead of **Could not set up a passkey. Please try again.**, then **Try again**. The profile stays unclaimed. On iOS below 18 the old-iOS sentence takes precedence, so the phone pictures of this variant use an iPhone on iOS 18.

![21.gifts public view claim prf unsupported](images/view-claim-prf-unsupported.png)

### Variant: claim-closed

Unclaimed profile after **Activate** while operators closed new logins (`logins_closed`). Under the card, the clock and **21.gifts is updating. Please try again a little later.** (`login.closed`) replace the yellow banner, nothing to press. The profile stays unclaimed. The profile is not verified to receive (`lightningAddressVerified: false`), so **Can't receive yet** stands in place of the address and the QR.

![21.gifts public view claim closed](images/view-claim-closed.png)

### Variant: claim-outdated

Unclaimed profile after **Activate** from a tab that runs an older app build (`app_outdated`). Under the card, **A new version is ready** (`login.outdated`) and **Reload** (`login.reload`) replace the yellow banner. The profile is not verified to receive (`lightningAddressVerified: false`), so **Can't receive yet** stands in place of the address and the QR.

![21.gifts public view claim outdated](images/view-claim-outdated.png)

### Variant: in-app

Telegram or another in-app WebView detected on an unclaimed profile. Escape card under the profile (**Open this page in your browser**, **Open in browser**, **Copy link**); no yellow **Activate** banner.

![21.gifts public view in-app](images/view-in-app.png)

### Variant: banner-not-wide

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Choosing a square photo for the empty wide image opens the header cropper (Drag the photo to choose the wide image, Use this crop). Add a wide image is gone. Add a profile photo stays.

![21.gifts public view profile](images/view-banner-not-wide.png)

### Variant: banner-crop-saving

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Same header cropper while PUT /banners/me has not answered. Use this crop is disabled and shows a spinner. Add a profile photo is disabled and does not spin.

![21.gifts public view profile](images/view-banner-crop-saving.png)

### Variant: banner-crop-save-error

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. PUT /banners/me answers 500 after Use this crop. Alert Could not save. Please try again. The cropper stays open.

![21.gifts public view profile](images/view-banner-crop-save-error.png)

### Variant: banner-crop-too-large

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Use this crop encodes a JPEG over 1 MB. Alert Keep photos under 1 MB. The cropper stays open.

![21.gifts public view profile](images/view-banner-crop-too-large.png)

### Variant: picture-unsupported

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Choosing a file that is not a JPEG, PNG, or WebP for the profile photo. Alert Use a JPEG, PNG, or WebP photo. Both add buttons stay.

![21.gifts public view profile](images/view-picture-unsupported.png)

### Variant: picture-too-large

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Choosing a profile photo whose encoded JPEG is over 1 MB. Alert Keep photos under 1 MB. Both add buttons stay.

![21.gifts public view profile](images/view-picture-too-large.png)

### Variant: picture-save-error

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. PUT /pictures/me answers 500 after a JPEG is chosen. Alert Could not save. Please try again.

![21.gifts public view profile](images/view-picture-save-error.png)

### Variant: picture-saving

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Add a profile photo is disabled and shows a spinner while PUT /pictures/me has not answered.

![21.gifts public view profile](images/view-picture-saving.png)

### Variant: images-editing

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Stored portrait, wide image, and About me photo. Edit About me shows Remove profile photo, Remove wide image, Remove photo, and Add a photo. The header replace controls stay because the slots are stored.

![21.gifts public view profile](images/view-images-editing.png)

### Variant: about-editing

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Empty About me. Write your About me opens the textarea. The editor shows one Add a photo. The header keeps one Add a profile photo and one Add a wide image. Those empty adds are not repeated in the editor.

![21.gifts public view profile](images/view-about-editing.png)

### Variant: about-banner-crop

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. About me editor with the header wide-image cropper open (Drag the photo to choose the wide image). Add a profile photo stays. The editor does not add another wide-image control.

![21.gifts public view profile](images/view-about-banner-crop.png)

### Variant: about-banner-crop-saving

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. That header cropper while PUT /banners/me has not answered. Use this crop spins and is disabled. Save About me stays enabled and does not spin.

![21.gifts public view profile](images/view-about-banner-crop-saving.png)

### Variant: about-banner-crop-save-error

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. That header cropper after PUT /banners/me answers 500. Alert Could not save. Please try again. The cropper stays open.

![21.gifts public view profile](images/view-about-banner-crop-save-error.png)

### Variant: about-banner-crop-too-large

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. That header cropper after Use this crop encodes a JPEG over 1 MB. Alert Keep photos under 1 MB. The cropper stays open.

![21.gifts public view profile](images/view-about-banner-crop-too-large.png)

### Variant: about-save-error

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Empty About me editor after PUT /me/about answers 500. Alert Could not save. Please try again.

![21.gifts public view profile](images/view-about-save-error.png)

### Variant: name-editing

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. The name pencil opens the name field. The role and funding marks move under that field.

![21.gifts public view profile](images/view-name-editing.png)

### Variant: location-editing

Signed-in owner on /view/:viewKey, where the account id matches. Copy link writes this view URL. The claim banner can sit under the card. Edit location opens the location field. The resting "Not set" line is gone.

![21.gifts public view profile](images/view-location-editing.png)

### Variant: software-developer

Public card on /view/:viewKey for a member whose role is `software_developer`. Beside the name, a clickable **Software Developer** role pill. It is the one role pill; no second Verified pill appears. The claim banner can sit under the card. The pill shows the account's api role.

![21.gifts public view profile](images/view-software-developer.png)

### Variant: funding-program-open

Public card on /view/:viewKey. The funding-program icon is pressed and the participation sentence is visible. The claim banner can sit under the card.

![21.gifts public view profile](images/view-funding-program-open.png)

### Variant: role-open

Public card on /view/:viewKey. The Verified role pill is pressed and its sentence is visible. The claim banner can sit under the card.

![21.gifts public view profile](images/view-role-open.png)

## Screen: /handbook

- **URL:** `/handbook` — public app handbook hub (no auth gate). Header **Handbook** stays here.
- **What the user sees:** Localized heading **Handbook** and intro chrome, one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark in the marketing header (wordmark `/` when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow) and a language switcher, intro with a link to the api handbook on GitHub (`21gifts/api`), nav links to **Screens**, **Functions**, and **Endpoints**, plus a short lead for each part. Does not dump those three markdown files. After tapping the link icon on the Handbook heading, that button shows the check icon and `data-copied`.
- **Actions:** Change language, open a part, copy the hub heading URL, follow the api handbook link.
- **Calls:** `HandbookPage`, `HandbookIntro`, `HandbookCopyLink`, `LanguageSwitcher`.
- **Screenshots:** none. Documentation page, not a product screen.

## Screen: /handbook/screens

- **URL:** `/handbook/screens` — public screens handbook (no auth gate).
- **What the user sees:** Heading **Screens**, a three-level table of contents (chapter = first path segment, screen, variant), and nested compact cards (`HandbookFigure` via `HandbookImageViewer`) under global **Desktop** / **Mobile** and **Light** / **Dark** switches. Switches appear only when those baselines exist somewhere in the catalog. Each card has a ~220px preview, a written description of what the picture shows, a permalink label, and a copy-link. Clicking the preview opens the same PNG at full size in `HandbookLightbox` (close via X, backdrop, or Escape). The lightbox chevron shows the previous image (`handbook.previousImage`, “Previous screen”) and is not the page-back arrow. Topics that lack the selected combo are omitted. No topic picker. Marketing header has one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (`/` when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow).
- **Actions:** Jump via the contents nav, switch viewport/theme when available (applies to every card), open a preview at full size, step through every visible variant with Left/Right arrows or lightbox chevrons, copy a chapter/screen/card deep link, follow a hash deep link, return to the hub.
- **Calls:** `HandbookScreensPage`, `HandbookImageViewer`, `HandbookOutline`, `HandbookSectionHeading`, `HandbookFigure`, `HandbookLightbox`, `HandbookIntro`, `HandbookCopyLink`, `buildHandbookOutline`, `nextOutlineIndex`, `topicAnchor`, `parseScreenVariantDescriptions`, `screenVariantDescription`, `loadHandbookDocuments`.
- **Screenshots:** none. This page _shows_ product-screen goldens; it is not itself a golden.

## Screen: /handbook/functions

- **URL:** `/handbook/functions` — public functions handbook (no auth gate).
- **What the user sees:** Heading **Functions** and the functions markdown (`## Function: name`) only. No image switches. Marketing header has one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (`/` when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow).
- **Actions:** Read the markdown, return to the hub.
- **Calls:** `HandbookFunctionsPage`, `HandbookMarkdown`, `loadHandbookDocuments`.
- **Screenshots:** none.

## Screen: /handbook/endpoints

- **URL:** `/handbook/endpoints` — public endpoints handbook (no auth gate).
- **What the user sees:** Heading **Endpoints** and the endpoints markdown only. No image switches. Marketing header has one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (`/` when unsigned, `/welcome` when a session is hydrated; the wordmark is not that arrow).
- **Actions:** Read the markdown, return to the hub.
- **Calls:** `HandbookEndpointsPage`, `HandbookMarkdown`, `loadHandbookDocuments`.
- **Screenshots:** none.

## Screen: /404

- **URL:** any unknown path (App Router `not-found.tsx`). There is no `page.tsx` for `/404`; Playwright uses `page.goto('/404')` which hits this screen.
- **What the user sees:** Marketing chrome with one top-left arrow (previous in-app view, or `/welcome` when this tab has none) beside the wordmark (`/` when unsigned, `/welcome` when a session is hydrated) and a language switcher, heading **404**, **This page does not exist.** There is no second back button.
- **Actions:** Change language, go home, or use header/footer links.
- **Calls:** `NotFound`, `MarketingHeader`, `MarketingFooter`, `LanguageSwitcher`.

### Variant: default

The only state.

![21.gifts not found](images/not-found.png)
