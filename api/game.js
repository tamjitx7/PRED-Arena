// All game writes go through here. Needs env: SUPABASE_URL, SUPABASE_SERVICE_KEY
import { createHash, randomBytes } from 'node:crypto';
import { coinPrices } from './_price.js';
const GAMMA = 'https://gamma-api.polymarket.com';
const sha = s => createHash('sha256').update(s).digest('hex');
const arr = s => { try { return JSON.parse(s); } catch { return []; } };
const clean = s => String(s ?? '').replace(/\$/g, '').slice(0, 220);

async function rpc(fn, args = {}) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.json();
}
async function market(id) {
  const r = await fetch(`${GAMMA}/markets/${id}`);
  if (!r.ok) throw new Error('market ' + r.status);
  return r.json();
}
const FAST = /^(\w+)-updown-(5m|15m)-(\d+)$/;
// Same live price for buying and selling. Returns null when trading is closed.
async function livePrice(m, side) {
  if (m.closed || m.active === false || m.acceptingOrders === false) return null;
  const fast = FAST.exec(m.slug || '');
  if (fast) {
    const dur = fast[2] === '15m' ? 900 : 300, left = +fast[3] + dur - Date.now() / 1000;
    if (left < (dur === 900 ? 60 : 30) || left > dur) return null;
  }
  const r = await fetch(`https://clob.polymarket.com/midpoint?token_id=${arr(m.clobTokenIds)[side]}`);
  const price = Number((await r.json()).mid);
  return price > 0 && price < 1 ? price : null;
}
async function settleDue() {
  const ids = await rpc('pr_due');
  await Promise.all(ids.map(async id => {
    try {
      const m = await market(id);
      if (!m.closed) return;
      const p = arr(m.outcomePrices).map(Number);
      let winner = p.findIndex(v => v > 0.99);
      if (winner < 0 && m.umaResolutionStatus === 'resolved') winner = -1;
      else if (winner < 0) return;
      await rpc('pr_settle', { p_market: id, p_winner: winner });
    } catch (e) { console.error(e); }
  }));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) return res.status(500).json({ error: 'Server is not connected to Supabase yet' });
  const b = req.body || {};
  const user = String(b.user || '').toLowerCase().trim();
  const auth = { p_user: user, p_hash: sha(String(b.key || '')) };
  try {
    let out;
    if (b.action === 'register') {
      if (!/^[a-z0-9_]{3,16}$/.test(user) || ['admin', 'support', 'polymarket', 'predarena'].includes(user))
        return res.json({ error: 'Use 3 to 16 letters, numbers or _' });
      const key = randomBytes(18).toString('base64url');
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0];
      out = await rpc('pr_register', { p_user: user, p_name: String(b.name || user).trim().slice(0, 24) || user, p_hash: sha(key), p_ip: sha(ip) });
      if (out.ok) out.key = key;
    } else if (b.action === 'me') {
      await settleDue();
      out = await rpc('pr_me', auth);
    } else if (b.action === 'predict') {
      const id = String(b.market || ''), side = Number(b.side), stake = Math.floor(Number(b.stake));
      if (!/^\d+$/.test(id) || ![0, 1].includes(side) || !(stake >= 10)) return res.json({ error: 'Invalid prediction' });
      const m = await market(id); // price comes from the server, never from the player
      const price = await livePrice(m, side), name = arr(m.outcomes)[side];
      if (!name || !(price > 0.005 && price < 0.995)) return res.json({ error: 'This market is locked for predictions' });
      out = await rpc('pr_predict', { ...auth, p_market: id, p_side: side, p_q: clean(m.question), p_outcome: clean(name), p_price: price, p_stake: stake });
      const fast = FAST.exec(m.slug || '');
      if (out.call && fast) {
        const { target } = await coinPrices(fast[1], +fast[3]);
        if (target) { await rpc('pr_target', { p_id: out.call.id, p_target: target }); out.call.target = target; }
      }
    } else if (b.action === 'quote') { // current cash-out value, read only
      const list = (Array.isArray(b.items) ? b.items : []).slice(0, 12);
      out = await Promise.all(list.map(async c => {
        try {
          const price = /^\d+$/.test(c.market) ? await livePrice(await market(c.market), c.side === 1 ? 1 : 0) : null;
          return { id: c.id, price };
        } catch { return { id: c.id, price: null }; }
      }));
    } else if (b.action === 'sell') {
      const id = Math.floor(Number(b.id)) || 0;
      const call = await rpc('pr_call', { ...auth, p_id: id });
      if (call.error) return res.json(call);
      const price = await livePrice(await market(call.market_id), call.side);
      if (!price) return res.json({ error: 'Cash out is locked. Wait for the result.' });
      out = await rpc('pr_sell', { ...auth, p_id: id, p_value: Math.floor(call.payout * price) });
    } else if (b.action === 'board') {
      await settleDue();
      out = await rpc('pr_board', { p_kind: String(b.kind) });
    } else if (b.action === 'profile') {
      out = await rpc('pr_profile', { p_user: user });
    } else out = { error: 'Unknown action' };
    res.json(out);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error. Try again.' });
  }
}
