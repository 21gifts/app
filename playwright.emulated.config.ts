import { defineConfig } from '@playwright/test';
import config from './playwright.config';

/**
 * The same tests with a browser of another platform, emulated and about ten times slower
 * (scripts/heavy-runs/prepare.mjs). Only the waiting is longer; every comparison is the same.
 */
export default defineConfig(config, {
  timeout: 240_000,
  expect: { timeout: 60_000 },
});
