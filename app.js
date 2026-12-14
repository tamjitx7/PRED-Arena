const $ = s => document.querySelector(s);
const KEY = 'pred-v1', DAY = 864e5, GRANT = 3000;
const CHIPS = [['Trending', ''], ['Politics', 'politics'], ['Sports', 'sports'], ['Crypto', 'crypto'], ['Tech', 'tech'], ['Culture', 'pop-culture'], ['Business', 'business'], ['World', 'world']];
const RANKS = ['Rookie', 'Scout', 'Analyst', 'Seer', 'Oracle', 'Prophet'];

let S = { bal: 0, last: 0, name: '', calls: [], streak: 0, xp: 0 };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clean = s => String(s ?? '').replace(/\$/g, '');
const arr = s => { try { return JSON.parse(s); } catch { return []; } };
const pct = p => Math.round(p * 100) + '%';

let tag = '', query = '', offset = 0, req = 0;
const markets = new Map();

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
function beep(freqs) {
  try {
    const a = beep.a ||= new AudioContext();
    freqs.forEach((f, i) => {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.08;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.16);
    });
  } catch {}
}
function burst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#fx'), x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const bits = Array.from({ length: 130 }, (_, i) => ({ x: c.width / 2, y: c.height / 2, vx: (Math.random() - .5) * 18, vy: Math.random() * -17, c: ['#8b5cff', '#22e6c3', '#ffd166', '#ff4d7d'][i % 4] }));
  let n = 0;
  (function step() {
    x.clearRect(0, 0, c.width, c.height);
    if (++n > 90) return;
    bits.forEach(b => { b.x += b.vx; b.y += b.vy; b.vy += .5; x.fillStyle = b.c; x.fillRect(b.x, b.y, 8, 12); });
    requestAnimationFrame(step);
  })();
}

function hud() {
  const won = S.calls.filter(c => c.status === 'won').length, done = won + S.calls.filter(c => c.status === 'lost').length;
  const lvl = Math.floor(S.xp / 500);
  $('#bal').textContent = num(S.bal);
  $('#sWin').textContent = won;
  $('#sRate').textContent = done ? pct(won / done) : '0%';
  $('#sStreak').textContent = S.streak;
  $('#rank').textContent = `Lv ${lvl + 1} ${RANKS[Math.min(lvl, RANKS.length - 1)]}`;
  $('#xpbar').style.width = (S.xp % 500) / 5 + '%';
  $('#count').textContent = S.calls.length || '';
}
function daily() {
  if (Date.now() - S.last >= DAY) {
    S.last = Date.now(); S.bal += GRANT; save(); hud(); burst(); toast('+3,000 PRED added. Go make your call.');
  }
  const left = Math.max(0, S.last + DAY - Date.now());
  $('#timer').textContent = new Date(left).toISOString().slice(11, 19);
}

function marketRow(m, event) {
  const names = arr(m.outcomes), prices = arr(m.outcomePrices).map(Number);
  if (m.closed || m.active === false || names.length !== 2 || prices.length !== 2) return '';
  const label = m.groupItemTitle || '';
  markets.set(String(m.id), { id: String(m.id), question: clean(m.question || event.title), names: names.map(clean), prices, end: m.endDate });
  return `<div class="mk"><p><span>${esc(clean(label || m.question))}</span><b>${pct(prices[0])}</b></p><div class="picks">${names.map((n, i) =>
    `<button class="pick ${i ? 'n' : ''}" data-id="${esc(m.id)}" data-i="${i}" ${prices[i] > 0.005 && prices[i] < 0.995 ? '' : 'disabled'}>${esc(clean(n))} ${pct(prices[i])}</button>`).join('')}</div></div>`;
}
function eventCard(e, i) {
  const rows = (e.markets || []).slice().sort((a, b) => (arr(b.outcomePrices)[0] || 0) - (arr(a.outcomePrices)[0] || 0)).map(m => marketRow(m, e)).filter(Boolean);
  if (!rows.length) return '';
  const img = e.icon || e.image;
  return `<article class="card" style="animation-delay:${(i % 12) * 40}ms"><div class="head">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}<h3>${esc(clean(e.title))}</h3></div>${rows.slice(0, 2).join('')}${
    rows.length > 2 ? `<details><summary class="meta">${rows.length - 2} more options</summary>${rows.slice(2).join('')}</details>` : ''}<span class="meta">${e.endDate ? 'Ends ' + new Date(e.endDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span></article>`;
}

async function load(append) {
  const id = ++req, grid = $('#grid'), more = $('#more');
  if (!append) { offset = 0; grid.innerHTML = '<p class="empty">Loading markets...</p>'; }
  more.hidden = true;
  const params = query ? { type: 'search', q: query } : { tag, offset };
  try {
    const r = await fetch('/api/pm?' + new URLSearchParams(params));
    if (!r.ok) throw 0;
    const data = await r.json();
    if (id !== req) return;
    const list = Array.isArray(data) ? data : data.events || [];
    const html = list.map(eventCard).join('');
    if (append) grid.insertAdjacentHTML('beforeend', html);
    else grid.innerHTML = html || '<p class="empty">No open market found. Try another word.</p>';
    offset += list.length;
    more.hidden = !!query || list.length < 24;
  } catch {
    if (id !== req) return;
    if (append) { more.hidden = false; toast('Could not load more. Try again.'); }
    else grid.innerHTML = '<p class="empty">Could not load markets. Refresh to try again.</p>';
  }
}

