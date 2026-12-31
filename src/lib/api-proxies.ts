import { proxyApiRequest } from '@/lib/api-proxy';

/**
 * Proxies POST /diagnostics to the 21.gifts api.
 *
 * @param request - Incoming App Router request (JSON body).
 * @returns The upstream response.
 */
export async function proxyDiagnosticsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/diagnostics');
}

/**
 * Proxies POST /auth/passkey/register/begin to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyRegisterBeginPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/register/begin');
}

/**
 * Proxies POST /auth/passkey/register/finish to the 21.gifts api.
 *
 * @param request - Incoming App Router request (JSON body).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyRegisterFinishPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/register/finish');
}

/**
 * Proxies POST /auth/passkey/authenticate/begin to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyAuthenticateBeginPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/authenticate/begin');
}

/**
 * Proxies POST /auth/passkey/authenticate/finish to the 21.gifts api.
 *
 * @param request - Incoming App Router request (JSON body).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyAuthenticateFinishPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/authenticate/finish');
}

/**
 * Proxies POST /auth/passkey/replace/begin to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyReplaceBeginPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/replace/begin');
}

/**
 * Proxies POST /auth/passkey/replace/finish to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyReplaceFinishPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/replace/finish');
}

/**
 * Proxies POST /auth/passkey/seed/begin to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeySeedBeginPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/seed/begin');
}

/**
 * Proxies POST /auth/passkey/seed/finish to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeySeedFinishPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/seed/finish');
}

/**
 * Proxies POST /auth/passkey/recovery/begin (social recovery) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (no session; JSON body with
 *   the old wallet's signed lookup).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyRecoveryBeginPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/recovery/begin');
}

/**
 * Proxies POST /auth/passkey/recovery/finish (social recovery) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (no session; JSON body signed
 *   by the old wallet).
 * @returns The upstream response.
 */
export async function proxyAuthPasskeyRecoveryFinishPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/auth/passkey/recovery/finish');
}

/**
 * Proxies GET /me to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me');
}

/**
 * Proxies GET /pos/charge to api `GET /pos`.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyPosGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/pos');
}

/**
 * Proxies POST /pos/charge to api `POST /pos`.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyPosPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/pos');
}

/**
 * Proxies DELETE /pos/charge to api `DELETE /pos`.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyPosDelete(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/pos');
}

/**
 * Proxies GET /me/activity to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeActivityGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/activity');
}

/**
 * Proxies GET /me/loans to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeLoansGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/loans');
}

/**
 * Proxies POST /me/name to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMeNamePost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/name');
}

/**
 * Proxies POST /me/username to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMeUsernamePost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/username');
}

/**
 * Proxies POST /me/location to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMeLocationPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/location');
}

/**
 * Proxies PUT /me/about to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ text }`).
 * @returns The upstream response.
 */
export async function proxyMeAboutPut(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/about');
}

/**
 * Proxies GET /me/about/photo to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response (raw image bytes).
 */
export async function proxyMeAboutPhotoGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/about/photo');
}

/**
 * Proxies GET /pictures/me to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response (raw image bytes).
 */
export async function proxyProfilePhotoGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/pictures/me');
}

/**
 * Proxies PUT /pictures/me to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ photo }`).
 * @returns The upstream response.
 */
export async function proxyProfilePhotoPut(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/pictures/me');
}

/**
 * Proxies GET /banners/me to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response (raw image bytes).
 */
export async function proxyWideBannerGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/banners/me');
}

/**
 * Proxies PUT /banners/me to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ photo }`).
 * @returns The upstream response.
 */
export async function proxyWideBannerPut(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/banners/me');
}

/** Account id accepted by the public picture and banner file routes. */
const PUBLIC_PROFILE_ID_RE = /^[0-9A-Za-z_-]{1,80}$/;

/** Extensions the api pairs with a stored JPEG, PNG, or WebP. */
const PUBLIC_PROFILE_EXTS = ['jpg', 'png', 'webp'] as const;

/**
 * Proxies a public profile photo or wide image.
 *
 * The api file is `/{slot}/{accountId}.{ext}` and the extension must match
 * the stored MIME. This tries JPEG, then PNG, then WebP, and returns the
 * first image. A missing slot is 404. An upstream status of 500 or more,
 * including 502 when the api is unreachable, is returned as-is. No bearer.
 *
 * @param request - Incoming App Router request.
 * @param slot - `pictures` for the round photo, `banners` for the wide image.
 * @param accountId - Account id from the URL. Anything else is 404.
 * @returns The image response, or 404 JSON when none of the three files match.
 */
