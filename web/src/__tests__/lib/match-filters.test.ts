import { describe, it, expect } from 'vitest';
import { carriedStatus, filterMatches, parseMatchStatus, parseSeasonHalf, pragueToday } from '@/lib/match-filters';

const today = '2027-01-02';
const match = (rawMatchDate: string, homeScore: number | null = null, season: number | null = 2026) =>
  ({ rawMatchDate, homeScore, season });

const played = match('2026-09-02', 3);
const playedLater = match('2026-11-14', 5);
const noScore = match('2026-10-01'); // over, FAČR never published a score
const next = match('2027-03-05');
const last = match('2027-06-13');
const season = [last, playedLater, noScore, next, played];

describe('filterMatches', () => {
  it('defaults to upcoming, next match first, without past matches that lack a score', () => {
    expect(filterMatches(season, { status: null, half: null, today }))
      .toEqual({ status: 'nadchazejici', matches: [next, last] });
  });

  it('defaults to all when nothing is upcoming in the selected half', () => {
    expect(filterMatches(season, { status: null, half: 'podzim', today }))
      .toEqual({ status: 'vse', matches: [played, noScore, playedLater] });
  });

  it('shows played matches newest first', () => {
    expect(filterMatches(season, { status: 'odehrane', half: null, today }).matches)
      .toEqual([playedLater, noScore, played]);
  });

  it('keeps an explicit status even when it is empty', () => {
    expect(filterMatches(season, { status: 'nadchazejici', half: 'podzim', today }))
      .toEqual({ status: 'nadchazejici', matches: [] });
  });

  it('a match played today without a score is still upcoming', () => {
    const now = match(today);
    expect(filterMatches([now], { status: 'nadchazejici', half: 'jaro', today }).matches).toEqual([now]);
  });

  it('splits halves at New Year, also for matches without a synced season', () => {
    const december = match('2026-12-31', null, null);
    const january = match('2027-01-01', null, null);
    const all = [december, january];
    expect(filterMatches(all, { status: 'vse', half: 'podzim', today }).matches).toEqual([december]);
    expect(filterMatches(all, { status: 'vse', half: 'jaro', today }).matches).toEqual([january]);
  });
});

it('parses only known values', () => {
  expect(parseMatchStatus('odehrane')).toBe('odehrane');
  expect(parseMatchStatus('x')).toBeNull();
  expect(parseMatchStatus(['vse'])).toBeNull();
  expect(parseSeasonHalf('jaro')).toBe('jaro');
  expect(parseSeasonHalf(null)).toBeNull();
});

it('only "nadcházející" is dropped when another filter changes', () => {
  expect(carriedStatus('nadchazejici')).toBeNull();
  expect(carriedStatus('vse')).toBe('vse');
});

it('uses the Prague day', () => {
  expect(pragueToday(new Date('2026-07-31T22:30:00Z'))).toBe('2026-08-01');
});
