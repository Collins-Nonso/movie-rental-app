const service = require(
  "../services/payments/payoutOrchestrationService"
);

const {
  withdrawalQuerySchema,
} = require("../validators/withdrawalValidator");

const formatWithdrawal = (withdrawal) => ({
  id: withdrawal._id,
  reference: withdrawal.reference,
  provider: withdrawal.provider,
  environment: withdrawal.environment,
  amountKobo: withdrawal.amountKobo,
  amountNaira: withdrawal.amountKobo / 100,
  currency: withdrawal.currency,
  bankCode: withdrawal.beneficiary.bankCode,
  status: withdrawal.status,
  providerStatus: withdrawal.providerStatus,
  createdAt: withdrawal.createdAt,
  verifiedAt: withdrawal.verifiedAt,
  completedAt: withdrawal.completedAt,
});

const handleError = (error, res, next) => {
  if (
    [400, 403, 404, 409, 502, 503].includes(
      error.statusCode
    )
  ) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  return next(error);
};

const validReference = (reference) =>
  /^WDR-[a-fA-F0-9-]{36}$/.test(reference);

const getBanks = async (req, res, next) => {
  try {
    const banks = await service.getBanks();

    return res.status(200).json({
      success: true,
      count: banks.length,
      data: banks,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const verifyBank = async (req, res, next) => {
  try {
    const beneficiary =
      await service.verifyBankAccount(req.body);

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Bank account verified",
      data: beneficiary,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const createWithdrawal = async (req, res, next) => {
  try {
    const result = await service.initiateWithdrawal({
      userId: req.user._id,
      ...req.body,
    });

    res.set("Cache-Control", "no-store");

    return res.status(result.replayed ? 200 : 202).json({
      success: true,
      message: "Withdrawal request recorded",
      data: {
        withdrawal: formatWithdrawal(result.withdrawal),
        replayed: result.replayed,
      },
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const getWithdrawals = async (req, res, next) => {
  try {
    const { error, value } =
      withdrawalQuerySchema.validate(req.query, {
        allowUnknown: false,
        abortEarly: false,
      });

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const result = await service.getWithdrawals(
      req.user._id,
      value
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: result.withdrawals.map(formatWithdrawal),
      pagination: result.pagination,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const getWithdrawal = async (req, res, next) => {
  try {
    if (!validReference(req.params.reference)) {
      return res.status(400).json({
        success: false,
        message: "Invalid withdrawal reference",
      });
    }

    const withdrawal = await service.getWithdrawal(
      req.user._id,
      req.params.reference
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: formatWithdrawal(withdrawal),
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const verifyWithdrawal = async (req, res, next) => {
  try {
    if (!validReference(req.params.reference)) {
      return res.status(400).json({
        success: false,
        message: "Invalid withdrawal reference",
      });
    }

    const result = await service.verifyWithdrawal(
      req.user._id,
      req.params.reference
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: {
        withdrawal: formatWithdrawal(result.withdrawal),
        replayed: result.replayed,
      },
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

module.exports = {
  getBanks,
  verifyBank,
  createWithdrawal,
  getWithdrawals,
  getWithdrawal,
  verifyWithdrawal,
};