export async function proxyPublicProfileSlotGet(
  request: Request,
  slot: 'pictures' | 'banners',
  accountId: string,
): Promise<Response> {
  if (!PUBLIC_PROFILE_ID_RE.test(accountId)) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }
  for (const ext of PUBLIC_PROFILE_EXTS) {
    const upstream = await proxyApiRequest(
      request,
      `/${slot}/${encodeURIComponent(accountId)}.${ext}`,
    );
    const type = upstream.headers.get('content-type') ?? '';
    if (upstream.status === 200 && type.startsWith('image/')) {
      return upstream;
    }
    if (upstream.status >= 500) {
      return upstream;
    }
    await upstream.body?.cancel();
  }
  return Response.json({ error: 'Not found' }, { status: 404 });
}

/**
 * Proxies POST /me/setup/skip to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ step }`).
 * @returns The upstream response.
 */
export async function proxyMeSetupSkipPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/setup/skip');
}

/**
 * Proxies POST /me/wallet-backup-seen to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeWalletBackupSeenPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/wallet-backup-seen');
}

/**
 * Proxies PUT /me/wallet to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ sparkPubkey }`).
 * @returns The upstream response.
 */
export async function proxyMeWalletPut(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/wallet');
}

/**
 * Proxies PUT /me/recovery-share (21.gifts' share of a social recovery) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ sparkPubkey, share }`).
 * @returns The upstream response.
 */
export async function proxyMeRecoverySharePut(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/recovery-share');
}

/**
 * Proxies GET /me/previous-wallets to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMePreviousWalletsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/previous-wallets');
}

/**
 * Proxies DELETE /me/previous-wallets/:sparkPubkey to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param sparkPubkey - Previous wallet identity public key from the path.
 * @returns The upstream response.
 */
export async function proxyMePreviousWalletDelete(
  request: Request,
  sparkPubkey: string,
): Promise<Response> {
  return proxyApiRequest(request, `/me/previous-wallets/${encodeURIComponent(sparkPubkey)}`);
}

/**
 * Proxies GET /me/held-shares (the caller's share boxes) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeHeldSharesGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/held-shares');
}

/**
 * Proxies PUT /me/held-shares/:id (create or replace one share box) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ ciphertext, ownerAccountId? }`).
 * @param id - Box id from the path.
 * @returns The upstream response.
 */
export async function proxyMeHeldSharePut(request: Request, id: string): Promise<Response> {
  return proxyApiRequest(request, `/me/held-shares/${encodeURIComponent(id)}`);
}

/**
 * Proxies PUT /me/held-shares/:id/owner (label one share box with its owner) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ ownerAccountId }`).
 * @param id - Box id from the path.
 * @returns The upstream response.
 */
export async function proxyMeHeldShareOwnerPut(request: Request, id: string): Promise<Response> {
  return proxyApiRequest(request, `/me/held-shares/${encodeURIComponent(id)}/owner`);
}

/**
 * Proxies DELETE /me/held-shares/:id (delete one share box) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param id - Box id from the path.
 * @returns The upstream response.
 */
export async function proxyMeHeldShareDelete(request: Request, id: string): Promise<Response> {
  return proxyApiRequest(request, `/me/held-shares/${encodeURIComponent(id)}`);
}

/**
 * Proxies GET /fond/payouts to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyFondPayoutsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/fond/payouts');
}

/**
 * Proxies POST /fond/payouts/:id/invoice to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param id - Payout row id from the path.
 * @returns The upstream response.
 */
export async function proxyFondPayoutInvoicePost(request: Request, id: string): Promise<Response> {
  return proxyApiRequest(request, `/fond/payouts/${encodeURIComponent(id)}/invoice`);
}

/**
 * Proxies PUT /fond/deposit-address to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ address }`).
 * @returns The upstream response.
 */
export async function proxyFondDepositAddressPut(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/fond/deposit-address');
}

/**
 * Proxies POST /me/wallet/report (wallet data report) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON
 *   `{ balanceSats, syncedAt, payments }`).
 * @returns The upstream response.
 */
export async function proxyMeWalletReportPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/wallet/report');
}

/**
 * Proxies POST /me/wallet/hearts (heart payment lookup) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ hashes }`).
 * @returns The upstream response.
 */
export async function proxyMeWalletHeartsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/wallet/hearts');
}

/**
 * Proxies the signed-in member's payment counterparty lookup to the api.
 *
 * @param request - Incoming request with session and payment identifiers.
 * @returns The upstream response.
 */
export async function proxyMeWalletCounterpartiesPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/wallet/counterparties');
}

/**
 * Proxies POST /me/events (interaction log batch) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ events }`).
 * @returns The upstream response.
 */
export async function proxyMeEventsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/events');
}

/**
 * Proxies POST /lnurlpay/:pubkey (wallet address registration) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (signed JSON body from the wallet).
 * @param pubkey - Wallet identity public key from the path.
 * @returns The upstream response.
 */
export async function proxyLnurlpayRegisterPost(
  request: Request,
  pubkey: string,
): Promise<Response> {
  return proxyApiRequest(request, `/lnurlpay/${encodeURIComponent(pubkey)}`);
}

/**
 * Proxies POST /lnurlpay/:pubkey/recover (wallet address lookup) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (signed JSON body from the wallet).
 * @param pubkey - Wallet identity public key from the path.
 * @returns The upstream response.
 */
