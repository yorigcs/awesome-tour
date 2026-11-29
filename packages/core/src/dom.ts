import type { RectLike, ScrollOffset, TourTargetNode, VirtualElement } from './types';

export const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

export function isElement(value: unknown): value is Element {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Node).nodeType === 1 &&
    typeof (value as Element).getBoundingClientRect === 'function'
  );
}

export function isVirtualElement(value: unknown): value is VirtualElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    !isElement(value) &&
    typeof (value as VirtualElement).getBoundingClientRect === 'function'
  );
}

export function toRect(x: number, y: number, width: number, height: number): RectLike {
  return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height };
}

export function getRect(node: TourTargetNode): RectLike {
  const r = node.getBoundingClientRect();
  return toRect(r.left, r.top, r.width, r.height);
}

/** Bounding box of several rects. */
export function unionRects(rects: readonly RectLike[]): RectLike | null {
  if (rects.length === 0) return null;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const r of rects) {
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return toRect(left, top, right - left, bottom - top);
}

export function getTargetsRect(targets: readonly TourTargetNode[]): RectLike | null {
  return unionRects(targets.map(getRect));
}

/**
 * Joins rects that overlap or touch into their bounding boxes, until none overlap. Cutouts drawn
 * with the even-odd rule refill where two holes cross (a dialog over its full-screen backdrop).
 */
export function mergeRects(rects: readonly RectLike[]): RectLike[] {
  const out = rects.filter((r) => r.width > 0 && r.height > 0).map((r) => ({ ...r }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!;
        const b = out[j]!;
        const apart =
          a.x + a.width < b.x ||
          b.x + b.width < a.x ||
          a.y + a.height < b.y ||
          b.y + b.height < a.y;
        if (apart) continue;
        out[i] = unionRects([a, b])!;
        out.splice(j, 1);
        merged = true;
        break;
      }
    }
  }
  return out;
}

export function rectsEqual(a: RectLike | null, b: RectLike | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export function inflateRect(
  rect: RectLike,
  padding: number | Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>,
): RectLike {
  const p =
    typeof padding === 'number'
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : { top: 0, right: 0, bottom: 0, left: 0, ...padding };
  return toRect(
    rect.left - p.left,
    rect.top - p.top,
    rect.width + p.left + p.right,
    rect.height + p.top + p.bottom,
  );
}

/** Wrap one or more targets as a single virtual element (union rect). */
export function createVirtualTarget(targets: readonly TourTargetNode[]): VirtualElement | null {
  if (targets.length === 0) return null;
  const first = targets[0]!;
  const contextElement = isElement(first) ? first : first.contextElement;
  return {
    getBoundingClientRect: () => getTargetsRect(targets) ?? toRect(0, 0, 0, 0),
    ...(contextElement ? { contextElement } : {}),
  };
}

export function prefersReducedMotion(): boolean {
  return isBrowser && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/* -------------------------------------------------------------------------------------------------
 * Shared DOM activity hub
 * -----------------------------------------------------------------------------------------------*/

type ActivityListener = () => void;

const activityListeners = new Set<ActivityListener>();
let activityObserver: MutationObserver | null = null;
const observedRoots = new WeakSet<Node>();
let activityQueued = false;

const MUTATION_INIT: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  characterData: true,
};

function flushActivity() {
  activityQueued = false;
  for (const listener of [...activityListeners]) listener();
}

function onActivity() {
  if (activityQueued) return;
  activityQueued = true;
  queueMicrotask(flushActivity);
}

const ACTIVITY_EVENTS = ['input', 'change'] as const;

/**
 * Calls `listener` (batched per microtask) on any DOM mutation in the document — and in every
 * shadow root registered with `observeShadowRoot` — and on `input`/`change` events (form values
 * don't mutate the DOM). One `MutationObserver` serves every subscriber, however many steps,
 * hotspots and rect observers are alive.
 */
export function subscribeDomActivity(listener: ActivityListener): () => void {
  if (!isBrowser) return () => {};
  activityListeners.add(listener);
  if (activityListeners.size === 1) {
    if (typeof MutationObserver !== 'undefined') {
      activityObserver = new MutationObserver(onActivity);
      activityObserver.observe(document.documentElement, MUTATION_INIT);
    }
    for (const type of ACTIVITY_EVENTS) document.addEventListener(type, onActivity, true);
  }
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    activityListeners.delete(listener);
    if (activityListeners.size === 0) {
      activityObserver?.disconnect();
      activityObserver = null;
      for (const type of ACTIVITY_EVENTS) document.removeEventListener(type, onActivity, true);
    }
  };
}

