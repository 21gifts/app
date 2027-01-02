import { proxyFondPaymentEventsGet } from '@/lib/api-proxies';
import { refuseOtherFond } from '@/lib/fond-proxy';

/** App Router context for `/fonds/[username]/payments/events`. */
interface FondPaymentEventsRouteContext {
  params: Promise<{ username: string }>;
}

/**
 * App Router GET for `/fonds/:username/payments/events`.
 *
 * Same-origin public proxy of the event stream api `GET /fond/payments/events`,
 * for the Fond's own handle only ({@link refuseOtherFond}). The stream is
 * passed on as it comes and ends upstream when the visitor leaves.
 *
 * @param request - Incoming request (no auth required).
 * @param context - Dynamic route params (`username`).
 * @returns The event stream, the api's refusal, or a 404 / 502 JSON answer.
 */
export async function GET(
  request: Request,
  context: FondPaymentEventsRouteContext,
): Promise<Response> {
  const { username } = await context.params;
  return (await refuseOtherFond(request, username)) ?? proxyFondPaymentEventsGet(request);
}
