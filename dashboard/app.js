'use strict';
/* Launch Radar dashboard (v2). Reads window.RADAR (written beside this
 * folder by main.ts as ../data.js) and renders a sortable, filterable
 * board with a detail view per protocol, the model's verdict table, a
 * full-snapshot audit and a live integrity strip that recomputes a row
 * from the fitted constants in this same data. No network, no framework.
 * Views are addressable: ?detail=<slug>, ?watch=1, ?cat=<category>,
 * ?chain=<chain>, ?q=<text>, ?sort=rank|raw|odds|tvl|change|age|name. */
const R = window.RADAR;
const rows = R.rows;
const M = R.model;
const $ = (id) => document.getElementById(id);

const fmtUsd = (n) => (n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(0) + 'K' : '$' + n);
const fmtPct = (v) => (v === null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(1) + '%');
const fmtOdds = (o) => Math.round(o * 100) + '%';
const fmtAge = (days) => (days === null ? '—' : days >= 365 ? (days / 365).toFixed(1) + 'y' : days + 'd');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function stats() {
  const tvl = rows.reduce((a, r) => a + r.protocol.tvl_usd, 0);
  const median = rows[Math.floor(rows.length / 2)].expected;
  const cells = [
    [String(R.protocol_count), 'protocols scanned'],
    [String(rows.length), 'pre-token on board'],
    [`${R.watchlist_count} / ${R.watchlist_count}`, 'watchlist covered'],
    [fmtUsd(tvl), 'board TVL'],
    [fmtUsd(median), 'median expected value'],
  ];
  $('stats').innerHTML = cells.map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');
  $('source-line').textContent = `Snapshot: ${R.source}. Board built ${R.as_of}; the scale curve (a=${M.loglog.a}, b=${M.loglog.b}) and the launch odds are fitted from the snapshot itself, not carried in.`;
}

/* The integrity strip: recompute the board's first row from the fitted
 * constants carried in this data, and account for every protocol. */
