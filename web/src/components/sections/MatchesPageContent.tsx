'use client';

import { useState, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar } from 'lucide-react';
import { MiniCalendar, FilterSelect, MatchStatusControl, SeasonHalfSelect } from '../ui';
import MatchCardWide from '../ui/MatchCardWide';
import { formatSeason, matchSeason } from '@/lib/season';
import { carriedStatus, EMPTY_MATCHES_TEXT, filterMatches, parseMatchStatus, parseSeasonHalf } from '@/lib/match-filters';
import type { Match } from '@/lib/types';

interface MatchesPageContentProps {
  matches: Match[];
  /** ISO date; from the server, so that hydration filters by the same day. */
  today: string;
}

export default function MatchesPageContent({ matches, today }: MatchesPageContentProps) {
  const searchParams = useSearchParams();
  const requestedStatus = parseMatchStatus(searchParams.get('stav'));
  const half = parseSeasonHalf(searchParams.get('cast'));
  const requestedSeason = Number(searchParams.get('rocnik'));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Seasons present in the data, newest first. Default = newest with data.
  const seasons = useMemo(() => {
    const unique = new Set(matches.map(matchSeason));
    return [...unique].sort((a, b) => b - a);
  }, [matches]);

  const activeSeason = seasons.includes(requestedSeason)
    ? requestedSeason
    : seasons[0] ?? null;

  const seasonMatches = useMemo(() => {
    if (activeSeason === null) return matches;
    return matches.filter((m) => matchSeason(m) === activeSeason);
  }, [matches, activeSeason]);

  const { matches: filteredMatches, status } = useMemo(
    () => filterMatches(seasonMatches, { status: requestedStatus, half, today }),
    [seasonMatches, requestedStatus, half, today],
  );

  // A day picked in the calendar shows all its matches: the calendar marks played and upcoming ones
  const displayedMatches = useMemo(() => {
    if (!selectedDate) return filteredMatches;
    return seasonMatches.filter((m) => m.rawMatchDate === selectedDate);
  }, [filteredMatches, seasonMatches, selectedDate]);

  // All matches are already here, so only the URL changes — no server round trip
  const updateParams = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries({ stav: carriedStatus(requestedStatus), ...updates })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const qs = params.toString();
    window.history.pushState(null, '', qs ? `?${qs}` : window.location.pathname);
    setSelectedDate(null);
  };

  return (
    <div>
      {/* Filters: season + half + status */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 mb-8">
        {seasons.length > 1 && (
          <FilterSelect
            label="Sezóna"
            value={String(activeSeason)}
            options={seasons.map((s) => ({ value: String(s), label: formatSeason(s) }))}
            onChange={(rocnik) => updateParams({ rocnik })}
          />
        )}

        <SeasonHalfSelect value={half} onChange={(cast) => updateParams({ cast })} />

        <MatchStatusControl
          className="sm:ml-auto"
          value={status}
          onChange={(stav) => updateParams({ stav })}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Calendar column */}
        <div className="lg:col-span-4">
          <MiniCalendar
            matches={seasonMatches}
            selectedDate={selectedDate}
            onDaySelect={setSelectedDate}
          />
          {selectedDate && (
            <button
              onClick={() => setSelectedDate(null)}
              className="mt-3 text-sm text-accent hover:text-accent/80 transition-colors"
            >
              Zrušit výběr dne
            </button>
          )}
        </div>

        {/* Match cards column */}
        <div className="lg:col-span-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeSeason}-${half}-${status}-${selectedDate ?? 'all'}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              {displayedMatches.length > 0 ? (
                <div className="grid grid-cols-1 gap-4">
                  {displayedMatches.map((match, index) => (
                    <motion.div
                      key={match.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: index * 0.05 }}
                    >
                      <MatchCardWide match={match} />
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-16">
                  <Calendar className="w-12 h-12 text-primary/20 mx-auto mb-4" />
                  <p className="text-primary/60">
                    {selectedDate ? 'Žádné zápasy v tento den' : EMPTY_MATCHES_TEXT[status]}
                  </p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
