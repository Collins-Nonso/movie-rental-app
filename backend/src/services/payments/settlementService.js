const mongoose = require("mongoose");

const Payment = require("../../models/Payment");
const Wallet = require("../../models/Wallet");

const config = require("../../config/payment");

const {
    creditExistingObligation
} = require("./obligationCreditService");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const validateVerifiedPayment = (
  payment,
  verified
) => {
  if (
    payment.reference !== verified.reference ||
    payment.amountKobo !== verified.amountKobo ||
    payment.currency !== verified.currency ||
    !verified.providerReference ||
    (
      payment.providerReference &&
      payment.providerReference !==
        verified.providerReference
    )
  ) {
    throw createError(
      "Verified payment details do not match",
      409
    );
  }

  if (verified.isVoided) {
    throw createError(
      "Voided payment requires reconciliation",
      409
    );
  }
};

const settleVerifiedDeposit = async ({
  paymentId,
  verified,
}) => {
  return mongoose.connection.transaction(
    async (dbSession) => {
      const payment = await Payment.findOne({
        _id: paymentId,
        provider: "OPay",
        environment: config.environment,
        type: "deposit",
      }).session(dbSession);

      if (!payment) {
        throw createError("Payment not found", 404);
      }

      validateVerifiedPayment(payment, verified);

      if (verified.providerStatus !== "SUCCESS") {
        throw createError(
          "Payment has not succeeded",
          409
        );
      }

      // Already settled: return without crediting again.
      if (payment.status === "successful") {
        if (!payment.transaction || !payment.settledAt) {
          throw createError(
            "Incomplete settlement record",
            409
          );
        }

        return {
          payment,
          replayed: true,
        };
      }

      if (
        !["pending", "unknown"].includes(
          payment.status
        )
      ) {
        throw createError(
          "Payment requires reconciliation",
          409
        );
      }

      const wallet = await Wallet.findOne({
        _id: payment.wallet,
        user: payment.user,
        currency: payment.currency,
        status: {
          $in: ["active", "suspended"],
        },
      }).session(dbSession);

      if (!wallet) {
        throw createError(
          "Payment wallet is unavailable",
          409
        );
      }

      // Claim the payment inside the database transaction.
      const claimed = await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          status: {
            $in: ["pending", "unknown"],
          },
          transaction: null,
          settledAt: null,
        },
        {
          $set: {
            providerReference:
              verified.providerReference,
            providerStatus: "SUCCESS",
            verifiedAt: new Date(),
          },
        },
        {
          session: dbSession,
          returnDocument: "after",
        }
      );

      if (!claimed) {
        throw createError(
          "Payment settlement conflict",
          409
        );
      }

      const result = await creditExistingObligation(
        {
          userId: payment.user,
          walletId: payment.wallet,
          amountKobo: payment.amountKobo,
          type: "deposit",
          reference: payment.reference,
          provider: payment.provider,
          providerReference:
            verified.providerReference,
          description: "OPay wallet deposit",
        },
        dbSession
      );

      if (
        result.wallet._id.toString() !==
        payment.wallet.toString()
      ) {
        throw createError(
          "Settlement wallet mismatch",
          409
        );
      }

      claimed.status = "successful";
      claimed.transaction = result.transaction._id;
      claimed.settledAt = new Date();
      claimed.failureReason = null;

      await claimed.save({
        session: dbSession,
      });

      return {
        payment: claimed,
        wallet: result.wallet,
        replayed: false,
      };
    }
  );
};

module.exports = {
  validateVerifiedPayment,
  settleVerifiedDeposit,
};