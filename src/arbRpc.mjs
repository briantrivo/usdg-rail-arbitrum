/**
 * Live JSON-RPC probe for Arbitrum One, Arbitrum Sepolia, Paxos USDG, and Robinhood Chain Testnet.
 * Zero external dependencies — runs cleanly on Node 20+.
 */

import { pathToFileURL } from "node:url";

export const NETWORKS = {
  arbitrumSepolia: {
    name: "Arbitrum Sepolia",
    chainId: 421614,
    rpcUrl: "https://sepolia-rollup.arbitrum.io/rpc",
    explorer: "https://sepolia.arbiscan.io",
    usdgAddress: "0xFFC95faa3d63Cde504a05B567C600B78C0b41892",
    supplyControl: "0xDDF7d873F5738c2A191624b1ba1Aba7042621E43",
  },
  arbitrumOne: {
    name: "Arbitrum One",
    chainId: 42161,
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    explorer: "https://arbiscan.io",
    usdgAddress: "0x004B506865409877C9fA29bfb1ebA929984B9bbC",
    layerZeroOft: "0xC3274Ec3f772D8534575EaAd5231cf250a48b6b6",
  },
  robinhoodTestnet: {
    name: "Robinhood Chain Testnet",
    chainId: 46630,
    rpcUrl: "https://rpc.testnet.chain.robinhood.com",
    rpcFallbackUrl: "https://rpc.testnet.chain.robinhood.com/rpc",
    explorer: "https://explorer.testnet.chain.robinhood.com",
    faucet: "https://faucet.testnet.chain.robinhood.com",
  },
};

export async function jsonRpc(url, method, params = [], timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "USDGRail/0.1" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    const body = await res.json();
    if (body.error) {
      throw new Error(`RPC error ${body.error.code}: ${body.error.message}`);
    }
    return body.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeChain(netKey) {
  const cfg = NETWORKS[netKey];
  if (!cfg) throw new Error(`Unknown network key: ${netKey}`);

  const candidateUrls = [cfg.rpcUrl, cfg.rpcFallbackUrl].filter(Boolean);
  let lastError = null;
  for (const rpcUrl of candidateUrls) {
    try {
      const [chainHex, blockHex, gasHex] = await Promise.all([
        jsonRpc(rpcUrl, "eth_chainId"),
        jsonRpc(rpcUrl, "eth_blockNumber"),
        jsonRpc(rpcUrl, "eth_gasPrice"),
      ]);
      const out = {
        key: netKey,
        name: cfg.name,
        rpcUrl,
        ok: true,
        chainId: Number.parseInt(chainHex, 16),
        blockNumber: Number.parseInt(blockHex, 16),
        gasPriceWei: BigInt(gasHex).toString(),
        checkedAt: new Date().toISOString(),
      };

      if (cfg.usdgAddress) {
        const [codeHex, decHex, supHex] = await Promise.all([
          jsonRpc(rpcUrl, "eth_getCode", [cfg.usdgAddress, "latest"]),
          jsonRpc(rpcUrl, "eth_call", [{ to: cfg.usdgAddress, data: "0x313ce567" }, "latest"]),
          jsonRpc(rpcUrl, "eth_call", [{ to: cfg.usdgAddress, data: "0x18160ddd" }, "latest"]),
        ]);
        const decimals = Number.parseInt(decHex, 16);
        const totalSupplyRaw = BigInt(supHex);
        const scale = 10n ** BigInt(decimals);
        out.usdg = {
          address: cfg.usdgAddress,
          proxyBytecodeBytes: Math.max(0, (codeHex.length - 2) / 2),
          decimals,
          totalSupplyRaw: totalSupplyRaw.toString(),
          totalSupplyFormatted: `${(totalSupplyRaw / scale).toLocaleString("en-US")}.${(
            totalSupplyRaw % scale
          )
            .toString()
            .padStart(decimals, "0")
            .slice(0, 2)} USDG`,
        };
      }
      return out;
    } catch (err) {
      lastError = err;
    }
  }
  return {
    key: netKey,
    name: cfg.name,
    ok: false,
    expectedChainId: cfg.chainId,
    error: lastError ? String(lastError.message || lastError) : "RPC unavailable",
    checkedAt: new Date().toISOString(),
  };
}

export async function probeAllNetworks() {
  const [arbitrumSepolia, arbitrumOne, robinhood] = await Promise.all([
    probeChain("arbitrumSepolia"),
    probeChain("arbitrumOne"),
    probeChain("robinhoodTestnet"),
  ]);
  return { arbitrumSepolia, arbitrumOne, robinhood };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  probeAllNetworks()
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.arbitrumSepolia.ok || !res.arbitrumOne.ok) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
