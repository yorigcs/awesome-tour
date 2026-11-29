import { afterEach, describe, expect, it, vi } from 'vitest';
import { getVisibleArea, scrollTargetsIntoView } from '../src';

function box(top: number, height = 40, left = 20, width = 100) {
  return () =>
    ({
      x: left,
      y: top,
      top,
      left,
      width,
      height,
      right: left + width,
      bottom: top + height,
    }) as DOMRect;
}

function target(top: number, height = 40, parent: Element = document.body) {
  const el = document.createElement('div');
  parent.append(el);
  el.getBoundingClientRect = box(top, height);
  el.scrollIntoView = vi.fn();
  return el;
}

/** A panel that scrolls its content below a 64px fixed header, as in most app shells. */
function panel() {
  const el = document.createElement('main');
  el.style.overflowY = 'auto';
  document.body.append(el);
  el.getBoundingClientRect = box(64, window.innerHeight - 64, 0, window.innerWidth);
  Object.defineProperty(el, 'clientHeight', { value: window.innerHeight - 64 });
  Object.defineProperty(el, 'clientWidth', { value: window.innerWidth });
  Object.defineProperty(el, 'scrollHeight', { value: 4000 });
  el.scrollBy = vi.fn() as unknown as typeof el.scrollBy;
  return el;
}

describe('scrollTargetsIntoView', () => {
  afterEach(() => {
    document.documentElement.style.scrollPaddingTop = '';
    document.body.replaceChildren();
  });

  it('leaves a fully visible target alone', async () => {
    const el = target(40);
    await scrollTargetsIntoView([el], {}, 0);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls a target hidden under the page scroll-padding (e.g. a sticky header)', async () => {
    document.documentElement.style.scrollPaddingTop = '80px';
    const el = target(40);
    await scrollTargetsIntoView([el], {}, 0);
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('sees a scrolling panel under a fixed header as the visible area', () => {
    const main = panel();
    const el = target(100, 40, main);
    expect(getVisibleArea(el).y).toBe(64);
    expect(getVisibleArea(el).height).toBe(window.innerHeight - 64);
  });

  it('scrolls a target that is cut by the top of its scrolling panel', async () => {
    const main = panel();
    const el = target(40, 40, main);
    await scrollTargetsIntoView([el], {}, 0);
    expect(el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }));
    // Still under the header after scrollIntoView: the panel is nudged, not the window.
    expect(main.scrollBy).toHaveBeenCalledWith({ top: -32, behavior: 'auto' });
  });

  it('aligns a target taller than the visible area by its top', async () => {
    const el = target(-200, window.innerHeight + 400);
    await scrollTargetsIntoView([el], {}, 0);
    expect(el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
  });

  it('keeps an explicit block option', async () => {
    const el = target(-200, 40);
    await scrollTargetsIntoView([el], { block: 'end' }, 0);
    expect(el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'end' }));
  });
});

describe('advancing while the target scrolls into view', () => {
  afterEach(() => document.body.replaceChildren());

  it('counts a click on the target before the scroll has settled', async () => {
    const { createTour } = await import('../src');
    const el = document.createElement('button');
    el.id = 'far';
    document.body.append(el);
    el.getBoundingClientRect = box(window.innerHeight + 400);
    el.scrollIntoView = vi.fn();
    const tour = createTour({
      id: `scrolling-${Math.random()}`,
      steps: [{ id: 'far', target: '#far', advanceOn: { event: 'click' } }, { id: 'next' }],
    });
    tour.on('stepChange', ({ to }) => {
      if (to === 'far') queueMicrotask(() => el.click());
    });
    await tour.start();
    await vi.waitFor(() => expect(tour.getState().stepId).toBe('next'));
  });
});

describe('mergeRects', () => {
  const r = (x: number, y: number, width: number, height: number) => ({
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
  });

  it('joins a dialog into the full-screen backdrop it sits on', async () => {
    const { mergeRects } = await import('../src');
    const merged = mergeRects([r(0, 0, 1440, 900), r(400, 300, 600, 300)]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ x: 0, y: 0, width: 1440, height: 900 });
  });

  it('keeps holes that are apart, and drops empty ones', async () => {
    const { mergeRects } = await import('../src');
    expect(mergeRects([r(0, 0, 10, 10), r(50, 50, 10, 10), r(5, 5, 0, 0)])).toHaveLength(2);
  });

  it('chains overlaps into one box', async () => {
    const { mergeRects } = await import('../src');
    const merged = mergeRects([r(0, 0, 10, 10), r(30, 0, 10, 10), r(8, 0, 25, 10)]);
    expect(merged).toEqual([expect.objectContaining({ x: 0, width: 40 })]);
  });
});
