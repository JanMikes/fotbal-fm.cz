/**
 * Client-side mirror of the WBoost render's text layout, so the placeholder
 * boxes over the preview track the text the user actually typed instead of
 * freezing at the designed frames:
 *  - every editable text input's box height is re-measured from its current
 *    value (wrapped at `frame.width` with the input's Fabric `textStyle`);
 *  - container ("smart text area") members are then reflowed vertically with
 *    the same algorithm the render uses (WBoostContainerLayout), so longer
 *    text visibly pushes the members below it down and hidden members
 *    collapse — and the predicted `overflowPx` gates the download button
 *    BEFORE the render would 400.
 *
 * Measurement parity (mirrors Fabric 7 Textbox + WBoost's break-word patch —
 * canonical reference: brand-manuals `assets/editor/text_measure.js`): greedy
 * word wrap at `frame.width`, over-long words hard-break into grapheme
 * chunks, per-grapheme charSpacing (1/1000 em), line height
 * `fontSize × 1.13 × lineHeight` with the last line NOT lineHeight-multiplied
 * (Fabric's calcTextHeight). Rich-text runs may switch the font FAMILY per
 * segment (never the size) — a bold face wraps wider, so word widths are
 * summed per same-family piece. A value with list lines (`effectiveLines`)
 * measures as WBoost's block stack (rich_text_blocks.js layoutStack):
 * paragraph blocks at `frame.width`, list items at `frame.width − indent`,
 * item/block spacing, and the designed leading re-inserted between elements.
 *
 * Accuracy depends on the REAL fonts being loaded (`useWboostFonts` — the
 * project fonts endpoint + FontFace). Before they load, wrap points come from
 * a fallback face: the boxes are approximate and the overflow pre-check must
 * stay off. The server render stays authoritative either way.
 *
 * Client-safe; measurement degrades to the designed frames when no canvas 2D
 * context exists (SSR, tests).
 */

import type {
  ElementOffsets,
  ImageFrameDTO,
  ListLineType,
  ListStyleDTO,
  RichRunDTO,
  TemplateContainerDTO,
  TemplateInputDTO,
  TemplateVariantDTO,
  TextStyleDTO,
} from './api-types';
import { effectiveLines, type InputFieldState } from './field-rules';
import { fitLines } from './list-lines';
import { isStyled, plainText, truncateRuns } from './rich-text';
import { containerHiddenInputIds } from './container-hides';
import { deltas } from './element-move';

/** Fabric's Text._fontSizeMult — part of every line's height. */
const FONT_SIZE_MULT = 1.13;

/** One same-style piece of a measured value (rich runs switch the family). */
export interface TextSegment {
  text: string;
  /** Face family override ("Rubik (Rubik Bold)"), or null = the input's designed family. */
  fontFamily: string | null;
}

/** A measurable value: plain string, or rich segments in order. */
export type MeasurableText = string | TextSegment[];

export type MeasureTextHeight = (
  value: MeasurableText,
  boxWidth: number,
  style: TextStyleDTO
) => number | null;

// ---------------------------------------------------------------------------
// Wrapped-height measurement (offscreen canvas 2D, Fabric-compatible math)
// ---------------------------------------------------------------------------

let measureContext: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureContext === undefined) {
    measureContext =
      typeof document === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d');
  }
  return measureContext;
}

