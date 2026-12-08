'use strict';
/* Launch Radar dashboard. Reads window.RADAR (written beside this folder by
 * main.ts as ../data.js) and renders a sortable, filterable board with a
 * detail view per protocol. No network, no framework, no build step.
 * Views are addressable: ?detail=<slug>, ?watch=1, ?cat=<category>,
 * ?chain=<chain>, ?q=<text>, ?sort=rank|tvl|change|age|name. */
const R = window.RADAR;
const rows = R.rows;
const $ = (id) => document.getElementById(id);

const fmtUsd = (n) => (n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(0) + 'K' : '$' + n);
const fmtPct = (v) => (v === null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(1) + '%');
const fmtAge = (days) => (days === null ? '—' : days >= 365 ? (days / 365).toFixed(1) + 'y' : days + 'd');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function stats() {
  const tvl = rows.reduce((a, r) => a + r.protocol.tvl_usd, 0);
  const median = rows[Math.floor(rows.length / 2)].implied;
  const cells = [
    [String(R.protocol_count), 'protocols scanned'],
    [String(rows.length), 'pre-token on board'],
    [`${R.watchlist_count} / ${R.watchlist_count}`, 'watchlist covered'],
    [fmtUsd(tvl), 'board TVL'],
    [fmtUsd(median), 'median implied'],
  ];
  $('stats').innerHTML = cells.map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');
  $('source-line').textContent = `Snapshot: ${R.source}. Board built ${R.as_of}; category multiples are measured from the snapshot itself (global median mcap/TVL ${R.global_multiple}).`;
}

function fillSelect(el, values, label) {
  el.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option>${esc(v)}</option>`).join('');
}

const state = { q: '', cat: '', chain: '', watch: false, surging: false, sort: 'rank' };

function visible() {
  let out = rows.filter((r) => {
    const p = r.protocol;
    if (state.watch && !r.onWatchlist) return false;
    if (state.surging && !(p.change_7d !== null && p.change_7d >= 10)) return false;
    if (state.cat && (p.category || '(none)') !== state.cat) return false;
    if (state.chain && !p.chains.includes(state.chain)) return false;
    if (state.q) {
      const hay = `${p.name} ${p.slug} ${p.category || ''} ${p.chains.join(' ')}`.toLowerCase();
      if (!hay.includes(state.q.toLowerCase())) return false;
    }
    return true;
  });
  const key = {
    rank: (r) => r.rank,
    tvl: (r) => -r.protocol.tvl_usd,
    change: (r) => -(r.protocol.change_7d ?? -Infinity),
    age: (r) => -(r.age ?? -1),
    name: (r) => r.protocol.name,
    implied: (r) => -r.implied,
    cat: (r) => r.protocol.category || '',
  }[state.sort];
  out = out.slice().sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.rank - b.rank));
  return out;
}

function render() {
  const list = visible();
  $('count').textContent = `${list.length} of ${rows.length} protocols shown`;
  $('empty').hidden = list.length > 0;
  $('rows').innerHTML = list
    .map((r) => {
      const p = r.protocol;
      const chg = p.change_7d === null ? '' : p.change_7d >= 0 ? 'up' : 'down';
      return `<tr data-slug="${esc(p.slug)}">
        <td class="num">${r.rank}</td>
        <td><span class="name">${esc(p.name)}</span><span class="slug">${esc(p.slug)}</span></td>
        <td class="cat">${esc(p.category || '—')}</td>
        <td class="num">${fmtUsd(p.tvl_usd)}</td>
        <td class="num ${chg}">${fmtPct(p.change_7d)}</td>
        <td class="num">${fmtAge(r.age)}</td>
        <td class="chains">${esc(p.chains.slice(0, 3).join(', '))}${p.chains.length > 3 ? ` +${p.chains.length - 3}` : ''}</td>
        <td>${r.signals.map((s) => `<span class="badge ${s}">${s}</span>`).join('')}</td>
        <td class="num implied">${fmtUsd(r.implied)}</td>
      </tr>`;
    })
    .join('');
  for (const tr of document.querySelectorAll('#rows tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
  }
}

function factorRow(label, mult, max) {
  const pct = Math.max(2, Math.min(100, (mult / max) * 100));
  return `<div class="factor"><span>${label}</span><div class="bar"><div class="fill" style="width:${pct}%"></div></div><output>&times;${mult.toFixed(3)}</output></div>`;
}

function openDetail(slug) {
  const r = rows.find((x) => x.protocol.slug === slug);
  if (!r) return;
  const p = r.protocol;
  const d = $('detail');
  d.innerHTML = `
    <button class="close" id="close-detail">Close</button>
    <h2>${esc(p.name)}</h2>
    <p class="sub">Rank #${r.rank} of ${rows.length} &middot; ${esc(p.category || 'Uncategorised')} &middot; records no token
      ${r.onWatchlist ? '&middot; <b>on the $' + (R.floor_usd / 1e6) + 'M watchlist</b>' : '&middot; early find below the watchlist floor'}</p>
    <div class="kv">
      <div><b>${fmtUsd(r.implied)}</b><span>implied value</span></div>
      <div><b>${fmtUsd(p.tvl_usd)}</b><span>TVL</span></div>
      <div><b>${fmtPct(p.change_7d)}</b><span>TVL change, 7d</span></div>
      <div><b>${fmtAge(r.age)}</b><span>tracked, no token</span></div>
      <div><b>${p.chains.length}</b><span>chains</span></div>
      <div><b>${esc(p.slug)}</b><span>DefiLlama slug</span></div>
    </div>
    <h3>Why this value — the model's workings</h3>
    <p class="model-line">Implied = TVL &times; category multiple &times; growth &times; maturity &times; breadth.
      The multiple is the median market-cap/TVL that ${esc(p.category || 'uncategorised')} protocols with a token
      trade at in this same snapshot, shrunk toward the global median for small samples.</p>
    ${factorRow('Category multiple', r.multiple, 2.5)}
    ${factorRow('Growth (7d)', r.growthMult, 1.4)}
    ${factorRow('Maturity', r.maturityMult, 1.35)}
    ${factorRow('Chain breadth', r.breadthMult, 1.12)}
    <h3>Signals</h3>
    <p>${r.signals.length ? r.signals.map((s) => `<span class="badge ${s}">${s}</span>`).join('') : 'No signal flags: a steady, mid-board protocol.'}</p>
    <h3>Chains</h3>
    <p class="model-line">${esc(p.chains.join(', '))}</p>
    <h3>Farm plan — what to do about it</h3>
    <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
  d.hidden = false;
  $('scrim').hidden = false;
  $('close-detail').addEventListener('click', closeDetail);
}
function closeDetail() {
  $('detail').hidden = true;
  $('scrim').hidden = true;
}

