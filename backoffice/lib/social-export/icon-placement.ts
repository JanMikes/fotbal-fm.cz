import type { DisplayRect } from './geometry';

/**
 * Where the tool clusters of the export preview go so that none covers
 * another — a port of WBoost `assets/controllers/fill_icon_layout.js`.
 *
 * Every box hangs its cluster from its own corner, so a full-canvas photo and
 * the recolourable gradient over it put their tools on the very same spot.
 *  - a cluster that collides with nothing never moves;
 *  - of the colliding ones the SMALLER element keeps its corner (equal sizes:
 *    list order); `area` is the designed size, so typing never swaps them;
 *  - the larger one's goes to the nearest free spot inside the stage — along
 *    the edge before down, over its own element whenever it can;
 *  - with no free spot at all it takes the least covered one.
 */
export interface ToolCluster {
  key: string;
  /** The cluster at its own corner (display px). */
  rect: DisplayRect;
  /** The element's box (display px). */
  box: DisplayRect;
  /** The element's designed size. */
  area: number;
}

export interface Shift {
  dx: number;
  dy: number;
}

/** Space kept around a cluster that had to move. */
export const CLUSTER_GAP = 4;

const DOWN_WEIGHT = 1.2;
const OUTSIDE_WEIGHT = 4;
/** Sub-pixel noise: touching is not covering. */
const EPSILON = 0.5;

const NO_SHIFT: Shift = { dx: 0, dy: 0 };

function overlapArea(a: DisplayRect, b: DisplayRect, gap: number): number {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) + gap;
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) + gap;
  return width > EPSILON && height > EPSILON ? width * height : 0;
}

function nearestFree(
  { rect, box }: ToolCluster,
  stageWidth: number,
  stageHeight: number,
  placed: DisplayRect[]
): DisplayRect {
  const { width, height } = rect;
  const clampX = (x: number) => Math.min(Math.max(x, 0), Math.max(0, stageWidth - width));
  const clampY = (y: number) => Math.min(Math.max(y, 0), Math.max(0, stageHeight - height));

  // The nearest free spot always touches something: the own row / column, or
  // the edge of a placed cluster.
  const lefts = new Set([clampX(rect.left)]);
  const tops = new Set([clampY(rect.top)]);
  for (const other of placed) {
    lefts.add(clampX(other.left - CLUSTER_GAP - width)).add(clampX(other.left + other.width + CLUSTER_GAP));
    tops.add(clampY(other.top - CLUSTER_GAP - height)).add(clampY(other.top + other.height + CLUSTER_GAP));
  }

  const spots = [...lefts]
    .flatMap((left) =>
      [...tops].map((top) => {
        const cx = left + width / 2;
        const cy = top + height / 2;
        const outside =
          Math.max(box.left - cx, 0, cx - box.left - box.width) + Math.max(box.top - cy, 0, cy - box.top - box.height);
        const cost =
          Math.abs(left - rect.left) + DOWN_WEIGHT * Math.abs(top - rect.top) + OUTSIDE_WEIGHT * outside;
        return { spot: { left, top, width, height }, cost };
      })
    )
    .sort((a, b) => a.cost - b.cost)
    .map(({ spot }) => spot);

  const covered = (spot: DisplayRect, gap: number) =>
    placed.reduce((sum, other) => sum + overlapArea(spot, other, gap), 0);

  return (
    spots.find((spot) => covered(spot, CLUSTER_GAP) === 0) ??
    spots.reduce((best, spot) => (covered(spot, 0) < covered(best, 0) ? spot : best))
  );
}

/** The shift of every cluster that has to move, by key. */
export function separateClusters(
  clusters: ToolCluster[],
  stageWidth: number,
  stageHeight: number
): Record<string, Shift> {
  const shifts: Record<string, Shift> = {};
  if (stageWidth <= 0 || stageHeight <= 0) return shifts;

  const placed: DisplayRect[] = [];
  // First settle everything that can stay, so a moved cluster never pushes
  // away one that was fine where it was. (Array#sort is stable.)
  const yielding = [...clusters]
    .sort((a, b) => a.area - b.area)
    .filter((cluster) => {
      if (placed.some((other) => overlapArea(cluster.rect, other, 0) > 0)) return true;
      placed.push(cluster.rect);
      return false;
    });

  for (const cluster of yielding) {
    const spot = nearestFree(cluster, stageWidth, stageHeight, placed);
    shifts[cluster.key] = { dx: spot.left - cluster.rect.left, dy: spot.top - cluster.rect.top };
    placed.push(spot);
  }

  return shifts;
}

export function shiftOf(shifts: Record<string, Shift>, key: string): Shift {
  return shifts[key] ?? NO_SHIFT;
}
