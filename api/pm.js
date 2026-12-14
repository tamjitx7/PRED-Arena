// Vercel serverless proxy for Polymarket's public Gamma API (no key needed)
const BASE = 'https://gamma-api.polymarket.com';

export default async function handler(req, res) {
  const { type = 'events', q = '', tag = '', offset = '0', id = '', token = '' } = req.query;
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
