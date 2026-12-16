import { proxyMeHeldShareOwnerPut } from '@/lib/api-proxies';

/**
 * App Router PUT for `/me/held-shares/:id/owner`.
 *
 * @param request - Incoming request.
 * @param context - Dynamic `id` param.
 * @returns The proxied upstream response.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return proxyMeHeldShareOwnerPut(request, id);
}
