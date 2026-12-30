import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VirtualList } from './VirtualList';
import { findVisibleRange } from '../utils/virtualList';

const offsetsFor = (count: number, size: number) =>
  Array.from({ length: count }, (_, i) => i * size);

describe('findVisibleRange', () => {
  it('devuelve rango vacío sin elementos', () => {
    expect(findVisibleRange([], 0, 500, 100)).toEqual([0, 0]);
  });

  it('incluye el overscan por arriba y por abajo', () => {
    const offsets = offsetsFor(10, 100);
    expect(findVisibleRange(offsets, 0, 250, 100)).toEqual([0, 4]);
    expect(findVisibleRange(offsets, 500, 200, 50)).toEqual([4, 8]);
  });
});

describe('VirtualList', () => {
  const items = Array.from({ length: 100 }, (_, i) => `item-${i}`);

  it('renderiza todo el DOM en listas cortas (sin virtualizar)', () => {
    const { container } = render(
      <VirtualList
        items={items.slice(0, 5)}
        getKey={(item) => item}
        estimateSize={() => 40}
        renderItem={(item) => <div>{item}</div>}
      />,
    );

    expect(screen.getAllByText(/item-/)).toHaveLength(5);
    expect(container.querySelector('[data-virtualized="true"]')).toBeNull();
  });

  it('solo monta la ventana visible + overscan en listas largas', () => {
    const { container } = render(
      <VirtualList
        items={items}
        getKey={(item) => item}
        estimateSize={() => 40}
        gap={0}
        overscan={120}
        fallbackViewportHeight={400}
        renderItem={(item) => <div data-testid="row">{item}</div>}
      />,
    );

    expect(container.querySelector('[data-virtualized="true"]')).not.toBeNull();
    const rendered = screen.getAllByTestId('row');
    expect(rendered.length).toBeGreaterThan(0);
    expect(rendered.length).toBeLessThan(100);
    expect(rendered[0]).toHaveTextContent('item-0');
  });
});
