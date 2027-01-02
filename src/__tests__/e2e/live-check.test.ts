// @vitest-environment node
// The shared browser tests and their run against the running systems (CONTRIBUTING.md, Live check), without a browser and
// with a loopback server only: the versioned files are correct, every shared test has its topic, the lint rules keep a shared spec
// to reads, and the log holds no secret. `e2e/environment-run.spec.ts` proves the run itself.
import { execFile, execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { tmpdir, type NetworkInterfaceInfo } from 'node:os';
import { join } from 'node:path';
import type { Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { ESLint } from 'eslint';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasIpv6,
  passOn,
  reachable,
  Refused,
  TimedOut,
  USER_AGENT,
} from '../../../e2e/fixtures/environment-client';
import { isApiRequest } from '../../../e2e/fixtures/environment-pace';
import EnvironmentReporter from '../../../e2e/fixtures/environment-reporter';
import {
  allowedListErrors,
  checkTestEnvironments,
  E2E_DIR,
  ENVIRONMENT_LOG,
  entryLine,
  loadAllowedRequests,
  loadRunTestEnvironments,
  NOTHING_SWITCHED_ON_EXIT_CODE,
  redactText,
  leftOut,
  redactUrl,
  refusal,
  requestRecord,
  ROOT_DIR,
  resolveEnvironmentRun,
  sharedSpecs,
  unroutedFields,
} from '../../../e2e/fixtures/test-environments';
import {
  catalogueErrors,
  LABEL_LIMIT,
  loadCatalogue,
  topic,
  topicsOf,
} from '../../../e2e/fixtures/topics';

const read = (name: string) => readFileSync(join(ROOT_DIR, name), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'live-check-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The environment of a run with the test-only configuration `config`. */
function testOnly(config: object, name = 'stand-in') {
  const file = join(dir, 'run.json');
  writeFileSync(file, JSON.stringify(config));
  return { E2E_RUN_ENVIRONMENT: name, E2E_ENVIRONMENT_TEST_CONFIG: file };
}
const LOCAL = { origin: 'http://127.0.0.1:9', specsDir: E2E_DIR, outputDir: dir };
const CLI = [
  'node_modules/@playwright/test/cli.js',
  'test',
  '-c',
  'playwright.environments.config.ts',
];

describe('test-environments.json', () => {
  it('has exactly one correct line for every shared spec', () => {
    const { errors, missing } = checkTestEnvironments(
      read('test-environments.json'),
      sharedSpecs(),
    );
    expect(errors).toEqual([]);
    expect(
      missing.map((spec) => entryLine(spec)),
      'add these lines, in the order of the names',
    ).toEqual([]);
  });

  it('names every wrong line', () => {
    const [a, b] = ['shared/a.spec.ts', 'shared/b.spec.ts'];
    const check = (...lines: string[]) =>
      checkTestEnvironments(`{\n${lines.join(',\n')}\n}\n`, [a, b]).errors;
    expect(check(entryLine(a), entryLine(b))).toEqual([]);
    expect(check(entryLine(b), entryLine(a))).toEqual([
      expect.stringContaining('must stand before'),
    ]);
    expect(check(entryLine(a), entryLine(a))).toEqual([expect.stringContaining('twice')]);
    expect(check(entryLine('shared/c.spec.ts'))).toEqual([
      expect.stringContaining('does not exist'),
    ]);
    expect(check(entryLine(a, { ci: false, dev: false, stg: false, prd: true }))).toEqual([
      expect.stringContaining('always runs in ci'),
    ]);
    expect(check(entryLine(a, { ci: true, dev: true, stg: true, prd: true }))).toEqual([
      expect.stringContaining('switched on for dev, which has no public address'),
      expect.stringContaining('switched on for stg, which has no public address'),
    ]);
    expect(check('  "shared/a.spec.ts": { "ci": true }')).toEqual([
      expect.stringContaining('not one spec on one line'),
    ]);
    expect(checkTestEnvironments('[]', []).errors[0]).toContain('one object');
    expect(checkTestEnvironments('{', []).errors[0]).toContain('no valid JSON');
  });

  it('takes a missing line as ci only in a run, with a notice, and stops at every other error', () => {
    const { entries, notices } = loadRunTestEnvironments('{\n}\n', ['shared/a.spec.ts']);
    expect(entries.get('shared/a.spec.ts')).toEqual({
      ci: true,
      dev: false,
      stg: false,
      prd: false,
    });
    expect(notices).toEqual([expect.stringContaining(entryLine('shared/a.spec.ts'))]);
    expect(() => loadRunTestEnvironments(`{\n${entryLine('shared/a.spec.ts')}\n}\n`, [])).toThrow(
      'is not correct',
    );
  });
});

describe('allowed-requests.json', () => {
  const run = { name: 'x', origin: 'https://a.test', allowed: loadAllowedRequests() };

  it('allows the listed reads of the own origin only', () => {
    expect(refusal(run, 'GET', 'https://a.test/statistics?x=1')).toBeNull();
    expect(refusal(run, 'GET', 'https://a.test/_next/static/a/b.js')).toBeNull();
    for (const [method, url] of [
      ['POST', 'https://a.test/statistics'],
      ['HEAD', 'https://a.test/statistics'],
      ['GET', 'https://a.test/me'],
      ['GET', 'https://a.test/_next/static/../../me'],
    ] as const)
      expect(refusal(run, method, url), `${method} ${url}`).toContain(
        'not in the allowed requests',
      );
    for (const url of [
      'https://b.test/statistics',
      'http://a.test/statistics',
      'https://a.test:8443/',
      'nonsense',
    ])
      expect(refusal(run, 'GET', url), url).toContain('another host');
  });

  it('refuses a list with a write, a host, a query or no reason', () => {
    const entry = { method: 'GET', path: '/a', why: 'reads a' };
    expect(
      allowedListErrors([entry, { ...entry, path: '/a/*' }, { ...entry, path: '/a*' }]),
    ).toEqual([]);
    for (const wrong of [
      { ...entry, method: 'POST' },
      { ...entry, path: 'https://b.test/a' },
      { ...entry, path: '//b.test' },
      { ...entry, path: '/a?b' },
      { ...entry, path: '/*' },
      { ...entry, path: '//b.test/*' },
      { ...entry, path: '/a*b' },
      { ...entry, why: ' ' },
      { ...entry, host: 'b.test' },
      'text',
    ])
      expect(allowedListErrors([wrong]), JSON.stringify(wrong)).toHaveLength(1);
    expect(allowedListErrors({})).toHaveLength(1);
    expect(() => loadAllowedRequests('[{}]')).toThrow('is not correct');
  });
});

describe('the run', () => {
  it('has no default environment and never mixes a test-only configuration with a real one', () => {
    for (const env of [
      {},
      { E2E_RUN_ENVIRONMENT: 'ci' },
      { E2E_RUN_ENVIRONMENT: 'develop' },
      testOnly(LOCAL, 'ci'),
    ])
      expect(() => resolveEnvironmentRun(env)).toThrow('there is no default');
    expect(() => resolveEnvironmentRun(testOnly(LOCAL, 'dev'))).toThrow('never runs as dev');
    expect(() => resolveEnvironmentRun(testOnly({ origin: 'https://21.gifts' }))).toThrow(
      /loopback origin\n.*specsDir.*\n.*outputDir.*\n.*specs/,
    );
    const prd = resolveEnvironmentRun({ E2E_RUN_ENVIRONMENT: 'prd' });
    expect([prd.origin, prd.pace]).toEqual([
      'https://21.gifts',
      { requests: 120, windowMs: 60_000 },
    ]);
    for (const name of ['dev', 'stg'])
      expect(resolveEnvironmentRun({ E2E_RUN_ENVIRONMENT: name })).toMatchObject({
        origin: '',
        specs: [],
      });
    expect(resolveEnvironmentRun(testOnly({ ...LOCAL, specs: [] })).pace).toBeNull();
  });

  it('ends with exit code 3 and says so while nothing is switched on', async () => {
    const env = {
      NODE_ENV: 'test' as const,
      PATH: process.env['PATH'],
      ...testOnly({ ...LOCAL, specs: [] }),
    };
    const [code, stdout] = await new Promise<[unknown, string]>((resolve) =>
      execFile(process.execPath, CLI, { cwd: ROOT_DIR, env }, (error, out) =>
        resolve([error?.code, out]),
      ),
    );
    expect(code).toBe(NOTHING_SWITCHED_ON_EXIT_CODE);
    expect(JSON.parse(stdout)).toMatchObject({
      type: 'run',
      environment: 'stand-in',
      result: 'nothing_switched_on',
    });
  }, 60_000);
});

describe('a request of a page', () => {
  it('is left out only when it loads a map library, reports an error or opens the event stream', () => {
    const reason = (method: string, url: string) => leftOut('https://a.test', method, url);
    expect(reason('GET', 'https://unpkg.com/x/y.js')).toContain('map library');
    expect(reason('GET', 'https://maps.googleapis.com/maps/api/js')).toContain(
      'map of a shop page',
    );
    expect(reason('POST', 'https://a.test/monitoring')).toContain('report');
    expect(reason('GET', 'https://a.test/fonds/x/payments/events')).toContain('event stream');
    for (const [method, url] of [
      ['POST', 'https://unpkg.com/x'],
      ['GET', 'http://unpkg.com/x'],
      ['GET', 'https://unpkg.com.b.test/x'],
      ['GET', 'https://a.test/monitoring'],
      ['POST', 'https://a.test/monitoring/csp'],
      ['POST', 'https://a.test/diagnostics'],
      ['POST', 'https://b.test/monitoring'],
      ['GET', 'https://a.test/fonds/x/payments'],
      ['GET', 'https://b.test/fonds/x/payments/events'],
      ['POST', 'https://a.test/fonds/x/payments/events'],
      ['GET', 'nonsense'],
    ] as const)
      expect(reason(method, url), `${method} ${url}`).toBeNull();
  });

  it('counts for the pace when it reads a list or a figure from the api', () => {
    for (const [path, counts] of [
      ['/fonds/x/summary', true],
      ['/fonds/x/payments', true],
      ['/fonds/x/payments?before=c', true],
      ['/fonds/x/payments/events', false],
      ['/fonds/x', false],
      ['/fx/spot', true],
    ] as const)
      expect(isApiRequest(`https://a.test${path}`), path).toBe(counts);
  });
});

describe('the client of the request guard', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A run on `origin` that may read `/a`. */
  const runOn = (origin: string) => ({
    name: 'x',
    origin,
    allowed: (['GET', 'HEAD'] as const).map((method) => ({ method, path: '/a', why: 'a check' })),
    specsDir: '',
    specs: [],
    outputDir: '',
    timeoutMs: 200,
    pace: null,
  });

  /** What `work` gives with the origin of a server that answers with `listener`. */
  async function withServer<T>(listener: RequestListener, work: (origin: string) => Promise<T>) {
    const server = createServer(listener);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      return await work(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }

  /** What one read of `/a` gives when a server answers it with `listener`. */
  const ask = (listener: RequestListener, method = 'GET', headers = {}) =>
    withServer(listener, (origin) =>
      passOn(runOn(origin), method, `${origin}/a`, headers).catch((error: Error) => error),
    );

  it('keeps its connections and opens at most six', async () => {
    const used = new Set<unknown>();
    await withServer(
      (request, response) => {
        used.add(request.socket);
        setTimeout(() => response.end('body'), 10);
      },
      async (origin) => {
        const read = () => passOn(runOn(origin), 'GET', `${origin}/a`);
        const first = await Promise.all(Array.from({ length: 20 }, read));
        expect(first.map(({ status }) => status)).toEqual(Array(20).fill(200));
        expect(used.size).toBe(6);
        // a read on a kept connection connects no more, so nobody measured a time for it
        expect((await read()).connect).toBeNull();
        expect(used.size).toBe(6);
      },
    );
  });

  it('gives an answer on a kept connection the limit of a read, not that of an unused one', async () => {
    const used = new Set<unknown>();
    await withServer(
      (request, response) => {
        setTimeout(() => response.end('body'), used.has(request.socket) ? 4_500 : 0);
        used.add(request.socket);
      },
      async (origin) => {
        const run = { ...runOn(origin), timeoutMs: 10_000 };
        await passOn(run, 'GET', `${origin}/a`);
        expect(await passOn(run, 'GET', `${origin}/a`)).toMatchObject({
          status: 200,
          connect: null,
        });
        expect(used.size).toBe(1);
      },
    );
  }, 15_000);

  it('names the address that gave no connection within the limit', async () => {
    // it takes the connection, but never answers the start of TLS
    const server = net.createServer(() => undefined);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const at = `127.0.0.1:${(server.address() as AddressInfo).port}`;
    const read = passOn(runOn(`https://${at}`), 'GET', `https://${at}/a`);
    const error: unknown = await read.catch((reason) => reason);
    server.close();
    expect(error).toBeInstanceOf(TimedOut);
    expect((error as Error).message).toMatch(/ \(no connection, after \d+ ms\)$/);
    expect((error as Error).message).toContain(`no answer within 200 ms from ${at} (`);
  });

  it('asks for 2 s per address and names every address that refused', async () => {
    const connect = vi.spyOn(net.Socket.prototype, 'connect');
    // a port nobody listens on any more
    const port = await withServer(
      () => undefined,
      async (origin) => new URL(origin).port,
    );
    const found = ['127.0.0.1', '127.0.0.2'].map((address) => ({ address, family: 4 }));
    const answer = (_name: string, _options: object, callback: (...result: unknown[]) => void) =>
      callback(null, found);
    vi.spyOn(dns, 'lookup').mockImplementation(answer as unknown as typeof dns.lookup);
    const origin = `http://a.test:${port}`;
    const run = { ...runOn(origin), timeoutMs: 5_000 };
    const error: unknown = await passOn(run, 'GET', `${origin}/a`).catch((reason) => reason);
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as Error).message.replace(/\d+ ms/, 'n ms')).toBe(
      `connect ECONNREFUSED 127.0.0.1:${port} | connect ECONNREFUSED 127.0.0.2:${port} (no connection, after n ms)`,
    );
    expect((connect.mock.calls as unknown[]).flat(2)).toContainEqual(
      expect.objectContaining({ autoSelectFamilyAttemptTimeout: 2_000 }),
    );
  });

  it('leaves out the IPv6 addresses only on a machine that cannot reach them', () => {
    const [four, six] = [
      { address: '192.0.2.1', family: 4 },
      { address: '2001:db8::1', family: 6 },
    ];
    expect(reachable([six, four], false)).toEqual([four]);
    expect(reachable([six, four], true)).toEqual([six, four]);
    expect(reachable([six], false)).toEqual([six]);
    const has = (address: string, internal = false) =>
      hasIpv6({ x: [{ address, family: 'IPv6', internal } as NetworkInterfaceInfo] });
    expect([has('2001:db8::5'), has('fe80::1'), has('::1', true), hasIpv6({})]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('measures an answer and names the browser when the request does not', async () => {
    const seen: unknown[] = [];
    const answer: RequestListener = (request, response) => {
      seen.push(request.headers['user-agent']);
      response.end('body');
    };
    expect(await ask(answer)).toMatchObject({ status: 200, size: 4, wait: expect.any(Number) });
    expect(await ask(answer, 'HEAD', { 'user-agent': 'own' })).toMatchObject({
      status: 200,
      size: 0,
    });
    expect(seen).toEqual([USER_AGENT, 'own']);
  });

  it('says what went wrong', async () => {
    const silent = await ask(() => undefined);
    expect(silent).toBeInstanceOf(TimedOut);
    expect((silent as Error).message).toMatch(
      /^no answer within 200 ms \(connected, no answer, after \d+ ms\)$/,
    );
    expect(await ask((request) => request.socket.destroy())).toMatchObject({
      code: 'ECONNRESET',
      message: expect.stringMatching(
        /^socket hang up \(ECONNRESET\) \(connected, no answer, after \d+ ms\)$/,
      ),
    });
    const cut: RequestListener = (request, response) => {
      response.writeHead(200, { 'content-length': '9' }).write('half');
      setTimeout(() => request.socket.destroy(), 50);
    };
    expect(await ask(cut)).toMatchObject({
      code: 'ECONNRESET',
      message: expect.stringContaining('(the answer 200 had begun, after '),
    });
    const broken: RequestListener = (_request, response) =>
      void response.writeHead(200, { 'content-encoding': 'gzip' }).end('no gzip');
    expect(await ask(broken)).toMatchObject({ code: 'Z_DATA_ERROR' });
    expect(await ask(() => undefined, 'POST')).toBeInstanceOf(Refused);
  });

  it('takes a request no route saw as aborted only when it is on the list', () => {
    const run = { name: 'x', origin: 'https://a.test', allowed: loadAllowedRequests() };
    expect(unroutedFields(run, 'GET', 'https://a.test/statistics').outcome).toBe('aborted');
    expect(unroutedFields(run, 'POST', 'https://a.test/statistics').outcome).toBe('unchecked');
    expect(unroutedFields(run, 'GET', 'https://b.test/').outcome).toBe('unchecked');
    expect(unroutedFields(run, 'POST', 'https://a.test/monitoring').outcome).toBe('aborted');
  });
});

describe('the reporter', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** A reporter of a run on an address nobody answers, with what it prints. */
  function reporter() {
    for (const [name, value] of Object.entries(testOnly({ ...LOCAL, specs: [] })))
      vi.stubEnv(name, value);
    const [out, err]: [string[], string[]] = [[], []];
    vi.spyOn(process.stdout, 'write').mockImplementation((text) => out.push(String(text)) > 0);
    vi.spyOn(process.stderr, 'write').mockImplementation((text) => err.push(String(text)) > 0);
    const lines = () =>
      out.map((line) => JSON.parse(line) as { type: string } & Record<string, unknown>);
    return { subject: new EnvironmentReporter(), lines, err };
  }
  const testCase = (title: string) =>
    ({
      title,
      titlePath: () => ['', 'a.spec.ts', title],
      location: { file: 'a.spec.ts' },
      annotations: [],
    }) as unknown as TestCase;
  const result = (attachments: object[], status = 'passed') =>
    ({
      status,
      startTime: new Date(0),
      duration: 100,
      attachments,
      errors: [],
    }) as unknown as TestResult;
  const guardLog = {
    name: ENVIRONMENT_LOG,
    body: Buffer.from('{"records":[],"violations":[],"waited":40}'),
  };
  const passed = { status: 'passed', startTime: new Date(0), duration: 1 } as const;

  it('fails a run without its version, with a test without a log and with one that never ended', async () => {
    const { subject, lines, err } = reporter();
    const [logged, bare, skipped, lost] = ['logged', 'bare', 'skipped', 'lost'].map(testCase) as [
      TestCase,
      TestCase,
      TestCase,
      TestCase,
    ];
    subject.onBegin({}, { allTests: () => [logged, bare, skipped, lost] } as unknown as Suite);
    subject.onTestEnd(logged, result([guardLog]));
    subject.onTestEnd(bare, result([]));
    subject.onTestEnd(skipped, result([], 'skipped'));
    subject.onError({ message: 'stopped, token=hidden-value' });
    expect(await subject.onEnd(passed)).toEqual({ status: 'failed' });
    const run = lines().at(-1)!;
    expect(run).toMatchObject({
      type: 'run',
      result: 'failed',
      app_version: null,
      api_version: null,
      artifacts: null,
    });
    expect(run['problems']).toEqual([
      '"a.spec.ts > bare" has no log of the request guard',
      'stopped, token=[removed]',
      expect.stringMatching(/^no app version: /),
      '1 tests never ended',
    ]);
    expect(lines().filter(({ type }) => type === 'request')).toEqual([
      expect.objectContaining({ source: 'reporter', outcome: 'failed' }),
    ]);
    // a test begins after the wait of the pace
    const [waited, unpaced] = lines().filter(({ type }) => type === 'test');
    expect(waited).toMatchObject({
      start: new Date(40).toISOString(),
      waited_ms: 40,
      duration_ms: 100,
    });
    expect(unpaced).toMatchObject({
      start: new Date(0).toISOString(),
      waited_ms: 0,
      duration_ms: 100,
    });
    expect(err.join('')).toContain('1 tests never ended');
  });

  it('writes nothing after the line of the run, also when its time limit stopped a test', async () => {
    const { subject, lines } = reporter();
    const stopped = testCase('stopped');
    subject.onBegin({}, { allTests: () => [stopped] } as unknown as Suite);
    expect(await subject.onEnd({ ...passed, status: 'timedout' })).toEqual({ status: 'timedout' });
    subject.onTestEnd(stopped, result([guardLog], 'interrupted'));
    subject.onError({ message: 'late' });
    expect(lines().at(-1)).toMatchObject({ type: 'run', result: 'timedout' });
  });

  it('writes the error of a failed test without the call log, which can quote the page', () => {
    const { subject, lines } = reporter();
    const message =
      'locator.click: Timeout 60000ms exceeded.\n\u001b[2mCall log:\u001b[22m\n  - <h3>a shop</h3> intercepts\n';
    const failed = { ...result([guardLog], 'failed'), errors: [{ message }] } as TestResult;
    subject.onTestEnd(testCase('failed'), failed);
    expect(lines()[0]!['error']).toBe('locator.click: Timeout 60000ms exceeded.');
  });

  it('names the open step and the requests without an answer in the error of a failed test', () => {
    const { subject, lines } = reporter();
    const request = (outcome: 'failed' | 'timed_out' | 'finished', path: string, reason: string) =>
      requestRecord({
        source: 'browser',
        method: 'GET',
        url: `https://a.test${path}`,
        outcome,
        reason,
      });
    const log = (records: object[]) => ({
      name: ENVIRONMENT_LOG,
      body: Buffer.from(JSON.stringify({ records, violations: [], waited: 0 })),
    });
    const errors = [
      { message: 'Test timeout of 60000ms exceeded.' },
      { message: 'Error: page.waitForResponse: Test timeout of 60000ms exceeded.' },
    ];
    const records = [
      request('failed', '/session', 'connect ETIMEDOUT 192.0.2.1:443'),
      request('finished', '/b', ''),
      request('timed_out', '/c', 'no answer within 30000 ms'),
    ];
    subject.onTestEnd(testCase('red'), { ...result([log(records)], 'timedOut'), errors });
    // a test that passed has no error, whatever its requests did
    subject.onTestEnd(testCase('green'), result([log(records)]));
    const many = Array.from({ length: 7 }, (_, index) => request('failed', `/${index}`, 'gone'));
    subject.onTestEnd(testCase('down'), { ...result([log(many)], 'failed'), errors: [errors[0]!] });
    const [red, green, down] = lines().filter(({ type }) => type === 'test');
    expect(red!['error']).toBe(
      [
        errors[0]!.message,
        errors[1]!.message,
        'No answer to GET https://a.test/session: connect ETIMEDOUT 192.0.2.1:443',
        'No answer to GET https://a.test/c: no answer within 30000 ms',
      ].join('\n'),
    );
    expect(green!['error']).toBeNull();
    expect(String(down!['error']).split('\n').slice(-2)).toEqual([
      'No answer to GET https://a.test/4: gone',
      '2 more requests without an answer',
    ]);
  });

  it('removes the files of a failed test, and only those of the run', () => {
    const { subject } = reporter();
    const versioned = `${dir}-versioned.png`;
    const path = join(dir, 'error-context.md');
    for (const file of [versioned, path]) writeFileSync(file, 'token=hidden-value');
    const files = [versioned, path].map((file) => ({ name: 'a file', path: file }));
    subject.onTestEnd(testCase('failed'), result([guardLog, ...files], 'failed'));
    expect([versioned, path].map((file) => existsSync(file))).toEqual([true, false]);
    rmSync(versioned);
  });
});

describe('the log', () => {
  it('holds no secret', () => {
    expect(redactUrl('https://u:p@a.test/x?q=1&api_key=abc#frag')).toBe(
      'https://a.test/x?q=1&api_key=%5Bremoved%5D',
    );
    expect(redactText('Navigate to https://u:p@a.test/x?q=1 failed')).toBe(
      'Navigate to https://a.test/x?q=1 failed',
    );
    expect(redactText('{"session_token": "abc", "b": 1}')).toBe('{"session_token": [removed]');
    expect(redactText('at https://u:p@a.test/x?otp=123 now')).toBe(
      'at https://a.test/x?otp=[removed]',
    );
    expect(redactText('sent Bearer abc.def')).toBe('sent Bearer [removed]');
    expect(redactText(`got eyJhbGciOiJI.${'a'.repeat(9)}.b here`)).toBe('got [removed] here');
    expect(redactUrl('no address, token=1')).toBe('no address, token=[removed]');
    // a secret under a harmless name, in a path, and in the address of a WebSocket
    const jwt = `eyJhbGciOiJI.${'a'.repeat(9)}.b`;
    for (const value of [
      jwt,
      'Bearer%20abc.def',
      'a.b%40c.test',
      'https%3A%2F%2Fb.test%2F%3Fotp%3D123',
    ])
      expect(redactUrl(`https://a.test/x?q=1&next=${value}`), value).toBe(
        'https://a.test/x?q=1&next=%5Bremoved%5D',
      );
    expect(redactUrl(`https://a.test/x/${jwt}/a.b@c.test`)).toBe(
      'https://a.test/x/[removed]/[removed]',
    );
    expect(redactText('sent to a.b@c.test, then wss://u:p@a.test/x?key=1')).toBe(
      'sent to [removed], then wss://a.test/x?key=[removed]',
    );
    // addresses joined to one word, plain and encoded
    for (const joint of ['%2C', '%20', '%0A', '+', '-', '_', ',', ''])
      expect(redactText(`to a@b.test${joint}c%40d.test.`), joint).not.toMatch(/a@b|c%40d/);
    expect(redactUrl('https://a.test/x/a@b.test%2Cc@d.test')).toBe('https://a.test/x/[removed]');
    expect(redactText('open wss://u:p@a.test/x now')).toBe('open wss://a.test/x now');
  });

  it('names no shop, note or member', () => {
    const npub = `npub1${'q'.repeat(58)}`;
    const id = '5d2c0a52-7f4e-4f0a-9d55-0f3c3f0b6a11';
    expect(redactUrl(`https://a.test/${npub}?_rsc=1`)).toBe('https://a.test/[removed]?_rsc=1');
    expect(redactUrl(`https://a.test/messages/${id}/photo.jpg`)).toBe(
      'https://a.test/messages/[removed]/photo.jpg',
    );
    expect(redactUrl('https://a.test/l/5d2c0a52')).toBe('https://a.test/l/[removed]');
    expect(redactText(`Navigate to "/${npub}", then "/l/5d2c0a52"`)).toBe(
      'Navigate to "/[removed]", then "/l/[removed]"',
    );
  });

  it('looks for a mail address in a long word once, not from each of its letters', () => {
    // with the square of the length this takes half a minute, far above the limit of a test
    const long = 'w'.repeat(200_000);
    expect(redactText(`${long} a.b@c.test ${long}`)).toBe(`${long} [removed] ${long}`);
  });

  it('has every key in every request line, and null for a time nobody measured', () => {
    const line = requestRecord({
      source: 'browser',
      method: 'GET',
      url: 'https://a.test/',
      outcome: 'blocked',
    });
    const keys =
      'type source method url status size start connect_ms wait_ms download_ms total_ms slow timing outcome reason';
    expect(Object.keys(line)).toEqual(keys.split(' '));
    expect(line).toMatchObject({ wait_ms: null, slow: null, timing: 'none' });
    const times = { start: 0, connect: 1.26, wait: 90, download: 9, total: 100.04 };
    const answer = { status: 200, headers: {}, body: Buffer.from(''), size: 0, ...times };
    expect(
      requestRecord({
        source: 'browser',
        method: 'GET',
        url: 'https://a.test/',
        outcome: 'finished',
        answer,
      }),
    ).toMatchObject({ connect_ms: 1.3, wait_ms: 90, total_ms: 100, slow: true, timing: 'guard' });
  });
});

describe('the topics', () => {
  interface Listed {
    specs?: { title: string; tests: { annotations: { type: string; description?: string }[] }[] }[];
    suites?: Listed[];
  }

  it('of every shared test are complete, in plain words and within the limits, in a run with a time limit', () => {
    const report = execFileSync(process.execPath, [...CLI, '--list', '--reporter=json'], {
      cwd: ROOT_DIR,
      env: {
        NODE_ENV: 'test' as const,
        PATH: process.env['PATH'],
        ...testOnly({ ...LOCAL, specs: sharedSpecs() }),
      },
      encoding: 'utf8',
    });
    const specsOf = (
      suite: Listed,
    ): { title: string; annotations: { type: string; description?: string }[] }[] => [
      ...(suite.specs ?? []).map(({ title, tests }) => ({
        title,
        annotations: tests[0]!.annotations,
      })),
      ...(suite.suites ?? []).flatMap(specsOf),
    ];
    const listed = JSON.parse(report) as Listed & { config: { globalTimeout: number } };
    // the machine of the live check stops a run after 200 s, without its last line
    expect(listed.config.globalTimeout).toBe(180_000);
    const tests = specsOf(listed);
    expect(tests.length).toBeGreaterThanOrEqual(sharedSpecs().length);
    const { topics, errors } = topicsOf(tests);
    expect(errors).toEqual([]);
    expect(catalogueErrors(loadCatalogue(), topics.values())).toEqual([]);
  }, 60_000);

  const catalogue = [
    { area: 'A', groups: ['One', 'Two'] },
    { area: 'B', groups: ['One'] },
  ];
  const named = (area: string, group: string, label: string) => ({
    title: label,
    annotations: [topic(area, group, label).annotation],
  });

  it('count area, group and test from 1', () => {
    const tests = [
      named('B', 'One', 'It works'),
      named('A', 'Two', 'It opens'),
      named('A', 'Two', 'It closes'),
    ];
    const { topics, errors } = topicsOf(tests, catalogue);
    expect(errors).toEqual([]);
    expect(tests.map((test) => topics.get(test)!.order)).toEqual([2001001, 1002001, 1002002]);
    expect(topics.get(tests[0]!)).toEqual({
      area: 'B',
      group: 'One',
      label: 'It works',
      order: 2001001,
    });
  });

  it('name what is wrong', () => {
    const errorsOf = (...tests: Parameters<typeof topicsOf>[0][number][]) =>
      topicsOf(tests, catalogue).errors;
    expect(errorsOf({ title: 'bare', annotations: [] })).toEqual([
      expect.stringContaining('names 0 topics'),
    ]);
    expect(errorsOf(named('B', 'Two', 'It works'))).toEqual([
      expect.stringContaining('does not have'),
    ]);
    expect(errorsOf(named('C', 'One', 'It works'))).toEqual([
      expect.stringContaining('does not have'),
    ]);
    expect(errorsOf(named('A', 'One', 'It works'), named('A', 'One', 'It works'))).toEqual([
      expect.stringContaining('twice'),
    ]);
    expect(errorsOf(named('A', 'One', `It ${'x'.repeat(LABEL_LIMIT)}`))).toEqual([
      expect.stringContaining('longer'),
    ]);
    for (const label of [
      '/login opens',
      'Page login.spec.ts opens',
      'Switch some_name is on',
      'opens',
    ])
      expect(errorsOf(named('A', 'One', label)), label).toEqual([
        expect.stringContaining('plain words'),
      ]);
    const eleven = Array.from({ length: 11 }, (_, index) =>
      named('A', 'One', `Number ${index} works`),
    );
    expect(errorsOf(...eleven)).toEqual([expect.stringContaining('11 tests')]);
    const groups = Array.from({ length: 11 }, (_, index) => `G${index}`);
    expect(catalogueErrors([{ area: 'A', groups }], [])).toHaveLength(12);
    expect(catalogueErrors([...catalogue, { area: 'A', groups: ['X', 'X'] }], [])).toEqual(
      expect.arrayContaining([
        'an area stands twice',
        '"A" has a group twice',
        '"A / X" has no test',
      ]),
    );
  });
});

describe('the lint rules of a shared spec', () => {
  it('hold in every shared spec', async () => {
    // `next lint` reads `src/` only
    const results = await new ESLint({ cwd: ROOT_DIR }).lintFiles(['e2e/shared']);
    expect(results.length).toBe(sharedSpecs().length);
    expect(results.flatMap(({ messages }) => messages.map(({ message }) => message))).toEqual([]);
  }, 60_000);

  it('refuse what goes around the request guard', async () => {
    const eslint = new ESLint({ cwd: ROOT_DIR });
    const lint = async (code: string) => {
      const [result] = await eslint.lintText(`${code}\n`, {
        filePath: join(E2E_DIR, 'shared', 'example.spec.ts'),
      });
      return result!.messages.map((message) => message.ruleId);
    };
    const good =
      "import { test } from '../fixtures/environment';\ntest('x', async ({ page }) => void page.goto('/'));";
    expect(await lint(good)).toEqual([]);
    for (const [code, rule] of [
      ["import { test } from '@playwright/test';\ntest('x', () => {});", 'no-restricted-imports'],
      ["import { test } from '../camera';\ntest('x', () => {});", 'no-restricted-imports'],
      ["import net from 'node:net';\nString(net);", 'no-restricted-imports'],
      ["await fetch('/');", 'no-restricted-globals'],
      ['process.exit();', 'no-restricted-globals'],
      ["await import('../camera');", 'no-restricted-syntax'],
      ["export const a = (page) => page.route('**', () => {});", 'no-restricted-syntax'],
      ['export const a = ({ browser }) => String(browser);', 'no-restricted-syntax'],
      ["export const a = { storageState: 'x' };", 'no-restricted-syntax'],
      ["export const a = (page) => page['route']('**', () => {});", 'no-restricted-syntax'],
      ['export const a = (type) => type.launch();', 'no-restricted-syntax'],
      ["export const a = (() => {}).constructor('return 1');", 'no-restricted-syntax'],
      ["new SharedWorker('/w.js');", 'no-restricted-globals'],
      ['global.fetch();', 'no-restricted-globals'],
      ["Reflect.get({}, 'x');", 'no-restricted-globals'],
      ["export const a = (page) => page[`route`]('**', () => {});", 'no-restricted-syntax'],
      ['export const a = ({ [`browser`]: b }) => String(b);', 'no-restricted-syntax'],
      [
        "export const a = (page) => page[`route` as 'route']('**', () => {});",
        'no-restricted-syntax',
      ],
    ] as const)
      expect(await lint(code), code).toEqual([rule]);
  });
});
