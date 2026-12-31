import { FlatCompat } from '@eslint/eslintrc';
import tsdoc from 'eslint-plugin-tsdoc';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

/** What answers requests itself, starts a browser or keeps a session: never in a shared spec. */
const GUARDED_NAMES = [
  ...['route', 'unroute', 'unrouteAll', 'routeFromHAR', 'routeWebSocket'],
  ...['newCDPSession', 'browser', 'browserType', 'playwright', 'storageState', 'serviceWorkers'],
  ...['launch', 'launchPersistentContext', 'launchServer', 'connect', 'connectOverCDP'],
  ...['launchOptions', 'proxy', 'constructor', 'getBuiltinModule', 'tracing'],
];

const config = [
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'environment-results/**',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { tsdoc },
    rules: {
      'tsdoc/syntax': 'warn',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['src/__tests__/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
    },
  },
  {
    // `use` is what Playwright calls the argument of a fixture, not the React hook.
    files: ['e2e/fixtures/**/*.ts'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // The shared specs also run against the running systems, where they only read (CONTRIBUTING.md, Live check): they
    // take everything from the fixture named here, and go around the request guard nowhere.
    files: ['e2e/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.\\./fixtures/environment$)',
              message:
                'A shared spec imports only fixtures/environment (CONTRIBUTING.md, Live check).',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['fetch', 'globalThis', 'global', 'process', 'require', 'eval', 'Function', 'Reflect'],
        ...['EventSource', 'WebSocket', 'Worker', 'SharedWorker'],
      ],
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'A shared spec loads nothing at run time.' },
        {
          selector:
            ':matches(MemberExpression, Property)[computed=true] > :matches(TemplateLiteral, TSAsExpression):matches(.property, .key)',
          message:
            'A shared spec writes the name of a member as it is, so that the rule below can read it.',
        },
        // each name as `a.name`, `{ name }` and `a['name']`
        ...['name', 'value'].map((attribute) => ({
          selector: `:matches(MemberExpression > .property, Property > .key)[${attribute}=/^(${GUARDED_NAMES.join('|')})$/]`,
          message:
            'A shared spec neither answers requests itself nor goes around the request guard.',
        })),
      ],
    },
  },
];

export default config;