export async function proxyLnurlpayRecoverPost(
  request: Request,
  pubkey: string,
): Promise<Response> {
  return proxyApiRequest(request, `/lnurlpay/${encodeURIComponent(pubkey)}/recover`);
}

/**
 * Proxies POST /lnurlpay/:pubkey/transfer (the new wallet claims an address
 * the old wallet authorized) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (JSON body signed by both wallets).
 * @param pubkey - New wallet identity public key from the path.
 * @returns The upstream response.
 */
export async function proxyLnurlpayTransferPost(
  request: Request,
  pubkey: string,
): Promise<Response> {
  return proxyApiRequest(request, `/lnurlpay/${encodeURIComponent(pubkey)}/transfer`);
}

/**
 * Proxies GET /lnurlpay/:pubkey/metadata (received-payment notes) to the 21.gifts api.
 *
 * @param request - Incoming App Router request (signed query from the wallet).
 * @param pubkey - Wallet identity public key from the path.
 * @returns The upstream response.
 */
export async function proxyLnurlpayMetadataGet(
  request: Request,
  pubkey: string,
): Promise<Response> {
  return proxyApiRequest(request, `/lnurlpay/${encodeURIComponent(pubkey)}/metadata`);
}

/**
 * Copies an upstream response and allows any origin to read it.
 *
 * @param upstream - Proxied api response.
 * @returns The same status and body with `Access-Control-Allow-Origin: *`.
 */
function withAnyOrigin(upstream: Response): Response {
  const headers = new Headers(upstream.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(upstream.body, { status: upstream.status, headers });
}

/**
 * Proxies GET /lnurlp/:username/invoice (a payer asks for a payment request
 * to a member's in-app wallet) to the 21.gifts api. Any origin may read it.
 *
 * @param request - Incoming App Router request (query carries the amount).
 * @param username - Member username from the path.
 * @returns The upstream response with `Access-Control-Allow-Origin: *`.
 */
export async function proxyLnurlpInvoiceGet(request: Request, username: string): Promise<Response> {
  return withAnyOrigin(
    await proxyApiRequest(request, `/lnurlp/${encodeURIComponent(username)}/invoice`),
  );
}

/**
 * Proxies GET /verify/:paymentHash (a payer checks whether a payment
 * settled) to the 21.gifts api. Any origin may read it.
 *
 * @param request - Incoming App Router request.
 * @param paymentHash - Payment hash from the path.
 * @returns The upstream response with `Access-Control-Allow-Origin: *`.
 */
export async function proxyVerifyGet(request: Request, paymentHash: string): Promise<Response> {
  return withAnyOrigin(
    await proxyApiRequest(request, `/verify/${encodeURIComponent(paymentHash)}`),
  );
}

/**
 * Proxies POST /me/passkey-renew/report to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMePasskeyRenewReportPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/passkey-renew/report');
}

/**
 * Proxies POST /me/passkey-renew/ack to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMePasskeyRenewAckPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/passkey-renew/ack');
}

/**
 * Proxies GET /members/:accountId to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Member account id from the route.
 * @returns The upstream response.
 */
export async function proxyMembersGet(request: Request, accountId: string): Promise<Response> {
  return proxyApiRequest(request, `/members/${encodeURIComponent(accountId)}`);
}

/**
 * Proxies GET /members/:accountId/activity to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Member account id from the route.
 * @returns The upstream response.
 */
export async function proxyMembersActivityGet(
  request: Request,
  accountId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/members/${encodeURIComponent(accountId)}/activity`);
}

/**
 * Proxies GET /members/:accountId/posts to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Member account id from the route.
 * @returns The upstream response.
 */
export async function proxyMembersPostsGet(request: Request, accountId: string): Promise<Response> {
  return proxyApiRequest(request, `/members/${encodeURIComponent(accountId)}/posts`);
}

/**
 * Proxies GET /members/:accountId/shops to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Member account id from the route.
 * @returns The upstream response.
 */
export async function proxyMembersShopsGet(request: Request, accountId: string): Promise<Response> {
  return proxyApiRequest(request, `/members/${encodeURIComponent(accountId)}/shops`);
}

/**
 * Proxies GET /members/:accountId/credits to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Member account id from the route.
 * @returns The upstream response.
 */
export async function proxyMembersCreditsGet(
  request: Request,
  accountId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/members/${encodeURIComponent(accountId)}/credits`);
}

/**
 * Proxies GET /members/:accountId/replies to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Member account id from the route.
 * @returns The upstream response.
 */
export async function proxyMembersRepliesGet(
  request: Request,
  accountId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/members/${encodeURIComponent(accountId)}/replies`);
}

/**
 * Proxies POST /me/forum-laws-dismissed to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeForumLawsDismissedPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/forum-laws-dismissed');
}

/**
 * Proxies POST /me/wallet-intro-seen to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMeWalletIntroSeenPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/wallet-intro-seen');
}

/**
 * Proxies POST /me/notification-level to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ level }`).
 * @returns The upstream response.
 */
export function proxyMeNotificationLevelPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/notification-level');
}

/**
 * Proxies POST /me/heart-notifications to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ enabled }`).
 * @returns The upstream response.
 */
export function proxyMeHeartNotificationsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/heart-notifications');
}

/**
 * Proxies POST /me/amount-unit to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ unit }`).
 * @returns The upstream response.
 */
export function proxyMeAmountUnitPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/amount-unit');
}

/**
 * Proxies POST /me/heart-sats to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ sats }`).
 * @returns The upstream response.
 */
export function proxyMeHeartSatsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/heart-sats');
}

/**
 * Proxies POST /me/locale to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export function proxyMeLocalePost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/locale');
}

/**
 * Proxies POST /me/fiat to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export function proxyMeFiatPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/fiat');
}

/**
 * Proxies POST /me/rules-agreement to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session, no body).
 * @returns The upstream response.
 */
export async function proxyMeRulesAgreementPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/rules-agreement');
}

/**
 * Proxies GET /gifts/stats to the 21.gifts api (forwards `recipient` query).
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyGiftsStatsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/gifts/stats');
}

/**
 * Proxies GET /fx/spot to the 21.gifts api.
 *
 * No session is required. The incoming request is forwarded as received.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyFxSpotGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/fx/spot');
}

/**
 * Proxies GET /shops/activity to the 21.gifts api.
 *
 * No session is required. The incoming request is forwarded as received.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyShopActivityGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/shops/activity');
}

/**
 * Proxies GET /shops/activity/shops to the 21.gifts api (staff Bearer).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyShopActivityShopsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/shops/activity/shops');
}

/**
 * Proxies GET /funding/places to the 21.gifts api.
 *
 * No session is required. The incoming request is forwarded as received.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyFundingPlacesGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/places');
}

/**
 * Proxies GET /shops to the 21.gifts api.
 *
 * No bearer is required. The incoming query string is forwarded as received.
 * The app route is `/shops/list` because `/shops` is the HTML page.
 *
 * @param request - Incoming App Router request (`limit` and `cursor`).
 * @returns The upstream response.
 */
export async function proxyShopListGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/shops');
}

/**
 * Proxies GET /funding/goal to the 21.gifts api.
 *
 * Forwards the incoming Authorization header. Does not add one.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyFundingGoalGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/goal');
}

/**
 * Proxies GET /messages/stats to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyMessagesStatsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages/stats');
}

/**
 * Proxies GET /wallets/stats to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyWalletStatsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/wallets/stats');
}

/**
 * Proxies GET /wallets/usage to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyWalletUsageGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/wallets/usage');
}

/**
 * Proxies GET /trust-chain to the 21.gifts api (Bearer forwarded).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyTrustChainGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust-chain');
}

/**
 * Proxies GET /trust/proposals to the 21.gifts api (staff Bearer).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyTrustProposalsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust/proposals');
}

/**
 * Proxies POST /trust/verify to the 21.gifts api.
 *
 * Forwards the JSON body unchanged (`{ accountId, confirmedName }`).
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId, confirmedName }`).
 * @returns The upstream response.
 */
export async function proxyTrustVerifyPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust/verify');
}

/**
 * Proxies POST /trust/propose-moderator to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyTrustProposeModeratorPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust/propose-moderator');
}

/**
 * Proxies POST /trust/confirm-moderator to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyTrustConfirmModeratorPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust/confirm-moderator');
}

/**
 * Proxies POST /trust/reject-moderator to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyTrustRejectModeratorPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust/reject-moderator');
}

/**
 * Proxies POST /trust/appoint-moderator to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyTrustAppointModeratorPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/trust/appoint-moderator');
}

/**
 * Proxies POST /funding/apply to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyFundingApplyPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/apply');
}

/**
 * Proxies POST /funding/withdraw to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session, no body).
 * @returns The upstream response.
 */
export async function proxyFundingWithdrawPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/withdraw');
}

/**
 * Proxies GET /funding/applications to the 21.gifts api (staff Bearer).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyFundingApplicationsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/applications');
}

/**
 * Proxies GET /funding/daily-roster to the 21.gifts api (at least initiator).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster');
}

/**
 * Proxies POST /funding/daily-roster/comment to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ comment }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterCommentPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/comment');
}

/**
 * Proxies POST /funding/daily-roster/payments to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ enabled }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterPaymentsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/payments');
}

/**
 * Proxies POST /funding/daily-roster/recipients to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ address, amountUsd }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterRecipientsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/recipients');
}

/**
 * Proxies POST /funding/daily-roster/recipients/update to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ address, amountUsd }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterRecipientsUpdatePost(
  request: Request,
): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/recipients/update');
}

/**
 * Proxies POST /funding/daily-roster/recipients/delete to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ address }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterRecipientsDeletePost(
  request: Request,
): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/recipients/delete');
}

/**
 * Proxies POST /funding/daily-roster/moderators to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId, amountUsd }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterModeratorsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/moderators');
}

/**
 * Proxies POST /funding/daily-roster/moderators/update to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ address, amountUsd }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterModeratorsUpdatePost(
  request: Request,
): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/moderators/update');
}

/**
 * Proxies POST /funding/daily-roster/moderators/delete to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ address }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterModeratorsDeletePost(
  request: Request,
): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/moderators/delete');
}

/**
 * Proxies POST /funding/daily-roster/moderators/payments to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ enabled }`).
 * @returns The upstream response.
 */
