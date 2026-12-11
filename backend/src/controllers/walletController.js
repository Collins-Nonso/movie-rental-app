const Transaction = require("../models/Transaction");

const {
  getCustomerWallet,
  formatWallet,
} = require("../services/walletService");

const {
  transactionQuerySchema,
} = require("../validators/walletValidator");

const getWallet = async (req, res, next) => {
  try {
    const wallet = await getCustomerWallet(
      req.user._id
    );

    if (!wallet) {
      return res.status(404).json({
        success: false,
        message: "Wallet not found",
      });
    }

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Wallet retrieved successfully",
      data: formatWallet(wallet),
    });
  } catch (error) {
    next(error);
  }
};

const getBalance = async (req, res, next) => {
  try {
    const wallet = await getCustomerWallet(
      req.user._id
    );

    if (!wallet) {
      return res.status(404).json({
        success: false,
        message: "Wallet not found",
      });
    }

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: {
        balanceKobo: wallet.balanceKobo,
        balanceNaira: wallet.balanceKobo / 100,
        currency: wallet.currency,
        status: wallet.status,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getTransactions = async (req, res, next) => {
  try {
    const { error, value } =
      transactionQuerySchema.validate(req.query, {
        abortEarly: false,
        allowUnknown: false,
      });

    if (error) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: error.details.map((detail) => ({
          field: detail.path.join("."),
          message: detail.message,
        })),
      });
    }

    const { page, limit, type, status } = value;

    const filter = {
      user: req.user._id,
    };

    if (type) filter.type = type;
    if (status) filter.status = status;

    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      Transaction.find(filter)
        .select("-__v -providerReference")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Transaction.countDocuments(filter),
    ]);

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: transactions.map((transaction) => ({
        ...transaction,
        amountNaira: transaction.amountKobo / 100,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getWallet,
  getBalance,
  getTransactions,
};