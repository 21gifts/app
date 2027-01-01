import { cleanup, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithLocale } from '@/__tests__/render-with-locale';
import { HomeShops } from '@/app/(marketing)/HomeShops';
import { getCatalog } from '@/lib/messages';

vi.mock('next/link', () => ({
  default: ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: ReactNode;
  }) => (
    <a href={href} className={className} data-next-link="">
      {children}
    </a>
  ),
}));

const messages = getCatalog('en');

const copy = {
  lead: messages['homeShops.lead'],
  view: messages['homeShops.view'],
  map: messages['homeShops.map'],
  table: messages['homeShops.table'],
  country: messages['homeShops.country'],
  all: messages['homeShops.all'],
  empty: messages['homeShops.empty'],
  error: messages['map.error'],
  retry: messages['forum.retry'],
  colName: messages['homeShops.colName'],
  colLocation: messages['homeShops.colLocation'],
  colCountry: messages['homeShops.colCountry'],
  colUrl: messages['homeShops.colUrl'],
  csv: messages['homeShops.csv'],
  zoomIn: messages['homeShops.zoomIn'],
  zoomOut: messages['homeShops.zoomOut'],
  resetBearing: messages['homeShops.resetBearing'],
  toggleAttribution: messages['homeShops.toggleAttribution'],
  mapFeedback: messages['homeShops.mapFeedback'],
  closePopup: messages['homeShops.closePopup'],
  mapTitle: messages['homeShops.mapTitle'],
};

const SHOPS = '/forum/messages/shops/public';
const MAP_SCRIPT = 'https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js';
const MAP_CSS = 'https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.css';
const TILE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const FRAME_PADDING = { top: 56, bottom: 72, left: 56, right: 88 };
const HOME_CENTER: [number, number] = [8.23, 46.8];

const originalLocation = window.location;

type Place = Record<string, unknown>;

type PendingCall = {
  url: string;
  init: RequestInit;
  signal: AbortSignal;
  resolve: (response: Response) => void;
  reject: (reason: unknown) => void;
};

type MapDouble = {
  zoom: number | undefined;
  transform: { zoom: number | undefined };
  addControl: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  setCenter: ReturnType<typeof vi.fn>;
  setZoom: ReturnType<typeof vi.fn>;
  easeTo: ReturnType<typeof vi.fn>;
  cameraForBounds?: ReturnType<typeof vi.fn>;
  fitBounds: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  getZoom?: ReturnType<typeof vi.fn>;
  loaded?: () => boolean;
};

type MarkerDouble = {
  element: HTMLElement;
  setLngLat: ReturnType<typeof vi.fn>;
  setPopup: ReturnType<typeof vi.fn>;
  addTo: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  getLngLat: ReturnType<typeof vi.fn>;
};

type PopupDouble = {
  offset: number;
  content: HTMLElement | null;
  setDOMContent: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  originalRemove: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  emit: (event: string) => void;
};

type BoundsDouble = { extend: ReturnType<typeof vi.fn> };

type MapOptions = {
  container: HTMLElement;
  style: string | Record<string, unknown>;
  center: [number, number];
  zoom: number;
  renderWorldCopies?: boolean;
  trackResize?: boolean;
  attributionControl?: { compact: boolean; customAttribution: string };
  locale?: Record<string, string>;
};

type LibDouble = {
  maps: MapDouble[];
  options: MapOptions[];
  markers: MarkerDouble[];
  popups: PopupDouble[];
  bounds: BoundsDouble[];
  navigationCalls: { count: number };
};

type MapLibreLib = NonNullable<Window['maplibregl']>;

const pending: PendingCall[] = [];

function setHostname(hostname: string): void {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { hostname, href: `https://${hostname}/`, origin: `https://${hostname}` },
  });
}

function restoreHostname(): void {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: originalLocation,
  });
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function installFetch(): void {
  const fetchMock: typeof fetch = (input, init) => {
    if (init === undefined) throw new Error('missing init');
    const signal = init.signal;
    if (signal === null || signal === undefined) throw new Error('missing signal');
    const url = requestUrl(input);
    return new Promise<Response>((resolve, reject) => {
      pending.push({ url, init, signal, resolve, reject });
    });
  };
  vi.stubGlobal('fetch', fetchMock);
}

function callsTo(part: string): PendingCall[] {
  return pending.filter((item) => item.url.includes(part));
}

function latestShops(): PendingCall {
  const call = callsTo(SHOPS).at(-1);
  if (call === undefined) throw new Error('missing shops call');
  return call;
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function rawJsonResponse(body: unknown): Response {
  const response = new Response('null', {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  Object.defineProperty(response, 'json', { value: () => Promise.resolve(body) });
  return response;
}

/** Answers the newest shop list request with these rows. */
async function resolveShops(body: { shops: readonly unknown[] }, status = 200): Promise<void> {
  await act(async () => {
    latestShops().resolve(jsonResponse(body, status));
  });
}

async function resolveRaw(response: Response): Promise<void> {
  await act(async () => {
    latestShops().resolve(response);
  });
}

function npub(seed: string): string {
  return `npub1${seed.repeat(58)}`;
}

let shopSerial = 0;

/**
 * One public shop. `lon` is accepted as an alias of `lng`, `country` as the
 * ISO code, and `photo` adds a `photoUrl`.
 */
function shopRow(name: string, extra: Place): Place {
  shopSerial += 1;
  const { lon, country, photo, ...rest } = extra;
  const row: Place = {
    id: `00000000-0000-4000-8000-${String(shopSerial).padStart(12, '0')}`,
    name,
    description: '',
    lat: 14.6,
    lng: 121,
    street: '',
    houseNumber: '',
    postalCode: '',
    city: '',
    country: '',
    countryCode: 'PH',
    shopNpub: npub('q'),
    ...rest,
  };
  if (lon !== undefined) row['lng'] = lon;
  if (country !== undefined) row['countryCode'] = country;
  if (photo === true)
    row['photoUrl'] = `https://api.21.gifts/messages/${String(row['id'])}/photo.jpg`;
  return row;
}

function shopsBody(rows: readonly unknown[]): { shops: readonly unknown[] } {
  return { shops: rows };
}

function renderShops(): ReturnType<typeof renderWithLocale> {
  return renderWithLocale(<HomeShops copy={copy} locale="en" />);
}

function menuButton(label: string): HTMLElement {
  return screen.getByRole('combobox', { name: label });
}

function openMenu(label: string): HTMLElement {
  const button = menuButton(label);
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
  return button;
}

function listboxOptions(): HTMLElement[] {
  return screen.getAllByRole('listbox').flatMap((box) => within(box).getAllByRole('option'));
}

function chooseOption(label: string): void {
  const option = listboxOptions().find(
    (item) => item.getAttribute('data-value') === label || item.textContent?.trim() === label,
  );
  if (option === undefined) throw new Error(`missing option ${label}`);
  fireEvent.click(option);
}

function optionLabels(): string[] {
  const boxes = screen.getAllByRole('listbox');
  const box = boxes[boxes.length - 1];
  if (box === undefined) throw new Error('listbox');
  return within(box)
    .getAllByRole('option')
    .map((option) => {
      const text = option.textContent;
      if (text === null) throw new Error('option');
      return text;
    });
}

function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new Error('csv bytes'));
        return;
      }
      resolve(new Uint8Array(reader.result));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('csv bytes'));
    };
    reader.readAsArrayBuffer(blob);
  });
}

function tableShell(): HTMLElement {
  const table = screen.getByRole('table', { hidden: true });
  const parent = table.parentElement;
  if (parent === null) throw new Error('table shell');
  return parent;
}

function bodyNames(): string[] {
  const table = screen.getByRole('table', { hidden: true });
  const names: string[] = [];
  for (const row of within(table).getAllByRole('row', { hidden: true })) {
    const cell = within(row).queryAllByRole('cell', { hidden: true })[0];
    if (cell === undefined) continue;
    const text = cell.firstChild?.textContent ?? '';
    names.push(text);
  }
  return names;
}

function rowByName(name: string): HTMLElement {
  const table = screen.getByRole('table', { hidden: true });
  for (const row of within(table).getAllByRole('row', { hidden: true })) {
    const cell = within(row).queryAllByRole('cell', { hidden: true })[0];
    if (cell !== undefined && (cell.firstChild?.textContent ?? '') === name) return row;
  }
  throw new Error(`missing row ${name}`);
}

function cellTexts(name: string): string[] {
  return within(rowByName(name))
    .getAllByRole('cell', { hidden: true })
    .map((cell, index) => {
      if (index === 0) return cell.firstChild?.textContent ?? '';
      const text = cell.textContent;
      if (text === null) throw new Error('cell');
      return text;
    });
}

function addDecoys(): void {
  const script = document.createElement('script');
  script.src = 'https://example.com/other.js';
  document.head.appendChild(script);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://example.com/other.css';
  document.head.appendChild(link);
}

function clearMapDom(): void {
  for (const node of document.querySelectorAll('script')) {
    const src = node.getAttribute('src');
    if (src === MAP_SCRIPT || src === 'https://example.com/other.js') node.remove();
  }
  for (const node of document.querySelectorAll('link')) {
    const href = node.getAttribute('href');
    if (href === MAP_CSS || href === 'https://example.com/other.css') node.remove();
  }
  delete window.maplibregl;
}

function mapScript(): HTMLScriptElement {
  for (const node of document.querySelectorAll('script')) {
    if (node.getAttribute('src') === MAP_SCRIPT && node instanceof HTMLScriptElement) return node;
  }
  throw new Error('missing map script');
}

function installMapLibre(): LibDouble {
  const maps: MapDouble[] = [];
  const options: MapOptions[] = [];
  const markers: MarkerDouble[] = [];
  const popups: PopupDouble[] = [];
  const bounds: BoundsDouble[] = [];
  const navigationCalls = { count: 0 };

  function NavigationControl(): object {
    navigationCalls.count += 1;
    return {};
  }

  function Map(_options: MapOptions): MapDouble {
    options.push(_options);
    const transform: { zoom: number | undefined } = { zoom: _options.zoom };
    function mapZoom(this: { transform: { zoom: number | undefined } }): number | undefined {
      return this.transform.zoom;
    }
    const map: MapDouble = {
      zoom: transform.zoom,
      transform,
      addControl: vi.fn(mapZoom),
      resize: vi.fn(mapZoom),
      setCenter: vi.fn(mapZoom),
      setZoom: vi.fn(mapZoom),
      easeTo: vi.fn(mapZoom),
      cameraForBounds: vi.fn(() => ({ zoom: 17.5 })),
      fitBounds: vi.fn(mapZoom),
      remove: vi.fn(mapZoom),
      getZoom: vi.fn(mapZoom),
    };
    maps.push(map);
    return map;
  }

  function Marker(input: { element: HTMLElement }): MarkerDouble {
    const marker: MarkerDouble = {
      element: input.element,
      setLngLat: vi.fn(),
      setPopup: vi.fn(() => marker),
      addTo: vi.fn(() => {
        document.body.appendChild(input.element);
      }),
      remove: vi.fn(() => {
        if (input.element.parentNode !== null) input.element.remove();
      }),
      getLngLat: vi.fn(() => ({ lng: 0, lat: 0 })),
    };
    markers.push(marker);
    return marker;
  }

  function Popup(input: { offset: number }): PopupDouble {
    const handlers: Record<string, (() => void)[]> = {};
    const originalRemove = vi.fn();
    const popup: PopupDouble = {
      offset: input.offset,
      content: null,
      setDOMContent: vi.fn((content: HTMLElement) => {
        popup.content = content;
        return popup;
      }),
      remove: originalRemove,
      originalRemove,
      on: vi.fn((event: string, handler: () => void) => {
        const list = handlers[event] ?? [];
        list.push(handler);
        handlers[event] = list;
      }),
      emit(event: string): void {
        for (const handler of handlers[event] ?? []) handler();
      },
    };
    popups.push(popup);
    return popup;
  }

  function LngLatBounds(): BoundsDouble {
    const box: BoundsDouble = { extend: vi.fn() };
    bounds.push(box);
    return box;
  }

  window.maplibregl = {
    Map,
    NavigationControl,
    Marker,
    Popup,
    LngLatBounds,
  } as unknown as MapLibreLib;

  return { maps, options, markers, popups, bounds, navigationCalls };
}

function firstMap(lib: LibDouble): MapDouble {
  const map = lib.maps[0];
  if (map === undefined) throw new Error('missing map');
  return map;
}

function firstOptions(lib: LibDouble): MapOptions {
  const options = lib.options[0];
  if (options === undefined) throw new Error('missing map options');
  return options;
}

