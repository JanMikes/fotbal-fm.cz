import { describe, it, expect } from 'vitest';
import type {
  TemplateInputDTO,
  TemplateVariantDTO,
  ImageFrameDTO,
} from '@/lib/social-export/api-types';
import type { InputFieldState } from '@/lib/social-export/field-rules';
import {
  computeGaps,
  computeLayout,
  computeTextFrames,
  computeTextLayout,
  measureWrappedTextHeight,
  type MeasurableText,
} from '@/lib/social-export/text-layout';

// ---------- Helpers ----------------------------------------------------------

function makeInput(overrides: Partial<TemplateInputDTO> = {}): TemplateInputDTO {
  return {
    id: 'inp-1',
    name: null,
    maxLength: null,
    locked: false,
    uppercase: false,
    description: null,
    hidable: false,
    frame: null,
    containerId: null,
    textStyle: null,
    richText: false,
    lists: false,
    listStyle: null,
    listCheckboxes: false,
    checklist: null,
    sampleValue: null,
    layerIndex: null,
    fontOptions: null,
    colorOptions: null,
    ...overrides,
  };
}

function makeVariant(overrides: Partial<TemplateVariantDTO> = {}): TemplateVariantDTO {
  return {
    id: 'var-1',
    dimension: '1:1',
    width: 1080,
    height: 1080,
    preset: null,
    thumbnailUrl: null,
    hasDefaultPreview: false,
    inputs: [],
    imageInputs: [],
    shapeInputs: [],
    containers: [],
    richTextOptions: null,
    groupMember: false,
    ...overrides,
  };
}

function frame(x: number, y: number, width: number, height: number): ImageFrameDTO {
  return { x, y, width, height };
}

const STYLE = { fontFamily: 'Arial', fontSize: 20, lineHeight: 1.2, charSpacing: 0 };

/** Plain-text projection of a measurable value (string or rich segments). */
function plainOf(value: MeasurableText): string {
  return typeof value === 'string' ? value : value.map((segment) => segment.text).join('');
}

/** Fake measurer: height = 10 per character (deterministic, no canvas). */
const measureByLength = (value: MeasurableText) => plainOf(value).length * 10;

// ---------- computeGaps / computeLayout (WBoostContainerLayout port) ----------

describe('computeGaps', () => {
  it('returns the designed vertical gaps between consecutive members', () => {
    const gaps = computeGaps([
      { designedTop: 100, designedHeight: 40 },
      { designedTop: 160, designedHeight: 30 },
      { designedTop: 200, designedHeight: 50 },
    ]);
    expect(gaps).toEqual([20, 10]);
  });

  it('returns no gaps for fewer than two members', () => {
    expect(computeGaps([])).toEqual([]);
    expect(computeGaps([{ designedTop: 5, designedHeight: 10 }])).toEqual([]);
  });
});

describe('computeLayout', () => {
  const designed = [
    { designedTop: 100, designedHeight: 40 },
    { designedTop: 160, designedHeight: 30 },
    { designedTop: 200, designedHeight: 50 },
  ];
  const gaps = computeGaps(designed);

  it('keeps designed tops when actual heights equal designed heights', () => {
    const members = designed.map((d) => ({
      designedTop: d.designedTop,
      actualHeight: d.designedHeight,
      hidden: false,
    }));
    const result = computeLayout(members, 300, gaps);
    expect(result.tops).toEqual([100, 160, 200]);
    expect(result.contentBottom).toBe(250);
    expect(result.overflowPx).toBe(0);
  });

  it('pushes members below a grown member down by the growth', () => {
    const members = [
      { designedTop: 100, actualHeight: 70, hidden: false }, // +30
      { designedTop: 160, actualHeight: 30, hidden: false },
      { designedTop: 200, actualHeight: 50, hidden: false },
    ];
    const result = computeLayout(members, 300, gaps);
    expect(result.tops).toEqual([100, 190, 230]);
  });

  it('collapses hidden members (null top, no space) while keeping gaps', () => {
    const members = [
      { designedTop: 100, actualHeight: 40, hidden: false },
      { designedTop: 160, actualHeight: 30, hidden: true },
      { designedTop: 200, actualHeight: 50, hidden: false },
    ];
    const result = computeLayout(members, 300, gaps);
    // Member 3 sits at member 1's bottom + its own designed gap (10).
    expect(result.tops).toEqual([100, null, 150]);
    expect(result.contentBottom).toBe(200);
  });

  it('anchors at the FIRST member designed top even when it is hidden', () => {
    const members = [
      { designedTop: 100, actualHeight: 40, hidden: true },
      { designedTop: 160, actualHeight: 30, hidden: false },
    ];
    const result = computeLayout(members, 300, gaps.slice(0, 1));
    expect(result.tops).toEqual([null, 100]);
  });

  it('reports overflow when the flow exceeds maxHeight', () => {
    const members = [
      { designedTop: 100, actualHeight: 120, hidden: false },
      { designedTop: 160, actualHeight: 90, hidden: false },
    ];
    const result = computeLayout(members, 150, [20]);
    // content: 100..220, +20 gap, 240..330 → bottom 330; limit 100+150=250.
    expect(result.contentBottom).toBe(330);
    expect(result.overflowPx).toBe(80);
  });
});

