# Architecture — USDGRail (PIX-to-USDG Institutional Escrow Rail)

## 1. Dual-Chain Settlement Architecture (Arbitrum + Robinhood Chain)

```
  [Brazilian SMB / Buyer]                     [Arbitrum / Robinhood Chain]
    BACEN PIX E2EID ──► sha256() ──► bytes32     Paxos USDG (6 decimals)
                                         │              │
                                         ▼              ▼
  [USDGRail Engine] ──► ERC20.approve() ─► UsdGRailEscrow.createAndFundInvoice()
                                                        │
                         ┌──────────────────────────────┴──────────────────────────────┐
                         ▼                                                             ▼
             [Fulfillment Proof Hash]                                     [Deadline Expired]
           releaseInvoice() -> Net USDG + <=0.50% Fee                 refundExpired() -> 100% Return
```

## 2. Official Verified Endpoints & Contracts
| Network | Chain ID | Role | Verified Address / Endpoint |
| :--- | :---: | :--- | :--- |
| **Arbitrum Sepolia** | `421614` | Testnet settlement + `Paxos USDG` | `0xFFC95faa3d63Cde504a05B567C600B78C0b41892` (`https://sepolia-rollup.arbitrum.io/rpc`) |
| **Arbitrum One** | `42161` | Production `Paxos USDG` + LayerZero OFT | `0x004B506865409877C9fA29bfb1ebA929984B9bbC` (`https://arb1.arbitrum.io/rpc`) |
| **Robinhood Chain Testnet** | `46630` | Partner RWA / equities settlement leg | `https://rpc.testnet.chain.robinhood.com` (`https://explorer.testnet.chain.robinhood.com`) |

## 3. Smart Contract Invariants (`contracts/UsdGRailEscrow.sol`)
- **Strict Checks-Effects-Interactions + `nonReentrant` Lock**: Prevents reentrant drains across arbitrary ERC-20 callbacks.
- **Deterministic Replay Protection (`usedPixRefs`)**: Rejects duplicate BACEN `pixEndToEndHash` submissions.
- **Hard Fee Ceiling (`MAX_FEE_BPS = 50`)**: Treasury fee cannot exceed `0.50%` even under owner calls.
- **Permissionless-on-Expiry Buyer Safety**: `refundExpired(invoiceId)` guarantees `100%` principal + fee return to `payer` once `block.timestamp >= deadline`.

## 4. Alignment with Arbitrum Open House São Paulo Judging Rubric (`$100,000 USDG`)
| Judging Criterion | USDGRail Implementation |
| :--- | :--- |
| **Smart Contract Quality** | Minimal surface area (`Solidity ^0.8.24`), custom errors, CEI, `nonReentrant`, checked bool ERC-20 transfers, ABI + invariant suite. |
| **Product-Market Fit** | Targets São Paulo / LATAM B2B importers & software agencies already issuing BACEN PIX receipts and settling USD suppliers. |
| **Innovation & Creativity** | Cryptographic 1:1 binding (`bytes32 pixEndToEndHash`) between Brazilian central-bank PIX IDs and on-chain Paxos USDG milestone release. |
| **Real Problem Solving** | Replaces T+2 SWIFT wire delays & 2.5–4% FX spreads with `< 1s` Arbitrum L2 finality and `<= 0.50%` transparent fee. |
| **Paxos `USDG` Integration** | Native `6`-decimal `USDG` accounting verified against live Arbitrum Sepolia & Arbitrum One Paxos proxy contracts. |
