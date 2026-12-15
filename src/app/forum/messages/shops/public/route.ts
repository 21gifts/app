import { proxyPublicShopsGet } from '@/lib/api-proxies';

/**
 * App Router GET for `/forum/messages/shops/public`.
 *
 * Same-origin proxy of the public api GET `/messages/shops/public` (no session).
 *
 * @param request - Incoming request.
 * @returns The proxied upstream response.
 */
export const GET = proxyPublicShopsGet;
