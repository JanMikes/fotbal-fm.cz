import { describe, it, expect } from 'vitest';
import {
  assertSomethingScraped, getSeasonStartDate, parseCompetitionsTable, parsePhotoUrl,
  parseRocnikOptions, parseStandingsTable, resolveRocnikValue,
} from '../../lib/facr.js';
import { parseSeasonArg } from '../../lib/cli-args.js';

const ROCNIK_HTML = `
<form>
<select name="ctl00$MainContent$listSearchRocnik" id="MainContent_listSearchRocnik">
  <option selected="selected" value="19">2026</option>
  <option value="18">2025</option>
  <option value="16">2024</option>
  <option value="14">2023</option>
</select>
</form>
`;

describe('parseRocnikOptions', () => {
  it('parses dropdown options with selected flag', () => {
    const options = parseRocnikOptions(ROCNIK_HTML);
    expect(options).toEqual([
      { value: '19', text: '2026', selected: true },
      { value: '18', text: '2025', selected: false },
      { value: '16', text: '2024', selected: false },
      { value: '14', text: '2023', selected: false },
    ]);
  });

  it('returns empty array when select is missing', () => {
    expect(parseRocnikOptions('<html><body>nothing</body></html>')).toEqual([]);
  });
});

describe('resolveRocnikValue', () => {
  it('returns the selected option without explicit season', () => {
    expect(resolveRocnikValue(ROCNIK_HTML)).toBe('19');
  });

  it('resolves a specific season start year to its dropdown value', () => {
    expect(resolveRocnikValue(ROCNIK_HTML, 2025)).toBe('18');
    expect(resolveRocnikValue(ROCNIK_HTML, 2024)).toBe('16');
  });

  it('throws for a season missing from the dropdown', () => {
    expect(() => resolveRocnikValue(ROCNIK_HTML, 2010)).toThrow(/not found/);
  });

  it('throws when the dropdown cannot be parsed', () => {
    expect(() => resolveRocnikValue('<html></html>')).toThrow(/dropdown/);
  });
});

describe('getSeasonStartDate', () => {
  it('formats an explicit season start year as 1st July', () => {
    expect(getSeasonStartDate(2026)).toBe('01.07.2026');
    expect(getSeasonStartDate(2025)).toBe('01.07.2025');
  });
});

describe('parseSeasonArg', () => {
  it('parses --season with space-separated value', () => {
    expect(parseSeasonArg(['node', 'script.ts', '--season', '2026'])).toBe(2026);
  });

  it('parses --season=YYYY form', () => {
    expect(parseSeasonArg(['node', 'script.ts', '--season=2025'])).toBe(2025);
  });

  it('returns undefined when flag is absent', () => {
    expect(parseSeasonArg(['node', 'script.ts', '--from-file'])).toBeUndefined();
  });

  it('throws on invalid values', () => {
    expect(() => parseSeasonArg(['node', 'script.ts', '--season', 'abc'])).toThrow(/Invalid/);
    expect(() => parseSeasonArg(['node', 'script.ts', '--season'])).toThrow(/Invalid/);
  });
});

describe('parsePhotoUrl', () => {
  // Exactly as FAČR renders it on the player detail page (entity-encoded quotes).
  const DETAIL_HTML = `
<div id="MainContent_OsobaDetailMenu_overviewProfileImg" class="overview__profile"
     style="background-image:url(&#39;/public/get-foto.aspx?PublishId=a4c6a491-84fd-4eec-a86e-5abe4fe272df&#39;)">
</div>
`;

  it('resolves the path FAČR serves, not an assumed one', () => {
    // Regression: /public/hraci/get-foto.aspx 404s for every player.
    expect(parsePhotoUrl(DETAIL_HTML)).toBe(
      'https://is.fotbal.cz/public/get-foto.aspx?PublishId=a4c6a491-84fd-4eec-a86e-5abe4fe272df',
    );
  });

  it('follows the markup if the endpoint moves again', () => {
    const moved = `<div style="background-image:url('/public/osoby/get-foto.aspx?PublishId=abc123')"></div>`;
    expect(parsePhotoUrl(moved)).toBe('https://is.fotbal.cz/public/osoby/get-foto.aspx?PublishId=abc123');
  });

  it('accepts an absolute URL', () => {
    const absolute = `<img src="https://is.fotbal.cz/public/get-foto.aspx?PublishId=deadbeef">`;
    expect(parsePhotoUrl(absolute)).toBe('https://is.fotbal.cz/public/get-foto.aspx?PublishId=deadbeef');
  });

  it('returns null when the player has no photo', () => {
    expect(parsePhotoUrl('<div class="overview__profile"></div>')).toBeNull();
  });
});

// Shortened copies of real pages, fetched 2026-12-20 (after the redesign of 2026-12-15).
const SEARCH_BUTTON = '<input type="submit" name="ctl00$MainContent$btnSearch" value="Hledej" id="btnSearch" />';
const competitionRow = (uuid: string, number: string, code: string) => `<tr>
  <td class="souteze-prehled__nazev"> <strong><a href='https://is.fotbal.cz/public/souteze/souteze-detail/?req=${uuid}&sport=fotbal'>2.MSDL st.</a></strong>
    <small class="text-muted souteze-prehled__sub">${number} &middot; Neurčeno Ř&#237;d&#237;c&#237; komise pro Moravu skupina A</small> </td>
  <td class="text-center souteze-prehled__nowrap"> <span class="badge">${code}</span> </td>
  <td class="text-center">C</td><td class="text-center">1</td><td class="text-center">A</td>
  <td>Ř&#237;d&#237;c&#237; komise pro Moravu</td>
  <td class="souteze-prehled__akce"><a href="https://is.fotbal.cz/public/souteze/souteze-tabulky/?req=${uuid}&sport=fotbal">Tabulky</a></td></tr>`;
