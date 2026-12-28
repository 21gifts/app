#!/usr/bin/env node
/**
 * The heavy test runs of this repository, each complete in itself.
 *
 *   node scripts/heavy-runs/run.mjs                  names every run and its tests
 *   node scripts/heavy-runs/run.mjs '<name>' ...     runs these, one after the other
 *
 * It needs Docker and builds the app once per start (prepare.mjs). Every run
 * starts the mock api and the app anew, runs its tests and prints its report as
 * one line; enter.mjs takes the row of docs/test-results.csv only from there.
 * The duration is that of the tests with the start of both servers, without the
 * build. The output of a red run is copied into test-results/.
 *
 * Exit 0: every run was green, 1: one was red, 70: one could not run and has no
 * result.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, codeOf, contentOf, readRuns, unitsOf } from './definition.mjs';
import { REPORT } from './enter.mjs';
import { createContainer } from './prepare.mjs';

const NOT_RUN = 70;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/**
 * The command of a run. A test of a cut file is named by its line.
 * @param {{ projects: string[] }} kind
 * @param {Map<string, string[] | null>} tests Per file the titles, or null for all.
 * @param {(file: string) => string} read
 * @returns {string[]}
 */
export function commandOf({ projects }, tests, read) {
  const names = [...tests].flatMap(([file, titles]) => {
    if (!titles) return [file];
    const units = unitsOf(read(file), file);
    return titles.flatMap((title) => units.get(title).lines.map((line) => `${file}:${line}`));
  });
  const options = projects.map((project) => `--project=${project}`);
  return ['npx', 'playwright', 'test', '--forbid-only', ...options, ...names];
}

async function main(args, { log = console.log } = {}) {
  const runs = readRuns();
  if (runs.problems.length) throw new Error(runs.problems.join('\n'));
  const entries = runs.definition.runs;
  if (!args.length) {
    for (const run of entries) {
      log(`${run.name} (${runs.definition.kinds[run.kind].projects.join(', ')})`);
      for (const [file, titles] of runs.testsOf.get(run.name)) {
        log(`  ${file}${titles ? `: ${titles.length} tests` : ''}`);
      }
    }
    return 0;
  }
  const wanted = args.map((name) => entries.find((run) => run.name === name));
  if (wanted.includes(undefined)) {
    throw new Error(`usage: run.mjs ['<name>' ...], of: ${entries.map((r) => r.name).join(', ')}`);
  }

  const stop = new AbortController();
  const abort = () => stop.abort(new Error('stopped: no result'));
  for (const signal of SIGNALS) process.on(signal, abort);
  const container = createContainer({ log, stop: stop.signal });
  let isGreen = true;
  try {
    const contents = new Map(wanted.map((run) => [run, contentOf(run.name, runs)]));
    const code = codeOf();
    const kindOf = (run) => runs.definition.kinds[run.kind];
    const browser = await container.build(wanted.map((run) => kindOf(run).browser).find(Boolean));
    for (const run of wanted) {
      const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
      const command = commandOf(kindOf(run), runs.testsOf.get(run.name), read);
      const variables = { CI: 'true', E2E_BUILT: '1', ...(kindOf(run).browser ? browser : {}) };
      if (variables.PW_TEST_CONNECT_WS_ENDPOINT) {
        command.push('--config=playwright.emulated.config.ts');
      }
      const started = new Date();
      const { code: exit } = await container.exec(command, { variables });
      stop.signal.throwIfAborted();
      const report = {
        test: run.name,
        last_run: `${started.toISOString().slice(0, 19)}Z`,
        duration_seconds: ((Date.now() - started.getTime()) / 1000).toFixed(1),
        cpu_cores: os.availableParallelism(),
        result: exit === 0 ? 'pass' : 'fail',
        content: contents.get(run),
        code,
      };
      log(`${REPORT}${JSON.stringify(report)}`);
      if (exit !== 0) {
        isGreen = false;
        await container.copyOut('test-results', path.join(ROOT, 'test-results'));
      }
    }
  } catch (error) {
    throw stop.signal.aborted ? stop.signal.reason : error;
  } finally {
    await container.remove();
    for (const signal of SIGNALS) process.off(signal, abort);
  }
  return isGreen ? 0 : 1;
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
