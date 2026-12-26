#!/usr/bin/env node
/**
 * Fail if docs/handbook does not document every exported function/class,
 * every UI screen, and every HTTP endpoint. Run from the repo root. No extra
 * packages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SCREEN_VARIANTS, isHandbookDocRoute } from './screen-variants.mjs';

const ROOT = process.cwd();
const HANDBOOK_DIR = path.join(ROOT, 'docs', 'handbook');

function walk(dir, pred, acc = []) {
  if (!fs.existsSync(dir)) {
    return acc;
  }
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (
        ent.name === 'node_modules' ||
        ent.name === '__tests__' ||
        ent.name === 'dist' ||
        ent.name === '.next' ||
        ent.name === 'coverage'
      ) {
        continue;
      }
      walk(p, pred, acc);
    } else if (pred(p)) {
      acc.push(p);
    }
  }
  return acc;
}

function handbookText() {
  const files = walk(HANDBOOK_DIR, (p) => p.endsWith('.md'));
  if (files.length === 0) {
    console.error('HANDBOOK MISSING: docs/handbook/ has no markdown files');
    process.exit(1);
  }
  return files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
}

/**
 * Exported functions and classes below a folder (handbook + screenshot gates), each with its file.
 *
 * @param srcRoot - Absolute path to `src/`.
 * @returns Absolute file by export name; the first file of a name counts.
 */