// ---------- computeTextFrames --------------------------------------------------

describe('computeTextFrames', () => {
  it('keeps the designed frame for locked inputs, empty values and missing textStyle', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'locked', locked: true, frame: frame(0, 0, 100, 30), textStyle: STYLE }),
        makeInput({ id: 'empty', frame: frame(0, 50, 100, 30), textStyle: STYLE }),
        makeInput({ id: 'no-style', frame: frame(0, 100, 100, 30) }),
      ],
    });
    const state: Record<string, InputFieldState> = {
      locked: { value: 'ignored', hidden: false },
      empty: { value: '', hidden: false },
      'no-style': { value: 'text', hidden: false },
    };
    const frames = computeTextFrames(variant, state, measureByLength);
    expect(frames['locked']).toEqual(frame(0, 0, 100, 30));
    expect(frames['empty']).toEqual(frame(0, 50, 100, 30));
    expect(frames['no-style']).toEqual(frame(0, 100, 100, 30));
  });

  it('re-measures the height of a filled input (uppercase + maxLength applied)', () => {
    const measured: string[] = [];
    const spy = (value: MeasurableText) => {
      measured.push(plainOf(value));
      return measureByLength(value);
    };
    const variant = makeVariant({
      inputs: [
        makeInput({
          id: 'a',
          uppercase: true,
          maxLength: 4,
          frame: frame(10, 20, 100, 30),
          textStyle: STYLE,
        }),
      ],
    });
    const frames = computeTextFrames(variant, { a: { value: 'abcdef', hidden: false } }, spy);
    expect(measured).toEqual(['ABCD']);
    expect(frames['a']).toEqual(frame(10, 20, 100, 40));
  });

  it('skips inputs without a frame', () => {
    const variant = makeVariant({
      inputs: [makeInput({ id: 'frameless', frame: null, textStyle: STYLE })],
    });
    const frames = computeTextFrames(variant, { frameless: { value: 'x', hidden: false } }, measureByLength);
    expect(frames['frameless']).toBeUndefined();
  });

  it('falls back to the designed height when measuring is unavailable', () => {
    const variant = makeVariant({
      inputs: [makeInput({ id: 'a', frame: frame(0, 0, 100, 30), textStyle: STYLE })],
    });
    const frames = computeTextFrames(variant, { a: { value: 'text', hidden: false } }, () => null);
    expect(frames['a']).toEqual(frame(0, 0, 100, 30));
  });

  it('reflows container members: growth pushes the members below down', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    // m1 measures 7 chars × 10 = 70 (designed 40, +30) → m2 shifts 160 → 190.
    const frames = computeTextFrames(
      variant,
      { m1: { value: 'seven!!', hidden: false }, m2: { value: '', hidden: false } },
      measureByLength
    );
    expect(frames['m1']).toEqual(frame(0, 100, 200, 70));
    expect(frames['m2']).toEqual(frame(0, 190, 200, 30));
  });

  it('collapses a hidden hidable member to a zero-height line at its flow position', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', hidable: true, containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    const frames = computeTextFrames(
      variant,
      { m1: { value: 'hidden text', hidden: true }, m2: { value: '', hidden: false } },
      measureByLength
    );
    // m2 anchors at the container top; m1 collapses onto m2's top.
    expect(frames['m2']).toEqual(frame(0, 100, 200, 30));
    expect(frames['m1']).toEqual(frame(0, 100, 200, 0));
  });

  it('ignores the hidden flag of a non-hidable member (render would too)', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', hidable: false, containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    const frames = computeTextFrames(
      variant,
      { m1: { value: '', hidden: true }, m2: { value: '', hidden: false } },
      measureByLength
    );
    expect(frames['m1']).toEqual(frame(0, 100, 200, 40));
    expect(frames['m2']).toEqual(frame(0, 160, 200, 30));
  });

  it('leaves a container with fewer than two framed members alone', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: null, textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    const frames = computeTextFrames(
      variant,
      { m1: { value: 'longer text here', hidden: false } },
      measureByLength
    );
    // Height still re-measured, but no reflow happens (y untouched).
    expect(frames['m1']).toEqual(frame(0, 100, 200, 160));
  });

  it('applies a uniform gap instead of the designed gaps when set', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 200, 200, 30), textStyle: STYLE }),
      ],
      containers: [
        { id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'], gap: 8 },
      ],
    });
    const frames = computeTextFrames(
      variant,
      { m1: { value: '', hidden: false }, m2: { value: '', hidden: false } },
      measureByLength
    );
    // Designed gap 60 is replaced by the uniform 8: m2 sits at 100+40+8.
    expect(frames['m2']).toEqual(frame(0, 148, 200, 30));
  });

  it('nested: child growth pushes the sibling section, overflow reports the root', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'h1', containerId: 's1', frame: frame(0, 10, 200, 20), textStyle: STYLE }),
        makeInput({ id: 't1', containerId: 's1', frame: frame(0, 40, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'h2', containerId: 's2', frame: frame(0, 120, 200, 20), textStyle: STYLE }),
        makeInput({ id: 't2', containerId: 's2', frame: frame(0, 150, 200, 30), textStyle: STYLE }),
      ],
      containers: [
        // Child maxHeight is tiny on purpose: nested bounds are NOT enforced.
        { id: 's1', maxHeight: 10, y: 10, memberInputIds: ['h1', 't1'], nested: true },
        { id: 's2', maxHeight: 70, y: 120, memberInputIds: ['h2', 't2'], nested: true },
        {
          id: 'p',
          maxHeight: 200,
          y: 10,
          memberInputIds: [],
          memberContainerIds: ['s1', 's2'],
        },
      ],
    });
    // t1 measures 9 chars × 10 = 90 (designed 30, +60) → section 1 bottom
    // 40+90=130; designed inter-section gap 120−70=50 → section 2 at 180.
    const layout = computeTextLayout(
      variant,
      {
        h1: { value: '', hidden: false },
        t1: { value: 'ninechars', hidden: false },
        h2: { value: '', hidden: false },
        t2: { value: '', hidden: false },
      },
      measureByLength
    );
    expect(layout.frames['h2']).toEqual(frame(0, 180, 200, 20));
    expect(layout.frames['t2']).toEqual(frame(0, 210, 200, 30));
    // Content bottom 240 > 10+200 → overflow 30 on the ROOT (children never).
    expect(layout.overflows).toEqual([{ containerId: 'p', overflowPx: 30 }]);
  });

  it('a container the user moved off the page is no overflow, unless it must stay on it', () => {
    const base = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 150, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'f1', containerId: 'below', frame: frame(0, 200, 200, 20), textStyle: STYLE }),
      ],
      containers: [
        { id: 'c', maxHeight: 200, y: 100, memberInputIds: ['m1', 'm2'] },
        { id: 'below', maxHeight: 200, y: 200, memberInputIds: ['f1'], follows: { containerId: 'c', gap: 20 } },
      ],
    });
    const state = { m1: { value: '', hidden: false }, m2: { value: '', hidden: false }, f1: { value: '', hidden: false } };
    const moved = (offCanvas: boolean) =>
      computeTextLayout(
        {
          ...base,
          movableElements: [
            {
              id: 'c', kind: 'container', name: null, frame: frame(0, 100, 200, 80), vertical: true, horizontal: false,
              limits: { up: null, down: null, left: null, right: null },
              range: { minX: 0, maxX: 0, minY: -180, maxY: 9000 }, offCanvas, memberIds: ['m1', 'm2'],
            },
          ],
        },
        state,
        measureByLength,
        { offsets: { c: { x: 0, y: base.height } } }
      ).overflows;
    // The attached block goes with it.
    expect(moved(true)).toEqual([]);
    expect(moved(false).map((o) => o.containerId).sort()).toEqual(['below', 'c']);
  });

  it('sibling push: a growing top-level container pushes the one below it', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'a', containerId: 'S1', frame: frame(0, 0, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'b', containerId: 'S2', frame: frame(0, 100, 200, 30), textStyle: STYLE }),
      ],
      containers: [
        { id: 'S1', maxHeight: 500, y: 0, memberInputIds: ['a'] },
        { id: 'S2', maxHeight: 500, y: 100, memberInputIds: ['b'] },
      ],
    });
    // a measures 4×10=40 → bottom 40 < 100 → whitespace absorbs, no move.
    let frames = computeTextFrames(
      variant,
      { a: { value: 'four', hidden: false }, b: { value: '', hidden: false } },
      measureByLength
    );
    expect(frames['b'].y).toBe(100);

    // a measures 15×10=150 → bottom 150 > 100 → b pushed to 150 (contact).
    frames = computeTextFrames(
      variant,
      { a: { value: 'fifteen chars!!', hidden: false }, b: { value: '', hidden: false } },
      measureByLength
    );
    expect(frames['b'].y).toBe(150);
  });

  it('sibling push honors spaceAfter and side-by-side columns never interact', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'a', containerId: 'S1', frame: frame(0, 0, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'b', containerId: 'S2', frame: frame(0, 100, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'c', containerId: 'COL', frame: frame(500, 20, 200, 30), textStyle: STYLE }),
      ],
      containers: [
        { id: 'S1', maxHeight: 500, y: 0, memberInputIds: ['a'], spaceAfter: 25 },
        { id: 'S2', maxHeight: 500, y: 100, memberInputIds: ['b'] },
        { id: 'COL', maxHeight: 500, y: 20, memberInputIds: ['c'] }, // x-disjoint column
      ],
    });
    const frames = computeTextFrames(
      variant,
      {
        a: { value: 'fifteen chars!!', hidden: false },
        b: { value: '', hidden: false },
        c: { value: '', hidden: false },
      },
      measureByLength
    );
    // b lands at S1 bottom (150) + spaceAfter 25.
    expect(frames['b'].y).toBe(175);
    // The disjoint column is untouched.
    expect(frames['c'].y).toBe(20);
  });

  it('reports canvas-bottom overflow on the container pushed off the page', () => {
    const variant = makeVariant({
      height: 300,
      inputs: [
        makeInput({ id: 'a', containerId: 'S1', frame: frame(0, 0, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'b', containerId: 'S2', frame: frame(0, 200, 200, 60), textStyle: STYLE }),
      ],
      containers: [
        { id: 'S1', maxHeight: 500, y: 0, memberInputIds: ['a'] },
        { id: 'S2', maxHeight: 500, y: 200, memberInputIds: ['b'], spaceAfter: 20 },
      ],
    });
    // a measures 25×10=250 → S2 pushed to 250; its content ends at 310, the
    // limit is 300−20=280 → overflow 30 reported on S2.
    const layout = computeTextLayout(
      variant,
      { a: { value: 'x'.repeat(25), hidden: false }, b: { value: '', hidden: false } },
      measureByLength
    );
    expect(layout.overflows).toEqual([{ containerId: 'S2', overflowPx: 30 }]);
  });
});

