import { proxyOpenLoansGet } from '@/lib/api-proxies';

/**
 * App Router GET for `/loans/open`.
 *
 * Same-origin public proxy of api `GET /loans/open` for the `/loans` page.
 *
 * @param request - Incoming request (no auth required).
 * @returns The proxied upstream response.
 */
export const GET = proxyOpenLoansGet;
