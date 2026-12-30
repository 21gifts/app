'use client';

import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, X } from 'lucide-react';
import Link from 'next/link';
import { fetchPublicShops } from '@/lib/api';
import type { PublicShop } from '@/lib/api-types';
import { countryDisplayName } from '@/lib/countries';
import { forumPhotoSrc } from '@/lib/forum-photo';
import type { Locale } from '@/lib/locale';
import { useTranslations } from '@/components/LocaleProvider';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { FilterMenu, type MenuOption } from './FilterMenu';

type HomeShopsCopy = {
  lead: string;
  view: string;
  map: string;
  table: string;
  country: string;
  all: string;
  empty: string;
  error: string;
  retry: string;
  colName: string;
  colLocation: string;
  colCountry: string;
  colUrl: string;
  csv: string;
  zoomIn: string;
  zoomOut: string;
  resetBearing: string;
  toggleAttribution: string;
  mapFeedback: string;
  closePopup: string;
  mapTitle: string;
};

type LngLat = [number, number];

type ClusterMarker = {
  marker: MarkerHandle;
  shell: HTMLDivElement;
  button: HTMLButtonElement;
  group: PinRecord[];
  targetPin: PinRecord;
  position: LngLat;
};

type ShopView = 'map' | 'table';

type SortColumn = 'name' | 'location' | 'country';

type SortDir = 'asc' | 'desc';

type ShopRow = {
  key: string;
  name: string;
  href: string;
  location: string;
  country: string;
  position: LngLat;
  coverPhotoUrl: string | null;
};

type FramePadding = { top: number; bottom: number; left: number; right: number };

type MapStyle = string | Record<string, unknown>;

type MapHandle = {
  addControl: (control: object, position: string) => void;
  resize: () => void;
  setCenter: (center: LngLat) => void;
  setZoom: (zoom: number) => void;
  easeTo: (options: { center: LngLat; zoom: number; duration?: number; animate?: boolean }) => void;
  cameraForBounds?: (
    bounds: LngLatBoundsHandle,
    options: { padding: number | FramePadding; maxZoom: number },
  ) => { zoom?: number } | undefined;
  fitBounds: (
    bounds: LngLatBoundsHandle,
    options: {
      padding: number | FramePadding;
      maxZoom: number;
      duration?: number;
      animate?: boolean;
    },
  ) => void;
  remove: () => void;
  project?: (position: LngLat) => { x: number; y: number };
  unproject?: (point: [number, number]) => { lng: number; lat: number };
  getZoom?: () => number;
  loaded?: () => boolean;
  getContainer?: () => HTMLElement;
  getCanvas?: () => HTMLElement;
  panBy?: (offset: [number, number], options?: { duration?: number }) => void;
  on?: (event: string, handler: (event: { originalEvent?: Event }) => void) => void;
  off?: (event: string, handler: (event: { originalEvent?: Event }) => void) => void;
  once?: (event: string, handler: () => void) => void;
};

type LngLatBoundsHandle = { extend: (position: LngLat) => void };

type MarkerHandle = {
  setLngLat: (position: LngLat) => MarkerHandle;
  setPopup: (popup: PopupHandle) => MarkerHandle;
  addTo: (map: MapHandle) => MarkerHandle;
  remove: () => void;
  getLngLat: () => { lng: number; lat: number };
  getElement?: () => HTMLElement;
};

type PopupHandle = {
  setDOMContent: (content: HTMLElement) => PopupHandle;
  on: (event: 'open' | 'close', handler: () => void) => void;
  remove: () => void;
};

type MapLibreNamespace = {
  Map: new (options: {
    container: HTMLElement;
    style: MapStyle;
    center: LngLat;
    zoom: number;
    renderWorldCopies?: boolean;
    trackResize?: boolean;
    attributionControl?: { compact: boolean; customAttribution: string };
    locale?: Record<string, string>;
  }) => MapHandle;
  NavigationControl: new (options?: { showCompass?: boolean }) => object;
  Marker: new (options: { element: HTMLElement }) => MarkerHandle;
  Popup: new (options: {
    offset: number;
    closeButton?: boolean;
    focusAfterOpen?: boolean;
    className?: string;
  }) => PopupHandle;
  LngLatBounds: new () => LngLatBoundsHandle;
};

type MapSession = {
  map: MapHandle;
  lib: MapLibreNamespace;
  onMove: () => void;
  onMoveStart: (event: { originalEvent?: Event }) => void;
  onMoveEnd: () => void;
};

type PinRecord = { element: HTMLButtonElement; row: ShopRow; position: LngLat };

declare global {
  interface Window {
    maplibregl?: MapLibreNamespace;
  }
}

const MAP_STYLE_URL = 'https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.css';
const MAP_SCRIPT_URL = 'https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js';

/** Nonce of a script already on this page, or empty when none is set. */
function pageScriptNonce(): string {
  for (const node of document.scripts) {
    const nonce = node.nonce;
    if (nonce !== undefined && nonce !== '') {
      return nonce;
    }
  }
  return '';
}
const TILE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const HOME_CENTER: LngLat = [8.23, 46.8];
const HOME_ZOOM = 7;
const SINGLE_ZOOM = 12;
const BOUNDS_MAX_ZOOM = 12;
const CLUSTER_ZOOM = 17;
const CLUSTER_MAX_ZOOM = 17.5;
const CLUSTER_PX = 44;
const FRAME_PADDING: FramePadding = { top: 56, bottom: 72, left: 56, right: 88 };

