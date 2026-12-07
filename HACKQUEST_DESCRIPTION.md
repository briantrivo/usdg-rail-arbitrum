# USDGRail — Institutional PIX-to-USDG Settlement & Milestone Escrow on Arbitrum

## Overview
**USDGRail** bridges Brazil's **BACEN PIX** instant payment rail (`EndToEndId`) with **Paxos Global Dollar (`USDG`)** programmable milestone escrow on **Arbitrum One**, **Arbitrum Sepolia**, and **Robinhood Chain Testnet**. Designed for São Paulo and LATAM cross-border B2B exporters, importers, and treasury desks, USDGRail eliminates T+2 SWIFT delays, opaque correspondent FX spreads, and counterparty non-delivery risk by tying validated off-chain PIX settlement proofs (`bytes32` SHA-256 commitment) to deterministic on-chain `USDG` (`6` decimals) escrow release.

## Problem & São Paulo Market Fit
- Brazilian SMB exporters and technology suppliers billing in **BRL via PIX** while settling upstream suppliers in **USD** suffer from multi-day banking cutoffs and 1.5%–3.5% FX friction.
- Counterparties lack a deterministic link between a BACEN **PIX `EndToEndId`** (`E` + 8-digit ISPB + `YYYYMMDDHHMM` + 11 alphanumeric chars = 32 chars) and programmable USD stablecoin release.
- **USDGRail** lets institutional treasuries lock **Paxos `USDG`** in non-custodial escrow, attach an auditable `pixEndToEndHash`, cap fees strictly at `<= 0.50%` (`MAX_FEE_BPS = 50`), and recover locked funds deterministically after `deadline` (`refundExpired`).

## Architecture & Core Components
1. **Smart Contract Escrow ([`contracts/UsdGRailEscrow.sol`](https://github.com/briantrivo/usdg-rail-arbitrum/blob/main/contracts/UsdGRailEscrow.sol)):**
   - **Security Invariants:** Checks-Effects-Interactions (CEI), `nonReentrant` lock guard, explicit custom errors (`Unauthorized`, `InvalidState`, `DuplicatePixReference`, `FeeTooHigh`, `SafeTransferFailed`), immutable `usdgToken` binding, and `usedPixRefs[bytes32]` replay protection preventing double-crediting the same BACEN PIX reference.
   - **Hard-Capped Fee Ceiling:** Protocol fee immutable cap `MAX_FEE_BPS = 50` (`0.50%` maximum).
   - **Deterministic Fallback:** `refundExpired(uint256)` guarantees payer principal recovery if the settlement deadline passes without delivery.
2. **BACEN PIX Validator & Settlement Quote Engine (`src/invoiceEngine.mjs`):**
   - Validates official 32-character BACEN `EndToEndId` identifiers.
   - Computes integer `6`-decimal `USDG` quotes (`BRL -> USD -> USDG` base units), fee splits (`bps`), net payee payout, and exact EVM calldata payloads (`approve(address,uint256)` + `createEscrow(...)`).
3. **Live Zero-Auth Multi-Chain RPC & Gas Estimator (`src/arbRpc.mjs`, `src/gasEstimator.mjs`):**
   - **Arbitrum Sepolia (`421614`):** `https://sepolia-rollup.arbitrum.io/rpc` — Official Paxos `USDG` Proxy [`0xFFC95faa3d63Cde504a05B567C600B78C0b41892`](https://sepolia.arbiscan.io/token/0xFFC95faa3d63Cde504a05B567C600B78C0b41892) (`170`-byte proxy, `981,841.70 USDG` live verified supply).
   - **Arbitrum One (`42161`):** `https://arb1.arbitrum.io/rpc` — Official Paxos `USDG` Proxy [`0x004B506865409877C9fA29bfb1ebA929984B9bbC`](https://arbiscan.io/token/0x004B506865409877C9fA29bfb1ebA929984B9bbC) (`63,477,400.15 USDG` live verified supply) & LayerZero OFT `0xC3274Ec3f772D8534575EaAd5231cf250a48b6b6`.
   - **Robinhood Chain Testnet (`46630`):** `https://rpc.testnet.chain.robinhood.com` (`100%` live block/gas telemetry).
   - Calculates real L2 ETH gas cost (`approve` + `createEscrow` + `releaseByPixProof`) dynamically from live `eth_gasPrice`.
4. **Interactive Web Treasury Studio (`docs/index.html`, `src/server.mjs`):**
   - Live GitHub Pages console (`https://briantrivo.github.io/usdg-rail-arbitrum/`) allowing treasurers to validate PIX `EndToEndId` hashes, preview `USDG` payouts, and inspect live Arbitrum & Robinhood RPC state.

## Verification & Test Results
- `npm test`: **8/8 passing** across unit tests, live Arbitrum Sepolia & Arbitrum One RPC probes, live `USDG` ERC-20 `totalSupply()`/`decimals()` queries, ABI validation, and HTTP `/api/quote` endpoints.
- `npm run probe`: Zero-auth telemetry confirmed live across Chain IDs `421614` (Arbitrum Sepolia), `42161` (Arbitrum One), and `46630` (Robinhood Chain Testnet).
