const $ = s => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet');
const CHIPS = [['All', ''], ['Politics', 'politics'], ['Sports', 'sports'], ['Crypto', 'crypto'], ['Tech', 'tech'], ['Culture', 'pop-culture'], ['Business', 'business'], ['World', 'world']];
const BOARDS = [['top', 'Top Predictors', 'wins'], ['accuracy', 'Highest Accuracy', '%'], ['streak', 'Win Streak', 'in a row'], ['most', 'Most Calls', 'calls'], ['weekly', 'Weekly Champions', 'PRED'], ['alltime', 'All-Time', 'PRED']];
const RANKS = ['Rookie', 'Scout', 'Analyst', 'Seer', 'Oracle', 'Prophet'];
const BADGES = [
  ['▲', 'First Blood', 'Made the first call', p => p.calls >= 1],
  ['✔', 'Called It', 'Won a prediction', p => p.wins >= 1],
  ['≡', 'Regular', '10 predictions made', p => p.calls >= 10],
  ['∞', 'Addicted', '100 predictions made', p => p.calls >= 100],
  ['♨', 'On Fire', '3 wins in a row', p => p.best_streak >= 3],
  ['★', 'Unstoppable', '10 wins in a row', p => p.best_streak >= 10],
  ['☄', 'Long Shot', 'Won at under 20% odds', p => p.best_price && p.best_price < 0.2],
  ['♛', 'Whale', 'Earned 50,000 PRED', p => p.earned >= 50000],
].map(([icon, title, desc, has]) => ({ icon, title, desc, has }));

let me = null, session = null, page = 'home', tag = '', query = '', offset = 0, req = 0, boardKind = 'top';
try { session = JSON.parse(localStorage.getItem('pred-session')); } catch {}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clean = s => String(s ?? '').replace(/\$/g, '');
const arr = s => { try { return JSON.parse(s); } catch { return []; } };
const pct = p => Math.round(p * 100) + '%';
const short = n => Intl.NumberFormat('en', { notation: 'compact' }).format(n || 0);
const markets = new Map();

async function api(action, data = {}) {
  const r = await fetch('/api/game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
  const out = await r.json().catch(() => ({ error: 'Server error' }));
  if (out.error) throw new Error(out.error);
  return out;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}
function burst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#fx'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const bits = Array.from({ length: 120 }, (_, i) => ({ x: c.width / 2, y: c.height / 2, vx: (Math.random() - .5) * 18, vy: Math.random() * -17, c: ['#c4161c', '#111', '#0b7a43', '#e0a100'][i % 4] }));
  let n = 0;
  (function step() { x.clearRect(0, 0, c.width, c.height); if (++n > 90) return;
    bits.forEach(b => { b.x += b.vx; b.y += b.vy; b.vy += .5; x.fillStyle = b.c; x.fillRect(b.x, b.y, 7, 11); }); requestAnimationFrame(step); })();
}
function open(html) { sheet.innerHTML = '<button class="x" aria-label="Close">×</button>' + html; if (!sheet.open) sheet.showModal(); }

function wallet() { $('#wallet').textContent = me ? `◆ ${num(me.bal)} PRED` : 'Play now'; }
async function refresh() {
  if (!session) return;
  const before = me;
  try { me = await api('me', session); } catch (e) { return toast(e.message); }
  wallet();
  if (before) {
    const won = me.history.filter(c => c.status === 'won' && before.history.some(o => o.id === c.id && o.status === 'open'));
    if (won.length) { burst(); toast('You won a call. Get your card in My Calls.'); }
  }
}