async function settleStyle(): Promise<void> {
  const call = callsTo('openfreemap').at(-1);
  if (call === undefined) return;
  await act(async () => {
    call.resolve(jsonResponse({ layers: [] }, 200));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function fireScript(type: 'load' | 'error', settle = true): Promise<void> {
  const script = mapScript();
  await act(async () => {
    script.dispatchEvent(new Event(type));
  });
  if (settle && type === 'load') await settleStyle();
}

function expectOmit(call: PendingCall): void {
  expect(call.init.credentials).toBe('omit');
  expect(call.signal).toBeInstanceOf(AbortSignal);
}

function expectNoSecretWords(): void {
  const section = document.getElementById('shops');
  if (section === null) throw new Error('missing shops');
  const text = section.textContent;
  if (text === null) throw new Error('missing text');
  expect(text).not.toContain('Lightning');
  expect(text).not.toContain('LNURL');
  expect(text).not.toContain('passkey');
}

describe('HomeShops', () => {
  beforeEach(() => {
    pending.length = 0;
    setHostname('localhost');
    installFetch();
    addDecoys();
  });

  afterEach(() => {
    cleanup();
    pending.length = 0;
    restoreHostname();
    clearMapDom();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sends no message catalog to the browser', () => {
    // The start page would carry the messages of every language in its script.
    const source = readFileSync('src/app/(marketing)/HomeShops.tsx', 'utf8');
    expect(source).not.toContain("'@/lib/messages'");
  });

  it('loads the public shop list from the same origin and keeps the map in front', async () => {
    renderShops();
    expectNoSecretWords();
    expect(document.getElementById('shops')).toBeTruthy();
    const heading = screen.getByRole('heading', { name: copy.lead });
    expect(heading).toBeTruthy();
    expect(screen.getAllByRole('heading', { name: copy.lead })).toHaveLength(1);
    const section = document.getElementById('shops');
    if (section === null) throw new Error('missing shops');
    expect(section.getAttribute('style')).toBeNull();
    expect(section.querySelector('style')).toBeNull();
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(section.className).toBe(
      'scroll-mt-20 border-b border-ink/10 bg-paper px-5 py-16 text-ink scheme-light [--color-app-border:#e5e5e5] [--color-app-border-strong:#d4d4d4] [--color-app-btn:#171717] [--color-app-btn-fg:#ffffff] [--color-app-btn-hover:#404040] [--color-app-card:#ffffff] [--color-app-card-muted:#fafafa] [--color-app-danger:#b91c1c] [--color-app-fg:#171717] [--color-app-focus:#171717] [--color-app-hover:#fafafa] [--color-app-muted:#525252] sm:py-20',
    );
    expect(heading.className).toBe(
      'text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl',
    );
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    expect(mapNode.getAttribute('style')).toBeNull();
    expect(mapNode.className).toBe('h-[26rem] w-full sm:h-[30rem]');
    expect(mapNode.hasAttribute('hidden')).toBe(false);
    expect(tableShell().hasAttribute('hidden')).toBe(true);
    expect(screen.queryByRole('combobox')).toBeNull();
    const csv = screen.getByRole('button', { name: copy.csv, hidden: true });
    expect(csv.className).toContain('min-h-11');
    expect(csv.className).toContain('rounded-full');
    expect(csv.className).toContain('border');
    expect(csv.getAttribute('type')).toBe('button');
    const viewGroup = screen.getByRole('group', { name: copy.view });
    expect(viewGroup.getAttribute('style')).toBeNull();
    expect(viewGroup.className).toContain('rounded-full');
    expect(viewGroup.className).toContain('bg-app-card-muted');
    expect(viewGroup.className).toContain('sm:ml-auto');
    const mapButton = screen.getByRole('button', { name: copy.map });
    const tableButton = screen.getByRole('button', { name: copy.table });
    expect(mapButton.getAttribute('style')).toBeNull();
    expect(tableButton.getAttribute('style')).toBeNull();
    expect(mapButton.getAttribute('aria-pressed')).toBe('true');
    expect(mapButton.className).toContain('bg-app-btn');
    expect(mapButton.className).toContain('text-app-btn-fg');
    expect(tableButton.getAttribute('aria-pressed')).toBe('false');
    expect(tableButton.className).toContain('text-app-muted');
    expect(screen.queryByText(copy.error)).toBeNull();
    expect(screen.queryByText(copy.empty)).toBeNull();
    expect(callsTo(SHOPS)).toHaveLength(1);
    const shopsCall = latestShops();
    expect(shopsCall.url).toBe(SHOPS);
    expectOmit(shopsCall);
    expect(pending.some((call) => call.url.includes('opencryptopay'))).toBe(false);
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(1);
    expect(mapScript().getAttribute('data-shops-map')).toBe('loading');
    expect(document.querySelectorAll(`link[href="${MAP_CSS}"]`)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    expect(mapNode.hasAttribute('hidden')).toBe(true);
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: copy.map }));
    expect(mapNode.hasAttribute('hidden')).toBe(false);
    expect(tableShell().hasAttribute('hidden')).toBe(true);
  });

  it('copies the page nonce onto the map script', () => {
    const carrier = document.createElement('script');
    carrier.nonce = 'qCnoncevaluehere==';
    document.head.appendChild(carrier);
    try {
      renderShops();
      expect(mapScript().nonce).toBe('qCnoncevaluehere==');
    } finally {
      carrier.remove();
    }
  });

  it('shows the error text when the response is not usable and hides empty', async () => {
    renderShops();
    await resolveShops({ shops: [] }, 503);
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(screen.queryByText(copy.empty)).toBeNull();
    cleanup();
    pending.length = 0;

    renderShops();
    await resolveRaw(new Response('NOPE', { status: 200 }));
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    cleanup();
    pending.length = 0;

    renderShops();
    await resolveRaw(jsonResponse({ shops: { bad: true } }, 200));
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(screen.queryByText(copy.empty)).toBeNull();
  });

  it('reloads the list from Try again and shows the error again when that reload fails', async () => {
    renderShops();
    await resolveShops({ shops: [] }, 503);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(copy.error);
    });
    const alert = screen.getByRole('alert');
    expect(alert.className).toBe('text-center text-sm text-app-danger');
    expect(screen.queryByText(copy.empty)).toBeNull();
    expect(screen.getByRole('button', { name: copy.map }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    const retry = screen.getByRole('button', { name: copy.retry });
    expect(retry.getAttribute('type')).toBe('button');
    expect(retry.className).toContain('min-h-11');
    expect(retry.className).toContain('rounded-full');

    fireEvent.click(retry);
    await waitFor(() => {
      expect(callsTo(SHOPS)).toHaveLength(2);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    await resolveShops({ shops: [] }, 503);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(copy.error);
    });
    expect(screen.queryByText(copy.empty)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    await waitFor(() => {
      expect(callsTo(SHOPS)).toHaveLength(3);
    });
    await resolveShops(shopsBody([shopRow('Back', {})]));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(bodyNames()).toEqual(['Back']);
  });

  it('ignores an abort and a late result after unmount', async () => {
    const view = renderShops();
    const first = latestShops();
    view.unmount();
    expect(first.signal.aborted).toBe(true);
    await act(async () => {
      first.resolve(jsonResponse(shopsBody([shopRow('Sample', {})]), 200));
    });
    expect(document.body.textContent).not.toContain('Sample');
    pending.length = 0;

    const rejected = renderShops();
    const failing = latestShops();
    rejected.unmount();
    await act(async () => {
      failing.reject(new Error('late'));
    });
    expect(document.body.textContent).not.toContain(copy.error);
    pending.length = 0;

    renderShops();
    const aborted = latestShops();
    await act(async () => {
      aborted.reject(new DOMException('aborted', 'AbortError'));
    });
    expect(screen.queryByText(copy.error)).toBeTruthy();
    cleanup();
    pending.length = 0;

    renderShops();
    await act(async () => {
      latestShops().reject('boom');
    });
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(screen.queryByText(copy.empty)).toBeNull();
  });

  it('shows empty only when the list is ready and has no rows', async () => {
    renderShops();
    expect(screen.queryByText(copy.empty)).toBeNull();
    await resolveShops(shopsBody([]));
    await waitFor(() => {
      expect(screen.getByText(copy.empty)).toBeTruthy();
    });
    expect(screen.queryByText(copy.error)).toBeNull();
    expect(screen.getByRole('heading', { name: copy.lead })).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('offers the countries of the shops and filters rows on the client', async () => {
    const rows = shopsBody([
      shopRow('Ann', { country: 'PH' }),
      shopRow('Bea', { country: 'DE' }),
      shopRow('Cia', { country: 'PH' }),
      shopRow('Sea', { country: null }),
    ]);
    renderShops();
    await resolveShops(rows);
    await waitFor(() => {
      expect(bodyNames()).toEqual(['Ann', 'Bea', 'Cia', 'Sea']);
    });
    openMenu(copy.country);
    expect(optionLabels()).toEqual([copy.all, 'Germany', 'Philippines']);
    chooseOption('PH');
    expect(bodyNames()).toEqual(['Ann', 'Cia']);
    expect(callsTo(SHOPS)).toHaveLength(1);
    openMenu(copy.country);
    chooseOption('DE');
    expect(bodyNames()).toEqual(['Bea']);
    openMenu(copy.country);
    chooseOption('');
    expect(bodyNames()).toEqual(['Ann', 'Bea', 'Cia', 'Sea']);
  });

  it('offers no country filter when every shop is in one country', async () => {
    renderShops();
    await resolveShops(
      shopsBody([shopRow('Ann', { country: 'PH' }), shopRow('Bea', { country: 'PH' })]),
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(bodyNames()).toEqual(['Ann', 'Bea']);
    expect(screen.queryByRole('columnheader', { name: copy.colCountry, hidden: true })).toBeNull();
  });

  it('offers no country filter for one country plus a shop without a country', async () => {
    renderShops();
    await resolveShops(
      shopsBody([shopRow('Ann', { country: 'PH' }), shopRow('Sea', { country: null })]),
    );
    expect(bodyNames()).toEqual(['Ann', 'Sea']);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('renders location, links, and sorted names in the table', async () => {
    const rows = shopsBody([
      null,
      ['skip'],
      shopRow('Zed', {
        shopNpub: npub('z'),
        street: 'Rizal',
        houseNumber: '1',
        postalCode: '1000',
        city: 'Manila',
        country: 'PH',
      }),
      shopRow('Ann', { shopNpub: npub('p'), street: ' OnlyStreet ', country: 'DE' }),
      shopRow('Only city', { city: 'OnlyCity' }),
      shopRow('Blank spot', {}),
      shopRow('House only', { houseNumber: '9' }),
      shopRow('Postal only', { postalCode: '4000' }),
      shopRow('Not a shop', { shopNpub: 'not-an-npub' }),
      shopRow('Off the map', { lat: 91 }),
      shopRow('   ', {}),
    ]);
    renderShops();
    await resolveShops(rows);
    await waitFor(() => {
      expect(bodyNames()[0]).toBe('');
    });
    expect(bodyNames()).toEqual([
      '',
      'Ann',
      'Blank spot',
      'House only',
      'Only city',
      'Postal only',
      'Zed',
    ]);
    expect(screen.queryByText('Not a shop')).toBeNull();
    expect(screen.queryByText('Off the map')).toBeNull();

    expect(cellTexts('Zed')).toEqual(['Zed', 'Rizal 1, 1000 Manila', 'Philippines']);
    const zedLink = within(rowByName('Zed')).getByRole('link', { hidden: true });
    expect(zedLink.getAttribute('href')).toBe(`/${npub('z')}`);
    expect(zedLink.className).toBe('font-medium underline underline-offset-2');
    expect(zedLink.className).not.toContain('text-accent');
    expect(cellTexts('Ann')[1]).toBe('OnlyStreet');
    expect(cellTexts('Ann')[2]).toBe('Germany');
    expect(within(rowByName('Ann')).getByRole('link', { hidden: true }).getAttribute('href')).toBe(
      `/${npub('p')}`,
    );
    expect(cellTexts('Only city')[1]).toBe('OnlyCity');
    expect(cellTexts('Blank spot')[1]).toBe('');
    expect(cellTexts('House only')[1]).toBe('9');
    expect(cellTexts('Postal only')[1]).toBe('4000');

    const table = screen.getByRole('table', { hidden: true });
    const headers = within(table).getAllByRole('columnheader', { hidden: true });
    expect(textOf(headers[0])).toBe(copy.colName);
    expect(textOf(headers[1])).toBe(copy.colLocation);
    expect(textOf(headers[2])).toBe(copy.colCountry);
    expect(headers[3]).toBeUndefined();
    const header = headers[0];
    if (header === undefined) throw new Error('missing header');
    const headerRow = header.closest('tr');
    if (headerRow === null) throw new Error('missing header row');
    expect(headerRow.className).toContain('text-ink/60');
  });

  it('frames one marker, skips bad coordinates, and does not resize on the first map', async () => {
    const lib = installMapLibre();
    const rows = shopsBody([
      shopRow('Pin', { lat: 14.6, lon: 121 }),
      shopRow('BadString', { lat: '14', lon: 121 }),
      shopRow('BadHigh', { lat: 91, lon: 0 }),
      shopRow('BadLow', { lat: -91, lon: 0 }),
      shopRow('BadLonHigh', { lat: 0, lon: 181 }),
      shopRow('BadLonLow', { lat: 0, lon: -181 }),
      shopRow('NoLat', { lat: undefined }),
    ]);
    renderShops();
    await resolveShops(rows);
    expect(lib.maps).toHaveLength(0);
    await fireScript('load');
    const map = firstMap(lib);
    const options = firstOptions(lib);
    expect(options.container).toBe(document.getElementById('shop-places-map'));
    expect(options.style).toEqual({ layers: [] });
    expect(options.center).toEqual(HOME_CENTER);
    expect(options.locale).toEqual({
      'NavigationControl.ZoomIn': copy.zoomIn,
      'NavigationControl.ZoomOut': copy.zoomOut,
      'NavigationControl.ResetBearing': copy.resetBearing,
      'AttributionControl.ToggleAttribution': copy.toggleAttribution,
      'AttributionControl.MapFeedback': copy.mapFeedback,
      'Popup.Close': copy.closePopup,
      'Map.Title': copy.mapTitle,
    });
    expect(options.zoom).toBe(7);
    expect(options.renderWorldCopies).toBe(false);
    expect(options.trackResize).toBe(false);
    expect(options.attributionControl).toEqual({
      compact: true,
      customAttribution: '<a href="https://maplibre.org/" target="_blank">MapLibre</a>',
    });
    expect(lib.navigationCalls.count).toBe(1);
    expect(map.addControl).toHaveBeenCalledWith({}, 'top-right');
    expect(lib.markers).toHaveLength(1);
    const marker = lib.markers[0];
    if (marker === undefined) throw new Error('missing marker');
    expect(marker.element.tagName).toBe('BUTTON');
    expect(marker.element.getAttribute('type')).toBe('button');
    expect(marker.element.getAttribute('style')).toBeNull();
    expect(marker.element.className).toBe('shop-place-marker');
    expect(marker.element.title).toBe('');
    expect(marker.element.getAttribute('aria-label')).toBe('Pin');
    expect(marker.setLngLat).toHaveBeenCalledWith([121, 14.6]);
    expect(marker.setPopup).toHaveBeenCalledWith(lib.popups[0]);
    expect(marker.addTo).toHaveBeenCalledWith(map);
    expect(map.easeTo).toHaveBeenCalledWith({
      center: [121, 14.6],
      zoom: 12,
      duration: 0,
      animate: false,
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.resize).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    expect(map.resize).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.map }));
    expect(map.resize).toHaveBeenCalledTimes(1);
    expect(map.easeTo).toHaveBeenNthCalledWith(2, {
      center: [121, 14.6],
      zoom: 12,
      duration: 800,
    });

    expect(document.body.contains(marker.element)).toBe(true);
    const pinClick = vi.spyOn(marker.element, 'click');
    fireEvent.keyDown(marker.element, { key: 'Enter' });
    fireEvent.keyDown(marker.element, { key: ' ' });
    fireEvent.keyDown(marker.element, { key: 'a' });
    expect(pinClick).toHaveBeenCalledTimes(2);
    pinClick.mockRestore();
    cleanup();
    expect(map.remove).toHaveBeenCalledTimes(1);
    expect(marker.remove).toHaveBeenCalledTimes(1);
    expect(document.body.contains(marker.element)).toBe(false);
  });

  it('fits several markers and paints them all the same', async () => {
    const lib = installMapLibre();
    const rows = shopsBody([
      shopRow('Ann', { lat: 14.6, lon: 121, shopNpub: npub('q') }),
      shopRow('Bea', { lat: 10, lon: 20, shopNpub: npub('p') }),
      shopRow('Cia', { lat: 1, lon: 2, shopNpub: npub('z') }),
      shopRow('Dee', { lat: -90, lon: -180, shopNpub: npub('a') }),
      shopRow('Eve', { lat: 90, lon: 180, shopNpub: npub('c') }),
      shopRow('Fay', { lat: 5, lon: 6, shopNpub: npub('d') }),
      shopRow('Gus', { lat: 7, lon: 8, shopNpub: npub('g') }),
    ]);
    renderShops();
    await resolveShops(rows);
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.fitBounds).toHaveBeenCalledWith(lib.bounds[0], {
      padding: FRAME_PADDING,
      maxZoom: 12,
      duration: 0,
      animate: false,
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
    const box = lib.bounds[0];
    if (box === undefined) throw new Error('bounds');
    expect(box.extend).toHaveBeenCalledWith([-180, -90]);
    expect(box.extend).toHaveBeenCalledWith([180, 90]);
    const classes = new Set(lib.markers.map((item) => item.element.className));
    expect([...classes]).toEqual(['shop-place-marker']);
    expect(lib.markers.map((item) => item.element.getAttribute('aria-label'))).toEqual([
      'Ann',
      'Bea',
      'Cia',
      'Dee',
      'Eve',
      'Fay',
      'Gus',
    ]);
    const gus = lib.popups.find(
      (popup) => popup.content?.querySelector('a')?.textContent === 'Gus',
    );
    if (gus === undefined || gus.content === null) throw new Error('missing Gus popup');
    expect(gus.content.querySelectorAll('p')).toHaveLength(0);
    expect(gus.content.children).toHaveLength(2);
  });

  it('jumps the first frame and an unloaded map, then animates a later frame', async () => {
    const lib = installMapLibre();
    const Original = window.maplibregl?.Map;
    if (window.maplibregl === undefined || Original === undefined) throw new Error('missing map');
    let mapLoaded = true;
    function MapWithLoaded(options: MapOptions): MapDouble {
      const map = new (Original as new (options: MapOptions) => MapDouble)(options);
      map.loaded = () => mapLoaded;
      return map;
    }
    window.maplibregl.Map = MapWithLoaded as unknown as MapLibreLib['Map'];
    const rows = shopsBody([
      shopRow('Ann', { lat: 14.6204, lon: 120.9581 }),
      shopRow('Bea', { lat: -1.29, lon: 36.82 }),
    ]);
    renderShops();
    await resolveShops(rows);
    await fireScript('load');
    const map = firstMap(lib);
    const still = { padding: FRAME_PADDING, maxZoom: 12, duration: 0, animate: false };
    expect(map.loaded?.()).toBe(true);
    expect(map.fitBounds).toHaveBeenNthCalledWith(1, lib.bounds[0], still);
    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    fireEvent.click(screen.getByRole('button', { name: copy.map }));
    expect(map.fitBounds).toHaveBeenNthCalledWith(2, lib.bounds[1], {
      padding: FRAME_PADDING,
      maxZoom: 12,
      duration: 800,
    });
    mapLoaded = false;
    expect(map.loaded?.()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    fireEvent.click(screen.getByRole('button', { name: copy.map }));
    expect(map.fitBounds).toHaveBeenNthCalledWith(3, lib.bounds[2], still);
  });

  it('eases to one pin and to none after a two-pin frame', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(
      shopsBody([
        shopRow('Manila', { country: 'PH', lat: 14.6, lon: 121 }),
        shopRow('Berlin', { country: 'DE', lat: 52.5, lon: 13.4 }),
      ]),
    );
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.easeTo).not.toHaveBeenCalled();
    openMenu(copy.country);
    chooseOption('PH');
    expect(map.easeTo).toHaveBeenLastCalledWith({
      center: [121, 14.6],
      zoom: 12,
      duration: 800,
    });
    openMenu(copy.country);
    chooseOption('DE');
    expect(map.easeTo).toHaveBeenLastCalledWith({
      center: [13.4, 52.5],
      zoom: 12,
      duration: 800,
    });
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  it('eases home when the reloaded list has no shops', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops({ shops: [] }, 503);
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.easeTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    await resolveShops(shopsBody([]));
    expect(map.easeTo).toHaveBeenLastCalledWith({
      center: HOME_CENTER,
      zoom: 7,
      duration: 0,
      animate: false,
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
  });

  it('jumps a cluster click on an unloaded map, then animates the next click', async () => {
    const lib = installMapLibre();
    let mapLoaded = false;
    wrapMap((map) => {
      map.loaded = () => mapLoaded;
      Object.assign(map, {
        project(this: { transform: object }) {
          void this.transform;
          return { x: 10, y: 10 };
        },
        unproject(this: { transform: object }) {
          void this.transform;
          return { lng: 121, lat: 14.6 };
        },
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: 14.6, lon: 121 }),
        shopRow('Bea', { lat: 14.61, lon: 121.01 }),
      ]),
    );
    await fireScript('load');
    await act(async () => {
      await Promise.resolve();
    });
    const map = firstMap(lib);
    expect(map.loaded?.()).toBe(false);
    const cluster = screen.getByRole('button', { name: '2 shops' });
    fireEvent.click(cluster);
    const jumped = lib.bounds.at(-1);
    if (jumped === undefined) throw new Error('missing bounds');
    expect(map.fitBounds).toHaveBeenLastCalledWith(jumped, {
      padding: FRAME_PADDING,
      maxZoom: 17.5,
      duration: 0,
      animate: false,
    });
    mapLoaded = true;
    expect(map.loaded?.()).toBe(true);
    fireEvent.click(cluster);
    const animated = lib.bounds.at(-1);
    if (animated === undefined) throw new Error('missing bounds');
    expect(map.fitBounds).toHaveBeenLastCalledWith(animated, {
      padding: FRAME_PADDING,
      maxZoom: 17.5,
      duration: 600,
    });
    expect(map.cameraForBounds).toHaveBeenLastCalledWith(animated, {
      padding: FRAME_PADDING,
      maxZoom: 17.5,
    });
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'unchanged zoom', camera: { zoom: 10 }, zoom: 10, target: 12, loaded: true },
    { label: 'zooming out', camera: { zoom: 9 }, zoom: 10, target: 12, loaded: true },
    { label: 'less than one level', camera: { zoom: 10.99 }, zoom: 10, target: 12, loaded: true },
    { label: 'no camera', camera: undefined, zoom: 10, target: 12, loaded: true },
    { label: 'no zoom', camera: {}, zoom: 10, target: 12, loaded: true },
    { label: 'missing method', camera: null, zoom: 10, target: 12, loaded: true },
    { label: 'zoom cap', camera: { zoom: 16 }, zoom: 16, target: 17.5, loaded: true },
    { label: 'unloaded map', camera: { zoom: 10 }, zoom: 10, target: 12, loaded: false },
  ])('zooms into a map-wide cluster around its marker with $label', async (testCase) => {
    const lib = installMapLibre();
    wrapMap((map) => {
      map.loaded = () => testCase.loaded;
      Object.assign(map, {
        project: (position: [number, number]) => ({ x: position[0] * 10, y: position[1] * 10 }),
        unproject: (point: [number, number]) => ({ lng: point[0] / 10, lat: point[1] / 10 }),
        getContainer: () => document.getElementById('shop-places-map'),
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
    await resolveShops(
      shopsBody(
        Array.from({ length: 20 }, (_, index) =>
          shopRow(`Shop ${index}`, { lat: 20, lon: 1 + index * 4 }),
        ),
      ),
    );
    await fireScript('load');
    const map = firstMap(lib);
    map.transform.zoom = testCase.zoom;
    if (testCase.camera === null) delete map.cameraForBounds;
    else map.cameraForBounds?.mockReturnValue(testCase.camera);
    map.fitBounds.mockClear();
    map.easeTo.mockClear();
    const cluster = screen.getByRole('button', { name: '20 shops' });
    expect(clusterMarker(lib, 'Shop 0').setLngLat).toHaveBeenCalledWith([39, 20]);
    fireEvent.click(cluster);
    expect(map.easeTo).toHaveBeenCalledTimes(1);
    expect(map.easeTo).toHaveBeenCalledWith({
      center: [39, 20],
      zoom: testCase.target,
      ...(testCase.loaded ? { duration: 600 } : { duration: 0, animate: false }),
    });
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it('frames a compact cluster when the estimate gains exactly one zoom level', async () => {
    const { map } = await setupClusterFocus();
    map.cameraForBounds?.mockReturnValue({ zoom: 11 });
    map.fitBounds.mockClear();
    map.easeTo.mockClear();
    fireEvent.click(clusterButton('Ann'));
    expect(map.cameraForBounds).toHaveBeenCalledTimes(1);
    const bounds = map.cameraForBounds?.mock.calls[0]?.[0] as BoundsDouble | undefined;
    if (bounds === undefined) throw new Error('missing camera bounds');
    expect(bounds.extend.mock.calls).toEqual([[[121, 14.6]], [[121.2, 14.6]], [[121.1, 14.6]]]);
    expect(map.cameraForBounds).toHaveBeenCalledWith(bounds, {
      padding: FRAME_PADDING,
      maxZoom: 17.5,
    });
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.fitBounds).toHaveBeenCalledWith(bounds, {
      padding: FRAME_PADDING,
      maxZoom: 17.5,
      duration: 600,
    });
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it('frames again when the map receives its real size, and stops after a cluster click', async () => {
    const observers: { callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] =
      [];
    class RecordingObserver {
      disconnect = vi.fn();
      observe = vi.fn();
      unobserve = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
    }
    vi.stubGlobal('ResizeObserver', RecordingObserver);
    const lib = installMapLibre();
    let width = 0;
    let height = 0;
    wrapMap((map) => {
      Object.assign(map, {
        project(this: { transform: object }) {
          void this.transform;
          return { x: 10, y: 10 };
        },
        unproject(this: { transform: object }) {
          void this.transform;
          return { lng: 121, lat: 14.6 };
        },
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    Object.defineProperty(mapNode, 'clientWidth', { configurable: true, get: () => width });
    Object.defineProperty(mapNode, 'clientHeight', { configurable: true, get: () => height });
    setRect(mapNode, { top: 0, left: 0, bottom: 416, right: 334, width: 334, height: 416 });
    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: 14.6, lon: 121 }),
        shopRow('Bea', { lat: 14.61, lon: 121.01 }),
      ]),
    );
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.resize).not.toHaveBeenCalled();

    width = 334;
    const observer = observers.at(-1);
    if (observer === undefined) throw new Error('missing observer');
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).not.toHaveBeenCalled();

    height = 416;
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.resize).toHaveBeenCalledTimes(1);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    const fitted = lib.bounds.at(-1);
    if (fitted === undefined) throw new Error('missing bounds');
    expect(map.fitBounds).toHaveBeenLastCalledWith(fitted, {
      padding: FRAME_PADDING,
      maxZoom: 12,
      duration: 0,
      animate: false,
    });

    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    width = 400;
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.resize).toHaveBeenCalledTimes(2);
    expect(map.fitBounds).toHaveBeenCalledTimes(2);
    const snapped = lib.bounds.at(-1);
    if (snapped === undefined) throw new Error('missing snapped bounds');
    expect(map.fitBounds).toHaveBeenLastCalledWith(snapped, {
      padding: FRAME_PADDING,
      maxZoom: 12,
      duration: 0,
      animate: false,
    });

    fireEvent.click(screen.getByRole('button', { name: '2 shops' }));
    const afterClick = map.fitBounds.mock.calls.length;
    width = 360;
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).toHaveBeenCalledTimes(afterClick);
    expect(map.resize).toHaveBeenCalledTimes(3);
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).toHaveBeenCalledTimes(afterClick);
    expect(map.resize).toHaveBeenCalledTimes(3);

    cleanup();
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  it('preserves a user-moved view on resize but still frames after programmatic movement', async () => {
    const observers: ResizeObserverCallback[] = [];
    class RecordingObserver {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        observers.push(callback);
      }
    }
    vi.stubGlobal('ResizeObserver', RecordingObserver);
    const handlers: Record<string, (event: { originalEvent?: Event }) => void> = {};
    const off = vi.fn();
    const jumpTo = vi.fn();
    const flyTo = vi.fn();
    const lib = installMapLibre();
    let width = 300;
    wrapMap((map) => {
      Object.assign(map, {
        on: (event: string, handler: (event: { originalEvent?: Event }) => void): void => {
          handlers[event] = handler;
        },
        off,
        jumpTo,
        flyTo,
        getContainer: (): HTMLElement => {
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
      });
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    Object.defineProperty(mapNode, 'clientWidth', { configurable: true, get: () => width });
    Object.defineProperty(mapNode, 'clientHeight', { configurable: true, value: 400 });
    await resolveShops(shopsBody([shopRow('Ann', {}), shopRow('Bea', { lon: 122 })]));
    await fireScript('load');
    const map = firstMap(lib);
    const observe = observers.at(-1);
    if (observe === undefined) throw new Error('missing observer');
    const before = map.fitBounds.mock.calls.length;
    const zoomStart = handlers['zoomstart'];
    expect(zoomStart).toBeDefined();
    if (zoomStart === undefined) throw new Error('missing zoomstart handler');
    zoomStart({});
    width = 320;
    observe([], {} as ResizeObserver);
    expect(map.fitBounds).toHaveBeenCalledTimes(before + 1);
    const cameraMoves = [map.easeTo, jumpTo, flyTo, map.setCenter, map.setZoom];
    for (const move of cameraMoves) move.mockClear();
    const dragStart = handlers['dragstart'];
    expect(dragStart).toBeDefined();
    if (dragStart === undefined) throw new Error('missing dragstart handler');
    dragStart({ originalEvent: new Event('mousedown') });
    width = 340;
    observe([], {} as ResizeObserver);
    expect(map.fitBounds).toHaveBeenCalledTimes(before + 1);
    for (const move of cameraMoves) expect(move).not.toHaveBeenCalled();
    cleanup();
    expect(off).toHaveBeenCalledWith('dragstart', handlers['dragstart']);
    expect(off).toHaveBeenCalledWith('zoomstart', handlers['zoomstart']);
    expect(off).toHaveBeenCalledWith('rotatestart', handlers['rotatestart']);
    expect(off).toHaveBeenCalledWith('pitchstart', handlers['pitchstart']);
  });

  it('does not frame the empty map while shops are still loading', async () => {
    const observers: { callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] =
      [];
    class RecordingObserver {
      disconnect = vi.fn();
      observe = vi.fn();
      unobserve = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
    }
    vi.stubGlobal('ResizeObserver', RecordingObserver);
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
      });
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    Object.defineProperty(mapNode, 'clientWidth', { configurable: true, get: () => 1000 });
    Object.defineProperty(mapNode, 'clientHeight', { configurable: true, get: () => 480 });
    await fireScript('load');
    const map = firstMap(lib);
    const observer = observers.at(-1);
    if (observer === undefined) throw new Error('missing observer');
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();

    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: 14.6, lon: 121 }),
        shopRow('Bea', { lat: 14.61, lon: 121.01 }),
      ]),
    );
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    const fitted = lib.bounds.at(-1);
    if (fitted === undefined) throw new Error('missing bounds');
    expect(map.fitBounds).toHaveBeenLastCalledWith(fitted, {
      padding: FRAME_PADDING,
      maxZoom: 12,
      duration: 0,
      animate: false,
    });
  });

  it('does not fit the map while the canvas is still the stand-in', async () => {
    const observers: { callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] =
      [];
    class RecordingObserver {
      disconnect = vi.fn();
      observe = vi.fn();
      unobserve = vi.fn();
      constructor(callback: ResizeObserverCallback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
    }
    vi.stubGlobal('ResizeObserver', RecordingObserver);
    const lib = installMapLibre();
    const canvas = document.createElement('canvas');
    canvas.style.width = '400px';
    canvas.style.height = '480px';
    wrapMap((map) => {
      Object.assign(map, {
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
        getCanvas(this: { transform: object }) {
          void this.transform;
          return canvas;
        },
      });
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    Object.defineProperty(mapNode, 'clientWidth', { configurable: true, get: () => 1000 });
    Object.defineProperty(mapNode, 'clientHeight', { configurable: true, get: () => 480 });
    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: 14.6, lon: 121 }),
        shopRow('Bea', { lat: 14.61, lon: 121.01 }),
      ]),
    );
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.fitBounds).not.toHaveBeenCalled();

    const observer = observers.at(-1);
    if (observer === undefined) throw new Error('missing observer');
    canvas.style.width = '1000px';
    canvas.style.height = '300px';
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).not.toHaveBeenCalled();

    canvas.style.height = '480px';
    observer.callback([], observer as unknown as ResizeObserver);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    const fitted = lib.bounds.at(-1);
    if (fitted === undefined) throw new Error('missing bounds');
    expect(map.fitBounds).toHaveBeenLastCalledWith(fitted, {
      padding: FRAME_PADDING,
      maxZoom: 12,
      duration: 0,
      animate: false,
    });
  });

  it('frames the map without resizing when the container is not an element', async () => {
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer(this: { transform: object }) {
          void this.transform;
          return document.createTextNode('x');
        },
      });
    });
    renderShops();
    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: 14.6, lon: 121 }),
        shopRow('Bea', { lat: 14.61, lon: 121.01 }),
      ]),
    );
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.resize).not.toHaveBeenCalled();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  it('builds marker popups with same-origin photos and local links', async () => {
    const lib = installMapLibre();
    const view = renderShops();
    await resolveShops(
      shopsBody([
        shopRow('Linked', { id: 'm/1', shopNpub: npub('p'), photo: true }),
        shopRow('Plain', {}),
      ]),
    );
    await fireScript('load');
    expect(lib.popups).toHaveLength(2);
    const linked = lib.popups.find(
      (popup) => popup.content?.querySelector('.shop-popup-name')?.textContent === 'Linked',
    );
    const plain = lib.popups.find(
      (popup) => popup.content?.querySelector('.shop-popup-name')?.textContent === 'Plain',
    );
    if (
      linked === undefined ||
      linked.content === null ||
      plain === undefined ||
      plain.content === null
    ) {
      throw new Error('missing popup');
    }
    expect(linked.offset).toBe(16);
    const popupLink = linked.content.querySelector('a');
    expect(popupLink?.getAttribute('href')).toBe(`/${npub('p')}`);
    expect(popupLink?.getAttribute('class')).toBe('shop-popup-name');
    expect(popupLink?.hasAttribute('data-next-link')).toBe(true);
    const arrow = popupLink?.querySelector('svg.shop-popup-arrow');
    expect(arrow?.classList.contains('lucide-arrow-right')).toBe(true);
    expect(arrow?.getAttribute('aria-hidden')).toBe('true');
    const close = linked.content.querySelector('.shop-popup-close');
    expect(close?.getAttribute('aria-label')).toBe(copy.closePopup);
    if (!(close instanceof HTMLButtonElement)) throw new Error('missing close');
    close.click();
    expect(linked.originalRemove).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(linked.content.querySelector('.shop-popup-close')).toBe(close);
    expect(linked.content.querySelector('p')).toBeNull();
    const image = linked.content.querySelector('img');
    expect(image?.getAttribute('src')).toBe('/messages/m%2F1/photo.jpg');
    expect(image?.getAttribute('alt')).toBe('');
    expect(image?.getAttribute('loading')).toBe('lazy');
    expect(image?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(image?.getAttribute('class')).toBe('shop-popup-photo');
    expect(linked.content.innerHTML).not.toContain('api.21.gifts');
    expect(plain.content.querySelector('a')?.getAttribute('href')).toBe(`/${npub('q')}`);
    expect(plain.content.querySelector('img')).toBeNull();
    view.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(linked.content.querySelector('.shop-popup-close')).toBeNull();
    expect(linked.content.querySelector('.shop-popup-name')).toBeNull();
  });

  it('removes popup portals when markers are redrawn', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(
      shopsBody([shopRow('Linked', { shopNpub: npub('p') }), shopRow('Berlin', { country: 'DE' })]),
    );
    await fireScript('load');
    const popup = lib.popups.find(
      (item) => item.content?.querySelector('.shop-popup-name')?.textContent === 'Linked',
    );
    if (popup?.content === null || popup?.content === undefined) throw new Error('missing popup');
    const content = popup.content;
    expect(content.querySelector('[data-next-link]')).not.toBeNull();
    expect(content.querySelector('.shop-popup-close')).not.toBeNull();
    document.body.appendChild(content);
    content.remove();
    openMenu(copy.country);
    chooseOption('DE');
    await waitFor(() => {
      expect(content.querySelector('[data-next-link]')).toBeNull();
      expect(content.querySelector('.shop-popup-close')).toBeNull();
    });
  });

  it('removes old popup portals when the map effect restarts', async () => {
    const lib = installMapLibre();
    const view = renderShops();
    await resolveShops(shopsBody([shopRow('Linked', { shopNpub: npub('p') })]));
    await fireScript('load');
    const popup = lib.popups.find(
      (item) => item.content?.querySelector('.shop-popup-name')?.textContent === 'Linked',
    );
    if (popup?.content === null || popup?.content === undefined) throw new Error('missing popup');
    const content = popup.content;
    expect(content.querySelector('.shop-popup-close')).not.toBeNull();
    expect(content.querySelector('a.shop-popup-name')).not.toBeNull();

    view.rerender(<HomeShops copy={{ ...copy, closePopup: 'Dismiss map popup' }} locale="en" />);

    expect(lib.maps).toHaveLength(1);
    expect(content.querySelector('.shop-popup-close')).toBeNull();
    expect(content.querySelector('a.shop-popup-name')).toBeNull();
  });

  it('downloads quoted CSV rows and does nothing for an empty table', async () => {
    let downloaded: Blob | null = null;
    let downloadedName = '';
    const createObjectURL = vi.fn((blob: Blob) => {
      downloaded = blob;
      return 'blob:shops';
    });
    const revokeObjectURL = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function rememberDownload(this: HTMLAnchorElement) {
        downloadedName = this.download;
      });

    renderShops();
    await resolveShops(
      shopsBody([
        shopRow('=Shop, "One"', { shopNpub: npub('q'), street: 'Line\nBreak', city: '+City' }),
        shopRow('Plain', { shopNpub: npub('p'), country: null }),
      ]),
    );
    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    fireEvent.click(screen.getByRole('button', { name: copy.csv }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(downloadedName).toBe('stores.csv');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:shops');
    const csvBlob = downloaded as Blob | null;
    if (csvBlob === null) throw new Error('missing CSV blob');
    const bytes = await readBlobBytes(csvBlob);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes.slice(3));
    const header = [copy.colName, copy.colLocation, copy.colCountry, copy.colUrl].join(',');
    expect(text).toBe(
      `${header}\r\n"'=Shop, ""One""","Line\nBreak, +City",Philippines,https://localhost/${npub('q')}\r\nPlain,,,https://localhost/${npub('p')}`,
    );

    cleanup();
    pending.length = 0;
    downloaded = null;
    createObjectURL.mockClear();
    click.mockClear();
    renderShops();
    await resolveShops(shopsBody([]));
    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    fireEvent.click(screen.getByRole('button', { name: copy.csv }));
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();

    click.mockRestore();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: originalCreate });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: originalRevoke });
  });

  it('frames home when no marker qualifies', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(shopsBody([]));
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.easeTo).toHaveBeenCalledWith({
      center: HOME_CENTER,
      zoom: 7,
      duration: 0,
      animate: false,
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(lib.markers).toHaveLength(0);
    expect(map.resize).not.toHaveBeenCalled();
  });

  it('does not frame the map when the shops response is not ok', async () => {
    const lib = installMapLibre();
    renderShops();
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
    await resolveShops({ shops: [] }, 503);
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it('keeps the session on a later error without framing the hidden map', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    expect(lib.markers).toHaveLength(1);
    await fireScript('load');
    expect(lib.maps).toHaveLength(1);
    await fireScript('error');
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    const map = firstMap(lib);
    expect(map.remove).not.toHaveBeenCalled();
    expect(lib.maps).toHaveLength(1);
    expect(lib.markers).toHaveLength(1);
    const marker = lib.markers[0];
    if (marker === undefined) throw new Error('missing marker');
    expect(document.body.contains(marker.element)).toBe(false);
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    expect(map.easeTo).toHaveBeenCalledTimes(1);
    expect(map.easeTo).toHaveBeenCalledWith({
      center: [121, 14.6],
      zoom: 12,
      duration: 0,
      animate: false,
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
  });

  it('opens the table and shows an error when the library or the map node is missing', async () => {
    renderShops();
    await fireScript('load');
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(0);
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: copy.map }));
    expect(screen.getByText(copy.error)).toBeTruthy();
    cleanup();
    pending.length = 0;
    clearMapDom();
    addDecoys();

    const lib = installMapLibre();
    renderShops();
    document.getElementById('shop-places-map')?.removeAttribute('id');
    await fireScript('load');
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(lib.maps).toHaveLength(0);
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(1);
    expect(tableShell().hasAttribute('hidden')).toBe(false);
  });

  it('opens the table when the map constructor throws', async () => {
    installMapLibre();
    if (window.maplibregl === undefined) throw new Error('missing library');
    window.maplibregl.Map = function BrokenMap(): never {
      throw new Error('broken map');
    } as unknown as MapLibreLib['Map'];
    renderShops();
    await fireScript('load');
    expect(screen.getByText(copy.error)).toBeTruthy();
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    expect(screen.queryByText(copy.empty)).toBeNull();
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(1);
  });

  it('waits to resize and frame until a hidden map is shown', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    fireEvent.click(screen.getByRole('button', { name: copy.table }));
    await fireScript('load');
    const map = firstMap(lib);
    expect(map.easeTo).not.toHaveBeenCalled();
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.map }));
    expect(map.resize).toHaveBeenCalledTimes(1);
    expect(map.easeTo).toHaveBeenCalledWith({
      center: [121, 14.6],
      zoom: 12,
      duration: 0,
      animate: false,
    });
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.setZoom).not.toHaveBeenCalled();
  });

  it('uses an existing script and does not add a second stylesheet', async () => {
    const existing = document.createElement('script');
    existing.src = MAP_SCRIPT;
    document.head.appendChild(existing);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = MAP_CSS;
    document.head.appendChild(link);
    renderShops();
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(1);
    expect(document.querySelectorAll(`link[href="${MAP_CSS}"]`)).toHaveLength(1);
    expect(screen.getByText(copy.error)).toBeTruthy();
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    await act(async () => {
      existing.dispatchEvent(new Event('load'));
    });
    expect(screen.getByText(copy.error)).toBeTruthy();
    expect(existing.isConnected).toBe(true);
    cleanup();
    pending.length = 0;
    clearMapDom();
    addDecoys();

    const again = document.createElement('script');
    again.src = MAP_SCRIPT;
    document.head.appendChild(again);
    const lib = installMapLibre();
    renderShops();
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(1);
    await settleStyle();
    expect(lib.maps).toHaveLength(1);
    cleanup();
    pending.length = 0;
    clearMapDom();
    addDecoys();

    const loading = document.createElement('script');
    loading.src = MAP_SCRIPT;
    loading.setAttribute('data-shops-map', 'loading');
    document.head.appendChild(loading);
    const hidden = renderShops();
    expect(screen.queryByText(copy.error)).toBeNull();
    expect(tableShell().hasAttribute('hidden')).toBe(true);
    expect(loading.isConnected).toBe(true);
    hidden.unmount();
    expect(loading.isConnected).toBe(true);
    expect(loading.getAttribute('data-shops-map')).toBe('loading');
    pending.length = 0;

    renderShops();
    expect(screen.queryByText(copy.error)).toBeNull();
    expect(loading.getAttribute('data-shops-map')).toBe('loading');
    const revived = installMapLibre();
    await act(async () => {
      loading.dispatchEvent(new Event('load'));
    });
    await settleStyle();
    expect(revived.maps).toHaveLength(1);
    expect(loading.isConnected).toBe(true);
  });

  it('does not build a map when load or error arrives after unmount', async () => {
    const lib = installMapLibre();
    const view = renderShops();
    expect(lib.maps).toHaveLength(0);
    const script = mapScript();
    view.unmount();
    await act(async () => {
      script.dispatchEvent(new Event('load'));
      script.dispatchEvent(new Event('error'));
    });
    expect(lib.maps).toHaveLength(0);
  });

  it('removes a script loaded without the library after unmount and shows the table on the next script error', async () => {
    const first = renderShops();
    const script = mapScript();
    expect(script.getAttribute('data-shops-map')).toBe('loading');
    expect(screen.queryByText(copy.error)).toBeNull();
    first.unmount();
    await act(async () => {
      script.dispatchEvent(new Event('load'));
    });
    expect(script.isConnected).toBe(false);
    const second = renderShops();
    const next = mapScript();
    expect(next).not.toBe(script);
    expect(next.getAttribute('data-shops-map')).toBe('loading');
    expect(screen.queryByText(copy.error)).toBeNull();
    await act(async () => {
      next.dispatchEvent(new Event('error'));
    });
    expect(second.container.contains(screen.getByText(copy.error))).toBe(true);
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    expect(next.isConnected).toBe(false);
  });

  it('reports a script error before the map exists', async () => {
    renderShops();
    await fireScript('error');
    await waitFor(() => {
      expect(screen.getByText(copy.error)).toBeTruthy();
    });
    expect(screen.queryByText(copy.empty)).toBeNull();
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    expect(document.querySelectorAll(`script[src="${MAP_SCRIPT}"]`)).toHaveLength(0);
  });

  it('keeps a visible table load error after a remount when the script is not loading and does not clear places', async () => {
    const finished = document.createElement('script');
    finished.src = MAP_SCRIPT;
    document.head.appendChild(finished);
    renderShops();
    expect(finished.isConnected).toBe(true);
    expect(finished.hasAttribute('data-shops-map')).toBe(false);
    expect(screen.getByRole('button', { name: copy.table }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    expect(screen.getByText(copy.error)).toBeTruthy();
    await resolveShops(shopsBody([shopRow('Kept', {})]));
    expect(callsTo(SHOPS)).toHaveLength(1);
    expect(bodyNames()).toEqual(['Kept']);
    expect(screen.getByText(copy.error)).toBeTruthy();
    expect(screen.queryByText(copy.empty)).toBeNull();

    cleanup();
    pending.length = 0;
    expect(finished.isConnected).toBe(true);

    renderShops();
    expect(finished.isConnected).toBe(true);
    expect(finished.hasAttribute('data-shops-map')).toBe(false);
    expect(screen.getByText(copy.error)).toBeTruthy();
    expect(screen.queryByText(copy.empty)).toBeNull();
    expect(tableShell().hasAttribute('hidden')).toBe(false);
    expect(screen.getByRole('button', { name: copy.table }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    expect(mapNode.hasAttribute('hidden')).toBe(true);
    await resolveShops(shopsBody([shopRow('Kept', {})]));
    expect(callsTo(SHOPS)).toHaveLength(1);
    expect(bodyNames()).toEqual(['Kept']);
    expect(screen.getByText(copy.error)).toBeTruthy();
    expect(screen.queryByText(copy.empty)).toBeNull();
  });

  it('restyles positron and removes the attribution expanded class and open attribute', async () => {
    const onceHandlers: Array<() => void> = [];
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        on: vi.fn(function (this: { transform: object }) {
          void this.transform;
        }),
        once(this: { transform: object }, _event: string, handler: () => void) {
          void this.transform;
          onceHandlers.push(handler);
        },
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
      });
    });
    renderWithLocale(<HomeShops copy={copy} locale="de" />, 'de');
    await resolveShops(shopsBody([shopRow('Ann', {}), shopRow('Bea', { country: 'DE' })]));
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    await fireScript('load', false);
    const style = positronStyle().style;
    const call = latestStyle();
    expectOmit(call);
    await act(async () => {
      call.resolve(jsonResponse(style, 200));
    });
    await waitFor(() => {
      expect(onceHandlers).toHaveLength(1);
    });
    const reveal = onceHandlers[0];
    if (reveal === undefined) throw new Error('missing attribution reveal');
    const stray = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    stray.setAttribute('class', 'maplibregl-ctrl-attrib');
    mapNode.appendChild(stray);
    reveal();
    expect(stray.isConnected).toBe(true);
    stray.remove();
    reveal();
    const attrib = document.createElement('div');
    attrib.className = 'maplibregl-ctrl-attrib maplibregl-compact-show';
    attrib.setAttribute('open', '');
    mapNode.appendChild(attrib);
    reveal();
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(false);
    expect(attrib.hasAttribute('open')).toBe(false);
    const map = firstMap(lib) as MapDouble & { getContainer: () => HTMLElement };
    map.getContainer = () => document.createTextNode('x') as unknown as HTMLElement;
    reveal();

    const passed = firstOptions(lib).style;
    if (typeof passed === 'string') throw new Error('missing restyle');
    const layers = passed['layers'];
    if (!Array.isArray(layers)) throw new Error('missing restyle');
    const painted = layers;
    expect(screen.queryByText(copy.error)).toBeNull();
    expect(layerField(painted[1], 'id')).toBe(9);
    expect(paintOf(painted[0])).toEqual({ 'background-color': '#ffffff' });
    expect(paintOf(painted[1])).toEqual({ 'background-color': '#ffffff' });
    expect(paintOf(painted[2])).toEqual({ 'fill-color': '#f5f2ec' });
    expect(paintOf(painted[3])).toEqual({ 'line-width': 2, 'line-color': '#f5f2ec' });
    expect(paintOf(painted[4])).toEqual({ 'line-color': '#f5f2ec' });
    expect(paintOf(painted[5])).toEqual({ 'fill-color': '#00ff00', 'fill-opacity': 0 });
    expect(paintOf(painted[6])).toEqual({ 'fill-opacity': 0 });
    expect(paintOf(painted[7])).toEqual({ 'fill-opacity': 0 });
    expect(paintOf(painted[8])).toEqual({ 'line-width': 1, 'line-color': 'rgba(10,9,12,0.16)' });
    expect(paintOf(painted[9])).toEqual({ 'line-color': 'rgba(10,9,12,0.16)' });
    expect(layerField(painted[10], 'paint')).toBeUndefined();
    expect(lineColor(painted[11])).toBe('#d3cdc2');
    expect(lineColor(painted[12])).toBe('#efe9df');
    expect(lineColor(painted[13])).toBe('#efe9df');
    expect(lineColor(painted[14])).toBe('#ffffff');
    expect(lineColor(painted[15])).toBe('#ffffff');
    expect(lineColor(painted[16])).toBe('rgba(211,205,194,0.6)');
    expect(lineColor(painted[17])).toBe('#e3ded5');
    expect(lineColor(painted[18])).toBe('#ebe7e0');
    expect(lineColor(painted[19])).toBe('#ebe7e0');
    expect(lineColor(painted[20])).toBe('#dcd7ce');
    expect(lineColor(painted[21])).toBe('#e3ded5');
    expect(lineColor(painted[22])).toBe('#e3ded5');
    expect(paintOf(painted[23])).toEqual({ 'fill-color': '#eeebe5' });
    expect(layerField(painted[24], 'paint')).toEqual({
      'text-opacity': 1,
      'text-color': 'rgba(10,9,12,0.32)',
      'text-halo-color': '#f5f2ec',
    });
    expect(layerField(painted[24], 'layout')).toEqual({
      'text-size': 12,
      'text-field': ['coalesce', ['get', 'name:de'], ['get', 'name:latin'], ['get', 'name']],
    });
    expect(layerField(painted[25], 'paint')).toEqual({
      'text-color': 'rgba(10,9,12,0.58)',
      'text-halo-color': '#ffffff',
    });
    expect(layerField(painted[25], 'layout')).toEqual({
      'text-field': ['coalesce', ['get', 'name:de'], ['get', 'name:latin'], ['get', 'name']],
    });
    expect(layerField(painted[26], 'layout')).toEqual({});
    expect(layerField(painted[27], 'layout')).toBeUndefined();
    expect(painted[28]).toBeNull();
    expect(layerField(painted[29], 'layout')).toEqual({
      'text-field': '{ref}',
      'icon-image': 'road_1',
      visibility: 'none',
    });
    expect(paintOf(painted[29])).toEqual({});
    expect(layerField(painted[30], 'layout')).toEqual({ visibility: 'none' });
  });

  it('keeps the map when the positron style cannot be applied', async () => {
    const plain = await loadStyleMap();
    await act(async () => {
      latestStyle().resolve(jsonResponse({ layers: [] }, 200));
    });
    await waitFor(() => expect(plain.maps).toHaveLength(1));
    expect(styleSeen(plain)).toEqual([{ layers: [] }]);
    expect(screen.queryByText(copy.error)).toBeNull();
    expect(firstMap(plain).remove).not.toHaveBeenCalled();

    const refused = await loadStyleMap();
    await act(async () => {
      latestStyle().resolve(jsonResponse({}, 500));
    });
    await waitFor(() => expect(styleSeen(refused)).toEqual([TILE_STYLE]));
    expect(screen.queryByText(copy.error)).toBeNull();

    const arrayStyle = await loadStyleMap();
    await act(async () => {
      latestStyle().resolve(rawJsonResponse([]));
    });
    await waitFor(() => expect(styleSeen(arrayStyle)).toEqual([TILE_STYLE]));

    const bareStyle = await loadStyleMap();
    const bare = { layers: { id: 'bg' } };
    await act(async () => {
      latestStyle().resolve(jsonResponse(bare, 200));
    });
    await waitFor(() => expect(styleSeen(bareStyle)).toEqual([bare]));
    expect(screen.queryByText(copy.error)).toBeNull();

    const badJson = await loadStyleMap();
    const badResponse = new Response('null', { status: 200 });
    Object.defineProperty(badResponse, 'json', {
      value: () => Promise.reject(new Error('bad json')),
    });
    await act(async () => {
      latestStyle().resolve(badResponse);
    });
    await waitFor(() => expect(styleSeen(badJson)).toEqual([TILE_STYLE]));

    const network = await loadStyleMap();
    await act(async () => {
      latestStyle().reject(new Error('network'));
    });
    await waitFor(() => expect(styleSeen(network)).toEqual([TILE_STYLE]));
    expect(screen.queryByText(copy.error)).toBeNull();

    const aborted = await loadStyleMap();
    await act(async () => {
      latestStyle().reject(new DOMException('aborted', 'AbortError'));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(styleSeen(aborted)).toEqual([]);
    expect(screen.queryByText(copy.error)).toBeNull();

    const late = await loadStyleMap();
    const lateCall = latestStyle();
    cleanup();
    await act(async () => {
      lateCall.resolve(jsonResponse({ layers: [] }, 200));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(styleSeen(late)).toEqual([]);

    const lateError = await loadStyleMap();
    const lateErrorCall = latestStyle();
    cleanup();
    await act(async () => {
      lateErrorCall.reject(new Error('late'));
      await Promise.resolve();
    });
    expect(styleSeen(lateError)).toEqual([]);

    let finishJson: ((value: unknown) => void) | null = null;
    const deferred = await loadStyleMap();
    const deferredResponse = new Response('null', { status: 200 });
    Object.defineProperty(deferredResponse, 'json', {
      value: () =>
        new Promise((resolve) => {
          finishJson = resolve;
        }),
    });
    await act(async () => {
      latestStyle().resolve(deferredResponse);
      await Promise.resolve();
    });
    if (finishJson === null) throw new Error('missing json');
    cleanup();
    await act(async () => {
      finishJson?.({ layers: [] });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(styleSeen(deferred)).toEqual([]);
  });

  it('hides an off-screen pin and cluster, then shows the pin back in view', async () => {
    let spot: 'far' | 'back' | 'edge' = 'far';
    const handlers: Record<string, () => void> = {};
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        project(this: { transform: object }, position: [number, number]) {
          void this.transform;
          if (spot === 'edge' && position[0] === 36.82) return { x: 820, y: 200 };
          if (spot === 'edge' && position[0] === 36.9) return { x: -20, y: 200 };
          if (spot === 'edge' && position[0] === 10) return { x: 200, y: 620 };
          if (position[0] === 10) return { x: 200, y: -400 };
          if (position[0] < 40) return spot === 'back' ? { x: -19, y: 200 } : { x: -400, y: 200 };
          return { x: 200, y: 200 };
        },
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
        on(this: { transform: object }, event: string, handler: () => void) {
          void this.transform;
          handlers[event] = handler;
        },
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: -1.29, lon: 36.82 }),
        shopRow('Ned', { lat: -1.29, lon: 36.9 }),
        shopRow('Bea', { lat: 14.6, lon: 121 }),
        shopRow('Cara', { lat: 14.6, lon: 10 }),
      ]),
    );
    await fireScript('load');
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
    for (const name of ['Ann', 'Ned', 'Bea', 'Cara']) {
      const pin = pinByName(name);
      Object.defineProperty(pin, 'offsetWidth', { configurable: true, value: 40 });
      Object.defineProperty(pin, 'offsetHeight', { configurable: true, value: 40 });
    }
    const map = firstMap(lib);
    map.transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(pinByName('Ann').classList.contains('is-offscreen')).toBe(true);
    expect(pinByName('Ann').classList.contains('is-clustered')).toBe(true);
    expect(pinByName('Bea').classList.contains('is-offscreen')).toBe(false);
    expect(pinByName('Cara').classList.contains('is-offscreen')).toBe(true);
    const shell = document.querySelector('.shop-cluster-marker');
    if (!(shell instanceof HTMLElement)) throw new Error('missing cluster');
    expect(shell.classList.contains('is-offscreen')).toBe(true);

    map.transform.zoom = 17;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelector('.shop-cluster-marker')).toBeNull();
    expect(pinByName('Ann').classList.contains('is-clustered')).toBe(false);
    expect(pinByName('Ann').classList.contains('is-offscreen')).toBe(true);

    Object.defineProperty(pinByName('Ann'), 'offsetWidth', { configurable: true, value: 0 });
    Object.defineProperty(pinByName('Ann'), 'offsetHeight', { configurable: true, value: 0 });
    spot = 'back';
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(pinByName('Ann').classList.contains('is-offscreen')).toBe(false);
    expect(pinByName('Ned').classList.contains('is-offscreen')).toBe(false);
    expect(pinByName('Bea').classList.contains('is-offscreen')).toBe(false);
    expect(pinByName('Cara').classList.contains('is-offscreen')).toBe(true);

    spot = 'edge';
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(pinByName('Ann').classList.contains('is-offscreen')).toBe(true);
    expect(pinByName('Ned').classList.contains('is-offscreen')).toBe(true);
    expect(pinByName('Cara').classList.contains('is-offscreen')).toBe(true);
    expect(pinByName('Bea').classList.contains('is-offscreen')).toBe(false);
  });

  it('places an edge cluster using visible members and hides it when all are off-screen', async () => {
    let second = 1;
    let edge: 'left' | 'right' | 'bottom' = 'left';
    const handlers: Record<string, () => void> = {};
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        project: (point: [number, number]) => {
          const x = point[0] === 1 ? second : point[0];
          if (edge === 'right') return { x: 800 - x, y: point[1] };
          if (edge === 'bottom') return { x: point[1], y: 600 - x };
          return { x, y: point[1] };
        },
        unproject: (point: [number, number]) => {
          if (edge === 'right') return { lng: 800 - point[0], lat: point[1] };
          if (edge === 'bottom') return { lng: 600 - point[1], lat: point[0] };
          return { lng: point[0], lat: point[1] };
        },
        getContainer: () => document.getElementById('shop-places-map'),
        on: (event: string, handler: () => void) => {
          handlers[event] = handler;
        },
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
    await resolveShops(
      shopsBody([shopRow('Ann', { lat: 10, lon: -40 }), shopRow('Bea', { lat: 10, lon: 1 })]),
    );
    await fireScript('load');
    firstMap(lib).transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    const marker = clusterMarker(lib, 'Ann');
    expect(marker.setLngLat).toHaveBeenLastCalledWith([1, 10]);
    expect(marker.element.classList.contains('is-offscreen')).toBe(false);
    second = -13;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    const offscreen = clusterMarker(lib, 'Ann');
    expect(offscreen.setLngLat).toHaveBeenLastCalledWith([-26, 10]);
    expect(offscreen.element.classList.contains('is-offscreen')).toBe(true);
    second = 1;
    for (const boundary of ['right', 'bottom'] as const) {
      edge = boundary;
      await act(async () => {
        mapHandler(handlers, 'zoom')();
      });
      // The full cluster centers at x=820 or y=620; Bea is inside at 799 or 599.
      const visible = clusterMarker(lib, 'Ann');
      expect(visible.setLngLat).toHaveBeenLastCalledWith([1, 10]);
      expect(visible.element.classList.contains('is-offscreen')).toBe(false);
    }
  });

  it('keeps focus on another button when a keyboard cluster movement ends', async () => {
    const { handlers } = await setupClusterFocus();
    const cluster = clusterButton('Ann');
    cluster.focus();
    fireEvent.click(cluster, { detail: 0 });
    const elsewhere = document.createElement('button');
    document.body.appendChild(elsewhere);
    elsewhere.focus();
    expect(document.activeElement).toBe(elsewhere);

    mapHandler(handlers, 'moveend')();

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('restores cluster focus and cancels only a pending frame on movement end', async () => {
    const { handlers } = await setupClusterFocus();
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const cluster = clusterButton('Ann');
    cluster.focus();
    fireEvent.click(cluster, { detail: 0 });
    expect(document.activeElement).toBe(cluster);

    mapHandler(handlers, 'moveend')();

    const replacement = clusterButton('Ann');
    expect(replacement).toBe(cluster);
    expect(document.activeElement).toBe(replacement);
    expect(cancel).not.toHaveBeenCalled();

    fireEvent.click(replacement, { detail: 0 });
    vi.mocked(window.requestAnimationFrame).mockImplementation(() => 77);
    mapHandler(handlers, 'move')();
    expect(document.activeElement).toBe(replacement);
    mapHandler(handlers, 'moveend')();

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(77);
    expect(document.activeElement).toBe(clusterButton('Ann'));
  });

  it('retains the focused cluster after a move repaint', async () => {
    const { handlers } = await setupClusterFocus();
    const cluster = clusterButton('Ann');
    cluster.focus();

    await act(async () => {
      mapHandler(handlers, 'move')();
    });

    const replacement = clusterButton('Ann');
    expect(replacement).toBe(cluster);
    expect(document.activeElement).toBe(replacement);
  });

  it('reuses cluster buttons and markers through multiple movement frames', async () => {
    const { handlers, lib, map } = await setupClusterFocus();
    const button = clusterButton('Cara');
    const marker = clusterMarker(lib, 'Cara');
    const markerCount = lib.markers.length;
    button.focus();
    const focus = vi.spyOn(button, 'focus');
    Object.assign(map, {
      project: (position: [number, number]) => ({
        x: position[0] * 10 + 20,
        y: position[1] * 10,
      }),
    });
    for (let frame = 0; frame < 3; frame += 1) {
      await act(async () => {
        mapHandler(handlers, 'move')();
      });
      expect(clusterButton('Cara')).toBe(button);
    }
    expect(lib.markers).toHaveLength(markerCount);
    expect(marker.remove).not.toHaveBeenCalled();
    expect(marker.setLngLat).toHaveBeenLastCalledWith([121, 146]);
    expect(focus).not.toHaveBeenCalled();
    map.cameraForBounds?.mockReturnValue(undefined);
    fireEvent.click(button);
    expect(map.easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ center: [121, 146] }));
  });

  it('replaces only the marker whose pin membership changes', async () => {
    const { handlers, lib, map } = await setupClusterFocus();
    const old = clusterButton('Ann');
    const oldMarker = clusterMarker(lib, 'Ann');
    const unchanged = clusterButton('Cara');
    const markerCount = lib.markers.length;
    Object.assign(map, {
      project: (position: [number, number]) =>
        position[0] === 180 ? { x: 1211, y: 146 } : { x: position[0] * 10, y: position[1] * 10 },
    });
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    expect(clusterButton('Ann')).not.toBe(old);
    expect(clusterButton('Ann').textContent).toBe('4');
    expect(oldMarker.remove).toHaveBeenCalledTimes(1);
    expect(old.isConnected).toBe(false);
    expect(clusterButton('Cara')).toBe(unchanged);
    expect(lib.markers).toHaveLength(markerCount + 1);
  });

  it('focuses the first pin when a focused cluster splits on zoom', async () => {
    const { handlers, map } = await setupClusterFocus();
    clusterButton('Ann').focus();
    const pin = pinByName('Ann');
    const focus = vi.spyOn(pin, 'focus');
    map.transform.zoom = 18;

    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });

    expect(pinByName('Ann').classList.contains('is-clustered')).toBe(false);
    expect(document.activeElement).toBe(pin);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockClear();
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    expect(focus).not.toHaveBeenCalled();
  });

  it('restores the focused second pin after keyboard activation splits its cluster', async () => {
    const { handlers, map } = await setupClusterFocus();
    map.transform.zoom = 18;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    const pin = pinByName('Bea');
    pin.focus();
    map.transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    const cluster = clusterButton('Ann');
    expect(document.activeElement).toBe(cluster);
    fireEvent.click(cluster, { detail: 0 });
    map.transform.zoom = 18;
    await act(async () => {
      mapHandler(handlers, 'moveend')();
    });
    expect(document.activeElement).toBe(pin);
  });

  it.each([
    { name: 'Cara', tone: 'Cara' },
    { name: 'Dean', tone: 'Dana' },
  ])(
    'focuses the containing cluster when the focused $name pin joins it',
    async ({ name, tone }): Promise<void> => {
      const { handlers, map } = await setupClusterFocus();
      map.transform.zoom = 18;
      await act(async (): Promise<void> => {
        mapHandler(handlers, 'zoom')();
      });
      const pin = pinByName(name);
      expect(pin.classList.contains('is-clustered')).toBe(false);
      expect(pin.classList.contains('is-offscreen')).toBe(false);
      pin.focus();
      expect(document.activeElement).toBe(pin);

      map.transform.zoom = 10;
      await act(async (): Promise<void> => {
        mapHandler(handlers, 'zoom')();
      });

      expect(pin.classList.contains('is-clustered')).toBe(true);
      expect(document.activeElement).toBe(clusterButton(tone));
    },
  );

  it('returns popup focus to the current cluster, or the pin after splitting', async () => {
    const { handlers, map, lib } = await setupClusterFocus();
    map.transform.zoom = 18;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    const pin = pinByName('Dean');
    const popup = popupOf(lib, pin);
    const content = popup.content;
    if (content === null) throw new Error('missing popup content');
    const close = content.querySelector('.shop-popup-close');
    if (!(close instanceof HTMLButtonElement)) throw new Error('missing popup close button');
    pin.addEventListener('click', () => {
      document.body.appendChild(content);
      popup.emit('open');
    });
    popup.originalRemove.mockImplementation(() => {
      content.remove();
      popup.emit('close');
    });
    pin.focus();
    fireEvent.keyDown(pin, { key: 'Enter' });
    expect(document.activeElement).toBe(close);
    map.transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(pin.classList.contains('is-clustered')).toBe(true);
    const oldCluster = clusterButton('Dana');
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    const currentCluster = clusterButton('Dana');
    expect(currentCluster).toBe(oldCluster);
    expect(document.activeElement).toBe(close);
    fireEvent.click(close);
    expect(document.activeElement).toBe(currentCluster);

    map.transform.zoom = 18;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    pin.focus();
    fireEvent.keyDown(pin, { key: 'Enter' });
    expect(document.activeElement).toBe(close);
    fireEvent.click(close);
    expect(document.activeElement).toBe(pin);
  });

  it('keeps focus on a pin that stays separate after zoom', async (): Promise<void> => {
    const { handlers, map } = await setupClusterFocus();
    map.transform.zoom = 18;
    await act(async (): Promise<void> => {
      mapHandler(handlers, 'zoom')();
    });
    const pin = pinByName('Cara');
    pin.focus();
    expect(document.activeElement).toBe(pin);

    map.transform.zoom = 19;
    await act(async (): Promise<void> => {
      mapHandler(handlers, 'zoom')();
    });

    expect(pin.classList.contains('is-clustered')).toBe(false);
    expect(document.activeElement).toBe(pin);
  });

  it.each(['pin', 'cluster'] as const)(
    'keeps focus on a visible %s and moves it to the canvas when it leaves the map',
    async (kind): Promise<void> => {
      const { handlers, map } = await setupClusterFocus();
      const mapNode = document.getElementById('shop-places-map');
      if (mapNode === null) throw new Error('missing map');
      const canvas = document.createElement('canvas');
      canvas.tabIndex = 0;
      mapNode.appendChild(canvas);
      const focusCanvas = vi.spyOn(canvas, 'focus');
      let shift = 0;
      Object.assign(map, {
        getCanvas: () => canvas,
        project: (position: [number, number]) => ({
          x: position[0] * 10 - shift,
          y: position[1] * 10,
        }),
        unproject: (point: [number, number]) => ({
          lng: (point[0] + shift) / 10,
          lat: point[1] / 10,
        }),
      });
      map.transform.zoom = kind === 'pin' ? 18 : 10;
      await act(async () => {
        mapHandler(handlers, 'move')();
      });
      const target = kind === 'pin' ? pinByName('Cara') : clusterButton('Cara');
      expect(target.closest('.is-offscreen')).toBeNull();
      target.focus();
      expect(document.activeElement).toBe(target);

      await act(async () => {
        mapHandler(handlers, 'move')();
      });
      const visible = kind === 'pin' ? target : clusterButton('Cara');
      expect(visible.closest('.is-offscreen')).toBeNull();
      expect(document.activeElement).toBe(visible);
      expect(focusCanvas).not.toHaveBeenCalled();

      shift = 1000;
      await act(async () => {
        mapHandler(handlers, 'move')();
      });
      const hidden = kind === 'pin' ? target : clusterButton('Cara');
      expect(hidden.closest('.is-offscreen')).not.toBeNull();
      expect(document.activeElement).toBe(canvas);
      expect(focusCanvas).toHaveBeenCalledTimes(1);
      expect(focusCanvas).toHaveBeenCalledWith({ preventScroll: true });
    },
  );

  it('does not move focus from the body when clusters repaint', async (): Promise<void> => {
    const { handlers } = await setupClusterFocus();
    expect(document.activeElement).toBe(document.body);
    const previous = clusterButton('Cara');
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');

    await act(async (): Promise<void> => {
      mapHandler(handlers, 'move')();
    });

    expect(clusterButton('Cara')).toBe(previous);
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('keeps focus on another cluster during a keyboard-initiated movement', async () => {
    const { handlers } = await setupClusterFocus();
    const daily = clusterButton('Ann');
    daily.focus();
    fireEvent.click(daily, { detail: 0 });
    const weekly = clusterButton('Cara');
    weekly.focus();

    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    mapHandler(handlers, 'moveend')();

    expect(clusterButton('Cara')).toBe(weekly);
    expect(document.activeElement).toBe(clusterButton('Cara'));
  });

  it('keeps focus elsewhere when a cluster is repainted', async () => {
    const { handlers } = await setupClusterFocus();
    const cluster = clusterButton('Ann');
    const elsewhere = screen.getByRole('button', { name: copy.table });
    elsewhere.focus();
    expect(document.activeElement).toBe(elsewhere);

    await act(async () => {
      mapHandler(handlers, 'move')();
    });

    expect(clusterButton('Ann')).toBe(cluster);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('clusters nearby pins, pans a popup into view, and drops a failed frame', async () => {
    const state = {
      unproject: 'point' as 'point' | 'throw' | 'nan',
    };
    const handlers: Record<string, () => void> = {};
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        project(this: { transform: object }, position: [number, number]) {
          void this.transform;
          if (position[0] === 121.1) throw new Error('project');
          if (position[0] === 10.1) return { x: Number.NaN, y: 0 };
          return { x: position[0] * 10, y: position[1] * 10 };
        },
        getZoom(this: { transform: { zoom: number | undefined } }) {
          return this.transform.zoom;
        },
        unproject(this: { transform: object }) {
          void this.transform;
          if (state.unproject === 'throw') throw new Error('unproject');
          if (state.unproject === 'nan') return { lng: Number.NaN, lat: 1 };
          return { lng: 50, lat: 60 };
        },
        on(this: { transform: object }, event: string, handler: () => void) {
          void this.transform;
          handlers[event] = handler;
        },
        off: vi.fn(function (this: { transform: object }) {
          void this.transform;
        }),
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
        panBy: vi.fn(function (this: { transform: object }) {
          void this.transform;
        }),
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    await resolveShops(clusterRows());
    await fireScript('load');
    expect(document.querySelector('.shop-cluster')).toBeNull();

    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
    const map = firstMap(lib) as MapDouble & {
      panBy: ReturnType<typeof vi.fn>;
      off: ReturnType<typeof vi.fn>;
      getContainer: () => HTMLElement;
      getZoom?: () => number | undefined;
      project?: (position: [number, number]) => { x: number; y: number };
      unproject?: () => { lng: number; lat: number };
    };
    map.transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelectorAll('.shop-cluster')).toHaveLength(6);
    const daily = clusterButton('Ann');
    expect(daily.textContent).toBe('2');
    expect(daily.getAttribute('aria-label')).toBe('2 shops');
    expect(daily.getAttribute('type')).toBe('button');
    expect(clusterButton('Cara').textContent).toBe('2');
    expect(clusterButton('Dana').textContent).toBe('2');
    expect(clusterButton('Earl').textContent).toBe('2');
    expect(clusterButton('Faye').textContent).toBe('2');
    expect(clusterButton('Gail').textContent).toBe('2');
    expect(pinByName('Ann').classList.contains('is-clustered')).toBe(true);
    expect(pinByName('Bea').classList.contains('is-clustered')).toBe(true);
    expect(pinByName('Hank').classList.contains('is-clustered')).toBe(false);
    expect(pinByName('Jade').classList.contains('is-clustered')).toBe(false);
    expect(pinByName('Kirk').classList.contains('is-clustered')).toBe(false);
    expect(pinByName('Iris').classList.contains('is-clustered')).toBe(false);
    expect(clusterMarker(lib, 'Ann').setLngLat).toHaveBeenCalledWith([50, 60]);

    fireEvent.click(daily);
    const bounds = lib.bounds.at(-1);
    if (bounds === undefined) throw new Error('missing bounds');
    expect(bounds.extend).toHaveBeenCalledTimes(2);
    expect(bounds.extend).toHaveBeenCalledWith([121, 14.6]);
    expect(bounds.extend).toHaveBeenCalledWith([121.2, 14.6]);
    expect(map.fitBounds).toHaveBeenLastCalledWith(bounds, {
      padding: FRAME_PADDING,
      maxZoom: 17.5,
      duration: 600,
    });

    daily.focus();
    fireEvent.click(daily, { detail: 0 });
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    expect(document.activeElement).toBe(clusterButton('Ann'));
    mapHandler(handlers, 'moveend')();
    expect(document.activeElement).toBe(clusterButton('Ann'));
    fireEvent.click(clusterButton('Ann'), { detail: 0 });
    map.transform.zoom = 18;
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    mapHandler(handlers, 'moveend')();
    expect(document.activeElement).toBe(pinByName('Ann'));
    map.transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    const currentCluster = clusterButton('Ann');
    expect(document.activeElement).toBe(currentCluster);
    fireEvent.click(currentCluster, { detail: 1 });
    await act(async () => {
      mapHandler(handlers, 'move')();
    });
    mapHandler(handlers, 'moveend')();
    expect(document.activeElement).toBe(clusterButton('Ann'));

    state.unproject = 'throw';
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(clusterMarker(lib, 'Ann').setLngLat).toHaveBeenCalledWith([(121 + 121.2) / 2, 14.6]);
    state.unproject = 'nan';
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(clusterMarker(lib, 'Ann').setLngLat).toHaveBeenCalledWith([(121 + 121.2) / 2, 14.6]);
    delete map.unproject;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(clusterMarker(lib, 'Cara').setLngLat).toHaveBeenCalledWith([(10 + 10.2) / 2, 14.6]);

    map.transform.zoom = 17;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelector('.shop-cluster')).toBeNull();
    expect(pinByName('Ann').classList.contains('is-clustered')).toBe(false);

    map.transform.zoom = undefined;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelector('.shop-cluster')).toBeNull();
    const getZoom = map.getZoom;
    delete map.getZoom;
    map.transform.zoom = 10;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelector('.shop-cluster')).toBeNull();
    if (getZoom !== undefined) map.getZoom = getZoom;

    map.getContainer = () => document.createTextNode('x') as unknown as HTMLElement;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelector('.shop-cluster')).toBeNull();
    map.getContainer = () => mapNode;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(clusterButton('Ann')).toBeTruthy();

    delete (map as { getContainer?: unknown }).getContainer;
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(clusterButton('Ann')).toBeTruthy();
    map.getContainer = () => mapNode;

    const hank = pinByName('Hank');
    const hankPopup = popupOf(lib, hank);
    vi.mocked(window.requestAnimationFrame).mockImplementation((callback) => {
      callback(0);
      return 0;
    });
    map.getContainer = () => document.createTextNode('x') as unknown as HTMLElement;
    hankPopup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    map.getContainer = () => mapNode;

    hankPopup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    const svgPopup = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgPopup.setAttribute('class', 'maplibregl-popup');
    mapNode.appendChild(svgPopup);
    hankPopup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    svgPopup.remove();
    const popup = document.createElement('div');
    popup.className = 'maplibregl-popup';
    mapNode.appendChild(popup);
    hankPopup.emit('open');
    expect(map.panBy).toHaveBeenCalledWith([-16, -16], { duration: 250 });

    setRect(mapNode, { top: 0, left: 0, bottom: 400, right: 400, width: 400, height: 400 });
    setRect(popup, { top: 40, left: 40, bottom: 100, right: 100, width: 60, height: 60 });
    map.panBy.mockClear();
    hankPopup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    setRect(popup, { top: 100, left: 40, bottom: 390, right: 100, width: 60, height: 290 });
    hankPopup.emit('open');
    expect(map.panBy).toHaveBeenCalledWith([0, 6], { duration: 250 });
    setRect(popup, { top: 40, left: 20, bottom: 100, right: 390, width: 370, height: 60 });
    hankPopup.emit('open');
    expect(map.panBy).toHaveBeenCalledWith([6, 0], { duration: 250 });
    const focus = vi
      .spyOn(HTMLButtonElement.prototype, 'focus')
      .mockImplementation(() => undefined);
    hankPopup.emit('open');
    expect(focus).not.toHaveBeenCalled();
    fireEvent.keyDown(hank, { key: 'Enter' });
    hankPopup.emit('open');
    expect(focus).toHaveBeenCalledTimes(1);
    const removedClose = hankPopup.content?.querySelector('.shop-popup-close');
    const closeHost = removedClose?.parentElement;
    removedClose?.remove();
    focus.mockClear();
    fireEvent.keyDown(hank, { key: 'Enter' });
    hankPopup.emit('open');
    expect(focus).not.toHaveBeenCalled();
    if (removedClose !== undefined && removedClose !== null) closeHost?.appendChild(removedClose);
    const panBy = map.panBy;
    delete (map as { panBy?: unknown }).panBy;
    hankPopup.emit('open');
    map.panBy = panBy;

    openMenu(copy.country);
    chooseOption('DE');
    await act(async () => {
      mapHandler(handlers, 'zoom')();
    });
    expect(document.querySelector('.shop-cluster')).toBeNull();
    openMenu(copy.country);
    chooseOption('');
    await fireScript('error');
    expect(document.querySelector('.shop-cluster')).toBeNull();

    const queued: FrameRequestCallback[] = [];
    vi.mocked(window.requestAnimationFrame).mockImplementation((callback) => {
      queued.push(callback);
      return 9;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    mapHandler(handlers, 'zoom')();
    mapHandler(handlers, 'move')();
    expect(queued).toHaveLength(1);
    const project = map.project;
    delete map.project;
    const blocked = queued[0];
    if (blocked === undefined) throw new Error('missing frame');
    blocked(0);
    expect(document.querySelector('.shop-cluster')).toBeNull();
    if (project !== undefined) map.project = project;
    mapHandler(handlers, 'zoom')();
    expect(queued).toHaveLength(2);
    cleanup();
    expect(cancel).toHaveBeenCalledWith(9);
    expect(map.off).toHaveBeenCalledWith('move', handlers['move']);
    expect(map.off).toHaveBeenCalledWith('zoom', handlers['zoom']);
    const pendingFrame = queued[1];
    if (pendingFrame === undefined) throw new Error('missing pending frame');
    pendingFrame(0);
    expect(document.querySelector('.shop-cluster')).toBeNull();
  });

  it('pans and focuses the connected close button when the popup opens', async () => {
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
        panBy: vi.fn(function (this: { transform: object }) {
          void this.transform;
        }),
      });
    });
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    const map = firstMap(lib) as MapDouble & { panBy: ReturnType<typeof vi.fn> };
    const pin = pinByName('Pin');
    const popup = popupOf(lib, pin);
    let connectedAtFocus: boolean | undefined;
    vi.spyOn(HTMLButtonElement.prototype, 'focus').mockImplementation(function (
      this: HTMLButtonElement,
    ) {
      if (!this.classList.contains('shop-popup-close')) return;
      connectedAtFocus = this.isConnected;
    });
    fireEvent.keyDown(pin, { key: 'Enter' });
    const shell = document.createElement('div');
    shell.className = 'maplibregl-popup';
    mapNode.appendChild(shell);
    if (popup.content === null) throw new Error('missing popup content');
    shell.appendChild(popup.content);
    popup.emit('open');
    expect(connectedAtFocus).toBe(true);
    await act(async () => {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    });
    expect(map.panBy).toHaveBeenCalledWith([-16, -16], { duration: 250 });
  });

  it('clears keyboard focus intent when an open popup closes', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const pin = pinByName('Pin');
    const popup = popupOf(lib, pin);
    const content = popup.content;
    if (content === null) throw new Error('missing popup content');
    const close = content.querySelector('.shop-popup-close');
    if (!(close instanceof HTMLButtonElement)) throw new Error('missing popup close button');
    document.body.appendChild(content);
    const focus = vi.spyOn(HTMLButtonElement.prototype, 'focus');
    let open = false;
    pin.addEventListener('click', () => {
      open = !open;
      popup.emit(open ? 'open' : 'close');
    });
    fireEvent.click(pin);
    fireEvent.keyDown(pin, { key: 'Enter' });
    fireEvent.click(pin);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(close);
  });

  it('restores focus only from the popup to a connected pin', async (): Promise<void> => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const pin = pinByName('Pin');
    const popup = popupOf(lib, pin);
    const content = popup.content;
    if (content === null) throw new Error('missing popup content');
    const close = content.querySelector('.shop-popup-close');
    if (!(close instanceof HTMLButtonElement)) throw new Error('missing popup close button');
    document.body.appendChild(content);
    popup.originalRemove.mockImplementation((): void => {
      content.remove();
      popup.emit('close');
    });
    const focusPin = vi.spyOn(pin, 'focus');
    close.focus();
    fireEvent.click(close);
    expect(focusPin).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(pin);

    focusPin.mockClear();
    document.body.appendChild(content);
    const elsewhere = document.createElement('button');
    document.body.appendChild(elsewhere);
    elsewhere.focus();
    popup.remove();
    expect(focusPin).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();

    document.body.appendChild(content);
    close.focus();
    expect(document.activeElement).toBe(close);
    pin.remove();
    expect(pin.isConnected).toBe(false);
    fireEvent.click(close);
    expect(popup.originalRemove).toHaveBeenCalledTimes(3);
    expect(content.isConnected).toBe(false);
    expect(focusPin).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('measures the popup next frame, avoids obstacles, and skips animation while unloaded', async () => {
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer: () => document.getElementById('shop-places-map'),
        panBy: vi.fn(),
      });
    });
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const mapNode = document.getElementById('shop-places-map');
    if (!(mapNode instanceof HTMLElement)) throw new Error('missing map');
    const legend = document.createElement('div');
    legend.className = 'maplibregl-ctrl-top-right';
    mapNode.appendChild(legend);
    const map = firstMap(lib) as MapDouble & { panBy: ReturnType<typeof vi.fn> };
    const popup = popupOf(lib, pinByName('Pin'));
    const shell = document.createElement('div');
    shell.className = 'maplibregl-popup';
    mapNode.appendChild(shell);
    const attrib = document.createElement('div');
    attrib.className = 'maplibregl-ctrl-attrib';
    mapNode.appendChild(attrib);
    setRect(mapNode, { top: 0, left: 0, bottom: 400, right: 400, width: 400, height: 400 });
    setRect(legend, { top: 340, left: 20, bottom: 380, right: 180, width: 160, height: 40 });
    setRect(attrib, { top: 370, left: 300, bottom: 390, right: 390, width: 90, height: 20 });
    const frames = new Map<number, FrameRequestCallback>();
    let nextFrame = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      nextFrame += 1;
      frames.set(nextFrame, callback);
      return nextFrame;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
    const flush = (): void => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((callback) => callback(0));
    };
    setRect(shell, { top: 240, left: 30, bottom: 360, right: 170, width: 140, height: 120 });
    popup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    flush();
    expect(map.panBy).toHaveBeenCalledWith([0, 20], { duration: 250 });
    map.panBy.mockClear();
    map.loaded = () => false;
    popup.emit('open');
    flush();
    expect(map.panBy).toHaveBeenCalledWith([0, 20], { duration: 0 });
    map.panBy.mockClear();
    map.loaded = () => true;
    popup.emit('open');
    flush();
    expect(map.panBy).toHaveBeenCalledWith([0, 20], { duration: 250 });
    map.panBy.mockClear();
    setRect(shell, { top: 50, left: 40, bottom: 150, right: 180, width: 140, height: 100 });
    popup.emit('open');
    flush();
    expect(map.panBy).not.toHaveBeenCalled();
    setRect(shell, { top: 270, left: 290, bottom: 380, right: 380, width: 90, height: 110 });
    popup.emit('open');
    flush();
    expect(map.panBy).toHaveBeenCalledWith([0, 10], { duration: 250 });
    map.panBy.mockClear();
    setRect(legend, { top: 60, left: 20, bottom: 100, right: 180, width: 160, height: 40 });
    setRect(shell, { top: 30, left: 30, bottom: 90, right: 130, width: 100, height: 60 });
    popup.emit('open');
    flush();
    expect(map.panBy).toHaveBeenCalledWith([-150, 0], { duration: 250 });
    map.panBy.mockClear();
    setRect(legend, { top: 60, left: 300, bottom: 100, right: 380, width: 80, height: 40 });
    setRect(shell, { top: 30, left: 280, bottom: 90, right: 370, width: 90, height: 60 });
    popup.emit('open');
    flush();
    expect(map.panBy).toHaveBeenCalledWith([70, 0], { duration: 250 });
    map.panBy.mockClear();
    setRect(legend, { top: 16, left: 16, bottom: 384, right: 384, width: 368, height: 368 });
    setRect(shell, { top: 30, left: 30, bottom: 90, right: 130, width: 100, height: 60 });
    popup.emit('open');
    flush();
    expect(map.panBy).not.toHaveBeenCalled();
    setRect(legend, { top: 340, left: 20, bottom: 380, right: 180, width: 160, height: 40 });
    setRect(shell, { top: -20, left: 40, bottom: 80, right: 180, width: 140, height: 100 });
    popup.emit('open');
    setRect(shell, { top: 50, left: 40, bottom: 150, right: 180, width: 140, height: 100 });
    flush();
    expect(map.panBy).not.toHaveBeenCalled();
    popup.emit('open');
    popup.emit('open');
    expect(cancel).toHaveBeenCalled();
    popup.emit('close');
    expect(frames.size).toBe(0);
    popup.emit('open');
    cleanup();
    expect(frames.size).toBe(0);
  });

  it('moves the popup left of attribution when up and right are blocked', async () => {
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer: () => document.getElementById('shop-places-map'),
        panBy: vi.fn(),
      });
    });
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const mapNode = document.getElementById('shop-places-map');
    if (!(mapNode instanceof HTMLElement)) throw new Error('missing map');
    const map = firstMap(lib) as MapDouble & { panBy: ReturnType<typeof vi.fn> };
    const popup = popupOf(lib, pinByName('Pin'));
    const shell = document.createElement('div');
    shell.className = 'maplibregl-popup';
    mapNode.appendChild(shell);
    const attrib = document.createElement('div');
    attrib.className = 'maplibregl-ctrl-attrib';
    mapNode.appendChild(attrib);
    setRect(mapNode, { top: 0, left: 0, bottom: 400, right: 400, width: 400, height: 400 });
    setRect(attrib, { top: 60, left: 300, bottom: 100, right: 380, width: 80, height: 40 });
    setRect(shell, { top: 30, left: 280, bottom: 90, right: 370, width: 90, height: 60 });
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    popup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    frames.forEach((callback) => callback(0));
    expect(map.panBy).toHaveBeenCalledWith([70, 0], { duration: 250 });
  });

  it('moves the popup left of the top-right navigation control', async () => {
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer: () => document.getElementById('shop-places-map'),
        panBy: vi.fn(),
      });
    });
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const mapNode = document.getElementById('shop-places-map');
    if (!(mapNode instanceof HTMLElement)) throw new Error('missing map');
    const map = firstMap(lib) as MapDouble & { panBy: ReturnType<typeof vi.fn> };
    const popup = popupOf(lib, pinByName('Pin'));
    const shell = document.createElement('div');
    shell.className = 'maplibregl-popup';
    mapNode.appendChild(shell);
    const navigation = document.createElement('div');
    navigation.className = 'maplibregl-ctrl-top-right';
    mapNode.appendChild(navigation);
    setRect(mapNode, { top: 0, left: 0, bottom: 400, right: 400, width: 400, height: 400 });
    setRect(navigation, { top: 60, left: 300, bottom: 100, right: 380, width: 80, height: 40 });
    setRect(shell, { top: 30, left: 280, bottom: 90, right: 370, width: 90, height: 60 });
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    popup.emit('open');
    expect(map.panBy).not.toHaveBeenCalled();
    frames.forEach((callback) => callback(0));
    expect(map.panBy).toHaveBeenCalledWith([70, 0], { duration: 250 });
  });

  it('moves a wide popup below navigation only when it fits inside the bottom inset', async () => {
    const lib = installMapLibre();
    wrapMap((map) => {
      Object.assign(map, {
        getContainer: () => document.getElementById('shop-places-map'),
        panBy: vi.fn(),
      });
    });
    renderShops();
    await resolveShops(shopsBody([shopRow('Pin', {})]));
    await fireScript('load');
    const mapNode = document.getElementById('shop-places-map');
    if (!(mapNode instanceof HTMLElement)) throw new Error('missing map');
    const map = firstMap(lib) as MapDouble & { panBy: ReturnType<typeof vi.fn> };
    const popup = popupOf(lib, pinByName('Pin'));
    const shell = document.createElement('div');
    shell.className = 'maplibregl-popup';
    mapNode.appendChild(shell);
    const navigation = document.createElement('div');
    navigation.className = 'maplibregl-ctrl-top-right';
    mapNode.appendChild(navigation);
    setRect(mapNode, { top: 0, left: 0, bottom: 400, right: 300, width: 300, height: 400 });
    setRect(shell, { top: 30, left: 16, bottom: 230, right: 284, width: 268, height: 200 });
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    for (const bottom of [100, 184, 185]) {
      setRect(navigation, {
        top: 20,
        left: 250,
        bottom,
        right: 284,
        width: 34,
        height: bottom - 20,
      });
      map.panBy.mockClear();
      popup.emit('open');
      expect(map.panBy).not.toHaveBeenCalled();
      frames.splice(0).forEach((callback) => callback(0));
      if (bottom === 185) {
        expect(map.panBy).not.toHaveBeenCalled();
      } else {
        expect(map.panBy).toHaveBeenCalledTimes(1);
        expect(map.panBy).toHaveBeenCalledWith([0, 30 - bottom], { duration: 250 });
      }
    }
  });

  it('places a cluster marker on a whole pixel', async () => {
    const lib = installMapLibre();
    const seen: [number, number][] = [];
    wrapMap((map) => {
      Object.assign(map, {
        project(this: { transform: object }, position: [number, number]) {
          void this.transform;
          if (position[0] === 121) return { x: 10.25, y: 20.25 };
          return { x: 11.25, y: 21.25 };
        },
        unproject(this: { transform: object }, point: [number, number]) {
          void this.transform;
          seen.push(point);
          return { lng: point[0], lat: point[1] };
        },
        getContainer(this: { transform: object }) {
          void this.transform;
          const node = document.getElementById('shop-places-map');
          if (node === null) throw new Error('missing map');
          return node;
        },
      });
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => callback(0));
      return 0;
    });
    renderShops();
    const mapNode = document.getElementById('shop-places-map');
    if (mapNode === null) throw new Error('missing map');
    setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
    await resolveShops(
      shopsBody([
        shopRow('Ann', { lat: 14.6, lon: 121 }),
        shopRow('Bea', { lat: 14.6, lon: 121.01 }),
      ]),
    );
    await fireScript('load');
    await act(async () => {
      await Promise.resolve();
    });
    expect(seen.at(-1)).toEqual([11, 21]);
    expect(clusterMarker(lib, 'Ann').setLngLat).toHaveBeenCalledWith([11, 21]);
  });

  it('joins a chain of pins when any pair is closer than 44px', async () => {
    await paintProjected([
      shopRow('Ann', { lat: 0, lon: 0 }),
      shopRow('Bea', { lat: 0, lon: 4 }),
      shopRow('Cara', { lat: 0, lon: 8 }),
    ]);
    expect(document.querySelectorAll('.shop-cluster')).toHaveLength(1);
    expect(clusterButton('Ann').textContent).toBe('3');
  });

  it('joins earlier components through a later pin across cell boundaries', async () => {
    await paintProjected([
      shopRow('Ann', { lat: 0, lon: -2 }),
      shopRow('Bea', { lat: 0, lon: 6 }),
      shopRow('Cara', { lat: 0, lon: 2 }),
      shopRow('Dean', { lat: 0, lon: 10.4 }),
    ]);
    expect(document.querySelectorAll('.shop-cluster')).toHaveLength(1);
    expect(clusterButton('Ann').textContent).toBe('3');
    expect(pinByName('Dean').classList.contains('is-clustered')).toBe(false);
  });

  it('groups 300 pins into 150 separated pairs', async () => {
    const places: Place[] = [];
    for (let index = 0; index < 150; index += 1) {
      const lon = (index % 15) * 5;
      const lat = Math.floor(index / 15) * 5;
      places.push(shopRow(`A${index}`, { lat, lon }));
      places.push(shopRow(`B${index}`, { lat, lon: lon + 0.05 }));
    }
    await paintProjected(places);
    const clusters = document.querySelectorAll('.shop-cluster');
    expect(clusters).toHaveLength(150);
    for (const cluster of clusters) expect(cluster.textContent).toBe('2');
  });

  it('does not pull a farther pin into a cluster through the centroid', async () => {
    await paintProjected([
      shopRow('Ann', { lat: 0, lon: 0 }),
      shopRow('Bea', { lat: 4.3, lon: 0 }),
      shopRow('Cara', { lat: 2.15, lon: 4.3 }),
    ]);
    expect(document.querySelectorAll('.shop-cluster')).toHaveLength(1);
    expect(clusterButton('Ann').textContent).toBe('2');
    expect(pinByName('Cara').classList.contains('is-clustered')).toBe(false);
  });

  it('sets phone table column classes and stacks the country under the name', async () => {
    renderShops();
    await resolveShops(sortRows());
    for (const label of [copy.colName, copy.colLocation]) {
      const header = columnHeader(label);
      expect(header.classList.contains('hidden')).toBe(false);
      const text = within(header).getByText(label);
      expect(text.classList.contains('whitespace-nowrap')).toBe(true);
      expect(text.classList.contains('break-words')).toBe(false);
      expect(headerButton(label).className.split(/\s+/)).toEqual(
        expect.arrayContaining(['px-2', 'sm:px-4']),
      );
    }
    expect(columnHeader(copy.colCountry).className.split(/\s+/)).toEqual(
      expect.arrayContaining(['hidden', 'sm:table-cell']),
    );
    expect(columnHeader(copy.colCountry).getAttribute('aria-sort')).toBe('none');
    expect(headerButton(copy.colCountry).tagName).toBe('BUTTON');
    const ann = rowByName('Ann');
    const cells = within(ann).getAllByRole('cell', { hidden: true });
    expect(cells).toHaveLength(3);
    expect(cells[2]?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['hidden', 'sm:table-cell']),
    );
    const name = cells[0];
    if (name === undefined) throw new Error('missing name cell');
    expect(name.firstElementChild?.textContent).toBe('Ann');
    expect(within(name).getByRole('link', { hidden: true }).getAttribute('href')).toBe(
      `/${npub('q')}`,
    );
    const details = Array.from(name.children).slice(1);
    expect(details.map((line) => line.textContent)).toEqual(['Philippines']);
    for (const line of details) {
      expect(line.className.split(/\s+/)).toEqual(
        expect.arrayContaining(['block', 'text-xs', 'text-ink/60', 'sm:hidden']),
      );
    }
    const bea = rowByName('Bea').querySelector('td');
    if (bea === null) throw new Error('missing Bea name cell');
    expect(within(bea).getByText('Germany').classList.contains('sm:hidden')).toBe(true);
  });

  it('sorts every column and orders equal values by ascending name', async (): Promise<void> => {
    renderShops();
    await resolveShops(sortRows());
    expect(bodyNames()).toEqual(['Ann', 'Bea', 'Cal', 'Dee', 'Eve']);
    expect(columnHeader(copy.colName).getAttribute('aria-sort')).toBe('ascending');
    expect(columnHeader(copy.colName).className).toContain('p-0');
    expect(headerButton(copy.colName).className).toContain('min-h-11');
    expect(headerButton(copy.colName).className.split(/\s+/)).toEqual(
      expect.arrayContaining(['px-2', 'sm:px-4']),
    );
    expect(headerButton(copy.colName).className).toContain('py-3');
    expect(columnHeader(copy.colName).textContent).toBe(copy.colName);
    expect(triangleClass(copy.colLocation)).toContain('opacity-30');

    fireEvent.click(headerButton(copy.colLocation));
    expect(bodyNames()).toEqual(['Dee', 'Cal', 'Eve', 'Ann', 'Bea']);
    expect(columnHeader(copy.colLocation).getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(headerButton(copy.colLocation));
    expect(bodyNames()).toEqual(['Ann', 'Bea', 'Eve', 'Cal', 'Dee']);
    expect(columnHeader(copy.colLocation).getAttribute('aria-sort')).toBe('descending');
    expect(triangleClass(copy.colLocation)).toContain('rotate-180');
    expect(triangleClass(copy.colLocation)).not.toContain('opacity-30');
    expect(columnHeader(copy.colName).getAttribute('aria-sort')).toBe('none');
    expect(triangleClass(copy.colName)).toContain('opacity-30');
    fireEvent.click(headerButton(copy.colLocation));
    expect(bodyNames()).toEqual(['Dee', 'Cal', 'Eve', 'Ann', 'Bea']);
    expect(columnHeader(copy.colLocation).getAttribute('aria-sort')).toBe('ascending');
    expect(triangleClass(copy.colLocation)).not.toContain('rotate-180');

    fireEvent.click(headerButton(copy.colCountry));
    expect(bodyNames()).toEqual(['Bea', 'Dee', 'Ann', 'Cal', 'Eve']);
    fireEvent.click(headerButton(copy.colCountry));
    expect(bodyNames()).toEqual(['Ann', 'Cal', 'Eve', 'Dee', 'Bea']);

    fireEvent.click(headerButton(copy.colName));
    expect(bodyNames()).toEqual(['Ann', 'Bea', 'Cal', 'Dee', 'Eve']);
    fireEvent.click(headerButton(copy.colName));
    expect(bodyNames()).toEqual(['Eve', 'Dee', 'Cal', 'Bea', 'Ann']);
    expect(callsTo(SHOPS)).toHaveLength(1);

    fireEvent.click(headerButton(copy.colLocation));
    fireEvent.click(headerButton(copy.colLocation));
    openMenu(copy.country);
    chooseOption('PH');
    expect(bodyNames()).toEqual(['Ann', 'Eve', 'Cal']);
    expect(columnHeader(copy.colLocation).getAttribute('aria-sort')).toBe('descending');
  });

  it('hides the country filter and column when the shops do not differ', async () => {
    const lib = installMapLibre();
    renderShops();
    await resolveShops(
      shopsBody([
        shopRow('Ann', { photo: true, street: 'One' }),
        shopRow('Bea', { street: 'Two', lat: 1, lon: 2 }),
      ]),
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.querySelector('.shop-legend')).toBeNull();
    const headers = within(screen.getByRole('table', { hidden: true }))
      .getAllByRole('columnheader', { hidden: true })
      .map((header) => header.textContent);
    expect(headers).toEqual([copy.colName, copy.colLocation]);
    const nameCell = rowByName('Ann').querySelector('td');
    expect(nameCell?.children).toHaveLength(1);
    expect(nameCell?.firstElementChild?.tagName).toBe('SPAN');
    expect(nameCell?.querySelector('.sm\\:hidden')).toBeNull();
    await fireScript('load');
    const ann = lib.popups[0];
    const bea = lib.popups[1];
    if (ann === undefined || ann.content === null || bea === undefined || bea.content === null) {
      throw new Error('missing popup');
    }
    expect(ann.content.querySelector('.shop-popup-photo')?.getAttribute('src')).toMatch(
      /^\/messages\/[0-9a-f-]+\/photo\.jpg$/,
    );
    expect(bea.content.querySelector('.shop-popup-photo')).toBeNull();
  });
});

