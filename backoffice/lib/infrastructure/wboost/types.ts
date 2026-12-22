/**
 * Raw types for the WBoost Brand-Manuals API responses.
 *
 * These mirror the JSON the external API returns verbatim (including nullable
 * fields that are intentionally kept). Do NOT expose these directly to the
 * frontend — map them to the DTOs in `lib/social-export/api-types.ts` first
 * (the service rewrites absolute `localhost` URLs to safe proxy URLs).
 */

/** A single placeholder input on a template variant. Bind by `id` (UUID), never by `name`. */
export interface WboostRawInput {
  /** UUID — the KEY used in the export `inputs` payload. */
  id: string;
  /** Human-readable, usually Czech. Nullable and NOT unique. */
  name: string | null;
  /** Nullable max character length; enforced by the API (over-length → 400). */
  maxLength: number | null;
  /** Locked inputs cannot be addressed — they always render their canvas default. */
  locked: boolean;
  /** When true the value is uppercased on render. */
  uppercase: boolean;
  /** Nullable help text / placeholder. */
  description: string | null;
  /** When true the element may be hidden via `{ hide: true }`. */
  hidable: boolean;
  /**
   * Designer frame (the textbox bounding box) in canvas px; `null` when the
   * textbox can't be located on the canvas. May be absent on older payloads.
   * For container members this is the DESIGNED position — the render may move
   * the box vertically per the fill (see `WboostRawContainer`).
   */
  frame?: WboostRawFrame | null;
  /**
   * Id of the container (see `WboostRawVariant.containers`) this input reflows
   * inside, or null for an independent input. May be absent on older payloads.
   */
  containerId?: string | null;
  /**
   * Fabric text metrics of the box (wrap width = `frame.width`) — only needed
   * to re-measure wrapped text height client-side. May be absent on older payloads.
   */
  textStyle?: WboostRawTextStyle | null;
  /**
   * True → the export accepts a rich `{ runs }` value for this input (font
   * face / color / underline). May be absent on older payloads.
   */
  richText?: boolean;
  /**
   * Stacking position of the input's object on the variant canvas (0 =
   * backmost, higher = painted on top). Shares ONE index space with
   * `imageInputs[].layerIndex`; values may have gaps (decorative objects
   * occupy positions too). Null when the object can't be located; may be
   * absent on older payloads.
   */
  layerIndex?: number | null;
  /**
   * True → the rich envelope may carry per-line list types
   * (`lines: ["p","ul","ol",...]`) and the export renders the value as a
   * block stack. May be absent on older payloads.
   */
  lists?: boolean;
  /** Resolved list styling; present exactly when `lists` is true. */
  listStyle?: WboostRawListStyle | null;
  /**
   * True (implies `lists`) → `lines` may also carry checkbox item types
   * ('cb' unchecked / 'cbx' checked). May be absent on older payloads.
   */
  listCheckboxes?: boolean;
  /**
   * Non-null → this input is a DEDICATED checklist component: render a
   * fixed per-item editor (row = checkbox + text) honoring the capability
   * flags instead of a free WYSIWYG. May be absent on older payloads.
   */
  checklist?: {
    toggle: boolean;
    editText: boolean;
    addItems: boolean;
    removeItems: boolean;
  } | null;
  /**
   * The faces THIS input may be filled in (designed font first): non-null →
   * the user may switch fonts — the per-input whitelist for a rich run's
   * `fontFamily` and for the value-level `fontFamily`. Null = no choice.
   * May be absent on older payloads.
   */
  fontOptions?: WboostRawRichTextFontOption[] | null;
  /**
   * Rich inputs: the colours a run may carry. Null = any hex (brand swatches
   * are suggestions), an empty list = the colour cannot be changed at all,
   * a list = only these swatches (lowercase `#rrggbb`). A colour outside it
   * is a 400 `color_not_allowed`. May be absent on older payloads.
   */
  colorOptions?: string[] | null;
  /**
   * "Vzorový text" — the admin's default fill the render falls back to when
   * the input is OMITTED from the export payload (an explicit "" suppresses
   * it). Same wire format the export accepts (plain string or the
   * `{"runs","lines"}` envelope). May be absent on older payloads.
   */
  sampleValue?: string | null;
}

