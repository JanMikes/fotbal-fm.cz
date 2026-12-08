export interface MediaImage {
  url: string;
  alternativeText: string | null;
  width: number;
  height: number;
}

export interface MediaFile {
  url: string;
  name: string;
}

export interface Category {
  documentId: string;
  name: string;
  slug: string;
  sortOrder: number;
}

export interface CategoryGroup {
  documentId: string;
  name: string;
  slug: string;
  sortOrder: number;
  categories: Category[];
  firstCategorySlug: string;
}

export interface NewsArticleType {
  documentId: string;
  name: string;
  slug: string;
}

export interface NewsArticleSummary {
  documentId: string;
  title: string;
  slug: string;
  date: string;
  description: string | null;
  mainPhoto: MediaImage | null;
  categories: Category[];
  newsArticleTypes: NewsArticleType[];
}

export interface NewsArticle extends NewsArticleSummary {
  video: string | null;
  gallery: MediaImage[];
  files: MediaFile[];
  relatedNews: NewsArticleSummary[];
}

export interface Standing {
  position: number;
  teamName: string;
  teamLogo: MediaImage | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  tournamentName: string | null;
  competitionCode: string;
  season: number;
}

export interface CategoryHeroData {
  staticHeroSlideImage: MediaImage | null;
  heroSlide1Image: MediaImage | null;
  heroSlide2Image: MediaImage | null;
  heroSlide3Image: MediaImage | null;
  heroSlide3NewsArticle: {
    title: string;
    slug: string;
    description: string | null;
    mainPhoto: MediaImage | null;
  } | null;
  heroSlide3Title: string | null;
  heroSlide3Text: string | null;
  heroSlide3Link: string | null;
}

export interface Match {
  id: number;
  homeTeam: string;
  awayTeam: string;
  homeTeamLogo: MediaImage | null;
  awayTeamLogo: MediaImage | null;
  homeScore: number | null;
  awayScore: number | null;
  matchDate: string;
  rawMatchDate: string;
  matchTime: string;
  venue: string;
  round: number | null;
  competitionName: string;
  tournamentName: string | null;
  /** Category name; only populated by queries that span categories (Kdy hrajeme). */
  categoryName: string | null;
  season: number | null;
  status: 'upcoming' | 'finished';
}

export interface Player {
  documentId: string;
  name: string;
  slug: string;
  type: 'hráč' | 'realizační tým';
  number: number | null;
  sortOrder: number;
  position: 'brankář' | 'obránce' | 'záložník' | 'útočník' | null;
  positionText: string | null;
  bio: string | null;
  photo: MediaImage | null;
  instagram: string | null;
  twitter: string | null;
  facebook: string | null;
  categories: Category[];
  facrId: string | null;
  dateOfBirth: string | null;
  nationality: string | null;
  isActive: boolean;
}

// Player Highlights

export interface StatValue {
  value: number;
  label: string;
}

export interface PlayerHighlight {
  documentId: string;
  title: string;
  playerName: string;
  playerFirstName: string;
  playerLastName: string;
  playerPhoto: MediaImage | null;
  highlightStat: StatValue;
  stats: StatValue[];
  sortOrder: number;
}

// Partners

export interface PartnerCategory {
  name: string;
}

export interface Partner {
  documentId: string;
  name: string;
  slug: string;
  logo: MediaImage | null;
  description: string | null;
  sortOrder: number;
  partnerCategory: PartnerCategory | null;
}

export interface PartnerDetail extends Partner {
  content: DynamicZoneComponent[];
  panel: DynamicZoneComponent[];
}

// Footer

export interface FooterLinkSection {
  title: string;
  links: ResolvedTextLink[];
}

export interface FooterPartner {
  name: string;
  logo: MediaImage | null;
  link: string | null;
  /** Logo height in % of the section's default height (100 = default). */
  logoSize: number;
}

export interface FooterPartnerSection {
  title: string;
  style: 'big' | 'normal';
  partners: FooterPartner[];
}

export interface Footer {
  text: string | null;
  address: string | null;
  mail: string | null;
  phone: string | null;
  linkSections: FooterLinkSection[];
  bottomLinks: ResolvedTextLink[];
  partnerSections: FooterPartnerSection[];
}

// Navigation

