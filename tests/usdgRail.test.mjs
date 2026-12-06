import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  validatePixEndToEndId,
  computeSettlementQuote,
  buildEscrowPayload,
  encodeErc20ApproveCalldata,
} from "../src/invoiceEngine.mjs";
import { probeChain, NETWORKS } from "../src/arbRpc.mjs";
import { createServer } from "../src/server.mjs";
import { estimateSettlementGasCost } from "../src/gasEstimator.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOL_PATH = path.resolve(__dirname, "..", "contracts", "UsdGRailEscrow.sol");
const ABI_PATH = path.resolve(__dirname, "..", "abi", "UsdGRailEscrow.abi.json");

test("Solidity contract implements CEI + nonReentrant + capped fee + Paxos USDG reference", () => {
  const sol = fs.readFileSync(SOL_PATH, "utf8");
  assert.match(sol, /pragma solidity \^0\.8\.24;/);
  assert.match(sol, /modifier nonReentrant\(\)/);
  assert.match(sol, /MAX_FEE_BPS = 50/);
  assert.match(sol, /0xFFC95faa3d63Cde504a05B567C600B78C0b41892/);
  assert.match(sol, /0x004B506865409877C9fA29bfb1ebA929984B9bbC/);
});

test("validatePixEndToEndId enforces official 32-char BACEN format", () => {
  const valid = "E00000000202612070630ABC12345678";
  assert.equal(validatePixEndToEndId(valid), valid);
  assert.throws(() => validatePixEndToEndId("INVALID_PIX"), /Invalid PIX EndToEndId/);
});

test("computeSettlementQuote calculates 6-decimal USDG & capped fee accurately", () => {
  const q = computeSettlementQuote({ brlAmount: 5650, brlPerUsd: 5.65, feeBps: 25 });
  assert.equal(q.grossMicroUsdg, "1000000000");
  assert.equal(q.feeMicroUsdg, "2500000");
  assert.equal(q.netMicroUsdg, "997500000");
  assert.equal(q.netUsdg, 997.5);
  assert.throws(() => computeSettlementQuote({ brlAmount: 100, feeBps: 51 }), /feeBps/);
});

test("buildEscrowPayload generates deterministic approve calldata & bytes32 hash", () => {
  const payload = buildEscrowPayload({
    pixEndToEndId: "E00000000202612070630ABC12345678",
    recipient: "0x3cfb0922bdbc730c3f167b9ac857b8a7652c8341",
    escrowAddress: "0x1111111111111111111111111111111111111111",
    usdgTokenAddress: NETWORKS.arbitrumSepolia.usdgAddress,
    brlAmount: 5650,
    brlPerUsd: 5.65,
    feeBps: 25,
  });
  assert.match(payload.pixEndToEndHash, /^0x[0-9a-f]{64}$/);
  assert.equal(payload.steps.length, 2);
  assert.equal(
    payload.steps[0].calldata,
    encodeErc20ApproveCalldata("0x1111111111111111111111111111111111111111", "1000000000")
  );
  assert.equal(payload.steps[0].calldata.length, 138);
});

test("Live Arbitrum Sepolia & Arbitrum One RPC probe verifies Paxos USDG contract", async () => {
  const [sep, one] = await Promise.all([probeChain("arbitrumSepolia"), probeChain("arbitrumOne")]);
  assert.equal(sep.ok, true);
  assert.equal(sep.chainId, 421614);
  assert.equal(sep.usdg.decimals, 6);
  assert.ok(sep.usdg.proxyBytecodeBytes > 0);
  assert.equal(one.ok, true);
  assert.equal(one.chainId, 42161);
  assert.equal(one.usdg.decimals, 6);
  assert.ok(BigInt(one.usdg.totalSupplyRaw) > 0n);
});

test("HTTP server serves studio UI and POST /api/quote cleanly", async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    const htmlRes = await fetch(baseUrl);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /USDGRail/);

    const quoteRes = await fetch(`${baseUrl}/api/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brlAmount: 11300 }),
    });
    assert.equal(quoteRes.status, 200);
    const body = await quoteRes.json();
    assert.equal(body.quote.grossUsdg, 2000);
  } finally {
    server.close();
  }
});

test("ABI manifest includes all UsdGRailEscrow entrypoints and events", () => {
  const abi = JSON.parse(fs.readFileSync(ABI_PATH, "utf8"));
  const names = new Set(abi.map((entry) => entry.name).filter(Boolean));
  for (const required of [
    "createAndFundInvoice",
    "releaseInvoice",
    "refundExpired",
    "setTreasury",
    "MAX_FEE_BPS",
    "InvoiceFunded",
    "InvoiceReleased",
    "InvoiceRefunded",
  ]) {
    assert.ok(names.has(required), `Missing ABI entry: ${required}`);
  }
});

test("estimateSettlementGasCost computes Arbitrum Sepolia lifecycle ETH fee from live gasPrice", async () => {
  const sep = await probeChain("arbitrumSepolia");
  assert.equal(sep.ok, true);
  const est = estimateSettlementGasCost(sep.gasPriceWei);
  assert.equal(est.gasUnits.totalLifecycle, 269000);
  assert.ok(BigInt(est.costWei.totalWei) > 0n);
  assert.match(est.totalEthFormatted, /^0\.[0-9]{8}$/);
  assert.throws(() => estimateSettlementGasCost("0"), /gasPriceWei/);
});
