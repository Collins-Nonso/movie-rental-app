const mongoose = require("mongoose");
const crypto = require("node:crypto");

const Withdrawal = require("../../models/Withdrawal");
const Wallet = require("../../models/Wallet");

const config = require("../../config/withdrawal");

const {
  debitWallet,
  creditWallet,
} = require("../transactionService");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const reserveWithdrawal = async ({
  userId,
  amountKobo,
  idempotencyKey,
  beneficiary,
}) => {
  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < config.minAmountKobo ||
    amountKobo > config.maxAmountKobo
  ) {
    throw createError("Invalid withdrawal amount", 400);
  }

  if (
    typeof idempotencyKey !== "string" ||
    !/^[a-zA-Z0-9_-]{16,100}$/.test(idempotencyKey)
  ) {
    throw createError("Invalid idempotency key", 400);
  }

  if (
    !beneficiary ||
    typeof beneficiary.bankCode !== "string" ||
    !/^\d{3,6}$/.test(beneficiary.bankCode) ||
    typeof beneficiary.accountNumber !== "string" ||
    !/^\d{10}$/.test(beneficiary.accountNumber) ||
    typeof beneficiary.accountName !== "string" ||
    !beneficiary.accountName.trim()
  ) {
    throw createError("Invalid beneficiary", 400);
  }

  const reference = `WDR-${crypto.randomUUID()}`;

  const checkExisting = (existing) => {
    if (
      existing.amountKobo !== amountKobo ||
      existing.beneficiary.bankCode !==
        beneficiary.bankCode ||
      existing.beneficiary.accountNumber !==
        beneficiary.accountNumber ||
      existing.beneficiary.accountName !==
        beneficiary.accountName ||
      existing.environment !== config.environment
    ) {
      throw createError(
        "Idempotency key already used for another request",
        409
      );
    }

    return {
      withdrawal: existing,
      replayed: true,
    };
  };

  try {
    return await mongoose.connection.transaction(
      async (session) => {
        const existing = await Withdrawal.findOne({
          user: userId,
          idempotencyKey,
        })
          .select(
            "+beneficiary.accountNumber " +
            "+beneficiary.accountName"
          )
          .session(session);

        if (existing) {
          return checkExisting(existing);
        }

        const wallet = await Wallet.findOne({
          user: userId,
          status: "active",
          currency: "NGN",
        }).session(session);

        if (!wallet) {
          throw createError(
            "Active wallet not found",
            404
          );
        }

        const result = await debitWallet(
          {
            userId,
            amountKobo,
            type: "withdrawal",
            reference,
            provider: "OPay",
            description: "Withdrawal funds reserved",
          },
          session
        );

        const [withdrawal] = await Withdrawal.create(
          [
            {
              user: userId,
              wallet: wallet._id,
              provider: "OPay",
              environment: config.environment,
              reference,
              idempotencyKey,
              amountKobo,
              currency: "NGN",
              beneficiary,
              status: "reserved",
              debitTransaction:
                result.transaction._id,
            },
          ],
          { session }
        );

        return {
          withdrawal,
          replayed: false,
        };
      }
    );
  } catch (error) {
    if (error.code === 11000) {
      const existing = await Withdrawal.findOne({
        user: userId,
        idempotencyKey,
      }).select(
        "+beneficiary.accountNumber " +
        "+beneficiary.accountName"
      );

      if (existing) {
        return checkExisting(existing);
      }
    }

    throw error;
  }
};

const claimWithdrawal = async (reference) => {
  return Withdrawal.findOneAndUpdate(
    {
      reference,
      environment: config.environment,
      status: "reserved",
      submittedAt: null,
    },
    {
      $set: {
        status: "processing",
        submittedAt: new Date(),
      },
    },
    {
      returnDocument: "after",
    }
  ).select(
    "+beneficiary.accountNumber " +
    "+beneficiary.accountName"
  );
};

const markWithdrawalUnknown = async (reference) => {
  return Withdrawal.findOneAndUpdate(
    {
      reference,
      environment: config.environment,
      status: "processing",
    },
    {
      $set: {
        status: "unknown",
      },
    },
    {
      returnDocument: "after",
    }
  );
};

module.exports = {
  reserveWithdrawal,
  claimWithdrawal,
  markWithdrawalUnknown,
};