/** Also report mutations inside `root` (an open shadow root) to `subscribeDomActivity` listeners. */
export function observeShadowRoot(root: ShadowRoot) {
  if (!activityObserver || observedRoots.has(root)) return;
  observedRoots.add(root);
  activityObserver.observe(root, MUTATION_INIT);
}

const tickers = new Map<
  number,
  { listeners: Set<ActivityListener>; timer: ReturnType<typeof setInterval> }
>();

/**
 * Shared interval: every subscriber with the same `ms` rides one timer. For checks that can change
 * without DOM activity (refs, function targets, app state read by predicates).
 */
export function subscribeTicker(ms: number, listener: ActivityListener): () => void {
  let entry = tickers.get(ms);
  if (!entry) {
    const listeners = new Set<ActivityListener>();
    entry = {
      listeners,
      timer: setInterval(() => {
        for (const l of [...listeners]) l();
      }, ms),
    };
    tickers.set(ms, entry);
  }
  const current = entry;
  current.listeners.add(listener);
  return () => {
    current.listeners.delete(listener);
    if (current.listeners.size === 0 && tickers.get(ms) === current) {
      clearInterval(current.timer);
      tickers.delete(ms);
    }
  };
}

/** Number of live hub subscribers (for leak tests and devtools). */
export function getObserverStats() {
  return {
    activity: activityListeners.size,
    tickers: [...tickers.values()].reduce((n, t) => n + t.listeners.size, 0),
  };
}

/** Whether a resolved target is still in its document. */
export function isTargetConnected(node: TourTargetNode): boolean {
  if (isElement(node)) return node.isConnected;
  const real = (node as VirtualElement).element;
  if (real) return real.isConnected;
  return node.contextElement ? node.contextElement.isConnected : true;
}

/* -------------------------------------------------------------------------------------------------
 * Geometry observation
 * -----------------------------------------------------------------------------------------------*/

export interface ObserveRectOptions {
  /** Poll every animation frame. Required for virtual elements whose rect changes without DOM events. */
  animationFrame?: boolean;
}

/**
 * Calls `onChange` with the union rect of `targets` whenever it changes: element resize,
 * any scroll (captured), window resize, DOM mutations, or every frame when `animationFrame` is set.
 */
export function observeRect(
  targets: readonly TourTargetNode[],
  onChange: (rect: RectLike | null) => void,
  options: ObserveRectOptions = {},
): () => void {
  if (!isBrowser) return () => {};
  const animationFrame = options.animationFrame ?? targets.some((t) => !isElement(t));
  let last: RectLike | null = null;
  let frame = 0;

  const measure = () => {
    frame = 0;
    const next = getTargetsRect(targets);
    if (!rectsEqual(last, next)) {
      last = next;
      onChange(next);
    }
    if (animationFrame) frame = requestAnimationFrame(measure);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };

  measure();
  const cleanups: (() => void)[] = [];
  if (!animationFrame) {
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    cleanups.push(() => {
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(schedule);
      for (const t of targets) if (isElement(t)) ro.observe(t);
      cleanups.push(() => ro.disconnect());
    }
    cleanups.push(subscribeDomActivity(schedule));
  }

  return () => {
    if (frame) cancelAnimationFrame(frame);
    for (const cleanup of cleanups) cleanup();
  };
}

/* -------------------------------------------------------------------------------------------------
 * Scrolling
 * -----------------------------------------------------------------------------------------------*/

/**
 * The page's `scroll-padding` (e.g. room for a sticky header): a target under it is not visible.
 * `scrollIntoView` already honours it; the visibility check has to as well.
 */
export function getScrollPadding(): { top: number; right: number; bottom: number; left: number } {
  const root = document.scrollingElement ?? document.documentElement;
  const style = getComputedStyle(root);
  const px = (value: string) => {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    top: px(style.scrollPaddingTop),
    right: px(style.scrollPaddingRight),
    bottom: px(style.scrollPaddingBottom),
    left: px(style.scrollPaddingLeft),
  };
}

type Edges = { top: number; right: number; bottom: number; left: number };

const toEdges = (offset: ScrollOffset = 0): Edges =>
  typeof offset === 'number'
    ? { top: offset, right: offset, bottom: offset, left: offset }
    : { top: 0, right: 0, bottom: 0, left: 0, ...offset };

const CLIPS = /(auto|scroll|hidden|clip)/;

/** The next ancestor up, climbing out of shadow roots through their host. */
function parentOf(node: Element): Element | null {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * Where `el` can actually be seen: the window minus its scroll-padding and `offset`, cut by every
 * ancestor that clips its overflow. An app that scrolls a panel under a fixed header gets the
 * panel's box, so a target half under the header counts as hidden.
 */
export function getVisibleArea(el: Element | null, offset?: ScrollOffset): RectLike {
  const pad = getScrollPadding();
  const o = toEdges(offset);
  let top = pad.top + o.top;
  let left = pad.left + o.left;
  let bottom = window.innerHeight - pad.bottom - o.bottom;
  let right = window.innerWidth - pad.right - o.right;
  let node = el ? parentOf(el) : null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = getComputedStyle(node);
    if (CLIPS.test(`${style.overflowX} ${style.overflowY}`)) {
      const box = node.getBoundingClientRect();
      const t = box.top + node.clientTop;
      const l = box.left + node.clientLeft;
      // A box that isn't laid out (jsdom, display: contents) doesn't clip anything.
      if (node.clientHeight > 0) {
        top = Math.max(top, t);
        bottom = Math.min(bottom, t + node.clientHeight);
      }
      if (node.clientWidth > 0) {
        left = Math.max(left, l);
        right = Math.min(right, l + node.clientWidth);
      }
    }
    // Ancestors of a fixed box don't clip it.
    if (style.position === 'fixed') break;
    node = parentOf(node);
  }
  return toRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}

/**
 * The tallest target that can be fully shown once scrolled: the viewport (minus padding and
 * `offset`) or the shortest clipping ancestor, wherever they are on the page right now.
 */
function availableHeight(el: Element | null, offset?: ScrollOffset): number {
  const pad = getScrollPadding();
  const o = toEdges(offset);
  let height = window.innerHeight - pad.top - pad.bottom - o.top - o.bottom;
  let node = el ? parentOf(el) : null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = getComputedStyle(node);
    if (CLIPS.test(style.overflowY) && node.clientHeight > 0) {
      height = Math.min(height, node.clientHeight);
    }
    if (style.position === 'fixed') break;
    node = parentOf(node);
  }
  return height;
}