function functionFiles(srcRoot) {
  const names = new Map();
  const add = (name, file) => {
    if (!names.has(name)) {
      names.set(name, file);
    }
  };
  if (!fs.existsSync(srcRoot)) {
    return names;
  }
  const files = walk(
    srcRoot,
    (p) =>
      /\.(ts|tsx)$/.test(p) &&
      !p.includes(`${path.sep}__tests__${path.sep}`) &&
      !p.endsWith('.d.ts') &&
      !p.endsWith('.test.ts') &&
      !p.endsWith('.test.tsx'),
  );
  const reFn = /^export\s+(async\s+)?function\s+([A-Za-z0-9_]+)/gm;
  const reDefault = /^export\s+default\s+(async\s+)?function\s+([A-Za-z0-9_]+)/gm;
  const reConstFn =
    /^export\s+const\s+([A-Za-z0-9_]+)\s*=\s*(async\s*)?(\(|function|create[<(\s]|new\s)/gm;
  const reConstAlias = /^export\s+const\s+([A-Za-z0-9_]+)\s*=\s*[A-Za-z_][A-Za-z0-9_]*\s*;/gm;
  const reClass = /^export\s+class\s+([A-Za-z0-9_]+)/gm;
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    let m;
    reFn.lastIndex = 0;
    while ((m = reFn.exec(t))) {
      add(m[2], f);
    }
    reDefault.lastIndex = 0;
    while ((m = reDefault.exec(t))) {
      add(m[2], f);
    }
    reConstFn.lastIndex = 0;
    while ((m = reConstFn.exec(t))) {
      add(m[1], f);
    }
    reConstAlias.lastIndex = 0;
    while ((m = reConstAlias.exec(t))) {
      add(m[1], f);
    }
    reClass.lastIndex = 0;
    while ((m = reClass.exec(t))) {
      add(m[1], f);
    }
  }
  return names;
}

function extractFunctions(srcRoot) {
  return new Set(functionFiles(srcRoot).keys());
}

/** The path of a file relative to the root, with slashes. */
function relativeTo(root, file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

/**
 * The exported functions and classes of `src/`, each with its file relative to the root.
 *
 * @param root - Repository root.
 * @returns File by export name.
 */
function exportedFunctions(root = ROOT) {
  return new Map(
    [...functionFiles(path.join(root, 'src'))].map(([name, file]) => [
      name,
      relativeTo(root, file),
    ]),
  );
}

function publicAppRoute(rel) {
  if (rel === '' || rel === '.') {
    return '/';
  }
  const segs = rel.split('/');
  if (segs.some((seg) => seg.startsWith('_'))) {
    return null;
  }
  const parts = segs.filter(
    (seg) => !(seg.startsWith('(') && seg.endsWith(')')) && !seg.startsWith('@'),
  );
  return parts.length === 0 ? '/' : `/${parts.join('/')}`;
}

/**
 * The screens of the router, each with its page file relative to the root.
 *
 * @param root - Repository root.
 * @returns File by public path.
 */
function screenFiles(root = ROOT) {
  const screens = new Map();
  const appDir = path.join(root, 'src', 'app');
  if (fs.existsSync(appDir)) {
    const pages = walk(
      appDir,
      (p) => p.endsWith(`${path.sep}page.tsx`) || p.endsWith(`${path.sep}page.ts`),
    );
    for (const p of pages) {
      const rel = path.relative(appDir, path.dirname(p)).replace(/\\/g, '/');
      const route = publicAppRoute(rel);
      if (route !== null) {
        screens.set(route, relativeTo(root, p));
      }
    }
  }
  if (fs.existsSync(path.join(appDir, 'not-found.tsx'))) {
    screens.set('/404', 'src/app/not-found.tsx');
  }
  for (const name of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    if (!name.endsWith('.html')) {
      continue;
    }
    if (name === 'index.html') {
      screens.set('/', name);
    } else if (name === '404.html') {
      screens.set('/404', name);
    } else {
      screens.set(`/${name.replace(/\.html$/, '')}`, name);
    }
  }
  return screens;
}

function extractScreens() {
  return new Set(screenFiles().keys());
}

/**
 * The HTTP endpoints of the code, each with its route file relative to the root.
 *
 * @param root - Repository root.
 * @returns File by `<METHOD> <path>`.
 */
function endpointFiles(root = ROOT) {
  const endpoints = new Map();
  const server = path.join(root, 'src', 'server.ts');
  const routeDir = path.join(root, 'src', 'routes');
  const appDir = path.join(root, 'src', 'app');
  if (fs.existsSync(appDir)) {
    const routeFiles = walk(appDir, (p) => p.endsWith(`${path.sep}route.ts`));
    for (const file of routeFiles) {
      const rel = path.relative(appDir, path.dirname(file)).replace(/\\/g, '/');
      const url = publicAppRoute(rel);
      if (url === null) {
        continue;
      }
      const t = fs.readFileSync(file, 'utf8');
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
        const reFn = new RegExp(`export\\s+(async\\s+)?function\\s+${method}\\b`);
        const reConst = new RegExp(`export\\s+const\\s+${method}\\s*=`);
        if (reFn.test(t) || reConst.test(t)) {
          endpoints.set(`${method} ${url}`, relativeTo(root, file));
        }
      }
    }
  }
  if (!fs.existsSync(server)) {
    return endpoints;
  }
  if (!fs.existsSync(routeDir)) {
    console.error('HANDBOOK: src/server.ts exists but src/routes/ is missing');
    process.exit(1);
  }
  const mountByFile = {
    'health.ts': '/healthz',
    'info.ts': '/info',
    'auth.ts': '/auth',
    'me.ts': '/me',
    'lightning-address.ts': '/lightning-address',
    'brand.ts': '',
  };
  const methodRe = /\.(get|post|delete|put|patch)\((['"])(\/[-A-Za-z0-9_./]*)\2/g;
  for (const file of fs.readdirSync(routeDir).filter((n) => n.endsWith('.ts'))) {
    const mount = Object.hasOwn(mountByFile, file)
      ? mountByFile[file]
      : `/${file.replace(/\.ts$/, '')}`;
    const t = fs.readFileSync(path.join(routeDir, file), 'utf8');
    let m;
    methodRe.lastIndex = 0;
    while ((m = methodRe.exec(t))) {
      const method = m[1].toUpperCase();
      const sub = m[3] === '/' ? '' : m[3];
      const full = `${mount}${sub}` || '/';
      endpoints.set(`${method} ${full}`, `src/routes/${file}`);
    }
  }
  if (endpoints.size === 0) {
    console.error('HANDBOOK: src/server.ts present but no HTTP endpoints discovered');
    process.exit(1);
  }
  return endpoints;
}

function extractEndpoints() {
  return new Set(endpointFiles().keys());
}

function headingRe(kind, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^## ${kind}: ${esc}\\s*$`, 'm');
}

function sectionBody(text, kind, name) {
  const marker = `## ${kind}: ${name}`;
  let from = 0;
  while (from <= text.length) {
    const idx = text.indexOf(marker, from);
    if (idx < 0) {
      return '';
    }
    const atLine = idx === 0 || text[idx - 1] === '\n';
    const after = text[idx + marker.length];
    if (atLine && (after === undefined || after === '\n' || after === '\r')) {
      const start = idx + marker.length;
      const rest = text.slice(start).replace(/^\r?\n/, '');
      const next = rest.search(/\n## /);
      return next < 0 ? rest : rest.slice(0, next);
    }
    from = idx + marker.length;
  }
  return '';
}

function variantSection(screenBody, id) {
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startRe = new RegExp(`^### Variant: ${esc}\\s*$`, 'm');
  const start = screenBody.search(startRe);
  if (start < 0) {
    return '';
  }
  const rest = screenBody.slice(start);
  const next = rest.search(/\n### /);
  return next < 0 ? rest : rest.slice(0, next);
}

function sectionComplete(body) {
  const bullets = (body.match(/^- \*\*/gm) || []).length;
  return bullets >= 3 && body.trim().length >= 80;
}

export {
  endpointFiles,
  exportedFunctions,
  extractEndpoints,
  extractFunctions,
  extractScreens,
  screenFiles,
  sectionBody,
  walk,
};

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const text = handbookText();
  const missing = [];

  const fns = extractFunctions(path.join(ROOT, 'src'));
  for (const n of [...fns].sort()) {
    if (!headingRe('Function', n).test(text)) {
      missing.push(`Function: ${n} (missing ## Function: ${n})`);
    } else if (!sectionComplete(sectionBody(text, 'Function', n))) {
      missing.push(`Function: ${n} (incomplete — need ≥3 "- **…**" bullets and ≥80 characters)`);
    }
  }

  const screens = extractScreens();
  for (const n of [...screens].sort()) {
    if (!headingRe('Screen', n).test(text)) {
      missing.push(`Screen: ${n} (missing ## Screen: ${n})`);
    } else if (!sectionComplete(sectionBody(text, 'Screen', n))) {
      missing.push(`Screen: ${n} (incomplete)`);
    }
  }

  for (const route of [...screens].sort()) {
    if (isHandbookDocRoute(route)) {
      continue;
    }
    if (!SCREEN_VARIANTS.some((variant) => variant.route === route)) {
      missing.push(`Screen ${route} has no entries in scripts/screen-variants.mjs`);
    }
  }

  const screensMd = path.join(HANDBOOK_DIR, 'screens.md');
  const screensText = fs.existsSync(screensMd) ? fs.readFileSync(screensMd, 'utf8') : '';
  for (const variant of SCREEN_VARIANTS) {
    const body = sectionBody(screensText, 'Screen', variant.route);
    const headingReVar = new RegExp(
      `^### Variant: ${variant.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
      'm',
    );
    if (!headingReVar.test(body)) {
      missing.push(
        `Screen ${variant.route} missing ### Variant: ${variant.id} (every UI state must be a handbook variant)`,
      );
      continue;
    }
    const escapedImage = variant.image.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const variantSlice = variantSection(body, variant.id);
    const imageRe = new RegExp(`!\\[[^\\]]*\\]\\(images/${escapedImage}\\)`);
    if (!imageRe.test(variantSlice)) {
      missing.push(
        `Screen ${variant.route} variant ${variant.id} has no ![…](images/${variant.image})`,
      );
    }
  }

  const endpoints = extractEndpoints();
  for (const n of [...endpoints].sort()) {
    if (!headingRe('Endpoint', n).test(text)) {
      missing.push(`Endpoint: ${n} (missing ## Endpoint: ${n})`);
    } else if (!sectionComplete(sectionBody(text, 'Endpoint', n))) {
      missing.push(`Endpoint: ${n} (incomplete)`);
    }
  }

  if (fns.size === 0 && screens.size === 0 && endpoints.size === 0) {
    console.error('HANDBOOK: no functions, screens, or endpoints discovered — refusing to pass');
    process.exit(1);
  }

  if (missing.length) {
    console.error('HANDBOOK INCOMPLETE:');
    for (const line of missing) {
      console.error(`  - ${line}`);
    }
    process.exit(1);
  }

  console.log(
    'Handbook complete: ' +
      `${fns.size} functions, ${screens.size} screens, ${endpoints.size} endpoints.`,
  );
}
