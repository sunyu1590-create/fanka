"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

type Props<T> = {
  items: T[];
  getKey: (item: T) => string;
  render: (item: T, index: number) => ReactNode;
  /** Mobile default column count; desktop increases only when responsive is enabled. */
  columns?: number;
  responsive?: boolean;
  /** Stable initial card height estimate in CSS pixels, based on the actual column width. */
  estimateHeight?: (item: T, columnWidth: number) => number;
  ariaLabel?: string;
  className?: string;
};

type Position = { left: number; top: number; width: number };
type Layout = {
  keys: string[];
  columns: string[][];
  count: number;
  width: number;
  gap: number;
  positions: Record<string, Position>;
  height: number;
};
type ScrollAnchor = {
  candidates: { key: string; top: number; element: HTMLElement }[];
  host: HTMLElement | Window;
  scrollPosition: number;
};

function numberFromCss(value: string, fallback: number) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getScrollHost(element: HTMLElement): HTMLElement | Window {
  let parent = element.parentElement;
  while (parent) {
    const style = window.getComputedStyle(parent);
    if (/(auto|scroll)/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight + 1) return parent;
    parent = parent.parentElement;
  }
  return window;
}

function captureScrollAnchor(container: HTMLElement, visibleElements?: Map<string, HTMLElement>): ScrollAnchor | null {
  const host = getScrollHost(container);
  const hostTop = host instanceof HTMLElement ? host.getBoundingClientRect().top : 0;
  const hostBottom = host instanceof HTMLElement ? hostTop + host.clientHeight : window.innerHeight;
  const elements = visibleElements?.size
    ? [...visibleElements.values()]
    : [...container.querySelectorAll<HTMLElement>("[data-masonry-key]")];
  const visible = elements
    .map((element) => ({ element, rect: element.getBoundingClientRect() }))
    .filter(({ rect }) => rect.bottom > hostTop && rect.top < hostBottom)
    .sort((left, right) => left.rect.top - right.rect.top);
  const candidates = visible.flatMap(({ element, rect }) => {
    const key = element.dataset.masonryKey;
    return key ? [{ key, top: rect.top, element }] : [];
  });
  const scrollPosition = host instanceof HTMLElement ? host.scrollTop : window.scrollY;
  return candidates.length ? { candidates, host, scrollPosition } : null;
}

/**
 * Measured masonry with source-order DOM.
 * Items are positioned into the shortest column, but stay in their original DOM order so
 * keyboard and assistive-technology traversal follows the feed order. Appends retain the
 * existing column assignment; only a filter/sort or a column-count change redistributes it.
 */