function fitsIn(rect: RectLike, area: RectLike, margin = 0): boolean {
  return (
    rect.y >= area.y + margin &&
    rect.x >= area.x + margin &&
    rect.y + rect.height <= area.y + area.height - margin &&
    rect.x + rect.width <= area.x + area.width - margin
  );
}

/** The element that scrolls `el` vertically: its nearest scrollable ancestor, or the page. */
function scrollerOf(el: Element): Element | Window {
  let node = parentOf(el);
  while (node && node !== document.body && node !== document.documentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
    node = parentOf(node);
  }
  return window;
}

/**
 * Scrolls the first element target into view if the targets are not fully visible (see
 * `getVisibleArea`), then resolves once the layout has settled (two consecutive identical frames,
 * capped at `maxWait`). A target taller than the visible area is aligned by its top, so its start
 * (a heading, the first row) shows instead of its middle.
 */
export async function scrollTargetsIntoView(
  targets: readonly TourTargetNode[],
  options: ScrollIntoViewOptions = {},
  maxWait = 800,
  offset?: ScrollOffset,
): Promise<void> {
  if (!isBrowser) return;
  const rect = getTargetsRect(targets);
  const el = targets.find(isElement) ?? null;
  if (!rect || fitsIn(rect, getVisibleArea(el, offset), 8)) return;
  const tall = rect.height > availableHeight(el, offset) - 16;
  const scrollOptions: ScrollIntoViewOptions = {
    block: tall ? 'start' : 'center',
    inline: 'nearest',
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    ...options,
  };
  if (el) {
    if (typeof el.scrollIntoView !== 'function') return;
    el.scrollIntoView(scrollOptions);
  } else {
    // A virtual element standing for an element in another document (an iframe): bring the
    // frame into view, then the element inside it.
    const virtual = targets.find((t) => (t as VirtualElement).element) as
      | VirtualElement
      | undefined;
    if (!virtual) return;
    virtual.contextElement?.scrollIntoView?.({ ...scrollOptions, block: 'nearest' });
    virtual.element?.scrollIntoView?.(scrollOptions);
    await waitForStableRect(targets, maxWait);
    return;
  }
  // Smooth scrolling may start a frame or two late: don't take "not moved yet" for "settled".
  await waitForStableRect(targets, maxWait, 120);
  // `scrollIntoView` knows scroll-padding but not `offset` nor a fixed bar over a scrolling
  // panel: nudge whatever scrolls the target if a bar still covers part of it. A target that is
  // still entirely out of view is left alone (the scroll hasn't finished, or nothing scrolls it).
  const after = getTargetsRect(targets);
  if (!after) return;
  const visible = getVisibleArea(el, offset);
  const overlaps = after.y < visible.y + visible.height && after.y + after.height > visible.y;
  if (!overlaps) return;
  const coveredTop = visible.y + 8 - after.y;
  const coveredBottom = after.y + after.height - (visible.y + visible.height - 8);
  const delta = coveredTop > 0 ? -coveredTop : tall ? 0 : Math.max(coveredBottom, 0);
  if (delta === 0) return;
  const scroller = scrollerOf(el);
  if (typeof scroller.scrollBy !== 'function') return;
  scroller.scrollBy({ top: delta, behavior: 'auto' });
  await waitForStableRect(targets, maxWait);
}