// ---------- rich runs -----------------------------------------------------------

describe('computeTextFrames with rich runs', () => {
  it('measures a styled rich value as segments (uppercase + maxLength applied)', () => {
    const seen: MeasurableText[] = [];
    const spy = (value: MeasurableText) => {
      seen.push(value);
      return measureByLength(value);
    };
    const variant = makeVariant({
      inputs: [
        makeInput({
          id: 'r',
          richText: true,
          uppercase: true,
          maxLength: 7,
          frame: frame(0, 0, 200, 30),
          textStyle: STYLE,
        }),
      ],
    });
    const frames = computeTextFrames(
      variant,
      {
        r: {
          value: 'hello you',
          hidden: false,
          runs: [
            { text: 'hello ', fontFamily: null, color: null, underline: false },
            { text: 'you', fontFamily: 'Rubik (Rubik Bold)', color: null, underline: false },
          ],
        },
      },
      spy
    );
    // Truncated to 7 code points ("hello y"), uppercased, family preserved per segment.
    expect(seen).toEqual([
      [
        { text: 'HELLO ', fontFamily: null },
        { text: 'Y', fontFamily: 'Rubik (Rubik Bold)' },
      ],
    ]);
    expect(frames['r']).toEqual(frame(0, 0, 200, 70));
  });

  it('treats unstyled runs as the plain value path', () => {
    const seen: MeasurableText[] = [];
    const spy = (value: MeasurableText) => {
      seen.push(value);
      return measureByLength(value);
    };
    const variant = makeVariant({
      inputs: [makeInput({ id: 'r', richText: true, frame: frame(0, 0, 200, 30), textStyle: STYLE })],
    });
    computeTextFrames(
      variant,
      {
        r: {
          value: 'plain',
          hidden: false,
          runs: [{ text: 'plain', fontFamily: null, color: null, underline: false }],
        },
      },
      spy
    );
    expect(seen).toEqual(['plain']);
  });
});

