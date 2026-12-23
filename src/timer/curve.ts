/** How the graphs draw a line through single values. */

export type Point = readonly [x: number, y: number];

const at = (value: number) => value.toFixed(1);

/**
 * A soft curve through every point. Between two points it never leaves their range (monotone cubic), so it doesn't
 * show a time that nobody has turned.
 */
export function curvePath(points: Point[]): string {
  if (points.length === 0) return '';
  const start = `M${at(points[0][0])} ${at(points[0][1])}`;
  const last = points.length - 1;
  // Where values are closer than two pixels, nobody sees a curve between them.
  if (last > 0 && (points[last][0] - points[0][0]) / last < 2) return start + points.slice(1).map(([x, y]) => `L${at(x)} ${at(y)}`).join('');

  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangents = points.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === last) return slopes[last - 1];
    const [before, after] = [slopes[i - 1], slopes[i]];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  let path = start;
  for (let i = 1; i <= last; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    const third = (x1 - x0) / 3;
    path += `C${at(x0 + third)} ${at(y0 + third * tangents[i - 1])} ${at(x1 - third)} ${at(y1 - third * tangents[i])} ${at(x1)} ${at(y1)}`;
  }
  return path;
}

/**
 * The range a graph shows. There is no scale next to it, so differences of less than a tenth don't fill the whole
 * height: otherwise three nearly equal times would look like a big change.
 */
export function rangeOf(values: number[]): [low: number, high: number] {
  const low = values.reduce((a, b) => Math.min(a, b));
  const high = values.reduce((a, b) => Math.max(a, b));
  const missing = Math.max(0, (Math.max(Math.abs(low), Math.abs(high)) * 0.1 || 1) - (high - low));
  return [low - missing / 2, high + missing / 2];
}

/** "1:29", "29 s" or "6.8 s", for the end of a curve. */
export function shortTime(ms: number): string {
  const tenths = Math.round(ms / 100);
  if (tenths < 100) return `${(tenths / 10).toFixed(1)} s`;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
