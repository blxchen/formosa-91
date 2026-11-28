import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { feature } from 'topojson-client';
import { pinyin } from 'pinyin-pro';
import './style.css';
import './taiwan-theme.css';

const CEC_URL = 'https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html';
const SETN_LIVE_URL = 'https://www.youtube.com/embed/QWMgO9PlLKs?autoplay=1&mute=1';
const BASE = import.meta.env.BASE_URL;
const STATIC_SITE = import.meta.env.PROD;
const CHECK_MS = 15_000;
const LIVE_RESULTS_URL = 'https://raw.githubusercontent.com/blxchen/formosa-91/live-data/public/results.json';
const LIVE_BUCKET_URL = 'https://raw.githubusercontent.com/blxchen/formosa-91/live-data/public/live';
const COUNT_START = Date.parse('2026-11-28T16:00:00+08:00');
const partyInfo = {
  KMT: { zh: '中國國民黨', en: 'Kuomintang', short: 'KMT', color: '#3b83d0', before: 14, leaderZh: '鄭麗文', leaderEn: 'Cheng Li-wun', logo: `${BASE}logos/kmt.png` },
  DPP: { zh: '民主進步黨', en: 'Democratic Progressive Party', short: 'DPP', color: '#4cac78', before: 5, leaderZh: '賴清德', leaderEn: 'Lai Ching-te', logo: `${BASE}logos/dpp.png` },
  TPP: { zh: '台灣民眾黨', en: "Taiwan People's Party", short: 'TPP', color: '#44bdc6', before: 1, leaderZh: '黃國昌', leaderEn: 'Huang Kuo-chang', logo: `${BASE}logos/tpp-emblem.svg` },
  IND: { zh: '無黨籍', en: 'Independent', short: 'IND', color: '#b5bec4', before: 2, leaderZh: '—', leaderEn: 'No party leader', logo: null },
  OTHER: { zh: '其他政黨', en: 'Other parties', short: 'OTH', color: '#beaa79', before: 0, leaderZh: '—', leaderEn: 'Various', logo: null },
};
const previousWinner = { '63000':'KMT','65000':'KMT','68000':'KMT','66000':'KMT','67000':'DPP','64000':'DPP','10004':'KMT','10005':'IND','10007':'KMT','10008':'KMT','10009':'KMT','10010':'DPP','10013':'DPP','10002':'KMT','10015':'KMT','10014':'KMT','10016':'DPP','09020':'IND','09007':'KMT','10017':'KMT','10018':'TPP','10020':'KMT' };
const places = {
  '63000': [121.52,25.04], '65000':[121.57,24.84], '68000':[121.20,24.98], '66000':[120.81,24.17],
  '67000':[120.28,23.12], '64000':[120.56,22.92], '10002':[121.75,24.65], '10016':[119.58,23.56],
  '09020':[118.32,24.44], '09007':[119.93,26.16],
};
// Spread labels around the compact northern cities and Chiayi at the overview zoom.
const overviewLabelOffsets = {
  '63000':[8,-22], '65000':[45,17], '68000':[-20,-20], '10017':[48,-18],
  '10004':[-75,-25], '10018':[-65,19], '10002':[23,4], '10005':[-8,11],
  '10010':[-4,16], '10020':[-52,-15],
};
const mobileLabelOffsets = {
  '65000':[68,6], '10002':[73,38], '66000':[-42,0], '10007':[0,22],
  '10009':[0,47], '10008':[56,-5], '10020':[-135,22], '10010':[-86,45],
  '67000':[20,55], '64000':[-90,37], '10013':[0,17], '10015':[86,25],
  '10014':[45,10],
};
const majorCodes = ['KMT','DPP','TPP','IND','OTHER'];
const state = { counties: [], byCode: new Map(), results: new Map(), selected: null, hovered: null, search: '', status: 'loading', checkedAt: null, lastGoodAt: null, sourceLabel: 'CEC', mapReady: false, listOpen: false };
let scene, camera, renderer, controls, raycaster, mapGroup, countyMeshes = new Map(), labels = new Map(), hitMeshes = [];
let focusAnimation = null;
let pointerDown = null;
let refreshing = false;