function sortWithLessThan(values: readonly string[]): string[] {
  const sorted: string[] = [];
  for (const value of values) {
    let index = sorted.length;
    let cursor = 0;
    for (const current of sorted) {
      if (value < current) {
        index = cursor;
        break;
      }
      cursor += 1;
    }
    sorted.splice(index, 0, value);
  }
  return sorted;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function joinPart(left: string, right: string): string {
  const first = left.trim();
  const second = right.trim();
  if (first !== '' && second !== '') return `${first} ${second}`;
  if (first !== '') return first;
  return second;
}

function locationText(shop: PublicShop): string {
  const street = joinPart(shop.street, shop.houseNumber);
  const city = joinPart(shop.postalCode, shop.city);
  if (street !== '' && city !== '') return `${street}, ${city}`;
  if (street !== '') return street;
  return city;
}

function countryCode(shop: PublicShop): string {
  return shop.countryCode ?? '';
}

/**
 * Same-origin cover photo of a shop: the app's public photo proxy of the
 * shop note, so the page needs no image source beyond its own origin.
 *
 * @param shop - Shop from the public list.
 * @returns `/messages/<id>/photo.jpg` when the shop has a photo, otherwise null.
 */
function coverPhotoUrl(shop: PublicShop): string | null {
  if (shop.photoUrl === undefined) return null;
  return forumPhotoSrc(shop.id);
}

function uniqueValues(values: readonly string[]): string[] {
  return sortWithLessThan([...new Set(values)]);
}

function countryValues(shops: readonly PublicShop[], locale: string): string[] {
  const codes = uniqueValues(shops.map(countryCode).filter((code) => code !== ''));
  // The filter is only offered when the shops are in more than one country.
  if (codes.length < 2) return [];
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return [...codes].sort((left, right) =>
    collator.compare(countryDisplayName(left, locale), countryDisplayName(right, locale)),
  );
}

function keptValue(selected: string, options: readonly string[]): string {
  return options.includes(selected) ? selected : '';
}

function countryChoices(codes: readonly string[], allLabel: string, locale: string): MenuOption[] {
  const options: MenuOption[] = [{ value: '', label: allLabel, swatch: null }];
  for (const code of codes) {
    options.push({ value: code, label: countryDisplayName(code, locale), swatch: null });
  }
  return options;
}

function buildRows(shops: readonly PublicShop[], country: string): ShopRow[] {
  const rows: ShopRow[] = [];
  for (const shop of shops) {
    if (country !== '' && countryCode(shop) !== country) continue;
    rows.push({
      key: `${shop.id}#${rows.length}`,
      name: shop.name.trim(),
      href: `/${shop.shopNpub}`,
      location: locationText(shop),
      country: countryCode(shop),
      position: [shop.lng, shop.lat],
      coverPhotoUrl: coverPhotoUrl(shop),
    });
  }
  return rows;
}

function differs(rows: readonly ShopRow[], read: (row: ShopRow) => string): boolean {
  const first = rows[0];
  if (first === undefined) return false;
  const value = read(first);
  return rows.some((row) => read(row) !== value);
}

function sortText(row: ShopRow, column: SortColumn, locale: string): string {
  if (column === 'name') return row.name;
  if (column === 'location') return row.location;
  return countryDisplayName(row.country, locale);
}

function sortShopRows(
  rows: readonly ShopRow[],
  column: SortColumn,
  dir: SortDir,
  locale: string,
): ShopRow[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const sorted = [...rows];
  sorted.sort((left, right) => {
    const primary = collator.compare(
      sortText(left, column, locale),
      sortText(right, column, locale),
    );
    if (primary !== 0) return dir === 'desc' ? -primary : primary;
    return collator.compare(left.name, right.name);
  });
  return sorted;
}

function findByUrl(tagName: 'script' | 'link', url: string): Element | null {
  const nodes = document.getElementsByTagName(tagName);
  for (const node of nodes) {
    const value = tagName === 'script' ? node.getAttribute('src') : node.getAttribute('href');
    if (value === url) return node;
  }
  return null;
}

const framedMaps = new WeakSet<MapHandle>();
const framedSizes = new WeakMap<MapHandle, string>();
const userMovedMaps = new WeakSet<MapHandle>();

function mapBox(map: MapHandle): { width: number; height: number } | null | undefined {
  if (typeof map.getContainer !== 'function') return undefined;
  const container = map.getContainer();
  if (!(container instanceof HTMLElement)) return undefined;
  // A zero box is not a real layout. MapLibre would fit a 400×300 stand-in
  // and the pins would jump once the container received its width.
  if (container.clientWidth < 2 || container.clientHeight < 2) return null;
  return { width: container.clientWidth, height: container.clientHeight };
}

function usesStandIn(map: MapHandle, box: { width: number; height: number }): boolean {
  const canvas = map.getCanvas?.();
  if (!(canvas instanceof HTMLElement)) return false;
  const width = Number.parseFloat(canvas.style.width);
  const height = Number.parseFloat(canvas.style.height);
  return Math.abs(width - box.width) > 1 || Math.abs(height - box.height) > 1;
}

function boundsMotion(map: MapHandle, first: boolean): { duration: number; animate?: false } {
  const unloaded = typeof map.loaded === 'function' && map.loaded() === false;
  if (first || unloaded) return { duration: 0, animate: false };
  return { duration: 800 };
}

function clusterMotion(map: MapHandle): { duration: number; animate?: false } {
  if (typeof map.loaded === 'function' && map.loaded() === false) {
    return { duration: 0, animate: false };
  }
  return { duration: 600 };
}

function frameMap(
  map: MapHandle,
  lib: MapLibreNamespace,
  positions: readonly LngLat[],
  snap = false,
): boolean {
  const box = mapBox(map);
  if (box === null) return false;
  if (box !== undefined) {
    map.resize();
    // The canvas can still be the 400×300 stand-in. Fitting that, then
    // stretching it, moves every pin by half the size difference.
    if (usesStandIn(map, box)) return false;
  }
  const first = !framedMaps.has(map);
  framedMaps.add(map);
  if (box !== undefined) framedSizes.set(map, `${box.width}x${box.height}`);
  const motion: { duration: number; animate?: false } = snap
    ? { duration: 0, animate: false }
    : boundsMotion(map, first);
  if (positions.length > 1) {
    const bounds = new lib.LngLatBounds();
    for (const position of positions) bounds.extend(position);
    map.fitBounds(bounds, {
      padding: FRAME_PADDING,
      maxZoom: BOUNDS_MAX_ZOOM,
      ...motion,
    });
    return true;
  }
  if (positions.length === 0) {
    map.easeTo({ center: HOME_CENTER, zoom: HOME_ZOOM, ...motion });
    return true;
  }
  const position = positions[0] as LngLat;
  map.easeTo({ center: position, zoom: SINGLE_ZOOM, ...motion });
  return true;
}

function markerPositions(rows: readonly ShopRow[], failed: boolean): LngLat[] {
  if (failed) return [];
  return rows.map((row) => row.position);
}

type PopupPortal = {
  host: HTMLElement;
  title: HTMLElement;
  row: ShopRow;
  closeLabel: string;
  onClose: () => void;
};

/**
 * Builds the popup DOM and returns hosts for the page's React portals.
 *
 * @param row - Shop details: name, in-app path, and the optional cover photo.
 * @returns The popup content and its portal hosts.
 */
function popupContent(row: ShopRow): {
  content: HTMLElement;
  host: HTMLElement;
  title: HTMLElement;
} {
  const content = document.createElement('div');
  content.className = 'shop-popup-card';
  const host = document.createElement('div');
  content.appendChild(host);
  if (row.coverPhotoUrl !== null) {
    const image = document.createElement('img');
    image.src = row.coverPhotoUrl;
    image.alt = '';
    image.setAttribute('loading', 'lazy');
    image.setAttribute('referrerpolicy', 'no-referrer');
    image.className = 'shop-popup-photo';
    content.appendChild(image);
  }
  const title = document.createElement('div');
  title.className = 'shop-popup-title';
  content.appendChild(title);
  return { content, host, title };
}

function paintRecord(layer: Record<string, unknown>): Record<string, unknown> {
  const paint = layer['paint'];
  if (!isRecord(paint)) return {};
  return { ...paint };
}

function roadColor(id: string): string | null {
  if (/dashline/.test(id)) return null;
  if (/casing/.test(id)) return '#d3cdc2';
  if (/motorway_inner|motorway_bridge_inner/.test(id)) return '#efe9df';
  if (/inner|runway$/.test(id)) return '#ffffff';
  if (/subtle/.test(id)) return 'rgba(211,205,194,0.6)';
  if (/minor/.test(id)) return '#e3ded5';
  if (/path|pier/.test(id)) return '#ebe7e0';
  if (/rail/.test(id)) return '#dcd7ce';
  return '#e3ded5';
}

function restyleLayers(style: Record<string, unknown>, locale: string): Record<string, unknown> {
  const layers = style['layers'];
  if (!Array.isArray(layers)) return style;
  for (const layer of layers) {
    if (!isRecord(layer)) continue;
    const id = typeof layer['id'] === 'string' ? layer['id'] : '';
    const type = layer['type'];
    if (type === 'background') {
      layer['paint'] = { 'background-color': '#ffffff' };
    } else if (/water/.test(id) && type === 'fill') {
      layer['paint'] = { 'fill-color': '#f5f2ec' };
    } else if (/water/.test(id) && type === 'line') {
      layer['paint'] = { ...paintRecord(layer), 'line-color': '#f5f2ec' };
    } else if (/landcover|landuse|park/.test(id) && type === 'fill') {
      layer['paint'] = { ...paintRecord(layer), 'fill-opacity': 0 };
    } else if (/boundary/.test(id) && type === 'line') {
      layer['paint'] = { ...paintRecord(layer), 'line-color': 'rgba(10,9,12,0.16)' };
    } else if (/road|highway|tunnel|bridge|rail|aeroway/.test(id) && type === 'line') {
      const color = roadColor(id);
      if (color !== null) layer['paint'] = { ...paintRecord(layer), 'line-color': color };
    } else if (/building/.test(id) && type === 'fill') {
      layer['paint'] = { 'fill-color': '#eeebe5' };
    }
    if (type === 'symbol') {
      if (/highway-shield|road_shield/.test(id)) {
        const shieldLayout = layer['layout'];
        layer['layout'] = {
          ...(isRecord(shieldLayout) ? shieldLayout : {}),
          visibility: 'none',
        };
      } else {
        const paint = paintRecord(layer);
        const water = /water/.test(id);
        paint['text-color'] = water ? 'rgba(10,9,12,0.32)' : 'rgba(10,9,12,0.58)';
        paint['text-halo-color'] = water ? '#f5f2ec' : '#ffffff';
        layer['paint'] = paint;
        const layout = layer['layout'];
        if (isRecord(layout) && layout['text-field'] !== undefined) {
          layer['layout'] = {
            ...layout,
            'text-field': [
              'coalesce',
              ['get', `name:${locale}`],
              ['get', 'name:latin'],
              ['get', 'name'],
            ],
          };
        }
      }
    }
  }
  return style;
}

async function loadMapStyle(locale: string, signal: AbortSignal): Promise<MapStyle | null> {
  /* v8 ignore next -- the controller starts unaborted; cleanup aborts the request mid-flight */
  if (signal.aborted) return null;
  try {
    const response = await fetch(TILE_STYLE, { credentials: 'omit', signal });
    if (signal.aborted) return null;
    if (!response.ok) return TILE_STYLE;
    const json: unknown = await response.json();
    if (signal.aborted) return null;
    if (!isRecord(json)) return TILE_STYLE;
    return restyleLayers(json, locale);
  } catch (error: unknown) {
    if (signal.aborted || isAbortError(error)) return null;
    return TILE_STYLE;
  }
}

function revealAttribution(map: MapHandle): void {
  if (typeof map.getContainer !== 'function') return;
  const container = map.getContainer();
  if (!(container instanceof HTMLElement)) return;
  const attrib = container.querySelector('.maplibregl-ctrl-attrib');
  if (!(attrib instanceof HTMLElement)) return;
  attrib.classList.remove('maplibregl-compact-show');
  attrib.removeAttribute('open');
}

function fitPopup(map: MapHandle, duration = 250): void {
  if (typeof map.getContainer !== 'function' || typeof map.panBy !== 'function') return;
  const container = map.getContainer();
  if (!(container instanceof HTMLElement)) return;
  const popup = container.querySelector('.maplibregl-popup');
  if (!(popup instanceof HTMLElement)) return;
  const popupBox = popup.getBoundingClientRect();
  const mapBox = container.getBoundingClientRect();
  const pad = 16;
  let dx = 0;
  let dy = 0;
  if (popupBox.top < mapBox.top + pad) dy = popupBox.top - (mapBox.top + pad);
  else if (popupBox.bottom > mapBox.bottom - pad) dy = popupBox.bottom - (mapBox.bottom - pad);
  if (popupBox.left < mapBox.left + pad) dx = popupBox.left - (mapBox.left + pad);
  else if (popupBox.right > mapBox.right - pad) dx = popupBox.right - (mapBox.right - pad);
  const obstacles = [
    container.querySelector('.maplibregl-ctrl-attrib'),
    container.querySelector('.maplibregl-ctrl-top-right'),
  ].filter((node): node is Element => node instanceof HTMLElement);
  for (const obstacle of obstacles) {
    const box = obstacle.getBoundingClientRect();
    const left = popupBox.left - dx;
    const right = popupBox.right - dx;
    const top = popupBox.top - dy;
    const bottom = popupBox.bottom - dy;
    if (left >= box.right || right <= box.left || top >= box.bottom || bottom <= box.top) continue;
    const up = bottom - box.top;
    if (top - up >= Math.min(mapBox.top + pad, top)) {
      dy += up;
    } else if (right + (box.right - left) <= Math.max(mapBox.right - pad, right)) {
      dx -= box.right - left;
    } else if (left - (right - box.left) >= Math.min(mapBox.left + pad, left)) {
      dx += right - box.left;
    } else if (bottom + (box.bottom - top) <= mapBox.bottom - pad) {
      dy -= box.bottom - top;
    }
  }
  if (dx !== 0 || dy !== 0) {
    map.panBy([dx, dy], {
      duration: typeof map.loaded === 'function' && map.loaded() === false ? 0 : duration,
    });
  }
}

function mapRect(map: MapHandle): DOMRect | null {
  const node =
    typeof map.getContainer === 'function'
      ? map.getContainer()
      : document.getElementById('shop-places-map');
  if (!(node instanceof HTMLElement)) return null;
  return node.getBoundingClientRect();
}

function clusterBox(map: MapHandle): DOMRect | null {
  if (typeof map.project !== 'function' || typeof map.getZoom !== 'function') return null;
  const rect = mapRect(map);
  if (rect === null) return null;
  if (rect.width === 0 && rect.height === 0) return null;
  return rect;
}

const PIN_BOX = 24;
const markerSizes = new WeakMap<HTMLElement, { width: number; height: number }>();

function liveOr(live: number, saved: number | undefined): number {
  if (live > 0) return live;
  if (saved !== undefined) return saved;
  return PIN_BOX;
}

function markerSize(element: HTMLElement): { width: number; height: number } {
  const saved = markerSizes.get(element);
  const width = liveOr(element.offsetWidth, saved === undefined ? undefined : saved.width);
  const height = liveOr(element.offsetHeight, saved === undefined ? undefined : saved.height);
  if (element.offsetWidth > 0) markerSizes.set(element, { width, height });
  return { width, height };
}

function axisMisses(start: number, size: number, limit: number): boolean {
  if (start + size <= 0) return true;
  if (start >= limit) return true;
  return false;
}

function markOffscreen(
  map: MapHandle,
  rect: DOMRect,
  element: HTMLElement,
  position: LngLat,
): void {
  const point = projectPoint(map, position);
  if (point === null) {
    element.classList.remove('is-offscreen');
    return;
  }
  const size = markerSize(element);
  const left = point.x - size.width / 2;
  const top = point.y - size.height / 2;
  const outside =
    axisMisses(left, size.width, rect.width) || axisMisses(top, size.height, rect.height);
  element.classList.toggle('is-offscreen', outside);
}

function projectPoint(map: MapHandle, position: LngLat): { x: number; y: number } | null {
  /* v8 ignore next -- clusterBox already required project */
  if (typeof map.project !== 'function') return null;
  try {
    const point = map.project(position);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    return point;
  } catch {
    return null;
  }
}

function groupCentroid(group: readonly PinRecord[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const pin of group) {
    x += pin.position[0];
    y += pin.position[1];
  }
  return { x: x / group.length, y: y / group.length };
}

function screenCentroid(
  group: readonly PinRecord[],
  points: ReadonlyMap<PinRecord, { x: number; y: number }>,
): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const pin of group) {
    const point = points.get(pin);
    /* v8 ignore next -- clusterGroups only passes pins that are already in the point map */
    if (point === undefined) continue;
    x += point.x;
    y += point.y;
  }
  return { x: x / group.length, y: y / group.length };
}