function openPick(id, i) {
  const m = markets.get(id), price = m.prices[i], d = $('#sheet');
  if (S.calls.some(c => c.market === id && c.status === 'open')) return toast('You already have an open call here. Check My Calls.');
  if (S.bal < 10) return toast('Not enough PRED. Wait for your next 3,000.');
  d.innerHTML = `<button class="x" aria-label="Close">×</button><span class="meta">Your call: <b>${esc(m.names[i])}</b> at ${pct(price)}</span><h2>${esc(m.question)}</h2>
    <input id="stake" type="number" min="10" max="${S.bal}" value="${Math.min(500, S.bal)}" aria-label="PRED amount">
    <div class="quick">${[100, 500, 1000].map(v => `<button data-v="${v}">${num(v)}</button>`).join('')}<button data-v="${S.bal}">All in</button></div>
    <div class="payout"><span>If you are right</span><b id="pay"></b></div><button class="btn" id="lock">LOCK MY CALL</button>`;
  const stake = d.querySelector('#stake');
  const value = () => Math.min(S.bal, Math.max(0, Math.floor(+stake.value || 0)));
  const update = () => d.querySelector('#pay').textContent = num(value() / price) + ' PRED';
  stake.oninput = update; update();
  d.querySelectorAll('.quick button').forEach(b => b.onclick = () => { stake.value = Math.min(+b.dataset.v, S.bal); update(); });
  d.querySelector('#lock').onclick = () => {
    const v = value();
    if (v < 10) return toast('Minimum call is 10 PRED.');
    const call = { uid: Date.now(), market: id, i, question: m.question, outcome: m.names[i], price, stake: v, payout: Math.floor(v / price), status: 'open', at: Date.now() };
    S.bal -= v; S.xp += 100; S.calls.unshift(call); save(); hud(); beep([440, 660, 880]); burst(); showCard(call);
  };
  if (!d.open) d.showModal();
}

async function showCard(call) {
  const d = $('#sheet'), cv = await drawCard(call, S.name);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const file = new File([blob], 'pred-card.png', { type: 'image/png' });
  const line = call.status === 'won' ? 'Called it.' : call.status === 'lost' ? 'Missed this one.' : 'My call is locked.';
  const msg = `${line} "${call.question}" → ${call.outcome}\n\nThink you can predict better? ${location.origin}`;
  d.innerHTML = `<button class="x" aria-label="Close">×</button><h2>Your card</h2><img class="preview" alt="Shareable prediction card" src="${cv.toDataURL()}">
    <div class="share"><button class="btn" id="share">Share</button><button class="btn ghost" id="dl" style="margin:0">Download</button></div>`;
  if (!d.open) d.showModal();
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  d.querySelector('#dl').onclick = download;
  d.querySelector('#share').onclick = async () => {
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], text: msg }).catch(() => {});
    download(); window.open('https://x.com/intent/post?text=' + encodeURIComponent(msg), '_blank');
    toast('Card downloaded. Attach it to your post.');
  };
}

function renderCalls() {
  $('#calls').innerHTML = S.calls.map(c => `<article class="card"><span class="status ${c.status}">${c.status.toUpperCase()}</span><h3>${esc(c.question)}</h3>
    <span class="meta">${esc(c.outcome)} at ${pct(c.price)} · ${num(c.stake)} PRED in · ${num(c.payout)} PRED if right</span>
    <button class="btn" data-card="${c.uid}">Get card</button></article>`).join('') || '<p class="empty">No calls yet. Pick a market in the Arena.</p>';
}

// Ask Polymarket whether open calls have been resolved
async function settle() {
  let changed = false;
  for (const c of S.calls.filter(c => c.status === 'open')) {
    try {
      const r = await fetch('/api/pm?type=market&id=' + encodeURIComponent(c.market));
      if (!r.ok) continue;
      const m = await r.json(), p = arr(m.outcomePrices).map(Number);
      if (!m.closed || c.status !== 'open') continue;
      if (p[c.i] > 0.99) { c.status = 'won'; S.bal += c.payout; S.xp += 250; S.streak++; burst(); beep([523, 659, 784, 1046]); toast(`You won ${num(c.payout)} PRED. Get your card.`); }
      else if (p[c.i] < 0.01) { c.status = 'lost'; S.streak = 0; toast('A call was resolved: lost.'); }
      else if (m.umaResolutionStatus === 'resolved') { c.status = 'refunded'; S.bal += c.stake; }
      else continue;
      changed = true;
    } catch {}
  }
  if (changed) { save(); hud(); renderCalls(); }
}

document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.classList.contains('pick')) openPick(t.dataset.id, +t.dataset.i);
  else if (t.classList.contains('x')) $('#sheet').close();
  else if (t.dataset.card) showCard(S.calls.find(c => c.uid === +t.dataset.card));
  else if (t.dataset.view) {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b === t));
    $('#arena').hidden = t.dataset.view !== 'arena'; $('#mine').hidden = t.dataset.view !== 'mine';
    if (t.dataset.view === 'mine') { renderCalls(); settle(); }
  } else if (t.dataset.tag !== undefined) {
    tag = t.dataset.tag; query = ''; $('#search').value = '';
    document.querySelectorAll('.chips button').forEach(b => b.classList.toggle('on', b === t)); load();
  } else if (t.id === 'more') load(true);
  else if (t.id === 'wallet') $('#name').focus();
});
let typing;
$('#search').oninput = e => { clearTimeout(typing); typing = setTimeout(() => { query = e.target.value.trim(); load(); }, 400); };
$('#name').value = S.name;
$('#name').oninput = e => { S.name = e.target.value.trim(); save(); };
$('#chips').innerHTML = CHIPS.map(([n, s], i) => `<button data-tag="${s}" class="${i ? '' : 'on'}">${n}</button>`).join('');

hud(); daily(); load(); settle();
setInterval(daily, 1000);
setInterval(settle, 120000);
