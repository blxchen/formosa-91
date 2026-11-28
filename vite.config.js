import { defineConfig } from 'vite';
import fs from 'node:fs/promises';

const CEC = 'https://vote.cec.gov.tw/2026-local/zh-TW';
const POLL_MS = 30_000;
let cached = null;
let expires = 0;
let pending = null;

function plain(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseVotes(html, candidates) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  const votes = {};
  const elected = {};
  let voteColumn = -1;
  let electedColumn = -1;
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)];
    const values = cells.map(cell => plain(cell[1]));
    if (!values.length) continue;
    const headerVote = values.findIndex(value => /得票數|得票票數|票數|votes/i.test(value) && !/得票率|百分比|vote share/i.test(value));
    if (headerVote >= 0 && !candidates.some(candidate => values.some(value => value.replace(/\s/g, '') === candidate.name.replace(/\s/g, '')))) {
      voteColumn = headerVote;
      electedColumn = values.findIndex(value => /當選|elected/i.test(value));
      continue;
    }
    const candidate = candidates.find(person => values.some(value => value.replace(/\s/g, '') === person.name.replace(/\s/g, '')));
    if (!candidate) continue;
    const nameIndex = values.findIndex(value => value.replace(/\s/g, '') === candidate.name.replace(/\s/g, ''));
    const possibleVote = voteColumn >= 0 ? values[voteColumn] : values.slice(nameIndex + 1).find(value => /^[\d,]+$/.test(value));
    if (possibleVote && /^[\d,]+$/.test(possibleVote)) votes[candidate.number] = Number(possibleVote.replace(/,/g, ''));
    const electionMarkup = electedColumn >= 0 ? cells[electedColumn]?.[0] || '' : row[0];
    if (!/[未不]當選/.test(electionMarkup) && /當選|elected/i.test(electionMarkup)) elected[candidate.number] = true;
  }
  return { votes, elected };
}

async function fetchCounty(county) {
  const url = `${CEC}/TC/${county.code}000000000000.html`;
  const checkedAt = new Date().toISOString();
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'FormosaVote/1.0 (public CEC results reader)' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { code: county.code, votes: {}, elected: {}, available: false, fresh: false, httpStatus: response.status, checkedAt, sourceUrl: url, sourceKind: 'cec' };
    const html = await response.text();
    const parsed = parseVotes(html, county.candidates);
    const parseWarning = /得票數|votes/i.test(html) && Object.keys(parsed.votes).length === 0;
    const available = Object.values(parsed.votes).some(vote => vote > 0);
    return { code: county.code, ...parsed, available, fresh: available, httpStatus: response.status, checkedAt, updatedAt: available ? checkedAt : null, sourceUrl: url, sourceKind: 'cec', parseWarning };
  } catch (error) {
    return { code: county.code, votes: {}, elected: {}, available: false, fresh: false, httpStatus: null, checkedAt, sourceUrl: url, sourceKind: 'cec', error: error?.name || 'FetchError' };
  }
}

async function getResults() {
  if (!cached) {
    try {
      cached = JSON.parse(await fs.readFile(new URL('./public/results.json', import.meta.url), 'utf8'));
    } catch { /* first run has no published snapshot */ }
  }
  if (cached && Date.now() < expires) return cached;
  if (pending) return pending;
  pending = (async () => {
    const counties = JSON.parse(await fs.readFile(new URL('./public/candidates.json', import.meta.url), 'utf8'));
    const results = [];
    for (let i = 0; i < counties.length; i += 5) {
      results.push(...await Promise.all(counties.slice(i, i + 5).map(fetchCounty)));
    }
    const previous = new Map((cached?.races || []).map(race => [race.code, race]));
    const merged = results.map(race => {
      if (race.available) return race;
      const earlier = previous.get(race.code);
      return earlier?.available && earlier.sourceKind === 'cec'
        ? { ...earlier, fresh: false, checkedAt: race.checkedAt, httpStatus: race.httpStatus, error: race.error || null }
        : race;
    });
    cached = {
      source: CEC,
      checkedAt: new Date().toISOString(),
      pollIntervalMs: POLL_MS,
      races: merged,
      available: merged.some(race => race.available),
      freshRaces: merged.filter(race => race.fresh).length,
      staleRaces: merged.filter(race => race.available && !race.fresh).length,
      awaitingRaces: merged.filter(race => !race.available).length,
      sourceErrors: results.filter(race => race.httpStatus === null || race.httpStatus >= 500 || race.parseWarning).length,
    };
    expires = Date.now() + POLL_MS;
    return cached;
  })();
  try { return await pending; } finally { pending = null; }
}

function resultMiddleware(server) {
  server.middlewares.use('/api/results', async (_req, res) => {
    try {
      const data = await getResults();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(data));
    } catch (error) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ available: false, error: String(error) }));
    }
  });
}

export default defineConfig({
  base: '/formosa-91/',
  plugins: [{ name: 'cec-results-proxy', configureServer: resultMiddleware, configurePreviewServer: resultMiddleware }],
  server: { host: '0.0.0.0' },
});

export { getResults };
