// A run against a running system (CONTRIBUTING.md, Live check), proven in `ci`: the versioned shared specs pass in the run
// mode against the app of this suite, and the request guard stops everything else against a local server, before it leaves.
// The runs are processes of their own, as on the machine of the live check, and reach loopback addresses only.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { isApiRequest } from './fixtures/environment-pace';
import {
  E2E_DIR,
  loadAllowedRequests,
  refusal,
  ROOT_DIR,
  sharedSpecs,
  type AllowedRequest,
} from './fixtures/test-environments';

/** One line of the log; which of the keys it has depends on its `type`. */
type Line = { type: string } & Partial<
  Record<
    | 'outcome'
    | 'url'
    | 'source'
    | 'method'
    | 'wait_ms'
    | 'result'
    | 'error'
    | 'waited_ms'
    | 'duration_ms'
    | 'total_ms'
    | 'test'
    | 'reason'
    | 'message'
    | 'text'
    | 'problems'
    | 'app_version'
    | 'api_version'
    | 'file'
    | 'topic',
    unknown
  >
>;

interface Configuration {
  readonly origin: string;
  readonly specs: readonly string[];
  readonly allowed?: readonly AllowedRequest[];
  readonly timeoutMs?: number;
  readonly pace?: { readonly requests: number; readonly windowMs: number };
}

interface Outcome {
  readonly code: number | null;
  readonly log: Line[];
  /** Everything the run printed, on stdout and stderr. */
  readonly text: string;
  /** The files it left behind. */
  readonly kept: string[];
}

