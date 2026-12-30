// A run of the shared specs against a running system (CONTRIBUTING.md, Live check): the specs `test-environments.json`
// switches on for the environment named in E2E_RUN_ENVIRONMENT (dev, stg or prd; there is no default):
//
//   E2E_RUN_ENVIRONMENT=prd npx playwright test -c playwright.environments.config.ts
//
// No server, no stand-in and no credential; the request guard (`e2e/fixtures/environment-guard.ts`) sends the
// reads of `allowed-requests.json` only. stdout holds the log as JSON lines. Exit code 3: nothing is switched on.
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import {
  loadRunTestEnvironments,
  NOTHING_SWITCHED_ON_EXIT_CODE,
  resolveEnvironmentRun,
} from './e2e/fixtures/test-environments';

const run = resolveEnvironmentRun(process.env);
process.env['E2E_ENVIRONMENT_CONFIG'] = '1';
// the workers load this file too
if (process.env['TEST_WORKER_INDEX'] === undefined)
  for (const notice of loadRunTestEnvironments().notices) process.stderr.write(`${notice}\n`);

if (run.specs.length === 0) {
  process.stderr.write(
    `Nothing is switched on for ${run.name} in test-environments.json: no test ran.\n`,
  );
  const now = new Date().toISOString();
  const nothing = {
    result: 'nothing_switched_on',
    app_version: null,
    api_version: null,
    tests: {},
    problems: [],
  };
  const line = {
    run: randomUUID(),
    type: 'run',
    environment: run.name,
    start: now,
    end: now,
    duration_ms: 0,
  };
  process.stdout.write(`${JSON.stringify({ ...line, ...nothing })}\n`);
  process.exit(NOTHING_SWITCHED_ON_EXIT_CODE);
}

const escaped = (path: string) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default defineConfig({
  testDir: run.specsDir,
  testMatch: run.specs.map((spec) => new RegExp(`^${escaped(join(run.specsDir, spec))}$`)),
  outputDir: run.outputDir,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  // the machine of the live check stops a run after 200 s: a slow system must not cost the `run` line, which comes last
  globalTimeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [['./e2e/fixtures/environment-reporter.ts']],
  // text only, and no trace: it would keep every address, header and page unredacted on the machine
  use: {
    ...devices['Desktop Chrome'],
    baseURL: run.origin,
    // a step without an end fails by itself and names what it waited for, before the limit of the test, which names
    // nothing. It has longer than one request of the guard may take; a wait for a response also begins before its page opens
    actionTimeout: run.timeoutMs + 10_000,
    navigationTimeout: run.timeoutMs + 10_000,
    serviceWorkers: 'block',
    trace: 'off',
    video: 'off',
  },
  projects: [{ name: run.name }],
});