// ---------- computeTextLayout (overflow prediction) ----------------------------

describe('computeTextLayout', () => {
  it('predicts container overflow with the render tolerance and rounding', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 100, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    // m1: 12 chars → 120px (designed 40): flow = 100..220, gap 20, m2 240..270.
    // Limit = 100 + 100 = 200 → overflow 70.
    const { frames, overflows } = computeTextLayout(
      variant,
      { m1: { value: 'twelve chars', hidden: false }, m2: { value: '', hidden: false } },
      measureByLength
    );
    expect(frames['m2'].y).toBe(240);
    expect(overflows).toEqual([{ containerId: 'c', overflowPx: 70 }]);
  });

  it('reports no overflow when the flow fits', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    const { overflows } = computeTextLayout(
      variant,
      { m1: { value: 'ok', hidden: false }, m2: { value: '', hidden: false } },
      measureByLength
    );
    expect(overflows).toEqual([]);
  });

  it('hiding a member can resolve the overflow', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', hidable: true, containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 100, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    const { overflows } = computeTextLayout(
      variant,
      { m1: { value: 'twelve chars', hidden: true }, m2: { value: '', hidden: false } },
      measureByLength
    );
    expect(overflows).toEqual([]);
  });
});

// ---------- measureWrappedTextHeight (no canvas in the node test env) ---------

describe('measureWrappedTextHeight', () => {
  it('returns null when no canvas 2D context is available', () => {
    expect(measureWrappedTextHeight('text', 100, STYLE)).toBeNull();
  });
});

// ---------- List block stack (WBoostRichTextBlocks.layoutStack mirror) -------

