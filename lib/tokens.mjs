/**
 * The tokens Market Frequencies follows: SOL as the baseline plus nine Solana ecosystem tokens,
 * taken from Slushy's concept screens (RAY, BONK, ORCA, JUP, PYTH, JTO, PENGU, DRIFT, HNT). Align
 * with the prototype's list once the repo can be read.
 *
 * Only CoinGecko coin IDs are kept here. Each token's Solana mint address is read from CoinGecko
 * (`platforms.solana` on /coins/{id}) instead of being typed by hand, so a wrong address can't
 * slip in. Run `npm run verify-tokens` with an API key to confirm every ID resolves to the right
 * coin and has a Solana address.
 */
export const BASELINE = { id: "solana", symbol: "SOL", name: "Solana" };
export const TOKENS = [
    { id: "raydium", symbol: "RAY", name: "Raydium" },
    { id: "bonk", symbol: "BONK", name: "Bonk" },
    { id: "orca", symbol: "ORCA", name: "Orca" },
    { id: "jupiter-exchange-solana", symbol: "JUP", name: "Jupiter" },
    { id: "pyth-network", symbol: "PYTH", name: "Pyth Network" },
    { id: "jito-governance-token", symbol: "JTO", name: "Jito" },
    { id: "pudgy-penguins", symbol: "PENGU", name: "Pudgy Penguins" },
    { id: "drift-protocol", symbol: "DRIFT", name: "Drift" },
    { id: "helium", symbol: "HNT", name: "Helium" },
];
/** Wrapped SOL mint, the quote token of most Solana DEX pools. */
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
