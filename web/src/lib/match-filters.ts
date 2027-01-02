import { matchSeason } from './season';

/**
 * Status + season-half filters shared by the match listings (/kategorie/…/zapasy, /kdy-hrajeme).
 * The values are the URL params `stav` and `cast`.
 */
export const MATCH_STATUSES = ['nadchazejici', 'odehrane', 'vse'] as const;
export type MatchStatusFilter = (typeof MATCH_STATUSES)[number];

export const SEASON_HALVES = ['podzim', 'jaro'] as const;
export type SeasonHalf = (typeof SEASON_HALVES)[number];

type Param = string | string[] | null | undefined;

export function parseMatchStatus(value: Param): MatchStatusFilter | null {
  return MATCH_STATUSES.find((s) => s === value) ?? null;
}

export function parseSeasonHalf(value: Param): SeasonHalf | null {
  return SEASON_HALVES.find((h) => h === value) ?? null;
}

/** Today in the club's time zone, as an ISO date. */
export function pragueToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/**
 * First day of the spring half. Halves go by match date, not by round: rounds get moved
 * (round 17 of 2026/2027, a spring one, was played in September).
 */
export function springStart(season: number): string {
  return `${season + 1}-01-01`;
}

interface FilterableMatch {
  rawMatchDate: string;
  homeScore: number | null;
  season: number | null;
}

/**
 * Not played yet: no score and not in the past. A past match without a score (FAČR publishes
 * none for the youngest categories) is over, so it belongs to "odehrané".
 */
export function isUpcomingMatch(match: FilterableMatch, today: string): boolean {
  return match.homeScore === null && match.rawMatchDate >= today;
}

export function isInSeasonHalf(match: FilterableMatch, half: SeasonHalf): boolean {
  const isSpring = match.rawMatchDate >= springStart(matchSeason(match));
  return isSpring === (half === 'jaro');
}

/**
 * Filters and orders one season's matches: played ones newest first, otherwise by date.
 * Without an explicit status: the upcoming matches, or all of them when none is left.
 */
export function filterMatches<T extends FilterableMatch>(
  matches: T[],
  { status, half, today }: { status: MatchStatusFilter | null; half: SeasonHalf | null; today: string },
): { matches: T[]; status: MatchStatusFilter } {
  const inHalf = half ? matches.filter((m) => isInSeasonHalf(m, half)) : matches;
  const active = status ?? (inHalf.some((m) => isUpcomingMatch(m, today)) ? 'nadchazejici' : 'vse');
  const direction = active === 'odehrane' ? -1 : 1;

  return {
    status: active,
    matches: inHalf
      .filter((m) => active === 'vse' || isUpcomingMatch(m, today) === (active === 'nadchazejici'))
      .sort((a, b) => direction * a.rawMatchDate.localeCompare(b.rawMatchDate)),
  };
}

/**
 * Status to keep in the URL when another filter changes. "Nadcházející" goes back to the default,
 * so picking e.g. a finished half shows its matches instead of an empty list.
 */
export function carriedStatus(status: MatchStatusFilter | null): MatchStatusFilter | null {
  return status === 'nadchazejici' ? null : status;
}

export const EMPTY_MATCHES_TEXT: Record<MatchStatusFilter, string> = {
  nadchazejici: 'Žádné nadcházející zápasy',
  odehrane: 'Žádné odehrané zápasy',
  vse: 'Žádné zápasy',
};