export async function proxyFundingDailyRosterModeratorsPaymentsPost(
  request: Request,
): Promise<Response> {
  return proxyApiRequest(request, '/funding/daily-roster/moderators/payments');
}

/**
 * Proxies GET /funding/payout-days to the 21.gifts api (staff Bearer).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyFundingPayoutDaysGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/payout-days');
}

/**
 * Proxies GET /funding/applications/:accountId to the 21.gifts api (staff Bearer).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param accountId - Subject account id from the route.
 * @returns The upstream response.
 */
export async function proxyFundingApplicationGet(
  request: Request,
  accountId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/funding/applications/${encodeURIComponent(accountId)}`);
}

/**
 * Proxies POST /funding/trial to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyFundingTrialPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/trial');
}

/**
 * Proxies POST /funding/admit to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyFundingAdmitPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/admit');
}

/**
 * Proxies POST /funding/reject to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON `{ accountId }`).
 * @returns The upstream response.
 */
export async function proxyFundingRejectPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/funding/reject');
}

/**
 * Proxies GET /gifts to the 21.gifts api (forwards `day` query).
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyGiftsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/gifts');
}

/**
 * Proxies GET /messages to the 21.gifts api (app path `/forum/messages`).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMessagesGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages');
}

/**
 * Proxies GET /messages/compose-target to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMessagesComposeTargetGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages/compose-target');
}

/**
 * Proxies GET /translate to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyTranslateAvailableGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/translate');
}

/**
 * Proxies POST /translate `{ messageId, target }` to api
 * `POST /messages/:id/translate`.
 *
 * @param request - Incoming App Router request (JSON body).
 * @returns The upstream response, or 400 for invalid JSON or a missing/non-string `messageId` or `target`.
 */
export async function proxyTranslateNotePost(request: Request): Promise<Response> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid body' }, { status: 400 });
  }
  if (
    typeof input !== 'object' ||
    input === null ||
    !('messageId' in input) ||
    typeof input.messageId !== 'string' ||
    !('target' in input) ||
    typeof input.target !== 'string'
  ) {
    return Response.json({ error: 'Invalid body' }, { status: 400 });
  }
  const { messageId, target } = input;
  const headers = new Headers();
  const authorization = request.headers.get('authorization');
  if (authorization !== null) {
    headers.set('authorization', authorization);
  }
  headers.set('content-type', 'application/json');
  const forwarded = new Request(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ target }),
  });
  return proxyApiRequest(forwarded, `/messages/${encodeURIComponent(messageId)}/translate`);
}

/**
 * Proxies POST `/conversations/:conversationId/messages/:messageId/translate`
 * `{ target }` to the matching 21.gifts api path.
 *
 * @param request - Incoming App Router request (JSON body).
 * @param conversationId - Conversation UUID from the dynamic route segment.
 * @param messageId - Conversation message id from the dynamic route segment.
 * @returns The upstream response, or 400 for invalid JSON or a missing/non-string `target`.
 */
export async function proxyTranslateConversationMessagePost(
  request: Request,
  conversationId: string,
  messageId: string,
): Promise<Response> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid body' }, { status: 400 });
  }
  if (
    typeof input !== 'object' ||
    input === null ||
    !('target' in input) ||
    typeof input.target !== 'string'
  ) {
    return Response.json({ error: 'Invalid body' }, { status: 400 });
  }
  const { target } = input;
  const headers = new Headers();
  const authorization = request.headers.get('authorization');
  if (authorization !== null) {
    headers.set('authorization', authorization);
  }
  headers.set('content-type', 'application/json');
  const forwarded = new Request(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ target }),
  });
  return proxyApiRequest(
    forwarded,
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(
      messageId,
    )}/translate`,
  );
}

/**
 * Proxies GET /messages/hidden to the 21.gifts api (app path `/forum/messages/hidden`).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyMessagesHiddenGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages/hidden');
}

/**
 * Proxies GET /messages/places (app path /forum/messages/places). Bearer session. Returns the upstream response.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The proxied upstream response.
 */
export async function proxyMessagesPlacesGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages/places');
}

/**
 * Proxies the public GET /messages/shops/public (app path
 * `/forum/messages/shops/public`). No session; the api's `Cache-Control` is
 * passed on.
 *
 * @param request - Incoming App Router request.
 * @returns The proxied upstream response.
 */
