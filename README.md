# Market Frequencies

![Market Frequencies by SlushyMarkets. See the market. Hear the market.](assets/brand/og-image.png)

**A Solana ecosystem radar you can see and hear.**

By **SlushyMarkets**, in collaboration with **Nimia Studio**.

Built for the CoinGecko × Superteam Long Tail Hackathon 2026, Analytics, Data & Media track.

**[Open Market Frequencies: live application](https://market-frequencies.vercel.app/)**

The live application is open to judges and visitors without a wallet or Vercel account. It includes everything described below, including the features first tested in the V37 and V38 previews.

## Overview

Market Frequencies combines ecosystem discovery, interactive charting, market sonification, onchain analytics and audio briefings into one responsive market intelligence platform.

Discover market behavior, investigate it visually and hear it through sound.

## Screenshots

Taken from the live application with live CoinGecko data on 14 December 2026.

**Discovery Radar (Orbit).** Nine Solana ecosystem tokens around SOL, colored by performance against SOL, with the selected token's details and Solana DEX buy share.

![Discovery Radar in Orbit view with JUP selected](docs/screenshots/discovery-radar.jpg)

**Discovery Radar (Spectrum).** The same comparison as bars around a zero line: outperformers on the right, underperformers on the left.

![Discovery Radar in Spectrum view](docs/screenshots/spectrum.jpg)

**Chart Labs.** Daily CoinGecko candles at 16:9 with Compression Sonar zones, Volume Aftershock under the chart and the Sonar replay panel.

![Chart Labs with Volume Aftershock and Compression Sonar](docs/screenshots/chart-labs.jpg)

**On a phone.** Discovery Radar, Chart Labs and Slushy Radio with a briefing transcript.

![Market Frequencies on a phone: radar, chart and radio](docs/screenshots/mobile.jpg)

## Core Features

### Discovery Radar

- Ten assets: SOL, JUP, BONK, RAY, PYTH, PENGU, JTO, ORCA, HNT and DRIFT.
- Relative performance against SOL across 24H, 7D and 30D.
- Interactive Orbit and Spectrum visualizations.
- Electric Tendrils, Sideways Energy Vortex and Solar Tempest.
- Turnover-driven gas cores and compression-driven breathing animations.
- **Today's Standout:** Scan the ecosystem for the token whose latest closed daily move against SOL deviates most from its usual behavior. Rank by absolute standardized deviation (sigma); distinguish quiet days from moves at least one standard deviation from the usual pattern.
- **Connected discovery:** Select a token to inspect its relative performance, turnover, daily compression state and available Solana DEX metrics. Scan the ecosystem and play the standout's briefing directly; switch to Chart Labs to investigate its price history.
- **Motion controls:** Pause animated radar effects manually; reduced-motion styles respect the browser's accessibility preference. Refresh data through the radar information panel.

#### How to read the radar

| Visual channel | Market measurement |
| --- | --- |
| Blue/cyan versus crimson/magenta edges | Outperformance versus underperformance against SOL, respectively |
| Corona reach and strength | Absolute magnitude of SOL-relative performance, regardless of direction |
| Gas-core shade in Orbit volume view | Trading volume divided by market capitalization, on a fixed 0 to 50% scale; shade saturates at 50% and above |
| Sphere breathing | Daily Compression Sonar state, independent of the selected return or turnover period |
| SOL violet | The benchmark asset |

The three corona styles (Electric Tendrils, Sideways Energy Vortex and Solar Tempest) rotate through a three-day UTC cycle. Certain styles amplify magnitude visually for readability, but exact values, rankings and positions are unchanged. The style of the day is decorative, not a signal. Gas footprint is fixed relative to the sphere; shade, not footprint, encodes turnover. Spectrum offers an alternative comparative presentation. None of these descriptive encodings predicts future returns.

### Chart Labs: Interactive Market Sonification

Chart Labs combines responsive cryptocurrency charting with interactive auditory exploration on phones, tablets and desktop computers. The public application includes historical candles (1H, 4H and 1D), chart navigation with Turbo/Normal joystick speed settings, drawing tools, indicators, synchronized volume and historical audio replay.

**Chart Labs features:**
- **Adaptive joystick:** One-finger navigation, automatic candle centering and zoom on touch, variable acceleration, and simultaneous horizontal panning and zooming.
- **Turbo / Normal joystick speed:** Open Navigation settings (gear icon), select Joystick and toggle Turbo for faster travel and zoom across loaded history, or Normal for more gradual control. Turbo is enabled by default for new users; the selected preference is saved locally. V37 refines the response curve and speed relative to the earlier joystick implementation.
- **Fluid navigation:** Fractional candle positioning, pinch gestures, momentum scrolling, bounded joystick coasting and elastic feedback at chart boundaries. Glide behavior depends on gesture, available history and device performance.
- **Future chart space:** Pan beyond the latest candle and extend drawings without fabricating future candles, prices or volume.
- **Interactive minimap:** An optional synchronized overview of loaded history; tap, drag or pinch the overview to navigate the main chart. The minimap stacks below the main chart when volume or Compression Sonar is enabled.
- **Audio scrubbing (experimental):** Enable under Indicators to hear Sonar-inspired cues and daily Volume Aftershock accents while navigating historical candles. Sound follows the central playhead; empty future space stays silent. Active Radio playback takes priority over scrubbing.
- **Event navigation:** Jump to detected compression starts, breakouts and volume shocks within loaded history.
- **Volume Aftershock:** Optional daily-volume visualization with neon plasma towers, adjustable smoothing and an intensity level from 1 to 15.
- **Drawing and desktop controls:** Trend lines, clear drawings, two-point price/time measurement, free-moving crosshair, mouse navigation and arrow-key controls.
- **Personalized controls:** Choose Touch, Joystick or Desktop navigation; independently reverse horizontal pan and vertical zoom. Reset the view as needed. Navigation mode, speed, axis directions and supported indicator preferences (including volume style, smoothing and minimap) are stored locally where browser storage is available.
- **Responsive layouts:** Natural sizing, optional 16:9 aspect ratio, immersive chart mode and a subtle electric-lime grid.

#### Chart Labs quick controls

| Control | Action |
| --- | --- |
| Joystick | Press a candle to focus, then move your finger to pan or zoom; diagonal movement combines both |
| Navigation settings → Joystick → Turbo / Normal | Switch between accelerated and gradual joystick response |
| Navigation settings → Reverse horizontal / vertical | Invert pan or zoom direction independently |
| Pinch mode | Drag to pan; pinch to zoom |
| Desktop navigation | Drag horizontally and use the mouse wheel to zoom |
| Trend Line / Measure | Draw a trend line or inspect price change and time between two points |
| Reset chart | Return to the default chart view |
| Left / right arrow | Move toward older / newer candles |
| Up / down arrow | Zoom in / out |
| Shift + left / right | Faster keyboard navigation |
| Home / End | Oldest available history / latest candles |
| Indicators | Enable minimap, volume, Compression Sonar or experimental audio scrubbing |

Rather than treating sound only as a notification system, Market Frequencies integrates it into the exploration of market behavior. Audio scrubbing uses the fixed central playhead while the chart moves underneath it. Short cues distinguish ordinary up/down candles, compression, tracking-line state and breakout direction; daily volume-shock accents use a low tone. The previous/next Event buttons navigate detected compression starts, releases and volume shocks (when daily Aftershock readings are available). Cues describe historical data rather than forecast the next move.

### Compression Sonar V14

Transforms market compression, expansion and persistence into coordinated visual and audible information. Historical replay reveals successive candles with four empty spaces ahead of the active candle. The replay is separate from manual audio scrubbing; future candle data is not drawn in those empty spaces.

The Sonar panel provides its own mute and persistence-sound controls, as well as a sound-restoration control when needed. Its historical replay covers the last 60 available candles at a nominal 0.52 seconds per candle. Explicitly start Listen replay to hear it.

### Slushy Radio

Slushy and Dusty deliver recorded, data-driven audio briefings about individual Solana ecosystem assets.

- Dedicated cryptocurrency selector, previous/next station controls, playback progress, mute and transcripts.
- Recorded briefings are dated snapshots, not live commentary. Device-generated speech is an optional alternative for the current snapshot.
- **Listening preferences:** Play on asset change, continuous radio, ecosystem-order or most-unusual-first discovery order, and optional tuning sound. The transcript and source details identify the briefing context.
- **Playback engineering:** The recorded player handles station transitions with gain ramps, tracks the current playback attempt, and includes retry and native-audio fallback paths for browser audio failures. These mechanisms are designed to improve reliability; device-specific behavior is still tested manually.
- Radio can continue playing during ordinary chart navigation. Audio scrubbing yields to an active briefing; explicitly starting Sonar replay switches the audio experience.
- Daily generation and publishing are scheduled through GitHub Actions. The publishing workflow checks the Pacific-time schedule, validates scripts, checks for duplicate batches, and validates generated audio before publishing a complete batch.
- The daily generator on `radio-daily-release` includes a speech-only pronunciation correction for PYTH while preserving the original spelling in transcripts. Newly synthesized audio still requires listening verification; existing recordings are not retroactively corrected.

### Three distinct audio experiences

| Experience | What it communicates | How to use |
| --- | --- | --- |
| Slushy Radio | Spoken, token-specific market snapshots and commentary | Select a cryptocurrency and press Play |
| Compression Sonar replay | Coordinated sound and visual progression through historical candles | Enable SOL Compression Sonar and press Listen replay |
| Experimental audio scrubbing | Short event and candle cues during manual chart exploration | Enable Audio scrubbing in Indicators and navigate the chart |

Active Radio playback takes priority over manual scrubbing; explicitly starting Sonar replay changes the audio experience. Audio respects applicable mute settings and browser playback restrictions. Audio cues and narration are analytical aids, not trading instructions.

## Suggested judging walkthrough

Use the [live application](https://market-frequencies.vercel.app/).

1. Open Discovery Radar, compare Orbit and Spectrum, and switch between 24H, 7D and 30D performance or turnover.
2. Press Scan to find today's Standout, then select a token such as JUP and inspect its SOL-relative return and available onchain liquidity, trading activity and buy-side share.
3. Open Chart Labs, select Joystick and compare Turbo with Normal. Try diagonal pan/zoom, pinch, 16:9 or immersive view and the minimap.
4. Select daily candles; enable Volume and choose Aftershock to inspect the raw towers, smoothing and intensity. Enable experimental audio scrubbing and explore historical events with Radio paused.
5. Enable SOL Compression Sonar and press Listen replay to hear historical compression and release behavior. Try persistence sound and mute controls.
6. Open Slushy Radio, choose a cryptocurrency, listen to a recorded briefing, and inspect its transcript and source details.

Data varies with provider availability and market conditions; a particular breakout or unusually large daily move is not guaranteed at the time of judging.

## How CoinGecko API is used

CoinGecko powers the application's market data and analytical features through its Pro API.

| Endpoint | Purpose |
| --- | --- |
| `/coins/markets` | Prices, returns, volume and capitalization |
| `/coins/{id}/ohlc` | Historical candles and compression |
| `/coins/{id}/market_chart` | Volume and historical turnover |
| `/coins/{id}` | Token metadata and Solana mints |
| `/onchain/networks/solana/tokens/{mint}` | Solana DEX activity |

Requests are authenticated server-side and cached. Missing observations are not fabricated. If a live radar refresh is unavailable, the last successful browser-cached market snapshot may be shown for up to 24 hours, explicitly labeled Saved instead of Live; expired saved data is discarded. Provider timestamps, unavailable readings and historical turnover status distinguish market observations from visual presentation.

## Data Methodology

Radar performance is calculated from the token's USD growth factor divided by SOL's USD growth factor, minus one. Historical snapshot analytics separately calculate percentage-point differences.

Volume activity measures trading volume relative to market capitalization. Longer periods use aligned daily turnover averages.

Chart Labs distinguishes between:

- **1D:** Completed UTC daily volume, displayed as bars by default, with the optional Volume Aftershock visualization.
- **1H and 4H:** Rolling 24-hour volume, displayed as a line rather than incorrectly labeled per-candle volume. Volume Aftershock is daily-only.

Volume Aftershock uses a trailing 30-day volume baseline, positive excess above that baseline and a decaying contribution from up to 13 observations (decay factor 0.8). Adjustable exponential smoothing (1 to 40 candles, default 10) produces a separate intensity curve and level from 1 to 15. Missing observations leave gaps; smoothing does not change the raw tower heights.

Visual amplification never changes actual returns or rankings. Indicator readings are descriptive, not predictions or claims of trading profitability.

## How Solana is used

Market Frequencies retrieves real Solana token metadata and decentralized exchange activity through CoinGecko's onchain API.

Available readings include liquidity, 24-hour trading volume, top-pool transactions and buy-side share.

Buy and sell counts account for base-token and quote-token relationships. Potentially misleading SOL top-pool statistics are omitted.

Market Frequencies is a read-only analytics platform and does not require wallet access or transaction execution.

## Getting Started

Requirements:

- Node.js 22 or newer (no npm packages to install)
- A CoinGecko API key for the Pro API (`pro-api.coingecko.com`), for example the complimentary hackathon Analyst key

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
npm start
```

Then open http://localhost:3000. `npm start` serves the app and runs the same `/api` functions that Vercel runs in production, so no Vercel account is needed. The key stays on the server and is never sent to the browser. Use `PORT=4000 npm start` for another port. If you use the Vercel CLI, `npx vercel dev` works too.

Run automated tests:

```sh
npm test
```

After changing `qa91-parent.js`, `qa89-radar-core.js` or any other script or stylesheet that `vercel.json` caches for a year, run `npm run assets` and commit the result. `npm test` fails until that is done. See `docs/asset-versioning.md`.

Pull requests to `main` run the same checks automatically. See `docs/ci.md`.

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

- Live application (main, after merging V38): 107/107 automated tests pass (`npm test`).
- Chromium regression checks with synthetic provider responses at phone portrait and landscape, tablet portrait and landscape, laptop and large desktop sizes: no script errors, no page overflow, Sonar replay reachable on every size.
- Separate Stability QA workflows recorded successful runs.
- Development builds have received hands-on Android and iPad feedback.

Tests cover data normalization, compression, onchain interpretation, API behavior, volume alignment, Aftershock calculations, viewport navigation, replay spacing, elastic boundaries, radio switching, audio-scrub arbitration and minimap layout.

Automated tests and successful builds do not establish uninterrupted live API availability, actual audio pronunciation or complete browser compatibility. Final checks include Android, Safari on iPhone/iPad/Mac, Windows desktop browsers, Turbo and Normal joystick behavior and preference persistence, desktop keyboard and mouse controls, measurement and drawings, live/saved data labeling, reduced motion, rapid station changes, audio priority, minimap placement with indicators in landscape and recorded pronunciation.

The live application runs the main branch, which includes merged PRs #14 to #16 and the V37 and V38 preview work.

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
- Standout discovery, scan-to-briefing workflow, independent radar visual encodings and rotating visual styles.
- Navigation customization, price/time measurement and local preference handling integrated into the responsive experience.
- Explicit live/saved data handling and motion-reduction options.
- Automated regression coverage and iterative Android/iPad testing.

### Pre-existing SlushyMarkets technology

- Compression Sonar V14 and its underlying sound and compression concepts.
- Earlier Chart Lab functionality and chart-navigation foundations.
- Slushy Radio presenters and voices.
- Earlier market sonification research and indicator concepts, including Volume Aftershock.

Market Frequencies combines these foundations with new ecosystem analytics, an original integrated interface and substantial interaction, data and audio improvements developed during the hackathon. The distinction is between the earlier analytical concepts and their new implementation or integration in Market Frequencies.

## Attribution

Market data provided by [CoinGecko](https://www.coingecko.com/).

Solana onchain data provided by [GeckoTerminal](https://www.geckoterminal.com/), accessed through the CoinGecko API.

Audio production supported by OpenAI and ElevenLabs.

Market Frequencies is an analytical and educational platform, not investment advice.