/** Quote the family unless it already carries quotes/commas (Fabric's rule). */
function fontDeclaration(family: string, fontSize: number): string {
  const quoted = /['",]/.test(family) ? family : `"${family}"`;
  return `${fontSize}px ${quoted}`;
}

interface StyledGrapheme {
  g: string;
  family: string;
}

function toStyledGraphemes(value: MeasurableText, baseFamily: string): StyledGrapheme[] {
  const segments: TextSegment[] =
    typeof value === 'string' ? [{ text: value, fontFamily: null }] : value;
  const graphemes: StyledGrapheme[] = [];
  for (const segment of segments) {
    const family = segment.fontFamily || baseFamily;
    for (const g of Array.from(segment.text)) {
      graphemes.push({ g, family });
    }
  }
  return graphemes;
}

/**
 * Width of a styled-grapheme list: same-family pieces measured together
 * (canvas kerning within a piece), plus charSpacing per grapheme — Fabric's
 * kernedWidth + charSpacing sum.
 */
function measureStyled(
  ctx: CanvasRenderingContext2D,
  graphemes: StyledGrapheme[],
  fontSize: number,
  spacingPerGrapheme: number
): number {
  if (graphemes.length === 0) return 0;
  let width = graphemes.length * spacingPerGrapheme;
  let piece = '';
  let pieceFamily = graphemes[0].family;
  for (const { g, family } of graphemes) {
    if (family !== pieceFamily) {
      ctx.font = fontDeclaration(pieceFamily, fontSize);
      width += ctx.measureText(piece).width;
      piece = '';
      pieceFamily = family;
    }
    piece += g;
  }
  ctx.font = fontDeclaration(pieceFamily, fontSize);
  width += ctx.measureText(piece).width;
  return width;
}

/** A wrap entry: one word (or break-word chunk) with the family of the join before it. */
interface WrapEntry {
  width: number;
  joinerFamily: string | null;
}

/**
 * Number of wrapped lines of one paragraph. Mirrors Fabric Textbox._wrapLine
 * (splitByGrapheme: false) fed through WBoost's break-word patch (words wider
 * than the box pre-sliced into greedily packed grapheme chunks).
 */
function wrapParagraphLineCount(
  ctx: CanvasRenderingContext2D,
  graphemes: StyledGrapheme[],
  boxWidth: number,
  style: TextStyleDTO
): number {
  const spacing = (style.fontSize * style.charSpacing) / 1000;

  // Fabric wordSplit (_wordJoiners); consecutive separators yield empty words,
  // which still contribute their joining space — keep them. Each separator's
  // own family prices the inter-word space of the following join.
  const words: StyledGrapheme[][] = [];
  const joinerFamilies: string[] = [];
  let current: StyledGrapheme[] = [];
  for (const grapheme of graphemes) {
    if (grapheme.g === ' ' || grapheme.g === '\t' || grapheme.g === '\r') {
      words.push(current);
      joinerFamilies.push(grapheme.family);
      current = [];
    } else {
      current.push(grapheme);
    }
  }
  words.push(current);

  // Break-word patch: pre-slice over-wide words into fitting chunks.
  const entries: WrapEntry[] = [];
  let largestWordWidth = 0;
  for (let w = 0; w < words.length; w += 1) {
    const word = words[w];
    let joinerFamily = w === 0 ? null : joinerFamilies[w - 1];
    const wordWidth = measureStyled(ctx, word, style.fontSize, spacing);
    if (wordWidth <= boxWidth || word.length <= 1) {
      entries.push({ width: wordWidth, joinerFamily });
      largestWordWidth = Math.max(largestWordWidth, wordWidth);
      continue;
    }
    let chunk: StyledGrapheme[] = [];
    let chunkWidth = 0;
    for (const grapheme of word) {
      const candidate = [...chunk, grapheme];
      const candidateWidth = measureStyled(ctx, candidate, style.fontSize, spacing);
      if (chunk.length > 0 && candidateWidth > boxWidth) {
        entries.push({ width: chunkWidth, joinerFamily });
        largestWordWidth = Math.max(largestWordWidth, chunkWidth);
        joinerFamily = null; // chunks pack full-width; no re-inserted space
        chunk = [grapheme];
        chunkWidth = measureStyled(ctx, chunk, style.fontSize, spacing);
      } else {
        chunk = candidate;
        chunkWidth = candidateWidth;
      }
    }
    if (chunk.length > 0) {
      entries.push({ width: chunkWidth, joinerFamily });
      largestWordWidth = Math.max(largestWordWidth, chunkWidth);
    }
  }

  // Fabric _wrapLine: greedy fill; a word's trailing charSpacing doesn't count
  // against the limit (the `- additionalSpace` compensation).
  const additionalSpace = spacing;
  const maxWidth = Math.max(boxWidth, largestWordWidth);
  let lines = 0;
  let lineWidth = 0;
  let infixWidth = 0;
  let lineJustStarted = true;
  for (let e = 0; e < entries.length; e += 1) {
    lineWidth += infixWidth + entries[e].width - additionalSpace;
    if (lineWidth > maxWidth && !lineJustStarted) {
      lines += 1;
      lineWidth = entries[e].width;
      lineJustStarted = true;
    } else {
      lineWidth += additionalSpace;
    }
    const nextJoiner = e + 1 < entries.length ? entries[e + 1].joinerFamily : null;
    infixWidth =
      nextJoiner === null
        ? 0
        : measureStyled(ctx, [{ g: ' ', family: nextJoiner }], style.fontSize, spacing);
    lineJustStarted = false;
  }
  if (entries.length > 0) lines += 1;
  return Math.max(1, lines);
}

/**
 * Height of `value` wrapped in a box `boxWidth` wide, per Fabric's
 * calcTextHeight: every line is `fontSize × 1.13 × lineHeight` except the last,
 * which is `fontSize × 1.13`. Returns null when measuring is impossible
 * (no canvas 2D context) — callers keep the designed height.
 */
export function measureWrappedTextHeight(
  value: MeasurableText,
  boxWidth: number,
  style: TextStyleDTO
): number | null {
  const ctx = getMeasureContext();
  if (!ctx || !(boxWidth > 0) || !(style.fontSize > 0)) return null;

  // „Pozadí textu“: the box holds the background (see TextStyleDTO.background).
  const background = style.background ?? null;
  if (background && background.fixedHeight != null && background.fixedHeight > 0) {
    return background.fixedHeight;
  }
  if (background) {
    boxWidth = Math.max(1, boxWidth - background.padding.left - background.padding.right);
  }

  const graphemes = toStyledGraphemes(value, style.fontFamily);

  // Paragraph split on newlines (Fabric's _reNewline); a stray \r acts as a
  // word joiner inside wrapParagraphLineCount.
  const paragraphs: StyledGrapheme[][] = [];
  let current: StyledGrapheme[] = [];
  for (const grapheme of graphemes) {
    if (grapheme.g === '\n') {
      paragraphs.push(current);
      current = [];
    } else {
      current.push(grapheme);
    }
  }
  paragraphs.push(current);

  let lineCount = 0;
  for (const paragraph of paragraphs) {
    lineCount += wrapParagraphLineCount(ctx, paragraph, boxWidth, style);
  }

  const fullLine = style.fontSize * FONT_SIZE_MULT * style.lineHeight;
  if (background) {
    const lane = background.padding.top + fullLine + background.padding.bottom;
    // A negative gap overlaps the bars; a line still advances by ≥ 1 px.
    return lane + Math.max(1, lane + background.gap) * (lineCount - 1);
  }
  const lastLine = style.fontSize * FONT_SIZE_MULT;
  return fullLine * (lineCount - 1) + lastLine;
}

// ---------------------------------------------------------------------------
// Container reflow (verbatim port of WBoostContainerLayout — the algorithm is
// an API contract shared by the render, the WBoost editor and consumers)
// ---------------------------------------------------------------------------

export interface DesignedMember {
  designedTop: number;
  designedHeight: number;
}

export interface FlowMember {
  designedTop: number;
  actualHeight: number;
  hidden: boolean;
}

export interface ContainerLayoutResult {
  /** New top per member, in flow order; null = hidden (occupies no space). */
  tops: (number | null)[];
  containerTop: number;
  contentBottom: number;
  /** > 0 when the flow does not fit maxHeight (the render would 400). */
  overflowPx: number;
}

/**
 * A usable uniform gap / spaceAfter: a finite number >= 0, else null (=
 * designed spacing / no clearance) — WBoostContainerLayout.normalizeGap.
 */
export function normalizeGap(gap: unknown): number | null {
  return typeof gap === 'number' && Number.isFinite(gap) && gap >= 0 ? gap : null;
}

/**
 * A usable `follows` link: {containerId: non-empty string ≠ self, gap: finite
 * ≥ 0 (else 0)} or null — WBoostContainerLayout.normalizeFollows.
 */
export function normalizeFollows(
  follows: unknown,
  selfId: string
): { containerId: string; gap: number } | null {
  if (!follows || typeof follows !== 'object') return null;
  const { containerId, gap } = follows as { containerId?: unknown; gap?: unknown };
  if (typeof containerId !== 'string' || containerId === '' || containerId === selfId) return null;
  return { containerId, gap: normalizeGap(gap) ?? 0 };
}

/** Designed vertical gaps between consecutive members; gaps[i] sits between i and i+1. */
export function computeGaps(members: DesignedMember[]): number[] {
  const gaps: number[] = [];
  for (let i = 1; i < members.length; i += 1) {
    const previous = members[i - 1];
    gaps.push(members[i].designedTop - (previous.designedTop + previous.designedHeight));
  }
  return gaps;
}

/**
 * Pure reflow: the first visible member anchors at the container top (designed
 * top of the FIRST member, hidden or not); every next visible member sits at
 * previousVisibleBottom + its own designed gap. Hidden members get a null top.
 */
export function computeLayout(
  members: FlowMember[],
  maxHeight: number,
  gaps: number[]
): ContainerLayoutResult {
  const tops: (number | null)[] = new Array(members.length).fill(null);
  if (members.length === 0) {
    return { tops, containerTop: 0, contentBottom: 0, overflowPx: 0 };
  }

  const containerTop = members[0].designedTop;
  let previousBottom: number | null = null;

  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    if (member.hidden) continue;
    const top: number =
      previousBottom === null ? containerTop : previousBottom + (gaps[i - 1] ?? 0);
    tops[i] = top;
    previousBottom = top + member.actualHeight;
  }

  const contentBottom = previousBottom === null ? containerTop : previousBottom;
  const overflowPx = Math.max(0, contentBottom - (containerTop + maxHeight));

  return { tops, containerTop, contentBottom, overflowPx };
}

