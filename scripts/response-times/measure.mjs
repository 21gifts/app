#!/usr/bin/env node
/**
 * Measures the load times of the pages and the response times of the route
 * handlers and enters them into docs/response-times.csv.
 *
 *   node scripts/response-times/measure.mjs                    every page and handler
 *   node scripts/response-times/measure.mjs --base <commit>    those the change touches
 *   node scripts/response-times/measure.mjs '<endpoint>' ...   these
 *
 * It builds the app in a container of its own without a network (prepare.mjs):
 * no request can reach a real service. There session.mjs sends the request of
 * every asked handler and opens every asked page once. Needs Docker.
 *
 * Exit 0: every asked row has a value, also when it is over the bound, 1: one
 * was refused and keeps its row, 70: the measurement did not run.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../heavy-runs/definition.mjs';
import { createContainer } from '../heavy-runs/prepare.mjs';
import { changeSince } from './touched.mjs';
import { endpointsOf, isAnswer, main as update, parseRecords } from './update.mjs';
import { DSN, unknownOf } from './visits.mjs';

const NOT_RUN = 70;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/**
 * The asked endpoints.
 * @param {string[]} args
 * @param {string[]} endpoints
 * @param {(base: string) => string[]} touchedSince
 * @returns {string[]}
 */
export function askedOf(args, endpoints, touchedSince) {
  if (!args.length) return endpoints;
  const [option, base, ...rest] = args;
  if (option === '--base' && base && !rest.length) return touchedSince(base);
  const unknown = args.filter((name) => !endpoints.includes(name));
  if (unknown.length) {
    throw new Error(
      `no endpoint: ${unknown.join(', ')}\nusage: measure.mjs [--base <commit> | '<endpoint>' ...]`,
    );
  }
  return args;
}

/**
 * The records of the asked endpoints in the output of a measurement, and the
 * asked endpoints without an answer that counts, with what was answered.
 * @param {string} output
 * @param {string[]} asked
 * @returns {{ records: string[], missing: string[] }}
 */
export function resultOf(output, asked) {
  const lines = output.split('\n');
  const isAsked = ({ endpoint }) => asked.includes(endpoint);
  const records = lines.filter((line) => parseRecords(line).some(isAsked));
  const answered = new Set(
    parseRecords(output)
      .filter(isAnswer)
      .map(({ endpoint }) => endpoint),
  );
  const missing = asked
    .filter((name) => !answered.has(name))
    .map((name) => {
      const refusal = lines.find((line) => line.startsWith(`refused ${name}: `));
      return refusal ?? `not asked ${name}: the measurement has no answer`;
    });
  return { records, missing };
}

/** Measures the asked endpoints in a container of its own and gives the output. */
async function measure(asked, log) {
  const stop = new AbortController();
  const abort = () => stop.abort(new Error('stopped: nothing entered'));
  for (const signal of SIGNALS) process.on(signal, abort);
  const container = createContainer({
    log,
    stop: stop.signal,
    // Error reporting as in production, to the stand-in of session.mjs.
    env: { NEXT_PUBLIC_SENTRY_DSN: DSN, NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: '0' },
  });
  try {
    await container.build();
    const command = ['node', 'scripts/response-times/session.mjs', ...asked];
    const { code, output } = await container.exec(command, {
      variables: container.env,
      isQuiet: true,
    });
    if (code !== 0) {
      throw new Error(
        `${output.slice(-4000)}\nthe measurement ended with ${code}: nothing entered`,
      );
    }
    return output;
  } catch (error) {
    throw stop.signal.aborted ? stop.signal.reason : error;
  } finally {
    await container.remove();
    for (const signal of SIGNALS) process.off(signal, abort);
  }
}

async function main(args, { log = console.log } = {}) {
  const endpoints = endpointsOf(ROOT);
  const unknown = unknownOf(endpoints);
  if (unknown.length) throw new Error(`visits.mjs names no endpoint: ${unknown.join(', ')}`);
  const asked = askedOf(args, endpoints, (base) => changeSince(ROOT, base).touched);
  if (!asked.length) {
    log('the change touches no page and no route handler');
    return 0;
  }
  const { records, missing } = resultOf(await measure(asked, log), asked);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-')), 'records.log');
  try {
    fs.writeFileSync(file, `${records.join('\n')}\n`);
    for (const record of records) log(record);
    for (const line of missing) log(line);
    update([file], { log });
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
  return missing.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error.message);
      process.exitCode = NOT_RUN;
    },
  );
}