export async function proxyPublicShopsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages/shops/public');
}

/**
 * Proxies POST /messages to the 21.gifts api (app path `/forum/messages`).
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMessagesPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/messages');
}

/**
 * Proxies GET /messages/:id/replies to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param messageId - Parent forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesRepliesGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/replies`);
}

/**
 * Proxies GET /messages/:id to the 21.gifts api (authenticated).
 *
 * App path is `/forum/messages/:id`. Staff sessions receive soft-hidden rows.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyForumMessageGet(request: Request, messageId: string): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}`);
}

/**
 * Proxies GET /messages/:id to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id` so `/messages/:id` can serve HTML.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyPublicMessageGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}`);
}

/**
 * Proxies GET /messages/:id/external-profile to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id/external-profile`.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyExternalAuthorProfileGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/external-profile`);
}

/**
 * Proxies GET /messages/:id/external-posts to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id/external-posts`.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyExternalAuthorPostsGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/external-posts`);
}

/**
 * Proxies GET /messages/:id/external-shops to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id/external-shops`.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyExternalAuthorShopsGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/external-shops`);
}

/**
 * Proxies GET /messages/:id/external-credits to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id/external-credits`.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyExternalAuthorCreditsGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/external-credits`);
}

/**
 * Proxies GET /messages/:id/external-replies to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id/external-replies`.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyExternalAuthorRepliesGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/external-replies`);
}

/**
 * Proxies GET /links/:code to the 21.gifts api (public; no auth).
 *
 * App path is `/links/:code`. The visitor redirect lives at `/l/:code`.
 *
 * @param request - Incoming App Router request.
 * @param code - Short-link code from the route.
 * @returns The upstream response.
 */
export async function proxyShortLinkGet(request: Request, code: string): Promise<Response> {
  return proxyApiRequest(request, `/links/${encodeURIComponent(code)}`);
}

/**
 * Proxies GET /messages/:id/replies to the 21.gifts api (public; no auth).
 *
 * App path is `/public-messages/:id/replies` so `/messages/:id` can serve HTML.
 *
 * @param request - Incoming App Router request.
 * @param messageId - Parent forum message UUID.
 * @returns The upstream response.
 */
export async function proxyPublicMessageRepliesGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/replies`);
}

/**
 * Proxies POST /messages/:id/invoice to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @param messageId - Forum message UUID from the public JSON.
 * @returns The upstream response.
 */
export async function proxyMessagesInvoicePost(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/invoice`);
}

/**
 * Proxies GET /messages/:id/repayment to the 21.gifts api.
 *
 * @param request - Incoming App Router request. No session is required.
 * @param messageId - Credit note id.
 * @returns The upstream response.
 */
export async function proxyMessagesRepaymentGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/repayment`);
}

/**
 * Proxies POST /messages/:id/repayment to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session, optional JSON `{ amount }`).
 * @param messageId - Credit note id.
 * @returns The upstream response.
 */
export async function proxyMessagesRepaymentPost(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/repayment`);
}

/**
 * Proxies POST /messages/:id/repayment/due to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param messageId - Credit note id.
 * @returns The upstream response.
 */
export async function proxyMessagesRepaymentDuePost(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/repayment/due`);
}

/**
 * Proxies POST /messages/:id/repayment/close to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session, no body).
 * @param messageId - Credit note id.
 * @returns The upstream response.
 */
export async function proxyMessagesRepaymentClosePost(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/repayment/close`);
}

/**
 * Proxies POST /contact to the 21.gifts api (same-origin path `/contact/submit`).
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyContactPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/contact');
}

/**
 * Proxies POST /lnurl/pay-request to the 21.gifts api (pay request of a
 * Lightning address or LNURL on another host).
 *
 * @param request - Incoming App Router request (Bearer session + `{ target }` JSON).
 * @returns The upstream response.
 */
export async function proxyLnurlPayRequestPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/lnurl/pay-request');
}

/**
 * Proxies POST /lnurl/invoice to the 21.gifts api (invoice from a Lightning
 * address or LNURL on another host).
 *
 * @param request - Incoming App Router request (Bearer session +
 * `{ target, amountMsat, comment? }` JSON).
 * @returns The upstream response.
 */
export async function proxyLnurlInvoicePost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/lnurl/invoice');
}

/**
 * Proxies GET /conversations to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyConversationsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/conversations');
}

/**
 * Proxies POST /conversations to the 21.gifts api (open from a forum note).
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyConversationsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/conversations');
}

/**
 * Proxies GET /conversations/moderator-group to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyModeratorGroupGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/conversations/moderator-group');
}

/**
 * Proxies GET /conversations/:id to the 21.gifts api.
 *
 * Forwards the incoming query string (including `sinceMessageId` long-poll).
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param conversationId - Conversation UUID.
 * @returns The upstream response.
 */
