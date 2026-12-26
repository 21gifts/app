/**
 * The pages and route handlers a change touches: those whose component or
 * handler, or a function of src/ it calls or a component it renders itself, has
 * other code. Further levels do not count.
 *
 * Both sides are compared as code, so a comment, the layout or a moved function
 * touches nothing. A `central` file of scripts/heavy-runs/runs.json and a
 * component or function more than MAX_PAGES pages use are the frame of the app
 * and touch nothing; the report names a changed central file. The functions of PROXIES
 * are the handlers themselves, so they count.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { endpointFiles, screenFiles } from '../check-handbook.mjs';
import { filesBelow, isCode, readDefinition } from '../heavy-runs/definition.mjs';
import { FILE } from './update.mjs';

const PROXIES = 'src/lib/api-proxies.ts';
const MAX_PAGES = 3;
const ENDINGS = ['.ts', '.tsx', '/index.ts'];

/** Whether one of the entries is the file or a folder that holds it. */
const isIn = (entries, file) =>
  entries.some((entry) => file === entry || file.startsWith(`${entry}/`));

/** A program of src/ alone: packages stay unresolved, so no node_modules is needed. */
function programOf(root) {
  const options = {
    noLib: true,
    types: [],
    target: ts.ScriptTarget.Latest,
    jsx: ts.JsxEmit.Preserve,
  };
  const host = ts.createCompilerHost(options, true);
  host.resolveModuleNames = (names, from) =>
    names.map((name) => {
      const isOwn = name.startsWith('@/');
      if (!isOwn && !name.startsWith('.')) return undefined;
      const base = isOwn
        ? path.join(root, 'src', name.slice(2))
        : path.resolve(path.dirname(from), name);
      const file = ENDINGS.map((ending) => base + ending).find((name) => fs.existsSync(name));
      const extension = file?.endsWith('.tsx') ? ts.Extension.Tsx : ts.Extension.Ts;
      return file && { resolvedFileName: file, extension };
    });
  const files = filesBelow('src', root).filter((file) => isCode(file) && /\.tsx?$/.test(file));
  return ts.createProgram(
    files.map((file) => path.join(root, file)),
    options,
    host,
  );
}

/** The tokens of a node, without comments, layout and trailing commas. */
function codeOf(node) {
  const tokens = [];
  const visit = (part) => {
    if (ts.isJSDoc(part)) return;
    const children = part.getChildren();
    if (children.length) children.forEach(visit);
    else if (part.getText()) tokens.push(part.getText());
  };
  visit(node);
  return tokens
    .filter((token, index) => token !== ',' || !/^[)\]}]$/.test(tokens[index + 1] ?? ''))
    .join(' ');
}

/**
 * Per page (`/shops`) and route handler (`GET /shops/list`) its code and that of
 * what it calls and renders itself.
 * @param {string} root
 * @param {string[]} central Files whose functions do not count.
 * @returns {Map<string, string>}
 */
export function codeByEndpoint(root, central) {
  const program = programOf(root);
  const checker = program.getTypeChecker();
  const nameOf = (node) =>
    path.relative(root, node.getSourceFile().fileName).split(path.sep).join('/');
  const isCounted = (node) =>
    nameOf(node).startsWith('src/') && (nameOf(node) === PROXIES || !isIn(central, nameOf(node)));

  /** What a name stands for: the declaration behind imports and `const a = b`. */
  const declarationOf = (symbol) => {
    const isAlias = symbol && symbol.flags & ts.SymbolFlags.Alias;
    const declaration = (isAlias ? checker.getAliasedSymbol(symbol) : symbol)?.valueDeclaration;
    const value = declaration && ts.isVariableDeclaration(declaration) && declaration.initializer;
    if (!value || !ts.isIdentifier(value)) return declaration;
    return declarationOf(checker.getSymbolAtLocation(value)) ?? declaration;
  };
  const usedBy = (body) => {
    const used = new Set();
    const visit = (node) => {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const target = ts.isIdentifier(node.expression)
          ? declarationOf(checker.getSymbolAtLocation(node.expression))
          : checker.getResolvedSignature(node)?.declaration;
        if (target && isCounted(target)) used.add(target);
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const target = declarationOf(checker.getSymbolAtLocation(node.tagName));
        if (target && isCounted(target)) used.add(target);
      }
      ts.forEachChild(node, visit);
    };
    visit(body);
    used.delete(body);
    return [...used];
  };

  const read = (file, exported) => {
    const source = program.getSourceFile(path.join(root, file));
    const own = checker
      .getExportsOfModule(checker.getSymbolAtLocation(source))
      .find((symbol) => symbol.name === exported);
    const body = declarationOf(own);
    if (!body) throw new Error(`${file} has no code for ${exported}`);
    return { body, used: usedBy(body) };
  };
  const pages = [...screenFiles(root)].map(([name, file]) => [name, read(file, 'default')]);
  const handlers = [...endpointFiles(root)].map(([name, file]) => [
    name,
    read(file, name.split(' ')[0]),
  ]);

  const pagesWith = new Map();
  for (const target of pages.flatMap(([, { used }]) => used)) {
    pagesWith.set(target, (pagesWith.get(target) ?? 0) + 1);
  }
  const isFrame = (target) => (pagesWith.get(target) ?? 0) > MAX_PAGES;
  return new Map(
    [...pages, ...handlers].map(([name, { body, used }]) => {
      const counted = used.filter((target) => !isFrame(target));
      return [name, [codeOf(body), ...counted.map(codeOf).sort()].join('\n')];
    }),
  );
}