function textOf(node: HTMLElement | undefined): string {
  if (node === undefined) throw new Error('missing node');
  const text = node.textContent;
  if (text === null) throw new Error('missing text');
  return text;
}

function wrapMap(augment: (map: MapDouble) => void): void {
  const lib = window.maplibregl;
  if (lib === undefined) throw new Error('missing map library');
  const Original = lib.Map;
  lib.Map = function Map(options: MapOptions): MapDouble {
    const map = new Original(
      options as unknown as ConstructorParameters<typeof Original>[0],
    ) as MapDouble;
    augment(map);
    return map;
  } as unknown as typeof lib.Map;
}

function latestStyle(): PendingCall {
  const call = callsTo('openfreemap').at(-1);
  if (call === undefined) throw new Error('missing style');
  return call;
}

async function loadStyleMap(): Promise<LibDouble> {
  cleanup();
  pending.length = 0;
  clearMapDom();
  const lib = installMapLibre();
  renderShops();
  await resolveShops(shopsBody([shopRow('Ann', {}), shopRow('Bea', { country: 'DE' })]));
  await fireScript('load', false);
  return lib;
}

function styleSeen(lib: LibDouble): unknown[] {
  return lib.options.map((item) => item.style);
}

function mapLayer(id: unknown, type: string, extra: Place = {}): Place {
  return { id, type, ...extra };
}

