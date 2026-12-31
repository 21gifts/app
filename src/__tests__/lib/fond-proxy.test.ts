// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refuseOtherFond } from '@/lib/fond-proxy';

const SUMMARY = {
  username: 'tondo-fond',
  receivedSats: 210_000,
  paidOutSats: 21_000,
  feesSats: 210,
  balanceSats: 210_000,
  balanceSyncedAt: '2026-11-11T10:00:00.000Z',
  payoutsPaid: 3,
  payoutsPaidUsd: '3.00',
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = 'https://api.test';
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_API_URL;
});

/**
 * Asks the guard for `tondo-fond` while the api answers its summary this way.
 *
 * @param answer - Answer of `GET /fond/summary`.
 * @returns What the guard returns.
 */
function guard(answer: Response): Promise<Response | null> {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer));
  return refuseOtherFond(
    new Request('http://localhost/fonds/tondo-fond/payments?before=cursor-2'),
    'tondo-fond',
  );
}

describe('refuseOtherFond', () => {
  it("lets the Fond's own handle through", async () => {
    expect(await guard(Response.json(SUMMARY))).toBeNull();
  });

  it.each([
    ['another handle', Response.json({ ...SUMMARY, username: 'other-fond' }), 404, 'Not found'],
    ['no Fond', Response.json({ error: 'No Fond' }, { status: 404 }), 404, 'Not found'],
    [
      'a malformed summary',
      Response.json({ username: 'tondo-fond' }),
      502,
      'Upstream api returned an invalid Fond summary',
    ],
    [
      'a summary that is no JSON',
      new Response('<html>'),
      502,
      'Upstream api returned an invalid Fond summary',
    ],
    [
      'a failure of the api',
      Response.json({ error: 'Busy' }, { status: 503, headers: { 'cache-control': 'no-store' } }),
      503,
      'Busy',
    ],
  ])('refuses %s', async (_case, answer, status, error) => {
    const refusal = await guard(answer);
    expect(refusal?.status).toBe(status);
    expect(await refusal?.json()).toEqual({ error });
    expect(refusal?.headers.get('cache-control')).toBe('no-store');
  });
});
