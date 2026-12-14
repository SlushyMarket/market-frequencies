const {createGuard}=require('../lib/api-guard.cjs');
const guard=createGuard({ttl:900000,maxKeys:30,maxLoads:40});
// GET /api/candles?id=<coingecko id>&tf=1h|4h|1d
// Candles for the chart, from CoinGecko, with trading volume per candle when available
// (`volumes`, same length as `candles`, and `volumeKind`: daily or rolling24h). The key stays on the
// server (COINGECKO_API_KEY).
//
// Daily candles (tf=1d) come from /coins/{id}/ohlc with interval=daily and days=180 and are cleaned
// by lib/candles.mjs: sorted, duplicate revisions merged, impossible rows dropped, the UTC day that
// has not closed yet removed, gaps reported instead of filled.
//
// Why 180: CoinGecko only serves daily candles for 1, 7, 14, 30, 90 or 180 days. The prototype asked
// for 365, got 4 day candles back, and fell back to rebuilding 30 days from 4h candles, dropping any
// day without exactly six of them. That was the unreliable daily chart.

const ids = ['solana', 'jupiter-exchange-solana', 'bonk', 'raydium', 'pyth-network', 'pudgy-penguins', 'jito-governance-token', 'orca', 'helium', 'drift-protocol'];

const INTERVAL_MS = { '1h': 3600000, '4h': 14400000, '1d': 86400000 };

async function daily(id, key) {
  const { createClient } = await import('../lib/coingecko.mjs');
  const report = await createClient({ apiKey: key, retries: 1, timeoutMs: 10000 }).dailyCandles(id, Date.now(), 180);
  if (report.candles.length < 2) throw new Error('Insufficient daily history');
  return {
    candles: report.candles.map((c) => [c.time, c.open, c.high, c.low, c.close]),
    days: 180,
    notes: { gaps: report.gaps, dropped: report.dropped, duplicates: report.duplicates, droppedOpenDay: report.droppedOpenDay },
  };
}

async function intraday(id, tf, key) {
  const url = new URL('https://pro-api.coingecko.com/api/v3/coins/' + id + '/ohlc');
  url.search = new URLSearchParams({ vs_currency: 'usd', days: tf === '1h' ? '7' : '30' });
  if (tf === '1h') url.searchParams.set('interval', 'hourly');
  const r = await fetch(url, { headers: { 'x-cg-pro-api-key': key }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) {
    const error = new Error('Historical data unavailable');
    error.providerStatus = r.status;
    throw error;
  }
  const raw = await r.json();
  if (!Array.isArray(raw)) throw new Error('Invalid data');
  const candles = raw
    .filter((c) => Array.isArray(c) && c.length === 5 && c.every(Number.isFinite) && c[3] > 0 && c[2] >= Math.max(c[1], c[4]) && c[3] <= Math.min(c[1], c[4]))
    .sort((a, b) => a[0] - b[0]);
  const gaps = candles.slice(1).map((c, i) => c[0] - candles[i][0]);
  if (candles.length < 2 || gaps.filter((g) => g === INTERVAL_MS[tf]).length < gaps.length * 0.9) {
    throw new Error('Provider did not return requested candle interval');
  }
  return { candles, days: tf === '1h' ? 7 : 30 };
}

// Trading volume per candle (lib/volume.mjs): CoinGecko market_chart total_volumes, matched to the
// candle close times. A volume failure never breaks the chart; the candles come back without it.
async function volumes(id, tf, key, candles) {
  try {
    const lib = await import('../lib/volume.mjs');
    const url = new URL('https://pro-api.coingecko.com/api/v3/coins/' + id + '/market_chart');
    url.search = new URLSearchParams({ vs_currency: 'usd', ...lib.marketChartQuery(tf) });
    const r = await fetch(url, { headers: { 'x-cg-pro-api-key': key }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { volumes: null, volumeKind: null };
    const body = await r.json();
    const list = lib.alignVolumes(candles, body?.total_volumes, tf);
    if (!list.some(Number.isFinite)) return { volumes: null, volumeKind: null };
    return { volumes: list, volumeKind: lib.volumeKind(tf) };
  } catch {
    return { volumes: null, volumeKind: null };
  }
}

module.exports = async function (req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const id = req.query.id;
  const tf = req.query.tf || '4h';
  if (!['1h', '4h', '1d'].includes(tf)) return res.status(400).json({ error: 'Invalid timeframe' });
  if (typeof id !== 'string' || !ids.includes(id) || Object.keys(req.query).some((k) => k !== 'id' && k !== 'tf')) {
    return res.status(400).json({ error: 'Invalid asset' });
  }
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return res.status(503).json({ error: 'Market provider not configured' });
  try {
    const result = await guard.get(id+':'+tf,async()=>{const data=tf==='1d'?await daily(id,key):await intraday(id,tf,key);Object.assign(data,await volumes(id,tf,key,data.candles));return {...data,retrievedAt:new Date().toISOString()};});
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=120');
    return res.status(200).json({ id, source: 'CoinGecko', retrievedAt: new Date().toISOString(), timeframe: tf, aggregated: false, ...result });
  } catch (error) {
    // Only the status is passed on; the key is in a header and never in a message.
    if(error.localLimit){res.setHeader('Retry-After','60');return res.status(429).json({error:'Temporarily busy'});}
    return res.status(502).json({ error: 'Historical data unavailable', providerStatus: error.providerStatus ?? error.status });
  }
};