function join() {
  open(`<h2>Pick your username</h2><p class="meta">It is yours only. Your calls, rank and badges are saved under it.</p><br>
    <input id="u" maxlength="16" placeholder="username (a-z, 0-9, _)" autocomplete="username">
    <input id="n" maxlength="24" placeholder="Display name">
    <button class="btn wide" id="create">Create and get 3,000 PRED</button>
    <details><summary class="meta">I already have an account</summary><br><input id="k" placeholder="Secret key"><button class="btn ghost wide" id="login">Log in with username and key</button></details>`);
  const start = s => { session = s; try { localStorage.setItem('pred-session', JSON.stringify(s)); } catch {} };
  $('#create').onclick = async e => {
    const user = $('#u').value.trim().toLowerCase(); e.target.disabled = true;
    try {
      const { key } = await api('register', { user, name: $('#n').value });
      start({ user, key }); await refresh(); burst(); render(); showKey();
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
  $('#login').onclick = async () => {
    const s = { user: $('#u').value.trim().toLowerCase(), key: $('#k').value.trim() };
    try { me = await api('me', s); start(s); wallet(); sheet.close(); render(); } catch (err) { toast(err.message); }
  };
}
function showKey() {
  open(`<h2>Save your secret key</h2><p>You need it to log in on another phone or after clearing the browser. It cannot be recovered.</p><code>${esc(session.key)}</code><button class="btn wide" id="copy">Copy key</button>`);
  $('#copy').onclick = () => navigator.clipboard.writeText(session.key).then(() => toast('Key copied'), () => toast('Select and copy the key'));
}

/* markets */
function row(m, e) {
  const names = arr(m.outcomes), prices = arr(m.outcomePrices).map(Number);
  if (m.closed || m.active === false || names.length !== 2 || !(prices[0] > 0.005 && prices[0] < 0.995)) return null;
  const id = String(m.id);
  markets.set(id, { id, question: clean(m.question || e.title), names: names.map(clean), prices });
  return { id, label: clean(m.groupItemTitle || 'Chance'), names: names.map(clean), prices, token: arr(m.clobTokenIds)[0] };
}
const rows = e => (e.markets || []).map(m => row(m, e)).filter(Boolean).sort((a, b) => b.prices[0] - a.prices[0]);
const pick = (r, i, text) => `<button class="pick ${i ? 'n' : ''}" data-id="${esc(r.id)}" data-i="${i}">${esc(text ?? r.names[i])}</button>`;
const mk = r => `<div class="mk"><span>${esc(r.label)}</span><b>${pct(r.prices[0])}</b>${pick(r, 0)}${pick(r, 1)}</div>`;
function card(e, i, hot) {
  const list = rows(e); if (!list.length) return '';
  const img = e.icon || e.image;
  return `<article class="card" style="animation-delay:${(i % 12) * 40}ms"><div class="top">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}<span>${esc(e.tags?.[0]?.label || 'Market')}</span>${hot ? '<span class="hot">🔥 HOT</span>' : ''}</div>
    <h3>${esc(clean(e.title))}</h3>${list.slice(0, 2).map(mk).join('')}${list.length > 2 ? `<details><summary class="meta">${list.length - 2} more</summary>${list.slice(2).map(mk).join('<br>')}</details>` : ''}
    <div class="foot meta"><span>${short(e.volume)} vol</span><span>${list.length} ${list.length > 1 ? 'markets' : 'market'}</span></div></article>`;
}
function feature(e) {
  const r = e && rows(e)[0]; if (!r) return '';
  return `<article class="card feature"><div><span class="meta">FEATURED · ${esc(r.label)}</span><h3>${esc(clean(e.title))}</h3>
    ${pick(r, 0, `↑ ${r.names[0]}  ${(1 / r.prices[0]).toFixed(1)}x`)}${pick(r, 1, `↓ ${r.names[1]}  ${(1 / r.prices[1]).toFixed(1)}x`)}</div>
    <svg class="chart" viewBox="0 0 100 100" preserveAspectRatio="none" data-token="${esc(r.token || '')}" role="img" aria-label="30 day odds history"></svg></article>`;
}
async function chart() {
  const svg = $('.chart'); if (!svg?.dataset.token) return;
  try {
    const { history: h } = await (await fetch('/api/pm?type=history&token=' + svg.dataset.token)).json();
    if (h.length < 2) return;
    const ps = h.map(d => d.p), lo = Math.min(...ps), span = Math.max(...ps) - lo || 1;
    svg.innerHTML = `<polyline points="${ps.map((p, i) => `${i / (ps.length - 1) * 100},${95 - (p - lo) / span * 90}`).join(' ')}"/>`;
  } catch {}
}
async function load(append) {
  const id = ++req, grid = $('#grid'), more = $('#more');
  if (!append) { offset = 0; grid.innerHTML = '<p class="empty">Loading markets...</p>'; }
  if (more) more.hidden = true;
  try {
    const r = await fetch('/api/pm?' + new URLSearchParams(query ? { type: 'search', q: query } : { tag, offset }));
    if (!r.ok) throw 0;
    const data = await r.json(); if (id !== req) return;
    const list = Array.isArray(data) ? data : data.events || [];
    const home = page === 'home';
    let html = list.slice(0, home ? 9 : list.length).map((e, i) => card(e, i, !query && offset === 0 && i < 4)).join('');
    if (home) html = feature(list.find(e => rows(e).length)) + html;
    if (append) grid.insertAdjacentHTML('beforeend', html); else grid.innerHTML = html || '<p class="empty">No open market found.</p>';
    offset += list.length; if (more) more.hidden = !!query || list.length < 24;
    if (home) chart();
  } catch { if (id === req) { grid.innerHTML = '<p class="empty">Could not load markets. Refresh to try again.</p>'; } }
}

/* cash out */
const coinPrice = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 4 : 2 });
const sellBtn = c => `<button class="btn ghost sell" data-sell="${c.id}" data-market="${esc(c.market_id)}" data-side="${c.side}" data-payout="${c.payout}" disabled>Cash out</button>`;
async function quotes() {
  const btns = [...document.querySelectorAll('.sell')]; if (!btns.length || !session || document.hidden) return;
  try {
    const list = await api('quote', { items: btns.map(b => ({ id: b.dataset.sell, market: b.dataset.market, side: +b.dataset.side })) });
    btns.forEach(b => {
      const q = list.find(x => x.id === b.dataset.sell); if (!q) return;
      b.disabled = !q.price; b.textContent = q.price ? `Cash out ${num(Math.floor(b.dataset.payout * q.price))} PRED` : 'Cash out locked';
    });
  } catch {}
}
async function sell(t) {
  if (!confirm(`${t.textContent}? The price may move slightly.`)) return;
  t.disabled = true;
  try {
    const { value } = await api('sell', { ...session, id: t.dataset.sell });
    await refresh(); toast(`Cashed out ${num(value)} PRED`);
    if (page === 'mine') render(); else loadFast();
  } catch (e) { toast(e.message); t.disabled = false; }
}
setInterval(quotes, 5000);