function positronStyle(): { style: Place; layers: (Place | null)[] } {
  const layers: (Place | null)[] = [
    mapLayer('background', 'background'),
    mapLayer(9, 'background'),
    mapLayer('water', 'fill'),
    mapLayer('water-line', 'line', { paint: { 'line-width': 2 } }),
    mapLayer('waterway', 'line'),
    mapLayer('landcover', 'fill', { paint: { 'fill-color': '#00ff00' } }),
    mapLayer('landuse', 'fill'),
    mapLayer('park', 'fill'),
    mapLayer('boundary', 'line', { paint: { 'line-width': 1 } }),
    mapLayer('boundary-dash', 'line'),
    mapLayer('road-dashline', 'line'),
    mapLayer('road-casing', 'line'),
    mapLayer('road-motorway_inner', 'line'),
    mapLayer('road-motorway_bridge_inner', 'line'),
    mapLayer('road_inner', 'line'),
    mapLayer('aeroway-runway', 'line'),
    mapLayer('road_subtle', 'line'),
    mapLayer('road_minor', 'line'),
    mapLayer('road-path', 'line'),
    mapLayer('road-pier', 'line'),
    mapLayer('rail', 'line'),
    mapLayer('road', 'line'),
    mapLayer('highway', 'line'),
    mapLayer('building', 'fill'),
    mapLayer('water-label', 'symbol', {
      paint: { 'text-opacity': 1 },
      layout: { 'text-size': 12, 'text-field': '{name}' },
    }),
    mapLayer('place-label', 'symbol', { layout: { 'text-field': '{name}' } }),
    mapLayer('poi', 'symbol', { layout: {} }),
    mapLayer('road-label', 'symbol'),
    null,
    mapLayer('highway-shield-non-us', 'symbol', {
      layout: { 'text-field': '{ref}', 'icon-image': 'road_1' },
    }),
    mapLayer('road_shield_us', 'symbol'),
  ];
  return { style: { layers }, layers };
}

