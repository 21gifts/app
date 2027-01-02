/**
 * Measures inside the container of measure.mjs: it starts the built app, sends
 * the request of every route handler once and opens every page once, and prints
 * a record for each (update.mjs) and `refused <name>: …` for one that did not
 * do its work. The first request and the first page go unmeasured once before:
 * they would carry the start of the server and of the browser.
 *
 * - Handler: from sending the request until the whole answer is there, or the
 *   first event of a stream. The api behind it is a stand-in that answers at once.
 * - Page: the largest contentful paint, from the start of the navigation, in a
 *   new browser profile without a cache. The api behind it is e2e/mock-api.mjs.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { endpointFiles, screenFiles } from '../check-handbook.mjs';
import { isAnswer } from './update.mjs';
import { API_PORT, requestOf, visitOf } from './visits.mjs';

const APP = 'http://localhost:3000';
const API = `http://127.0.0.1:${API_PORT}`;
const LIMIT_MS = 10_000;
/** A page is loaded when its largest paint did not change for this time. */
const REST_MS = 700;

/** The steps of the setup of a member and the field each fills. */
const STEPS = ['name', 'username', 'rules'];
const FIELD_OF = { name: 'name', username: 'username', rules: 'rulesAgreedAt' };

/** Without arguments every page and handler. */
const names = process.argv.slice(2);
const asks = (name) => !names.length || names.includes(name);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts a program; `stop` ends it with everything it started. */
async function start(command, health) {
  const child = spawn('bash', ['-c', command], { detached: true, stdio: 'ignore' });
  const until = Date.now() + 60_000;
  const isUp = () =>
    fetch(health).then(
      ({ ok }) => ok,
      () => false,
    );
  while (!(await isUp())) {
    if (Date.now() > until) throw new Error(`${command} did not start`);
    await sleep(100);
  }
  return { stop: () => process.kill(-child.pid, 'SIGKILL') };
}

const record = (name, started, ms, status) =>
  console.log(`response-time ${started.toISOString()} ${ms.toFixed(3)}ms ${status} ${name}`);
const refuse = (name, reason) => console.log(`refused ${name}: ${reason}`);

/** Sends the request and gives the status, the answer and the time it took. */
function send({ method, path, body }) {
  return new Promise((resolve, reject) => {
    const headers = { authorization: 'Bearer session' };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(body);
    }
    const started = new Date();
    const from = performance.now();
    const request = http.request(`${APP}${path}`, { method, headers }, (response) => {
      const chunks = [];
      const isStream = response.headers['content-type']?.startsWith('text/event-stream');
      const finish = () =>
        resolve({
          started,
          ms: performance.now() - from,
          status: response.statusCode,
          text: Buffer.concat(chunks).toString('utf8'),
        });
      response.on('data', (chunk) => {
        chunks.push(chunk);
        if (!isStream) return;
        // A stream stays open: its first event is what the visitor waits for.
        finish();
        request.destroy();
      });
      response.on('end', finish);
    });
    request.setTimeout(LIMIT_MS, () => request.destroy(new Error('no answer in time')));
    request.on('error', reject);
    request.end(body);
  });
}

async function measureHandlers() {
  let answer = {};
  let events;
  let asked = 0;
  const api = http.createServer((request, response) => {
    asked += 1;
    request.resume();
    if (events !== undefined && request.url.endsWith('/events')) {
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.write(events);
      return;
    }
    const image = Buffer.isBuffer(answer);
    response.writeHead(200, { 'content-type': image ? 'image/jpeg' : 'application/json' });
    response.end(image ? answer : JSON.stringify(answer));
  });
  await new Promise((resolve) => api.listen(API_PORT, '127.0.0.1', resolve));
  let isWarm = false;
  for (const name of endpointFiles().keys()) {
    if (!asks(name)) continue;
    const request = requestOf(name);
    ({ answer, events } = request);
    try {
      if (!isWarm) await send(request);
      isWarm = true;
      asked = 0;
      const { started, ms, status, text } = await send(request);
      if (!isAnswer({ status, endpoint: name })) refuse(name, `${status} ${text.slice(0, 200)}`);
      else record(name, started, ms, status);
      if (!asked) console.log(`note ${name}: answered without the api`);
    } catch (error) {
      refuse(name, error.message);
    }
  }
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
}