// ---------------------------------------------------------------------------
// Per-variant frame computation (what the overlay consumes)
// ---------------------------------------------------------------------------

/**
 * The value the render would draw for this input, or null when the box keeps
 * its designed geometry: locked inputs always render their canvas default, and
 * an empty, non-hidden value is omitted from the payload (template default
 * text — whose extent IS the designed frame). Mirrors `buildRenderInputs` +
 * the server's ResolveTextOverrides (maxLength cap, uppercase). Rich values
 * with styled runs measure as segments (a bold face wraps wider).
 */
function renderedValue(
  input: TemplateInputDTO,
  fieldState: InputFieldState | undefined
): MeasurableText | null {
  if (input.locked) return null;
  if (input.richText && isStyled(fieldState?.runs)) {
    return renderedSegments(input, fieldState.runs);
  }


  let value = fieldState?.value ?? '';
  if (value === '') return null;
  if (input.maxLength != null && value.length > input.maxLength) {
    value = value.slice(0, input.maxLength);
  }
  return input.uppercase ? value.toUpperCase() : value;
}

/** Rich runs → the segments the render draws (maxLength cap, uppercase), null when empty. */
function renderedSegments(input: TemplateInputDTO, source: RichRunDTO[]): TextSegment[] | null {
  const runs = input.maxLength != null ? truncateRuns(source, input.maxLength) : source;
  const segments: TextSegment[] = runs.map((run) => ({
    text: input.uppercase ? run.text.toUpperCase() : run.text,
    fontFamily: run.fontFamily,
  }));
  return segments.some((segment) => segment.text !== '') ? segments : null;
}

