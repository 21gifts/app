/**
 * Which heavy test belongs to which run, read from runs.json.
 *
 * runs.json is the one definition:
 * - `heavy`: the pattern of the test files no light check runs.
 * - `never`: heavy test files that are no run of the list.
 * - `topics`: the code of each topic. A file belongs to the topic with the
 *   longest entry that holds it.
 * - `central`: the files of src/ that belong to no topic (configuration, frame
 *   and shared helpers). A change of one touches no run by itself.
 * - `kinds`: the Playwright projects of a run, and the test file whose tests
 *   are cut by their title (`byTitle`). `browser` is the platform its browser
 *   must have, whatever the machine is: that of the baselines.
 * - `words`: the topic of a title that starts with these words; null for shared
 *   code.
 * - `runs`: name, kind and topic, and the tests of the run:
 *   - `files`: whole test files;
 *   - of the `byTitle` file of its kind the tests of its topic: `Function: <name> …`
 *     belongs to the topic of the file that exports the function, one with
 *     `<METHOD> <path>` to that of the route file, one with `screen <path>` or
 *     `state <path>` to that of the page, any other to that of its `words`.
 *   - `isShared`: the run takes the titled tests of central files.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { endpointFiles, exportedFunctions, screenFiles } from '../check-handbook.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The path of the definition, relative to the root. */
export const DEFINITION = 'scripts/heavy-runs/runs.json';

/**
 * @param {string} [root]
 * @returns {any}
 */
export const readDefinition = (root = ROOT) =>
  JSON.parse(fs.readFileSync(path.join(root, DEFINITION), 'utf8'));

/**
 * Every file below a folder, relative to the root and sorted.
 * @param {string} folder
 * @param {string} [root]
 * @returns {string[]}
 */
export function filesBelow(folder, root = ROOT) {
  if (!fs.existsSync(path.join(root, folder))) return [];
  return fs
    .readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
    )
    .sort();
}

const holds = (entry, file) => file === entry || file.startsWith(`${entry}/`);

/** The longest of the entries that hold the file. */
const longestOf = (entries, file) =>
  entries.filter((entry) => holds(entry, file)).sort((one, other) => other.length - one.length)[0];

/** Whether the file is code a topic or `central` has to name. */
export const isCode = (file) =>
  /^src\/.*\.(tsx?|json|css)$/.test(file) && !/(^|\/)__tests__\/|\.d\.ts$/.test(file);

/**
 * The topic of a code file; none for a central file.
 * @param {any} definition
 * @param {string} file
 * @returns {string | undefined}
 */
export function topicOf({ topics }, file) {
  const longest = longestOf(Object.values(topics).flat(), file);
  return Object.keys(topics).find((topic) => topics[topic].includes(longest));
}