function layerRecord(layer: unknown): Place | null {
  if (typeof layer !== 'object' || layer === null || Array.isArray(layer)) return null;
  return layer as Place;
}

function layerField(layer: unknown, key: string): unknown {
  const record = layerRecord(layer);
  if (record === null) return undefined;
  return record[key];
}

function paintOf(layer: unknown): Place {
  const paint = layerField(layer, 'paint');
  if (typeof paint !== 'object' || paint === null || Array.isArray(paint)) return {};
  return paint as Place;
}

function lineColor(layer: unknown): unknown {
  return paintOf(layer)['line-color'];
}

function setRect(
  node: HTMLElement,
  rect: { top: number; left: number; bottom: number; right: number; width: number; height: number },
): void {
  node.getBoundingClientRect = () =>
    ({
      x: rect.left,
      y: rect.top,
      top: rect.top,
      left: rect.left,
      bottom: rect.bottom,
      right: rect.right,
      width: rect.width,
      height: rect.height,
      toJSON() {
        return {};
      },
    }) as DOMRect;
}

function mapHandler(handlers: Record<string, () => void>, event: string): () => void {
  const handler = handlers[event];
  expect(handler).toBeDefined();
  if (handler === undefined) throw new Error(`missing ${event} handler`);
  return handler;
}

