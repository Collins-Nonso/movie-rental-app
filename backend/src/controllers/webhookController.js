const config = require("../config/payment");

const Payment = require("../models/Payment");

const {
  verifyCallbackSignature,
} = require("../utils/opayCallbackUtils");

const {
  verifyDeposit,
} = require("../services/payments/paymentService");

const opayWebhook = async (req, res) => {
  res.set("Cache-Control", "no-store");

  if (!config.opay.enabled) {
    return res.status(503).json({
      success: false,
      message: "OPay is disabled",
    });
  }

  if (
    !verifyCallbackSignature(
      req.body,
      config.opay.secretKey
    )
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid callback signature",
    });
  }

  const payload = req.body.payload;

  if (
    req.body.type !== "transaction-status" ||
    payload.currency !== "NGN" ||
    !/^DEP-[a-fA-F0-9-]{36}$/.test(
      payload.reference
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Unsupported callback",
    });
  }

  try {
    const payment = await Payment.findOne({
      reference: payload.reference,
      provider: "OPay",
      environment: config.environment,
      type: "deposit",
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found",
      });
    }

    if (
      !/^\d+$/.test(payload.amount) ||
      Number(payload.amount) !== payment.amountKobo
    ) {
      return res.status(409).json({
        success: false,
        message: "Callback amount mismatch",
      });
    }

    if (payload.refunded) {
      console.warn(
        "Refund reconciliation required:",
        payment.reference
      );

      return res.status(409).json({
        success: false,
        message: "Refund requires reconciliation",
      });
    }

    // Never settle directly from callback data.
    await verifyDeposit({
      reference: payment.reference,
    });

    return res.status(200).json({
      success: true,
      message: "Callback processed",
    });
  } catch (error) {
    console.error(
      "OPay callback processing failed:",
      error.statusCode || 500
    );

    return res.status(503).json({
      success: false,
      message: "Callback processing incomplete",
    });
  }
};

module.exports = {
  opayWebhook,
};