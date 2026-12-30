import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, UIEvent } from 'react';
import { findVisibleRange } from '../utils/virtualList';

export interface VirtualItemContext {
  index: number;
  virtualized: boolean;
}

export interface VirtualListProps<T> {
  items: readonly T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, context: VirtualItemContext) => ReactNode;
  estimateSize: (item: T, index: number) => number;
  gap?: number;
  overscan?: number;
  threshold?: number;
  className?: string;
  fallbackViewportHeight?: number;
}

/**
 * Lista con virtualización por ventana para listas largas.
 * Por debajo de `threshold` renderiza todos los elementos en flujo normal
 * (mantiene animaciones, sticky y accesibilidad del DOM completo). Por encima
 * solo monta los visibles + overscan, midiendo alturas reales con ResizeObserver.
 */
export function VirtualList<T>({
  items,
  getKey,
  renderItem,
  estimateSize,
  gap = 0,
  overscan = 240,
  threshold = 24,
  className,
  fallbackViewportHeight = 480,
}: VirtualListProps<T>) {
  const virtualized = items.length > threshold;
  const containerRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef<Record<string, number>>({});
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(fallbackViewportHeight);

  const layout = useMemo(() => {
    const offsets = new Array<number>(items.length);
    let cursor = 0;
    for (let i = 0; i < items.length; i++) {
      offsets[i] = cursor;
      const item = items[i];
      if (item === undefined) continue;
      const key = getKey(item, i);
      const size = heights[key] ?? estimateSize(item, i);
      cursor += size + gap;
    }
    const totalHeight = items.length > 0 ? Math.max(0, cursor - gap) : 0;
    return { offsets, totalHeight };
  }, [items, heights, getKey, estimateSize, gap]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !virtualized) return;
    const update = () => {
      const height = el.clientHeight;
      if (height > 0) setViewportHeight(height);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [virtualized]);

  const visibleRange: [number, number] = virtualized
    ? findVisibleRange(layout.offsets, scrollTop, viewportHeight, overscan)
    : [0, items.length];
  const rangeStart = visibleRange[0];
  const rangeEnd = visibleRange[1];

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !virtualized) return;
    const measure = () => {
      const nodes = el.querySelectorAll<HTMLElement>('[data-vkey]');
      let changed = false;
      const next = { ...heightsRef.current };
      nodes.forEach((node) => {
        const key = node.dataset.vkey;
        if (!key) return;
        const height = node.getBoundingClientRect().height;
        if (height > 1 && Math.abs((next[key] ?? 0) - height) > 0.5) {
          next[key] = height;
          changed = true;
        }
      });
      if (changed) {
        heightsRef.current = next;
        setHeights(next);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    el.querySelectorAll<HTMLElement>('[data-vkey]').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [virtualized, rangeStart, rangeEnd, items]);

  if (!virtualized) {
    return (
      <div ref={containerRef} className={className}>
        {items.map((item, index) => (
          <Fragment key={getKey(item, index)}>
            {renderItem(item, { index, virtualized: false })}
          </Fragment>
        ))}
      </div>
    );
  }

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    setScrollTop(event.currentTarget.scrollTop);
  };

  const visibleItems: Array<{ item: T; index: number; key: string; offset: number }> = [];
  for (let index = rangeStart; index < rangeEnd; index++) {
    const item = items[index];
    if (item === undefined) continue;
    visibleItems.push({
      item,
      index,
      key: getKey(item, index),
      offset: layout.offsets[index] ?? 0,
    });
  }

  return (
    <div ref={containerRef} className={className} onScroll={handleScroll} data-virtualized="true">
      <div style={{ height: layout.totalHeight, position: 'relative', width: '100%', flexShrink: 0 }}>
        {visibleItems.map(({ item, index, key, offset }) => (
          <div
            key={key}
            data-vkey={key}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              transform: `translateY(${offset}px)`,
            }}
          >
            {renderItem(item, { index, virtualized: true })}
          </div>
        ))}
      </div>
    </div>
  );
}
