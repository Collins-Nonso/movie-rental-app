const mongoose = require("mongoose");

const User = require("../../models/User");
const Wallet = require("../../models/Wallet");
const Rental = require("../../models/Rental");
const Invoice = require("../../models/Invoice");
const Transaction = require("../../models/Transaction");
const Payment = require("../../models/Payment");
const Withdrawal = require("../../models/Withdrawal");
const Session = require("../../models/Session");
const AdminAuditLog = require("../../models/AdminAuditLog");

const paymentConfig = require("../../config/payment");

const CUSTOMER_FIELDS =
  "firstName lastName email phone role " +
  "isActive wallet createdAt updatedAt";

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const validateId = (id) => {
  if (!mongoose.isObjectIdOrHexString(id)) {
    throw createError("Invalid user ID", 400);
  }
};

const validateReason = (reason) => {
  if (
    typeof reason !== "string" ||
    reason.trim().length < 5 ||
    reason.trim().length > 250
  ) {
    throw createError(
      "Reason must contain 5 to 250 characters",
      400
    );
  }

  return reason.trim();
};

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const formatWallet = (wallet) => {
  if (!wallet) return null;

  return {
    id: wallet._id,
    balanceKobo: wallet.balanceKobo,
    balanceNaira: wallet.balanceKobo / 100,
    currency: wallet.currency,
    status: wallet.status,
  };
};

const formatCustomer = (customer, wallet = null) => ({
  id: customer._id,
  firstName: customer.firstName,
  lastName: customer.lastName,

  fullName:
    `${customer.firstName} ${customer.lastName}`,

  email: customer.email,
  phone: customer.phone || null,
  role: customer.role,
  isActive: customer.isActive,

  status: customer.isActive
    ? "active"
    : "suspended",

  wallet: formatWallet(wallet),

  createdAt: customer.createdAt,
  updatedAt: customer.updatedAt,
});

const requireActiveAdmin = async (adminId, session) => {
  validateId(adminId);

  const admin = await User.findOne({
    _id: adminId,
    role: "admin",
    isActive: true,
  })
    .select("_id")
    .session(session);

  if (!admin) {
    throw createError(
      "Active administrator required",
      403
    );
  }

  return admin;
};

