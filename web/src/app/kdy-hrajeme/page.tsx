import type { Metadata } from 'next';
import { Breadcrumb } from '@/components/ui';
import KdyHrajemeContent, { type HomeAwayFilter } from '@/components/sections/KdyHrajemeContent';
import { getAvailableSeasons, getCategories, getClubMatches, type ClubMatchesResult } from '@/lib/strapi/data';
import { parsePageNumber } from '@/lib/pagination';
import { parseMatchStatus, parseSeasonHalf, pragueToday, type MatchStatusFilter } from '@/lib/match-filters';
import { pageMetadata } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: 'Kdy hrajeme',
  description:
    'Program zápasů všech kategorií FK Frýdek-Místek na jednom místě — filtrujte podle ' +
    'kategorie, nadcházejících a odehraných zápasů, podzimu a jara i ročníku.',
  path: '/kdy-hrajeme',
});

const PAGE_SIZE = 20;

interface KdyHrajemePageProps {
  searchParams: Promise<{ kategorie?: string; zapasy?: string; rocnik?: string; stav?: string; cast?: string; strana?: string }>;
}

export default async function KdyHrajemePage({ searchParams }: KdyHrajemePageProps) {
  const params = await searchParams;
  const [categories, seasons] = await Promise.all([getCategories(), getAvailableSeasons()]);

  const categorySlug = categories.some((c) => c.slug === params.kategorie)
    ? params.kategorie
    : undefined;
  const homeAwayParam: HomeAwayFilter =
    params.zapasy === 'domaci' || params.zapasy === 'venkovni' ? params.zapasy : 'vse';
  const homeAway = homeAwayParam === 'domaci' ? 'home' as const
    : homeAwayParam === 'venkovni' ? 'away' as const
    : undefined;
  const page = parsePageNumber(params.strana); // 1..MAX_PAGE: every page number is its own cache key

  const requestedStatus = parseMatchStatus(params.stav);
  const half = parseSeasonHalf(params.cast);
  const day = pragueToday();

  const load = async (s: number): Promise<{ season: number; status: MatchStatusFilter; result: ClubMatchesResult }> => {
    const query = (filter: MatchStatusFilter) => getClubMatches({
      categorySlug, season: s, homeAway, half: half ?? undefined, page, pageSize: PAGE_SIZE,
      status: filter === 'vse' ? undefined : { filter, day },
    });
    if (requestedStatus) return { season: s, status: requestedStatus, result: await query(requestedStatus) };

    // Default: what is still to be played; the whole listing once nothing is
    const upcoming = await query('nadchazejici');
    if (upcoming.total > 0) return { season: s, status: 'nadchazejici', result: upcoming };
    return { season: s, status: 'vse', result: await query('vse') };
  };

  const requestedSeason = Number(params.rocnik);
  const candidates = seasons.includes(requestedSeason) ? [requestedSeason] : seasons;
  // Default: the newest season that has matches for the current filter, else the newest one
  let listing = await load(candidates[0]);
  for (const s of candidates.slice(1)) {
    if (listing.result.total > 0) break;
    const older = await load(s);
    if (older.result.total > 0) listing = older;
  }
  const { season, status, result } = listing;

  return (
    <main className="bg-surface-light pt-[72px] lg:pt-(--header-h)">
      <section className="pb-section">
        <div className="container mx-auto px-4 lg:px-8">
          <Breadcrumb items={[
            { label: 'Kdy hrajeme', href: '/kdy-hrajeme' },
          ]} />

          <h1 className="text-section text-primary uppercase accent-underline mb-12">
            Kdy hrajeme
          </h1>

          <KdyHrajemeContent
            categories={categories.map((c) => ({ slug: c.slug, name: c.name }))}
            seasons={seasons}
            activeCategory={categorySlug ?? null}
            activeHomeAway={homeAwayParam}
            activeSeason={season}
            requestedStatus={requestedStatus}
            activeStatus={status}
            activeHalf={half}
            matches={result.matches}
            page={page}
            pageCount={result.pageCount}
            total={result.total}
          />
        </div>
      </section>
    </main>
  );
}