async function setupClusterFocus(): Promise<{
  handlers: Record<string, () => void>;
  map: MapDouble;
  lib: LibDouble;
}> {
  const handlers: Record<string, () => void> = {};
  const lib = installMapLibre();
  wrapMap((map) => {
    Object.assign(map, {
      project: (position: [number, number]) => ({ x: position[0] * 10, y: position[1] * 10 }),
      unproject: (point: [number, number]) => ({ lng: point[0], lat: point[1] }),
      on: (event: string, handler: () => void) => {
        handlers[event] = handler;
      },
      getContainer: () => {
        const node = document.getElementById('shop-places-map');
        if (node === null) throw new Error('missing map');
        return node;
      },
    });
  });
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    queueMicrotask(() => callback(0));
    return 0;
  });
  renderShops();
  const mapNode = document.getElementById('shop-places-map');
  if (mapNode === null) throw new Error('missing map');
  setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
  await resolveShops(clusterRows());
  await fireScript('load');
  firstMap(lib).transform.zoom = 10;
  await act(async () => {
    mapHandler(handlers, 'zoom')();
  });
  return { handlers, map: firstMap(lib), lib };
}

async function paintProjected(places: readonly Place[]): Promise<void> {
  installMapLibre();
  wrapMap((map) => {
    Object.assign(map, {
      project(this: { transform: object }, position: [number, number]) {
        void this.transform;
        return { x: position[0] * 10, y: position[1] * 10 };
      },
      unproject(this: { transform: object }, point: [number, number]) {
        void this.transform;
        return { lng: point[0], lat: point[1] };
      },
      getContainer(this: { transform: object }) {
        void this.transform;
        const node = document.getElementById('shop-places-map');
        if (node === null) throw new Error('missing map');
        return node;
      },
    });
  });
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    queueMicrotask(() => callback(0));
    return 0;
  });
  renderShops();
  const mapNode = document.getElementById('shop-places-map');
  if (mapNode === null) throw new Error('missing map');
  setRect(mapNode, { top: 0, left: 0, bottom: 600, right: 800, width: 800, height: 600 });
  await resolveShops(shopsBody(places));
  await fireScript('load');
  await act(async () => {
    await Promise.resolve();
  });
}

