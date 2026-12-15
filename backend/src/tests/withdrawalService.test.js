require("dotenv").config();

require("node:dns").setServers([
  "8.8.8.8",
  "8.8.4.4",
]);

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const connectDB = require("../config/database");

const User = require("../models/User");
const Wallet = require("../models/Wallet");
const Transaction = require("../models/Transaction");
const Withdrawal = require("../models/Withdrawal");

const {
  ensureCustomerWallet,
} = require("../services/walletService");

const {
  creditWallet,
} = require("../services/transactionService");

const {
  reserveWithdrawal,
  claimWithdrawal,
  markWithdrawalUnknown,
} = require("../services/payments/withdrawalService");

const {
  applyVerifiedPayout,
} = require(
  "../services/payments/payoutSettlementService"
);

let userId;
let passed = 0;

const pass = (message) => {
  passed++;
  console.log(`PASS: ${message}`);
};

const getBalance = async () => {
  const wallet = await Wallet.findOne({
    user: userId,
  });

  return wallet.balanceKobo;
};

const beneficiary = {
  bankCode: "000",
  accountNumber: "0000000000",
  accountName: "Simulated Test Beneficiary",
};

const run = async () => {
  try {
    if (
      process.env.PAYMENT_ENV !== "sandbox" ||
      process.env.NODE_ENV !== "development"
    ) {
      throw new Error(
        "Tests require development sandbox environment"
      );
    }

    await connectDB();

    for (const model of [
      User,
      Wallet,
      Transaction,
      Withdrawal,
    ]) {
      await model.init();
      await model.createIndexes();
    }

    const user = await User.create({
      firstName: "Withdrawal",
      lastName: "Test",
      email: `withdrawal-${crypto.randomUUID()}@example.com`,
      password: `Test-${crypto.randomUUID()}!`,
      role: "customer",
    });

    userId = user._id;

    await ensureCustomerWallet(userId);

    await creditWallet({
      userId,
      amountKobo: 500000,
      type: "deposit",
      reference: `TEST-${crypto.randomUUID()}`,
      provider: "internal",
      description: "Withdrawal test funding",
    });

    assert.equal(await getBalance(), 500000);

    pass("Test wallet funded");

    const options = {
      userId,
      amountKobo: 100000,
      idempotencyKey: crypto.randomUUID(),
      beneficiary,
    };

    const first = await reserveWithdrawal(options);

    assert.equal(
      first.withdrawal.status,
      "reserved"
    );

    assert.equal(await getBalance(), 400000);

    pass("Withdrawal funds reserved");

    const retry = await reserveWithdrawal(options);

    assert.equal(retry.replayed, true);

    assert.equal(
      retry.withdrawal._id.toString(),
      first.withdrawal._id.toString()
    );

    assert.equal(await getBalance(), 400000);

    pass("Duplicate withdrawal does not debit again");

    await assert.rejects(
      () =>
        reserveWithdrawal({
          ...options,
          amountKobo: 200000,
        }),
      (error) => error.statusCode === 409
    );

    pass("Idempotency amount conflict rejected");

    await assert.rejects(
      () =>
        reserveWithdrawal({
          ...options,
          idempotencyKey: crypto.randomUUID(),
          amountKobo: 900000,
        }),
      (error) => error.statusCode === 409
    );

    pass("Insufficient balance rejected");

    const reference = first.withdrawal.reference;

    const claimed = await claimWithdrawal(reference);

    assert.equal(claimed.status, "processing");

    assert.equal(
      await claimWithdrawal(reference),
      null
    );

    pass("Duplicate payout submission claim rejected");

    await markWithdrawalUnknown(reference);

    assert.equal(await getBalance(), 400000);

    pass("Unknown payout retains reserved funds");

    const verified = {
      reference,
      amountKobo: 100000,
      currency: "NGN",
      providerReference: `MOCK-${crypto.randomUUID()}`,
      providerStatus: "MOCK_PENDING",
      status: "pending",
    };

    await applyVerifiedPayout({
      reference,
      verified,
    });

    assert.equal(await getBalance(), 400000);

    pass("Pending payout retains reserved funds");

    await assert.rejects(
      () =>
        applyVerifiedPayout({
          reference,
          verified: {
            ...verified,
            amountKobo: 1,
          },
        }),
      (error) => error.statusCode === 409
    );

    pass("Payout amount mismatch rejected");

    await applyVerifiedPayout({
      reference,
      verified: {
        ...verified,
        status: "successful",
        providerStatus: "MOCK_SUCCESS",
      },
    });

    assert.equal(await getBalance(), 400000);

    pass("Successful payout does not debit twice");

    const second = await reserveWithdrawal({
      ...options,
      idempotencyKey: crypto.randomUUID(),
    });

    const secondReference =
      second.withdrawal.reference;

    assert.equal(await getBalance(), 300000);

    await claimWithdrawal(secondReference);

    const failure = {
      reference: secondReference,
      amountKobo: 100000,
      currency: "NGN",
      providerReference: `MOCK-${crypto.randomUUID()}`,
      providerStatus: "MOCK_FAILED",
      status: "failed",
      finalFailure: true,
    };

    await assert.rejects(
      () =>
        applyVerifiedPayout({
          reference: secondReference,
          verified: {
            ...failure,
            finalFailure: false,
          },
        }),
      (error) => error.statusCode === 409
    );

    assert.equal(await getBalance(), 300000);

    pass("Unconfirmed failure cannot reverse funds");

    const reversals = await Promise.all(
      Array.from({ length: 3 }, () =>
        applyVerifiedPayout({
          reference: secondReference,
          verified: failure,
        })
      )
    );

    assert.equal(
      reversals.filter((r) => !r.replayed).length,
      1
    );

    assert.equal(await getBalance(), 400000);

    pass("Concurrent failure reversal credited once");

    const refundCount =
      await Transaction.countDocuments({
        user: userId,
        reference: `REV-${secondReference}`,
      });

    assert.equal(refundCount, 1);

    pass("Exactly one reversal transaction");

    const concurrentOptions = {
      ...options,
      idempotencyKey: crypto.randomUUID(),
      amountKobo: 200000,
    };

    const concurrent = await Promise.all([
      reserveWithdrawal(concurrentOptions),
      reserveWithdrawal(concurrentOptions),
    ]);

    assert.equal(
      concurrent[0].withdrawal._id.toString(),
      concurrent[1].withdrawal._id.toString()
    );

    assert.equal(await getBalance(), 200000);

    pass("Concurrent withdrawal reserved once");

    const withdrawalCount =
      await Withdrawal.countDocuments({
        user: userId,
      });

    assert.equal(withdrawalCount, 3);

    pass("Withdrawal record consistency");

    console.log(
      `\nALL ${passed} WITHDRAWAL TESTS PASSED!`
    );
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    if (userId) {
      await Withdrawal.deleteMany({ user: userId });
      await Transaction.deleteMany({ user: userId });
      await Wallet.deleteMany({ user: userId });
      await User.deleteOne({ _id: userId });

      console.log("Test records cleaned up");
    }

    await mongoose.disconnect();
  }
};

run();