/** One render block of a list value (WBoostRichTextBlocks.groupBlocks). */
type ListBlock =
  | { type: 'p'; segments: TextSegment[] }
  | { type: 'ul' | 'ol' | 'cb'; items: TextSegment[][] };

/**
 * Group per-line segments into blocks exactly like rich_text_blocks.js:
 * consecutive 'p' lines re-join (with their `\n`) into ONE paragraph,
 * consecutive same-type list lines form one list ('cb' and 'cbx' share a
 * block — a checklist mixes states).
 */
function groupListBlocks(segments: TextSegment[], lines: ListLineType[]): ListBlock[] {
  const perLine: TextSegment[][] = [[]];
  for (const segment of segments) {
    segment.text.split('\n').forEach((part, index) => {
      if (index > 0) perLine.push([]);
      if (part !== '') perLine[perLine.length - 1].push({ text: part, fontFamily: segment.fontFamily });
    });
  }

  const blocks: ListBlock[] = [];
  perLine.forEach((lineSegments, index) => {
    const lineType = lines[index] ?? 'p';
    const type = lineType === 'cbx' ? 'cb' : lineType;
    const last = blocks[blocks.length - 1];
    if (type === 'p') {
      if (last && last.type === 'p') {
        last.segments.push({ text: '\n', fontFamily: null }, ...lineSegments);
      } else {
        blocks.push({ type: 'p', segments: [...lineSegments] });
      }
    } else if (last && last.type === type) {
      last.items.push(lineSegments);
    } else {
      blocks.push({ type, items: [lineSegments] });
    }
  });
  return blocks;
}

/**
 * Height of a list value's block stack (WBoostRichTextBlocks.layoutStack):
 * a paragraph block wraps at `width`, each list item individually at
 * `width − indent`; `itemSpacing` between items, `blockSpacing` between
 * blocks, and the designed line leading `fontSize × 1.13 × (lineHeight − 1)`
 * re-inserted BETWEEN elements (each element is its own Fabric box, which
 * drops its last line's leading) — never after the last one. Null when any
 * element can't be measured.
 */
