/**
 * A container with a production build of this checkout, for the heavy test runs
 * and the measurement of the response times.
 *
 * Its image is the one the screenshot baselines are made with, in the version of
 * @playwright/test. It gets a copy of the checkout, installs the packages and
 * builds with e2e/app-env.json; then it loses its network, so no test and no
 * measurement can reach a real service.
 *
 * The baselines are of linux/amd64. On a machine of another kind the browser of
 * the screens runs emulated in a second container, which shares the network and
 * the checkout of the first; the app, the mock api and the tests stay native.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './definition.mjs';

/** What was made here, and the local settings, which would get into the build. */
const LEFT_OUT = [
  ...['node_modules', '.next', '.git', 'coverage', 'playwright-report', 'test-results'],
  ...['.env', '.env.local', '.env.production', '.env.production.local'],
];

/** The port of the emulated browser, in the network of the container alone. */
const BROWSER_PORT = '3333';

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

/** Fails when the machine cannot run a program of this platform. */
async function mustRun(platform, image, stop) {
  const command = ['docker', 'run', '--rm', '--platform', platform, image, 'true'];
  const { code, output } = await runCommand(command, { isQuiet: true, stop });
  if (code === 0) return;
  throw new Error(
    `this machine runs no ${platform}, which the browser of the screens needs:\n` +
      `${output.trim().split('\n').at(-1)}\nThe emulation is installed with: ` +
      `docker run --privileged --rm tonistiigi/binfmt --install ${platform.split('/')[1]}`,
  );
}

/**
 * Makes the container. `remove` is to be called in any case, also after a
 * failure; `exec` runs a command in the checkout of the container.
 * @param {{ log: (line: string) => void, stop?: AbortSignal, env?: Record<string, string> }} options
 *   `env` replaces values of e2e/app-env.json.
 */
export function createContainer({ log, stop, env: own = {} }) {
  const name = `heavy-run-${crypto.randomBytes(4).toString('hex')}`;
  const browserName = `${name}-browser`;
  const image = imageOf(ROOT);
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
    /**
     * @param {string} [browser] The platform the browser of a run must have.
     * @returns {Promise<Record<string, string>>} The variables that give a run
     *   this browser; none when it is that of the machine.
     */
    async build(browser) {
      const machine = await docker(['version', '-f', '{{.Server.Os}}/{{.Server.Arch}}'], { stop });
      const isEmulated = browser !== undefined && browser !== machine;
      if (isEmulated) await mustRun(browser, image, stop);
      log('building the app in a container of its own');
      await docker(
        [
          // The platform by name: the image of the other one has the same tag.
          ...['run', '-d', '--init', '--ipc=host', '--name', name, '--platform', machine],
          ...['-v', `${ROOT}:/source:ro`, '-v', '/work', image, 'sleep', 'infinity'],
        ],
        { stop },
      );
      const without = LEFT_OUT.map((entry) => `--exclude=./${entry}`).join(' ');
      await must(['bash', '-c', `set -o pipefail; tar -C /source ${without} -c . | tar -x`]);
      await must(['npm', 'ci', '--no-audit', '--no-fund']);
      await must(['npm', 'run', 'build'], env);
      await docker(['network', 'disconnect', 'bridge', name], { stop });
      if (!isEmulated) return {};
      log(`starting the browser of ${browser}, emulated on ${machine}`);
      await docker(
        [
          ...['run', '-d', '--init', '--ipc=host', '--name', browserName, '--platform', browser],
          ...['--network', `container:${name}`, '--volumes-from', name, '-w', '/work', image],
          // Without --unsafe the server drops the arguments of playwright.config.ts.
          ...['npx', 'playwright', 'run-server', '--host', '127.0.0.1', '--port', BROWSER_PORT],
          '--unsafe',
        ],
        { stop },
      );
      const listens = `until (exec 3<>/dev/tcp/127.0.0.1/${BROWSER_PORT}) 2>/dev/null; do sleep 1; done`;
      await must(['timeout', '120', 'bash', '-c', listens]);
      return { PW_TEST_CONNECT_WS_ENDPOINT: `ws://127.0.0.1:${BROWSER_PORT}/` };
    },
    /** Copies the content of a folder of the checkout in the container out of it. */
    copyOut: (from, to) => runCommand(['docker', 'cp', `${name}:/work/${from}/.`, to], {}),
    remove: () => runCommand(['docker', 'rm', '-f', '-v', browserName, name], { isQuiet: true }),
  };
}
