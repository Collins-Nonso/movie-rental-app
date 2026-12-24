const dns = require("node:dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

require("dotenv").config();

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const connectDB = require("../config/database");

const User = require("../models/User");
const Wallet = require("../models/Wallet");
const Session = require("../models/Session");
const Transaction = require("../models/Transaction");
const AdminAuditLog = require("../models/AdminAuditLog");

const { ensureCustomerWallet } = require("../services/walletService");

const { creditWallet } = require("../services/transactionService");

const service = require("../services/admin/adminCustomerService");

const dashboardService = require("../services/admin/adminDashboardService");

let passed = 0;
let adminId;
let customerId;

const pass = (message) => {
  passed++;
  console.log(`PASS: ${message}`);
};

const createSession = async (userId) => {
  const refreshToken = crypto.randomBytes(32).toString("hex");

  return Session.create({
    user: userId,

    refreshTokenHash: crypto
      .createHash("sha256")
      .update(refreshToken)
      .digest("hex"),

    expiresAt: new Date(Date.now() + 3600000),
  });
};

const run = async () => {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.PAYMENT_ENV !== "sandbox" ||
    process.env.OPAY_ENABLED !== "false" ||
    process.env.OPAY_PAYOUT_ENABLED !== "false"
  ) {
    throw new Error(
      "Tests require development sandbox mode " +
        "with external payments disabled",
    );
  }

  await connectDB();

  // Explicit database isolation check.
  const expectedDatabase = process.env.TEST_DB_NAME;

  const isTestDatabase =
    /(?:^|[_-])test(?:$|[_-])/i.test(expectedDatabase || "") ||
    (process.env.GITHUB_ACTIONS === "true" &&
      expectedDatabase === "movie_shop_ci");

  if (
    !expectedDatabase ||
    !isTestDatabase ||
    mongoose.connection.name !== expectedDatabase
  ) {
    throw new Error("Isolated test database not confirmed");
  }

  await Promise.all([
    User.init(),
    Wallet.init(),
    Session.init(),
    Transaction.init(),
    AdminAuditLog.init(),
  ]);

  const suffix = crypto.randomUUID();

  const admin = await User.create({
    firstName: "Admin",
    lastName: "Test",
    email: `admin-${suffix}@example.com`,
    password: `Test-${suffix}!`,
    role: "admin",
    isActive: true,
  });

  adminId = admin._id;

  const customer = await User.create({
    firstName: "Customer",
    lastName: "Test",
    email: `customer-${suffix}@example.com`,
    password: `Test-${suffix}!`,
    role: "customer",
    isActive: true,
  });

  customerId = customer._id;

  await ensureCustomerWallet(customerId);

  await creditWallet({
    userId: customerId,
    amountKobo: 100000,
    type: "deposit",
    provider: "internal",
    reference: `ADMIN-TEST-${suffix}`,
    description: "Admin test wallet funding",
  });

  pass("Admin and customer test fixtures created");

  const dashboard = await dashboardService.getDashboard();

  assert.ok(dashboard.customers.total >= 1);
  assert.ok(dashboard.wallets.totalBalanceKobo >= 100000);

  pass("Dashboard statistics generated");

  const growth = await dashboardService.getCustomerGrowth(12);

  assert.equal(growth.growth.length, 12);
  assert.ok(growth.totalRegistrations >= 1);

  pass("Monthly customer growth generated");

  const list = await service.getCustomers({
    search: customer.email,
  });

  assert.equal(list.customers.length, 1);

  assert.equal(String(list.customers[0].id), String(customerId));

  pass("Customer search successful");

  assert.equal(list.customers[0].password, undefined);

  pass("Password excluded from customer listing");

  const details = await service.getCustomer(customerId);

  assert.equal(details.wallet.balanceKobo, 100000);

  assert.equal(details.password, undefined);

  pass("Customer details and wallet retrieved");

  await assert.rejects(
    () => service.getCustomer(adminId),
    (error) => error.statusCode === 404,
  );

  pass("Admin excluded from customer details");

  await assert.rejects(
    () =>
      service.updateCustomerStatus({
        adminId: customerId,
        customerId,
        isActive: false,
        reason: "Unauthorized test",
      }),

    (error) => error.statusCode === 403,
  );

  pass("Non-admin service action rejected");

  await createSession(customerId);
  await createSession(customerId);

  const suspended = await service.updateCustomerStatus({
    adminId,
    customerId,
    isActive: false,
    reason: "Automated suspension test",
  });

  assert.equal(suspended.customer.isActive, false);

  assert.equal(suspended.changed, true);

  pass("Customer suspended successfully");

  assert.equal(suspended.revokedSessions, 2);

  const activeSessions = await Session.countDocuments({
    user: customerId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });

  assert.equal(activeSessions, 0);

  pass("Suspension revoked all active sessions");

  const wallet = await Wallet.findOne({
    user: customerId,
  });

  assert.equal(wallet.balanceKobo, 100000);

  pass("Suspension preserved wallet balance");

  const duplicate = await service.updateCustomerStatus({
    adminId,
    customerId,
    isActive: false,
    reason: "Duplicate suspension test",
  });

  assert.equal(duplicate.changed, false);

  const suspensionLogs = await AdminAuditLog.countDocuments({
    targetId: customerId,
    action: "CUSTOMER_SUSPENDED",
  });

  assert.equal(suspensionLogs, 1);

  pass("Duplicate suspension prevented");

  const suspendedList = await service.getCustomers({
    search: customer.email,
    status: "suspended",
  });

  assert.equal(suspendedList.customers.length, 1);

  pass("Suspended customer filter works");

  const reactivated = await service.updateCustomerStatus({
    adminId,
    customerId,
    isActive: true,
    reason: "Automated reactivation test",
  });

  assert.equal(reactivated.customer.isActive, true);

  pass("Customer reactivated successfully");

  assert.equal(
    await Session.countDocuments({
      user: customerId,
      revokedAt: null,
    }),

    0,
  );

  pass("Reactivation did not restore revoked sessions");

  await createSession(customerId);

  const revoked = await service.revokeCustomerSessions({
    adminId,
    customerId,
    reason: "Automated session revocation test",
  });

  assert.equal(revoked.revokedSessions, 1);

  pass("Administrative session revocation successful");

  const logs = await AdminAuditLog.find({
    targetId: customerId,
  });

  assert.equal(logs.length, 3);

  assert.ok(logs.every((log) => String(log.admin) === String(adminId)));

  pass("Administrative audit logs recorded");

  await assert.rejects(
    () =>
      service.updateCustomerStatus({
        adminId,
        customerId: adminId,
        isActive: false,
        reason: "Protected administrator test",
      }),

    (error) => error.statusCode === 404,
  );

  pass("Customer management cannot suspend administrators");

  console.log(`\nALL ${passed} ADMIN SERVICE TESTS PASSED!`);
};

const cleanup = async () => {
  if (mongoose.connection.readyState !== 1) {
    return;
  }

  if (customerId) {
    await AdminAuditLog.deleteMany({
      targetId: customerId,
    });

    await Session.deleteMany({
      user: customerId,
    });

    await Transaction.deleteMany({
      user: customerId,
    });

    await Wallet.deleteMany({
      user: customerId,
    });

    await User.deleteOne({
      _id: customerId,
    });
  }

  if (adminId) {
    await User.deleteOne({
      _id: adminId,
    });
  }

  console.log("Test records cleaned up");
};

(async () => {
  try {
    await run();
  } catch (error) {
    console.error("TEST FAILED:", error.message);

    process.exitCode = 1;
  } finally {
    try {
      await cleanup();
    } catch (error) {
      console.error("Test cleanup failed");
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
})();
