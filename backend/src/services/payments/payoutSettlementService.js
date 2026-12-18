const mongoose = require("mongoose");

const Withdrawal = require("../../models/Withdrawal");
const Wallet = require("../../models/Wallet");

const config = require("../../config/withdrawal");

const {
    creditExistingObligation
} = require("./obligationCreditService");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const applyVerifiedPayout = async ({
  reference,
  verified,
}) => {
  return mongoose.connection.transaction(
    async (session) => {
      const withdrawal = await Withdrawal.findOne({
        reference,
        environment: config.environment,
        provider: "OPay",
      }).session(session);

      if (!withdrawal) {
        throw createError("Withdrawal not found", 404);
      }

      if (
        verified.reference !== withdrawal.reference ||
        verified.amountKobo !== withdrawal.amountKobo ||
        verified.currency !== withdrawal.currency ||
        typeof verified.providerReference !== "string" ||
        !verified.providerReference.trim() ||
        (
          withdrawal.providerReference &&
          withdrawal.providerReference !==
            verified.providerReference
        )
      ) {
        throw createError(
          "Payout verification mismatch",
          409
        );
      }

      if (
        !["pending", "successful", "failed"]
          .includes(verified.status)
      ) {
        throw createError(
          "Unsupported verified payout status",
          409
        );
      }

      if (withdrawal.status === "successful") {
        if (verified.status !== "successful") {
          throw createError(
            "Completed payout requires reconciliation",
            409
          );
        }

        return {
          withdrawal,
          replayed: true,
        };
      }

      if (withdrawal.status === "reversed") {
        if (verified.status !== "failed") {
          throw createError(
            "Reversed payout requires reconciliation",
            409
          );
        }

        return {
          withdrawal,
          replayed: true,
        };
      }

      if (
        !["processing", "pending", "unknown"]
          .includes(withdrawal.status)
      ) {
        throw createError(
          "Withdrawal is not eligible for settlement",
          409
        );
      }

      withdrawal.providerReference =
        verified.providerReference;

      withdrawal.providerStatus =
        verified.providerStatus;

      withdrawal.verifiedAt = new Date();

      if (verified.status === "pending") {
        withdrawal.status = "pending";

        await withdrawal.save({ session });

        return {
          withdrawal,
          replayed: false,
        };
      }

      if (verified.status === "successful") {
        withdrawal.status = "successful";
        withdrawal.completedAt = new Date();

        await withdrawal.save({ session });

        return {
          withdrawal,
          replayed: false,
        };
      }

      // Reverse only independently confirmed,
      // terminal payout failures.

      if (verified.finalFailure !== true) {
        throw createError(
          "Payout failure is not confirmed as final",
          409
        );
      }

      const wallet = await Wallet.findOne({
        _id: withdrawal.wallet,
        user: withdrawal.user,
        currency: withdrawal.currency,
      }).session(session);

      if (!wallet) {
        throw createError(
          "Withdrawal wallet not found",
          409
        );
      }

      const result = await creditExistingObligation(
        {
          userId: withdrawal.user,
          walletId: withdrawal.wallet,
          amountKobo: withdrawal.amountKobo,
          type: "refund",
          reference: `REV-${withdrawal.reference}`,
          provider: "OPay",
          providerReference:
            verified.providerReference,
          description: "Failed withdrawal reversal",
        },
        session
      );

      if (
        result.wallet._id.toString() !==
        withdrawal.wallet.toString()
      ) {
        throw createError(
          "Reversal wallet mismatch",
          409
        );
      }

      withdrawal.status = "reversed";

      withdrawal.reversalTransaction =
        result.transaction._id;

      withdrawal.completedAt = new Date();

      await withdrawal.save({ session });

      return {
        withdrawal,
        replayed: false,
      };
    }
  );
};

module.exports = {
  applyVerifiedPayout,
};