export async function proxyConversationGet(
  request: Request,
  conversationId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/conversations/${encodeURIComponent(conversationId)}`);
}

/**
 * Proxies POST /conversations/:id to the 21.gifts api (append a reply).
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @param conversationId - Conversation UUID.
 * @returns The upstream response.
 */
export async function proxyConversationPost(
  request: Request,
  conversationId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/conversations/${encodeURIComponent(conversationId)}`);
}

/**
 * Proxies POST /conversations/:id/invoice to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @param conversationId - Conversation UUID.
 * @returns The upstream response.
 */
export async function proxyConversationInvoicePost(
  request: Request,
  conversationId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/conversations/${encodeURIComponent(conversationId)}/invoice`);
}

/**
 * Proxies POST /conversations/:id/read to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param conversationId - Conversation UUID.
 * @returns The upstream response.
 */
export async function proxyConversationReadPost(
  request: Request,
  conversationId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/conversations/${encodeURIComponent(conversationId)}/read`);
}

/**
 * Proxies GET /conversations/:id/messages/:messageId/photo or an indexed
 * photo file to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param conversationId - Conversation UUID from the dynamic route segment.
 * @param messageId - Conversation message id from the dynamic route segment.
 * @param file - Optional indexed photo filename such as `1.jpg`.
 * @returns The upstream response (raw image bytes).
 */
export async function proxyConversationMessagePhotoGet(
  request: Request,
  conversationId: string,
  messageId: string,
  file?: string,
): Promise<Response> {
  const base = `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/photo`;
  return proxyApiRequest(request, file === undefined || file === '' ? base : `${base}/${file}`);
}

/**
 * Proxies GET /notifications to the 21.gifts api (app path `/forum/notifications`).
 *
 * HTML `/notifications` is the page; Next.js forbids a `route.ts` beside that
 * `page.tsx`, so notification HTTP lives under `/forum/notifications`.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyNotificationsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/notifications');
}

/**
 * Proxies GET /forum/mentions to api `GET /mentions`.
 *
 * The query string (`q`) is forwarded by {@link proxyApiRequest}.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyForumMentionsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/mentions');
}

/**
 * Proxies GET /forum/accounts/by-username/:username to api
 * `GET /accounts/by-username/:username`.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param username - Username from the dynamic route segment.
 * @returns The upstream response.
 */
export async function proxyForumAccountByUsernameGet(
  request: Request,
  username: string,
): Promise<Response> {
  return proxyApiRequest(request, `/accounts/by-username/${encodeURIComponent(username)}`);
}

/**
 * Proxies POST /notifications/read-all to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyNotificationsReadAllPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/notifications/read-all');
}

/**
 * Proxies POST /notifications/read-by-message to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyNotificationsReadByMessagePost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/notifications/read-by-message');
}

/**
 * Proxies POST /notifications/read-visible to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyNotificationsReadVisiblePost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/notifications/read-visible');
}

/**
 * Proxies POST /notifications/:id/read to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @param id - Notification id from the dynamic route segment.
 * @returns The upstream response.
 */
export async function proxyNotificationReadPost(request: Request, id: string): Promise<Response> {
  return proxyApiRequest(request, `/notifications/${encodeURIComponent(id)}/read`);
}

/**
 * Proxies GET /messages/:id/photo or an indexed photo file to the 21.gifts api.
 *
 * @param request - Incoming App Router request.
 * @param id - Forum message id from the dynamic route segment.
 * @param file - Optional indexed photo filename such as `1.jpg`.
 * @returns The upstream response (raw image bytes).
 */
export async function proxyMessagesPhotoGet(
  request: Request,
  id: string,
  file?: string,
): Promise<Response> {
  const base = `/messages/${encodeURIComponent(id)}/photo`;
  return proxyApiRequest(request, file === undefined || file === '' ? base : `${base}/${file}`);
}

/**
 * Proxies GET /messages/:id/photo.jpg without forwarding Authorization, so
 * the edge can store the public still.
 *
 * @param request - Incoming App Router request.
 * @param id - Forum message id from the dynamic route segment.
 * @param ext - Still file extension (`jpg`).
 * @returns The upstream response (raw image bytes).
 */
export async function proxyMessagesPhotoExtGet(
  request: Request,
  id: string,
  ext: 'jpg',
): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete('authorization');
  const stripped = new Request(request.url, { method: 'GET', headers });
  return proxyApiRequest(stripped, `/messages/${encodeURIComponent(id)}/photo.${ext}`);
}

/**
 * Proxies GET /messages/:id/video.mp4, video.webm, or video.mov to the 21.gifts api (public; no auth).
 *
 * @param request - Incoming App Router request.
 * @param id - Forum message id from the dynamic route segment.
 * @param ext - Video file extension (`mp4` | `webm` | `mov`).
 * @returns The upstream response (raw video bytes).
 */
