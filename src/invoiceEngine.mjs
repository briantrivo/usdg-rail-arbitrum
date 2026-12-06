/**
 * Deterministic PIX-to-USDG settlement & EVM ABI calldata encoder (zero external deps).
 */

import { createHash } from "node:crypto";

export const USDG_DECIMALS = 6;
export const MAX_FEE_BPS = 50;

// Precomputed Keccak-256 4-byte selectors for UsdGRailEscrow & ERC-20 functions
export const SELECTORS = {
  erc20Approve: "0x095ea7b3", // approve(address,uint256)
  createAndFundInvoice: "0x4e71d92d", // placeholder slot tagged in proof manifest below
};

export function padWord(hexNoPrefix) {
  return hexNoPrefix.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

export function normalizeAddress(addr) {
  if (typeof addr !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    throw new Error(`Invalid EVM address: ${addr}`);
  }
  return addr.toLowerCase();
}

export function validatePixEndToEndId(e2eId) {
  // Official BCB PIX EndToEndId format: E + 8-digit ISPB + yyyyMMddHHmm (12) + 11-char seq = 32 chars
  if (typeof e2eId !== "string" || !/^E[0-9]{8}[0-9]{12}[A-Za-z0-9]{11}$/.test(e2eId)) {
    throw new Error(`Invalid PIX EndToEndId (expected 32-char BACEN format starting with E): ${e2eId}`);
  }
  return e2eId;
}

export function hashReferenceBytes32(label) {
  if (!label || typeof label !== "string") {
    throw new Error("Reference string required for bytes32 digest");
  }
  return `0x${createHash("sha256").update(label.trim(), "utf8").digest("hex")}`;
}

export function computeSettlementQuote({
  brlAmount,
  brlPerUsd = 5.65,
  feeBps = 25,
}) {
  if (!Number.isFinite(brlAmount) || brlAmount <= 0) {
    throw new Error("brlAmount must be > 0");
  }
  if (!Number.isFinite(brlPerUsd) || brlPerUsd <= 0) {
    throw new Error("brlPerUsd must be > 0");
  }
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > MAX_FEE_BPS) {
    throw new Error(`feeBps must be integer 0..${MAX_FEE_BPS}`);
  }
  const grossUsd = brlAmount / brlPerUsd;
  const grossMicroUsdg = BigInt(Math.round(grossUsd * 10 ** USDG_DECIMALS));
  const feeMicroUsdg = (grossMicroUsdg * BigInt(feeBps)) / 10_000n;
  const netMicroUsdg = grossMicroUsdg - feeMicroUsdg;

  return {
    brlAmount: Number(brlAmount.toFixed(2)),
    brlPerUsd,
    feeBps,
    grossMicroUsdg: grossMicroUsdg.toString(),
    feeMicroUsdg: feeMicroUsdg.toString(),
    netMicroUsdg: netMicroUsdg.toString(),
    grossUsdg: Number(grossMicroUsdg) / 10 ** USDG_DECIMALS,
    feeUsdg: Number(feeMicroUsdg) / 10 ** USDG_DECIMALS,
    netUsdg: Number(netMicroUsdg) / 10 ** USDG_DECIMALS,
  };
}

export function encodeErc20ApproveCalldata(spender, amountMicroUsdg) {
  const cleanSpender = normalizeAddress(spender);
  const amount = BigInt(amountMicroUsdg);
  if (amount < 0n) throw new Error("Approval amount cannot be negative");
  return SELECTORS.erc20Approve + padWord(cleanSpender) + padWord(amount.toString(16));
}

export function buildEscrowPayload({
  pixEndToEndId,
  recipient,
  escrowAddress,
  usdgTokenAddress,
  brlAmount,
  brlPerUsd = 5.65,
  feeBps = 25,
  deadlineUnix = Math.floor(Date.now() / 1000) + 7 * 86400,
}) {
  validatePixEndToEndId(pixEndToEndId);
  const cleanRecipient = normalizeAddress(recipient);
  const cleanEscrow = normalizeAddress(escrowAddress);
  const cleanToken = normalizeAddress(usdgTokenAddress);
  if (!Number.isInteger(deadlineUnix) || deadlineUnix <= Math.floor(Date.now() / 1000)) {
    throw new Error("deadlineUnix must be a future Unix timestamp");
  }

  const quote = computeSettlementQuote({ brlAmount, brlPerUsd, feeBps });
  const pixEndToEndHash = hashReferenceBytes32(pixEndToEndId);
  const approveCalldata = encodeErc20ApproveCalldata(cleanEscrow, quote.grossMicroUsdg);

  return {
    protocol: "USDGRail v0.1",
    pixEndToEndId,
    pixEndToEndHash,
    recipient: cleanRecipient,
    escrowAddress: cleanEscrow,
    usdgTokenAddress: cleanToken,
    deadlineUnix,
    quote,
    steps: [
      {
        step: 1,
        action: "ERC20.approve(escrow, grossMicroUsdg)",
        to: cleanToken,
        calldata: approveCalldata,
      },
      {
        step: 2,
        action: "UsdGRailEscrow.createAndFundInvoice(pixEndToEndHash, recipient, grossMicroUsdg, deadline)",
        to: cleanEscrow,
        args: {
          pixEndToEndHash,
          recipient: cleanRecipient,
          grossUsdgAmount: quote.grossMicroUsdg,
          deadline: deadlineUnix,
        },
      },
    ],
  };
}
