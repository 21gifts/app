// The only way out of the Node processes of a run against a running system (CONTRIBUTING.md, Live check): `passOn` sends one
// checked read and measures it. It connects as a browser does (`CONNECTIONS`), sends every read once, and an error says
// which address did not answer and how far the read came. `closeNetwork` closes every other TCP and TLS connection of
// the process at `net.Socket#connect`, which http, https, `fetch`, `WebSocket` and Playwright's own request client use;
// Playwright reaches its browser and its runner over pipes.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import zlib from 'node:zlib';
import { devices } from '@playwright/test';
import { noteRequest } from './environment-pace';
import { refusal, type Answer, type EnvironmentRun } from './test-environments';

/** What a request names that the browser did not send itself: the run's own browser (playwright.environments.config.ts). */
export const USER_AGENT = devices['Desktop Chrome'].userAgent;

export class Refused extends Error {}
export class TimedOut extends Error {}

let passing = false;
let closed = false;

/** Refuses every connection `passOn` does not open itself; `onRefused` gets where it was going. */
export function closeNetwork(onRefused: (target: string) => void): void {
  if (closed) return;
  closed = true;
  const connect = net.Socket.prototype.connect as (
    this: net.Socket,
    ...args: unknown[]
  ) => net.Socket;
  net.Socket.prototype.connect = function guarded(this: net.Socket, ...args: unknown[]) {
    if (passing) return connect.apply(this, args);
    const [first] = args.flat() as [
      { host?: string; port?: number; path?: string } | number | string,
    ];
    const target =
      typeof first === 'object'
        ? (first.path ?? `${first.host ?? 'localhost'}:${first.port}`)
        : `${first}`;
    onRefused(target);
    throw new Refused(`Blocked a connection to ${target}: only the request guard sends requests`);
  } as typeof net.Socket.prototype.connect;
}

/** Whether the machine has an IPv6 address that reaches further than itself and its own link. */
export const hasIpv6 = (interfaces = os.networkInterfaces()): boolean =>
  Object.values(interfaces).some((addresses) =>
    addresses?.some(
      ({ family, internal, address }) =>
        family === 'IPv6' && !internal && !/^fe[89ab]/i.test(address),
    ),
  );

/** The addresses of a name the machine can reach: without IPv6 only the others, unless there are no others. */
export function reachable(addresses: dns.LookupAddress[], ipv6 = hasIpv6()): dns.LookupAddress[] {
  const others = addresses.filter(({ family }) => family !== 6);
  return ipv6 || others.length === 0 ? addresses : others;
}

const lookup: net.LookupFunction = (name, options, callback) =>
  dns.lookup(name, options, (error, found, family) =>
    callback(error, Array.isArray(found) ? reachable(found) : found, family),
  );

/**
 * How the reads connect. With Node's defaults each address of a name got 250 ms, the last one as well when an IPv6 address
 * came after it that the machine cannot reach. A lost SYN is sent again after 1 s only, so one lost SYN to each IPv4
 * address ended a read after half a second, with an `AggregateError` without a message. A browser waits for the second SYN.
 */
const CONNECTIONS = {
  lookup,
  /** What an address gets before the next one is tried: enough for a second SYN. The last one gets the rest of the limit. */
  autoSelectFamilyAttemptTimeout: 2_000,
  keepAlive: true,
  /** As many as a browser opens to one host over HTTP/1.1. */
  maxSockets: 6,
  /**
   * An unused connection is closed after this time, before a server does it: that of Next.js waits 5 s. A read on a
   * connection the server closes all the same fails; it is not sent again.
   */
  timeout: 4_000,
};

/** The addresses each connection tried, in order: at the limit of a read Node's own error does not name them. */
const tried = new WeakMap<net.Socket, string[]>();

/** Lets exactly the connections of `agent` pass: it also opens one later, for a read that waited for a free one. */
function letPass<Agent extends http.Agent>(agent: Agent): Agent {
  const own = agent as unknown as { createConnection: (...args: unknown[]) => net.Socket };
  const open = own.createConnection;
  own.createConnection = (...args) => {
    passing = true;
    try {
      const socket = open.apply(agent, args);
      const addresses: string[] = [];
      tried.set(socket, addresses);
      socket.on('connectionAttempt', (ip: string, port: number) => addresses.push(`${ip}:${port}`));
      return socket;
    } finally {
      passing = false;
    }
  };
  return agent;
}
const agents = {
  http: letPass(new http.Agent(CONNECTIONS)),
  https: letPass(new https.Agent(CONNECTIONS)),
};