function partyKey(raw) {
  if (raw.includes('中國國民黨')) return 'KMT';
  if (raw.includes('民主進步黨')) return 'DPP';
  if (raw.includes('台灣民眾黨') || raw.includes('臺灣民眾黨')) return 'TPP';
  if (raw.includes('無黨') || raw === '無') return 'IND';
  return 'OTHER';
}
function romanize(name) {
  const overrides = { '蔣萬安':'Chiang Wan-an', '沈伯洋':'Shen Pao-yang', '賴清德':'Lai Ching-te', '張善政':'Chang San-cheng', '高虹安':'Kao Hung-an', '黃國昌':'Huang Kuo-chang', '鄭麗文':'Cheng Li-wun', '江啟臣':'Johnny Chiang', '蘇巧慧':'Su Chiao-hui', '陳亭妃':'Chen Ting-fei', '柯志恩':'Ko Chih-en' };
  if (overrides[name]) return overrides[name];
  const parts = [...name].map(ch => pinyin(ch, { toneType: 'none', type: 'string' }));
  const cap = value => value[0]?.toUpperCase() + value.slice(1);
  return parts.length < 3 ? parts.map(cap).join(' ') : `${cap(parts[0])} ${cap(parts[1])}-${parts.slice(2).join('-')}`;
}
function icon(name, size = 18) {
  const paths = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    close: '<path d="M5 5l14 14M19 5 5 19"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4.5h4.5"/>',
    expand: '<path d="M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
function esc(value = '') { return String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]); }
function fmt(n) { return new Intl.NumberFormat('en-US').format(n); }
function resultFor(code) { return state.results.get(code) || { votes: {}, elected: {}, available: false }; }
function candidatesWithVotes(county) {
  const race = resultFor(county.code);
  const total = county.candidates.reduce((sum, c) => sum + (race.votes[c.number] || 0), 0);
  return county.candidates.map(c => ({ ...c, key: partyKey(c.party), votes: race.votes[c.number] ?? null, pct: total && race.votes[c.number] != null ? race.votes[c.number] / total : null, elected: !!race.elected[c.number] }))
    .sort((a,b) => total ? (b.votes || 0) - (a.votes || 0) : a.number - b.number);
}
function leaderFor(code) {
  const county = state.byCode.get(code);
  if (!county) return null;
  const candidates = candidatesWithVotes(county);
  if (!candidates.length || !candidates[0].votes) return null;
  return candidates[0];
}
function timeString(date) {
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Taipei', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false }).format(new Date(date));
}

