import path from 'node:path';
import type { Route } from '@playwright/test';

/** The map library the homepage loads from unpkg.com: its script and its styles. */
export const MAP_LIBRARY =
  /^https:\/\/unpkg\.com\/maplibre-gl@5\.6\.1\/dist\/maplibre-gl\.(js|css)$/;

/**
 * Serves the map library from the installed package of the same version, so a
 * test of the map needs no network.
 *
 * @param route - Request for a file of {@link MAP_LIBRARY}.
 */
export async function fulfillMapLibrary(route: Route): Promise<void> {
  const file = path.basename(new URL(route.request().url()).pathname);
  await route.fulfill({ path: path.resolve('node_modules/maplibre-gl/dist', file) });
}
