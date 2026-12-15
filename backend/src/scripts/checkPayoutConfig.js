require("dotenv").config();

const fs = require("node:fs");
const config = require("../config/withdrawal");

const keyPath = process.env.OPAY_PAYOUT_PRIVATE_KEY_PATH;

console.table({
  environment: config.environment,

  payoutEnabled: config.enabled,

  envMerchantIdPresent:
    Boolean(process.env.OPAY_PAYOUT_MERCHANT_ID),

  envPrivateKeyPathPresent:
    Boolean(keyPath),

  envPrivateKeyFileExists:
    Boolean(keyPath && fs.existsSync(keyPath)),

  configMerchantIdPresent:
    Boolean(config.merchantId),

  configPrivateKeyPathPresent:
    Boolean(config.privateKeyPath),

  configPrivateKeyFileExists:
    Boolean(
      config.privateKeyPath &&
      fs.existsSync(config.privateKeyPath)
    ),

  amountUnitConfirmed:
    config.amountUnitConfirmed,

  zeroFeeConfirmed:
    config.zeroFeeConfirmed,
});