function clusterGroups(
  pins: readonly PinRecord[],
  points: ReadonlyMap<PinRecord, { x: number; y: number }>,
): PinRecord[][] {
  type Node = {
    pin: PinRecord;
    index: number;
    point: { x: number; y: number };
    parent: Node | null;
  };
  const cells = new Map<string, Node[]>();
  const nodes: Node[] = [];
  function root(node: Node): Node {
    if (node.parent !== null) node.parent = root(node.parent);
    return node.parent ?? node;
  }
  pins.forEach((pin, index) => {
    const point = points.get(pin);
    /* v8 ignore next -- callers pass only pins present in the point map */
    if (point === undefined) return;
    const node: Node = { pin, index, point, parent: null };
    nodes.push(node);
    const x = Math.floor(point.x / CLUSTER_PX);
    const y = Math.floor(point.y / CLUSTER_PX);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const other of cells.get(`${x + dx},${y + dy}`) ?? []) {
          if (Math.hypot(point.x - other.point.x, point.y - other.point.y) >= CLUSTER_PX) continue;
          const a = root(node);
          const b = root(other);
          if (a !== b) {
            if (a.index < b.index) b.parent = a;
            else a.parent = b;
          }
        }
      }
    }
    const key = `${x},${y}`;
    const cell = cells.get(key) ?? [];
    cell.push(node);
    cells.set(key, cell);
  });
  const groups = new Map<Node, PinRecord[]>();
  for (const node of nodes) {
    const key = root(node);
    const group = groups.get(key) ?? [];
    group.push(node.pin);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function clusterPosition(map: MapHandle, group: readonly PinRecord[]): LngLat {
  const average = groupCentroid(group);
  if (typeof map.unproject === 'function') {
    const points = new Map<PinRecord, { x: number; y: number }>();
    for (const pin of group) {
      const point = projectPoint(map, pin.position);
      if (point !== null) points.set(pin, point);
    }
    const screen = screenCentroid(group, points);
    try {
      const lngLat = map.unproject([Math.round(screen.x), Math.round(screen.y)]);
      if (Number.isFinite(lngLat.lng) && Number.isFinite(lngLat.lat))
        return [lngLat.lng, lngLat.lat];
    } catch {
      return [average.x, average.y];
    }
  }
  return [average.x, average.y];
}

function csvField(value: string): string {
  let safe = value;
  if (/^[=+\-@\t\r]/.test(safe)) safe = `'${safe}`;
  if (/[,"\r\n]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

function isAbortError(error: unknown): boolean {
  return isRecord(error) && error['name'] === 'AbortError';
}

/**
 * Renders the homepage shop directory: country filter, map, and table.
 *
 * The shops come from the public 21.gifts list (`fetchPublicShops`). Every
 * shop is paid in Bitcoin over Lightning, so there is no blockchain, asset,
 * or activity filter. The country filter is shown only when the shops are in
 * two countries or more; the Country column is shown whenever the shops'
 * country codes differ, including a shop without a code.
 * Popup shop links open client-side on plain primary clicks.
 * Closing a popup with focus inside returns focus to the pin's current cluster or pin.
 * A focused pin or cluster leaving the visible map transfers focus to the map canvas.
 * Below sm, the table puts the country below the name instead of in a column.
 *
 * @param props - Localized copy and the page locale.
 * @returns The shop section.
 */
export function HomeShops({ copy, locale }: { copy: HomeShopsCopy; locale: Locale }): ReactElement {
  const [popupPortals, setPopupPortals] = useState<PopupPortal[]>([]);
  const [country, setCountry] = useState('');
  const [view, setView] = useState<ShopView>('map');
  const [attempt, setAttempt] = useState(0);
  const [shops, setShops] = useState<PublicShop[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [sortColumn, setSortColumn] = useState<SortColumn>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const headingId = useId();
  const sessionRef = useRef<MapSession | null>(null);
  const markersRef = useRef<MarkerHandle[]>([]);
  const clusterMarkersRef = useRef(new Map<string, ClusterMarker>());
  const clusterPinsRef = useRef(new Map<Element | null, PinRecord>());
  const pinClustersRef = useRef(new Map<HTMLElement, HTMLButtonElement>());
  const pinsRef = useRef<PinRecord[]>([]);
  const clusterFrame = useRef(0);
  const clusterFocus = useRef<{ pin: PinRecord; button: HTMLElement } | null>(null);
  const popupFrame = useRef(0);
  const sizeObserverRef = useRef<ResizeObserver | null>(null);
  const awaitingRef = useRef(false);
  const rowsRef = useRef<ShopRow[]>([]);
  const failedRef = useRef(false);
  const viewRef = useRef<ShopView>('map');
  const startedOnMap = useRef(true);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  // From the provider: importing the catalogs here would send every language to the browser.
  const { t } = useTranslations();
  const translateRef = useRef(t);
  translateRef.current = t;
  const closeLabelRef = useRef(copy.closePopup);
  closeLabelRef.current = copy.closePopup;
  const loaded = shops !== null;
  const countries = shops === null ? [] : countryValues(shops, locale);
  const countryActive = keptValue(country, countries);
  const built = shops === null ? [] : buildRows(shops, countryActive);
  const rows = sortShopRows(built, sortColumn, sortDir, locale);
  const allRows = shops === null ? [] : buildRows(shops, '');
  const showCountry = differs(allRows, (row) => row.country);
  rowsRef.current = rows;
  failedRef.current = loadFailed || scriptFailed;
  viewRef.current = view;
  awaitingRef.current = !loaded;
  const showError = loadFailed || scriptFailed;
  const showEmpty = !showError && loaded && rows.length === 0;
  const rowsKey = `${loadFailed ? 1 : 0}${scriptFailed ? 1 : 0}${loaded ? 1 : 0}:${JSON.stringify(built)}`;

  const clearClusters = useCallback((): void => {
    for (const cluster of clusterMarkersRef.current.values()) cluster.marker.remove();
    clusterMarkersRef.current.clear();
    clusterPinsRef.current.clear();
    pinClustersRef.current.clear();
    for (const pin of pinsRef.current) pin.element.classList.remove('is-clustered');
  }, []);

  const paintClusters = useCallback(
    (focusPin?: PinRecord): void => {
      const session = sessionRef.current;
      const focusedElement = document.activeElement;
      const activePin =
        focusPin ??
        clusterPinsRef.current.get(focusedElement) ??
        pinsRef.current.find((pin): boolean => pin.element === focusedElement);
      if (session === null || awaitingRef.current || failedRef.current) {
        clearClusters();
        return;
      }
      const rect = clusterBox(session.map);
      if (rect === null) {
        clearClusters();
        return;
      }
      const readZoom = session.map.getZoom;
      /* v8 ignore next -- clusterBox already required getZoom */
      if (readZoom === undefined) return;
      const zoom = readZoom.call(session.map);
      const clusters: { element: HTMLElement; position: LngLat }[] = [];
      const previous = clusterMarkersRef.current;
      const next = new Map<string, ClusterMarker>();
      const pinIndexes = new Map(pinsRef.current.map((pin, index) => [pin, index]));
      clusterPinsRef.current.clear();
      pinClustersRef.current.clear();
      for (const pin of pinsRef.current) pin.element.classList.remove('is-clustered');
      let focusTarget: HTMLElement | undefined;
      if (typeof zoom === 'number' && zoom < CLUSTER_ZOOM) {
        const points = new Map<PinRecord, { x: number; y: number }>();
        for (const pin of pinsRef.current) {
          const point = projectPoint(session.map, pin.position);
          if (point !== null) points.set(pin, point);
        }
        const groups = clusterGroups(
          pinsRef.current.filter((pin) => points.has(pin)),
          points,
        );
        for (const group of groups) {
          const firstPin = group[0];
          if (group.length < 2 || firstPin === undefined) continue;
          for (const pin of group) pin.element.classList.add('is-clustered');
          const key = group.map((pin) => pinIndexes.get(pin)).join(',');
          const targetPin =
            activePin !== undefined && group.includes(activePin) ? activePin : firstPin;
          let cluster = previous.get(key);
          const isNew = cluster === undefined;
          if (cluster === undefined) {
            const button = document.createElement('button');
            button.type = 'button';
            const shell = document.createElement('div');
            shell.className = 'shop-cluster-marker';
            shell.appendChild(button);
            const marker = new session.lib.Marker({ element: shell });
            const record: ClusterMarker = {
              marker,
              shell,
              button,
              group,
              targetPin,
              position: firstPin.position,
            };
            cluster = record;
            button.addEventListener('click', (event: MouseEvent) => {
              clusterFocus.current = event.detail === 0 ? { pin: record.targetPin, button } : null;
              userMovedMaps.add(session.map);
              const bounds = new session.lib.LngLatBounds();
              for (const pin of record.group) bounds.extend(pin.position);
              const currentZoom = readZoom.call(session.map);
              const camera =
                typeof session.map.cameraForBounds === 'function'
                  ? session.map.cameraForBounds(bounds, {
                      padding: FRAME_PADDING,
                      maxZoom: CLUSTER_MAX_ZOOM,
                    })
                  : undefined;
              if (typeof camera?.zoom === 'number' && camera.zoom >= currentZoom + 1) {
                session.map.fitBounds(bounds, {
                  padding: FRAME_PADDING,
                  maxZoom: CLUSTER_MAX_ZOOM,
                  ...clusterMotion(session.map),
                });
              } else {
                session.map.easeTo({
                  center: record.position,
                  zoom: Math.min(currentZoom + 2, CLUSTER_MAX_ZOOM),
                  ...clusterMotion(session.map),
                });
              }
            });
          }
          cluster.group = group;
          cluster.targetPin = targetPin;
          const { button, shell, marker } = cluster;
          button.className = 'shop-cluster';
          // The indexes of the member pins name the cluster; markers are reused by it.
          button.dataset['cluster'] = key;
          button.textContent = String(group.length);
          button.setAttribute(
            'aria-label',
            translateRef.current('homeShops.clusterCount', { count: group.length }),
          );
          if (targetPin === activePin) focusTarget = button;
          clusterPinsRef.current.set(button, targetPin);
          for (const pin of group) pinClustersRef.current.set(pin.element, button);
          let position = clusterPosition(session.map, group);
          const center = projectPoint(session.map, position);
          if (
            center !== null &&
            (center.x < 0 || center.x >= rect.width || center.y < 0 || center.y >= rect.height)
          ) {
            const visible = group.filter((pin) => {
              const point = points.get(pin);
              /* v8 ignore next -- clusterGroups only passes pins in the point map */
              if (point === undefined) return false;
              const size = markerSize(pin.element);
              return (
                !axisMisses(point.x - size.width / 2, size.width, rect.width) &&
                !axisMisses(point.y - size.height / 2, size.height, rect.height)
              );
            });
            if (visible.length > 0) position = clusterPosition(session.map, visible);
          }
          cluster.position = position;
          marker.setLngLat(position);
          if (isNew) marker.addTo(session.map);
          next.set(key, cluster);
          clusters.push({ element: shell, position });
        }
      }
      for (const [key, cluster] of previous) {
        if (!next.has(key)) cluster.marker.remove();
      }
      clusterMarkersRef.current = next;
      for (const pin of pinsRef.current) {
        markOffscreen(session.map, rect, pin.element, pin.position);
      }
      for (const cluster of clusters) {
        markOffscreen(session.map, rect, cluster.element, cluster.position);
      }
      if (activePin !== undefined && activePin.element.isConnected) {
        const target = focusTarget ?? activePin.element;
        const canvas =
          target.closest('.is-offscreen') !== null ? session.map.getCanvas?.() : undefined;
        const destination = canvas instanceof HTMLElement ? canvas : target;
        if (document.activeElement !== destination) destination.focus({ preventScroll: true });
      }
    },
    [clearClusters],
  );

  const scheduleClusters = useCallback((): void => {
    const session = sessionRef.current;
    if (session === null || typeof session.map.project !== 'function') return;
    if (clusterFrame.current !== 0) return;
    clusterFrame.current = requestAnimationFrame(() => {
      clusterFrame.current = 0;
      paintClusters();
    });
  }, [paintClusters]);

  const paintMarkers = useCallback((): void => {
    const session = sessionRef.current;
    if (session === null) return;
    cancelAnimationFrame(popupFrame.current);
    popupFrame.current = 0;
    const portals: PopupPortal[] = [];
    clearClusters();
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];
    pinsRef.current = [];
    if (awaitingRef.current) {
      setPopupPortals(portals);
      return;
    }
    const positions = markerPositions(rowsRef.current, failedRef.current);
    if (!failedRef.current) {
      for (const row of rowsRef.current) {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'shop-place-marker';
        element.setAttribute('aria-label', row.name);
        const popup = new session.lib.Popup({
          offset: 16,
          closeButton: false,
          focusAfterOpen: false,
          className: 'shop-popup',
        });
        const removePopup = popup.remove.bind(popup);
        popup.remove = (): void => {
          const restoreFocus = content.contains(document.activeElement);
          removePopup();
          if (restoreFocus && element.isConnected) {
            (pinClustersRef.current.get(element) ?? element).focus();
          }
        };
        const { content, host, title } = popupContent(row);
        portals.push({
          host,
          title,
          row,
          closeLabel: closeLabelRef.current,
          onClose: () => {
            popup.remove();
          },
        });
        element.addEventListener('keydown', (event: KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          element.dataset['keyboardOpen'] = '1';
          element.click();
        });
        popup.on('open', () => {
          userMovedMaps.add(session.map);
          if (element.dataset['keyboardOpen'] === '1') {
            delete element.dataset['keyboardOpen'];
            const close = content.querySelector('.shop-popup-close');
            if (close instanceof HTMLButtonElement) close.focus();
          }
          if (popupFrame.current !== 0) cancelAnimationFrame(popupFrame.current);
          popupFrame.current = requestAnimationFrame(() => {
            popupFrame.current = 0;
            fitPopup(session.map);
          });
        });
        popup.on('close', () => {
          delete element.dataset['keyboardOpen'];
          if (popupFrame.current !== 0) cancelAnimationFrame(popupFrame.current);
          popupFrame.current = 0;
        });
        const marker = new session.lib.Marker({ element });
        marker.setLngLat(row.position);
        marker.setPopup(popup.setDOMContent(content));
        marker.addTo(session.map);
        markersRef.current.push(marker);
        pinsRef.current.push({ element, row, position: row.position });
      }
    }
    setPopupPortals(portals);
    if (viewRef.current === 'map') frameMap(session.map, session.lib, positions);
    scheduleClusters();
  }, [clearClusters, scheduleClusters]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadShops(): Promise<void> {
      try {
        setLoadFailed(false);
        const next = await fetchPublicShops(controller.signal);
        if (!active) return;
        setShops(next);
      } catch {
        // Only this effect's cleanup aborts the request, and it sets active false first.
        if (!active) return;
        setShops(null);
        setLoadFailed(true);
      }
    }

    void loadShops();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  useEffect(() => {
    paintMarkers();
  }, [paintMarkers, rowsKey]);

  useEffect(() => {
    const session = sessionRef.current;
    const showAgain = view === 'map' && !startedOnMap.current;
    if (showAgain && session !== null) {
      session.map.resize();
      if (!awaitingRef.current) {
        frameMap(session.map, session.lib, markerPositions(rowsRef.current, failedRef.current));
        scheduleClusters();
      }
    }
    startedOnMap.current = view === 'map';
  }, [scheduleClusters, view]);

  useEffect(() => {
    let cancelled = false;
    const styleController = new AbortController();

    async function openMap(lib: MapLibreNamespace, container: HTMLElement): Promise<void> {
      const style = await loadMapStyle(localeRef.current, styleController.signal);
      if (cancelled || style === null) return;
      try {
        const map = new lib.Map({
          container,
          style,
          center: HOME_CENTER,
          zoom: HOME_ZOOM,
          renderWorldCopies: false,
          // MapLibre otherwise resizes on its own and can keep a frame that
          // was measured while the box was still empty.
          trackResize: false,
          attributionControl: {
            compact: true,
            customAttribution: '<a href="https://maplibre.org/" target="_blank">MapLibre</a>',
          },
          locale: {
            'NavigationControl.ZoomIn': copy.zoomIn,
            'NavigationControl.ZoomOut': copy.zoomOut,
            'NavigationControl.ResetBearing': copy.resetBearing,
            'AttributionControl.ToggleAttribution': copy.toggleAttribution,
            'AttributionControl.MapFeedback': copy.mapFeedback,
            'Popup.Close': copy.closePopup,
            'Map.Title': copy.mapTitle,
          },
        });
        map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
        const onMove = (): void => {
          scheduleClusters();
        };
        const onMoveStart = (event: { originalEvent?: Event }): void => {
          if (event.originalEvent !== undefined) userMovedMaps.add(map);
        };
        const onMoveEnd = (): void => {
          const pending = clusterFocus.current;
          if (pending === null) return;
          clusterFocus.current = null;
          if (document.activeElement !== pending.button) return;
          if (clusterFrame.current !== 0) cancelAnimationFrame(clusterFrame.current);
          clusterFrame.current = 0;
          paintClusters(pending.pin);
        };
        if (typeof map.on === 'function') {
          map.on('move', onMove);
          map.on('zoom', onMove);
          for (const event of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) {
            map.on(event, onMoveStart);
          }
          map.on('moveend', onMoveEnd);
        }
        if (typeof map.once === 'function') map.once('load', () => revealAttribution(map));
        else revealAttribution(map);
        sessionRef.current = { map, lib, onMove, onMoveStart, onMoveEnd };
        paintMarkers();
        if (typeof ResizeObserver === 'function' && typeof map.getContainer === 'function') {
          const container = map.getContainer();
          if (container instanceof HTMLElement) {
            const observer = new ResizeObserver(() => {
              // Places are still in flight. Framing the empty map here would
              // make the real shops fly in afterwards, and a capture can land
              // in the middle of that flight.
              if (awaitingRef.current) return;
              const box = mapBox(map);
              if (box === null || box === undefined) return;
              const key = `${box.width}x${box.height}`;
              if (framedSizes.get(map) === key) return;
              // The user placed this view, so size the canvas and do not fit again.
              if (userMovedMaps.has(map)) {
                map.resize();
                framedSizes.set(map, key);
                return;
              }
              frameMap(map, lib, markerPositions(rowsRef.current, failedRef.current), true);
            });
            observer.observe(container);
            sizeObserverRef.current = observer;
          }
        }
      } catch {
        setScriptFailed(true);
        setView('table');
      }
    }

    function onLoad(script: Element): void {
      const lib = window.maplibregl;
      if (lib === undefined) {
        script.remove();
        if (cancelled) return;
        setScriptFailed(true);
        setView('table');
        return;
      }
      if (cancelled) return;
      const container = document.getElementById('shop-places-map');
      if (!(container instanceof HTMLElement)) {
        setScriptFailed(true);
        setView('table');
        return;
      }
      if (sessionRef.current !== null) return;
      void openMap(lib, container);
    }

    function onError(script: Element): void {
      script.remove();
      if (cancelled) return;
      setScriptFailed(true);
      setView('table');
    }

    function listen(script: Element): void {
      script.addEventListener('load', () => {
        onLoad(script);
      });
      script.addEventListener('error', () => {
        onError(script);
      });
    }

    function appendScript(): void {
      const script = document.createElement('script');
      script.src = MAP_SCRIPT_URL;
      script.async = true;
      script.setAttribute('data-shops-map', 'loading');
      const nonce = pageScriptNonce();
      if (nonce !== '') {
        script.nonce = nonce;
      }
      listen(script);
      document.head.appendChild(script);
    }

    if (findByUrl('link', MAP_STYLE_URL) === null) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = MAP_STYLE_URL;
      document.head.appendChild(link);
    }
    const existing = findByUrl('script', MAP_SCRIPT_URL);
    if (window.maplibregl !== undefined && existing !== null) {
      onLoad(existing);
    } else if (existing === null) {
      appendScript();
    } else if (existing.getAttribute('data-shops-map') === 'loading') {
      listen(existing);
    } else {
      setScriptFailed(true);
      setView('table');
    }

    return () => {
      cancelled = true;
      styleController.abort();
      if (clusterFrame.current !== 0) cancelAnimationFrame(clusterFrame.current);
      clusterFrame.current = 0;
      if (popupFrame.current !== 0) cancelAnimationFrame(popupFrame.current);
      popupFrame.current = 0;
      sizeObserverRef.current?.disconnect();
      sizeObserverRef.current = null;
      const session = sessionRef.current;
      if (session !== null) {
        if (typeof session.map.off === 'function') {
          session.map.off('move', session.onMove);
          session.map.off('zoom', session.onMove);
          for (const event of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) {
            session.map.off(event, session.onMoveStart);
          }
          session.map.off('moveend', session.onMoveEnd);
        }
        clusterFocus.current = null;
        session.map.remove();
      }
      sessionRef.current = null;
      setPopupPortals([]);
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
      clearClusters();
      pinsRef.current = [];
    };
  }, [
    copy.zoomIn,
    copy.zoomOut,
    copy.resetBearing,
    copy.toggleAttribution,
    copy.mapFeedback,
    copy.closePopup,
    copy.mapTitle,
    clearClusters,
    locale,
    paintClusters,
    paintMarkers,
    scheduleClusters,
  ]);

  function retryLoad(): void {
    setAttempt((current) => current + 1);
  }

  function downloadCsv(): void {
    if (rows.length === 0) return;
    const header = [copy.colName, copy.colLocation, copy.colCountry, copy.colUrl];
    const lines = [
      header,
      ...rows.map((row) => [
        row.name,
        row.location,
        countryDisplayName(row.country, locale),
        `${window.location.origin}${row.href}`,
      ]),
    ];
    const csv = `\uFEFF${lines.map((line) => line.map(csvField).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'stores.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function chooseSort(column: SortColumn): void {
    if (sortColumn === column) {
      setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortColumn(column);
    setSortDir('asc');
  }

  const tableColumns: { key: SortColumn; label: string }[] = [
    { key: 'name', label: copy.colName },
    { key: 'location', label: copy.colLocation },
  ];
  if (showCountry) tableColumns.push({ key: 'country', label: copy.colCountry });

  return (
    <section
      id="shops"
      aria-labelledby={headingId}
      className="scroll-mt-20 border-b border-ink/10 bg-paper px-5 py-16 text-ink scheme-light [--color-app-border:#e5e5e5] [--color-app-border-strong:#d4d4d4] [--color-app-btn:#171717] [--color-app-btn-fg:#ffffff] [--color-app-btn-hover:#404040] [--color-app-card:#ffffff] [--color-app-card-muted:#fafafa] [--color-app-danger:#b91c1c] [--color-app-fg:#171717] [--color-app-focus:#171717] [--color-app-hover:#fafafa] [--color-app-muted:#525252] sm:py-20"
    >
      {popupPortals.map(({ host, title, row, closeLabel, onClose }) => (
        <Fragment key={row.key}>
          {createPortal(
            <IconButton
              aria-label={closeLabel}
              variant="ghost"
              size="md"
              className="shop-popup-close border border-ink/12 bg-paper"
              onClick={(event) => {
                event.stopPropagation();
                onClose();
              }}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </IconButton>,
            host,
          )}
          {createPortal(
            <Link href={row.href} className="shop-popup-name">
              {row.name}
              <ArrowRight aria-hidden="true" className="shop-popup-arrow" />
            </Link>,
            title,
          )}
        </Fragment>
      ))}
      <div className="mx-auto max-w-[1100px]">
        <h2
          id={headingId}
          className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl"
        >
          {copy.lead}
        </h2>
        <div className="mt-8 rounded-2xl border border-ink/10 bg-home-card">
          <div className="grid grid-cols-2 items-center gap-2 p-3 sm:flex sm:flex-wrap">
            {countries.length > 0 ? (
              <div className="order-2 min-w-0 sm:order-none">
                <FilterMenu
                  label={copy.country}
                  value={countryActive}
                  allLabel={copy.all}
                  options={countryChoices(countries, copy.all, locale)}
                  onChange={setCountry}
                />
              </div>
            ) : null}
            <div className="order-1 col-span-2 flex items-center gap-2 sm:contents">
              <SegmentedControl
                tone="neutral"
                ariaLabel={copy.view}
                value={view}
                onChange={setView}
                className="min-w-0 flex-1 sm:order-last sm:ml-auto sm:w-auto sm:flex-none"
                options={[
                  { value: 'map', label: copy.map },
                  { value: 'table', label: copy.table },
                ]}
              />
            </div>
          </div>
          {showError ? (
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <p role="alert" className="text-center text-sm text-app-danger">
                {copy.error}
              </p>
              <Button type="button" onClick={retryLoad}>
                {copy.retry}
              </Button>
            </div>
          ) : null}
          {showEmpty ? <p className="px-4 py-3 text-sm text-ink/60">{copy.empty}</p> : null}
          <div className="relative overflow-hidden rounded-b-2xl">
            <div
              id="shop-places-map"
              hidden={view !== 'map'}
              className="h-[26rem] w-full sm:h-[30rem]"
            />
          </div>
          <div hidden={view !== 'table'} className="w-full min-w-0 max-w-full rounded-b-2xl">
            <table className="w-full table-fixed">
              <thead>
                <tr className="bg-home-card text-xs font-semibold text-ink/60">
                  {tableColumns.map((column) => {
                    const active = sortColumn === column.key;
                    const ariaSort = active
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none';
                    return (
                      <th
                        key={column.key}
                        aria-sort={ariaSort}
                        className={`p-0 text-left align-top ${column.key === 'country' ? 'hidden sm:table-cell' : ''}`}
                      >
                        <button
                          type="button"
                          className="inline-flex min-h-11 w-full items-center gap-1 px-2 py-3 text-left font-semibold sm:px-4"
                          onClick={() => {
                            chooseSort(column.key);
                          }}
                        >
                          <span className="min-w-0 whitespace-nowrap">{column.label}</span>
                          <span
                            aria-hidden="true"
                            className={`inline-block h-0 w-0 shrink-0 border-x-4 border-b-[5px] border-x-transparent border-b-current ${
                              active && sortDir === 'desc' ? 'rotate-180' : ''
                            } ${active ? '' : 'opacity-30'}`}
                          />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className="border-t border-ink/10 bg-paper text-sm">
                    {tableColumns.map((column) => (
                      <td
                        key={column.key}
                        className={`min-w-0 break-words px-2 py-3 align-top sm:px-4 ${column.key === 'country' ? 'hidden sm:table-cell' : ''}`}
                      >
                        {column.key === 'name' ? (
                          <>
                            <span>
                              <Link
                                href={row.href}
                                className="font-medium underline underline-offset-2"
                              >
                                {row.name}
                              </Link>
                            </span>
                            {showCountry ? (
                              <span className="block text-xs text-ink/60 sm:hidden">
                                {countryDisplayName(row.country, locale)}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          sortText(row, column.key, locale)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end px-4 py-3">
              <Button type="button" variant="secondary" onClick={downloadCsv}>
                {copy.csv}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
