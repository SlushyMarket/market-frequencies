Market Frequencies

A Solana ecosystem radar you can see and hear.

By SlushyMarkets, in collaboration with Nimia Studio.

Built for the CoinGecko × Superteam Long Tail Hackathon 2026 — Analytics, Data & Media.

"Live Application" (https://market-frequencies.vercel.app)

Overview

Market Frequencies combines ecosystem discovery, interactive charting, market sonification, onchain analytics and audio briefings into one responsive market intelligence platform.

Discover market behavior, investigate it visually and hear it through sound.

Core Features

Discovery Radar

- Ten assets: SOL, JUP, BONK, RAY, PYTH, PENGU, JTO, ORCA, HNT and DRIFT.
- Relative performance against SOL across 24H, 7D and 30D.
- Interactive Orbit and Spectrum visualizations.
- Electric Tendrils, Sideways Energy Vortex and Solar Tempest.
- Turnover-driven gas cores and compression-driven breathing animations.

Chart Labs

- Interactive 1H, 4H and 1D candlestick charts.
- Joystick navigation, drawing tools and indicators.
- Synchronized volume and historical audio replay.

Compression Sonar V14

Transforms market compression, expansion and persistence into coordinated visual and audible information.

Slushy Radio

Slushy and Dusty deliver recorded, data-driven audio briefings about individual Solana ecosystem assets.

CoinGecko Integration

CoinGecko powers the application's market data and analytical features through its Pro API.

Endpoint| Purpose
"/coins/markets"| Prices, returns, volume and capitalization
"/coins/{id}/ohlc"| Historical candles and compression
"/coins/{id}/market_chart"| Volume and historical turnover
"/coins/{id}"| Token metadata and Solana mints
"/onchain/networks/solana/tokens/{mint}"| Solana DEX activity

Requests are authenticated server-side and cached. Missing observations are not fabricated.

Data Methodology

Radar performance is calculated from the token's USD growth factor divided by SOL's USD growth factor, minus one. Historical snapshot analytics separately calculate percentage-point differences.

Volume activity measures trading volume relative to market capitalization. Longer periods use aligned daily turnover averages.

Chart Labs distinguishes between:

- 1D: completed UTC daily volume, displayed as bars.
- 1H and 4H: rolling 24-hour volume, displayed as a line rather than incorrectly labeled per-candle volume.

Visual amplification never changes actual returns or rankings.

Solana Integration

Market Frequencies retrieves real Solana token metadata and decentralized exchange activity through CoinGecko's onchain API.

Available readings include liquidity, 24-hour trading volume, top-pool transactions and buy-side share.

Buy and sell counts account for base-token and quote-token relationships. Potentially misleading SOL top-pool statistics are omitted.

Market Frequencies is a read-only analytics platform and does not require wallet access or transaction execution.

Getting Started

Requirements:

- Node.js 22+
- CoinGecko Pro API key
- Vercel CLI

git clone https://github.com/SlushyMarket/market-frequencies.git
cd market-frequencies
cp .env.example .env.local

Configure ".env.local":

COINGECKO_API_KEY=your_api_key

Run locally:

npx vercel dev

Run automated tests:

npm test

Prerecorded audio works without additional credentials. Briefing generation workflows use OpenAI and ElevenLabs credentials stored as GitHub Actions secrets.

Never commit actual API keys.

Architecture

- Frontend: HTML, CSS, JavaScript and browser audio.
- Backend: Vercel serverless functions.
- Data: CoinGecko Pro and Solana onchain endpoints.
- Analytics: Node.js modules for market normalization, relative performance, compression and volume.
- Media: Recorded briefings and automated editorial workflows.

Testing

- 37/37 automated tests passed in PR #15.
- Chromium regression checks passed at mobile portrait, landscape and desktop viewport sizes using synthetic provider responses.
- Separate Stability QA workflows recorded successful runs.
- Production build includes merged PRs #14 and #15.

Tests cover data normalization, compression, onchain interpretation, API behavior and volume alignment. Simulated-provider tests do not guarantee uninterrupted live API availability.

Hackathon Development

Market Frequencies development began on December 6, 2026.

Built during the hackathon:

- Discovery Radar and its data-driven visualizations.
- CoinGecko and Solana onchain integrations.
- SOL-relative analytics and turnover measurements.
- Compression-driven radar animations.
- Chart volume integration.
- Token-specific audio briefing integration.

Pre-existing SlushyMarkets technology:

- Compression Sonar V14.
- Earlier Chart Lab functionality.
- Slushy Radio presenters and voices.

Market Frequencies combines these foundations with new ecosystem analytics and an original integrated interface.

Attribution

Market data provided by "CoinGecko" (https://www.coingecko.com/).

Solana onchain data accessed through CoinGecko.

Audio production supported by OpenAI and ElevenLabs.

Market Frequencies is an analytical and educational platform, not investment advice.
