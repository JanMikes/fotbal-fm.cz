import { describe, expect, it } from 'vitest';
import { separateClusters, shiftOf, type ToolCluster } from '@/lib/social-export/icon-placement';

const STAGE = { width: 314, height: 392 };

function cluster(key: string, left: number, top: number, box: [number, number, number, number]): ToolCluster {
  const [boxLeft, boxTop, width, height] = box;
  return {
    key,
    rect: { left, top, width: 30, height: 30 },
    box: { left: boxLeft, top: boxTop, width, height },
    area: width * height,
  };
}

function overlaps(clusters: ToolCluster[]): number {
  const shifts = separateClusters(clusters, STAGE.width, STAGE.height);
  const rects = clusters.map(({ key, rect }) => {
    const { dx, dy } = shiftOf(shifts, key);
    return { left: rect.left + dx, top: rect.top + dy };
  });
  let count = 0;
  rects.forEach((a, i) =>
    rects.slice(i + 1).forEach((b) => {
      if (Math.abs(a.left - b.left) < 29.5 && Math.abs(a.top - b.top) < 29.5) count++;
    })
  );
  return count;
}

describe('separateClusters', () => {
  it('puts the photo’s tools next to those of the gradient covering it', () => {
    const shifts = separateClusters(
      [cluster('photo', 282, 4, [0, 0, 314, 392]), cluster('gradient', 282, 4, [0, 0, 314, 253])],
      STAGE.width,
      STAGE.height
    );

    expect(shifts).toEqual({ photo: { dx: -34, dy: 0 } });
  });

  it('leaves clusters that cover nothing where they are', () => {
    expect(
      separateClusters(
        [cluster('a', 100, 100, [20, 134, 110, 40]), cluster('b', 130, 100, [60, 134, 100, 40])],
        STAGE.width,
        STAGE.height
      )
    ).toEqual({});
  });

  it('spreads a crowd on one corner inside the stage', () => {
    const crowd = Array.from({ length: 12 }, (_, i) => cluster(`c${i}`, 282, 4, [i, 0, 314 - i, 392 - i]));
    expect(overlaps(crowd)).toBe(0);

    const shifts = separateClusters(crowd, STAGE.width, STAGE.height);
    for (const { key, rect } of crowd) {
      const { dx, dy } = shiftOf(shifts, key);
      expect(rect.left + dx).toBeGreaterThanOrEqual(0);
      expect(rect.left + dx + 30).toBeLessThanOrEqual(STAGE.width);
      expect(rect.top + dy).toBeGreaterThanOrEqual(0);
      expect(rect.top + dy + 30).toBeLessThanOrEqual(STAGE.height);
    }
  });

  it('still answers when nothing fits', () => {
    const tiny = [cluster('a', 0, 0, [0, 0, 30, 30]), cluster('b', 0, 0, [0, 0, 30, 30])];
    expect(separateClusters(tiny, 30, 30)).toEqual({ b: { dx: 0, dy: 0 } });
    expect(separateClusters(tiny, 0, 0)).toEqual({});
  });
});
