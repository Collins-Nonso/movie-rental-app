const mongoose = require("mongoose");
const crypto = require("node:crypto");

const User = require("../models/User");
const Movie = require("../models/Movie");
const Wallet = require("../models/Wallet");
const Rental = require("../models/Rental");
const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");

const {
  debitWallet,
  generateReference,
} = require("./transactionService");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const generateInvoiceNumber = () => {
  const date = new Date()
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, "");

  return `INV-${date}-${crypto.randomUUID().toUpperCase()}`;
};

const expireRentals = async (
  userId = null,
  dbSession = null
) => {
  const filter = {
    status: "active",
    endDate: { $lte: new Date() },
  };

  if (userId) {
    filter.user = userId;
  }

  const options = dbSession
    ? { session: dbSession }
    : {};

  const result = await Rental.updateMany(
    filter,
    {
      $set: {
        status: "expired",
      },
    },
    options
  );

  return result.modifiedCount;
};

const getExistingCheckout = async (
  userId,
  movieId,
  checkoutReference,
  dbSession = null
) => {
  const rental = await Rental.findOne({
    user: userId,
    checkoutReference,
  }).session(dbSession);

  if (!rental) {
    return null;
  }

  if (
    rental.movie.toString() !== movieId.toString()
  ) {
    throw createError(
      "Checkout reference already used for another movie",
      409
    );
  }

  const invoice = await Invoice.findOne({
    rental: rental._id,
    user: userId,
  }).session(dbSession);

  const transaction = rental.transaction
    ? await Transaction.findOne({
        _id: rental.transaction,
        user: userId,
      }).session(dbSession)
    : null;

  if (
    !invoice ||
    (rental.transaction && !transaction)
  ) {
    throw createError(
      "Checkout record is incomplete",
      500
    );
  }

  return {
    rental,
    invoice,
    transaction,
    replayed: true,
  };
};

const checkoutMovie = async ({
  userId,
  movieId,
  checkoutReference,
}) => {
  if (
    typeof checkoutReference !== "string" ||
    !/^[a-zA-Z0-9_-]{16,100}$/.test(
      checkoutReference
    )
  ) {
    throw createError(
      "Invalid checkout reference",
      400
    );
  }

  try {
    return await mongoose.connection.transaction(
      async (dbSession) => {
        const user = await User.findOne({
          _id: userId,
          role: "customer",
          isActive: true,
        }).session(dbSession);

        if (!user) {
          throw createError(
            "Active customer not found",
            404
          );
        }

        await expireRentals(userId, dbSession);

        // Return the original checkout on a retry.
        const existing = await getExistingCheckout(
          userId,
          movieId,
          checkoutReference,
          dbSession
        );

        if (existing) {
          return existing;
        }

        const movie = await Movie.findOne({
          _id: movieId,
          isDeleted: { $ne: true },
          isPublished: true,
          isAvailable: true,
        }).session(dbSession);

        if (!movie) {
          throw createError(
            "Movie is unavailable for rental",
            404
          );
        }

        const activeRental = await Rental.findOne({
          user: userId,
          movie: movieId,
          status: "active",
        }).session(dbSession);

        if (activeRental) {
          throw createError(
            "You already have an active rental for this movie",
            409
          );
        }

        const price = movie.rentalPriceKobo;
        const duration = movie.rentalDurationHours;

        if (
          !Number.isSafeInteger(price) ||
          price < 0 ||
          !Number.isSafeInteger(duration) ||
          duration <= 0
        ) {
          throw createError(
            "Invalid movie rental configuration",
            500
          );
        }

        const wallet = await Wallet.findOne({
          user: userId,
          currency: "NGN",
        }).session(dbSession);

        if (!wallet) {
          throw createError(
            "Wallet not found",
            404
          );
        }

        if (wallet.status !== "active") {
          throw createError(
            "Wallet is not active",
            403
          );
        }

        const startDate = new Date();

        const endDate = new Date(
          startDate.getTime() +
            duration * 60 * 60 * 1000
        );

        if (
          !Number.isFinite(endDate.getTime())
        ) {
          throw createError(
            "Invalid rental duration",
            500
          );
        }

        let transaction = null;

        if (price > 0) {
          const payment = await debitWallet(
            {
              userId,
              amountKobo: price,
              type: "rental_payment",
              reference: generateReference("RENT"),
              provider: "internal",
              description: `Movie rental: ${movie.title}`,
            },
            dbSession
          );

          transaction = payment.transaction;
        }

        const [rental] = await Rental.create(
          [
            {
              user: userId,
              movie: movie._id,
              movieTitle: movie.title,
              checkoutReference,
              transaction: transaction?._id || null,
              rentalPriceKobo: price,
              currency: "NGN",
              rentalDurationHours: duration,
              startDate,
              endDate,
              status: "active",
            },
          ],
          {
            session: dbSession,
          }
        );

        const [invoice] = await Invoice.create(
          [
            {
              invoiceNumber: generateInvoiceNumber(),
              user: userId,
              rental: rental._id,
              transaction: transaction?._id || null,
              description: `Movie rental: ${movie.title}`,
              amountKobo: price,
              currency: "NGN",
              status: "paid",
              paidAt: startDate,
              issuedAt: startDate,
            },
          ],
          {
            session: dbSession,
          }
        );

        return {
          rental,
          invoice,
          transaction,
          replayed: false,
        };
      }
    );
  } catch (error) {
    // Handle simultaneous checkout requests.
    if (error.code === 11000) {
      const existing = await getExistingCheckout(
        userId,
        movieId,
        checkoutReference
      );

      if (existing) {
        return existing;
      }

      if (
        error.keyPattern?.user &&
        error.keyPattern?.movie
      ) {
        throw createError(
          "An active rental already exists",
          409
        );
      }
    }

    throw error;
  }
};

module.exports = {
  checkoutMovie,
  expireRentals,
  generateInvoiceNumber,
};