function clusterRows(): { shops: readonly unknown[] } {
  return shopsBody([
    shopRow('Ann', { lat: 14.6, lon: 121 }),
    shopRow('Bea', { lat: 14.6, lon: 121.2 }),
    shopRow('Cara', { lat: 14.6, lon: 10 }),
    shopRow('Cole', { lat: 14.6, lon: 10.2 }),
    shopRow('Dana', { lat: 14.6, lon: 30 }),
    shopRow('Dean', { lat: 14.6, lon: 30.2 }),
    shopRow('Earl', { lat: 14.6, lon: 50 }),
    shopRow('Eden', { lat: 14.6, lon: 50.2 }),
    shopRow('Faye', { lat: 14.6, lon: 70 }),
    shopRow('Fern', { lat: 14.6, lon: 70.2 }),
    shopRow('Gail', { lat: 14.6, lon: 90 }),
    shopRow('Gus', { lat: 14.6, lon: 90.2 }),
    shopRow('Hank', { lat: 14.6, lon: 160 }),
    shopRow('Iris', { country: 'DE', lat: 52, lon: 180 }),
    shopRow('Jade', { lat: 14.6, lon: 121.1 }),
    shopRow('Kirk', { lat: 14.6, lon: 10.1 }),
  ]);
}

function sortRows(): { shops: readonly unknown[] } {
  return shopsBody([
    shopRow('Bea', { street: 'Same', country: 'DE' }),
    shopRow('Ann', { street: 'Same', country: 'PH' }),
    shopRow('Cal', { street: 'Late', country: 'PH' }),
    shopRow('Dee', { street: 'Early', country: 'KE' }),
    shopRow('Eve', { street: 'Mid', country: 'PH' }),
  ]);
}

