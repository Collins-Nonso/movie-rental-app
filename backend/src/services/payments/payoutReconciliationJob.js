const {
  reconcilePendingWithdrawals,
} = require("./payoutOrchestrationService");

const config = require("../../config/withdrawal");

const startPayoutReconciliationJob = () => {
  if (
    config.environment !== "sandbox" ||
    !config.merchantId ||
    !config.privateKeyPath
  ) {
    return null;
  }

  let running = false;

  const run = async () => {
    if (running) return;

    running = true;

    try {
      const result =
        await reconcilePendingWithdrawals();

      if (result.checked || result.errors) {
        console.log(
          `Payout reconciliation: ` +
          `${result.checked} checked, ` +
          `${result.errors} errors`
        );
      }
    } catch {
      console.error("Payout reconciliation failed");
    } finally {
      running = false;
    }
  };

  const timer = setInterval(run, 120000);

  timer.unref();

  console.log("Payout reconciliation job started");

  return timer;
};

module.exports = {
  startPayoutReconciliationJob,
};