export async function proxyMessagesVideoGet(
  request: Request,
  id: string,
  ext: 'mp4' | 'webm' | 'mov',
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(id)}/video.${ext}`);
}

/**
 * Proxies GET /view/:viewKey to the 21.gifts api (public; no auth).
 *
 * @param request - Incoming App Router request.
 * @param viewKey - 64-hex view key from the URL.
 * @returns The upstream response.
 */
export async function proxyViewGet(request: Request, viewKey: string): Promise<Response> {
  return proxyApiRequest(request, `/view/${encodeURIComponent(viewKey)}`);
}

/**
 * Proxies GET /view/:viewKey/activity to the 21.gifts api (public; no auth).
 *
 * @param request - Incoming App Router request.
 * @param viewKey - 64-hex view key from the URL.
 * @returns The upstream response.
 */
export async function proxyViewActivityGet(request: Request, viewKey: string): Promise<Response> {
  return proxyApiRequest(request, `/view/${encodeURIComponent(viewKey)}/activity`);
}

/**
 * Proxies GET /view/:viewKey/posts|shops|credits|replies (public; no auth).
 *
 * @param request - Incoming App Router request.
 * @param viewKey - 64-hex view key from the URL.
 * @param kind - Which public list to load.
 * @returns The upstream response.
 */
export async function proxyViewListGet(
  request: Request,
  viewKey: string,
  kind: 'posts' | 'shops' | 'credits' | 'replies',
): Promise<Response> {
  return proxyApiRequest(request, `/view/${encodeURIComponent(viewKey)}/${kind}`);
}

/**
 * Proxies GET /view/:viewKey/about/photo to the 21.gifts api (public; no auth).
 *
 * App path is `/view-key/:viewKey/about/photo`.
 *
 * @param request - Incoming App Router request.
 * @param viewKey - 64-hex view key from the URL.
 * @returns The upstream response (raw image bytes).
 */
export async function proxyViewAboutPhotoGet(request: Request, viewKey: string): Promise<Response> {
  return proxyApiRequest(request, `/view/${encodeURIComponent(viewKey)}/about/photo`);
}

/**
 * Proxies GET /push/vapid-public to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session).
 * @returns The upstream response.
 */
export async function proxyPushVapidPublicGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/push/vapid-public');
}

/**
 * Proxies POST /me/push-subscriptions to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMePushSubscriptionsPost(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/push-subscriptions');
}

/**
 * Proxies DELETE /me/push-subscriptions to the 21.gifts api.
 *
 * @param request - Incoming App Router request (Bearer session + JSON body).
 * @returns The upstream response.
 */
export async function proxyMePushSubscriptionsDelete(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/me/push-subscriptions');
}

/**
 * Proxies a moderator's DELETE /messages/:id request.
 *
 * @param request - Incoming Bearer request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesDelete(request: Request, messageId: string): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}`);
}

/**
 * Proxies a moderator's PATCH /messages/:id/place request.
 *
 * @param request - Incoming Bearer request with JSON `{ place }`.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesPlacePatch(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/place`);
}

/**
 * Proxies a moderator's PATCH /messages/:id/shop-account request.
 *
 * @param request - Incoming Bearer request with JSON `{ username }`.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesShopAccountPatch(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/shop-account`);
}

/**
 * Proxies a moderator's PATCH /messages/:id/text request.
 *
 * @param request - Incoming Bearer request with JSON `{ text }`.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesTextPatch(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/text`);
}

/**
 * Proxies a moderator's PATCH /messages/:id/photos request.
 *
 * @param request - Incoming Bearer request with JSON `{ photos }`.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesPhotosPatch(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/photos`);
}

/**
 * Proxies a moderator's GET /messages/:id/edits request.
 *
 * @param request - Incoming Bearer request.
 * @param messageId - Forum message UUID.
 * @returns The upstream response.
 */
export async function proxyMessagesEditsGet(
  request: Request,
  messageId: string,
): Promise<Response> {
  return proxyApiRequest(request, `/messages/${encodeURIComponent(messageId)}/edits`);
}

/**
 * Proxies GET /fond/summary to the 21.gifts api (public; no auth).
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyFondSummaryGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/fond/summary');
}

/**
 * Proxies GET /fond/payments to the 21.gifts api (public; no auth).
 *
 * The incoming query (the `before` cursor) is forwarded unchanged by
 * {@link proxyApiRequest}. The route guard checks the Fond handle before it
 * calls this function.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream response.
 */
export async function proxyFondPaymentsGet(request: Request): Promise<Response> {
  return proxyApiRequest(request, '/fond/payments');
}

/**
 * Passes the public Fond payment events of the api (`GET /fond/payments/events`) on as they come.
 *
 * `no-transform` keeps a compression on the way from holding events back, and
 * the visitor's disconnect ends the stream upstream.
 *
 * @param request - Incoming App Router request.
 * @returns The upstream event stream, or its refusal.
 */
export async function proxyFondPaymentEventsGet(request: Request): Promise<Response> {
  const response = await proxyApiRequest(request, '/fond/payments/events', { forwardAbort: true });
  response.headers.set('cache-control', 'no-store, no-transform');
  return response;
}
