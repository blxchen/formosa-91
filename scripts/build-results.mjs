import fs from 'node:fs/promises';

const file = new URL('../public/results.json', import.meta.url);
const published = 'https://blxchen.github.io/formosa-91/results.json';

// A previous Pages publication is the fallback when a result source fails.
if (process.env.GITHUB_ACTIONS && !process.env.LIVE_DATA_BRANCH) {
  try {
    const response = await fetch(`${published}?t=${Date.now()}`, { signal: AbortSignal.timeout(10_000) });
    if (response.ok) {
      const prior = await response.json();
      if (Array.isArray(prior.races) && prior.races.length === 22) {
        await fs.writeFile(file, `${JSON.stringify(prior, null, 2)}\n`);
      }
    }
  } catch { /* The first deployment has no previous publication. */ }
}

const { getResults } = await import('../vite.config.js');
const results = await getResults();
if (results.races.length !== 22) throw new Error(`Expected 22 county races, found ${results.races.length}`);
await fs.writeFile(file, `${JSON.stringify(results, null, 2)}\n`);
console.log(`Result check: ${results.freshRaces} fresh, ${results.staleRaces} delayed, ${results.awaitingRaces} awaiting, ${results.sourceErrors} source errors; ${results.races.filter(race => race.sourceKind === 'etnews-via-udn').length} media tallies`);
