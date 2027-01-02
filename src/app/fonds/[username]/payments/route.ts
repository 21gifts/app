import { proxyFondPaymentsGet } from '@/lib/api-proxies';
import { refuseOtherFond } from '@/lib/fond-proxy';

/** App Router context for `/fonds/[username]/payments`. */
interface FondPaymentsRouteContext {
  params: Promise<{ username: string }>;
}

/**
 * App Router GET for `/fonds/:username/payments`.
 *
 * Same-origin public proxy of api `GET /fond/payments`, for the Fond's own
 * handle only ({@link refuseOtherFond}). `before` is forwarded, and payment
 * statuses are passed through unchanged.
 *
 * @param request - Incoming request (no auth required).
 * @param context - Dynamic route params (`username`).
 * @returns The proxied payments response, or a 404 / 502 JSON answer.
 */
export async function GET(request: Request, context: FondPaymentsRouteContext): Promise<Response> {
  const { username } = await context.params;
  return (await refuseOtherFond(request, username)) ?? proxyFondPaymentsGet(request);
}
