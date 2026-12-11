require("dotenv").config();

require("node:dns").setServers([
  "8.8.8.8",
  "8.8.4.4",
]);

const mongoose = require("mongoose");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const connectDB = require("../config/database");

const User = require("../models/User");
const Wallet = require("../models/Wallet");
const Movie = require("../models/Movie");
const Rental = require("../models/Rental");
const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");

const {
  ensureCustomerWallet,
} = require("../services/walletService");

const {
  creditWallet,
  generateReference,
} = require("../services/transactionService");

const {
  checkoutMovie,
  expireRentals,
} = require("../services/rentalService");

let testUserId;
const movieIds = [];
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

const createMovie = async (
  title,
  price,
  published = true
) => {
  const movie = await Movie.create({
    title,
    description: "Temporary rental test movie",
    genres: ["Drama"],
    releaseYear: 2026,
    durationMinutes: 120,
    language: "English",
    rentalPriceKobo: price,
    rentalDurationHours: 48,
    isAvailable: true,
    isPublished: published,
  });

  movieIds.push(movie._id);

  return movie;
};

const checkout = (
  movieId,
  reference = crypto.randomUUID()
) => {
  return checkoutMovie({
    userId: testUserId,
    movieId,
    checkoutReference: reference,
  });
};

const runTests = async () => {
  try {
    await connectDB();

    for (const model of [
      User,
      Wallet,
      Movie,
      Rental,
      Invoice,
      Transaction,
    ]) {
      await model.init();
      await model.createIndexes();
    }

    const user = await User.create({
      firstName: "Rental",
      lastName: "Test",
      email: `rental-${crypto.randomUUID()}@example.com`,
      password: crypto.randomBytes(24).toString("hex"),
      role: "customer",
    });

    testUserId = user._id;

    await ensureCustomerWallet(testUserId);

    await creditWallet({
      userId: testUserId,
      amountKobo: 500000,
      type: "deposit",
      reference: generateReference("TEST"),
      description: "Development test funding",
    });

    assert.equal(await getBalance(), 500000);

    pass("Test customer funded");

    const movie = await createMovie(
      "Rental Test Movie",
      150000
    );

    const expensiveMovie = await createMovie(
      "Expensive Test Movie",
      900000
    );

    const hiddenMovie = await createMovie(
      "Unpublished Test Movie",
      100000,
      false
    );

    const freeMovie = await createMovie(
      "Free Test Movie",
      0
    );

    const reference = crypto.randomUUID();

    // 1. Successful checkout.
    const result = await checkout(
      movie._id,
      reference
    );

    assert.equal(
      result.rental.status,
      "active"
    );

    assert.equal(result.replayed, false);

    pass("Successful rental checkout");

    // 2. Wallet deduction.
    assert.equal(await getBalance(), 350000);

    pass("Correct wallet deduction");

    // 3. Transaction.
    assert.equal(
      result.transaction.type,
      "rental_payment"
    );

    assert.equal(
      result.transaction.status,
      "successful"
    );

    assert.equal(
      result.transaction.amountKobo,
      150000
    );

    pass("Rental payment recorded");

    // 4. Invoice.
    assert.equal(
      result.invoice.status,
      "paid"
    );

    assert.equal(
      result.invoice.amountKobo,
      150000
    );

    assert.equal(
      result.invoice.rental.toString(),
      result.rental._id.toString()
    );

    pass("Paid invoice generated");

    // 5. Rental duration.
    assert.equal(
      result.rental.endDate.getTime() -
        result.rental.startDate.getTime(),
      48 * 60 * 60 * 1000
    );

    pass("Correct rental duration");

    // 6. Idempotent retry.
    const retry = await checkout(
      movie._id,
      reference
    );

    assert.equal(retry.replayed, true);

    assert.equal(
      retry.rental._id.toString(),
      result.rental._id.toString()
    );

    assert.equal(await getBalance(), 350000);

    pass("Duplicate checkout does not debit again");

    // 7. Reference cannot be reused for another movie.
    await assert.rejects(
      () => checkout(expensiveMovie._id, reference),
      (error) => error.statusCode === 409
    );

    pass("Checkout reference conflict rejected");

    // 8. Duplicate active rental.
    await assert.rejects(
      () => checkout(movie._id),
      (error) => error.statusCode === 409
    );

    pass("Duplicate active rental rejected");

    // 9. Insufficient funds.
    await assert.rejects(
      () => checkout(expensiveMovie._id),
      (error) => error.statusCode === 409
    );

    assert.equal(await getBalance(), 350000);

    assert.equal(
      await Rental.countDocuments({
        user: testUserId,
        movie: expensiveMovie._id,
      }),
      0
    );

    pass("Insufficient balance rejected");

    // 10. Unpublished movie.
    await assert.rejects(
      () => checkout(hiddenMovie._id),
      (error) => error.statusCode === 404
    );

    pass("Unpublished movie rejected");

    // 11. Free rental.
    const freeRental = await checkout(
      freeMovie._id
    );

    assert.equal(
      freeRental.invoice.amountKobo,
      0
    );

    assert.equal(freeRental.transaction, null);

    assert.equal(await getBalance(), 350000);

    pass("Free rental without wallet debit");

    // 12. Expiration.
    await Rental.updateOne(
      { _id: result.rental._id },
      {
        $set: {
          startDate: new Date(
            Date.now() - 49 * 60 * 60 * 1000
          ),
          endDate: new Date(
            Date.now() - 60 * 60 * 1000
          ),
        },
      }
    );

    await expireRentals(testUserId);

    const expired = await Rental.findById(
      result.rental._id
    );

    assert.equal(expired.status, "expired");

    pass("Automatic rental expiration");

    // 13. Rent again after expiration.
    const renewed = await checkout(movie._id);

    assert.equal(
      renewed.rental.status,
      "active"
    );

    assert.equal(await getBalance(), 200000);

    pass("Rental renewal after expiration");

    // 14. Concurrent checkout protection.
    const concurrentMovie = await createMovie(
      "Concurrent Test Movie",
      50000
    );

    const concurrentReference =
      crypto.randomUUID();

    const results = await Promise.all([
      checkout(
        concurrentMovie._id,
        concurrentReference
      ),
      checkout(
        concurrentMovie._id,
        concurrentReference
      ),
    ]);

    assert.equal(
      results[0].rental._id.toString(),
      results[1].rental._id.toString()
    );

    assert.equal(
      results.filter((r) => r.replayed).length,
      1
    );

    assert.equal(await getBalance(), 150000);

    pass("Concurrent checkout debited only once");

    // 15. Verify financial records.
    assert.equal(
      await Rental.countDocuments({
        user: testUserId,
      }),
      4
    );

    assert.equal(
      await Invoice.countDocuments({
        user: testUserId,
      }),
      4
    );

    assert.equal(
      await Transaction.countDocuments({
        user: testUserId,
        type: "rental_payment",
      }),
      3
    );

    pass("Rental, invoice and payment consistency");

    console.log(
      `\nALL ${passed} RENTAL TESTS PASSED!`
    );
  } catch (error) {
    console.error(
      "TEST FAILED:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    try {
      if (testUserId) {
        await Invoice.deleteMany({
          user: testUserId,
        });

        await Rental.deleteMany({
          user: testUserId,
        });

        await Transaction.deleteMany({
          user: testUserId,
        });

        await Wallet.deleteMany({
          user: testUserId,
        });

        await User.deleteOne({
          _id: testUserId,
        });
      }

      if (movieIds.length > 0) {
        await Movie.deleteMany({
          _id: { $in: movieIds },
        });
      }

      console.log("Test records cleaned up");
    } catch (error) {
      console.error(
        "Cleanup failed:",
        error.message
      );

      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
};

runTests();