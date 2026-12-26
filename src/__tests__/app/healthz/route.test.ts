// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/healthz/route';

describe('GET /healthz', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '42');
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'abc1234');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 200 with status ok and the running build', async () => {
    const res = GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', version: '42', commit: 'abc1234' });
  });

  it('returns JSON content-type', () => {
    const res = GET();
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
  });
});