/**
 * RESOLVED list styling of a lists-enabled rich input (defaults already
 * derived server-side — never re-derive). Distances are canvas px in the
 * input's `frame` space; `bulletImageUrl` is non-null only for
 * `bullet: "image"` (numbered items always render their ordinal).
 */
export interface WboostRawListStyle {
  bullet: 'disc' | 'dash' | 'check' | 'image';
  bulletImageUrl: string | null;
  indent: number;
  itemSpacing: number;
  blockSpacing: number;
  /**
   * Checkbox state art for 'cb'/'cbx' items (inputs with `listCheckboxes`);
   * null = the default drawn checkbox (rounded square in the item's text
   * color, checked with a white check). May be absent on older payloads.
   */
  checkboxImageUrl?: string | null;
  checkboxCheckedImageUrl?: string | null;
}

/** One pickable font face for rich-text inputs (faces are standalone families). */
export interface WboostRawRichTextFontOption {
  /** The exact fontFamily string a rich run must carry. */
  family: string;
  fontName: string;
  faceName: string;
  weight: number;
  style: string;
  /** Absolute store URL of the font file (host may be `localhost` in dev — proxy it). */
  url: string;
}

/** Fonts whitelist + brand color swatches for a variant's rich-text inputs. */
export interface WboostRawRichTextOptions {
  fonts: WboostRawRichTextFontOption[];
  /** Lowercase `#rrggbb`, the project palette in palette order. Suggestions, not a whitelist. */
  colors: string[];
}

/**
 * One project font face from `GET /api/projects/{projectId}/fonts` — the same
 * shape as the rich-text option, but covering EVERY uploaded face of the
 * project (fonts for client-side text measurement, not just rich whitelists).
 * The endpoint may be absent on older API deploys (404).
 */
export type WboostRawProjectFont = WboostRawRichTextFontOption;

/** Fabric text metrics of one text input. */
export interface WboostRawTextStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  charSpacing: number;
  /** Horizontal alignment (left|center|right|justify); absent on older API deploys. */
  textAlign?: string;
}

/**
 * A "smart text area": its member inputs reflow vertically at render time —
 * longer text pushes the members below it down, hidden members collapse, and
 * the flow is bounded by `maxHeight` px measured from `y` downward (canvas
 * px). An export whose container content can't fit responds 400 with
 * `code: "container_overflow"`.
 */
export interface WboostRawContainer {
  id: string;
  maxHeight: number;
  /** Container top = highest designed member in its tree (canvas px). */
  y: number;
  /** Fillable member input UUIDs in flow order (top → bottom). */
  memberInputIds: string[];
  /** Nested child container ids; absent on pre-nesting API deploys. */
  memberContainerIds?: string[];
  /** Uniform flow spacing (px) or null = designed gaps; absent on older deploys. */
  gap?: number | null;
  /** Guaranteed clearance below (push landing + canvas-bottom margin); null = 0. */
  spaceAfter?: number | null;
  /**
   * „Navázat pod“ (2026-11): a TOP-LEVEL container attached `gap` px below
   * another top-level container's actual content bottom. Null/absent = free.
   */
  follows?: WboostRawContainerFollows | null;
  /** Visible flow takes at least this many px from its top (2026-11); null = none. */
  minHeight?: number | null;
  /** True → nested inside a parent (its own maxHeight is not enforced). */
  nested?: boolean;
  /**
   * True → the user may hide the WHOLE container with one toggle
   * (`inputs[<container id>] = { hide: true }`). Absent before 2026-11.
   */
  hidable?: boolean;
  /** The toggle's label; null/absent = unnamed ("Skupina prvků N"). */
  name?: string | null;
  /** Fillable IMAGE slots flowing in this container (2026-11); absent → []. */
  memberImageInputIds?: string[];
  /** Non-null → a repeatable row (`variants[].repeatableRows`). */
  repeat?: WboostRawRepeatSpec | null;
  /** Repeatable rows only: designed estimate of how many rows fit. */
  fitsRows?: number | null;
}

export interface WboostRawContainerFollows {
  containerId: string;
  gap: number;
}

export interface WboostRawRepeatSpec {
  max: number;
  min: number;
  default: number;
}

/** `variants[].repeatableRows[]` (WBoost 2026-11, consumer-prompt "Repeatable rows"). */
export interface WboostRawRepeatableRow {
  containerId: string;
  parentContainerId: string | null;
  name: string | null;
  repeat: WboostRawRepeatSpec;
  fitsRows: number | null;
  members: { id: string; kind: 'text' | 'image' | 'shape' | 'container'; name: string | null }[];
  slots: { index: number; containerId: string; ids: Record<string, string> }[];
}

