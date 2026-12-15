const fs = require("node:fs");

const config = require("../../config/withdrawal");

const {
  signPayoutBody,
} = require("../../utils/opayPayoutSignature");

const PATHS = Object.freeze({
  banks: "/api/v1/international/banks",

  validateBank:
    "/api/v1/international/payout/bank-account-validate",

  validateWallet:
    "/api/v1/international/payout/opay-wallet-validate",

  createOrder:
    "/api/v1/international/payout/createSingleOrder",

  queryOrder:
    "/api/v1/international/payout/queryorder",

  balance:
    "/api/v1/international/payout/balance",
});

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const buildBankListPayload = () => ({
  countryCode: "NG",
});

const buildBankValidationPayload = ({
  bankCode,
  accountNumber,
}) => {
  if (
    typeof bankCode !== "string" ||
    !/^\d{3,6}$/.test(bankCode)
  ) {
    throw createError("Invalid bank code", 400);
  }

  if (
    typeof accountNumber !== "string" ||
    !/^\d{10}$/.test(accountNumber)
  ) {
    throw createError("Invalid account number", 400);
  }

  return {
    accountBankCode: bankCode,
    accountNo: accountNumber,
  };
};

const buildBankPayoutPayload = (withdrawal) => {
  if (
    withdrawal.provider !== "OPay" ||
    withdrawal.environment !== "sandbox" ||
    withdrawal.status !== "processing"
  ) {
    throw createError(
      "Withdrawal is not eligible for OPay submission",
      409
    );
  }

  if (
    !Number.isSafeInteger(withdrawal.amountKobo) ||
    withdrawal.amountKobo < config.minAmountKobo ||
    withdrawal.amountKobo > config.maxAmountKobo
  ) {
    throw createError("Invalid payout amount", 400);
  }

  if (withdrawal.currency !== "NGN") {
    throw createError("Invalid payout currency", 400);
  }

  if (
    typeof withdrawal.reference !== "string" ||
    !withdrawal.reference.trim()
  ) {
    throw createError("Invalid payout reference", 400);
  }

  const beneficiary = withdrawal.beneficiary;

  const bank = buildBankValidationPayload({
    bankCode: beneficiary.bankCode,
    accountNumber: beneficiary.accountNumber,
  });

  if (
    typeof beneficiary.accountName !== "string" ||
    !beneficiary.accountName.trim()
  ) {
    throw createError("Missing beneficiary name", 400);
  }

  if (
    !config.callbackUrl ||
    new URL(config.callbackUrl).protocol !== "https:"
  ) {
    throw createError("Invalid payout callback URL", 500);
  }

  return {
    country: "NG",

    merchantOrderNo: withdrawal.reference,

    metaData: {
      accountNo: bank.accountNo,
      accountName: beneficiary.accountName,
      accountBankCode: bank.accountBankCode,
    },

    amount: withdrawal.amountKobo,

    currency: "NGN",

    payoutType: "BankTransfer",

    notifyUrl: config.callbackUrl,

    language: "en",

    remark: "Movie Rental wallet withdrawal",
  };
};

const buildQueryPayload = (reference) => {
  if (
    typeof reference !== "string" ||
    !reference.trim() ||
    reference.length > 150
  ) {
    throw createError("Invalid payout reference", 400);
  }

  return {
    country: "NG",
    reference,
  };
};

const buildBalancePayload = () => ({
  country: "NG",
  currency: "NGN",
  type: "CASH_ACCOUNT",
});

const request = async (
  path,
  payload,
  { readOnly = false } = {}
) => {
  if (config.environment !== "sandbox") {
    throw createError(
      "Only sandbox payouts are supported",
      503
    );
  }

  if (!config.enabled && !readOnly) {
    throw createError("OPay payout is disabled", 503);
  }

  if (!Object.values(PATHS).includes(path)) {
    throw createError("Unsupported payout endpoint", 500);
  }

  if (readOnly && path === PATHS.createOrder) {
    throw createError(
      "Payout creation cannot use read-only mode",
      403
    );
  }

  if (!config.merchantId || !config.privateKeyPath) {
    throw createError(
      "Missing OPay payout credentials",
      503
    );
  }

  const privateKey = fs.readFileSync(
    config.privateKeyPath,
    "utf8"
  );

  // Serialize once. Sign and send the same string.
  const body = JSON.stringify(payload);

  const signature = signPayoutBody(body, privateKey);

  let response;

  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method: "POST",

      headers: {
        Authorization: `Bearer ${signature}`,
        MerchantId: config.merchantId,
        "Content-Type": "application/json; charset=UTF-8",
        Accept: "application/json",
      },

      body,

      redirect: "error",

      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch {
    throw createError(
      "OPay payout request outcome is unknown",
      502
    );
  }

  if (!response.ok) {
    throw createError(
      `OPay returned HTTP ${response.status}`,
      502
    );
  }

  let result;

  try {
    result = await response.json();
  } catch {
    throw createError(
      "Invalid OPay payout response",
      502
    );
  }

  if (
    !result ||
    typeof result !== "object" ||
    Array.isArray(result)
  ) {
    throw createError(
      "Unexpected OPay payout response",
      502
    );
  }

  // Do not infer payment success from HTTP 200.
  return result;
};

const getSupportedBanks = () =>
  request(
    PATHS.banks,
    buildBankListPayload(),
    { readOnly: true }
  );

const validateBankAccount = (options) =>
  request(
    PATHS.validateBank,
    buildBankValidationPayload(options),
    { readOnly: true }
  );

const validateOpayWallet = (phone) => {
  if (
    typeof phone !== "string" ||
    !/^\+234\d{10}$/.test(phone)
  ) {
    throw createError("Invalid Nigerian phone number", 400);
  }

  return request(
    PATHS.validateWallet,
    { phone },
    { readOnly: true }
  );
};

const createBankPayout = (withdrawal) =>
  request(
    PATHS.createOrder,
    buildBankPayoutPayload(withdrawal)
  );

const queryPayout = (reference) =>
  request(
    PATHS.queryOrder,
    buildQueryPayload(reference),
    { readOnly: true }
  );

const getMerchantBalance = () =>
  request(
    PATHS.balance,
    buildBalancePayload(),
    { readOnly: true }
  );

module.exports = {
  PATHS,
  buildBankListPayload,
  buildBankValidationPayload,
  buildBankPayoutPayload,
  buildQueryPayload,
  buildBalancePayload,
  getSupportedBanks,
  validateBankAccount,
  validateOpayWallet,
  createBankPayout,
  queryPayout,
  getMerchantBalance,
};