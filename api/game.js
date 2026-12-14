// All game writes go through here. Needs env: SUPABASE_URL, SUPABASE_SERVICE_KEY
import { createHash, randomBytes } from 'node:crypto';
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
      let price = Number(arr(m.outcomePrices)[side]);
      const fast = /-updown-(5m|15m)-(\d+)$/.exec(m.slug || '');
      if (fast) { // fast markets: live price, and no calls near the end
        const dur = fast[1] === '15m' ? 900 : 300, left = +fast[2] + dur - Date.now() / 1000;
        if (left < (dur === 900 ? 60 : 30) || left > dur) return res.json({ error: 'This round is locked. Wait for the next one.' });
        const { mid } = await (await fetch(`https://clob.polymarket.com/midpoint?token_id=${arr(m.clobTokenIds)[side]}`)).json();
        price = Number(mid);
      }
      const name = arr(m.outcomes)[side];
      if (m.closed || m.active === false || m.acceptingOrders === false || !name || !(price > 0.005 && price < 0.995))
        return res.json({ error: 'This market is closed for predictions' });
      out = await rpc('pr_predict', { ...auth, p_market: id, p_side: side, p_q: clean(m.question), p_outcome: clean(name), p_price: price, p_stake: stake });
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
