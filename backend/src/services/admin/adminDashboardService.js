const User = require("../../models/User");
const Wallet = require("../../models/Wallet");
const Movie = require("../../models/Movie");
const Rental = require("../../models/Rental");
const Invoice = require("../../models/Invoice");
const Transaction = require("../../models/Transaction");
const Payment = require("../../models/Payment");
const Withdrawal = require("../../models/Withdrawal");

const paymentConfig = require("../../config/payment");

const summarize = async (
  Model,
  filter = {},
  amountField = null
) => {
  const group = {
    _id: null,
    count: { $sum: 1 },
  };

  if (amountField) {
    group.totalKobo = {
      $sum: `$${amountField}`,
    };
  }

  const [result] = await Model.aggregate([
    { $match: filter },
    { $group: group },
  ]);

  const summary = {
    count: result?.count || 0,
  };

  if (amountField) {
    summary.totalKobo = result?.totalKobo || 0;
    summary.totalNaira = summary.totalKobo / 100;
  }

  return summary;
};

const getDashboard = async () => {
  const now = new Date();

  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);

  const monthStart = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      1
    )
  );

  const environment = paymentConfig.environment;

  const [
    totalCustomers,
    activeCustomers,
    suspendedCustomers,
    customersToday,
    customersThisMonth,

    totalMovies,
    publishedMovies,
    availableMovies,
    archivedMovies,

    totalRentals,
    activeRentals,
    expiredRentals,
    cancelledRentals,

    walletSummary,
    activeWallets,
    suspendedWallets,

    deposits,
    pendingDeposits,
    successfulWithdrawals,
    pendingWithdrawals,
    reversedWithdrawals,
    rentalPayments,

    paidInvoices,
    unpaidInvoices,

    recentCustomers,
    recentTransactions,
  ] = await Promise.all([
    User.countDocuments({
      role: "customer",
    }),

    User.countDocuments({
      role: "customer",
      isActive: true,
    }),

    User.countDocuments({
      role: "customer",
      isActive: false,
    }),

    User.countDocuments({
      role: "customer",
      createdAt: { $gte: today },
    }),

    User.countDocuments({
      role: "customer",
      createdAt: { $gte: monthStart },
    }),

    Movie.countDocuments({
      isDeleted: { $ne: true },
    }),

    Movie.countDocuments({
      isDeleted: { $ne: true },
      isPublished: true,
    }),

    Movie.countDocuments({
      isDeleted: { $ne: true },
      isPublished: true,
      isAvailable: true,
    }),

    Movie.countDocuments({
      isDeleted: true,
    }),

    Rental.countDocuments(),

    Rental.countDocuments({
      status: "active",
      endDate: { $gt: now },
    }),

    Rental.countDocuments({
      $or: [
        { status: "expired" },
        {
          status: "active",
          endDate: { $lte: now },
        },
      ],
    }),

    Rental.countDocuments({
      status: "cancelled",
    }),

    summarize(
      Wallet,
      { currency: "NGN" },
      "balanceKobo"
    ),

    Wallet.countDocuments({
      status: "active",
    }),

    Wallet.countDocuments({
      status: "suspended",
    }),

    summarize(
      Payment,
      {
        environment,
        type: "deposit",
        status: "successful",
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Payment,
      {
        environment,
        type: "deposit",
        status: {
          $in: ["initializing", "pending", "unknown"],
        },
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Withdrawal,
      {
        environment,
        status: "successful",
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Withdrawal,
      {
        environment,
        status: {
          $in: [
            "reserved",
            "processing",
            "pending",
            "unknown",
          ],
        },
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Withdrawal,
      {
        environment,
        status: "reversed",
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Transaction,
      {
        type: "rental_payment",
        status: "successful",
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Invoice,
      {
        status: "paid",
        currency: "NGN",
      },
      "amountKobo"
    ),

    summarize(
      Invoice,
      {
        status: "unpaid",
        currency: "NGN",
      },
      "amountKobo"
    ),

    User.find({ role: "customer" })
      .select(
        "firstName lastName email isActive createdAt"
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .lean(),

    Transaction.find()
      .select(
        "user reference type amountKobo currency " +
        "status provider createdAt"
      )
      .populate(
        "user",
        "firstName lastName"
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(10)
      .lean(),
  ]);

  return {
    generatedAt: now,
    environment,
    currency: "NGN",

    customers: {
      total: totalCustomers,
      active: activeCustomers,
      suspended: suspendedCustomers,
      registeredToday: customersToday,
      registeredThisMonth: customersThisMonth,
    },

    movies: {
      total: totalMovies,
      published: publishedMovies,
      available: availableMovies,
      archived: archivedMovies,
    },

    rentals: {
      total: totalRentals,
      active: activeRentals,
      expired: expiredRentals,
      cancelled: cancelledRentals,
    },

    wallets: {
      total: walletSummary.count,
      active: activeWallets,
      suspended: suspendedWallets,
      totalBalanceKobo: walletSummary.totalKobo,
      totalBalanceNaira: walletSummary.totalNaira,
    },

    payments: {
      successfulDeposits: deposits,
      pendingDeposits,
      successfulWithdrawals,
      pendingWithdrawals,
      reversedWithdrawals,
    },

    revenue: {
      grossRentalCollectionsKobo:
        rentalPayments.totalKobo,

      grossRentalCollectionsNaira:
        rentalPayments.totalNaira,

      rentalPaymentCount:
        rentalPayments.count,
    },

    invoices: {
      paid: paidInvoices,
      unpaid: unpaidInvoices,
    },

    recentCustomers,

    recentTransactions: recentTransactions.map(
      (transaction) => ({
        ...transaction,
        amountNaira: transaction.amountKobo / 100,
      })
    ),
  };
};

const getCustomerGrowth = async (months = 12) => {
  const now = new Date();

  const startDate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - months + 1,
      1
    )
  );

  const results = await User.aggregate([
    {
      $match: {
        role: "customer",
        createdAt: {
          $gte: startDate,
          $lte: now,
        },
      },
    },

    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m",
            date: "$createdAt",
            timezone: "UTC",
          },
        },

        count: { $sum: 1 },
      },
    },

    {
      $sort: { _id: 1 },
    },
  ]);

  const counts = new Map(
    results.map((item) => [
      item._id,
      item.count,
    ])
  );

  const growth = [];

  for (let i = 0; i < months; i++) {
    const date = new Date(
      Date.UTC(
        startDate.getUTCFullYear(),
        startDate.getUTCMonth() + i,
        1
      )
    );

    const month = date.toISOString().slice(0, 7);

    growth.push({
      month,

      label: date.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),

      registrations: counts.get(month) || 0,
    });
  }

  return {
    months,
    timezone: "UTC",

    totalRegistrations: growth.reduce(
      (total, item) => total + item.registrations,
      0
    ),

    growth,
  };
};

module.exports = {
  getDashboard,
  getCustomerGrowth,
};