/** The time in the row of an endpoint, also of a list with other columns. */
const timeIn = (text, endpoint) =>
  text
    .split('\n')
    .find((line) => line.startsWith(`${endpoint},`))
    ?.split(',')[2];

/**
 * What the working tree of `root` changed since it left `base`: the touched
 * endpoints, those of them whose row is no result of the change, the changed
 * shared files and the list as the base has it.
 * @param {string} root
 * @param {string} base
 * @returns {{ touched: string[], stale: string[], shared: string[], before: string }}
 */
export function changeSince(root, base) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const { central } = readDefinition(root);
  const codes = new Map();
  const codeAt = (commit) => {
    if (codes.has(commit)) return codes.get(commit);
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'response-times-'));
    try {
      const archive = path.join(directory, 'src.tar');
      git('archive', '--output', archive, commit, 'src');
      execFileSync('tar', ['-xf', archive, '-C', directory]);
      codes.set(commit, codeByEndpoint(directory, central));
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
    return codes.get(commit);
  };
  const listAt = (commit) =>
    git('ls-tree', '--name-only', commit, '--', FILE).trim() === FILE
      ? git('show', `${commit}:${FILE}`)
      : '';

  const start = git('merge-base', base, 'HEAD').trim();
  const now = codeByEndpoint(root, central);
  const before = codeAt(start);
  const touched = [...now.keys()].filter((endpoint) => before.get(endpoint) !== now.get(endpoint));

  // The own commits that changed the list, the newest first.
  const lists = git('log', '--format=%H', `${start}..HEAD`, '--', FILE)
    .split('\n')
    .filter(Boolean)
    .map((commit) => ({ commit, text: listAt(commit) }));
  const listNow = fs.readFileSync(path.join(root, FILE), 'utf8');
  /** The commit that entered the row as it is now; none when it is not committed. */
  const enteredIn = (endpoint) => {
    const time = timeIn(listNow, endpoint);
    const other = lists.findIndex(({ text }) => timeIn(text, endpoint) !== time);
    return lists.slice(0, other < 0 ? undefined : other).at(-1)?.commit;
  };
  /** The lists of the base since then: a row copied from one was measured without the change. */
  const listsOfBase = git('log', '--full-history', '--format=%H', `${start}..${base}`, '--', FILE)
    .split('\n')
    .filter(Boolean)
    .map(listAt);
  /** Whether the row is a copy from the base or the endpoint changed again after it was entered. */
  const isStale = (endpoint) => {
    const time = timeIn(listNow, endpoint);
    if (listsOfBase.some((text) => timeIn(text, endpoint) === time)) return true;
    const commit = enteredIn(endpoint);
    return commit !== undefined && codeAt(commit).get(endpoint) !== now.get(endpoint);
  };
  const changed = git('diff', '--name-only', '--no-renames', '-z', start).split('\0');
  return {
    touched,
    stale: touched.filter(isStale),
    shared: changed.filter(
      (file) => file !== PROXIES && isIn([...central, 'package.json', 'package-lock.json'], file),
    ),
    before: listAt(start),
  };
}
