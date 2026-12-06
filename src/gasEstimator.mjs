/**
 * Deterministic Arbitrum gas cost estimator for USDGRail escrow settlement lifecycle.
 */

export const ESTIMATED_GAS_UNITS = {
  erc20Approve: 46_000n,
  createAndFundInvoice: 145_000n,
  releaseInvoice: 78_000n,
};

export function estimateSettlementGasCost(gasPriceWeiStr) {
  const gasPriceWei = BigInt(gasPriceWeiStr);
  if (gasPriceWei <= 0n) {
    throw new Error("gasPriceWei must be > 0");
  }
  const approveWei = ESTIMATED_GAS_UNITS.erc20Approve * gasPriceWei;
  const fundWei = ESTIMATED_GAS_UNITS.createAndFundInvoice * gasPriceWei;
  const releaseWei = ESTIMATED_GAS_UNITS.releaseInvoice * gasPriceWei;
  const totalWei = approveWei + fundWei + releaseWei;

  return {
    gasPriceWei: gasPriceWei.toString(),
    gasUnits: {
      erc20Approve: Number(ESTIMATED_GAS_UNITS.erc20Approve),
      createAndFundInvoice: Number(ESTIMATED_GAS_UNITS.createAndFundInvoice),
      releaseInvoice: Number(ESTIMATED_GAS_UNITS.releaseInvoice),
      totalLifecycle: Number(
        ESTIMATED_GAS_UNITS.erc20Approve +
          ESTIMATED_GAS_UNITS.createAndFundInvoice +
          ESTIMATED_GAS_UNITS.releaseInvoice
      ),
    },
    costWei: {
      approveWei: approveWei.toString(),
      fundWei: fundWei.toString(),
      releaseWei: releaseWei.toString(),
      totalWei: totalWei.toString(),
    },
    totalEthFormatted: (Number(totalWei) / 1e18).toFixed(8),
  };
}
