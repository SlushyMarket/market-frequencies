# Market Frequencies

A Solana ecosystem radar you can see and hear, by SlushyMarkets. Built for **Long Tail: a
CoinGecko API Hackathon on Solana** (Superteam Earn, 1 to 15 December 2026), track
**Analytics, Data & Media**.

Pick a Solana ecosystem token on the Discovery Radar, read how it behaves against SOL, turn on the
SOL Compression Sonar to hear its chart, and let Slushy and Dusty explain it on Slushy Radio.

> Work in progress. The full README (setup, how CoinGecko and Solana are used, screenshots) is
> written before submission.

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

## Environment

Copy `.env.example` to `.env.local` for local runs. On Vercel, set `COINGECKO_API_KEY` in the
project's environment variables. Keys are never committed.

Data provided by [CoinGecko](https://www.coingecko.com/).