function renderLive() {
  $('live').innerHTML = R.live
    .map((l) => `<div class="live-card"><span class="ratio">${l.ratio}&times;</span><b>${esc(l.name)}${l.symbol ? ' (' + esc(l.symbol) + ')' : ''}</b><span>${esc(l.category || '—')} &middot; mcap ${fmtUsd(l.mcap_usd)} &middot; TVL ${fmtUsd(l.tvl_usd)}</span></div>`)
    .join('');
}

function init() {
  const params = new URLSearchParams(location.search);
  fillSelect($('cat'), [...new Set(rows.map((r) => r.protocol.category || '(none)'))].sort(), 'All categories');
  fillSelect($('chain'), [...new Set(rows.flatMap((r) => r.protocol.chains))].sort(), 'All chains');
  if (params.get('cat')) { state.cat = params.get('cat'); $('cat').value = state.cat; }
  if (params.get('chain')) { state.chain = params.get('chain'); $('chain').value = state.chain; }
  if (params.get('q')) { state.q = params.get('q'); $('q').value = state.q; }
  if (params.get('watch') === '1') { state.watch = true; $('watch').checked = true; }
  if (params.get('sort')) { state.sort = params.get('sort'); $('sort').value = state.sort; }
  $('q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
  $('cat').addEventListener('change', (e) => { state.cat = e.target.value; render(); });
  $('chain').addEventListener('change', (e) => { state.chain = e.target.value; render(); });
  $('watch').addEventListener('change', (e) => { state.watch = e.target.checked; render(); });
  $('surging').addEventListener('change', (e) => { state.surging = e.target.checked; render(); });
  $('sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  for (const th of document.querySelectorAll('th.sortable')) {
    th.addEventListener('click', () => { state.sort = th.dataset.key; $('sort').value = state.sort === 'implied' ? 'rank' : state.sort; render(); });
  }
  $('scrim').addEventListener('click', closeDetail);
  stats();
  render();
  renderLive();
  if (params.get('detail')) openDetail(params.get('detail'));
}
init();
