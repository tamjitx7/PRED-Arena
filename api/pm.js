import { coinPrices } from './_price.js';
// Vercel serverless proxy for Polymarket's public Gamma API (no key needed)
const BASE = 'https://gamma-api.polymarket.com';

export default async function handler(req, res) {
  const { type = 'events', q = '', tag = '', offset = '0', id = '', token = '' } = req.query;
  if (type === 'fast') {
    const dur = req.query.tf === '15m' ? 900 : 300, tf = dur === 900 ? '15m' : '5m';
    const start = Math.floor(Date.now() / 1000 / dur) * dur;
    const list = await Promise.all(['btc', 'eth', 'sol', 'xrp'].map(async coin => {
      try {
        const [e] = await (await fetch(`${BASE}/events?slug=${coin}-updown-${tf}-${start}`)).json();
        const m = e.markets[0], token = JSON.parse(m.clobTokenIds)[0];
        const { mid } = await (await fetch(`https://clob.polymarket.com/midpoint?token_id=${token}`)).json();
        const up = Number(mid);
        if (m.closed || !(up > 0 && up < 1)) return null;
        return { ...await coinPrices(coin, start), id: m.id, coin: coin.toUpperCase(), question: m.question, names: JSON.parse(m.outcomes), prices: [up, 1 - up], end: (start + dur) * 1000, lock: dur === 900 ? 60 : 30 };
      } catch { return null; }
    }));
    res.setHeader('Cache-Control', 's-maxage=2');
    return res.status(200).json(list.filter(Boolean));
  }
  const off = Math.max(0, parseInt(offset, 10) || 0);
  let url;
  if (type === 'history' && /^\d+$/.test(token)) {
    url = `https://clob.polymarket.com/prices-history?market=${token}&interval=1m&fidelity=180`;
  } else if (type === 'market' && /^\d+$/.test(id)) {
    url = `${BASE}/markets/${id}`;
  } else if (type === 'search') {
    url = `${BASE}/public-search?q=${encodeURIComponent(q)}&limit_per_type=30&events_status=active`;
  } else {
    url = `${BASE}/events?active=true&closed=false&limit=24&offset=${off}&order=volume24hr&ascending=false`;
    if (/^[a-z0-9-]+$/.test(tag)) url += `&tag_slug=${tag}`;
  }
  try {
    const r = await fetch(url);
    const data = await r.json();
    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=40');
    res.status(r.status).json(data);
  } catch (e) {
    res.status(502).json({ error: 'Market data unavailable' });
  }
}
