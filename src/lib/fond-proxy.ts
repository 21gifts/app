import { proxyFondSummaryGet } from '@/lib/api-proxies';
import { fondSummarySchema } from '@/lib/api-types';

/** JSON headers for a locally built answer. */
const JSON_HEADERS = {
  'content-type': 'application/json',
  'cache-control': 'no-store',
} as const;

/**
 * Builds a local JSON answer with the route's headers.
 *
 * @param status - HTTP status.
 * @param error - Error text of the body.
 * @returns The response.
 */
function refusal(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), { status, headers: JSON_HEADERS });
}

/**
 * Refuses a request below `/fonds/:username` that the api's one Fond does not answer.
 *
 * The api answers for its one Fond only, so the public summary is read first:
 * another handle, or the api's own summary 404, is a 404. A malformed summary
 * is treated like an upstream failure.
 *
 * @param request - Incoming request.
 * @param username - Handle from the route.
 * @returns The answer to send, or `null` when the handle is the Fond's.
 */
export async function refuseOtherFond(
  request: Request,
  username: string,
): Promise<Response | null> {
  const summary = await proxyFondSummaryGet(
    new Request(new URL(`/fonds/${encodeURIComponent(username)}/summary`, request.url)),
  );
  if (summary.status !== 200) {
    return summary.status === 404 ? refusal(404, 'Not found') : summary;
  }
  const parsed = fondSummarySchema.safeParse(await summary.json().catch(() => undefined));
  if (!parsed.success) {
    return refusal(502, 'Upstream api returned an invalid Fond summary');
  }
  return parsed.data.username === username ? null : refusal(404, 'Not found');
}