function measureListStack(
  blocks: ListBlock[],
  listStyle: ListStyleDTO | null,
  width: number,
  style: TextStyleDTO,
  measure: MeasureTextHeight
): number | null {
  const indent = Math.max(0, listStyle?.indent ?? 0);
  const itemSpacing = Math.max(0, listStyle?.itemSpacing ?? 0);
  const blockSpacing = Math.max(0, listStyle?.blockSpacing ?? 0);
  // „Pozadí textu“: every element carries its own lanes (WBoost's
  // layoutStack): items are full width and indent through their LEFT
  // padding, the background's gap replaces the leading, no fixed height.
  const background = style.background ?? null;
  const leading = background
    ? background.gap
    : Math.max(0, style.fontSize * FONT_SIZE_MULT * (style.lineHeight - 1));
  const itemWidth = background ? width : Math.max(10, width - indent);
  const withLeft = (left: number): TextStyleDTO => ({
    ...style,
    background: background
      ? { ...background, padding: { ...background.padding, left }, fixedHeight: null }
      : null,
  });
  const paragraphStyle = background ? withLeft(background.padding.left) : style;
  const itemStyle = background ? withLeft(background.padding.left + indent) : style;

  let y = 0;
  let bottom = 0;
  let elements = 0;
  for (let b = 0; b < blocks.length; b += 1) {
    const block = blocks[b];
    if (b > 0) y += blockSpacing;
    const parts = block.type === 'p' ? [block.segments] : block.items;
    for (let i = 0; i < parts.length; i += 1) {
      if (block.type !== 'p' && i > 0) y += itemSpacing;
      const height = measure(
        parts[i],
        block.type === 'p' ? width : itemWidth,
        block.type === 'p' ? paragraphStyle : itemStyle
      );
      if (height === null) return null;
      bottom = Math.max(bottom, y + height);
      // A negative background gap overlaps the elements (step ≥ 1 px).
      y += background ? Math.max(1, height + leading) : height + leading;
      elements += 1;
    }
  }
  if (elements === 0) return y;
  return background ? bottom : y - leading;
}

/**
 * Wrapped height of one input's current value: a list value (effective
 * `lines`) as a block stack, anything else as one wrapped text. Null =
 * keep the designed height (value omitted from the render, or unmeasurable).
 */
function measuredHeight(
  input: TemplateInputDTO,
  fieldState: InputFieldState | undefined,
  measure: MeasureTextHeight
): number | null {
  if (!input.frame || !input.textStyle || input.locked) return null;

  const lines = fieldState ? effectiveLines(input, fieldState) : null;
  if (fieldState && lines) {
    const runs: RichRunDTO[] =
      input.richText && isStyled(fieldState.runs)
        ? fieldState.runs
        : [{ text: fieldState.value ?? '', fontFamily: null, color: null, underline: false }];
    const capped = input.maxLength != null ? truncateRuns(runs, input.maxLength) : runs;
    const segments = renderedSegments(input, capped) ?? [];
    // A maxLength cut may drop lines: slice/pad like normalizeLines does.
    return measureListStack(
      groupListBlocks(segments, fitLines(plainText(capped), lines)),
      input.listStyle,
      input.frame.width,
      input.textStyle,
      measure
    );
  }

  const value = renderedValue(input, fieldState);
  if (value === null) return null;
  return measure(value, input.frame.width, input.textStyle);
}

/** Extra inputs of {@link computeTextLayout}. */
export interface TextLayoutOptions {
  /** Text ids treated as hidden regardless of their state (unused row slots). */
  hiddenIds?: ReadonlySet<string>;
  /** Moved elements of THIS variant (already clamped). */
  offsets?: ElementOffsets | null;
}

/**
 * The variant with its moved elements baked into the designed frames
 * (texts, image slots, shapes; a container key moves its whole tree). The
 * same deltas WBoost's render applies.
 */
export function applyOffsetsToVariant(
  variant: TemplateVariantDTO,
  offsets: ElementOffsets | null | undefined
): TemplateVariantDTO {
  if (!offsets || Object.keys(offsets).length === 0) return variant;
  const moves = deltas(variant.containers, offsets);
  if (Object.keys(moves).length === 0) return variant;
  const shift = <T extends { id: string; frame: ImageFrameDTO | null }>(field: T): T => {
    const delta = moves[field.id];
    return delta && field.frame
      ? { ...field, frame: { ...field.frame, x: field.frame.x + delta[0], y: field.frame.y + delta[1] } }
      : field;
  };
  return {
    ...variant,
    inputs: variant.inputs.map(shift),
    imageInputs: variant.imageInputs.map(shift),
    shapeInputs: (variant.shapeInputs ?? []).map(shift),
  };
}

/** One container whose predicted flow exceeds its maxHeight. */
export interface PredictedOverflow {
  containerId: string;
  overflowPx: number;
}

export interface TextLayoutResult {
  /** Live canvas-px frame per framed text input (measured + reflowed). */
  frames: Record<string, ImageFrameDTO>;
  /** Containers predicted to overflow, worst first. Trustworthy only with real fonts loaded. */
  overflows: PredictedOverflow[];
}

