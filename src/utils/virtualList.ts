/** Devuelve el rango [inicio, fin) de elementos visibles para un scroll dado. */
export function findVisibleRange(
  offsets: readonly number[],
  scrollTop: number,
  viewportHeight: number,
  overscan: number,
): [number, number] {
  const count = offsets.length;
  if (count === 0) return [0, 0];

  const minOffset = Math.max(0, scrollTop - overscan);
  const maxOffset = scrollTop + viewportHeight + overscan;

  let lo = 0;
  let hi = count - 1;
  let first = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const value = offsets[mid] ?? 0;
    if (value <= minOffset) {
      first = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  let lo2 = first;
  let hi2 = count - 1;
  let last = first;
  while (lo2 <= hi2) {
    const mid = (lo2 + hi2) >> 1;
    const value = offsets[mid] ?? 0;
    if (value <= maxOffset) {
      last = mid;
      lo2 = mid + 1;
    } else {
      hi2 = mid - 1;
    }
  }

  return [first, Math.min(count, last + 1)];
}