describe('computeTextLayout with list lines', () => {
  const LIST_STYLE = {
    bullet: 'disc' as const,
    bulletImageUrl: null,
    indent: 20,
    itemSpacing: 5,
    blockSpacing: 10,
    checkboxImageUrl: null,
    checkboxCheckedImageUrl: null,
  };
  // fontSize 20 × 1.13 × (1.2 − 1)
  const LEADING = 20 * 1.13 * 0.2;

  function listInput(overrides: Partial<TemplateInputDTO> = {}): TemplateInputDTO {
    return makeInput({
      id: 'l',
      frame: frame(0, 0, 200, 50),
      textStyle: STYLE,
      richText: true,
      lists: true,
      listStyle: LIST_STYLE,
      listCheckboxes: true,
      ...overrides,
    });
  }

  function recordingMeasure() {
    const calls: { text: string; width: number }[] = [];
    const measure = (value: MeasurableText, width: number) => {
      calls.push({ text: plainOf(value), width });
      return plainOf(value).length * 10;
    };
    return { calls, measure };
  }

  it('stacks paragraph blocks and individually wrapped, indented list items', () => {
    const { calls, measure } = recordingMeasure();
    const variant = makeVariant({ inputs: [listInput()] });
    const { frames } = computeTextLayout(
      variant,
      { l: { value: 'ab\ncde\nf\ng', hidden: false, lines: ['p', 'ul', 'ul', 'p'] } },
      measure
    );
    expect(calls).toEqual([
      { text: 'ab', width: 200 },
      { text: 'cde', width: 180 },
      { text: 'f', width: 180 },
      { text: 'g', width: 200 },
    ]);
    // 20 +L | +10 block | 30 +L | +5 item | 10 +L | +10 block | 10 (no trailing L)
    const expected = 20 + LEADING + 10 + 30 + LEADING + 5 + 10 + LEADING + 10 + 10;
    expect(frames['l'].height).toBeCloseTo(expected, 6);
  });

  it('overlaps the elements by a negative background gap', () => {
    const { measure } = recordingMeasure();
    const background = {
      padding: { top: 4, right: 4, bottom: 4, left: 4 },
      gap: -6,
      fixedHeight: null,
    };
    const variant = makeVariant({ inputs: [listInput({ textStyle: { ...STYLE, background } })] });
    const { frames } = computeTextLayout(
      variant,
      { l: { value: 'ab\ncde\nf\ng', hidden: false, lines: ['p', 'ul', 'ul', 'p'] } },
      measure
    );
    expect(frames['l'].height).toBeCloseTo(20 - 6 + 10 + 30 - 6 + 5 + 10 - 6 + 10 + 10, 6);
  });

  it('re-joins consecutive paragraph lines into ONE paragraph block', () => {
    const { calls, measure } = recordingMeasure();
    const variant = makeVariant({ inputs: [listInput()] });
    computeTextLayout(
      variant,
      { l: { value: 'a\nb\nc', hidden: false, lines: ['p', 'p', 'ol'] } },
      measure
    );
    expect(calls).toEqual([
      { text: 'a\nb', width: 200 },
      { text: 'c', width: 180 },
    ]);
  });

  it('keeps checked and unchecked items in one checklist block (item spacing only)', () => {
    const { measure } = recordingMeasure();
    const variant = makeVariant({ inputs: [listInput()] });
    const { frames } = computeTextLayout(
      variant,
      { l: { value: 'ab\ncd', hidden: false, lines: ['cb', 'cbx'] } },
      measure
    );
    expect(frames['l'].height).toBeCloseTo(20 + LEADING + 5 + 20, 6);
  });

  it('measures styled runs per item with their face overrides', () => {
    const segments: MeasurableText[] = [];
    const variant = makeVariant({ inputs: [listInput()] });
    computeTextLayout(
      variant,
      {
        l: {
          value: 'ab\ncd',
          hidden: false,
          runs: [
            { text: 'ab\nc', fontFamily: 'Bold', color: null, underline: false },
            { text: 'd', fontFamily: null, color: null, underline: false },
          ],
          lines: ['ul', 'ul'],
        },
      },
      (value) => {
        segments.push(value);
        return 10;
      }
    );
    expect(segments).toEqual([
      [{ text: 'ab', fontFamily: 'Bold' }],
      [
        { text: 'c', fontFamily: 'Bold' },
        { text: 'd', fontFamily: null },
      ],
    ]);
  });

  it('ignores lines on an input without lists (one flowing text)', () => {
    const { calls, measure } = recordingMeasure();
    const variant = makeVariant({ inputs: [listInput({ lists: false, listStyle: null })] });
    computeTextLayout(
      variant,
      { l: { value: 'a\nb', hidden: false, lines: ['ul', 'ul'] } },
      measure
    );
    expect(calls).toEqual([{ text: 'a\nb', width: 200 }]);
  });

  it('ignores a stale structure whose line count no longer matches the value', () => {
    const { calls, measure } = recordingMeasure();
    const variant = makeVariant({ inputs: [listInput()] });
    computeTextLayout(
      variant,
      { l: { value: 'a\nb\nc', hidden: false, lines: ['ul', 'ul'] } },
      measure
    );
    expect(calls).toEqual([{ text: 'a\nb\nc', width: 200 }]);
  });
});

