# Market Frequencies

A Solana ecosystem radar you can see and hear, by SlushyMarkets. Built for **Long Tail: a
CoinGecko API Hackathon on Solana** (Superteam Earn, 1 to 15 December 2026), track
**Analytics, Data & Media**.

Pick a Solana ecosystem token on the Discovery Radar, read how it behaves against SOL, turn on the
SOL Compression Sonar to hear its chart, and let Slushy and Dusty explain it on Slushy Radio.

Market Frequencies connects relative market performance, chart-based investigation and recorded audio commentary in one interface.

## What is in this repository

| Path | What it is |
|---|---|
| `index.html`, `prototype-ui.css`, `prototype-ui.js` | The app: Discovery Radar, chart with tools, SOL Compression Sonar, Slushy Radio player |
| `api/markets.js`, `api/candles.js` | Vercel serverless functions that call the CoinGecko API with a server side key |
| `sonar-v14.js` | SOL Compression Sonar V14 engine (pre-existing SlushyMarkets component, copied unchanged): indicator math, notes, echo, persistence pulses, sonar meter and audio recovery. Played on the token chart |
| `lib/*.mjs` | Data layer: CoinGecko client, clean daily candles, radar lenses against SOL, Solana onchain pool activity |
| `briefings/` | Recorded Slushy and Dusty briefings, one per token |
| `editorial/`, `.github/workflows/` | Briefing generation and checks |
| `test/` | Tests for the data layer and the candles endpoint (`npm test`, Node 22) |

## Built during the hackathon, and what existed before

Market Frequencies was started on 6 December 2026. Existing SlushyMarkets components it builds
on: Slushy Radio (the presenters and voices), Chart Lab, and the SOL Compression Sonar. Everything
listed above was built for Market Frequencies from 6 December.

## Run locally

Requirements: Node.js 22 or later, a CoinGecko Pro API key, and Vercel CLI for the serverless endpoints.

1. Clone this repository and enter its directory.
2. Copy `.env.example` to `.env.local` and set the server-side CoinGecko key.
3. Run `npx vercel dev` and open the local URL printed by the CLI.
4. Run `npm test` for the numerical and data-layer checks.

## Data and analytical methods

Discovery Radar compares ten Solana ecosystem assets. Relative return is calculated as the ratio of the token's USD growth factor to SOL's USD growth factor, minus one. The central SOL reading is its absolute USD return. Volume activity uses daily turnover (volume divided by market capitalization); longer periods average aligned daily turnover snapshots. Missing observations are not invented.

Chart Labs uses CoinGecko candle and volume history. Daily volume and Volume Aftershock are distinct from intraday rolling 24-hour volume. Aftershock compares volume against the preceding 30 sessions and applies a decaying excess-volume measure, with adjustable visual smoothing.

Solana ecosystem activity is represented through token and pool data, including DEX trading activity where available. Slushy Radio uses recorded market snapshots rather than a live broadcast; its commentary can differ from subsequently refreshed radar readings.

## Submission assets

Final demo URL and approved screenshots must be added before submission.

## Environment

Copy `.env.example` to `.env.local` for local runs. On Vercel, set `COINGECKO_API_KEY` in the
project's environment variables. Keys are never committed.

Data provided by [CoinGecko](https://www.coingecko.com/).