/** `variants[].movableElements[]` (WBoost 2026-11, consumer-prompt "Movable elements"). */
export interface WboostRawMovableElement {
  id: string;
  kind: 'text' | 'shape' | 'image' | 'container';
  name: string | null;
  frame: WboostRawFrame | null;
  vertical: boolean;
  horizontal: boolean;
  limits: { up: number | null; down: number | null; left: number | null; right: number | null };
  range: { minX: number; maxX: number; minY: number; maxY: number };
  offCanvas?: boolean;
  memberIds: string[];
}

/** A rectangle in the variant's canvas pixel space. */
export interface WboostRawFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One gallery folder an image slot may pick from / upload into. */
export interface WboostRawPlaceholderDirectory {
  id: string;
  name: string;
}

/**
 * A single image placeholder slot on a template variant. The designer drew a
 * fixed `frame`; the end-user picks (or uploads) a picture that is placed
 * object-contain + centered inside it, optionally moved/zoomed/rotated within
 * the limits the designer set. Bind by `id` (UUID), never by `name`.
 */
export interface WboostRawImageInput {
  /** UUID — the KEY used in the export `images` payload. */
  id: string;
  /** Human-readable label. Nullable and NOT unique. */
  name: string | null;
  /** Nullable help text. */
  description: string | null;
  /** User may pan the picture in the frame. */
  allowMove: boolean;
  /** User may zoom (uniform scale). */
  allowResize: boolean;
  /** User may rotate. */
  allowRotate: boolean;
  /** Offer a "hide this slot" toggle (sent as `{ hide: true }`). */
  hidable: boolean;
  /** Raw designer allow-list ([] = unrestricted). Prefer `directories`. */
  allowedDirectoryIds: string[];
  /**
   * RESOLVED upload/pick folders with display names (the empty allow-list is
   * already expanded, deleted folders dropped). These are the valid
   * `directoryId` upload targets. May be absent on older payloads.
   */
  directories?: WboostRawPlaceholderDirectory[];
  /**
   * True for unrestricted slots: the gallery ROOT is also a valid pick source
   * and upload target (upload with no `directoryId` stores into the root).
   * May be absent on older payloads.
   */
  includesRoot?: boolean;
  /** Designer frame in canvas px; `null` only for malformed variants. */
  frame: WboostRawFrame | null;
  /** Stand-in shown if the slot is left empty. Absolute URL at the store host; nullable. */
  defaultImageUrl: string | null;
  /**
   * Stacking position of the slot's object on the variant canvas — one index
   * space with `inputs[].layerIndex` (see there). Null when the object can't
   * be located; may be absent on older payloads.
   */
  layerIndex?: number | null;
  /**
   * True = this slot is the variant's BACKGROUND layer: `frame` is the full
   * canvas rect, the picture is COVER-fitted over it anchored top-left
   * (overflow crops bottom-right), and NO transform is accepted — the `allow*`
   * flags are always false; the export payload must be the shorthand image id
   * or `{ imageId }` (plus `{ hide: true }` when hidable). May be absent on
   * older payloads (→ false).
   */
  isBackground?: boolean;
  /** Container this slot flows in (2026-11); null = free-standing; absent on older deploys. */
  containerId?: string | null;
}