describe('computeTextLayout container parity fixes', () => {
  it('uses the designed gaps when the container gap is negative', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 200, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 300, y: 100, memberInputIds: ['m1', 'm2'], gap: -5 }],
    });
    const { frames } = computeTextLayout(
      variant,
      { m1: { value: 'x'.repeat(6), hidden: false }, m2: { value: '', hidden: false } },
      measureByLength
    );
    // m1 grows 40 → 60; designed gap 60 kept: m2 at 100 + 60 + 60.
    expect(frames['m2'].y).toBe(220);
  });

  it('skips a root container without a positive maxHeight (no reflow, no overflow)', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'm1', containerId: 'c', frame: frame(0, 100, 200, 40), textStyle: STYLE }),
        makeInput({ id: 'm2', containerId: 'c', frame: frame(0, 160, 200, 30), textStyle: STYLE }),
      ],
      containers: [{ id: 'c', maxHeight: 0, y: 100, memberInputIds: ['m1', 'm2'] }],
    });
    const { frames, overflows } = computeTextLayout(
      variant,
      { m1: { value: 'x'.repeat(20), hidden: false }, m2: { value: '', hidden: false } },
      measureByLength
    );
    expect(frames['m1']).toEqual(frame(0, 100, 200, 200));
    expect(frames['m2'].y).toBe(160);
    expect(overflows).toEqual([]);
  });
});

// ---------- repeatable rows + moved elements (WBoost 2026-11) ---------------

describe('computeTextLayout with repeatable rows and offsets', () => {
  // A root (gap 10) holding a row container R (two slots: R and R#1) and a footer text.
  const rows = () =>
    makeVariant({
      height: 1000,
      inputs: [
        makeInput({ id: 'a', frame: frame(0, 100, 200, 20), containerId: 'R' }),
        makeInput({ id: 'a#1', frame: frame(0, 130, 200, 20), containerId: 'R#1' }),
        makeInput({ id: 'foot', frame: frame(0, 160, 200, 20), containerId: 'root' }),
        makeInput({ id: 'free', frame: frame(500, 500, 100, 20) }),
      ],
      containers: [
        { id: 'root', maxHeight: 200, y: 100, memberInputIds: ['foot'], memberContainerIds: ['R', 'R#1'], gap: 10, spaceAfter: null, nested: false },
        { id: 'R', maxHeight: 20, y: 100, memberInputIds: ['a'], memberContainerIds: [], gap: null, spaceAfter: null, nested: true },
        { id: 'R#1', maxHeight: 20, y: 130, memberInputIds: ['a#1'], memberContainerIds: [], gap: null, spaceAfter: null, nested: true },
      ],
    });

  it('an inactive slot collapses like a hidden member (the footer moves up)', () => {
    const shown = computeTextLayout(rows(), {}, () => null);
    expect(shown.frames.foot.y).toBe(160);
    const one = computeTextLayout(rows(), {}, () => null, { hiddenIds: new Set(['a#1', 'R#1']) });
    expect(one.frames.foot.y).toBe(130);
    expect(one.frames['a#1'].height).toBe(0);
  });

  it('a moved top-level container takes its whole tree along (and overflows past the canvas bottom)', () => {
    const moved = computeTextLayout(rows(), {}, () => null, { offsets: { root: { x: 15, y: 40 } } });
    expect(moved.frames.a).toMatchObject({ x: 15, y: 140 });
    expect(moved.frames.foot).toMatchObject({ x: 15, y: 200 });
    expect(moved.frames.free).toMatchObject({ x: 500, y: 500 });

    const off = computeTextLayout(rows(), {}, () => null, { offsets: { root: { x: 0, y: 900 } } });
    expect(off.overflows[0]?.containerId).toBe('root');
  });

  it('a moved free text keeps its size at the new spot', () => {
    const moved = computeTextLayout(rows(), {}, () => null, { offsets: { free: { x: -20, y: 5 } } });
    expect(moved.frames.free).toEqual(frame(480, 505, 100, 20));
  });
});

// ---------- „Navázat pod“ (`follows`, WBoost 2026-11) ----------------------------

