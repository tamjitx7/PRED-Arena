// Reference crypto prices from Coinbase's public API (files starting with _ are not routes)
const get = async url => (await fetch(url, { headers: { 'User-Agent': 'pred-arena' } })).json();

export async function coinPrices(coin, start) {
  try {
    const base = `https://api.exchange.coinbase.com/products/${coin.toUpperCase()}-USD`;
    const iso = s => new Date(s * 1000).toISOString();
    const [ticker, candles] = await Promise.all([get(`${base}/ticker`), get(`${base}/candles?granularity=60&start=${iso(start)}&end=${iso(start + 59)}`)]);
    const candle = Array.isArray(candles) && candles.find(c => c[0] === start);
    return { now: Number(ticker.price) || null, target: candle ? candle[3] : null };
  } catch { return { now: null, target: null }; }
}
