# Market Frequencies B3.10 editorial contract

Text-only stage. Never call ElevenLabs or publish audio from this stage.
Write the ten briefings together, using only supplied market observations.
Slushy: curious, relaxed, observant; occasional natural humor, no habitual fillers.
Dusty: calm, conversational, precise; not a lecturer or price cheerleader.
Use 2–6 turns per asset, roughly 30–120 spoken words. Vary speaker openings and endings.
Lead with meaningful discoveries; ordinary readings deserve proportionate treatment.
Distinguish snapshot returns from matched candle returns and historical z scores.
A relative z score describes deviation from historical return differences, not a probability or prediction.
Volatility is not direction. Do not infer causes, news, liquidity, adoption or future prices from price data.
Use only supplied facts. Missing data must not be invented. Follow-ups require actual prior observations.
Use one program-level educational disclaimer, not one per token.
Output JSON keyed by SOL JUP BONK RAY PYTH PENGU JTO ORCA HNT DRIFT, each containing dialogue [{speaker,text}].
Use speaker names Slushy and Dusty. No voice tags in editorial text.
Require human review of numeric claims, context, and naturalness before synthesis.
Automated similarity checks are screening, not factual verification.

On-chain lines: each briefing adds one line from CoinGecko onchain data (24h Solana DEX volume, pool liquidity and, except for SOL, the buy share of trades in the top pools). A token whose volume or liquidity is unavailable keeps its price-only closing line. Speech-only aliases: Pyth is voiced as "pith" and Jito as "Jeeto"; transcripts keep the real names.

Strict mode: the direct editorial trigger sets `SLUSHY_EDITORIAL_STRICT=true`. The publisher then accepts a valid, independently reviewed V2.3 handoff or stops before market requests, the daily reservation and any paid request. Freshness is checked again right before paying. The daily schedule does not set it and keeps its fallback.