const getCustomers = async ({
  page = 1,
  limit = 20,
  search,
  status = "all",
  sort = "newest",
} = {}) => {
  const filter = {
    role: "customer",
  };

  if (status === "active") {
    filter.isActive = true;
  }

  if (status === "suspended") {
    filter.isActive = false;
  }

  if (search && search.trim()) {
    const regex = new RegExp(
      escapeRegex(search.trim()),
      "i"
    );

    filter.$or = [
      { firstName: regex },
      { lastName: regex },
      { email: regex },
      { phone: regex },
    ];
  }

  const sortOptions = {
    newest: {
      createdAt: -1,
      _id: -1,
    },

    oldest: {
      createdAt: 1,
      _id: 1,
    },

    name: {
      firstName: 1,
      lastName: 1,
      _id: 1,
    },
  };

  const [customers, total] = await Promise.all([
    User.find(filter)
      .select(CUSTOMER_FIELDS)
      .sort(sortOptions[sort] || sortOptions.newest)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    User.countDocuments(filter),
  ]);

  const wallets = await Wallet.find({
    user: {
      $in: customers.map((customer) => customer._id),
    },
  })
    .select(
      "user balanceKobo currency status"
    )
    .lean();

  const walletMap = new Map(
    wallets.map((wallet) => [
      String(wallet.user),
      wallet,
    ])
  );

  return {
    customers: customers.map((customer) =>
      formatCustomer(
        customer,
        walletMap.get(String(customer._id))
      )
    ),

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

const getCustomer = async (customerId) => {
  validateId(customerId);

  const customer = await User.findOne({
    _id: customerId,
    role: "customer",
  })
    .select(CUSTOMER_FIELDS)
    .lean();

  if (!customer) {
    throw createError("Customer not found", 404);
  }

  const now = new Date();
  const environment = paymentConfig.environment;

  const [
    wallet,
    totalRentals,
    activeRentals,
    totalInvoices,
    totalTransactions,
    successfulDeposits,
    successfulWithdrawals,
    activeSessions,
    recentTransactions,
    recentAuditLogs,
  ] = await Promise.all([
    Wallet.findOne({
      user: customerId,
    }).lean(),

    Rental.countDocuments({
      user: customerId,
    }),

    Rental.countDocuments({
      user: customerId,
      status: "active",
      endDate: { $gt: now },
    }),

    Invoice.countDocuments({
      user: customerId,
    }),

    Transaction.countDocuments({
      user: customerId,
    }),

    Payment.countDocuments({
      user: customerId,
      environment,
      type: "deposit",
      status: "successful",
    }),

    Withdrawal.countDocuments({
      user: customerId,
      environment,
      status: "successful",
    }),

    Session.countDocuments({
      user: customerId,
      revokedAt: null,
      expiresAt: { $gt: now },
    }),

    Transaction.find({
      user: customerId,
    })
      .select(
        "reference type amountKobo currency " +
        "status provider createdAt"
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .lean(),

    AdminAuditLog.find({
      targetType: "User",
      targetId: customerId,
    })
      .select(
        "admin action reason previousState " +
        "newState metadata createdAt"
      )
      .populate("admin", "firstName lastName")
      .sort({ createdAt: -1, _id: -1 })
      .limit(10)
      .lean(),
  ]);

  return {
    ...formatCustomer(customer, wallet),

    statistics: {
      totalRentals,
      activeRentals,
      totalInvoices,
      totalTransactions,
      successfulDeposits,
      successfulWithdrawals,
      activeSessions,
    },

    recentTransactions: recentTransactions.map(
      (transaction) => ({
        ...transaction,
        amountNaira: transaction.amountKobo / 100,
      })
    ),

    recentAuditLogs,
  };
};

const revokeActiveSessions = async (
  customerId,
  reason,
  session
) => {
  const now = new Date();

  const result = await Session.updateMany(
    {
      user: customerId,
      revokedAt: null,
      expiresAt: { $gt: now },
    },

    {
      $set: {
        revokedAt: now,
        revokeReason: reason,
      },
    },

    {
      session,
    }
  );

  return result.modifiedCount;
};

const updateCustomerStatus = async ({
  adminId,
  customerId,
  isActive,
  reason,
}) => {
  validateId(customerId);

  reason = validateReason(reason);

  if (typeof isActive !== "boolean") {
    throw createError("Invalid account status", 400);
  }

  return mongoose.connection.transaction(
    async (session) => {
      await requireActiveAdmin(adminId, session);

      const customer = await User.findOne({
        _id: customerId,
        role: "customer",
      }).session(session);

      if (!customer) {
        throw createError("Customer not found", 404);
      }

      if (customer.isActive === isActive) {
        return {
          customer: formatCustomer(customer),
          changed: false,
          revokedSessions: 0,
        };
      }

      const previousStatus = customer.isActive;

      customer.isActive = isActive;

      await customer.save({ session });

      let revokedSessions = 0;

      if (!isActive) {
        revokedSessions = await revokeActiveSessions(
          customerId,
          "admin_suspension",
          session
        );
      }

      await AdminAuditLog.create(
        [
          {
            admin: adminId,

            action: isActive
              ? "CUSTOMER_REACTIVATED"
              : "CUSTOMER_SUSPENDED",

            targetType: "User",
            targetId: customerId,
            reason,

            previousState: {
              isActive: previousStatus,
            },

            newState: {
              isActive,
            },

            metadata: {
              revokedSessions,
            },
          },
        ],

        { session }
      );

      return {
        customer: formatCustomer(customer),
        changed: true,
        revokedSessions,
      };
    }
  );
};

const revokeCustomerSessions = async ({
  adminId,
  customerId,
  reason,
}) => {
  validateId(customerId);

  reason = validateReason(reason);

  return mongoose.connection.transaction(
    async (session) => {
      await requireActiveAdmin(adminId, session);

      const customer = await User.findOne({
        _id: customerId,
        role: "customer",
      })
        .select("_id")
        .session(session);

      if (!customer) {
        throw createError("Customer not found", 404);
      }

      const revokedSessions = await revokeActiveSessions(
        customerId,
        "admin_revocation",
        session
      );

      await AdminAuditLog.create(
        [
          {
            admin: adminId,
            action: "CUSTOMER_SESSIONS_REVOKED",
            targetType: "User",
            targetId: customerId,
            reason,

            metadata: {
              revokedSessions,
            },
          },
        ],

        { session }
      );

      return {
        customerId,
        revokedSessions,
      };
    }
  );
};

module.exports = {
  getCustomers,
  getCustomer,
  updateCustomerStatus,
  revokeCustomerSessions,
};