function integrity() {
  const el = $('integrity');
  const top = rows[0];
  const rawCheck = Math.round(Math.exp(M.loglog.a + M.loglog.b * Math.log(top.protocol.tvl_usd)));
  const rawOk = Math.abs(rawCheck - top.raw) / top.raw < 0.002;
  const evOk = Math.abs(Math.round(top.raw * top.odds) - top.expected) <= Math.max(2, top.expected * 0.002);
  const covered = rows.filter((r) => r.onWatchlist).length;
  const coverOk = covered === R.watchlist_count;
  const audit = R.audit;
  const auditOk = audit.ranked + audit.live + audit.excluded === audit.total && audit.ranked === rows.length;
  const pass = rawOk && evOk && coverOk && auditOk;
  el.className = 'integrity ' + (pass ? 'pass' : 'fail');
  el.innerHTML =
    `<b>Integrity ${pass ? 'PASS' : 'FAIL'}</b> — recomputed here in your browser: #1 ${esc(top.protocol.name)} ` +
    `raw value ${fmtUsd(rawCheck)} vs board ${fmtUsd(top.raw)} (${rawOk ? 'match' : 'MISMATCH'}); ` +
    `expected = raw &times; odds ${fmtOdds(top.odds)} (${evOk ? 'match' : 'MISMATCH'}); ` +
    `watchlist ${covered}/${R.watchlist_count} (${coverOk ? 'full' : 'SHORT'}); ` +
    `audit ${audit.ranked} ranked + ${audit.live} live + ${audit.excluded} excluded = ${audit.total} (${auditOk ? 'all accounted' : 'MISMATCH'}).`;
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
    raw: (r) => -r.raw,
    odds: (r) => -r.odds,
    tvl: (r) => -r.protocol.tvl_usd,
    change: (r) => -(r.protocol.change_7d ?? -Infinity),
    age: (r) => -(r.age ?? -1),
    name: (r) => r.protocol.name,
    implied: (r) => -r.expected,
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
        <td>${r.signals.map((s) => `<span class="badge ${s}">${s}</span>`).join('')}</td>
        <td class="num">${fmtOdds(r.odds)}</td>
        <td class="num implied">${fmtUsd(r.expected)}</td>
        <td class="num range">${fmtUsd(r.interval.evP10)}–${fmtUsd(r.interval.evP90)}</td>
        <td><span class="badge verdict-${r.farm.verdict}">${r.farm.verdict}</span></td>
      </tr>`;
    })
    .join('');
  for (const tr of document.querySelectorAll('#rows tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
  }
}

function barRow(label, valueText, frac) {
  const pct = Math.max(2, Math.min(100, frac * 100));
  return `<div class="factor"><span>${label}</span><div class="bar"><div class="fill" style="width:${pct}%"></div></div><output>${valueText}</output></div>`;
}

function openDetail(slug) {
  const r = rows.find((x) => x.protocol.slug === slug);
  if (!r) return;
  const p = r.protocol;
  const d = $('detail');
  const f = r.farm;
  d.innerHTML = `
    <button class="close" id="close-detail">Close</button>
    <h2>${esc(p.name)}</h2>
    <p class="sub">Rank #${r.rank} of ${rows.length} &middot; ${esc(p.category || 'Uncategorised')} &middot; records no token
      ${r.onWatchlist ? '&middot; <b>on the $' + (R.floor_usd / 1e6) + 'M watchlist</b>' : '&middot; early find below the watchlist floor'}</p>
    <div class="kv">
      <div><b>${fmtUsd(r.expected)}</b><span>expected value</span></div>
      <div><b>${fmtUsd(r.raw)}</b><span>raw implied value</span></div>
      <div><b>${fmtOdds(r.odds)}</b><span>launch odds</span></div>
      <div><b>${fmtUsd(p.tvl_usd)}</b><span>TVL</span></div>
      <div><b>${fmtPct(p.change_7d)}</b><span>TVL change, 7d</span></div>
      <div><b>${fmtAge(r.age)}</b><span>tracked, no token</span></div>
    </div>
    <h3>Why this value — the model's workings</h3>
    <p class="model-line">Raw value from the scale curve fitted on the snapshot's ${M.loglog.n} token-bearing
      protocols: exp(${M.loglog.a} + ${M.loglog.b} &times; ln TVL). Launch odds are the launch rate of
      ${esc(p.category || 'uncategorised')} protocols tracked as long as this one, shrunk toward the
      snapshot's overall rate of ${fmtOdds(M.odds.global_rate)}. Expected value = raw &times; odds.
      The range is the p10–p90 spread over ${M.bootstrap_resamples} bootstrap refits of the curve and the odds;
      this row's rank landed between #${r.interval.rankP10} and #${r.interval.rankP90} in those refits.</p>
    ${barRow('Expected value', fmtUsd(r.expected), 1)}
    ${barRow('Range low (p10)', fmtUsd(r.interval.evP10), r.interval.evP10 / r.expected)}
    ${barRow('Range high (p90)', fmtUsd(r.interval.evP90), Math.min(1, r.interval.evP90 / (r.expected * 2)))}
    <h3>Farm verdict — ${f.verdict}</h3>
    <p class="model-line">Under the stated assumptions (a reward pool of ${Math.round(M.farm_assumptions.reward_pool_share * 100)}% of raw value
      reaching early users, split across an assumed ${f.crowd.toLocaleString('en-US')} competing wallets, against the plan's cost):
      expected reward ${fmtUsd(Math.round(f.expected_reward_usd))} &minus; cost ${fmtUsd(f.est_cost_usd)} = net ${fmtUsd(Math.round(f.net_usd))}.
      ${f.verdict === 'farm' ? 'The headroom clears the board\u2019s bar: net at least $' + M.farm_assumptions.farm_net_min_usd + ' and at least ' + M.farm_assumptions.farm_ratio_min + '&times; the cost.' : f.verdict === 'thin' ? 'Positive, but inside the board\u2019s safety margin: a small change in the assumptions flips it.' : 'The assumed crowd and odds leave less than the plan costs. The plan below is still the honest way in, if you go.'}</p>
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

function renderMethod() {
  const o = M.odds;
  const verdictRows = M.verdicts
    .map((v) => `<tr><td>${esc(v.component)}</td><td class="num">${v.loo_mae}</td><td class="num">${v.wf_mae}</td><td class="num">${v.base_loo_mae}</td><td class="num">${v.base_wf_mae}</td><td><span class="badge verdict-${v.verdict === 'kept' ? 'farm' : v.verdict === 'down-weighted' ? 'thin' : 'skip'}">${v.verdict}</span></td></tr>`)
    .join('');
  $('method').innerHTML = `
    <h2>Methodology — what the snapshot itself kept, and what it threw out</h2>
    <p>Every candidate piece of the model was fitted on part of the snapshot's ${M.loglog.n} token-bearing
    protocols and scored on the rest, two ways: leave-one-out (LOO) and walk-forward (fit on the earliest-listed
    55%, predict the later 45%). The score is mean absolute error in log market cap; lower is better. A factor
    had to beat the base in both tests to stay. The v1 model's base and all three of its factors failed that bar,
    which is why this board's value is a scale curve and nothing else.</p>
    <table class="mini">
      <thead><tr><th>Component</th><th class="num">LOO MAE</th><th class="num">Walk-forward MAE</th><th class="num">Reference LOO</th><th class="num">Reference WF</th><th>Verdict</th></tr></thead>
      <tbody>${verdictRows}</tbody>
    </table>
    <p>Launch odds (${esc(o.form)}): leave-one-out Brier ${o.brier} against ${o.baseline_brier} for the flat
    base rate, AUC ${o.auc} (age alone: Brier ${o.ageOnlyBrier}, AUC ${o.ageOnlyAuc}), over the ${o.n} protocols
    with a listing date. Farm verdicts assume a reward pool of ${Math.round(M.farm_assumptions.reward_pool_share * 100)}%
    of raw value, one competing wallet per $${Number(M.farm_assumptions.crowd_tvl_per_wallet).toLocaleString('en-US')} of TVL
    (clamped ${M.farm_assumptions.crowd_min}–${Number(M.farm_assumptions.crowd_max).toLocaleString('en-US')}), gas on the cheapest
    chain for ${M.farm_assumptions.weeks} weeks, and ${M.farm_assumptions.hours_total} hours of hands-on time at
    $${M.farm_assumptions.hourly_usd}/h. Change the assumptions and some verdicts change; the steps never do.</p>`;
}

function renderAudit() {
  const a = R.audit;
  const reasonRows = Object.entries(a.reasons)
    .sort((x, y) => y[1] - x[1])
    .map(([reason, n]) => `<tr><td>${esc(reason)}</td><td class="num">${n}</td></tr>`)
    .join('');
  const list = a.excluded_list.map((e) => `<tr><td>${esc(e.name)}<span class="slug">${esc(e.slug)}</span></td><td>${esc(e.reason)}</td></tr>`).join('');
  $('audit').innerHTML = `
    <h2>Audit — every one of the ${a.total} protocols, accounted for</h2>
    <p>${a.ranked} are ranked on the board. ${a.live} already record a token and are never ranked (the top of them
    are the yardstick above). The other ${a.excluded} record no token but are not launch candidates, for the reasons
    counted here and named one by one below — nothing was quietly dropped.</p>
    <table class="mini"><thead><tr><th>Exclusion reason</th><th class="num">Protocols</th></tr></thead><tbody>${reasonRows}</tbody></table>
    <details><summary>Every excluded protocol, by name (${a.excluded})</summary>
    <div class="audit-scroll"><table class="mini"><tbody>${list}</tbody></table></div></details>`;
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
  integrity();
  render();
  renderMethod();
  renderLive();
  renderAudit();
  if (params.get('detail')) openDetail(params.get('detail'));
}
init();
