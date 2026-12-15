const crypto = require("node:crypto");

const config = require("../../config/payment");

const createError = (message, statusCode = 502) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const generateSignature = (payload, secretKey) => {
  return crypto
    .createHmac("sha512", secretKey)
    .update(payload, "utf8")
    .digest("hex");
};

const request = async (
  path,
  payload,
  authentication = "public"
) => {
  if (!config.opay.enabled) {
    throw createError("OPay is not enabled", 503);
  }

  const body = JSON.stringify(payload);

  const authorization =
    authentication === "signature"
      ? generateSignature(body, config.opay.secretKey)
      : config.opay.publicKey;

  let response;

  try {
    response = await fetch(
      `${config.opay.baseUrl.replace(/\/+$/, "")}${path}`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${authorization}`,
          MerchantId: config.opay.merchantId,
          "Content-Type": "application/json",
          Accept: "application/json",
        },

        body,

        redirect: "error",

        signal: AbortSignal.timeout(
          config.timeoutMs
        ),
      }
    );
  } catch {
    throw createError(
      "OPay request outcome could not be confirmed",
      502
    );
  }

  let result;

  try {
    result = await response.json();
  } catch {
    throw createError(
      "Invalid response from OPay",
      502
    );
  }

  if (!response.ok || result.code !== "00000") {
    const error = createError(
      "OPay did not confirm the request",
      502
    );

    error.providerCode = String(
      result.code || response.status
    );

    throw error;
  }

  if (!result.data) {
    throw createError(
      "Incomplete OPay response",
      502
    );
  }

  return result.data;
};

const buildCashierPayload = ({
  reference,
  amountKobo,
  user,
}) => {
  return {
    country: "NG",

    reference,

    amount: {
      total: amountKobo,
      currency: "NGN",
    },

    returnUrl: config.opay.returnUrl,

    callbackUrl: config.opay.callbackUrl,

    cancelUrl: config.opay.cancelUrl,

    expireAt: 30,

    userInfo: {
      userId: user._id.toString(),

      userEmail: user.email,

      userName: `${user.firstName} ${user.lastName}`,

      ...(user.phone
        ? { userMobile: user.phone }
        : {}),
    },

    product: {
      name: "Movie Rental Wallet Funding",
      description: "Customer wallet deposit",
    },
  };
};

const initializeDeposit = async (options) => {
  const payload = buildCashierPayload(options);

  const data = await request(
    "/api/v1/international/cashier/create",
    payload,
    "public"
  );

  if (
    data.reference !== options.reference ||
    data.amount?.total !== options.amountKobo ||
    data.amount?.currency !== "NGN" ||
    typeof data.orderNo !== "string" ||
    !data.orderNo ||
    typeof data.cashierUrl !== "string"
  ) {
    throw createError(
      "OPay payment response mismatch",
      502
    );
  }

  const checkoutUrl = new URL(data.cashierUrl);

  const allowedHosts = [
    "sandboxcashier.opaycheckout.com",
    "cashier.opaycheckout.com",
  ];

  if (
    checkoutUrl.protocol !== "https:" ||
    !allowedHosts.includes(checkoutUrl.hostname) ||
    checkoutUrl.username ||
    checkoutUrl.password
  ) {
    throw createError(
      "Invalid OPay checkout URL",
      502
    );
  }

  return {
    reference: data.reference,
    providerReference: data.orderNo,
    checkoutUrl: data.cashierUrl,
    providerStatus: data.status,
  };
};

const queryPaymentStatus = async (reference) => {
  const data = await request(
    "/api/v1/international/cashier/status",
    {
      country: "NG",
      reference,
    },
    "signature"
  );

  if (
    data.reference !== reference ||
    typeof data.orderNo !== "string" ||
    !data.orderNo ||
    !Number.isSafeInteger(data.amount?.total) ||
    data.amount.total <= 0 ||
    data.amount?.currency !== "NGN" ||
    !["INITIAL", "PENDING", "SUCCESS", "FAIL", "CLOSE"]
      .includes(data.status)
  ) {
    throw createError(
      "Invalid OPay verification response",
      502
    );
  }

  return {
    reference: data.reference,
    providerReference: data.orderNo,
    amountKobo: data.amount.total,
    currency: data.amount.currency,
    providerStatus: data.status,
    isVoided: data.isVoided === true,
  };
};

module.exports = {
  initializeDeposit,
  generateSignature,
  buildCashierPayload,
  queryPaymentStatus,
};