/**
 * A container with a production build of this checkout, for the heavy test runs
 * and the measurement of the response times.
 *
 * Its image is the one the screenshot baselines are made with, in the version of
 * @playwright/test. It gets a copy of the checkout, installs the packages and
 * builds with e2e/app-env.json; then it loses its network, so no test and no
 * measurement can reach a real service.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './definition.mjs';

/** The screenshot baselines are made on it; another one draws other pixels. */
const PLATFORM = 'linux/amd64';
/** What was made here, and the local settings, which would get into the build. */
const LEFT_OUT = [
  ...['node_modules', '.next', '.git', 'coverage', 'playwright-report', 'test-results'],
  ...['.env', '.env.local', '.env.production', '.env.production.local'],
];

/**
 * Runs a command and gives its exit code and, when quiet, what it printed.
 * @param {string[]} command
 * @param {{ isQuiet?: boolean, stop?: AbortSignal }} [options]
 * @returns {Promise<{ code: number, output: string }>}
 */
function runCommand([program, ...args], { isQuiet, stop } = {}) {
  return new Promise((resolve, reject) => {
    const stdio = isQuiet ? 'pipe' : 'inherit';
    const child = spawn(program, args, { stdio: ['ignore', stdio, stdio], signal: stop });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding('utf8').on('data', (text) => (output += text));
    }
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
  });
}

async function docker(args, options) {
  const { code, output } = await runCommand(['docker', ...args], { ...options, isQuiet: true });
  if (code !== 0) throw new Error(`docker ${args[0]} failed: ${output.slice(-4000) || code}`);
  return output.trim();
}

/** The image of the baselines: that of the installed @playwright/test. */
function imageOf(root) {
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const { version } = lock.packages['node_modules/@playwright/test'];
  return `mcr.microsoft.com/playwright:v${version}-noble`;
}

/**
 * Makes the container. `remove` is to be called in any case, also after a
 * failure; `exec` runs a command in the checkout of the container.
 * @param {{ log: (line: string) => void, stop?: AbortSignal, env?: Record<string, string> }} options
 *   `env` replaces values of e2e/app-env.json.
 */
export function createContainer({ log, stop, env: own = {} }) {
  const name = `heavy-run-${crypto.randomBytes(4).toString('hex')}`;
  const env = {
    ...JSON.parse(fs.readFileSync(path.join(ROOT, 'e2e/app-env.json'), 'utf8')),
    ...own,
  };
  const exec = (command, { variables = {}, isQuiet } = {}) =>
    runCommand(
      [
        ...['docker', 'exec', '-w', '/work'],
        ...Object.entries(variables).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
        ...[name, ...command],
      ],
      { isQuiet, stop },
    );
  const must = async (command, variables) => {
    const { code, output } = await exec(command, { variables, isQuiet: true });
    if (code !== 0) throw new Error(`${command.join(' ')} failed:\n${output.slice(-4000)}`);
  };
  return {
    env,
    exec,
    async build() {
      log('building the app in a container of its own');
      await docker(
        [
          ...['run', '-d', '--init', '--ipc=host', '--platform', PLATFORM, '--name', name],
          ...['-v', `${ROOT}:/source:ro`, imageOf(ROOT), 'sleep', 'infinity'],
        ],
        { stop },
      );
      const without = LEFT_OUT.map((entry) => `--exclude=./${entry}`).join(' ');
      await runCommand(['docker', 'exec', name, 'mkdir', '/work'], { stop });
      await must(['bash', '-c', `set -o pipefail; tar -C /source ${without} -c . | tar -x`]);
      await must(['npm', 'ci', '--no-audit', '--no-fund']);
      await must(['npm', 'run', 'build'], env);
      await docker(['network', 'disconnect', 'bridge', name], { stop });
    },
    /** Copies the content of a folder of the checkout in the container out of it. */
    copyOut: (from, to) => runCommand(['docker', 'cp', `${name}:/work/${from}/.`, to], {}),
    remove: () => runCommand(['docker', 'rm', '-f', '-v', name], { isQuiet: true }),
  };
}