export default function MasonryFeed<T>({
  items,
  getKey,
  render,
  columns = 2,
  responsive = false,
  estimateHeight,
  ariaLabel,
  className = "",
}: Props<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measuredHeights = useRef(new Map<string, number>());
  const visibleElements = useRef(new Map<string, HTMLElement>());
  const layoutRef = useRef<Layout>({ keys: [], columns: [], count: 0, width: 0, gap: 14, positions: {}, height: 0 });
  const sourceRef = useRef({ items, getKey, estimateHeight });
  sourceRef.current = { items, getKey, estimateHeight };
  const [containerWidth, setContainerWidth] = useState(0);
  const [columnGap, setColumnGap] = useState(14);
  const [layout, setLayout] = useState<Layout>(layoutRef.current);
  const [ready, setReady] = useState(false);
  const frame = useRef(0);
  const pendingAnchor = useRef<ScrollAnchor | null>(null);
  const anchorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushAnchorRestore = useCallback(() => {
    const saved = pendingAnchor.current;
    pendingAnchor.current = null;
    anchorTimer.current = null;
    if (!saved) return;
    const currentAnchor = saved.candidates
      .map((candidate) => ({ candidate, element: candidate.element }))
      .find((entry) => entry.element.isConnected && entry.element.dataset.masonryKey === entry.candidate.key);
    if (!currentAnchor) return;
    const currentScroll = saved.host instanceof HTMLElement ? saved.host.scrollTop : window.scrollY;
    // Preserve deliberate user scroll movement while correcting only the layout shift.
    const expectedTop = currentAnchor.candidate.top - (currentScroll - saved.scrollPosition);
    const delta = currentAnchor.element.getBoundingClientRect().top - expectedTop;
    if (Math.abs(delta) < 2) return;
    if (saved.host instanceof HTMLElement) saved.host.scrollTop += delta;
    else {
      // The document has global smooth scrolling enabled; numeric scrollBy() inherits
      // it and animates a layout correction backwards over several frames.
      window.scrollTo({ top: window.scrollY + delta, behavior: "instant" });
    }
  }, []);

  const deferAnchorRestore = useCallback(() => {
    if (!pendingAnchor.current) return;
    if (anchorTimer.current) clearTimeout(anchorTimer.current);
    anchorTimer.current = setTimeout(flushAnchorRestore, 110);
  }, [flushAnchorRestore]);

  // The feed opts out of native scroll anchoring in CSS and applies one measured
  // correction after layout and user scrolling settle. This avoids the browser
  // and the masonry measurement path both compensating for the same height change.
  const scheduleAnchorRestore = useCallback((container: HTMLElement, anchor: ScrollAnchor | null) => {
    if (!anchor) return;
    pendingAnchor.current ??= anchor;
    if (!container.isConnected) return;
    deferAnchorRestore();
  }, [deferAnchorRestore]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const host = getScrollHost(container);
    host.addEventListener("scroll", deferAnchorRestore, { passive: true });
    container.addEventListener("wheel", deferAnchorRestore, { passive: true });
    container.addEventListener("touchmove", deferAnchorRestore, { passive: true });
    return () => {
      host.removeEventListener("scroll", deferAnchorRestore);
      container.removeEventListener("wheel", deferAnchorRestore);
      container.removeEventListener("touchmove", deferAnchorRestore);
    };
  }, [deferAnchorRestore]);

  useEffect(() => () => {
    if (anchorTimer.current) clearTimeout(anchorTimer.current);
    pendingAnchor.current = null;
  }, []);

  const keys = useMemo(() => items.map(getKey), [items, getKey]);
  const keySignature = useMemo(() => JSON.stringify(keys), [keys]);
  const columnCount = responsive
    ? containerWidth >= 1280 ? Math.max(columns, 5)
      : containerWidth >= 960 ? Math.max(columns, 4)
        : containerWidth >= 640 ? Math.max(columns, 3) : Math.max(1, columns)
    : Math.max(1, columns);

  const buildLayout = useCallback((
    assignedColumns: string[][],
    count: number,
    width: number,
    gap: number,
    keysInOrder: string[],
  ): Layout => {
    const widthPerColumn = Math.max(0, (width - gap * (count - 1)) / count);
    const positions: Record<string, Position> = {};
    const totals = new Array(count).fill(0) as number[];
    const { items: currentItems, getKey: currentGetKey, estimateHeight: currentEstimate } = sourceRef.current;
    const currentIndex = new Map(currentItems.map((item, index) => [currentGetKey(item), index]));
    assignedColumns.forEach((column, columnIndex) => {
      const left = columnIndex * (widthPerColumn + gap);
      for (const key of column) {
        positions[key] = { left, top: totals[columnIndex], width: widthPerColumn };
        const index = currentIndex.get(key);
        const item = index === undefined ? undefined : currentItems[index];
        const measured = measuredHeights.current.get(key);
        const estimate = item && currentEstimate ? currentEstimate(item, widthPerColumn) : 300;
        const height = measured ?? Math.max(1, Number.isFinite(estimate) ? estimate : 300);
        totals[columnIndex] += height + gap;
      }
    });
    const height = Math.max(0, ...totals.map((total) => Math.max(0, total - (assignedColumns.some((column) => column.length) ? gap : 0))));
    return { keys: [...keysInOrder], columns: assignedColumns, count, width, gap, positions, height };
  }, []);

  const commitLayout = useCallback((next: Layout) => {
    layoutRef.current = next;
    setLayout(next);
    setReady(true);
  }, []);

  // Width and responsive spacing are measured from the component container, not the viewport.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const width = container.clientWidth;
      if (width <= 0) return; // hidden detail routes temporarily collapse the retained feed to zero width
      const gap = numberFromCss(window.getComputedStyle(container).getPropertyValue("--masonry-gap"), 14);
      setContainerWidth((current) => Math.abs(current - width) < 1 ? current : width);
      setColumnGap((current) => Math.abs(current - gap) < 0.1 ? current : gap);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    // Some desktop layout changes resize an ancestor while the masonry root's
    // own scroll/content box is temporarily unchanged. A viewport resize sample
    // keeps responsive column thresholds in sync in that case; unchanged widths
    // are ignored above, so this does not create redundant layouts.
    let resizeFrame = 0;
    const measureAfterViewportResize = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", measureAfterViewportResize, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureAfterViewportResize);
      cancelAnimationFrame(resizeFrame);
    };
  }, []);

  // Rebalance only on a new ordering/filter or a responsive column-count change.
  useLayoutEffect(() => {
    if (containerWidth <= 0) return;
    const currentItems = sourceRef.current.items;
    const currentGetKey = sourceRef.current.getKey;
    const currentEstimate = sourceRef.current.estimateHeight;
    const currentKeys = currentItems.map(currentGetKey);
    const itemByKey = new Map(currentItems.map((item) => [currentGetKey(item), item]));
    const previous = layoutRef.current;
    const count = columnCount;
    const widthChanged = previous.width > 0 && Math.abs(previous.width - containerWidth) > 2;
    const columnCountChanged = previous.count > 0 && previous.count !== count;
    const canAppend = previous.count === count
      && previous.keys.length <= currentKeys.length
      && previous.keys.every((key, index) => key === currentKeys[index]);
    const orderingChanged = previous.keys.length > 0 && !canAppend;
    const needsReflow = widthChanged || columnCountChanged || orderingChanged;
    const container = containerRef.current;
    const anchor = needsReflow && container ? captureScrollAnchor(container) : null;
    // Measurements are width-specific. Reusing old card heights after a responsive
    // width change assigns new pages against stale measurements and visibly reorders them.
    if (widthChanged || columnCountChanged) measuredHeights.current.clear();
    let assignedColumns: string[][];
    if (canAppend) {
      assignedColumns = previous.columns.map((column) => [...column]);
      const totals = assignedColumns.map((column) => column.reduce((sum, key) => {
        const item = itemByKey.get(key);
        const fallback = item && currentEstimate ? currentEstimate(item, Math.max(1, (containerWidth - columnGap * (count - 1)) / count)) : 300;
        return sum + (measuredHeights.current.get(key) ?? fallback) + columnGap;
      }, 0));
      for (let index = previous.keys.length; index < currentKeys.length; index += 1) {
        let target = 0;
        for (let column = 1; column < count; column += 1) if (totals[column] < totals[target]) target = column;
        const key = currentKeys[index];
        assignedColumns[target].push(key);
        const item = currentItems[index];
        const fallback = currentEstimate ? currentEstimate(item, Math.max(1, (containerWidth - columnGap * (count - 1)) / count)) : 300;
        totals[target] += (measuredHeights.current.get(key) ?? fallback) + columnGap;
      }
    } else {
      assignedColumns = Array.from({ length: count }, () => [] as string[]);
      const totals = new Array(count).fill(0) as number[];
      const widthPerColumn = Math.max(1, (containerWidth - columnGap * (count - 1)) / count);
      currentKeys.forEach((key, index) => {
        let target = 0;
        for (let column = 1; column < count; column += 1) if (totals[column] < totals[target]) target = column;
        assignedColumns[target].push(key);
        const item = currentItems[index];
        const fallback = currentEstimate ? currentEstimate(item, widthPerColumn) : 300;
        totals[target] += (measuredHeights.current.get(key) ?? fallback) + columnGap;
      });
    }
    const keep = new Set(currentKeys);
    for (const key of measuredHeights.current.keys()) if (!keep.has(key)) measuredHeights.current.delete(key);
    commitLayout(buildLayout(assignedColumns, count, containerWidth, columnGap, currentKeys));
    if (container) scheduleAnchorRestore(container, anchor);
  }, [buildLayout, columnCount, columnGap, commitLayout, containerWidth, keySignature, scheduleAnchorRestore]);

  // During a resize, render the target column geometry immediately from the
  // current width. The measured state commit follows in the layout effect; this
  // avoids painting one frame with old columns while that commit is pending.
  const renderedLayout = useMemo(() => {
    if (layout.count === columnCount && Math.abs(layout.width - containerWidth) <= 2 && Math.abs(layout.gap - columnGap) <= 0.1) return layout;
    const count = columnCount;
    const currentItems = items;
    const currentGetKey = getKey;
    const currentEstimate = estimateHeight;
    const currentKeys = currentItems.map(currentGetKey);
    const itemByKey = new Map(currentItems.map((item) => [currentGetKey(item), item]));
    const columnsForLayout = Array.from({ length: count }, () => [] as string[]);
    const totals = new Array(count).fill(0) as number[];
    const widthPerColumn = Math.max(1, (containerWidth - columnGap * (count - 1)) / count);
    const measurementsMatch = layoutRef.current.count === count
      && Math.abs(layoutRef.current.width - containerWidth) <= 2
      && Math.abs(layoutRef.current.gap - columnGap) <= 0.1;
    currentKeys.forEach((key) => {
      let target = 0;
      for (let column = 1; column < count; column += 1) if (totals[column] < totals[target]) target = column;
      columnsForLayout[target].push(key);
      const item = itemByKey.get(key);
      const estimate = item && currentEstimate ? currentEstimate(item, widthPerColumn) : 300;
      const measured = measurementsMatch ? measuredHeights.current.get(key) : undefined;
      totals[target] += (measured ?? Math.max(1, Number.isFinite(estimate) ? estimate : 300)) + columnGap;
    });
    return buildLayout(columnsForLayout, count, containerWidth, columnGap, currentKeys);
  }, [buildLayout, columnCount, columnGap, containerWidth, estimateHeight, getKey, items, layout]);

  const measureCards = useCallback((changedElements: HTMLElement[]) => {
    const container = containerRef.current;
    if (!container) return;
    const before = layoutRef.current;
    // ResizeObserver callbacks can be queued for the old card geometry while a
    // responsive reflow is committing. Do not let those stale measurements
    // rebuild the previous column count after the wider layout has rendered.
    if (before.count !== columnCount || Math.abs(before.width - containerWidth) > 2 || Math.abs(before.gap - columnGap) > 0.1) return;
    const oldAnchor = captureScrollAnchor(container, visibleElements.current);
    let changed = false;
    for (const element of changedElements) {
      const key = element.dataset.masonryKey;
      const height = element.offsetHeight;
      if (key && height > 0 && Math.abs((measuredHeights.current.get(key) ?? 0) - height) > 1) {
        measuredHeights.current.set(key, height);
        changed = true;
      }
    }
    if (!changed || !before.columns.length) return;
    const next = buildLayout(before.columns, before.count, before.width, before.gap, before.keys);
    commitLayout(next);
    // Keep the first visible card in place when an image or decoded text changes a card above it.
    scheduleAnchorRestore(container, oldAnchor);
  }, [buildLayout, columnCount, columnGap, commitLayout, containerWidth, scheduleAnchorRestore]);

  const [viewportWindow, setViewportWindow] = useState<{ top: number; bottom: number } | null>(null);
  const virtualizeEnabled = ready && items.length > 24;
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const intersectionObserverRef = useRef<IntersectionObserver | null>(null);
  const mountedNodesRef = useRef(new Map<string, HTMLElement>());
  const itemRefCallbacks = useRef(new Map<string, (node: HTMLDivElement | null) => void>());
  const measureCardsRef = useRef(measureCards);
  measureCardsRef.current = measureCards;

  const getItemRef = useCallback((key: string) => {
    let cb = itemRefCallbacks.current.get(key);
    if (!cb) {
      cb = (node: HTMLDivElement | null) => {
        const previous = mountedNodesRef.current.get(key);
        if (previous === node) return;
        if (previous) {
          resizeObserverRef.current?.unobserve(previous);
          intersectionObserverRef.current?.unobserve(previous);
          mountedNodesRef.current.delete(key);
          visibleElements.current.delete(key);
        }
        if (node) {
          mountedNodesRef.current.set(key, node);
          resizeObserverRef.current?.observe(node);
          intersectionObserverRef.current?.observe(node);
        }
      };
      itemRefCallbacks.current.set(key, cb);
    }
    return cb;
  }, []);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !ready) return;
    const activeKeys = new Set(JSON.parse(keySignature) as string[]);
    for (const key of itemRefCallbacks.current.keys()) {
      if (!activeKeys.has(key)) itemRefCallbacks.current.delete(key);
    }
    const observedElements = visibleElements.current;
    const pending = new Set<HTMLElement>();
    const schedule = (elements: HTMLElement[]) => {
      elements.forEach((element) => pending.add(element));
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const changed = [...pending];
        pending.clear();
        measureCardsRef.current(changed);
      });
    };
    const observer = new ResizeObserver((entries) => {
      schedule(entries.map((entry) => entry.target as HTMLElement).filter((element) => Boolean(element.dataset.masonryKey)));
    });
    const intersection = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          for (const entry of entries) {
            const element = entry.target as HTMLElement;
            const key = element.dataset.masonryKey;
            if (!key) continue;
            if (entry.isIntersecting) observedElements.set(key, element);
            else observedElements.delete(key);
          }
        }, { rootMargin: "120px 0px" })
      : null;
    resizeObserverRef.current = observer;
    intersectionObserverRef.current = intersection;
    mountedNodesRef.current.forEach((element) => {
      observer.observe(element);
      intersection?.observe(element);
    });
    return () => {
      observer.disconnect();
      intersection?.disconnect();
      if (resizeObserverRef.current === observer) resizeObserverRef.current = null;
      if (intersectionObserverRef.current === intersection) intersectionObserverRef.current = null;
      observedElements.clear();
      cancelAnimationFrame(frame.current);
    };
  }, [keySignature, ready]);

  // 视口窗口虚拟化（Windowed Virtualization）：超过 24 张卡片时仅挂载可视区 ±1200px 缓冲带内的 DOM 节点，
  // 大幅降低长信息流内存占用与布局重排开销，同时保留已测高度与滚动锚点恢复。
  useEffect(() => {
    if (!virtualizeEnabled) {
      setViewportWindow(null);
      return;
    }
    const container = containerRef.current;
    if (!container) return;
    const host = getScrollHost(container);
    const OVERSCAN_PX = 1200;
    let rafId = 0;

    const updateWindow = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewTop = host instanceof HTMLElement ? host.getBoundingClientRect().top : 0;
      const viewHeight = host instanceof HTMLElement ? host.clientHeight : window.innerHeight;
      const nextTop = Math.max(0, viewTop - rect.top - OVERSCAN_PX);
      const nextBottom = Math.max(nextTop + viewHeight + OVERSCAN_PX * 2, viewTop + viewHeight - rect.top + OVERSCAN_PX);
      setViewportWindow((prev) => {
        if (prev && Math.abs(prev.top - nextTop) < 180 && Math.abs(prev.bottom - nextBottom) < 180) {
          return prev;
        }
        return { top: nextTop, bottom: nextBottom };
      });
    };

    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(updateWindow);
    };

    updateWindow();
    host.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      host.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [virtualizeEnabled, keySignature]);

  const fallbackPositions = !ready;
  const containerStyle: CSSProperties = ready ? { height: renderedLayout.height } : {};
  return <div
    ref={containerRef}
    className={`heika-masonry${ready ? " is-ready" : " is-measuring"} ${className}`.trim()}
    style={containerStyle}
    data-masonry-columns={ready ? renderedLayout.count : columnCount}
    data-masonry-virtualized={virtualizeEnabled ? "1" : "0"}
    role="list"
    aria-label={ariaLabel}
  >
    {items.map((item, index) => {
      const key = keys[index];
      const position = renderedLayout.positions[key];
      if (virtualizeEnabled && viewportWindow && position) {
        const estimatedCardHeight = measuredHeights.current.get(key)
          ?? (estimateHeight ? estimateHeight(item, position.width) : 340);
        const cardTop = position.top;
        const cardBottom = cardTop + Math.max(120, estimatedCardHeight);
        if (cardBottom < viewportWindow.top || cardTop > viewportWindow.bottom) {
          return null;
        }
      }
      const style: CSSProperties = fallbackPositions || !position
        ? { position: "relative", width: "100%" }
        : { left: 0, top: 0, width: position.width, transform: `translate3d(${position.left}px, ${position.top}px, 0)` };
      return <div
        ref={getItemRef(key)}
        className="heika-masonry-item"
        data-masonry-key={key}
        role="listitem"
        aria-posinset={index + 1}
        aria-setsize={items.length}
        style={style}
        key={key}
      >{render(item, index)}</div>;
    })}
  </div>;
}
