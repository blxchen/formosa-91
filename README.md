# 臺灣開票 / Taiwan Votes 2026

Interactive bilingual map for Taiwan's 2026 local mayoral and county-magistrate elections.

## Run

Use Node 20 or newer when available.

```sh
npm install
npm run dev
```

Open the address printed by Vite. The development server provides the `/api/results` proxy and checks CEC every 30 seconds.

## GitHub Pages

The project is configured for `https://blxchen.github.io/formosa-91/`. The [Pages workflow](.github/workflows/pages.yml) builds and deploys on pushes to `main`, on manual dispatch, and every five minutes during election day and counting night (08:02–04:57 Taiwan time). Each deployment runs `scripts/build-results.mjs`, which reads the CEC and embeds the latest published snapshot in `results.json`. It retains county counts from the previous Pages deployment when a CEC request fails.

GitHub Pages is static. Its data cannot update every 30 seconds or after every ballot; scheduled Actions have a five-minute minimum and can run late. The site shows when the CEC was last checked and flags overdue data. After the election-night schedule ends, the published snapshot remains until another push or manual workflow run.

## Data and behavior

- The 22 county/city boundaries are from [taiwan-atlas](https://github.com/dkaoster/taiwan-atlas), based on Taiwan Ministry of the Interior boundary data (MIT license). Offshore counties retain their geographic position.
- `public/candidates.json` is a snapshot of all 81 mayoral and magistrate candidates from the [CEC candidate pages](https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html). Run `npm run snapshot` to refresh it. Latin-script names are displayed using commonly known spellings where supplied and Mandarin Pinyin otherwise.
- The development server checks the CEC's 22 county `TC` candidate-vote tables every 30 seconds and exposes parsed counts at `/api/results`. GitHub Pages serves the latest workflow-generated `results.json`, which the browser checks every 15 seconds with a cache-busting request, and also when the tab becomes visible or reconnects. The workflow refreshes the CEC snapshot on the shortest GitHub Actions schedule, every five minutes, subject to GitHub scheduling and deployment delays. Unreported counties remain grey. A leader is identified from reported votes; a seat is counted as called only when the CEC page marks the candidate elected.
- When a CEC request fails after counts have been published, the server retains that county's last confirmed values and flags it as delayed. The interface shows the last check and, during an interruption, the time of the last confirmed update. All site visitors share one server-side cache, so requests do not multiply CEC traffic per visitor.
- The 2022 baseline for the 22 mayoral/magistrate offices is KMT 14, DPP 5, TPP 1, independent 2. Gain and loss figures are calculated county by county only when a 2026 winner is officially called.
- Party leaders were checked against [KMT](https://www1.kmt.org.tw/people.aspx?mid=18&pid=2107), [DPP](https://www.dpp.org.tw/media/contents/11851), and [TPP](https://www.tpp.org.tw/member) party sites. Party emblem assets are sourced from Wikimedia Commons and Wikimedia-derived files.

Before counting began on election day, the CEC's 22 county `TC` result pages returned HTTP 404, while its candidate pages were available. The dashboard treats that as awaiting publication, and reserves the unavailable badge for actual source failures. The vote parser cannot be verified against the actual 2026 result markup until the CEC publishes it. The interface deliberately shows no invented vote totals. CEC counts are published in batches; no site can receive each individual ballot before the CEC publishes it, or guarantee uninterrupted access to an external service.
