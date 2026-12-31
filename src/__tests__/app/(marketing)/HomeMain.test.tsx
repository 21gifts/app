import { act, cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeMain } from '@/app/(marketing)/HomeMain';

const page = (
  <HomeMain>
    <section>first</section>
    <section id="second">second</section>
  </HomeMain>
);

let frames = new Map<number, FrameRequestCallback>();
let lastFrame = 0;

/** Runs the callbacks that wait for the next frame. */
function nextFrame(): void {
  const due = [...frames.values()];
  frames = new Map();
  act(() => due.forEach((callback) => callback(0)));
}

/**
 * The document of a page load: the markup of the server, then the start of the app on it.
 *
 * @returns The rendered page and its `<main>`.
 */
function loadPage(): { main: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  container.innerHTML = renderToString(page);
  document.body.append(container);
  const { unmount } = render(page, { container, hydrate: true });
  return { main: container.querySelector('main') as HTMLElement, unmount };
}

beforeEach(() => {
  frames = new Map();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback): number => {
    lastFrame += 1;
    frames.set(lastFrame, callback);
    return lastFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    frames.delete(id);
  });
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.location.hash = '';
  vi.unstubAllGlobals();
});

describe('HomeMain', () => {
  it('sends a page whose later sections have no layout yet, unless one of them is the target', () => {
    const html = renderToString(page);
    expect(html).toContain('section~section]:[content-visibility:auto]');
    expect(html).toContain(':not(:has(:target))');
    expect(html).toContain('second');
  });

  it('lays out the whole page once the first frame is out', () => {
    const { main } = loadPage();
    expect(main.className).toContain('[content-visibility:auto]');
    nextFrame();
    expect(main.className).toContain('[content-visibility:auto]');
    nextFrame();
    expect(main.className).toBe('');
    expect(main.querySelectorAll('section')).toHaveLength(2);
  });

  it('lays out the whole page at once after a client-side navigation', () => {
    const { container } = render(page);
    expect(container.querySelector('main')?.className).toBe('');
    expect(frames.size).toBe(0);
  });

  it('scrolls the section of the address into view once the app has started', () => {
    window.location.hash = '#second';
    const { main } = loadPage();
    const second = main.querySelector('#second') as HTMLElement;
    second.scrollIntoView = vi.fn();
    expect(second.scrollIntoView).not.toHaveBeenCalled();
    nextFrame();
    nextFrame();
    expect(second.scrollIntoView).toHaveBeenCalledOnce();
    expect(second.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('waits for no frame after the page is gone', () => {
    const { unmount } = loadPage();
    nextFrame();
    expect(frames.size).toBe(1);
    unmount();
    expect(frames.size).toBe(0);
  });
});