/* live 5m / 15m rounds */
let tf = '5m', fast = [];
const fastBox = () => `<h2>⚡ Live rounds</h2>${tabs([['5m', '5 min'], ['15m', '15 min']], 'tf', tf)}<div class="grid" id="fast"><p class="empty">Loading live rounds...</p></div>`;
async function loadFast() {
  const box = $('#fast'); if (!box || loadFast.busy) return;
  const want = tf; loadFast.busy = true;
  try {
    const list = await (await fetch('/api/pm?type=fast&tf=' + want)).json();
    if (want === tf && box.isConnected) {
      fast = list;
      list.forEach(m => markets.set(String(m.id), { id: String(m.id), question: m.question, names: m.names, prices: m.prices }));
      box.innerHTML = list.map(m => `<article class="card live" data-end="${m.end}" data-lock="${m.lock}"><div class="top"><span>${esc(m.coin)} · ${want}</span><b class="left"></b></div>
        <h3>${esc(m.coin)} up or down?</h3><div class="prices"><span>Price to beat<b>${m.target ? coinPrice(m.target) : '-'}</b></span>
        <span>Live price<b class="${m.now >= m.target ? 'up' : 'down'}">${m.now ? coinPrice(m.now) : '-'}</b></span></div><div class="two">${m.names.map((n, i) => `<button class="pick ${i ? 'n' : ''}" data-id="${esc(m.id)}" data-i="${i}">${i ? '↓' : '↑'} ${esc(n)} ${(1 / m.prices[i]).toFixed(2)}x</button>`).join('')}</div>${(me?.history || []).filter(c => c.status === 'open' && c.market_id === String(m.id)).map(c => `<span class="meta">You: ${esc(c.outcome)} · ${num(c.stake)} PRED in</span>${sellBtn(c)}`).join('')}</article>`).join('')
        || '<p class="empty">No live round right now.</p>';
      clock(); quotes();
    }
  } catch { if (box.isConnected) box.innerHTML = '<p class="empty">Live rounds unavailable. Retrying...</p>'; }
  loadFast.busy = false;
}
function clock() {
  document.querySelectorAll('.live').forEach(el => {
    const s = Math.max(0, Math.floor((el.dataset.end - Date.now()) / 1000)), locked = s < +el.dataset.lock;
    el.querySelector('.left').textContent = `${locked ? '🔒 ' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.querySelectorAll('.pick').forEach(b => b.disabled = locked);
    if (!s) loadFast();
  });
}
setInterval(clock, 1000);
setInterval(() => { if (!document.hidden && !sheet.open) loadFast(); }, 3000);
setInterval(() => { if (!document.hidden && me?.history.some(c => c.status === 'open' && / Up or Down /i.test(c.question))) refresh(); }, 30000);

/* home: player panel and podium */
function hud() {
  if (!me) return `<div class="hud join"><div><h1>Think you can<br>see the future?</h1><p>Pick a name, get 3,000 PRED, take the top spot.</p></div><button class="btn big" id="join">▶ PLAY NOW</button></div>`;
  const p = me.player, lvl = Math.floor(p.xp / 500);
  return `<div class="hud"><div class="avatar">${esc(p.name[0].toUpperCase())}<i>${lvl + 1}</i></div>
    <div class="who"><h3>${esc(p.name)}</h3><span class="meta">${RANKS[Math.min(lvl, 5)]} · ${p.xp % 500}/500 XP to next level</span><div class="xp"><i style="width:${(p.xp % 500) / 5}%"></i></div></div>
    <div class="hstat"><b>🔥 ${p.streak}</b>streak</div><div class="hstat"><b>${p.wins}</b>wins</div><div class="hstat"><b id="timer"></b>next 3,000</div></div>`;
}
function podium(list) {
  const spot = i => {
    const p = list[i];
    return `<button class="spot s${i + 1}" ${p ? `data-user="${esc(p.username)}"` : me ? 'data-go="explore"' : 'data-join'}>${i ? '' : '<span class="crown">♛</span>'}
      <span class="avatar">${p ? esc(p.name[0].toUpperCase()) : '?'}</span><span class="pname">${p ? esc(p.name) : 'Open spot'}</span><span class="meta">${p ? `${num(p.score)} wins` : 'Claim it'}</span><span class="block">${i + 1}</span></button>`;
  };
  return `<section class="stage"><h2>★ Top Predictors ★</h2><div class="podium">${spot(1)}${spot(0)}${spot(2)}</div>
    ${list.slice(3, 5).map((p, i) => `<button class="row" data-user="${esc(p.username)}"><b>${i + 4}</b><span>${esc(p.name)}</span><strong>${num(p.score)} wins</strong></button>`).join('')}
    <button class="btn ghost wide" data-go="board">Full leaderboard →</button></section>`;
}
async function loadPodium() {
  try { const list = await api('board', { kind: 'top' }); if ($('#podium')) $('#podium').innerHTML = podium(list); } catch {}
}

/* pages */
const tabs = (list, attr, on) => `<div class="chips">${list.map(([v, n]) => `<button data-${attr}="${v}" class="${v === on ? 'on' : ''}">${n}</button>`).join('')}</div>`;
const chips = () => tabs(CHIPS.map(([n, v]) => [v, n]), 'tag', tag);
const callCard = (c, own) => `<article class="card"><span class="status ${esc(c.status)}">${esc(c.status.toUpperCase())}</span><h3>${esc(c.question)}</h3>
  <span class="meta">${esc(c.outcome)} at ${pct(c.price)} · ${num(c.stake)} PRED in · ${num(c.payout)} ${c.status === 'sold' ? 'cashed out' : 'if right'}${c.target ? ` · beat ${coinPrice(c.target)}` : ''}</span>${own && c.status === 'open' ? sellBtn(c) : ''}${own ? `<button class="btn ghost" data-card="${c.id}">Get card</button>` : ''}</article>`;

function profileHtml({ player: p, history }, own) {
  const done = p.wins + p.losses, lvl = Math.floor(p.xp / 500);
  const tile = (k, v) => `<div class="tile">${k}<b class="num">${v}</b></div>`;
  return `<div class="hero"><div><h1>${esc(p.name)}</h1><p class="meta">@${esc(p.username)} · Lv ${lvl + 1} ${RANKS[Math.min(lvl, 5)]}</p></div>
    <div><button class="btn" id="shareProfile" data-user="${esc(p.username)}">Share profile</button> ${own ? '<button class="btn ghost" id="key">My key</button> <button class="btn ghost" id="logout">Log out</button>' : ''}</div></div><h2>Stats</h2><div class="tiles">
    ${tile('Predictions', num(p.calls))}${tile('Accuracy', done ? pct(p.wins / done) : '0%')}${tile('Win / Loss', `${p.wins} / ${p.losses}`)}${tile('Streak', p.streak)}${tile('Best win', p.best_price ? (1 / p.best_price).toFixed(1) + 'x' : '-')}${tile('PRED earned', short(p.earned))}</div>
    <h2>Achievements</h2><div class="grid">${BADGES.map((b, i) => `<div class="card badge ${b.has(p) ? '' : 'locked'}"><span class="icon">${b.icon}</span><h3>${b.title}</h3><span class="meta">${b.desc}</span>${own && b.has(p) ? `<button class="btn ghost" data-badge="${i}">Share card</button>` : ''}</div>`).join('')}</div>
    <h2>Recent predictions</h2><div class="grid">${history.slice(0, 9).map(c => callCard(c)).join('') || '<p class="empty">No calls yet.</p>'}</div>`;
}
async function publicProfile(user) {
  page = 'player'; nav(); view.innerHTML = '<p class="empty">Loading...</p>';
  try { const d = await api('profile', { user }); view.innerHTML = profileHtml(d, false); } catch (e) { view.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  scrollTo(0, 0);
}
function nav() { document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.go === page)); }

async function render() {
  nav(); req++;
  if (page === 'home') {
    view.innerHTML = `${hud()}<div id="podium">${podium([])}</div>${fastBox()}<h2>Trending predictions</h2>${chips()}<div class="grid" id="grid"></div>`;
    query = ''; tick(); load(); loadFast(); loadPodium();
  } else if (page === 'explore') {
    view.innerHTML = `<h2>All markets</h2><input id="search" type="search" placeholder="Search any market" value="${esc(query)}">${chips()}<div class="grid" id="grid"></div><button class="btn ghost wide" id="more" hidden>Load more</button>`;
    let t; $('#search').oninput = e => { clearTimeout(t); t = setTimeout(() => { query = e.target.value.trim(); load(); }, 400); };
    load();
  } else if (page === 'board') {
    const unit = BOARDS.find(b => b[0] === boardKind)[2];
    view.innerHTML = `<h2>Global leaderboard</h2>${tabs(BOARDS.map(b => [b[0], b[1]]), 'board', boardKind)}<div id="ranks"><p class="empty">Loading...</p></div>`;
    const id = req;
    try {
      const list = await api('board', { kind: boardKind }); if (id !== req) return;
      $('#ranks').innerHTML = list.map((p, i) => `<button class="row" data-user="${esc(p.username)}"><b>${i + 1}</b><span>${esc(p.name)} <em class="meta">@${esc(p.username)}</em></span><strong class="num">${num(p.score)} ${unit}</strong></button>`).join('')
        || `<p class="empty">No champion yet. Be the first.${boardKind === 'accuracy' ? ' Needs 5 resolved calls.' : ''}</p>`;
    } catch (e) { if (id === req) $('#ranks').innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  } else if (!me) {
    view.innerHTML = '<p class="empty">Claim a username to see this.<br><br><button class="btn" id="join">Start playing</button></p>';
  } else if (page === 'mine') {
    view.innerHTML = `<h2>My predictions</h2><div class="grid">${me.history.map(c => callCard(c, true)).join('') || '<p class="empty">No calls yet. Pick a market.</p>'}</div>`;
    quotes();
  } else view.innerHTML = profileHtml(me, true);
}

function predict(id, i) {
  if (!me) return join();
  const m = markets.get(id), price = m.prices[i];
  if (me.bal < 10) return toast('Not enough PRED. Wait for your next 3,000.');
  open(`<span class="meta">Your call: <b>${esc(m.names[i])}</b> at ${pct(price)}</span><h2>${esc(m.question)}</h2><input id="stake" type="number" min="10" value="${Math.min(500, me.bal)}" aria-label="PRED amount">
    <div class="two">${[500, 1000].map(v => `<button class="btn ghost" data-v="${v}">${num(v)}</button>`).join('')}</div><p class="meta" id="pay"></p><button class="btn wide" id="lock">LOCK MY CALL</button>`);
  const stake = $('#stake'), val = () => Math.min(me.bal, Math.floor(+stake.value || 0));
  const update = () => $('#pay').textContent = `If you are right: about ${num(val() / price)} PRED`;
  stake.oninput = update; update();
  sheet.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { stake.value = Math.min(+b.dataset.v, me.bal); update(); });
  $('#lock').onclick = async e => {
    e.target.disabled = true;
    try {
      const { call } = await api('predict', { ...session, market: id, side: i, stake: val() });
      await refresh(); burst(); shareCard(await drawCard(call, session.user), `My call is locked. "${call.question}" → ${call.outcome}`);
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
}
async function shareCard(cv, line) {
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const file = new File([blob], 'pred-card.png', { type: 'image/png' });
  const msg = `${line}\n\n${location.origin}/?u=${session.user}`;
  open(`<h2>Your card</h2><img class="preview" alt="Shareable card" src="${cv.toDataURL()}"><div class="two"><button class="btn" id="share">Share</button><button class="btn ghost" id="dl">Download</button></div>`);
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('#dl').onclick = download;
  $('#share').onclick = () => {
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], text: msg }).catch(() => {});
    download(); window.open('https://x.com/intent/post?text=' + encodeURIComponent(msg), '_blank'); toast('Card downloaded. Attach it to your post.');
  };
}

document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (t.classList.contains('pick')) predict(d.id, +d.i);
  else if (t.classList.contains('x')) sheet.close();
  else if (d.sell) sell(t);
  else if (d.go) { page = d.go; history.replaceState(null, '', location.pathname); render(); scrollTo(0, 0); if (page === 'mine' || page === 'profile') { await refresh(); if (page === d.go) render(); } }
  else if (t.id === 'shareProfile') { const url = `${location.origin}/?u=${d.user}`; if (navigator.share) navigator.share({ url }).catch(() => {}); else navigator.clipboard.writeText(url).then(() => toast('Profile link copied'), () => toast(url)); }
  else if (d.user) publicProfile(d.user);
  else if (d.card) { const c = me.history.find(x => x.id === +d.card); shareCard(await drawCard(c, session.user), `"${c.question}" → ${c.outcome}`); }
  else if (d.badge) { const b = BADGES[+d.badge]; shareCard(await drawBadge(b, session.user), `Unlocked "${b.title}" on PRED Arena.`); }
  else if (d.tag !== undefined) { tag = d.tag; query = ''; if ($('#search')) $('#search').value = ''; t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); load(); }
  else if (d.tf) { tf = d.tf; t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); $('#fast').innerHTML = '<p class="empty">Loading...</p>'; loadFast.busy = false; loadFast(); }
  else if (d.board) { boardKind = d.board; render(); }
  else if (t.id === 'more') load(true);
  else if (t.id === 'join' || d.join !== undefined) join();
  else if (t.id === 'wallet') { if (me) { page = 'profile'; render(); } else join(); }
  else if (t.id === 'key') showKey();
  else if (t.id === 'logout' && confirm('Log out? You need your secret key to log in again.')) { try { localStorage.removeItem('pred-session'); } catch {} session = me = null; wallet(); page = 'home'; render(); }
});
function tick() {
  const el = $('#timer'); if (!el || !me) return;
  const left = Math.max(0, me.next - Date.now()); el.textContent = new Date(left).toISOString().slice(11, 19);
  if (!left && !tick.busy) { tick.busy = true; refresh().finally(() => setTimeout(() => tick.busy = false, 30000)); }
}
setInterval(tick, 1000);
(async () => {
  await refresh();
  const u = new URLSearchParams(location.search).get('u');
  if (u) publicProfile(u); else render();
})();
