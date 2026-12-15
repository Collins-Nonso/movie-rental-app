const config = require("../../config/withdrawal");

const createError = (message, statusCode = 502) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const requireSuccess = (response) => {
  if (
    !response ||
    response.code !== "00000" ||
    !response.data
  ) {
    throw createError("OPay did not confirm the request");
  }

  return response.data;
};

const normalizeBanks = (response) => {
  const data = requireSuccess(response);

  if (!Array.isArray(data)) {
    throw createError("Invalid OPay bank list");
  }

  const banks = new Map();

  for (const bank of data) {
    if (
      typeof bank.bankCode === "string" &&
      /^\d{3,6}$/.test(bank.bankCode) &&
      typeof bank.bankName === "string" &&
      bank.bankName.trim()
    ) {
      banks.set(bank.bankCode, {
        bankCode: bank.bankCode,
        bankName: bank.bankName.trim(),
      });
    }
  }

  return [...banks.values()].sort((a, b) =>
    a.bankName.localeCompare(b.bankName)
  );
};

const normalizeBeneficiary = (
  response,
  { bankCode, accountNumber }
) => {
  const data = requireSuccess(response);

  if (
    data.accountNo !== accountNumber ||
    data.accountBankCode !== bankCode ||
    typeof data.accountName !== "string" ||
    !data.accountName.trim()
  ) {
    throw createError("Beneficiary verification mismatch");
  }

  return {
    bankCode,
    accountNumber,
    accountName: data.accountName.trim(),
  };
};

const normalizePayout = (response, withdrawal) => {
  const data = requireSuccess(response);

  if (
    data.reference !== withdrawal.reference ||
    typeof data.orderNo !== "string" ||
    !data.orderNo.trim() ||
    data.amount?.currency !== "NGN" ||
    data.amount?.unit !== "cent" ||
    !Number.isSafeInteger(data.amount?.centValue) ||
    data.amount.centValue !== withdrawal.amountKobo
  ) {
    throw createError("Payout verification mismatch", 409);
  }

  if (
    withdrawal.providerReference &&
    withdrawal.providerReference !== data.orderNo
  ) {
    throw createError("Payout order number mismatch", 409);
  }

  if (
    data.feeAmount?.currency !== "NGN" ||
    data.feeAmount?.unit !== "cent" ||
    data.feeAmount?.centValue !== 0
  ) {
    throw createError(
      "Unexpected payout fee; reconciliation required",
      409
    );
  }

  if (
    typeof data.orderStatus !== "string" ||
    !data.orderStatus.trim()
  ) {
    throw createError("Missing payout status");
  }

  let status;
  let finalFailure = false;

  if (data.orderStatus === "SUCCESS") {
    status = "successful";
  } else if (
    config.finalFailureStatuses.includes(data.orderStatus)
  ) {
    status = "failed";
    finalFailure = true;
  } else {
    // Unrecognized statuses must not trigger refunds.
    status = "pending";
  }

  return {
    reference: data.reference,
    providerReference: data.orderNo,
    amountKobo: data.amount.centValue,
    currency: data.amount.currency,
    providerStatus: data.orderStatus,
    status,
    finalFailure,
  };
};

module.exports = {
  normalizeBanks,
  normalizeBeneficiary,
  normalizePayout,
};