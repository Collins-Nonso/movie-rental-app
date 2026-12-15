const {
  initializeDeposit,
  getPayment,
  verifyDeposit,
} = require("../services/payments/paymentService");

const handleError = (error, res, next) => {
  if (
    [400, 403, 404, 409, 502, 503].includes(
      error.statusCode
    )
  ) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,

      ...(error.reference
        ? { reference: error.reference }
        : {}),
    });
  }

  next(error);
};

const deposit = async (req, res, next) => {
  res.set("Cache-Control", "no-store");

  try {
    const result = await initializeDeposit({
      userId: req.user._id,
      amountKobo: req.body.amountKobo,
      provider: req.body.provider,
    });

    return res.status(201).json({
      success: true,
      message: "Payment initialized successfully",
      data: result,
    });
  } catch (error) {
    handleError(error, res, next);
  }
};

const getPaymentDetails = async (req, res, next) => {
  res.set("Cache-Control", "no-store");

  try {
    const { reference } = req.params;

    if (!/^DEP-[a-fA-F0-9-]{36}$/.test(reference)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment reference",
      });
    }

    const payment = await getPayment(
      req.user._id,
      reference
    );

    return res.status(200).json({
      success: true,
      data: {
        ...payment.toObject(),
        amountNaira: payment.amountKobo / 100,
      },
    });
  } catch (error) {
    handleError(error, res, next);
  }
};

const verifyPayment = async (req, res, next) => {
  res.set("Cache-Control", "no-store");

  try {
    const { reference } = req.params;

    if (!/^DEP-[a-fA-F0-9-]{36}$/.test(reference)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment reference",
      });
    }

    const result = await verifyDeposit({
      reference,
      userId: req.user._id,
    });

    const payment = result.payment;

    return res.status(200).json({
      success: true,
      message:
        payment.status === "successful"
          ? "Payment verified and settled"
          : "Payment status retrieved",

      data: {
        reference: payment.reference,
        provider: payment.provider,
        status: payment.status,
        providerStatus: payment.providerStatus,
        amountKobo: payment.amountKobo,
        amountNaira: payment.amountKobo / 100,
        currency: payment.currency,
        transaction: payment.transaction,
        settledAt: payment.settledAt,
        replayed: result.replayed,
      },
    });
  } catch (error) {
    handleError(error, res, next);
  }
};

module.exports = {
  deposit,
  getPaymentDetails,
  verifyPayment,
};