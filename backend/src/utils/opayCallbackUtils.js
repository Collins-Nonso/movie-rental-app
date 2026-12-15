const crypto = require("node:crypto");

const buildCallbackSignatureContent = (payload) => {
  const fields = [
    "amount",
    "currency",
    "reference",
    "status",
    "timestamp",
    "transactionId",
  ];

  for (const field of fields) {
    if (
      typeof payload?.[field] !== "string" ||
      !payload[field] ||
      /["\\\r\n]/.test(payload[field])
    ) {
      throw new Error(
        `Invalid callback field: ${field}`
      );
    }
  }

  if (typeof payload.refunded !== "boolean") {
    throw new Error("Invalid refunded field");
  }

  const token = payload.token ?? "";

  if (
    typeof token !== "string" ||
    /["\\\r\n]/.test(token)
  ) {
    throw new Error("Invalid callback token");
  }

  const refunded = payload.refunded ? "t" : "f";

  return (
    `{Amount:"${payload.amount}",` +
    `Currency:"${payload.currency}",` +
    `Reference:"${payload.reference}",` +
    `Refunded:${refunded},` +
    `Status:"${payload.status}",` +
    `Timestamp:"${payload.timestamp}",` +
    `Token:"${token}",` +
    `TransactionID:"${payload.transactionId}"}`
  );
};

const generateCallbackSignature = (
  payload,
  secretKey
) => {
  return crypto
    .createHmac("sha3-512", secretKey)
    .update(
      buildCallbackSignatureContent(payload),
      "utf8"
    )
    .digest("hex");
};

const verifyCallbackSignature = (
  body,
  secretKey
) => {
  try {
    if (
      !secretKey ||
      !body?.payload ||
      typeof body.sha512 !== "string" ||
      !/^[a-fA-F0-9]{128}$/.test(body.sha512)
    ) {
      return false;
    }

    const expected = generateCallbackSignature(
      body.payload,
      secretKey
    );

    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(body.sha512, "hex")
    );
  } catch {
    return false;
  }
};

module.exports = {
  buildCallbackSignatureContent,
  generateCallbackSignature,
  verifyCallbackSignature,
};