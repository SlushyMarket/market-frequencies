# Market Frequencies

**A Solana ecosystem radar you can see and hear.**

By **SlushyMarkets**, in collaboration with **Nimia Studio**.

Built for the CoinGecko × Superteam Long Tail Hackathon 2026 — Analytics, Data & Media.

**[Open Market Frequencies — public live application](https://market-frequencies.vercel.app/)**

**[Open V37 — public hackathon release candidate](https://market-frequencies-v37-judges.vercel.app/)**

Both links are accessible to judges and visitors without a wallet or Vercel account. V37 is the newer candidate for judging; the original live application is available as a stable fallback. The public production build and the V37 release candidate are maintained separately. This README describes the production foundation and subsequent hackathon development; candidate-only features are identified below.

[Release-candidate source and documentation](https://github.com/SlushyMarket/market-frequencies/tree/preview-release-fixes-v37-6b65af6)

## Overview

Market Frequencies combines ecosystem discovery, interactive charting, market sonification, onchain analytics and audio briefings into one responsive market intelligence platform.

Discover market behavior, investigate it visually and hear it through sound.

## Core Features

### Discovery Radar

- Ten assets: SOL, JUP, BONK, RAY, PYTH, PENGU, JTO, ORCA, HNT and DRIFT.
- Relative performance against SOL across 24H, 7D and 30D.
- Interactive Orbit and Spectrum visualizations.
- Electric Tendrils, Sideways Energy Vortex and Solar Tempest.
- Turnover-driven gas cores and compression-driven breathing animations.

### Chart Labs — Interactive Market Sonification

Chart Labs combines responsive cryptocurrency charting with interactive auditory exploration on phones, tablets and desktop computers. The public application includes historical candles (1H, 4H and 1D), chart navigation with Turbo/Normal joystick speed settings, drawing tools, indicators, synchronized volume and historical audio replay.

**V37 candidate enhancements (not all live on the public site yet):**
- **Adaptive joystick:** One-finger navigation, automatic candle centering and zoom on touch, variable acceleration, and simultaneous horizontal panning and zooming.
- **Turbo / Normal joystick speed:** Open Navigation settings (gear icon), select Joystick and toggle Turbo for faster travel and zoom across loaded history, or Normal for more gradual control. Turbo is enabled by default for new users; the selected preference is saved locally. V37 refines the response curve and speed relative to the earlier joystick implementation.
- **Fluid navigation:** Fractional candle positioning, pinch gestures, momentum scrolling, bounded joystick coasting and elastic feedback at chart boundaries. Glide behavior depends on gesture, available history and device performance.
- **Future chart space:** Pan beyond the latest candle and extend drawings without fabricating future candles, prices or volume.
- **Interactive minimap:** An optional synchronized overview of loaded history; tap, drag or pinch the overview to navigate the main chart. The minimap stacks below the main chart when volume or Compression Sonar is enabled.
- **Audio scrubbing (experimental):** Enable under Indicators to hear Sonar-inspired cues and daily Volume Aftershock accents while navigating historical candles. Sound follows the central playhead; empty future space stays silent. Active Radio playback takes priority over scrubbing.
- **Event navigation:** Jump to detected compression starts, breakouts and volume shocks within loaded history.
- **Volume Aftershock:** Optional daily-volume visualization with neon plasma towers, adjustable smoothing and an intensity level from 1 to 15.
- **Drawing and desktop controls:** Trend lines, free-moving crosshair, mouse navigation and arrow-key controls.
- **Responsive layouts:** Natural sizing, optional 16:9 aspect ratio, immersive chart mode and a subtle electric-lime grid.

#### V37 candidate quick controls

| Control | Action |
| --- | --- |
| Joystick | Press a candle to focus, then move your finger to pan or zoom; diagonal movement combines both |
| Navigation settings → Joystick → Turbo / Normal | Switch between accelerated and gradual joystick response |
| Pinch mode | Drag to pan; pinch to zoom |
| Left / right arrow | Move toward older / newer candles |
| Up / down arrow | Zoom in / out |
| Shift + left / right | Faster keyboard navigation |
| Home / End | Oldest available history / latest candles |
| Indicators | Enable minimap, volume, Compression Sonar or experimental audio scrubbing |

Rather than treating sound only as a notification system, Market Frequencies integrates it into the exploration of market behavior.

### Compression Sonar V14

Transforms market compression, expansion and persistence into coordinated visual and audible information. In V37, historical replay reveals successive candles with four empty spaces ahead of the active candle. The replay is separate from manual audio scrubbing; future candle data is not drawn in those empty spaces.

### Slushy Radio

Slushy and Dusty deliver recorded, data-driven audio briefings about individual Solana ecosystem assets.

- V37 candidate: dedicated cryptocurrency selector, previous/next station controls, playback progress, mute and transcripts.
- Recorded briefings are dated snapshots, not live commentary. Device-generated speech is an optional alternative.
- V37 candidate: Radio can continue playing during ordinary chart navigation. Audio scrubbing yields to an active briefing; explicitly starting Sonar replay switches the audio experience.
- Daily generation and publishing are scheduled through GitHub Actions. The publishing workflow checks the Pacific-time schedule, validates scripts, checks for duplicate batches, and validates generated audio before publishing a complete batch.
- The daily generator on `radio-daily-release` includes a speech-only pronunciation correction for PYTH while preserving the original spelling in transcripts. Newly synthesized audio still requires listening verification; existing recordings are not retroactively corrected.

## CoinGecko Integration

CoinGecko powers the application's market data and analytical features through its Pro API.

| Endpoint | Purpose |
| --- | --- |
| `/coins/markets` | Prices, returns, volume and capitalization |
| `/coins/{id}/ohlc` | Historical candles and compression |
| `/coins/{id}/market_chart` | Volume and historical turnover |
| `/coins/{id}` | Token metadata and Solana mints |
| `/onchain/networks/solana/tokens/{mint}` | Solana DEX activity |

Requests are authenticated server-side and cached. Missing observations are not fabricated.

## Data Methodology

Radar performance is calculated from the token's USD growth factor divided by SOL's USD growth factor, minus one. Historical snapshot analytics separately calculate percentage-point differences.

Volume activity measures trading volume relative to market capitalization. Longer periods use aligned daily turnover averages.

Chart Labs distinguishes between:

- **1D:** Completed UTC daily volume, displayed as bars by default. V37 adds the Volume Aftershock visualization.
- **1H and 4H:** Rolling 24-hour volume, displayed as a line rather than incorrectly labeled per-candle volume. Volume Aftershock is daily-only.

Volume Aftershock uses a trailing 30-day volume baseline, positive excess above that baseline and a decaying contribution from up to 13 observations (decay factor 0.8). Adjustable exponential smoothing (1–40 candles, default 10) produces a separate intensity curve and level from 1 to 15. Missing observations leave gaps; smoothing does not change the raw tower heights.

Visual amplification never changes actual returns or rankings. Indicator readings are descriptive, not predictions or claims of trading profitability.

## Solana Integration

Market Frequencies retrieves real Solana token metadata and decentralized exchange activity through CoinGecko's onchain API.

Available readings include liquidity, 24-hour trading volume, top-pool transactions and buy-side share.

Buy and sell counts account for base-token and quote-token relationships. Potentially misleading SOL top-pool statistics are omitted.

Market Frequencies is a read-only analytics platform and does not require wallet access or transaction execution.

## Getting Started

Requirements:

- Node.js 22+
- CoinGecko Pro API key
- Vercel CLI

```sh
git clone https://github.com/SlushyMarket/market-frequencies.git
cd market-frequencies
cp .env.example .env.local
```

Configure `.env.local`:

```dotenv
COINGECKO_API_KEY=your_api_key
```

Run locally:

```sh
npx vercel dev
```

Run automated tests:

```sh
npm test
```

Prerecorded audio works without additional credentials. Audio production is supported by OpenAI and ElevenLabs; the scheduled daily generator uses CoinGecko and ElevenLabs credentials stored as GitHub Actions secrets.

Never commit actual API keys.

## Architecture

- Frontend: HTML, CSS, JavaScript, responsive SVG charts and browser audio.
- Backend: Vercel serverless functions.
- Data: CoinGecko Pro and Solana onchain endpoints.
- Analytics: Modules for market normalization, relative performance, compression and volume.
- Navigation: Shared viewport, joystick, momentum and boundary calculations with dedicated regression tests.
- Media: Recorded briefings, browser audio playback and automated editorial workflows.

## Testing and Release Status

- Earlier production baseline: 37/37 automated tests reported passing in PR #15.
- V37 release candidate: 94/94 automated tests reported passing before this documentation update; the Vercel preview build is ready.
- Earlier Chromium regression checks passed at mobile portrait, landscape and desktop viewport sizes using synthetic provider responses.
- Separate Stability QA workflows recorded successful runs.
- Development builds have received hands-on Android and iPad feedback; final V37 cross-device acceptance testing remains in progress.

Tests cover data normalization, compression, onchain interpretation, API behavior, volume alignment, Aftershock calculations, viewport navigation, replay spacing, elastic boundaries, radio switching, audio-scrub arbitration and minimap layout.

Automated tests and successful builds do not establish uninterrupted live API availability, actual audio pronunciation or complete browser compatibility. Final checks include Safari on iPhone/iPad/Mac, Turbo and Normal joystick behavior and preference persistence, desktop keyboard and mouse controls, live provider data and recorded audio.

The public production code includes merged PRs #14 and #15; V37 remains a separate preview candidate. The V37 public judging URL above is the recommended entry point for evaluating the newer features; the stable production URL remains available.

## Hackathon Development

Market Frequencies development began on December 6, 2026.

### Built or substantially extended during the hackathon

- Discovery Radar and its data-driven Orbit and Spectrum visualizations.
- CoinGecko Pro and Solana onchain integrations for the ten-asset ecosystem.
- SOL-relative analytics, turnover measurements and compression-driven radar animations.
- Chart Labs integration with CoinGecko historical candles and volume, including daily versus rolling 24-hour volume handling.
- Integration of Volume Aftershock into Chart Labs, with daily smoothing and intensity visualization.
- Expanded adaptive joystick interaction, refined Turbo/Normal acceleration and speed controls, touch-to-focus navigation, diagonal pan and zoom, continuous panning, momentum and elastic boundary feedback.
- Interactive historical minimap, future chart space, responsive chart modes and desktop keyboard navigation.
- Experimental audio scrubbing and event navigation across historical market behavior.
- Compression Sonar integration with Chart Labs and revised replay layout.
- Token-specific audio briefing integration, station selection, playback reliability improvements and scheduled daily publishing.
- Automated regression coverage and iterative Android/iPad testing.

### Pre-existing SlushyMarkets technology

- Compression Sonar V14 and its underlying sound and compression concepts.
- Earlier Chart Lab functionality and chart-navigation foundations.
- Slushy Radio presenters and voices.
- Earlier market sonification research and indicator concepts, including Volume Aftershock.

Market Frequencies combines these foundations with new ecosystem analytics, an original integrated interface and substantial interaction, data and audio improvements developed during the hackathon. The distinction is between the earlier analytical concepts and their new implementation or integration in Market Frequencies.

## Attribution

Market data provided by [CoinGecko](https://www.coingecko.com/).

Solana onchain data accessed through CoinGecko.

Audio production supported by OpenAI and ElevenLabs.

Market Frequencies is an analytical and educational platform, not investment advice.