/**
 * Live canvas-px frames of every framed text input: designed frame, height
 * re-measured from the current value, container members reflowed (hidden ones
 * collapsed to a zero-height line at their flow position so their eye toggle
 * stays reachable). Inputs the render leaves at their default keep the
 * designed frame untouched. Also predicts each container's overflow — the
 * same number the render's `container_overflow` 400 would report.
 *
 * `measure` is injectable for tests; the default degrades to designed heights
 * when no canvas context is available.
 */
export function computeTextLayout(
  designedVariant: TemplateVariantDTO,
  state: Record<string, InputFieldState>,
  measure: MeasureTextHeight = measureWrappedTextHeight,
  options: TextLayoutOptions = {}
): TextLayoutResult {
  // Moved elements are BAKED into the designed geometry before the reflow —
  // WBoost's own order (expand rows, bake offsets, then lay out): a moved
  // top-level container anchors lower / pushes siblings / overflows the page.
  const variant = applyOffsetsToVariant(designedVariant, options.offsets);
  const frames: Record<string, ImageFrameDTO> = {};
  const overflows: PredictedOverflow[] = [];
  const inputById = new Map(variant.inputs.map((input) => [input.id, input]));
  // A switched-off hidable container hides its whole tree — its members
  // collapse exactly like hidden members (the render's expansion). Unused
  // repeatable-row slots (`hiddenIds`) collapse the same way.
  const containerHidden = new Set([
    ...containerHiddenInputIds(variant.containers, state),
    ...(options.hiddenIds ?? []),
  ]);

  for (const input of variant.inputs) {
    if (!input.frame) continue;
    const height = measuredHeight(input, state[input.id], measure) ?? input.frame.height;
    frames[input.id] = { ...input.frame, height };
  }

  // Container reflow — tree-aware since the WBoost nesting rework: a child
  // container flows inside its parent as ONE block and grows freely; only a
  // TOP-LEVEL container's maxHeight gates overflow (and the render 400 always
  // reports the top-level id). Uniform `gap` replaces the designed spacing of
  // that container. Decorative image members are not exposed by the API, so a
  // container using them mirrors approximately — the render is authoritative.
  interface FlowItem {
    kind: 'text' | 'container';
    id: string;
    designedTop: number;
    designedHeight: number;
    extTop?: number | null;
    height?: number;
    hidden?: boolean;
  }
  interface FlowNode {
    container: TemplateContainerDTO;
    items: FlowItem[];
    gaps: number[];
    anchorTop: number;
    contentBottom: number;
    /** Horizontal designed extent of the tree — sibling push only couples
     *  roots whose x-ranges overlap (columns never interact). */
    extLeft: number;
    extRight: number;
    /** Sibling collision-push offset resolved over the measured roots. */
    rootDelta: number;
    /** Px the user moved this root (or the one it follows) down off the page. */
    movedDown: number;
    /** Every flow item hidden (set by measureNode). */
    hidden: boolean;
    /** End of the flow BEFORE the minHeight floor (set by measureNode). */
    flowBottom: number;
  }

  const containerById = new Map(variant.containers.map((c) => [c.id, c]));
  const claimed = new Set<string>();
  for (const c of variant.containers) {
    for (const childId of c.memberContainerIds ?? []) {
      if (childId !== c.id && containerById.has(childId)) claimed.add(childId);
    }
  }

  const nodes = new Map<string, FlowNode>();
  const buildNode = (container: TemplateContainerDTO, visiting: Set<string>): FlowNode | null => {
    if (visiting.has(container.id)) return null; // cycle guard
    visiting.add(container.id);

    const items: FlowItem[] = [];
    let extLeft = Infinity;
    let extRight = -Infinity;
    for (const id of container.memberInputIds) {
      const frame = inputById.get(id)?.frame;
      if (frame && frames[id] != null) {
        items.push({ kind: 'text', id, designedTop: frame.y, designedHeight: frame.height });
        extLeft = Math.min(extLeft, frame.x);
        extRight = Math.max(extRight, frame.x + frame.width);
      }
    }
    for (const childId of container.memberContainerIds ?? []) {
      const child = childId !== container.id ? containerById.get(childId) : undefined;
      if (!child) continue;
      const childNode = buildNode(child, visiting);
      if (!childNode) continue;
      const bottom = Math.max(...childNode.items.map((i) => i.designedTop + i.designedHeight));
      items.push({
        kind: 'container',
        id: childId,
        designedTop: childNode.anchorTop,
        designedHeight: bottom - childNode.anchorTop,
      });
      extLeft = Math.min(extLeft, childNode.extLeft);
      extRight = Math.max(extRight, childNode.extRight);
    }
    visiting.delete(container.id);
    if (items.length === 0) return null;

    items.sort((a, b) => a.designedTop - b.designedTop);
    const node: FlowNode = {
      container,
      items,
      gaps: items.slice(1).map((item, i) => item.designedTop - (items[i].designedTop + items[i].designedHeight)),
      anchorTop: items[0].designedTop,
      contentBottom: items[0].designedTop,
      extLeft,
      extRight,
      rootDelta: 0,
      movedDown: 0,
      hidden: false,
      flowBottom: items[0].designedTop,
    };
    nodes.set(container.id, node);
    return node;
  };

  const measureNode = (node: FlowNode): { height: number; hidden: boolean } => {
    let previousBottom: number | null = null;
    node.items.forEach((item, i) => {
      if (item.kind === 'container') {
        const child = nodes.get(item.id)!;
        const measured = measureNode(child);
        item.height = measured.height;
        item.hidden = measured.hidden;
      } else {
        const input = inputById.get(item.id)!;
        item.height = frames[item.id].height;
        item.hidden = (input.hidable && (state[item.id]?.hidden ?? false)) || containerHidden.has(item.id);
      }
      if (item.hidden) {
        item.extTop = null;
        return;
      }
      const uniformGap = normalizeGap(node.container.gap);
      let gap = uniformGap !== null ? uniformGap : (node.gaps[i - 1] ?? 0);
      // A nested child's spaceAfter floors the parent-flow gap after it.
      const previousItem = node.items[i - 1];
      if (previousItem?.kind === 'container') {
        const previousChild = containerById.get(previousItem.id);
        const childSpaceAfter = normalizeGap(previousChild?.spaceAfter);
        if (childSpaceAfter !== null) {
          gap = Math.max(gap, childSpaceAfter);
        }
      }
      item.extTop = previousBottom === null ? node.anchorTop : previousBottom + gap;
      previousBottom = item.extTop + (item.height ?? 0);
    });
    node.contentBottom = previousBottom ?? node.anchorTop;
    node.hidden = node.items.every((item) => item.hidden);
    node.flowBottom = node.contentBottom;
    // `minHeight` (WBoost 2026-11): a visible container takes at least that
    // much space from its anchor, so what follows (the parent's next item, a
    // pushed or attached root, the page bottom) starts no higher. A collapsed
    // one stays collapsed.
    const minHeight = normalizeGap(node.container.minHeight);
    if (!node.hidden && minHeight !== null) {
      node.contentBottom = Math.max(node.contentBottom, node.anchorTop + minHeight);
    }
    return {
      height: node.contentBottom - node.anchorTop,
      hidden: node.hidden,
    };
  };

  /** Final text tops across the tree, in flow order (null = hidden). */
  const commitNode = (node: FlowNode, delta: number, out: { id: string; top: number | null }[]) => {
    for (const item of node.items) {
      if (item.hidden || item.extTop == null) {
        if (item.kind === 'text') out.push({ id: item.id, top: null });
        else commitHiddenNode(nodes.get(item.id)!, out);
        continue;
      }
      if (item.kind === 'container') {
        const child = nodes.get(item.id)!;
        commitNode(child, item.extTop + delta - child.anchorTop, out);
      } else {
        out.push({ id: item.id, top: item.extTop + delta });
      }
    }
  };
  const commitHiddenNode = (node: FlowNode, out: { id: string; top: number | null }[]) => {
    for (const item of node.items) {
      if (item.kind === 'text') out.push({ id: item.id, top: null });
      else commitHiddenNode(nodes.get(item.id)!, out);
    }
  };

  const rootNodes: FlowNode[] = [];
  for (const container of variant.containers) {
    if (claimed.has(container.id) || container.nested === true) continue;
    // WBoost prepareFabricContainers: a root without a positive maxHeight
    // is not a flow at all (its members stay at their designed tops).
    if (!(container.maxHeight > 0)) continue;
    const node = buildNode(container, new Set());
    if (node) {
      measureNode(node);
      rootNodes.push(node);
    }
  }

  // Root placement over the measured roots, in designed-top order — a
  // FOLLOWER right after its target (WBoost applyFabricLayout "Root
  // placement"; links resolved first, cycles / unknown targets = no link):
  //  - „Navázat pod“ (`follows`): the follower lands `gap` below its target's
  //    ACTUAL content bottom — pulled up AND pushed down; a fully collapsed
  //    target hands over its own top (no gap).
  //  - Sibling collision-push: a root never runs into the content of a root
  //    designed above it (x-overlapping) — push-down only (whitespace absorbs
  //    growth first), the pushing root's spaceAfter as clearance (min
  //    enforced at designed positions too). A follower ignores its own target
  //    here (the link's gap governs) but is still pushed by the others.
  const rootById = new Map(rootNodes.map((node) => [node.container.id, node]));
  const followGap = new Map<FlowNode, number>();
  const targetOf = new Map<FlowNode, FlowNode>();
  for (const node of rootNodes) {
    const follows = normalizeFollows(node.container.follows, node.container.id);
    const target = follows ? rootById.get(follows.containerId) : undefined;
    if (follows && target && target !== node) {
      targetOf.set(node, target);
      followGap.set(node, follows.gap);
    }
  }
  // Break cycles: walk each chain, cut the link that closes a loop.
  for (const node of rootNodes) {
    const seen = new Set([node]);
    let current = node;
    while (targetOf.has(current)) {
      const next = targetOf.get(current)!;
      if (seen.has(next)) {
        targetOf.delete(current);
        break;
      }
      seen.add(next);
      current = next;
    }
  }

  // The user's own move past the bottom edge is not overflow (WBoost
  // container_layout.js `movedDown`) — when the element may leave the canvas.
  const movedDownOf = (id: string): number =>
    variant.movableElements?.find((element) => element.id === id)?.offCanvas === true
      ? Math.max(0, options.offsets?.[id]?.y ?? 0)
      : 0;

  const placed: FlowNode[] = [];
  const placedSet = new Set<FlowNode>();
  const place = (node: FlowNode): void => {
    if (placedSet.has(node)) return;
    placedSet.add(node);
    const target = targetOf.get(node) ?? null;
    if (target) place(target);

    let delta = target ? -Infinity : 0;
    placed.forEach((other) => {
      if (other === target || other.anchorTop > node.anchorTop) return;
      const xOverlap =
        Math.min(other.extRight, node.extRight) - Math.max(other.extLeft, node.extLeft);
      if (!(xOverlap > 0)) return;
      const clearance =
        normalizeGap(other.container.spaceAfter) ?? 0;
      delta = Math.max(delta, other.contentBottom + other.rootDelta + clearance - node.anchorTop);
    });
    if (target) {
      const landing = target.hidden
        ? target.anchorTop + target.rootDelta
        : target.contentBottom + target.rootDelta + (followGap.get(node) ?? 0);
      delta = Math.max(delta, landing - node.anchorTop);
    } else {
      delta = Math.max(0, delta);
    }
    node.rootDelta = delta;
    node.movedDown = target ? target.movedDown : movedDownOf(node.container.id);
    placed.push(node);
  };
  [...rootNodes].sort((a, b) => a.anchorTop - b.anchorTop).forEach(place);

  for (const node of rootNodes) {
    const delta = node.rootDelta;
    const flow: { id: string; top: number | null }[] = [];
    commitNode(node, delta, flow);

    flow.forEach((entry, i) => {
      if (!frames[entry.id]) return;
      if (entry.top !== null) {
        frames[entry.id] = { ...frames[entry.id], y: entry.top };
      } else {
        const nextVisible = flow.slice(i + 1).find((e) => e.top !== null);
        frames[entry.id] = {
          ...frames[entry.id],
          // The raw end of the flow — a collapsed trailing line sits where
          // the last visible text ends, not at the minHeight floor.
          y: nextVisible?.top ?? node.flowBottom + delta,
          height: 0,
        };
      }
    });

    // Overflow = own maxHeight excess, or content ending below the canvas
    // bottom minus spaceAfter (a pushed section falling off the page).
    // Mirror the render's rounding (template_variant_render.html.twig) and
    // its 0.5px tolerance used by the WBoost fill overlay.
    const finalBottom = node.contentBottom + delta;
    const clearance =
      normalizeGap(node.container.spaceAfter) ?? 0;
    const overflowPx = Math.max(
      finalBottom - (node.anchorTop + delta + node.container.maxHeight),
      finalBottom - node.movedDown - (variant.height - clearance)
    );
    if (overflowPx > 0.5) {
      overflows.push({
        containerId: node.container.id,
        overflowPx: Math.round(overflowPx * 100) / 100,
      });
    }
  }

  overflows.sort((a, b) => b.overflowPx - a.overflowPx);

  return { frames, overflows };
}

/** Frames-only view of `computeTextLayout` (kept for callers that ignore overflow). */
export function computeTextFrames(
  variant: TemplateVariantDTO,
  state: Record<string, InputFieldState>,
  measure: MeasureTextHeight = measureWrappedTextHeight
): Record<string, ImageFrameDTO> {
  return computeTextLayout(variant, state, measure).frames;
}