/** A new member of this rank, with a wallet that can receive, and the token of the session. */
async function sessionOf(role) {
  const post = async (path, options) => {
    const response = await fetch(`${API}${path}`, { method: 'POST', ...options });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  };
  const { token } = await post('/e2e/role-session', {
    body: JSON.stringify({ role, name: 'Ada' }),
  });
  const headers = { authorization: `Bearer ${token}` };
  return { token, account: await post('/e2e/wallet-verified', { headers }) };
}

/** Keeps the time of the largest paint so far. */
function observePaint() {
  new PerformanceObserver((list) => {
    for (const { startTime } of list.getEntries()) window.largestPaint = startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
}

/** The time of the largest paint once it is at rest. */
async function paintOf(page) {
  const until = Date.now() + LIMIT_MS;
  let last;
  let since = Date.now();
  while (Date.now() < until) {
    const paint = await page.evaluate(() => window.largestPaint).catch(() => undefined);
    if (paint !== last) [last, since] = [paint, Date.now()];
    if (last !== undefined && Date.now() - since > REST_MS) return last;
    await sleep(50);
  }
  throw new Error('no paint at rest in time');
}

async function measurePages() {
  // As in playwright.config.ts.
  const browser = await chromium.launch({ args: ['--no-zygote'] });
  try {
    const pages = [...screenFiles().keys()].filter(asks);
    for (const [index, name] of [...pages.slice(0, 1), ...pages].entries()) {
      const visit = visitOf(name);
      const context = await browser.newContext({ locale: 'en-US' });
      try {
        if (visit.role) {
          const { token, account } = await sessionOf(visit.role);
          visit.path = visit.path.replace('{viewKey}', account.viewKey);
          visit.lands = visit.lands.replace('{viewKey}', account.viewKey);
          await context.addInitScript((value) => {
            localStorage.setItem('21gifts.session', value);
          }, token);
          const { setup } = visit;
          if (setup) {
            // The mock api has no member in the middle of the setup.
            const open = STEPS.slice(STEPS.indexOf(setup));
            const without = Object.fromEntries(open.map((step) => [FIELD_OF[step], null]));
            visit.answers['/me'] = { ...account, ...without, setup, missing: open };
          }
        }
        for (const [path, json] of Object.entries(visit.answers)) {
          await context.route(
            ({ pathname }) => pathname === path,
            (route) =>
              route.request().method() === 'GET' ? route.fulfill({ json }) : route.continue(),
          );
        }
        await context.addInitScript(observePaint);
        const page = await context.newPage();
        const started = new Date();
        const response = await page.goto(`${APP}${visit.path}`, { timeout: LIMIT_MS });
        const paint = await paintOf(page);
        if (index === 0) continue;
        const landed = new URL(page.url()).pathname;
        const whole = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
        const text = whole.slice(0, 160);
        if (landed !== visit.lands) refuse(name, `ended at ${landed}: ${text}`);
        else if (!whole.includes(visit.shows)) refuse(name, `without its record: ${text}`);
        else if (!isAnswer({ status: response.status(), endpoint: name })) {
          refuse(name, `${response.status()}: ${text}`);
        } else record(name, started, paint, response.status());
        console.log(`page ${name}: ${text}`);
      } catch (error) {
        refuse(name, error.message.split('\n')[0]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

const app = await start('npm run start:standalone', `${APP}/healthz`);
try {
  await measureHandlers();
  const api = await start('node e2e/mock-api.mjs', `${API}/healthz`);
  try {
    await measurePages();
  } finally {
    api.stop();
  }
} finally {
  app.stop();
}
