const crypto = require("node:crypto");

const User = require("../../models/User");
const Wallet = require("../../models/Wallet");
const Payment = require("../../models/Payment");

const config = require("../../config/payment");

const {
  getPaymentProvider,
} = require("./paymentProvider");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const generatePaymentReference = () => {
  return `DEP-${crypto.randomUUID()}`;
};

const initializeDeposit = async ({
  userId,
  amountKobo,
  provider,
}) => {
  if (
    !Number.isSafeInteger(amountKobo) ||
    amountKobo < config.minDepositKobo ||
    amountKobo > config.maxDepositKobo
  ) {
    throw createError("Invalid deposit amount", 400);
  }

  const gateway = getPaymentProvider(provider);

  if (provider === "OPay" && !config.opay.enabled) {
    throw createError("OPay is not enabled", 503);
  }

  const user = await User.findOne({
    _id: userId,
    role: "customer",
    isActive: true,
  });

  if (!user) {
    throw createError("Active customer not found", 404);
  }

  const wallet = await Wallet.findOne({
    user: userId,
    currency: "NGN",
  });

  if (!wallet) {
    throw createError("Wallet not found", 404);
  }

  if (wallet.status !== "active") {
    throw createError("Wallet is not active", 403);
  }

  const payment = await Payment.create({
    user: userId,
    wallet: wallet._id,
    provider,
    environment: config.environment,
    type: "deposit",
    reference: generatePaymentReference(),
    amountKobo,
    currency: "NGN",
    status: "initializing",
  });

  try {
    const result = await gateway.initializeDeposit({
      reference: payment.reference,
      amountKobo,
      user,
    });

    payment.providerReference =
      result.providerReference;

    payment.providerStatus =
      result.providerStatus;

    payment.checkoutUrl =
      result.checkoutUrl;

    payment.status = "pending";

    await payment.save();

    return {
      reference: payment.reference,
      provider: payment.provider,
      amountKobo: payment.amountKobo,
      amountNaira: payment.amountKobo / 100,
      currency: payment.currency,
      status: payment.status,
      checkoutUrl: result.checkoutUrl,
    };
  } catch (error) {
    // An unsuccessful response does not prove that
    // the external payment was never created.

    await Payment.updateOne(
      {
        _id: payment._id,
        status: "initializing",
      },
      {
        $set: {
          status: "unknown",
          failureReason:
            "Payment initialization requires reconciliation",
        },
      }
    );

    const serviceError = createError(
      "Payment initialization could not be confirmed",
      502
    );

    serviceError.reference = payment.reference;

    throw serviceError;
  }
};

const getPayment = async (userId, reference) => {
  const payment = await Payment.findOne({
    user: userId,
    reference,
  }).select("-__v -failureReason");

  if (!payment) {
    throw createError("Payment not found", 404);
  }

  return payment;
};

module.exports = {
  initializeDeposit,
  getPayment,
  generatePaymentReference,
};