describe('computeTextLayout with attached containers (follows)', () => {
  /** One single-text top-level container per entry: [id, input id, designed top, designed height]. */
  function stack(
    rows: [string, string, number, number][],
    follows: Record<string, { containerId: string; gap: number } | null> = {},
    extra: { spaceAfter?: Record<string, number>; hidable?: string[] } = {}
  ): TemplateVariantDTO {
    return makeVariant({
      height: 2000,
      inputs: rows.map(([cid, iid, y, h]) =>
        makeInput({
          id: iid,
          containerId: cid,
          hidable: extra.hidable?.includes(iid) ?? false,
          frame: frame(0, y, 200, h),
          textStyle: STYLE,
        })
      ),
      containers: rows.map(([cid, iid, y]) => ({
        id: cid,
        maxHeight: 1000,
        y,
        memberInputIds: [iid],
        spaceAfter: extra.spaceAfter?.[cid] ?? null,
        follows: follows[cid] ?? null,
      })),
    });
  }
  /** Each value is `len` chars → measures len×10 px. */
  function fill(values: Record<string, number>, hidden: string[] = []): Record<string, InputFieldState> {
    return Object.fromEntries(
      Object.entries(values).map(([id, len]) => [id, { value: 'x'.repeat(len), hidden: hidden.includes(id) }])
    );
  }

  it('pulls the follower UP under a shrinking target (gap replaces the target spaceAfter)', () => {
    const variant = stack(
      [
        ['A', 'a', 0, 100],
        ['B', 'b', 200, 30],
      ],
      { B: { containerId: 'A', gap: 20 } },
      { spaceAfter: { A: 50 } }
    );
    // a = 50 px → A ends at 50; B lands at 50 + 20 (not + spaceAfter 50).
    const { frames, overflows } = computeTextLayout(variant, fill({ a: 5, b: 3 }), measureByLength);
    expect(frames['b'].y).toBe(70);
    expect(overflows).toEqual([]);
  });

  it('pushes the follower DOWN under a growing target', () => {
    const variant = stack(
      [
        ['A', 'a', 0, 100],
        ['B', 'b', 200, 30],
      ],
      { B: { containerId: 'A', gap: 20 } }
    );
    // a = 250 px → B at 270.
    const { frames } = computeTextLayout(variant, fill({ a: 25, b: 3 }), measureByLength);
    expect(frames['b'].y).toBe(270);
  });

  it('a fully hidden target hands over its own top (no gap)', () => {
    const variant = stack(
      [
        ['A', 'a', 40, 100],
        ['B', 'b', 200, 30],
      ],
      { B: { containerId: 'A', gap: 20 } },
      { hidable: ['a'] }
    );
    const { frames } = computeTextLayout(variant, fill({ a: 5, b: 3 }, ['a']), measureByLength);
    expect(frames['b'].y).toBe(40);
    expect(frames['a'].height).toBe(0);
  });

  it('chains: C below B below A', () => {
    const variant = stack(
      [
        ['A', 'a', 0, 100],
        ['B', 'b', 200, 30],
        ['C', 'c', 400, 30],
      ],
      { B: { containerId: 'A', gap: 10 }, C: { containerId: 'B', gap: 10 } }
    );
    // A ends 50 → B at 60, ends 90 → C at 100.
    const { frames } = computeTextLayout(variant, fill({ a: 5, b: 3, c: 3 }), measureByLength);
    expect(frames['b'].y).toBe(60);
    expect(frames['c'].y).toBe(100);
  });

  it('cuts a cycle: the link that closes the loop is dropped', () => {
    const variant = stack(
      [
        ['A', 'a', 0, 100],
        ['B', 'b', 200, 30],
      ],
      { A: { containerId: 'B', gap: 10 }, B: { containerId: 'A', gap: 10 } }
    );
    // Walking from A (A→B→A) cuts B→A: B stays designed (200, ends 230),
    // A — drawn above it — hangs below B at 240.
    const { frames } = computeTextLayout(variant, fill({ a: 5, b: 3 }), measureByLength);
    expect(frames['b'].y).toBe(200);
    expect(frames['a'].y).toBe(240);
  });

  it('an unlinked root between target and follower still pushes the follower', () => {
    const variant = stack(
      [
        ['A', 'a', 0, 100],
        ['M', 'm', 150, 40],
        ['B', 'b', 300, 30],
      ],
      { B: { containerId: 'A', gap: 10 } }
    );
    // A ends 50 (link would land B at 60), but M stays at 150 and ends 190 → B at 190.
    const { frames } = computeTextLayout(variant, fill({ a: 5, m: 4, b: 3 }), measureByLength);
    expect(frames['m'].y).toBe(150);
    expect(frames['b'].y).toBe(190);
  });

  it('a pulled-up follower can push roots designed below it; one drawn above its target never pushes the target', () => {
    const variant = stack(
      [
        ['F', 'f', 0, 30],
        ['T', 't', 100, 30],
        ['U', 'u', 200, 30],
      ],
      { F: { containerId: 'T', gap: 10 } }
    );
    // T is placed first and stays at 100 (ends 130); F lands at 140 and ends
    // at 200 (f = 60 px) → U stays at 200. f = 100 px → U pushed to 240.
    let { frames } = computeTextLayout(variant, fill({ f: 6, t: 3, u: 3 }), measureByLength);
    expect(frames['t'].y).toBe(100);
    expect(frames['f'].y).toBe(140);
    expect(frames['u'].y).toBe(200);
    ({ frames } = computeTextLayout(variant, fill({ f: 10, t: 3, u: 3 }), measureByLength));
    expect(frames['t'].y).toBe(100);
    expect(frames['u'].y).toBe(240);
  });

  it('reports canvas-bottom overflow on a follower pushed off the page', () => {
    const variant = { ...stack([['A', 'a', 0, 100], ['B', 'b', 200, 50]], { B: { containerId: 'A', gap: 20 } }), height: 400 };
    // a = 350 px → B at 370; b = 50 px → ends 420 > page 400 → overflow 20.
    const { overflows } = computeTextLayout(variant, fill({ a: 35, b: 5 }), measureByLength);
    expect(overflows).toEqual([{ containerId: 'B', overflowPx: 20 }]);
  });

  it('without (usable) follows the layout is unchanged: null, absent, unknown target, self link', () => {
    const rows: [string, string, number, number][] = [
      ['A', 'a', 0, 100],
      ['B', 'b', 200, 30],
    ];
    const state = fill({ a: 25, b: 3 });
    const base = computeTextLayout(stack(rows), state, measureByLength);
    // A grows to 250 → B pushed to 250 (contact, no pull-up when it shrinks).
    expect(base.frames['b'].y).toBe(250);
    const absent = stack(rows);
    for (const container of absent.containers) delete container.follows;
    for (const variant of [
      absent,
      stack(rows, { B: { containerId: 'nope', gap: 10 } }),
      stack(rows, { B: { containerId: 'B', gap: 10 } }),
    ]) {
      expect(computeTextLayout(variant, state, measureByLength)).toEqual(base);
    }
    // Shrinking A leaves an unlinked B at its designed top.
    expect(computeTextLayout(stack(rows), fill({ a: 5, b: 3 }), measureByLength).frames['b'].y).toBe(200);
  });
});

