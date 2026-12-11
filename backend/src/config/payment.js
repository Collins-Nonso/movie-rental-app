const environment =
  process.env.PAYMENT_ENV || "sandbox";

if (!["sandbox", "production"].includes(environment)) {
  throw new Error("Invalid PAYMENT_ENV");
}

const readInteger = (name, fallback) => {
  const value = Number(process.env[name] || fallback);

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid configuration: ${name}`);
  }

  return value;
};

const config = {
  environment,

  timeoutMs: readInteger(
    "PAYMENT_REQUEST_TIMEOUT_MS",
    30000
  ),

  minDepositKobo: readInteger(
    "PAYMENT_MIN_DEPOSIT_KOBO",
    10000
  ),

  maxDepositKobo: readInteger(
    "PAYMENT_MAX_DEPOSIT_KOBO",
    10000000
  ),

  opay: {
    enabled: process.env.OPAY_ENABLED === "true",

    baseUrl:
      environment === "production"
        ? process.env.OPAY_PRODUCTION_BASE_URL ||
          "https://liveapi.opaycheckout.com"
        : process.env.OPAY_SANDBOX_BASE_URL ||
          "https://testapi.opaycheckout.com",

    merchantId: process.env.OPAY_MERCHANT_ID,

    publicKey: process.env.OPAY_PUBLIC_KEY,

    secretKey: process.env.OPAY_SECRET_KEY,

    returnUrl: process.env.OPAY_RETURN_URL,

    cancelUrl: process.env.OPAY_CANCEL_URL,

    callbackUrl: process.env.OPAY_CALLBACK_URL,
  },
};

if (config.minDepositKobo > config.maxDepositKobo) {
  throw new Error("Invalid deposit limits");
}

if (config.opay.enabled) {
  for (const field of [
    "merchantId",
    "publicKey",
    "secretKey",
    "returnUrl",
    "cancelUrl",
    "callbackUrl",
  ]) {
    if (!config.opay[field]?.trim()) {
      throw new Error(`Missing OPay configuration: ${field}`);
    }
  }

  for (const field of [
    "baseUrl",
    "returnUrl",
    "cancelUrl",
    "callbackUrl",
  ]) {
    const url = new URL(config.opay[field]);

    if (url.protocol !== "https:") {
      throw new Error(`HTTPS required for OPay ${field}`);
    }
  }

  const expectedHost =
    environment === "production"
      ? "liveapi.opaycheckout.com"
      : "testapi.opaycheckout.com";

  if (new URL(config.opay.baseUrl).hostname !== expectedHost) {
    throw new Error("Unexpected OPay API hostname");
  }
}

module.exports = config;