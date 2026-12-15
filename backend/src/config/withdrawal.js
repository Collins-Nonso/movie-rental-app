const readAmount = (name, fallback) => {
  const value = Number(process.env[name] || fallback);

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid configuration: ${name}`);
  }

  return value;
};

const config = {
  enabled: process.env.OPAY_PAYOUT_ENABLED === "true",

  environment: process.env.PAYMENT_ENV || "sandbox",

  privateKeyPath: (process.env.OPAY_PAYOUT_PRIVATE_KEY_PATH || "").trim(),

  callbackUrl: (process.env.OPAY_PAYOUT_CALLBACK_URL || "").trim(),

  minAmountKobo: readAmount("PAYMENT_MIN_WITHDRAWAL_KOBO", 10000),

  maxAmountKobo: readAmount("PAYMENT_MAX_WITHDRAWAL_KOBO", 10000000),

  merchantId: (process.env.OPAY_PAYOUT_MERCHANT_ID || "").trim(),

  baseUrl: "https://testapi.opaycheckout.com",

  timeoutMs: 30000,

  amountUnitConfirmed: process.env.OPAY_PAYOUT_AMOUNT_UNIT_CONFIRMED === "true",

  zeroFeeConfirmed: process.env.OPAY_PAYOUT_ZERO_FEE_CONFIRMED === "true",

  finalFailureStatuses: (process.env.OPAY_PAYOUT_FINAL_FAILURE_STATUSES || "")
    .split(",")
    .map((status) => status.trim())
    .filter(Boolean),
};

if (config.minAmountKobo > config.maxAmountKobo) {
  throw new Error("Invalid withdrawal limits");
}


if (config.enabled) {
  if (config.environment !== "sandbox") {
    throw new Error("Only sandbox payouts are currently supported");
  }

  if (!config.merchantId) {
    throw new Error("Missing OPay payout merchant ID");
  }

  if (!config.privateKeyPath || !config.callbackUrl) {
    throw new Error("Missing payout configuration");
  }

  if (new URL(config.callbackUrl).protocol !== "https:") {
    throw new Error("Payout callback requires HTTPS");
  }

  if (!config.amountUnitConfirmed) {
    throw new Error("Payout amount unit is not confirmed");
  }

  if (!config.zeroFeeConfirmed) {
    throw new Error("Payout fee policy is not confirmed");
  }
}

module.exports = config;