const competitionsPage = (total: number, rows: string) => `${SEARCH_BUTTON}
  <table class="table" cellspacing="0" rules="all" border="1" id="MainContent_gridData">
  <thead> <tr> <th>Soutěž</th><th>Kód</th><th>Kategorie</th><th>Úroveň</th><th>Skupina</th><th>Org. jednotka</th><th>Akce</th> </tr> </thead>
  <tbody>${rows}</tbody></table><p>Zobrazeno 1 - ${total} z ${total}</p>`;

describe('parseCompetitionsTable', () => {
  const row = competitionRow('e289ed46-8e9e-4358-a5f9-26d7d7823c35', '2026003C1A', 'C1A');

  it('reads a competition', () => {
    expect(parseCompetitionsTable(competitionsPage(1, row))).toEqual([{
      facrId: '2026003C1A',
      facrUuid: 'e289ed46-8e9e-4358-a5f9-26d7d7823c35',
      name: '2.MSDL st.',
      code: 'C1A',
      categoryLetter: 'C',
      level: 1,
      group: 'A',
      type: 'Neurčeno Řídící komise pro Moravu skupina A',
      organizingBody: 'Řídící komise pro Moravu',
      season: 2026,
    }]);
  });

  it('knows a search without a hit from a page it cannot read', () => {
    expect(parseCompetitionsTable(`<form>${SEARCH_BUTTON}</form>`)).toEqual([]);
    expect(() => parseCompetitionsTable('<html>Přihlášení</html>')).toThrow(/has the page changed/);
  });

  it('throws when rows are missing or unreadable', () => {
    expect(() => parseCompetitionsTable(competitionsPage(2, row))).toThrow(/2 competitions but 1/);
    expect(() => parseCompetitionsTable(competitionsPage(1, '<tr><td>jinak</td></tr>'))).toThrow(/unreadable row/);
  });
});

describe('parseStandingsTable', () => {
  const heads = (extra: string) => `<thead><tr><th title="Pořadí">#</th><th>Družstvo</th><th>Záp.</th><th class="tab-skupina">V</th><th>R</th><th>P</th><th>Skóre</th><th>±</th>${extra}<th>Body</th><th>Forma</th></tr></thead>`;
  const team = (extra: string) => `<tr><td class='tab-item-cislo'><span class="tab-poradi tab-poradi-1">1</span></td>
    <td class="tab-item-druzstvo"><div class="tab-tym"><img class="tym-logo" src="x.jpg" alt="" /><span class="tab-tym-nazev"><a href="#">Fr&#253;dek-M&#237;stek</a></span><a class="tab-utkani-odkaz" href="#" title="Utkání družstva"><i></i></a></div></td>
    <td class='tab-item-zapasu'>15</td><td class='tab-item-plus'>13</td><td class='tab-item-nula'>2</td><td class='tab-item-minus tab-nula'>0</td>
    <td class='tab-item-skore tab-skupina'>57<span>:</span>14</td><td class="tab-item-rozdil">+43</td>${extra}<td class='tab-item-body'>41</td>
    <td class="tab-item-forma"><span class="tab-forma-vyhra" title="Výhra: Hodonín – JIHLAVA 1:7">V</span></td></tr>`;
  const table = (extraHead = '', extraCell = '') =>
    `<table class="table table-hover vysledky-tabulky">${heads(extraHead)}<tbody>${team(extraCell)}</tbody></table>`;
  const expected = [{
    position: 1, teamName: 'Frýdek-Místek', matchesPlayed: 15, wins: 13, draws: 2, losses: 0,
    goalsFor: 57, goalsAgainst: 14, points: 41,
  }];

  it('reads the first table of the page', () => {
    expect(parseStandingsTable(table() + table().replace('>57<', '>30<'))).toEqual(expected);
  });

  it('finds the columns by their heading', () => {
    expect(parseStandingsTable(table('<th>VP</th><th>PP</th>', '<td>7</td><td>8</td>'))).toEqual(expected);
  });

  it('throws when there is no table or a column is gone', () => {
    expect(() => parseStandingsTable('<html></html>')).toThrow(/not found/);
    expect(() => parseStandingsTable(table().replace('>Body<', '>B<'))).toThrow(/no column "Body"/);
  });
});

describe('assertSomethingScraped', () => {
  it('fails an empty scrape during the season only', () => {
    expect(() => assertSomethingScraped(0, 'standings', new Date('2026-12-20T12:00:00Z'))).toThrow(/no standings/);
    expect(() => assertSomethingScraped(0, 'standings', new Date('2026-07-15T12:00:00Z'))).not.toThrow();
    expect(() => assertSomethingScraped(1, 'standings', new Date('2026-12-20T12:00:00Z'))).not.toThrow();
  });
});
