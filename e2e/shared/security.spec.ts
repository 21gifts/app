// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
import { expect, test, topic } from '../fixtures/environment';

/** The policy a system sends, enforced or only reported (docs/csp.md). */
const policyOf = (headers: Record<string, string>): string =>
  headers['content-security-policy'] ?? headers['content-security-policy-report-only'] ?? '';

test(
  'the landing page sends the content security policy and marks its scripts',
  topic('Security', 'Protection', 'Page scripts are protected'),
  async ({ request }) => {
    const response = await request.get('/');
    const policy = policyOf(response.headers());
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("'strict-dynamic'");
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    const scripts = [...(await response.text()).matchAll(/<script\b([^>]*)>/g)]
      .map((match) => match[1] ?? '')
      .filter((attributes) => !attributes.includes('application/ld+json'))
      .map((attributes) => /\bnonce="([^"]*)"/.exec(attributes)?.[1] ?? '');
    expect(scripts.length).toBeGreaterThan(3);
    expect(new Set(scripts)).toEqual(new Set([nonce]));
  },
);

test(
  'an answer that is no page has the content security policy too',
  topic('Security', 'Protection', 'Every answer is protected'),
  async ({ request }) => {
    const policy = policyOf((await request.get('/healthz')).headers());
    expect(policy).toContain("default-src 'self'");
  },
);

test(
  'the browser is told to use https only',
  topic('Security', 'Protection', 'Browser keeps to secure addresses'),
  async ({ request }) => {
    expect((await request.get('/')).headers()['strict-transport-security']).toBe(
      'max-age=63072000; includeSubDomains; preload',
    );
  },
);