/** One run with a test-only configuration, and with more arguments for Playwright. */
async function runOn(configuration: Configuration, ...args: string[]): Promise<Outcome> {
  const dir = mkdtempSync(join(tmpdir(), 'environment-run-'));
  try {
    const file = join(dir, 'run.json');
    const outputDir = join(dir, 'results');
    writeFileSync(file, JSON.stringify({ specsDir: E2E_DIR, outputDir, ...configuration }));
    const PATH = process.env['PATH'];
    const HOME = process.env['HOME'];
    const PLAYWRIGHT_BROWSERS_PATH = process.env['PLAYWRIGHT_BROWSERS_PATH'];
    const child = spawn(
      process.execPath,
      [
        'node_modules/@playwright/test/cli.js',
        'test',
        '-c',
        'playwright.environments.config.ts',
        ...args,
      ],
      {
        cwd: ROOT_DIR,
        // nothing of this suite's own environment
        env: {
          NODE_ENV: 'test',
          PATH,
          HOME,
          ...(PLAYWRIGHT_BROWSERS_PATH !== undefined && { PLAYWRIGHT_BROWSERS_PATH }),
          E2E_RUN_ENVIRONMENT: 'stand-in',
          E2E_ENVIRONMENT_TEST_CONFIG: file,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let text = '';
    let errors = '';
    child.stdout.on('data', (chunk: Buffer) => (text += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
    const code = await new Promise<number | null>((resolve) => child.once('close', resolve));
    expect(text, errors).toContain('"type":"run"');
    const log = text
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Line);
    // Playwright's own list of the failed tests holds their IDs only
    const files = readdirSync(outputDir, { recursive: true, withFileTypes: true }).filter((entry) =>
      entry.isFile(),
    );
    const kept = files.map((entry) => entry.name).filter((name) => name !== '.last-run.json');
    return { code, log, text: `${text}${errors}`, kept };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const of = (log: Line[], type: string): Line[] => log.filter((line) => line.type === type);

test.describe.configure({ timeout: 300_000 });

test('every shared spec passes in the run mode with the versioned list of requests', async ({
  baseURL,
}) => {
  const { code, log } = await runOn({ origin: baseURL!, specs: sharedSpecs() });
  const run = of(log, 'run')[0]!;
  expect(run.problems).toEqual([]);
  expect(of(log, 'test').filter((line) => line.result !== 'passed')).toEqual([]);
  expect([code, run.result]).toEqual([0, 'passed']);
  expect(run.app_version).toEqual({ version: expect.any(String), commit: expect.any(String) });
  expect(run.api_version).toBeNull();
  const tests = of(log, 'test');
  expect(new Set(tests.map((line) => line.file)).size).toBe(sharedSpecs().length);
  for (const line of tests)
    expect(line.topic, String(line.test)).toEqual({
      area: expect.any(String),
      group: expect.any(String),
      label: expect.any(String),
      order: expect.any(Number),
    });
  const requests = of(log, 'request');
  // more of them than the pace allows in a minute would make a run on a running system wait
  const api = requests.filter((line) => isApiRequest(String(line.url)));
  expect(api.length, 'API requests of a run').toBeLessThanOrEqual(110);
  // what left the browser went to the own origin; what is left out never leaves
  const sent = requests.filter((line) => line.outcome !== 'aborted');
  expect(new Set(sent.map((line) => new URL(String(line.url)).origin))).toEqual(new Set([baseURL]));
  // every answered request has the waiting time the guard measured
  for (const line of requests.filter((entry) => entry.outcome === 'finished'))
    expect(line.wait_ms, String(line.url)).toEqual(expect.any(Number));
  // every listed request is one a shared test sends; the log holds the address of a shop without its npub
  const read = (url: unknown) => String(url).replace(`${baseURL}/[removed]`, `${baseURL}/npub1`);
  const unused = loadAllowedRequests().filter(
    (entry) =>
      !requests.some(
        ({ method, url }) =>
          refusal({ name: '', origin: baseURL!, allowed: [entry] }, String(method), read(url)) ===
          null,
      ),
  );
  expect(unused).toEqual([]);
});

test('a run keeps its pace over the API requests', async () => {
  const received: number[] = [];
  const server = createServer((request, response) => {
    if (request.url === '/gifts/stats') received.push(Date.now());
    response.end('{"version":"1","commit":"abc"}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { log, kept } = await runOn({
      origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      specs: ['environment-checks/pace.check.ts'],
      allowed: ['/gifts/stats', '/healthz'].map((path) => ({
        method: 'GET',
        path,
        why: 'a check',
      })),
      pace: { requests: 4, windowMs: 6_000 },
    });
    const tests = of(log, 'test');
    expect(tests.map((line) => line.result)).toEqual(['passed', 'failed', 'passed']);
    expect(String(tests[1]!.error)).toContain(
      'more than the 3 API requests the topic of the test names',
    );
    // three tests with 3 each; the times of arrival differ a little from those of sending
    expect(received).toHaveLength(9);
    received
      .slice(4)
      .forEach((time, index) => expect(time - received[index]!).toBeGreaterThan(5_900));
    // the wait is longer than the timeout of the tests and stands in no measured time
    expect(tests[1]!.waited_ms).toBeGreaterThan(4_000);
    for (const line of tests) {
      expect(line.duration_ms).toBeGreaterThan(0);
      expect(line.duration_ms).toBeLessThan(4_000);
    }
    for (const line of of(log, 'request')) expect(line.total_ms ?? 0).toBeLessThan(2_000);
    expect(kept).toEqual([]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('a run that reaches its time limit with a read open still ends with its last line', async () => {
  const limit = 10_000;
  const opened: (string | undefined)[] = [];
  const server = createServer((request, response) => {
    if (request.url === '/healthz') return void response.end('{"version":"1","commit":"abc"}');
    opened.push(request.url);
    const drip = setInterval(() => response.write('.'), 200);
    response.on('close', () => clearInterval(drip));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { code, log, kept } = await runOn(
      {
        origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        specs: ['environment-checks/limit.check.ts'],
        allowed: ['/drip', '/healthz'].map((path) => ({ method: 'GET', path, why: 'a check' })),
      },
      `--global-timeout=${limit}`,
    );
    expect(opened).toEqual(['/drip']);
    expect(log.at(-1)).toMatchObject({ type: 'run', result: 'timedout' });
    expect(code).toBe(1);
    // without the wait for open reads at the end of a test, which takes up to 35 s
    expect(log.at(-1)!.duration_ms).toBeLessThan(limit + 10_000);
    expect(kept).toEqual([]);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('the request guard stops everything else before it leaves, logs it and fails the test', async () => {
  const received: string[] = [];
  const agents = new Set<string | undefined>();
  const server = createServer((request, response) => {
    received.push(`${request.method} ${request.url}`);
    agents.add(request.headers['user-agent']);
    if (request.url === '/loop') return void response.writeHead(302, { location: '/loop' }).end();
    if (request.url === '/broken') return void request.socket.destroy();
    if (request.url === '/silent') return;
    if (request.url === '/drip') {
      const drip = setInterval(() => response.write('.'), 200);
      return void response.on('close', () => clearInterval(drip));
    }
    if (request.url === '/moved') return void response.writeHead(302, { location: '/page' }).end();
    if (request.url === '/away')
      return void response.writeHead(302, { location: '/unlisted' }).end();
    if (request.url === '/healthz') return void response.end('{"version":"1","commit":"abc"}');
    response.writeHead(200, { 'content-type': 'text/html' }).end('<title>page</title>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const paths = ['/page', '/moved', '/away', '/loop', '/broken', '/silent', '/drip', '/healthz'];
    const { code, log, text, kept } = await runOn({
      origin,
      timeoutMs: 3_000,
      specs: ['before', 'guard', 'last'].map((name) => `environment-checks/${name}.check.ts`),
      allowed: paths.map((path) => ({ method: 'GET', path, why: 'a check of the guard' })),
    });
    expect(code).toBe(1);
    expect(of(log, 'run')[0]).toMatchObject({
      result: 'failed',
      app_version: { version: '1', commit: 'abc' },
      api_version: null,
    });
    // why each check ends as it does: null for one that passes, the guard's own finding, or what a locked member says
    const guard = 'stopped by the request guard';
    const expected: Record<string, string | null> = {
      'a browser of its own before the first page': 'launch() is not allowed in a run',
      'a context before the test': 'only inside a test',
      'reads and follows a listed redirect': null,
      'another host': guard,
      'a write': guard,
      'an unlisted path': guard,
      'requests a run leaves out': null,
      'a write to a host of a library': guard,
      'a redirect to an unlisted path': guard,
      'a WebSocket': guard,
      'an event stream': guard,
      'the request fixture': guard,
      'a connection of its own': guard,
      'a write of a shared worker': guard,
      'a WebSocket of a worker': guard,
      'a page that opens a RTCPeerConnection': guard,
      'a page that opens a WebTransport': guard,
      'WebRTC that may send no UDP of its own': null,
      'a redirect without an end': guard,
      'an answer without an end': guard,
      'an error of the page': null,
      'a read that fails': null,
      // a red test names the request or the step and why
      'a read without an answer': 'socket hang up (ECONNRESET)',
      'a page without its data': `No answer to GET ${origin}/broken: socket hang up (ECONNRESET)`,
      'a step without an end': 'page.waitForResponse: Timeout 13000ms exceeded',
      'a page that never answers': 'net::ERR_TIMED_OUT',
      'more reads at once than connections': null,
      'a failure with a secret on the page': 'toHaveText',
      'reads still open at the end': null,
      'routing of its own': 'route() is not allowed in a run',
      'a browser of its own': 'launch() is not allowed in a run',
      'a stored session': 'without a stored session',
      'a proxy of its own': 'keeps the proxy of the request guard',
      'a request with options': 'takes no options in a run',
      'a connection after the last test': null,
    };
    const tests = new Map(
      of(log, 'test').map((line) => [String(line.test).split(' > ').at(-1)!, line]),
    );
    expect([...tests.keys()]).toEqual(Object.keys(expected));
    for (const [name, reason] of Object.entries(expected)) {
      const { result, error } = tests.get(name)!;
      expect
        .soft([result, reason ?? error], `${name}: ${String(error)}`)
        .toEqual([reason ? 'failed' : 'passed', reason]);
      if (reason !== null) expect.soft(String(error), name).toContain(reason);
    }
    const blocked = of(log, 'request').filter((line) => line.outcome === 'blocked');
    const addresses = blocked.map(
      (line) => `${line.source} ${line.method} ${String(line.url).replace(origin, '')}`,
    );
    expect
      .soft(addresses)
      .toEqual([
        'browser GET https://example.org/?token=%5Bremoved%5D',
        'browser POST /page',
        'browser GET /unlisted',
        'browser POST https://unpkg.com/map.js',
        'browser GET /unlisted',
        `browser GET ${origin.replace('http', 'ws')}/live`,
        'browser GET /events',
        'request GET /unlisted',
        `node null ${origin.replace('http://', '')}`,
        'browser POST /page',
        `browser CONNECT ${origin.replace('http://', '')}`,
        'browser null null',
        'browser null null',
        'browser GET /loop',
      ]);
    const out = of(log, 'request').filter((line) => String(line.reason).startsWith('left out: '));
    expect
      .soft(
        out.map((line) => `${line.outcome} ${line.method} ${String(line.url).replace(origin, '')}`),
      )
      .toEqual([
        'aborted GET https://unpkg.com/map.js',
        'aborted GET https://maps.googleapis.com/maps/api/js?key=%5Bremoved%5D',
        'aborted POST /monitoring',
      ]);
    const others = of(log, 'request').filter((line) =>
      ['failed', 'unfinished'].includes(String(line.outcome)),
    );
    expect
      .soft(
        others.map(
          (line) => `${line.outcome} ${line.source} ${String(line.url).replace(origin, '')}`,
        ),
      )
      .toEqual([
        'unfinished request /drip',
        'failed browser /broken',
        'failed request /broken',
        'failed request /broken',
        'failed browser /broken',
        ...Array<string>(8).fill('failed request /broken'),
      ]);
    // a connection after the last test has no test to fail: it is an error of the run
    expect
      .soft(
        of(log, 'error')
          .map((line) => String(line.message))
          .join(),
      )
      .toContain('after the last test: blocked');
    // the `request` fixture and the reporter name the same browser as the pages
    expect.soft([...agents]).toEqual([expect.stringMatching(/^Mozilla.* Chrome/)]);
    // nothing else reached the server, and the secret stands nowhere in what the run printed or left behind
    expect.soft(kept).toEqual([]);
    expect(received.filter((line) => !paths.some((path) => line === `GET ${path}`))).toEqual([]);
    expect(text).not.toMatch(/hidden-value|printed by a test/);
    expect(of(log, 'console').map((line) => line.text)).toEqual(
      expect.arrayContaining(['said on the page', 'Error: thrown on the page']),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