/** What went wrong in words, with the attempt at each address when no address of a name answered. */
function errorText(error: Error): string {
  if (error instanceof AggregateError) return (error.errors as Error[]).map(errorText).join(' | ');
  const { code } = error as NodeJS.ErrnoException;
  return code === undefined || error.message.includes(code)
    ? error.message
    : `${error.message} (${code})`;
}

const DECODERS: Record<string, (body: Buffer) => Buffer> = {
  gzip: zlib.gunzipSync,
  deflate: zlib.inflateSync,
  br: zlib.brotliDecompressSync,
};
/** Headers of one connection, never passed on; the body handed on is decoded. */
const HOP_HEADERS = [
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-length',
  'content-encoding',
  'host',
];

/** Sends one read of the run's allowed list, once, and measures it; never follows a redirect. */
export function passOn(
  run: EnvironmentRun,
  method: string,
  url: string,
  given: Record<string, string> = {},
): Promise<Answer> {
  const reason = refusal(run, method, url);
  if (reason !== null) return Promise.reject(new Refused(reason));
  const headers = Object.fromEntries(
    Object.entries(given).filter(
      ([name]) => !name.startsWith(':') && !HOP_HEADERS.includes(name.toLowerCase()),
    ),
  );
  headers['user-agent'] ??= USER_AGENT;
  headers['accept-encoding'] = Object.keys(DECODERS).join(', ');
  noteRequest(run, url);
  return new Promise((resolve, reject) => {
    // both start again when the read has its connection: the wait for a free one is no time of the server
    let start = Date.now();
    let began = performance.now();
    let connected: number | null = null;
    let sent: number | null = null;
    let progress = 'no connection';
    let failed = false;
    const fail = (error: Error) => {
      // the request and its answer can both report the same error
      if (failed) return;
      failed = true;
      const took = Math.round(performance.now() - began);
      error.message = `${errorText(error)} (${progress}, after ${took} ms)`;
      reject(error);
    };
    const receive = (response: http.IncomingMessage) => {
      const first = performance.now();
      const chunks: Buffer[] = [];
      progress = `the answer ${response.statusCode} had begun`;
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('error', fail);
      response.on('end', () => {
        const end = performance.now();
        const raw = Buffer.concat(chunks);
        try {
          resolve({
            status: response.statusCode!,
            headers: Object.fromEntries(
              Object.entries(response.headers)
                .filter(([name]) => !HOP_HEADERS.includes(name))
                .map(([name, value]) => [name, Array.isArray(value) ? value.join('\n') : value!]),
            ),
            // the answer to a HEAD names an encoding but has no body
            body:
              raw.length > 0
                ? (DECODERS[response.headers['content-encoding'] ?? '']?.(raw) ?? raw)
                : raw,
            size: raw.length,
            start,
            connect: connected === null ? null : connected - began,
            wait: sent === null ? null : first - sent,
            download: end - first,
            total: end - began,
          });
        } catch (error) {
          fail(error as Error);
        }
      });
    };
    const secure = url.startsWith('https:');
    const outgoing = (secure ? https : http).request(
      url,
      { method, headers, agent: secure ? agents.https : agents.http, timeout: run.timeoutMs },
      receive,
    );
    outgoing.on('socket', (socket) => {
      start = Date.now();
      began = performance.now();
      if (!socket.connecting) {
        progress = 'no answer on a kept connection';
        return;
      }
      socket.once(secure ? 'secureConnect' : 'connect', () => {
        connected = performance.now();
        progress = 'connected, no answer';
      });
    });
    outgoing.on('finish', () => (sent = performance.now()));
    outgoing.on('timeout', () => {
      const addresses = progress === 'no connection' && tried.get(outgoing.socket!);
      const from = addresses ? ` from ${addresses.join(' | ')}` : '';
      outgoing.destroy(new TimedOut(`no answer within ${run.timeoutMs} ms${from}`));
    });
    outgoing.on('error', fail);
    outgoing.end();
  });
}
