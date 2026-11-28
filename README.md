# 臺灣開票 / Taiwan Votes 2026

Interactive bilingual map for Taiwan's 2026 local mayoral and county-magistrate elections.

## Run

Use Node 20 or newer when available.

```sh
npm install
npm run dev
```

Open the address printed by Vite. The development server provides the `/api/results` proxy and checks the CEC and UDN broadcaster feed every 30 seconds.

## GitHub Pages

The project is configured for `https://blxchen.github.io/formosa-91/`. The [Pages workflow](.github/workflows/pages.yml) builds and deploys on pushes to `main`, on manual dispatch, and every five minutes during election day and counting night (08:02–04:57 Taiwan time). Its `results.json` is a fallback snapshot.

The [live-data workflow](.github/workflows/live-results.yml) runs on the five-minute GitHub Actions schedule, polling the sources repeatedly during each run. It pushes snapshots to the `live-data` branch about every 25–30 seconds. The browser checks every 15 seconds and reads a new 30-second file path, avoiding GitHub Raw's five-minute cache for a fixed URL. If recent files are unavailable, it falls back to the branch's `results.json` and then the Pages snapshot. The interface displays the last check time and marks data delayed after three minutes. GitHub scheduling and external sources can still be delayed.

## Data and behavior

- The 22 county/city boundaries are from [taiwan-atlas](https://github.com/dkaoster/taiwan-atlas), based on Taiwan Ministry of the Interior boundary data (MIT license). Offshore counties retain their geographic position.
- `public/candidates.json` is a snapshot of all 81 mayoral and magistrate candidates from the [CEC candidate pages](https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html). Run `npm run snapshot` to refresh it. Latin-script names are displayed using commonly known spellings where supplied and Mandarin Pinyin otherwise.
- Before the CEC reports a county, the site uses [UDN's public election API](https://udn.com/vote2026/api/votecounting_first?sort=count), selecting the 東森 tally consistently and matching each vote to the official candidate list by name and ballot number. The site labels this as a media count. Broadcasters have different counting networks, so its figures need not match SETN's independent live broadcast. Candidates absent from the broadcaster feed remain listed with no vote value; their displayed percentages are shares of the reported candidates only.
- Once the CEC publishes positive votes for a county, its [official county result table](https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html) takes precedence. A leader is identified from reported votes; a seat is counted as called only when the CEC marks a candidate elected. Unreported counties remain grey. A last confirmed result is retained and marked delayed if a source subsequently fails.
- The 2022 baseline for the 22 mayoral/magistrate offices is KMT 14, DPP 5, TPP 1, independent 2. Gain and loss figures are calculated county by county only when a 2026 winner is officially called.
- Party leaders were checked against [KMT](https://www1.kmt.org.tw/people.aspx?mid=18&pid=2107), [DPP](https://www.dpp.org.tw/media/contents/11851), and [TPP](https://www.tpp.org.tw/member) party sites. Party emblem assets are sourced from Wikimedia Commons and Wikimedia-derived files.

The CEC publishes completed polling-station totals in batches; the media count also reflects its own reporting cadence. Neither source exposes every individual ballot immediately. The dashboard reports the source and check time so readers can distinguish a current count from an official result.