function popupOf(lib: LibDouble, pin: HTMLElement): PopupDouble {
  const marker = lib.markers.find((item) => item.element === pin);
  const popup = marker?.setPopup.mock.calls[0]?.[0] as PopupDouble | undefined;
  if (popup === undefined) throw new Error('missing popup');
  return popup;
}

function pinByName(name: string): HTMLElement {
  const node = document.querySelector(`button.shop-place-marker[aria-label="${name}"]`);
  if (!(node instanceof HTMLElement)) throw new Error(`missing pin ${name}`);
  return node;
}

/**
 * The cluster whose first member (by table order, the order of the pins) is
 * the named shop.
 *
 * @param first - Name of the cluster's first pin.
 * @returns The cluster button.
 */
function clusterButton(first: string): HTMLElement {
  const pins = [...document.querySelectorAll('button.shop-place-marker')];
  const index = pins.findIndex((pin) => pin.getAttribute('aria-label') === first);
  if (index === -1) throw new Error(`missing pin ${first}`);
  const node = [...document.querySelectorAll('.shop-cluster')].find((button) =>
    (button.getAttribute('data-cluster') ?? '').startsWith(`${index},`),
  );
  if (!(node instanceof HTMLElement)) throw new Error(`missing cluster of ${first}`);
  return node;
}

function clusterMarker(lib: LibDouble, first: string): MarkerDouble {
  const button = clusterButton(first);
  const marker = [...lib.markers].reverse().find((item) => item.element.contains(button));
  if (marker === undefined) throw new Error(`missing marker ${first}`);
  return marker;
}

function headerButton(label: string): HTMLElement {
  return screen.getByRole('button', { name: label, hidden: true });
}

function columnHeader(label: string): HTMLElement {
  return screen.getByRole('columnheader', { name: label, hidden: true });
}

function triangleClass(label: string): string {
  const mark = headerButton(label).querySelector('[aria-hidden="true"]');
  if (mark === null) throw new Error('missing triangle');
  return mark.className;
}