/** One renderable variant (a specific dimension/ratio) of a template. */
export interface WboostRawVariant {
  /** UUID — used to build the preview/export URL. Unique per variant. */
  id: string;
  /**
   * Label for the variant chooser: a ratio like "1:1" / "9:16" / "4:5" for
   * social formats, or a human size label like "210 × 297 mm" for print /
   * free-form variants (post template-modules merge).
   */
  dimension: string;
  width: number;
  height: number;
  /**
   * '1:1' | '4:5' | '9:16' when the variant is a social format, null for
   * print / free-form sizes. May be absent on older payloads.
   */
  preset?: string | null;
  /** Designer unit ('px' | 'mm' | 'cm'). May be absent on older payloads. */
  unit?: string;
  /** Width in `unit` units. May be absent on older payloads. */
  unitWidth?: number;
  /** Height in `unit` units. May be absent on older payloads. */
  unitHeight?: number;
  /** Nullable cached DEFAULT render (zero user input). Absolute URL at the store host. */
  previewImageUrl: string | null;
  /** Thumbnail / background. Absolute URL at the store host (localhost:19000). */
  backgroundImageUrl: string | null;
  /** Absolute export URL at the API host — DO NOT POST verbatim; rebuild from apiBase + id. */
  exportUrl: string | null;
  inputs: WboostRawInput[];
  /** Image placeholder slots. Empty when the variant has none; may be absent on older payloads. */
  imageInputs?: WboostRawImageInput[];
  /** Containers ("smart text areas"). May be absent on older payloads. */
  containers?: WboostRawContainer[];
  /**
   * Fonts + swatches for rich-text inputs. Null/absent unless some input has
   * `richText: true`.
   */
  richTextOptions?: WboostRawRichTextOptions | null;
  /** True = member dimension of the template's group. Absent on older deploys. */
  groupMember?: boolean;
  /** Shapes the user may recolour (`shapeColors` on render). Absent on older deploys. */
  shapeInputs?: WboostRawShapeInput[];
  /** Repeatable rows. Absent before 2026-11. */
  repeatableRows?: WboostRawRepeatableRow[];
  /** Movable elements. Absent before 2026-11. */
  movableElements?: WboostRawMovableElement[];
}

/** A shape the designer opened up for recolouring (`variants[].shapeInputs[]`). */
export interface WboostRawShapeInput {
  /** UUID — the KEY used in the render `shapeColors` payload. */
  id: string;
  name: string | null;
  /** What one colour repaints. */
  target: 'fill' | 'stroke' | 'both';
  /** The designed colour (= colorOptions[0]). */
  defaultColor: string;
  /** Lowercase `#rrggbb` swatches; the only accepted values unless `freeColor`. */
  colorOptions: string[];
  freeColor: boolean;
  frame: { x: number; y: number; width: number; height: number } | null;
  layerIndex: number;
}

/**
 * A gallery image returned by the slot's image list/upload endpoints. The `url`
 * is a presigned store URL meant to be loaded directly by the browser.
 */
export interface WboostRawGalleryImage {
  /** UUID — use as the `imageId` in the export `images` payload. */
  id: string;
  url: string;
  /** Null/absent for gallery-root images (the API serializer omits null fields). */
  directoryId?: string | null;
  /** Present on the list endpoint; null/absent for root images and on the upload response. */
  directoryName?: string | null;
  /** Present on the list endpoint; absent on the upload response. */
  uploadedAt?: string;
}

/** A social-network template. Group by `categoryName`; order by `position`. */
export interface WboostRawTemplate {
  id: string;
  name: string;
  /** Sort ascending for display order. Not guaranteed unique across templates. */
  position: number;
  categoryId: string | null;
  categoryName: string | null;
  createdAt: string;
  variants: WboostRawVariant[];
  /** Non-null → the template is a synchronized GROUP. Absent on older deploys. */
  group?: {
    id: string;
    name: string;
    /** ONE shared count per row for every dimension; `fitsRows` = the smallest member's. */
    repeatableRows?: { containerId: string; repeat: WboostRawRepeatSpec; fitsRows: number | null }[];
  } | null;
  /**
   * Non-null → the template is a PAGE of a multi-page document: hide it from
   * the template picker and offer the document instead. Absent on older deploys.
   */
  document?: WboostRawTemplateDocumentRef | null;
}

/** `templates[].document` — the document a page template belongs to. */
export interface WboostRawTemplateDocumentRef {
  id: string;
  name: string;
  /** The document's own sort position (shares the listing's sort space). */
  position: number;
  /** The page id (key of `pages` in the document fill body). */
  pageId: string;
}

/** One page of a document: a template + its variant of the document size. */
export interface WboostRawTemplateDocumentPage {
  /** Page id — the key of `pages` in the preview / export body. */
  id: string;
  /** 0-based. */
  position: number;
  templateId: string;
  templateName: string;
  /** Exactly the `variants[]` shape of the templates listing. */
  variant: WboostRawVariant;
}

/** Where a shared field writes: one input on one page. */
export interface WboostRawTemplateDocumentFieldBinding {
  pageId: string;
  templateId: string;
  /** `variant.inputs[].id` (text) / `variant.imageInputs[].id` (image) on that page. */
  inputId: string;
  /** false = the input was deleted from the page — ignore the binding. */
  valid: boolean;
}

