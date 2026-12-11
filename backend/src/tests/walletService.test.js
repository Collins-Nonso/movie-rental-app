require("dotenv").config();

const dns = require("node:dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const connectDB = require("../config/database");

const User = require("../models/User");
const Wallet = require("../models/Wallet");
const Transaction = require("../models/Transaction");

const {
  ensureCustomerWallet,
} = require("../services/walletService");

const {
  creditWallet,
  debitWallet,
  generateReference,
} = require("../services/transactionService");

let testUserId;

let passed = 0;

const pass = (message) => {
  passed++;
  console.log(`PASS: ${message}`);
};

const getBalance = async () => {
  const wallet = await Wallet.findOne({
    user: testUserId,
  });

  return wallet.balanceKobo;
};

const runTests = async () => {
  try {
    await connectDB();

    await User.init();
    await Wallet.init();
    await Transaction.init();

    const user = await User.create({
      firstName: "Wallet",
      lastName: "Test",
      email: `wallet-${crypto.randomUUID()}@example.com`,
      password: crypto.randomBytes(24).toString("hex"),
      role: "customer",
    });

    testUserId = user._id;

    // 1. Wallet creation.
    const wallet = await ensureCustomerWallet(
      testUserId
    );

    assert.equal(wallet.balanceKobo, 0);
    assert.equal(wallet.currency, "NGN");

    pass("Automatic wallet creation");

    // 2. User-wallet relationship.
    const updatedUser = await User.findById(
      testUserId
    );

    assert.equal(
      updatedUser.wallet.toString(),
      wallet._id.toString()
    );

    pass("User-wallet relationship");

    // 3. Duplicate wallet protection.
    const existingWallet =
      await ensureCustomerWallet(testUserId);

    assert.equal(
      existingWallet._id.toString(),
      wallet._id.toString()
    );

    assert.equal(
      await Wallet.countDocuments({
        user: testUserId,
      }),
      1
    );

    pass("Duplicate wallet protection");

    // 4. Deposit N5,000.
    const depositReference =
      generateReference("DEP");

    const deposit = await creditWallet({
      userId: testUserId,
      amountKobo: 500000,
      type: "deposit",
      reference: depositReference,
      description: "Automated test deposit",
    });

    assert.equal(
      deposit.wallet.balanceKobo,
      500000
    );

    pass("Wallet credit");

    // 5. Successful transaction record.
    assert.equal(
      deposit.transaction.status,
      "successful"
    );

    assert.equal(
      deposit.transaction.amountKobo,
      500000
    );

    pass("Deposit transaction recorded");

    // 6. Duplicate transaction.
    await assert.rejects(
      () =>
        creditWallet({
          userId: testUserId,
          amountKobo: 500000,
          type: "deposit",
          reference: depositReference,
        }),
      (error) => error.statusCode === 409
    );

    assert.equal(await getBalance(), 500000);

    pass("Duplicate credit rejected");

    // 7. Debit N1,500.
    const debit = await debitWallet({
      userId: testUserId,
      amountKobo: 150000,
      type: "rental_payment",
      reference: generateReference("RENT"),
      description: "Automated rental payment",
    });

    assert.equal(
      debit.wallet.balanceKobo,
      350000
    );

    pass("Wallet debit");

    // 8. Insufficient balance.
    await assert.rejects(
      () =>
        debitWallet({
          userId: testUserId,
          amountKobo: 400000,
          type: "rental_payment",
          reference: generateReference(),
        }),
      (error) => error.statusCode === 409
    );

    assert.equal(await getBalance(), 350000);

    pass("Insufficient balance rejected");

    // 9. Invalid amounts.
    for (const amountKobo of [
      0,
      -100,
      10.5,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      await assert.rejects(
        () =>
          creditWallet({
            userId: testUserId,
            amountKobo,
            type: "deposit",
            reference: generateReference(),
          }),
        (error) => error.statusCode === 400
      );
    }

    pass("Invalid amounts rejected");

    // 10. Suspended wallet.
    await Wallet.updateOne(
      { user: testUserId },
      { $set: { status: "suspended" } }
    );

    await assert.rejects(
      () =>
        debitWallet({
          userId: testUserId,
          amountKobo: 10000,
          type: "rental_payment",
          reference: generateReference(),
        }),
      (error) => error.statusCode === 403
    );

    await Wallet.updateOne(
      { user: testUserId },
      { $set: { status: "active" } }
    );

    pass("Suspended wallet rejected");

    // 11. Atomic rollback.
    const rollbackReference =
      generateReference("ROLLBACK");

    await assert.rejects(
      () =>
        mongoose.connection.transaction(
          async (dbSession) => {
            await creditWallet(
              {
                userId: testUserId,
                amountKobo: 100000,
                type: "deposit",
                reference: rollbackReference,
              },
              dbSession
            );

            throw new Error("Intentional rollback");
          }
        ),
      /Intentional rollback/
    );

    assert.equal(await getBalance(), 350000);

    assert.equal(
      await Transaction.countDocuments({
        reference: rollbackReference,
      }),
      0
    );

    pass("Atomic transaction rollback");

    // 12. Concurrent debit protection.
    const results = await Promise.allSettled([
      debitWallet({
        userId: testUserId,
        amountKobo: 250000,
        type: "rental_payment",
        reference: generateReference(),
      }),

      debitWallet({
        userId: testUserId,
        amountKobo: 250000,
        type: "rental_payment",
        reference: generateReference(),
      }),
    ]);

    assert.equal(
      results.filter(
        (result) => result.status === "fulfilled"
      ).length,
      1
    );

    assert.equal(
      results.filter(
        (result) =>
          result.status === "rejected" &&
          result.reason.statusCode === 409
      ).length,
      1
    );

    assert.equal(await getBalance(), 100000);

    pass("Concurrent debit protection");

    // 13. Transaction history.
    const transactions = await Transaction.find({
      user: testUserId,
    });

    assert.equal(transactions.length, 3);

    pass("Transaction history accuracy");

    // 14. Existing wallet balance preserved.
    await ensureCustomerWallet(testUserId);

    assert.equal(await getBalance(), 100000);

    pass("Existing balance preserved");

    console.log(
      `\nALL ${passed} WALLET TESTS PASSED!`
    );
  } catch (error) {
    console.error("TEST FAILED:", error.message);

    process.exitCode = 1;
  } finally {
    try {
      if (testUserId) {
        await Transaction.deleteMany({
          user: testUserId,
        });

        await Wallet.deleteMany({
          user: testUserId,
        });

        await User.deleteOne({
          _id: testUserId,
        });

        console.log("Test records cleaned up");
      }
    } finally {
      await mongoose.disconnect();
    }
  }
};

runTests();