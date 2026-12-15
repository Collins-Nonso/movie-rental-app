const Withdrawal = require("../../models/Withdrawal");

const config = require("../../config/withdrawal");

const provider = require("./opayPayoutProvider");

const {
  normalizeBanks,
  normalizeBeneficiary,
  normalizePayout,
} = require("./opayPayoutResponse");

const {
  reserveWithdrawal,
  claimWithdrawal,
  markWithdrawalUnknown,
} = require("./withdrawalService");

const {
  applyVerifiedPayout,
} = require("./payoutSettlementService");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const getBanks = async () => {
  const response = await provider.getSupportedBanks();

  return normalizeBanks(response);
};

const verifyBankAccount = async (options) => {
  const response =
    await provider.validateBankAccount(options);

  return normalizeBeneficiary(response, options);
};

const verifyWithdrawal = async (userId, reference) => {
  const withdrawal = await Withdrawal.findOne({
    user: userId,
    reference,
    provider: "OPay",
    environment: config.environment,
  });

  if (!withdrawal) {
    throw createError("Withdrawal not found", 404);
  }

  if (
    ["successful", "reversed"].includes(withdrawal.status)
  ) {
    return {
      withdrawal,
      replayed: true,
    };
  }

  if (withdrawal.status === "reserved") {
    return {
      withdrawal,
      replayed: true,
    };
  }

  const response = await provider.queryPayout(reference);

  const verified = normalizePayout(
    response,
    withdrawal
  );

  return applyVerifiedPayout({
    reference,
    verified,
  });
};

const initiateWithdrawal = async ({
  userId,
  amountKobo,
  bankCode,
  accountNumber,
  idempotencyKey,
}) => {
  if (
    !config.enabled ||
    config.environment !== "sandbox" ||
    !config.amountUnitConfirmed ||
    !config.zeroFeeConfirmed
  ) {
    throw createError("OPay withdrawals are disabled", 503);
  }

  const existing = await Withdrawal.findOne({
    user: userId,
    idempotencyKey,
  }).select(
    "+beneficiary.accountNumber " +
    "+beneficiary.accountName"
  );

  if (existing) {
    if (
      existing.amountKobo !== amountKobo ||
      existing.beneficiary.bankCode !== bankCode ||
      existing.beneficiary.accountNumber !== accountNumber ||
      existing.environment !== config.environment ||
      existing.provider !== "OPay"
    ) {
      throw createError("Idempotency key conflict", 409);
    }

    return {
      withdrawal: existing,
      replayed: true,
    };
  }

  // Never trust an account name supplied by the client.
  const beneficiary = await verifyBankAccount({
    bankCode,
    accountNumber,
  });

  const reservation = await reserveWithdrawal({
    userId,
    amountKobo,
    idempotencyKey,
    beneficiary,
  });

  if (reservation.replayed) {
    return reservation;
  }

  const reference = reservation.withdrawal.reference;

  const claimed = await claimWithdrawal(reference);

  if (!claimed) {
    const current = await Withdrawal.findOne({
      user: userId,
      reference,
    });

    return {
      withdrawal: current,
      replayed: true,
    };
  }

  try {
    // Submission response alone cannot settle a payout.
    await provider.createBankPayout(claimed);
  } catch {
    await markWithdrawalUnknown(reference);
  }

  try {
    const result = await verifyWithdrawal(
      userId,
      reference
    );

    return {
      withdrawal: result.withdrawal,
      replayed: false,
    };
  } catch {
    await markWithdrawalUnknown(reference);

    const current = await Withdrawal.findOne({
      user: userId,
      reference,
    });

    return {
      withdrawal: current,
      replayed: false,
    };
  }
};

const getWithdrawals = async (
  userId,
  { page = 1, limit = 20, status }
) => {
  const filter = {
    user: userId,
    provider: "OPay",
    environment: config.environment,
  };

  if (status) {
    filter.status = status;
  }

  const [withdrawals, total] = await Promise.all([
    Withdrawal.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),

    Withdrawal.countDocuments(filter),
  ]);

  return {
    withdrawals,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
    },
  };
};

const getWithdrawal = async (userId, reference) => {
  const withdrawal = await Withdrawal.findOne({
    user: userId,
    reference,
    provider: "OPay",
    environment: config.environment,
  });

  if (!withdrawal) {
    throw createError("Withdrawal not found", 404);
  }

  return withdrawal;
};

const reconcilePendingWithdrawals = async () => {
  if (config.environment !== "sandbox") {
    return { checked: 0, errors: 0 };
  }

  const withdrawals = await Withdrawal.find({
    provider: "OPay",
    environment: config.environment,

    status: {
      $in: ["processing", "pending", "unknown"],
    },

    updatedAt: {
      $lte: new Date(Date.now() - 60000),
    },
  })
    .sort({ updatedAt: 1 })
    .limit(20)
    .select("user reference");

  let checked = 0;
  let errors = 0;

  for (const withdrawal of withdrawals) {
    try {
      await verifyWithdrawal(
        withdrawal.user,
        withdrawal.reference
      );

      checked++;
    } catch {
      errors++;
    }
  }

  return { checked, errors };
};

module.exports = {
  getBanks,
  verifyBankAccount,
  initiateWithdrawal,
  verifyWithdrawal,
  getWithdrawals,
  getWithdrawal,
  reconcilePendingWithdrawals,
};