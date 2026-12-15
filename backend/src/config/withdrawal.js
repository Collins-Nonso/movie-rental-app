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

  privateKeyPath: process.env.OPAY_PAYOUT_PRIVATE_KEY_PATH,

  callbackUrl: process.env.OPAY_PAYOUT_CALLBACK_URL,

  minAmountKobo: readAmount("PAYMENT_MIN_WITHDRAWAL_KOBO", 10000),

  maxAmountKobo: readAmount("PAYMENT_MAX_WITHDRAWAL_KOBO", 10000000),

  merchantId: process.env.OPAY_PAYOUT_MERCHANT_ID,

  baseUrl: "https://testapi.opaycheckout.com",

  timeoutMs: 30000,
};

if (config.minAmountKobo > config.maxAmountKobo) {
  throw new Error("Invalid withdrawal limits");
}

if (config.enabled) {
  if (config.environment !== "sandbox") {
    throw new Error(
      "Only sandbox payouts are currently supported"
    );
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
}

module.exports = config;