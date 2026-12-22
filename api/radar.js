const {createGuard}=require('../lib/api-guard.cjs');
const guard=createGuard({ttl:900000,maxKeys:1,maxLoads:2});
// GET /api/radar
// The whole Discovery Radar in one answer, built on the server from CoinGecko data:
// - 180 daily candles per token, cleaned (lib/candles.mjs)
// - the radar lenses against SOL: Unusual Behavior, Performance vs SOL, Volatility (lib/radar.mjs)
// - Onchain Activity from each token's Solana DEX pools (lib/onchain.mjs)
//
// Cached in memory for 15 minutes and at the edge for 15 minutes: daily candles change once a day
// and onchain activity is a 24 hour window. Names, logos and Solana mints change rarely and are
// kept for a day. About 30 CoinGecko calls for a cold build, about 20 after that.
// Candles are not sent to the browser here; the chart loads them from /api/candles.
// Each token also gets a compression reading from the SOL Compression Sonar V14 engine on the same
// daily candles (lib/compression.mjs). The Living Orbit shows it as the breathing of each bubble.

const Sonar = require('../sonar-v14.js');

const RADAR_TTL = 15 * 60 * 1000;
const META_TTL = 24 * 60 * 60 * 1000;

let cached = null; // { at, body }
let metaCache = { at: 0, map: new Map() };

const round = (n, d = 4) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : null);

function slim(t, isBaseline = false, compression = null, flowAsOf = null) {
  const u = t.unusual;
  const v = t.volatility;
  const o = t.onchain;
  return {
    id: t.token.id,
    symbol: t.token.symbol,
    name: t.meta?.name ?? t.token.name,
    logo: t.meta?.logo ?? null,
    solanaMint: t.meta?.solanaMint ?? null,
    lastDay: t.candles.at(-1)?.day ?? null,
    candleCount: t.candles.length,
    gaps: t.candleNotes.gaps,
    unusual: u && {
      day: u.day,
      sigma: round(u.sigma, 3),
      label: u.label,
      latestRelativePts: round(u.latestRelativePts, 3),
      meanPts: round(u.meanPts, 3),
      stdevPts: round(u.stdevPts, 3),
      samples: u.samples,
    },
    performance: t.performance.map((p) => ({
      window: p.window,
      vsSolPts: round(p.vsSolPts, 3),
      tokenChangePct: round(p.tokenChangePct, 3),
      solChangePct: round(p.solChangePct, 3),
      fromDay: p.fromDay,
      toDay: p.toDay,
    })),
    volatility: v && {
      day: v.day,
      dayRangePct: round(v.dayRangePct, 3),
      typicalRangePct: round(v.typicalRangePct, 3),
      rangeSigma: round(v.rangeSigma, 3),
      dailyStdevPct: round(v.dailyStdevPct, 3),
      samples: v.samples,
    },
    onchain: o && {
      // SOL sits in so many pools (most of them other tokens' pools) that CoinGecko's summed
      // liquidity for it is not a meaningful figure, so it is left out. Volume is kept.
      liquidityUsd: isBaseline ? null : round(o.liquidityUsd, 0),
      volume24hUsd: round(o.volume24hUsd, 0),
      buys24h: o.buys24h,
      sells24h: o.sells24h,
      buyShare24h: round(o.buyShare24h, 4),
      pools: o.topPools.length,
      buyVolume24hUsd: isBaseline ? null : round(o.buyVolume24hUsd, 2),
      sellVolume24hUsd: isBaseline ? null : round(o.sellVolume24hUsd, 2),
      flowPools: isBaseline ? 0 : o.flowPools,
      flowEligiblePools: isBaseline ? 0 : o.flowEligiblePools,
      flowAsOf,
      liquidityAsOf: flowAsOf,
      liquidityScope: 'solana-token-total-reserve-v1',
    },
    compression,
    errors: t.errors,
  };
}

function compressionFor(t, lib) {
  try {
    return lib.compressionReading(Sonar.calculate(lib.toSonarRows(t.candles)), Sonar.trackingPosition, t.candles.at(-1)?.day ?? null);
  } catch {
    return null;
  }
}

module.exports = async function (req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  if(Object.keys(req.query||{}).length)return res.status(400).json({error:'Unexpected query parameters'});
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return res.status(503).json({ error: 'Market provider not configured' });

  const now = Date.now();
  if (cached && now - cached.at < RADAR_TTL) {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=600');
    return res.status(200).json(cached.body);
  }

  try {
    const body=await guard.get('radar',async()=>{
    const { createClient } = await import('../lib/coingecko.mjs');
    const { buildSnapshot } = await import('../lib/snapshot.mjs');
    const compressionLib = await import('../lib/compression.mjs');
    const client = createClient({ apiKey: key, retries: 1, timeoutMs: 12000 });
    if (now - metaCache.at > META_TTL) metaCache = { at: now, map: new Map() };
    const snapshot = await buildSnapshot(client, now, { cachedMeta: metaCache.map });

    // Keep good meta for the next builds.
    for (const t of [snapshot.baseline, ...snapshot.tokens]) if (t.meta?.solanaMint) metaCache.map.set(t.token.id, t.meta);

    const scored = snapshot.tokens.filter((t) => t.unusual || t.performance.length).length;
    if (!snapshot.baseline.candles.length || scored === 0) {
      throw new Error('Radar data unavailable');
    }

    return {
      source: 'CoinGecko',
      attribution: snapshot.attribution,
      builtAt: snapshot.builtAt,
      asOfDay: snapshot.asOfDay,
      baseline: slim(snapshot.baseline, true, compressionFor(snapshot.baseline, compressionLib)),
      tokens: snapshot.tokens.map((t) => slim(t, false, compressionFor(t, compressionLib), snapshot.builtAt)),
    };
    });
    cached = { at: now, body };
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=600');
    return res.status(200).json(body);
  } catch (error) {
    if(error.localLimit){res.setHeader('Retry-After','60');return res.status(429).json({error:'Temporarily busy'});}
    return res.status(502).json({ error: 'Radar data unavailable', providerStatus: error.status });
  }
};

// For tests: start from an empty cache.
module.exports.reset = () => {
  guard.reset();
  cached = null;
  metaCache = { at: 0, map: new Map() };
};