function mountShell() {
  document.querySelector('#app').innerHTML = `
    <div class="site-shell">
      <header class="topbar">
        <div class="brand"><div class="brand-mark"><span></span><span></span><span></span></div><div class="brand-word">FORMOSA<span class="brand-dot">.</span></div><div class="brand-rule"></div><span class="brand-sub">TAIWAN ELECTIONS<br>臺灣選舉</span></div>
        <div class="topbar-center"><span class="topbar-kicker">2026 LOCAL ELECTIONS <i></i> 115 年九合一選舉</span><strong>Election night <span>/</span> 開票之夜</strong></div>
        <div class="topbar-right"><div id="liveBadge" class="live-badge waiting"><span class="live-pulse"></span><span>CHECKING RESULTS · 讀取票數中</span></div><div class="topbar-time"><span>TAIWAN TIME · 臺灣時間</span><strong id="clock">--:--:--</strong></div></div>
      </header>
      <main class="dashboard">
        <aside class="sidebar" id="sidebar">
          <div class="sidebar-head"><div><div class="eyebrow">EXPLORE THE MAP <span>·</span> 探索地圖</div><h1>Every county.<br><em>Every vote.</em></h1><p>22 races for mayor and county magistrate.<br>22 場直轄市長與縣市長選舉。</p></div><button class="mobile-close" id="closeList" aria-label="Close county list">${icon('close')}</button></div>
          <label class="search-box">${icon('search',19)}<input id="search" type="search" placeholder="Search county / 搜尋縣市" autocomplete="off"><kbd>⌕</kbd></label>
          <div class="list-heading"><span>COUNTIES & CITIES <small>縣市一覽</small></span><strong id="countyCount">22</strong></div>
          <div class="county-list" id="countyList"></div>
          <div class="sidebar-foot"><span class="mini-signal"></span><div><strong>Official CEC data</strong><small>中央選舉委員會 · auto refresh every 90s</small></div><a href="${CEC_URL}" target="_blank" rel="noopener noreferrer" aria-label="Open CEC source">${icon('arrow',16)}</a></div>
        </aside>
        <section class="map-stage" aria-label="Interactive three-dimensional Taiwan election map">
          <div class="map-atmosphere"></div><div class="map-grid"></div><div id="mapCanvas"></div><div id="mapLabels"></div>
          <div class="map-topline"><div class="map-heading"><span class="eyebrow">01 / THE MAP <span>·</span> 選舉地圖</span><h2>Taiwan, in focus<span>.</span></h2><p id="mapSubtitle">Drag to pan · right drag to rotate · scroll to zoom</p><button id="watchSetn" class="setn-watch" type="button"><span class="setn-watch-dot"></span> WATCH SETN LIVE <span>觀看三立即時報票</span></button></div><button id="mobileList" class="mobile-list-btn">${icon('menu')} Counties / 縣市</button></div>
          <div class="map-compass"><span>N</span><div class="compass-star"></div><span>S</span></div>
          <div class="map-controls"><button id="zoomIn" aria-label="Zoom in">${icon('plus')}</button><button id="zoomOut" aria-label="Zoom out">${icon('minus')}</button><span></span><button id="resetView" aria-label="Reset map view">${icon('reset')}</button></div>
          <button id="mobileResults" class="mobile-results-btn" type="button">RESULTS <span>選情</span> ↓</button>
          <div class="map-bottom"><div class="map-legend"><div class="legend-title">MAP KEY <span>地圖圖例</span></div><div class="legend-items"><span><i class="legend-dot" style="background:#7c8c8e"></i>Awaiting count <small>尚未開票</small></span><span><i class="legend-dot" style="background:#3b83d0"></i>KMT</span><span><i class="legend-dot" style="background:#4cac78"></i>DPP</span><span><i class="legend-dot" style="background:#44bdc6"></i>TPP</span><span><i class="legend-dot" style="background:#b5bec4"></i>IND</span></div><div class="legend-gradient"><span>Close race / 差距小</span><div></div><span>Wide lead / 差距大</span></div></div><div class="map-hint">${icon('layers',17)} <span>22 official races · 22 場官方選舉</span></div></div>
        </section>
        <aside class="right-rail"><div class="race-card panel" id="raceCard"></div><div class="seats-card panel" id="seatsCard"></div></aside>
      </main>
      <footer class="footer"><span>FORMOSA / 2026</span><span id="footerStatus">Source: Central Election Commission · 資料來源：中央選舉委員會</span><a href="${CEC_URL}" target="_blank" rel="noopener noreferrer">VIEW OFFICIAL RESULTS ${icon('arrow',14)}</a></footer>
      <dialog id="setnDialog" class="setn-dialog"><div class="setn-dialog-head"><div><strong>三立 LIVE · SETN election broadcast</strong><small>SETN uses an independent count; figures may differ from the 東森/CEC map. 三立使用獨立計票來源，票數可能與地圖不同。</small></div><button id="closeSetn" type="button" aria-label="Close SETN live broadcast">${icon('close',18)}</button></div><div class="setn-video"><iframe id="setnFrame" title="SETN 2026 election live broadcast" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><a href="https://live.setn.com/live/4696" target="_blank" rel="noopener noreferrer">Open on SETN / 前往三立直播 ${icon('arrow',14)}</a></dialog>
    </div>`;
  document.querySelector('.brand').innerHTML = `<div class="taiwan-seal" aria-hidden="true"><svg viewBox="0 0 36 36"><path d="M20 4c2 3 2 5 1 7l2 3-2 4 1 3-3 3-1 5-3 3-2-2 1-5-2-3 2-3-1-4 3-3 1-5z" fill="currentColor"/></svg></div><div class="brand-word">臺灣開票<small>TAIWAN VOTES · 2026</small></div>`;
  document.querySelector('.topbar-center').innerHTML = '<span class="topbar-kicker">11.28 · 2026 <i></i> 九合一地方選舉</span><strong>22 縣市首長選舉 <span>/</span> 22 local races</strong>';
  document.querySelector('.sidebar-head .eyebrow').innerHTML = '全臺選情 <span>·</span> EXPLORE TAIWAN';
  document.querySelector('.sidebar h1').innerHTML = '九合一，<br><em>看見每一票。</em>';
  document.querySelector('.sidebar-head p').innerHTML = '22 縣市首長選舉 · 22 mayoral and magistrate races';
  document.querySelector('.map-heading .eyebrow').innerHTML = '01 / 臺灣選舉地圖 <span>·</span> ELECTION MAP';
  document.querySelector('.map-heading h2').innerHTML = '臺灣選舉地圖<span>。</span>';
  document.querySelector('.map-heading h2').insertAdjacentHTML('afterend', '<div class="map-english">TAIWAN ELECTION ATLAS / 2026</div>');
  document.querySelector('.map-legend .legend-title').innerHTML = '地圖圖例 <span>MAP KEY</span>';
  document.querySelector('.sidebar-foot small').textContent = STATIC_SITE ? '每 15 秒檢查；票數約每 30 秒更新' : '每 15 秒檢查最新票數';
  document.querySelector('.footer > span:first-child').textContent = '臺灣開票 / 2026';
  document.querySelector('#search').addEventListener('input', e => { state.search = e.target.value.trim().toLowerCase(); renderCountyList(); });
  document.querySelector('#mobileList').addEventListener('click', () => document.querySelector('#sidebar').classList.add('open'));
  document.querySelector('#mobileResults').addEventListener('click', showMobileResults);
  document.querySelector('#watchSetn').addEventListener('click', () => { document.querySelector('#setnFrame').src = SETN_LIVE_URL; document.querySelector('#setnDialog').showModal(); });
  document.querySelector('#closeSetn').addEventListener('click', () => document.querySelector('#setnDialog').close());
  document.querySelector('#setnDialog').addEventListener('close', () => { document.querySelector('#setnFrame').removeAttribute('src'); });
  document.querySelector('#closeList').addEventListener('click', () => document.querySelector('#sidebar').classList.remove('open'));
  document.querySelector('#resetView').addEventListener('click', resetView);
  document.querySelector('#zoomIn').addEventListener('click', () => zoom(0.8));
  document.querySelector('#zoomOut').addEventListener('click', () => zoom(1.25));
  updateClock(); setInterval(updateClock, 1000);
}
function updateClock() {
  document.querySelector('#clock').textContent = new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Taipei', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false }).format(new Date());
}
function renderCountyList() {
  const rows = state.counties.filter(c => `${c.en} ${c.zh}`.toLowerCase().includes(state.search));
  document.querySelector('#countyCount').textContent = rows.length;
  document.querySelector('#countyList').innerHTML = rows.map((c,i) => {
    const leader = leaderFor(c.code);
    const color = leader ? partyInfo[leader.key].color : '#8c9b9d';
    return `<button class="county-row ${state.selected === c.code ? 'active' : ''}" data-code="${c.code}"><span class="county-index">${String(i+1).padStart(2,'0')}</span><span class="county-names"><strong>${esc(c.en)}</strong><small>${esc(c.zh)}</small></span><span class="county-state" style="--county-color:${color}">${leader ? partyInfo[leader.key].short : '—'}</span>${icon('chevron',15)}</button>`;
  }).join('') || '<div class="no-search">No county found · 找不到縣市</div>';
  document.querySelectorAll('.county-row').forEach(el => el.addEventListener('click', () => selectCounty(el.dataset.code)));
}
function renderRaceCard() {
  const node = document.querySelector('#raceCard');
  const county = state.byCode.get(state.selected);
  if (!county) {
    node.innerHTML = `<div class="panel-tag">02 / SELECT A RACE <span>選擇選區</span></div><div class="race-empty-art"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit-center">22</div></div><h3>Pick a place<br>on the map.</h3><p>Click any county or city to see its candidates and live count.</p><p class="tc">點選地圖上的縣市，查看候選人與即時開票數據。</p><div class="race-empty-footer">${icon('info',16)} Every race, one place at a time.</div>`;
    return;
  }
  const candidates = candidatesWithVotes(county);
  const race = resultFor(county.code);
  const total = candidates.reduce((sum,c) => sum + (c.votes || 0), 0);
  const leader = total ? candidates[0] : null;
  node.innerHTML = `<div class="panel-tag">02 / RACE DETAIL <span>選區詳情</span><button class="card-close" id="closeRace" aria-label="Close race detail">${icon('close',16)}</button></div><div class="race-header"><div><span class="race-location">${esc(county.zh)} <i>·</i> ${esc(county.en)}</span><h3>${esc(county.en.replace(/ (City|County)$/,''))}<span>.</span></h3><p>${county.en.endsWith('City') ? 'MAYOR' : 'COUNTY MAGISTRATE'} <span>·</span> ${county.en.endsWith('City') ? '市長' : '縣長'}選舉</p></div><div class="race-count">${String(candidates.length).padStart(2,'0')}<small>CANDIDATES<br>位候選人</small></div></div><div class="race-progress"><div><span>${race.available ? (candidates.some(c => c.elected) ? 'WINNER · 當選' : 'CURRENT LEADER · 目前領先') : 'AWAITING COUNT · 等待開票'}</span><strong>${total ? `${fmt(total)} votes` : '—'}</strong></div><div class="progress-line"><i style="width:${total ? Math.min(100, Math.max(8, (leader.pct || 0)*100)) : 0}%;background:${leader ? partyInfo[leader.key].color : '#718387'}"></i></div></div><div class="candidate-label"><span>THE BALLOT <small>候選人名單</small></span><span>${race.sourceKind === 'etnews-via-udn' ? 'REPORTED SHARE <small>已回報票數占比</small>' : 'VOTE SHARE <small>得票率</small>'}</span></div><div class="candidate-list">${candidates.map((c,i) => `<div class="candidate ${i===0 && total ? 'candidate-leading' : ''}"><div class="candidate-top"><span class="ballot-no">${c.number}</span><div class="candidate-person"><strong>${esc(c.name)}</strong><small>${esc(romanize(c.name))}</small></div><div class="candidate-score"><strong>${c.pct === null ? '—' : `${(c.pct*100).toFixed(1)}%`}</strong><small>${c.votes === null ? '未提供票數' : `${fmt(c.votes)} 票`}</small></div></div><div class="candidate-party"><i style="background:${partyInfo[c.key].color}"></i>${esc(c.party)} <span>· ${partyInfo[c.key].en}</span>${c.elected ? '<b>當選</b>' : ''}</div>${c.pct !== null ? `<div class="candidate-bar"><i style="width:${(c.pct*100).toFixed(2)}%;background:${partyInfo[c.key].color}"></i></div>` : ''}</div>`).join('')}</div><a class="race-source" href="${esc(race.available ? race.sourceUrl : county.source)}" target="_blank" rel="noopener noreferrer">${race.sourceKind === 'etnews-via-udn' ? 'Early tally: 東森 via UDN · 媒體報票（僅列已提供的候選人票數）；非中選會正式結果' : 'Vote count: CEC · 中選會開票數據'} ${icon('arrow',14)}</a>`;
  document.querySelector('#closeRace').addEventListener('click', () => { state.selected = null; renderCountyList(); renderRaceCard(); updateMapColors(); resetView(); });
}
function renderSeatsCard() {
  const called = Object.fromEntries(majorCodes.map(key => [key,0]));
  const leading = Object.fromEntries(majorCodes.map(key => [key,0]));
  for (const county of state.counties) {
    const candidates = candidatesWithVotes(county);
    if (!candidates.length) continue;
    if ((candidates[0].votes || 0) > 0) leading[candidates[0].key]++;
    const winner = candidates.find(c => c.elected);
    if (winner) called[winner.key]++;
  }
  const calledTotal = Object.values(called).reduce((a,b)=>a+b,0);
  const swings = Object.fromEntries(majorCodes.map(key => [key,{ gain:0, loss:0 }]));
  for (const county of state.counties) {
    const winner = candidatesWithVotes(county).find(c => c.elected);
    const previous = previousWinner[county.code];
    if (winner && previous && winner.key !== previous) {
      swings[winner.key].gain++;
      swings[previous].loss++;
    }
  }
  document.querySelector('#seatsCard').innerHTML = `<div class="seats-head"><div><div class="panel-tag">03 / THE BIG PICTURE <span>全國席次</span></div><h3>Seats at a glance<span>.</span></h3><p>Mayors & county magistrates · 縣市首長</p></div><div class="seat-count"><strong>${calledTotal}<span>/22</span></strong><small>CALLED · 已當選</small></div></div><div class="seat-rule"></div><div class="seat-table-head"><span>PARTY / 政黨</span><span>2022</span><span>2026</span><span>±</span></div><div class="seat-rows">${majorCodes.map(key => {const p=partyInfo[key]; const delta = calledTotal ? swings[key].gain - swings[key].loss : null; return `<div class="seat-row"><div class="party-cell"><div class="party-logo ${key.toLowerCase()}">${p.logo ? `<img src="${p.logo}" alt="${p.en} logo">` : key==='IND' ? '●' : '✦'}</div><div><strong>${p.short} <span>${p.zh}</span></strong><small>${p.en}</small></div></div><b>${p.before}</b><b class="after-count">${called[key]}</b><b class="delta ${delta===null?'muted':delta>0?'positive':delta<0?'negative':''}">${delta===null?'—':delta>0?'+'+delta:delta}</b></div><div class="party-leader"><span>LEADER · 黨主席</span><strong>${p.leaderZh} <em>${p.leaderEn}</em></strong></div>`;}).join('')}</div><div class="seat-foot"><span class="seat-foot-dot"></span>${calledTotal === 22 ? 'All 22 races called · 22 個選區已確認' : `${Object.values(leading).reduce((a,b)=>a+b,0)} races reporting · ${calledTotal} officially called / ${Object.values(leading).reduce((a,b)=>a+b,0)} 區開票中`}</div>`;
  if (calledTotal) {
    document.querySelectorAll('#seatsCard .party-leader').forEach((row, index) => {
      const swing = swings[majorCodes[index]];
      row.insertAdjacentHTML('afterend', '<div class="party-swing">GAIN / 新增 <b>+' + swing.gain + '</b><span>LOSS / 失去 <b>−' + swing.loss + '</b></span></div>');
    });
  }
}
function setStatus(status, checkedAt) {
  state.status = status; state.checkedAt = checkedAt;
  const badge = document.querySelector('#liveBadge');
  badge.className = `live-badge ${status}`;
  badge.querySelector('span:last-child').textContent = ({ live:`${state.sourceLabel} LIVE · 開票中`, final:'FINAL · 全部當選', partial:'PARTIAL · 部分延遲', error:'SOURCE UNAVAILABLE · 連線異常', waiting:'WAITING · 等待開票' })[status] || 'CHECKING RESULTS';
  const checked = checkedAt ? `${timeString(checkedAt)} TST` : '—';
  const lastGood = state.lastGoodAt ? ` · last confirmed ${timeString(state.lastGoodAt)} TST` : '';
  document.querySelector('#footerStatus').textContent = `${state.sourceLabel} · checked ${checked}${status === 'partial' || status === 'error' ? lastGood : ''} · ${STATIC_SITE ? 'checking live data every 15s' : '15s check'}`;
  document.querySelector('#mapSubtitle').textContent = status === 'live' || status === 'final' ? `${state.sourceLabel} · Last checked ${checked} · Drag to pan` : status === 'partial' || status === 'error' ? `部分資料延遲 · Last confirmed ${timeString(state.lastGoodAt)} TST · Drag to pan` : `等待開票 · Awaiting count · Last checked ${checked}`;
}
async function refreshResults() {
  if (refreshing) return;
  refreshing = true;
  try {
    let response;
    if (STATIC_SITE) {
      try {
        const slot = Math.floor(Date.now() / 30_000);
        for (let offset = 0; offset < 6; offset++) {
          const candidate = await fetch(`${LIVE_BUCKET_URL}/${slot - offset}.json`, { cache:'no-store', signal:AbortSignal.timeout(8_000) });
          if (candidate.ok) { response = candidate; break; }
        }
        if (!response) throw new Error('No recent live snapshot');
      } catch {
        try {
          response = await fetch(LIVE_RESULTS_URL, { cache:'no-store', signal:AbortSignal.timeout(15_000) });
          if (!response.ok) throw new Error(`Live feed HTTP ${response.status}`);
        } catch {
          response = await fetch(`${BASE}results.json?t=${Date.now()}`, { cache:'no-store', signal:AbortSignal.timeout(15_000) });
        }
      }
    } else {
      response = await fetch('/api/results', { cache:'no-store', signal:AbortSignal.timeout(40_000) });
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    state.results = new Map((data.races || []).map(r => [r.code,r]));
    const sourceKinds = new Set((data.races || []).filter(race => race.available).map(race => race.sourceKind));
    state.sourceLabel = sourceKinds.has('etnews-via-udn') ? sourceKinds.has('cec') ? 'CEC + 東森/UDN' : '東森/UDN · media tally' : 'CEC';
    document.querySelector('.sidebar-foot strong').textContent = sourceKinds.has('etnews-via-udn') ? '東森媒體報票 · UDN 轉載' : 'Official CEC data';
    document.querySelector('.sidebar-foot a').href = sourceKinds.has('etnews-via-udn') ? 'https://udn.com/vote2026/open' : CEC_URL;
    const confirmedTimes = (data.races || []).map(race => race.updatedAt).filter(Boolean);
    if (confirmedTimes.length) state.lastGoodAt = confirmedTimes.sort().at(-1);
    const allFinal = data.races?.length === 22 && data.races.every(race => Object.values(race.elected || {}).some(Boolean));
    const overdue = STATIC_SITE && !allFinal && Date.now() - new Date(data.checkedAt).getTime() > 3 * 60_000;
    const status = allFinal ? 'final' : data.available ? (data.staleRaces > 0 || overdue ? 'partial' : 'live') : data.sourceErrors > 0 && Date.now() >= COUNT_START ? 'error' : 'waiting';
    setStatus(status, data.checkedAt);
    renderCountyList(); renderRaceCard(); renderSeatsCard(); updateMapColors();
  } catch (error) {
    setStatus('error', state.checkedAt);
    console.warn('Election results unavailable', error);
  } finally {
    refreshing = false;
  }
}

function project([lon,lat]) { return { x:(lon-120.30)*21.5, y:(lat-24.0)*21.5 }; }
function buildShape(rings) {
  const outer = rings[0].map(project);
  if (outer.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(outer[0].x, outer[0].y);
  for (let i=1;i<outer.length;i++) shape.lineTo(outer[i].x,outer[i].y);
  for (const holeRing of rings.slice(1)) {
    const hole = holeRing.map(project);
    if (hole.length < 3) continue;
    const path = new THREE.Path();
    path.moveTo(hole[0].x,hole[0].y);
    for (let i=1;i<hole.length;i++) path.lineTo(hole[i].x,hole[i].y);
    shape.holes.push(path);
  }
  return shape;
}
function addPolygon(poly, code) {
  const shape = buildShape(poly);
  if (!shape) return;
  const geometry = new THREE.ExtrudeGeometry(shape, { depth:0.92, bevelEnabled:true, bevelThickness:0.12, bevelSize:0.14, bevelSegments:2, curveSegments:1, steps:1 });
  geometry.rotateX(-Math.PI/2);
  const top = new THREE.MeshStandardMaterial({ color:'#718284', roughness:0.83, metalness:0.04, side:THREE.DoubleSide });
  const side = new THREE.MeshStandardMaterial({ color:'#40545b', roughness:0.89, metalness:0.05 });
  const mesh = new THREE.Mesh(geometry,[top,side]);
  mesh.position.y = 0.08;
  mesh.userData.code = code;
  mesh.castShadow = true; mesh.receiveShadow = true;
  mapGroup.add(mesh);
  if (!countyMeshes.has(code)) countyMeshes.set(code,[]);
  countyMeshes.get(code).push(mesh);
  const outlinePoints = poly[0].map(coord => { const p=project(coord); return new THREE.Vector3(p.x,1.15,-p.y); });
  if (outlinePoints.length > 2) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(outlinePoints), new THREE.LineBasicMaterial({ color:'#d3e2de', transparent:true, opacity:0.55 }));
    mapGroup.add(line);
  }
}
async function initMap() {
  const host = document.querySelector('#mapCanvas');
  const topo = await (await fetch(`${BASE}counties-10t.json`)).json();
  const geo = feature(topo, topo.objects.counties);
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#071a20', 0.0022);
  camera = new THREE.PerspectiveCamera(42, host.clientWidth / host.clientHeight, 0.1, 600);
  const mobileView = host.clientWidth < 600;
  camera.position.set(mobileView ? 25 : 21, mobileView ? 175 : 137, mobileView ? 110 : 80);
  renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, powerPreference:'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
  renderer.setSize(host.clientWidth,host.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight('#dbf2ee','#193438',2.0));
  const sun = new THREE.DirectionalLight('#fff2d7',2.8); sun.position.set(-50,90,25); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-110; sun.shadow.camera.right=110; sun.shadow.camera.top=110; sun.shadow.camera.bottom=-110; sun.shadow.bias=-0.0005; scene.add(sun);
  const fill = new THREE.DirectionalLight('#57a2b6',0.9); fill.position.set(70,45,-60); scene.add(fill);
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(320,320),new THREE.MeshStandardMaterial({color:'#0a242b',roughness:0.93,metalness:0.06,transparent:true,opacity:0.25})); ocean.rotation.x=-Math.PI/2; ocean.position.y=-2.0; ocean.receiveShadow=true; scene.add(ocean);
  mapGroup = new THREE.Group(); scene.add(mapGroup);
  for (const f of geo.features) {
    const code = f.properties.COUNTYCODE;
    const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
    for (const poly of polys) addPolygon(poly,code);
  }
  for (const [code,radius] of [['10016',3.4],['09020',3.8],['09007',4.3],['63000',2.2]]) {
    const point = project(places[code]);
    const hit = new THREE.Mesh(new THREE.CircleGeometry(radius,24),new THREE.MeshBasicMaterial({ transparent:true,opacity:0,depthWrite:false }));
    hit.rotation.x = -Math.PI/2;
    hit.position.set(point.x,1.4,-point.y);
    hit.userData.code = code;
    scene.add(hit); hitMeshes.push(hit);
  }
  controls = new MapControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.dampingFactor=0.08; controls.screenSpacePanning=false;
  controls.minDistance=22; controls.maxDistance=210; controls.maxPolarAngle=1.24; controls.minPolarAngle=0.14;
  controls.target.set(mobileView ? 7 : 0,0,7); controls.update();
  raycaster = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown',e => { pointerDown={x:e.clientX,y:e.clientY}; });
  renderer.domElement.addEventListener('pointerup',e => {
    if (!pointerDown || Math.hypot(e.clientX-pointerDown.x,e.clientY-pointerDown.y)>5) return;
    const hit = pickCounty(e); if (hit) selectCounty(hit);
  });
  renderer.domElement.addEventListener('pointermove',e => {
    const hit = pickCounty(e); if (hit !== state.hovered) { state.hovered=hit; renderer.domElement.style.cursor=hit?'pointer':'grab'; updateMapColors(); }
  });
  renderer.domElement.addEventListener('pointerleave',()=>{state.hovered=null;updateMapColors();});
  for (const county of state.counties) {
    const code = county.code;
    const el = document.createElement('div'); el.className='map-label'; el.dataset.code=code;
    const shortName=/^(Hsinchu|Chiayi) /.test(county.en) ? county.en : county.en.replace(/ (City|County)$/,'');
    el.innerHTML=`<strong>${esc(shortName)}</strong><small>${esc(county.zh)}</small>`;
    el.title=`${county.en} · ${county.zh}`;
    document.querySelector('#mapLabels').appendChild(el); labels.set(code,el);
  }
  const observer = new ResizeObserver(() => { camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();renderer.setSize(host.clientWidth,host.clientHeight); });
  observer.observe(host);
  state.mapReady=true; updateMapColors();
  animate();
}
function pickCounty(event) {
  const rect=renderer.domElement.getBoundingClientRect();
  const mouse=new THREE.Vector2(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(mouse,camera);
  const meshes=[...hitMeshes,...countyMeshes.values()].flat();
  const hits=raycaster.intersectObjects(meshes,false);
  return hits[0]?.object.userData.code || null;
}
function updateMapColors() {
  if (!state.mapReady) return;
  for (const [code,meshes] of countyMeshes) {
    const candidates = state.byCode.has(code) ? candidatesWithVotes(state.byCode.get(code)) : [];
    const leader = candidates[0];
    let color = new THREE.Color('#74868a');
    if (leader?.votes > 0) {
      const margin = Math.max(0,(leader.pct || 0) - (candidates[1]?.pct || 0));
      const depth = Math.min(1,margin/0.35);
      color = new THREE.Color(partyInfo[leader.key].color).lerp(new THREE.Color('#d4e4df'),0.67-depth*0.55);
    }
    if (code===state.selected) color.lerp(new THREE.Color('#f1f5d9'),0.24);
    else if (code===state.hovered) color.lerp(new THREE.Color('#fff7d9'),0.16);
    meshes.forEach(mesh => { mesh.material[0].color.copy(color); mesh.material[1].color.copy(color).multiplyScalar(0.53); });
    const label=labels.get(code); if (label) label.classList.toggle('selected',code===state.selected);
  }
}
function selectCounty(code) {
  if (!state.byCode.has(code)) return;
  state.selected=code; renderCountyList(); renderRaceCard(); updateMapColors();
  document.querySelector('#sidebar').classList.remove('open');
  const point=project(places[code] || countyCenter(code));
  const target = new THREE.Vector3(point.x,0,-point.y);
  const distance = ['63000','10017','10018','10020','09007'].includes(code) ? 35 : 51;
  const offset = camera.position.clone().sub(controls.target).normalize().multiplyScalar(distance);
  focusAnimation={ fromTarget:controls.target.clone(), toTarget:target, fromCamera:camera.position.clone(), toCamera:target.clone().add(offset), start:performance.now(), duration:850 };
  if (window.matchMedia('(max-width:800px)').matches) window.setTimeout(showMobileResults, 500);
}
function showMobileResults() {
  document.querySelector('.right-rail')?.scrollIntoView({ behavior:'smooth', block:'start' });
}
function countyCenter(code) {
  const meshes=countyMeshes.get(code)||[];
  const box=new THREE.Box3(); meshes.forEach(m=>box.expandByObject(m));
  const center=box.getCenter(new THREE.Vector3());
  return [center.x/21.5+120.3, -center.z/21.5+24];
}
function resetView() {
  if (!controls) return;
  const mobileView = document.querySelector('#mapCanvas').clientWidth < 600;
  focusAnimation={ fromTarget:controls.target.clone(), toTarget:new THREE.Vector3(mobileView ? 7 : 0,0,7), fromCamera:camera.position.clone(), toCamera:new THREE.Vector3(mobileView ? 25 : 21,mobileView ? 175 : 137,mobileView ? 110 : 80), start:performance.now(), duration:900 };
}
function zoom(factor) {
  const delta=camera.position.clone().sub(controls.target).multiplyScalar(factor);
  camera.position.copy(controls.target).add(delta); controls.update();
}
function updateLabels() {
  if (!camera || !renderer) return;
  const rect=renderer.domElement.getBoundingClientRect();
  const overview=Math.min(1,Math.max(0,(camera.position.distanceTo(controls.target)-70)/45));
  const mobile=rect.width<600;
  const compact=mobile ? 0.8 : 1;
  for (const [code,el] of labels) {
    const p=project(places[code] || countyCenter(code));
    const vector=new THREE.Vector3(p.x,2,-p.y).project(camera);
    const visible=vector.z<1 && vector.z>-1 && Math.abs(vector.x)<1.05 && Math.abs(vector.y)<1.05;
    el.style.display=visible?'flex':'none';
    el.style.left=`${(vector.x*.5+.5)*rect.width}px`;
    el.style.top=`${(-vector.y*.5+.5)*rect.height}px`;
    const [dx,dy]=(mobile ? mobileLabelOffsets[code] : null) || overviewLabelOffsets[code] || [0,0];
    el.style.setProperty('--label-dx',`${dx*overview*compact}px`);
    el.style.setProperty('--label-dy',`${dy*overview*compact}px`);
  }
}
function animate(now=performance.now()) {
  requestAnimationFrame(animate);
  if (focusAnimation) {
    const t=Math.min(1,(now-focusAnimation.start)/focusAnimation.duration);
    const eased=1-Math.pow(1-t,3);
    controls.target.lerpVectors(focusAnimation.fromTarget,focusAnimation.toTarget,eased);
    camera.position.lerpVectors(focusAnimation.fromCamera,focusAnimation.toCamera,eased);
    if (t>=1) focusAnimation=null;
  }
  controls.update(); updateLabels(); renderer.render(scene,camera);
}

async function main() {
  mountShell();
  try {
    state.counties = await (await fetch(`${BASE}candidates.json`)).json();
    state.byCode = new Map(state.counties.map(c=>[c.code,c]));
    renderCountyList(); renderRaceCard(); renderSeatsCard();
    await initMap();
    const initialCounty = new URLSearchParams(location.search).get('county');
    if (initialCounty && state.byCode.has(initialCounty)) selectCounty(initialCounty);
    refreshResults();
    setInterval(refreshResults, CHECK_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshResults(); });
    window.addEventListener('online', refreshResults);
  } catch (error) {
    console.error(error);
    document.querySelector('#mapCanvas').innerHTML='<div class="load-error">Map data could not be loaded. Please refresh the page.<br>地圖資料無法載入，請重新整理。</div>';
  }
}
main();