/** A SHARED field: one value (`fields[id]`) fills the bound input on every page. */
export interface WboostRawTemplateDocumentField {
  id: string;
  name: string;
  kind: 'text' | 'image' | 'shape';
  bindings: WboostRawTemplateDocumentFieldBinding[];
  /** Smallest `maxLength` of the bound text inputs (null = unlimited / image). */
  maxLength: number | null;
  /** Every valid bound input is rich (text). Absent on older deploys. */
  richText?: boolean;
  /** Text: the richest value every bound input accepts. Absent on older deploys. */
  textMode?: 'plain' | 'rich' | 'list' | 'checklist';
  /** Every valid bound input / slot is hidable. Absent on older deploys. */
  hidable?: boolean;
  /** Image: intersection of the bound slots' folders (null = any, [] = none). Absent on older deploys. */
  allowedDirectoryIds?: string[] | null;
}

/** A multi-page document (`GET /api/projects/{id}/template-documents`). */
export interface WboostRawTemplateDocument {
  id: string;
  name: string;
  position: number;
  categoryId: string | null;
  categoryName: string | null;
  createdAt: string;
  /** Page size label ("210 × 297 mm" / "4:5"), like a variant's `dimension`. */
  dimension: string;
  preset: string | null;
  unit: string;
  unitWidth: number;
  unitHeight: number;
  width: number;
  height: number;
  /** mm / cm → the print PDF (`format: "pdf"`) is available. */
  printFormat: boolean;
  bleedMm: number;
  cropMarks: boolean;
  pages: WboostRawTemplateDocumentPage[];
  fields: WboostRawTemplateDocumentField[];
}

/** One entry of a fill surface's export history (`…/export-versions`). */
export interface WboostRawExportVersion {
  id: string;
  subject: 'group' | 'variant';
  groupId: string | null;
  variantId: string | null;
  name: string | null;
  pinned: boolean;
  pinnedAt: string | null;
  createdAt: string;
  lastExportedAt: string;
  exportCount: number;
  channel: string;
  summary: { texts: { label: string; value: string }[]; pictures: number; hidden: number };
}

/** An export version with its fill in the export request shape. */
export interface WboostRawExportVersionDetail extends WboostRawExportVersion {
  fill: {
    inputs: Record<string, unknown>;
    /** Picked images carry `url` (public store URL) next to `imageId`. */
    images: Record<string, unknown>;
    placements: Record<string, Record<string, Record<string, number>>>;
    /** Shape inputId → `#rrggbb`. Absent on older deploys. */
    shapeColors?: Record<string, string>;
    /** Repeatable rows as the bodies send them. Absent before 2026-11. */
    rows?: Record<string, Record<string, unknown>[]>;
    /** Moved elements (variant: id → {x,y}; group: variantId → id → {x,y}). Absent before 2026-11. */
    offsets?: Record<string, unknown>;
  };
}

/** One entry of a DOCUMENT's export history (`/template-documents/{id}/export-versions`). */
export interface WboostRawDocumentExportVersion {
  id: string;
  documentId: string;
  name: string | null;
  pinned: boolean;
  pinnedAt: string | null;
  /** Saved work on the web ("Uložit rozpracované"), never exported. */
  draft: boolean;
  createdAt: string;
  lastExportedAt: string;
  exportCount: number;
  channel: string;
  summary: { texts: { label: string; value: string }[]; pictures: number; hidden: number };
}

/** A document export version with its fill in the document export body's shape. */
export interface WboostRawDocumentExportVersionDetail extends WboostRawDocumentExportVersion {
  fill: {
    /** Shared field id → value (text: string | {value|runs, …}; image: {imageId, url} | {hide: true}). */
    fields: Record<string, unknown>;
    /** Complete per page — shared values already fanned out into the bound inputs. */
    pages: Record<
      string,
      {
        inputs?: Record<string, unknown>;
        images?: Record<string, unknown>;
        shapeColors?: Record<string, string>;
        rows?: Record<string, Record<string, unknown>[]>;
        offsets?: Record<string, { x: number; y: number }>;
      }
    >;
  };
}

/** OAuth2 client_credentials token response. */
export interface WboostTokenResponse {
  token_type: string;
  expires_in: number;
  access_token: string;
}