export interface NavigationItem {
  title: string;
  href: string;
  external: boolean;
  /** Header row: 1 = top row, 2 = the row below it (row 3 is the category groups). */
  level: 1 | 2;
}

// Social networks (header top row + footer, edited in Strapi → Sociální sítě)

export const SOCIAL_NETWORKS = ['Facebook', 'Instagram', 'YouTube', 'TikTok', 'X', 'LinkedIn', 'Threads', 'WhatsApp', 'Eshop', 'Web'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

export interface SocialLink {
  network: SocialNetwork;
  href: string;
  /** Accessible name, e.g. "Facebook". */
  label: string;
}

// Breadcrumbs

export interface BreadcrumbItem {
  label: string;
  href: string;
}

// Pages & Dynamic Zones

export interface Page {
  documentId: string;
  title: string;
  slug: string;
  metaDescription: string | null;
  breadcrumbs: BreadcrumbItem[];
  content: DynamicZoneComponent[];
  sidebar: DynamicZoneComponent[];
}

export interface ResolvedLink {
  href: string;
  external: boolean;
}

export interface ResolvedTextLink extends ResolvedLink {
  text: string;
  disabled: boolean;
}

// Dynamic Zone Component Types

export interface DynamicZoneBase {
  id: number;
  __component: string;
}

export interface ComponentText extends DynamicZoneBase {
  __component: 'components.text';
  text: string | null;
}

export interface ComponentHeading extends DynamicZoneBase {
  __component: 'components.heading';
  text: string | null;
  type: 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  anchor: string | null;
}

export interface ComponentAlert extends DynamicZoneBase {
  __component: 'components.alert';
  type: 'info' | 'success' | 'warning' | 'error';
  title: string | null;
  text: string | null;
}

export interface ComponentLinksList extends DynamicZoneBase {
  __component: 'components.links-list';
  links: ResolvedTextLink[];
  layout: 'Grid' | 'Rows';
}

export interface ComponentVideo extends DynamicZoneBase {
  __component: 'components.video';
  youtube_id: string | null;
  aspect_ratio: '16:9' | '4:3' | '1:1';
}

export interface ComponentFeatureCards extends DynamicZoneBase {
  __component: 'components.feature-cards';
  cards: { icon_type: 'hidden' | 'image' | 'text' | 'initials'; icon: MediaImage | null; icon_text: string | null; title: string | null; description: string | null; link: ResolvedTextLink | null }[];
  columns: '2' | '3' | '4';
  card_clickable: boolean;
}

export interface ComponentBannerCards extends DynamicZoneBase {
  __component: 'components.banner-cards';
  cards: { icon_type: 'hidden' | 'image' | 'text' | 'initials'; icon: MediaImage | null; icon_text: string | null; title: string | null; description: string | null; link: ResolvedTextLink | null }[];
}

export interface ComponentDocuments extends DynamicZoneBase {
  __component: 'components.documents';
  documents: { name: string | null; file: MediaImage | null }[];
  columns: '1' | '2' | '3';
}

export interface ComponentPartnerLogos extends DynamicZoneBase {
  __component: 'components.partner-logos';
  partners: { name: string | null; logo: MediaImage | null; url: string | null }[];
  grayscale: boolean;
  columns: '2' | '3' | '4' | '5' | '6';
}

export interface ComponentStatsHighlights extends DynamicZoneBase {
  __component: 'components.stats-highlights';
  items: { number: string | null; title: string | null; description: string | null }[];
  columns: '2' | '3' | '4';
}

export interface ComponentTimeline extends DynamicZoneBase {
  __component: 'components.timeline';
  items: { number: string | null; title: string | null; description: string | null }[];
  collapsible: boolean;
  style: 'style1' | 'style2';
  showPreview: boolean;
}

export interface ComponentSectionDivider extends DynamicZoneBase {
  __component: 'components.section-divider';
  spacing: 'S' | 'M' | 'L';
  style: 'solid' | 'dashed' | 'dotted';
}

export interface ComponentSlider extends DynamicZoneBase {
  __component: 'components.slider';
  slides: {
    title: string | null;
    description: string | null;
    link: ResolvedTextLink | null;
    image: MediaImage | null;
    background_image: MediaImage | null;
  }[];
  autoplay: boolean;
  autoplay_interval: number;
}

export interface ComponentGallerySlider extends DynamicZoneBase {
  __component: 'components.gallery-slider';
  photos: { image: MediaImage | null }[];
}

export interface ComponentPhotoGallery extends DynamicZoneBase {
  __component: 'components.photo-gallery';
  photos: { image: MediaImage | null }[];
  columns: '2' | '3' | '4';
}

export interface ComponentButtonGroup extends DynamicZoneBase {
  __component: 'components.button-group';
  buttons: {
    link: ResolvedTextLink | null;
    variant: 'Primary' | 'Secondary' | 'Outline' | 'Ghost';
    size: 'S' | 'M' | 'L';
  }[];
  alignment: 'L' | 'C' | 'R';
}

export interface ComponentContactCards extends DynamicZoneBase {
  __component: 'components.contact-cards';
  cards: {
    name: string;
    role: string | null;
    phone: string | null;
    email: string | null;
    photo: MediaImage | null;
    style: 'style-1' | 'style-2';
  }[];
}

export interface ComponentAccordionSections extends DynamicZoneBase {
  __component: 'components.accordion-sections';
  sections: {
    title: string | null;
    description: string | null;
    default_open: boolean;
    files: { name: string | null; file: MediaImage | null }[];
    photos: { image: MediaImage | null }[];
    contacts: {
      name: string;
      role: string | null;
      phone: string | null;
      email: string | null;
      photo: MediaImage | null;
      style: 'style-1' | 'style-2';
    }[];
  }[];
}

export interface ComponentPopup extends DynamicZoneBase {
  __component: 'components.popup';
  title: string | null;
  description: string | null;
  link: ResolvedTextLink | null;
  rememberDismissal: boolean;
}

export interface ComponentBadges extends DynamicZoneBase {
  __component: 'components.badges';
  badges: {
    label: string;
    variant: 'default' | 'primary' | 'accent' | 'success' | 'warning' | 'error';
    size: 'S' | 'M' | 'L';
  }[];
  alignment: 'L' | 'C' | 'R';
}

export interface ComponentImage extends DynamicZoneBase {
  __component: 'components.image';
  image: MediaImage | null;
}

export interface ComponentNewsArticles extends DynamicZoneBase {
  __component: 'components.news-articles';
  categories: Category[];
  newsArticleType: NewsArticleType | null;
  limit: number;
  show_all_link: ResolvedTextLink | null;
}

export interface FormInput {
  name: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'number' | 'textarea' | 'select' | 'checkbox' | 'radio' | 'file' | 'date';
  placeholder: string | null;
  required: boolean;
  helpText: string | null;
  options: string | null;
  width: 'full' | 'half';
}

export interface FormInputGroup {
  title: string | null;
  inputs: FormInput[];
}

export interface FormDefinition {
  documentId: string;
  name: string;
  submitButtonText: string;
  successMessage: string;
  inputGroups: FormInputGroup[];
}

export interface ComponentForm extends DynamicZoneBase {
  __component: 'components.form';
  form: FormDefinition | null;
  recipients: string[];
  hide_on_web: boolean;
}

export type DynamicZoneComponent =
  | ComponentText
  | ComponentHeading
  | ComponentAlert
  | ComponentLinksList
  | ComponentVideo
  | ComponentFeatureCards
  | ComponentBannerCards
  | ComponentDocuments
  | ComponentPartnerLogos
  | ComponentStatsHighlights
  | ComponentTimeline
  | ComponentSectionDivider
  | ComponentSlider
  | ComponentGallerySlider
  | ComponentPhotoGallery
  | ComponentButtonGroup
  | ComponentContactCards
  | ComponentAccordionSections
  | ComponentPopup
  | ComponentBadges
  | ComponentImage
  | ComponentNewsArticles
  | ComponentForm;

export interface AudienceCategory {
  slug: string;
  name: string;
  description: string | null;
}

export type DeepLinkStatus = 'valid' | 'inactive' | 'expired';

/** Shareable app link fotbal-fm.cz/a/<code>; see docs/audience-categories-deep-links.md */
export interface DeepLink {
  code: string;
  url: string;
  name: string;
  status: DeepLinkStatus;
  audienceCategories: AudienceCategory[];
}
