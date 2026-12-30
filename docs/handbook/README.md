# 21.gifts app handbook

[docs/fiat-amounts.md](../fiat-amounts.md) is binding. A sentence below that tells a committed amount to use the current spot rate, a later daily close, or a round trip through sats describes code that breaks that rule. It is not permission to keep doing so. The typed or frozen figure wins.

The [hard rule on events](../../CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based) is binding: every event has to reach the user in under one second, event-based. The app does not meet this everywhere today. A sentence below that lets a payment, a status, a balance, a message or an approval reach a screen through a timer, a poll or a repeated read, or that refreshes without visible progress, describes code that breaks that rule. It is a defect to be repaired, not the intended design. The main ones carry a **Defect** line.

This handbook is **mandatory**. Every exported function, every UI screen, and
every HTTP endpoint in this repository must have a section here. CI
(`npm run handbook:check`) fails the PR if a heading is missing or the section
is a stub.

- Screens: `## Screen: /path`
- Screen variants: `### Variant: id` under each screenshot-gated screen (every
  distinct UI state). Handbook doc routes (`/handbook`, `/handbook/screens`,
  `/handbook/functions`, `/handbook/endpoints`) have `## Screen:` only.
- Functions: `## Function: name`
- Endpoints: `## Endpoint: METHOD /path`

Do not merge a PR that adds a screen, export, or endpoint without updating this
handbook in the same PR. Undeclared gaps are rejected, not discussed.

Every screenshot-gated screen **variant** needs Playwright Linux Chromium
baselines for each combo in `BASELINE_COMBOS` (desktop/mobile × light/dark),
named `${visual}-${combo.id}-linux.png`. Handbook doc routes are not gated.
Exported **functions** need a `## Function:` section and an e2e `Function:`
needle, not a screenshot of that markdown.
On `/handbook/screens`, variants sit in a three-level table of contents
(chapter, screen, variant) as small preview cards (~220px) with a written
description and a copyable deep link; clicking a preview opens the PNG at
full size. Markdown keeps `images/<file>.png` references; those bytes are
copied to `public/handbook-images/` by `npm run handbook:images` / `prebuild` /
`predev` from the desktop-light baseline. Do not commit PNGs under
`docs/handbook/images/`.
`npm run screenshot:check` fails the PR when a baseline is missing or an unexpected PNG is present.

See [screens.md](screens.md), [functions.md](functions.md), and
[endpoints.md](endpoints.md).
