const mongoose = require("mongoose");
const crypto = require("node:crypto");

const User = require("../models/User");
const Wallet = require("../models/Wallet");
const Transaction = require("../models/Transaction");

const createServiceError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const generateReference = (prefix = "TXN") => {
  return `${prefix}-${crypto.randomUUID()}`;
};

const validateAmount = (amountKobo) => {
  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo <= 0
  ) {
    throw createServiceError(
      "Amount must be a positive integer in kobo",
      400
    );
  }
};

const executeTransaction = async (
  {
    userId,
    amountKobo,
    type,
    reference,
    description,
    provider = "internal",
    providerReference = null,
  },
  dbSession = null
) => {
  validateAmount(amountKobo);

  const creditTypes = ["deposit", "refund"];

  const debitTypes = [
    "withdrawal",
    "rental_payment",
  ];

  const isCredit = creditTypes.includes(type);

  if (!isCredit && !debitTypes.includes(type)) {
    throw createServiceError(
      "Invalid transaction type",
      400
    );
  }

  if (
    typeof reference !== "string" ||
    !reference.trim() ||
    reference !== reference.trim() ||
    reference.length > 150
  ) {
    throw createServiceError(
      "A valid transaction reference is required",
      400
    );
  }

  if (!dbSession) {
    try {
      return await mongoose.connection.transaction(
        (session) =>
          executeTransaction(
            {
              userId,
              amountKobo,
              type,
              reference,
              description,
              provider,
              providerReference,
            },
            session
          )
      );
    } catch (error) {
      if (
        error.code === 11000 &&
        error.keyPattern?.reference
      ) {
        throw createServiceError(
          "Transaction reference already exists",
          409
        );
      }

      throw error;
    }
  }

  const user = await User.findOne({
    _id: userId,
    role: "customer",
    isActive: true,
  }).session(dbSession);

  if (!user) {
    throw createServiceError(
      "Active customer not found",
      404
    );
  }

  const existingTransaction =
    await Transaction.findOne({
      reference,
    }).session(dbSession);

  if (existingTransaction) {
    throw createServiceError(
      "Transaction reference already exists",
      409
    );
  }

  const wallet = await Wallet.findOne({
    user: userId,
  }).session(dbSession);

  if (!wallet) {
    throw createServiceError(
      "Wallet not found",
      404
    );
  }

  if (wallet.status !== "active") {
    throw createServiceError(
      "Wallet is not active",
      403
    );
  }

  const balanceFilter = isCredit
    ? {
        $gte: 0,
        $lte: Number.MAX_SAFE_INTEGER - amountKobo,
      }
    : {
        $gte: amountKobo,
        $lte: Number.MAX_SAFE_INTEGER,
      };

  const updatedWallet =
    await Wallet.findOneAndUpdate(
      {
        _id: wallet._id,
        user: userId,
        status: "active",
        currency: "NGN",
        balanceKobo: balanceFilter,
      },
      {
        $inc: {
          balanceKobo: isCredit
            ? amountKobo
            : -amountKobo,
        },
      },
      {
        returnDocument: "after",
        session: dbSession,
      }
    );

  if (!updatedWallet) {
    throw createServiceError(
      isCredit
        ? "Wallet credit rejected"
        : "Insufficient wallet balance",
      409
    );
  }

  const [transaction] = await Transaction.create(
    [
      {
        user: userId,
        wallet: wallet._id,
        type,
        amountKobo,
        currency: "NGN",
        status: "successful",
        provider,
        reference,
        providerReference,
        description,
      },
    ],
    {
      session: dbSession,
    }
  );

  return {
    transaction,
    wallet: updatedWallet,
  };
};

const creditWallet = async (
  options,
  dbSession = null
) => {
  if (
    !["deposit", "refund"].includes(options.type)
  ) {
    throw createServiceError(
      "Invalid credit transaction type",
      400
    );
  }

  return executeTransaction(options, dbSession);
};

const debitWallet = async (
  options,
  dbSession = null
) => {
  if (
    !["withdrawal", "rental_payment"].includes(
      options.type
    )
  ) {
    throw createServiceError(
      "Invalid debit transaction type",
      400
    );
  }

  return executeTransaction(options, dbSession);
};

module.exports = {
  generateReference,
  validateAmount,
  creditWallet,
  debitWallet,
};