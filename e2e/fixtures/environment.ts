// The `test` of the shared specs (`e2e/shared/`; CONTRIBUTING.md, Live check): in `ci` the plain fixtures of the suite, in a
// run against a running system the request guard and the log (`environment-guard.ts`). Only the one that runs is loaded.
// In both, a page that breaks its Content-Security-Policy fails the test, and a request that `leftOut` names is aborted.
import { test as base, expect, type Page } from '@playwright/test';
import { listenForCspViolations, type CspViolation } from './csp-listener';
import { leftOut } from './test-environments';
import { topic } from './topics';

export { expect, topic, type Page };

const suite = base.extend<{ cspViolations: CspViolation[] }>({
  cspViolations: async ({ baseURL: _baseURL }, use) => {
    const violations: CspViolation[] = [];
    await use(violations);
    expect(violations, 'Content-Security-Policy violations').toEqual([]);
  },
  context: async ({ context, cspViolations, baseURL }, use) => {
    await listenForCspViolations(context, cspViolations);
    await context.route('**/*', async (route) => {
      const request = route.request();
      if (leftOut(baseURL!, request.method(), request.url()) === null) await route.fallback();
      else await route.abort('blockedbyclient');
    });
    await use(context);
  },
});

// the guard offers what a shared spec uses: page, context, request and cspViolations
export const test: typeof suite =
  process.env['E2E_RUN_ENVIRONMENT'] === undefined
    ? suite
    : // eslint-disable-next-line @typescript-eslint/no-require-imports -- the guard closes the network when it is loaded
      ((require('./environment-guard') as typeof import('./environment-guard'))
        .test as unknown as typeof suite);

/** The errors the console of `page` shows from now on, without those of a request that is left out. */
export function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const { url } = message.location();
    const origin = new URL(page.url()).origin;
    if (leftOut(origin, 'GET', url) === null && leftOut(origin, 'POST', url) === null)
      errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`));
  return errors;
}
