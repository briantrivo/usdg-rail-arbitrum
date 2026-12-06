# USDGRail — PIX-to-USDG Institutional Treasury Escrow

Built for **Arbitrum Open House São Paulo: Online Buildathon** (`$100,000 USDG` prize pool — targeting Overall Prize, Promising Products Track, and Arbitrum / Robinhood Chain + Paxos `USDG` tracks).

## Problem Solved (São Paulo & LATAM B2B FX Settlement)
Brazilian exporters and SMB suppliers invoicing via **PIX** face slow T+2 SWIFT rails and high FX spreads when settling with global USD counterparties. **USDGRail** bridges BACEN PIX `EndToEndId` payment references to deterministic milestone escrow denominated in **Paxos Global Dollar (`USDG`, `6` decimals)** on **Arbitrum** and **Robinhood Chain**.

## Verified On-Chain Integrations (`$0` Testnet)
- **Arbitrum Sepolia (`421614`):** `https://sepolia-rollup.arbitrum.io/rpc` — Official Paxos `USDG` Proxy [`0xFFC95faa3d63Cde504a05B567C600B78C0b41892`](https://sepolia.arbiscan.io/token/0xFFC95faa3d63Cde504a05B567C600B78C0b41892)
- **Arbitrum One (`42161`):** `https://arb1.arbitrum.io/rpc` — Official Paxos `USDG` Proxy [`0x004B506865409877C9fA29bfb1ebA929984B9bbC`](https://arbiscan.io/token/0x004B506865409877C9fA29bfb1ebA929984B9bbC) & LayerZero OFT `0xC3274Ec3f772D8534575EaAd5231cf250a48b6b6`
- **Robinhood Chain Testnet (`46630`):** `https://rpc.testnet.chain.robinhood.com` / Explorer `https://explorer.testnet.chain.robinhood.com`

## Smart Contract Security (`contracts/UsdGRailEscrow.sol`)
- Explicit custom errors + CEI pattern + `nonReentrant` mutex
- Duplicate `pixEndToEndHash` prevention (`usedPixRefs`)
- Hard-capped fee ceiling (`MAX_FEE_BPS = 50`, `<= 0.50%`)
- Strict `deadline` refund guarantee (`refundExpired`) and `SafeTransferFailed` bool return checks

## Run Locally & Verify
```bash
npm test      # Unit tests + live Arbitrum Sepolia & Arbitrum One Paxos USDG RPC verification
npm run probe # JSON telemetry snapshot across Arbitrum Sepolia, Arbitrum One, Robinhood Chain
npm start     # Interactive UI studio on http://127.0.0.1:4188
```