const WORD = /[A-Za-z_$][\w$]*/g;
/** The names of baselines in a code: `screen-…` and `state-…`. */
const shotsIn = (code) =>
  [...code.matchAll(/['"`]((?:screen|state)-[\w-]+)(?:\.png)?['"`]/g)].map(([, name]) => name);
/** The baseline of a file: `<test file>-snapshots/<name>-<project>-linux.png`. */
const BASELINE = /^(.+\.spec\.ts)-snapshots\/(.+)-linux\.png$/;
const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

/** An import changes a test only together with the test that uses it. */
const WITHOUT_CODE = new Set([
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
]);

/** The names a statement declares. */
function declaredBy(statement) {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap(({ name }) => name.getText().match(WORD));
  }
  const isNamed = ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement);
  return isNamed && statement.name ? [statement.name.text] : [];
}

/** The call of a statement as its name and arguments, or undefined. */
function callOf(statement) {
  const call = ts.isExpressionStatement(statement) ? statement.expression : undefined;
  if (!call || !ts.isCallExpression(call)) return undefined;
  return { name: call.expression.getText(), args: [...call.arguments] };
}

/** The statements of a loop or a condition around tests, and its text without them. */
function innerOf(statement) {
  const isLoop = ts.isForOfStatement(statement) || ts.isForStatement(statement);
  const body = isLoop
    ? statement.statement
    : ts.isIfStatement(statement) && statement.thenStatement;
  if (!body || !ts.isBlock(body) || !/\btest(\.\w+)*\(/.test(body.getText())) return undefined;
  return { statements: body.statements, head: statement.getText().replace(body.getText(), '') };
}

/**
 * The tests of a test file by title. Each has its lines and one value of its
 * code: its own, that of the file it uses, further levels included, and that of
 * the hooks around it. Two of the same title are one entry; a title that is no
 * literal is its expression. `shots` are the names of the baselines it compares.
 * @param {string} text
 * @param {string} file
 * @returns {Map<string, { lines: number[], code: string, shots: string[] }>}
 */
export function unitsOf(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const declared = new Map();
  const tests = [];
  const visit = (statements, around) => {
    const inner = [];
    let hooks = around;
    for (const statement of statements) {
      const names = declaredBy(statement);
      for (const name of names) {
        declared.set(name, `${declared.get(name) ?? ''}${statement.getText()}\n`);
      }
      if (names.length || WITHOUT_CODE.has(statement.kind)) continue;
      const { name, args } = callOf(statement) ?? {};
      const last = args?.at(-1);
      const isGroup = /^test\.describe(\.(serial|parallel|only|skip))?$/.test(name ?? '');
      const nested = innerOf(statement);
      if (isGroup && last?.body && ts.isBlock(last.body)) {
        inner.push({
          statements: last.body.statements,
          head: args
            .slice(0, -1)
            .map((a) => a.getText())
            .join(),
        });
      } else if (nested) {
        inner.push(nested);
      } else if (
        /^test(\.(only|skip|fixme|fail))?$/.test(name ?? '') &&
        args.length > 1 &&
        !ts.isStringLiteralLike(last)
      ) {
        const [title] = args;
        tests.push({
          title: ts.isStringLiteralLike(title) ? title.text : title.getText(),
          line: source.getLineAndCharacterOfPosition(statement.getStart()).line + 1,
          own: statement.getText(),
          scope: () => hooks,
        });
      } else {
        hooks += `${statement.getText()}\n`;
      }
    }
    for (const { statements: own, head } of inner) visit(own, `${hooks}${head}\n`);
  };
  visit(source.statements, '');

  const namesIn = (code) => new Set((code.match(WORD) ?? []).filter((name) => declared.has(name)));
  const helpers = new Map(
    [...declared].map(([name, code]) => [
      name,
      { uses: namesIn(code), value: hash(code), shots: shotsIn(code) },
    ]),
  );
  const units = new Map();
  for (const { title, line, own, scope } of tests) {
    const code = `${own}\n${scope()}`;
    const used = namesIn(code);
    // A name added on the way is visited as well.
    for (const name of used) for (const next of helpers.get(name).uses) used.add(next);
    const values = [...used].sort().map((name) => helpers.get(name).value);
    const known = units.get(title) ?? { lines: [], code: '', shots: [] };
    units.set(title, {
      lines: [...known.lines, line],
      shots: [
        ...known.shots,
        ...shotsIn(own),
        ...[...used].flatMap((name) => helpers.get(name).shots),
      ],
      code: hash([known.code, code, ...values].join('\n')),
    });
  }
  return units;
}

/**
 * The definition joined with the tests and the code of a tree.
 * @param {string} [root]
 * @returns {{ definition: any, runOfTest: (file: string, title: string) => string | undefined,
 *   runsOfFile: (file: string) => string[], isSplit: (file: string) => boolean,
 *   isHeavy: (file: string) => boolean, testsOf: Map<string, Map<string, string[] | null>>,
 *   problems: string[] }}
 */
export function readRuns(root = ROOT) {
  const definition = readDefinition(root);
  const { heavy, never = [], runs, topics, central, kinds, words = {} } = definition;
  const problems = [];
  const isHeavy = (file) => new RegExp(heavy).test(file) && !never.includes(file);
  const kindOf = (file) => Object.keys(kinds).find((kind) => kinds[kind].byTitle === file);
  const isSplit = (file) => kindOf(file) !== undefined;

  const functions = exportedFunctions(root);
  const endpoints = endpointFiles(root);
  const screens = screenFiles(root);
  const entries = Object.values(topics).flat();

  /** The topic a title names; `null` for a central file. */
  const topicOfTitle = (title) => {
    const files = [
      functions.get(/^Function: ([A-Za-z0-9_]+)/.exec(title)?.[1]),
      endpoints.get(/\b(?:GET|POST|PUT|PATCH|DELETE) \/[^\s?]*/.exec(title)?.[0]),
      screens.get(/^(?:screen|state) (\/\S*)/.exec(title)?.[1]),
    ].filter(Boolean);
    if (files.length) return files.map((file) => topicOf(definition, file)).find(Boolean) ?? null;
    const word = Object.keys(words)
      .filter((start) => title.replace(/^['"`]/, '').startsWith(start))
      .sort((one, other) => other.length - one.length)[0];
    return words[word];
  };
  const runOfTest = (file, title) => {
    const kind = kindOf(file);
    if (!kind) return runs.find((run) => run.files?.includes(file))?.name;
    const topic = topicOfTitle(title);
    if (topic === undefined) return undefined;
    const ofKind = runs.filter((run) => run.kind === kind);
    return (ofKind.find((run) => run.topic === topic) ?? ofKind.find((run) => run.isShared))?.name;
  };

  /** Per run its test files, each with the titles it takes, or null for all. */
  const testsOf = new Map(runs.map((run) => [run.name, new Map()]));
  const heavyFiles = filesBelow('e2e', root).filter(isHeavy);
  if (!heavyFiles.length) problems.push('the definition names no heavy test');
  for (const file of heavyFiles) {
    if (!isSplit(file)) {
      const name = runOfTest(file, '');
      if (name) testsOf.get(name).set(file, null);
      else problems.push(`${file} belongs to no run`);
      continue;
    }
    for (const title of unitsOf(fs.readFileSync(path.join(root, file), 'utf8'), file).keys()) {
      const name = runOfTest(file, title);
      if (!name) {
        problems.push(`${file}: "${title}" belongs to no run`);
        continue;
      }
      const tests = testsOf.get(name);
      tests.set(file, [...(tests.get(file) ?? []), title]);
    }
  }

  const names = runs.map((run) => run.name);
  for (const run of runs) {
    if (!/^[^,"\r\n]+$/.test(run.name ?? '')) problems.push(`not a name for a row: ${run.name}`);
    if (!kinds[run.kind]) problems.push(`${run.name}: no kind ${run.kind}`);
    if (!run.isShared && !topics[run.topic]) problems.push(`${run.name}: no topic ${run.topic}`);
    if (!testsOf.get(run.name).size) problems.push(`${run.name} has no test`);
  }
  if (new Set(names).size !== names.length) problems.push('two runs have one name');
  const files = runs.flatMap((run) => run.files ?? []);
  if (new Set(files).size !== files.length) problems.push('a test file is in two runs');
  if (new Set(entries).size !== entries.length) problems.push('an entry is in two topics');
  for (const topic of Object.values(words)) {
    if (topic !== null && !topics[topic]) problems.push(`words name no topic ${topic}`);
  }
  for (const file of filesBelow('src', root).filter(isCode)) {
    const isTopic = Boolean(longestOf(entries, file));
    if (isTopic === Boolean(longestOf(central, file))) {
      problems.push(
        isTopic ? `${file} is in a topic and central` : `${file} is in no topic and not central`,
      );
    }
  }
  for (const entry of new Set([...entries, ...central, ...files, ...never])) {
    if (!fs.existsSync(path.join(root, entry))) problems.push(`${entry} does not exist`);
  }

  /** The files of a tree a test compares with, by the name in its code. */
  const baselinesOf = (file, projects) => {
    const units = unitsOf(fs.readFileSync(path.join(root, file), 'utf8'), file);
    return new Map(
      [...units].flatMap(([title, { shots }]) =>
        shots.flatMap((shot) => projects.map((project) => [`${shot}-${project}`, title])),
      ),
    );
  };
  const cached = new Map();
  const runOfBaseline = ([, file, name]) => {
    if (!cached.has(file)) {
      cached.set(file, baselinesOf(file, kinds[kindOf(file)]?.projects ?? []));
    }
    const title = cached.get(file).get(name);
    return title === undefined ? [] : [runOfTest(file, title)];
  };

  const runsOfFile = (file) => {
    const baseline = BASELINE.exec(file);
    if (baseline) return isSplit(baseline[1]) ? runOfBaseline(baseline) : [];
    const topic = topicOf(definition, file);
    return runs.filter((run) => topic && run.topic === topic).map((run) => run.name);
  };
  return { definition, runOfTest, runsOfFile, isSplit, isHeavy, testsOf, problems };
}

/** The two lists of results: entering one changes no code. */
const LIST = /^docs\/(test-results|response-times)\.csv$/;

/**
 * One value for everything a run is built from and tests, whatever its topic:
 * a result of a release belongs to exactly this code.
 * @param {string} [root]
 * @returns {string}
 */
export function codeOf(root = ROOT) {
  const settings = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /(?<!\.d)\.(json|[cm]?[jt]s)$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const folders = ['docs', 'e2e', 'public', 'scripts', 'src'];
  const files = [...settings, ...folders.flatMap((folder) => filesBelow(folder, root))];
  const code = crypto.createHash('sha256');
  // public/handbook-images is made by the build, from the baselines in e2e/.
  for (const file of files.filter((f) => !LIST.test(f) && !holds('public/handbook-images', f))) {
    code.update(`${file}\0${hash(fs.readFileSync(path.join(root, file)))}\0`);
  }
  return code.digest('hex');
}

/**
 * One value for the tests of a run, their baselines and the code of its topic: a report belongs
 * to exactly that content.
 * @param {string} name
 * @param {ReturnType<typeof readRuns>} read
 * @param {string} [root]
 * @returns {string}
 */
export function contentOf(name, { definition, testsOf }, root = ROOT) {
  const content = crypto.createHash('sha256');
  const add = (label, text) => content.update(`${label}\0`).update(text).update('\0');
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const { topic, kind } = definition.runs.find((run) => run.name === name);
  for (const [file, titles] of testsOf.get(name)) {
    if (!titles) add(file, read(file));
    else {
      const units = unitsOf(read(file), file);
      for (const title of titles) add(`${file}\0${title}`, units.get(title).code);
      const shots = new Set(titles.flatMap((title) => units.get(title).shots));
      for (const shot of [...shots].sort()) {
        for (const project of definition.kinds[kind].projects) {
          const baseline = path.join(root, `${file}-snapshots/${shot}-${project}-linux.png`);
          if (fs.existsSync(baseline)) add(`${shot}-${project}`, fs.readFileSync(baseline));
        }
      }
    }
  }
  const files = (definition.topics[topic] ?? []).flatMap((entry) =>
    fs.statSync(path.join(root, entry)).isFile() ? [entry] : filesBelow(entry, root),
  );
  for (const file of [...new Set(files)].sort()) {
    if (!/(^|\/)__tests__\//.test(file) && topicOf(definition, file) === topic) {
      add(file, read(file));
    }
  }
  return content.digest('hex');
}