// ---------- minHeight (WBoost 2026-11) --------------------------------------------

describe('computeTextLayout with a container minHeight', () => {
  /** A (text a at 0, designed 100 tall, optional minHeight) above B (text b at 100). */
  function pair(
    minHeight: number | null,
    follows: { containerId: string; gap: number } | null = null
  ): TemplateVariantDTO {
    return makeVariant({
      height: 2000,
      inputs: [
        makeInput({ id: 'a', containerId: 'A', hidable: true, frame: frame(0, 0, 200, 100), textStyle: STYLE }),
        makeInput({ id: 'b', containerId: 'B', frame: frame(0, 100, 200, 30), textStyle: STYLE }),
      ],
      containers: [
        { id: 'A', maxHeight: 1000, y: 0, memberInputIds: ['a'], minHeight },
        { id: 'B', maxHeight: 1000, y: 100, memberInputIds: ['b'], follows },
      ],
    });
  }
  const state = (aChars: number, aHidden = false): Record<string, InputFieldState> => ({
    a: { value: 'x'.repeat(aChars), hidden: aHidden },
    b: { value: 'xxx', hidden: false },
  });

  it('floors a short flow: what follows starts no higher than top + minHeight', () => {
    // a = 50 px; without the floor B keeps its designed 100.
    expect(computeTextLayout(pair(null), state(5), measureByLength).frames['b'].y).toBe(100);
    // Floor 200 → A ends at 200 → B pushed to 200; a itself is not stretched.
    const { frames, overflows } = computeTextLayout(pair(200), state(5), measureByLength);
    expect(frames['b'].y).toBe(200);
    expect(frames['a']).toEqual(frame(0, 0, 200, 50));
    expect(overflows).toEqual([]);
  });

  it('has no effect when the content is taller than the floor', () => {
    // a = 300 px > 200 → B at 300, same as without a floor.
    expect(computeTextLayout(pair(200), state(30), measureByLength)).toEqual(
      computeTextLayout(pair(null), state(30), measureByLength)
    );
    expect(computeTextLayout(pair(200), state(30), measureByLength).frames['b'].y).toBe(300);
  });

  it('a fully hidden container stays collapsed (the floor does not apply)', () => {
    const { frames } = computeTextLayout(pair(200), state(5, true), measureByLength);
    expect(frames['b'].y).toBe(100);
    expect(frames['a']).toEqual(frame(0, 0, 200, 0));
  });

  it('an attached follower lands gap below the floor', () => {
    const { frames } = computeTextLayout(pair(200, { containerId: 'A', gap: 10 }), state(5), measureByLength);
    expect(frames['b'].y).toBe(210);
  });

  it('a nested floor grows its item in the parent (and the parent overflow)', () => {
    const variant = makeVariant({
      inputs: [
        makeInput({ id: 'k', containerId: 'K', frame: frame(0, 0, 200, 30), textStyle: STYLE }),
        makeInput({ id: 'p', containerId: 'P', frame: frame(0, 50, 200, 30), textStyle: STYLE }),
      ],
      containers: [
        { id: 'K', maxHeight: 10, y: 0, memberInputIds: ['k'], nested: true, minHeight: 100 },
        { id: 'P', maxHeight: 140, y: 0, memberInputIds: ['p'], memberContainerIds: ['K'] },
      ],
    });
    // K: k = 30 px, floored to 100; designed gap K→p = 20 → p at 120, ends
    // 150 > 0 + 140 → overflow 10 on the root.
    const layout = computeTextLayout(
      variant,
      { k: { value: 'xxx', hidden: false }, p: { value: 'xxx', hidden: false } },
      measureByLength
    );
    expect(layout.frames['p'].y).toBe(120);
    expect(layout.overflows).toEqual([{ containerId: 'P', overflowPx: 10 }]);
  });
});