export function waitForStableRect(
  targets: readonly TourTargetNode[],
  maxWait = 800,
  /** Don't resolve before this many ms, unless the rect has already moved and settled. */
  minWait = 0,
): Promise<void> {
  if (!isBrowser || typeof requestAnimationFrame === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const start = performance.now();
    const first = getTargetsRect(targets);
    let last = first;
    let moved = false;
    let stableFrames = 0;
    const tick = () => {
      const next = getTargetsRect(targets);
      stableFrames = rectsEqual(last, next) ? stableFrames + 1 : 0;
      last = next;
      const elapsed = performance.now() - start;
      if (!rectsEqual(first, next)) moved = true;
      if ((stableFrames >= 2 && (moved || elapsed >= minWait)) || elapsed > maxWait) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/* -------------------------------------------------------------------------------------------------
 * Scroll lock (ref-counted)
 * -----------------------------------------------------------------------------------------------*/

let lockCount = 0;
let restoreLock: (() => void) | null = null;

export function lockScroll(): () => void {
  if (!isBrowser) return () => {};
  if (lockCount++ === 0) {
    const { body, documentElement } = document;
    const scrollbar = window.innerWidth - documentElement.clientWidth;
    const prev = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    body.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    restoreLock = () => {
      body.style.overflow = prev.overflow;
      body.style.paddingRight = prev.paddingRight;
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--lockCount === 0) {
      restoreLock?.();
      restoreLock = null;
    }
  };
}

/* -------------------------------------------------------------------------------------------------
 * Inert outside
 * -----------------------------------------------------------------------------------------------*/

const inertCounts = new WeakMap<Element, number>();

/**
 * Elements with this attribute (and their subtrees) are never made inert by modal tours and
 * their keyboard events are ignored by tour shortcuts. Use it for devtools, toasts, chat widgets.
 */
export const KEEP_ATTRIBUTE = 'data-tour-keep';

/** Whether an event originated inside a `data-tour-keep` subtree (shadow DOM aware). */
export function isFromKeptElement(event: Event): boolean {
  return event
    .composedPath()
    .some((node) => node instanceof Element && node.hasAttribute(KEEP_ATTRIBUTE));
}

/**
 * Makes everything outside `keep` inert (non-focusable, hidden from assistive tech), walking
 * from each kept element up to <body> and marking the siblings along the way. Ref-counted so
 * nested calls compose. Returns a restore function.
 */
export function inertOthers(keep: readonly Element[]): () => void {
  if (!isBrowser || keep.length === 0) return () => {};
  const keepSet = new Set<Element>();
  const keepRoots = new Set<ShadowRoot>();
  for (const el of keep) {
    let node: Element | null = el;
    while (node && node !== document.body) {
      keepSet.add(node);
      // Climb out of shadow roots through their host: a target inside a web component is kept.
      const root: Node | null = node.parentElement ? null : node.getRootNode();
      if (root instanceof ShadowRoot) keepRoots.add(root);
      node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
  }
  const marked: Element[] = [];
  const visit = (parent: Element | ShadowRoot) => {
    if (parent instanceof Element && parent.shadowRoot && keepRoots.has(parent.shadowRoot)) {
      visit(parent.shadowRoot);
    }
    for (const child of Array.from(parent.children)) {
      if (keep.includes(child)) continue;
      if (keepSet.has(child)) {
        visit(child);
        continue;
      }
      if (['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META'].includes(child.tagName)) continue;
      if (child.hasAttribute('aria-live') || child.hasAttribute(KEEP_ATTRIBUTE)) continue;
      const count = inertCounts.get(child) ?? 0;
      if (count === 0 && child.hasAttribute('inert')) continue; // inert by the app, leave it
      inertCounts.set(child, count + 1);
      child.setAttribute('inert', '');
      marked.push(child);
    }
  };
  visit(document.body);
  return () => {
    for (const el of marked) {
      const count = (inertCounts.get(el) ?? 1) - 1;
      if (count <= 0) {
        inertCounts.delete(el);
        el.removeAttribute('inert');
      } else inertCounts.set(el, count);
    }
  };
}
