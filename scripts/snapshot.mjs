import fs from 'node:fs/promises';

const treeResponse = await fetch('https://vote.cec.gov.tw/2026-local/assets/def/tree-compiled.2026-local.min.json');
if (!treeResponse.ok) throw new Error(`CEC county metadata: ${treeResponse.status}`);
const tree = await treeResponse.json();
const ids = tree._AREAROOT.next;
const data = [];
for (const id of ids) {
  const county = tree[id];
  const code = county.serial.c;
  const url = `https://vote.cec.gov.tw/2026-local/zh-TW/CC/${code}000000000000.html`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const html = await response.text();
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(match => [...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(cell => cell[1].replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()))
    .filter(cells => cells.length >= 4 && /^\d+$/.test(cells[0]))
    .map(cells => ({ number: Number(cells[0]), name: cells[1], party: cells[3] }));
  data.push({ code, zh: county.zh, en: county.en, candidates: rows, source: url });
  process.stdout.write(`${county.en}: ${rows.length}\n`);
}
await fs.mkdir('public', { recursive: true });
await fs.writeFile('public/candidates.json', JSON.stringify(data, null, 2));
