require("dotenv").config();
const MovieMedia = require("./models/MovieMedia");
const PlaybackProgress = require("./models/PlaybackProgress");
const Rental = require("./models/Rental");
const Invoice = require("./models/Invoice");
const Wallet = require("./models/Wallet");
const Transaction = require("./models/Transaction");
const Payment = require("./models/Payment");
const Withdrawal = require("./models/Withdrawal");
const {
  startPayoutReconciliationJob,
} = require(
  "./services/payments/payoutReconciliationJob"
);
const AdminAuditLog = require(
  "./models/AdminAuditLog"
);

const {
  expireRentals,
} = require("./services/rentalService");

const dns = require("node:dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const app = require("./app");
const connectDB = require("./config/database");

const PORT = process.env.PORT || 5000;

const startRentalExpirationJob = () => {
  let running = false;

  const run = async () => {
    if (running) return;

    running = true;

    await Payment.init();
    await Payment.createIndexes();

    try {
      const expired = await expireRentals();

      if (expired > 0) {
        console.log(
          `Rental expiration: ${expired} rentals expired`
        );
      }
    } catch (error) {
      console.error(
        "Rental expiration job failed:",
        error.message
      );
    } finally {
      running = false;
    }
  };

  void run();

  const timer = setInterval(
    run,
    60 * 1000
  );

  timer.unref();

  console.log(
    "Rental expiration job started"
  );
};

const startServer = async () => {
  try {
    // Connect to MongoDB before starting the server
    await connectDB();

    await Wallet.init();
    await Transaction.init();
    await Rental.init();
    await Invoice.init();

    await Wallet.createIndexes();
    await Transaction.createIndexes();
    await Rental.createIndexes();
    await Invoice.createIndexes();

    await Withdrawal.init();
    await Withdrawal.createIndexes();

    await AdminAuditLog.init();
    await AdminAuditLog.createIndexes();

    await MovieMedia.init();
    await PlaybackProgress.init();
    await PlaybackProgress.createIndexes();

    startRentalExpirationJob();

    startPayoutReconciliationJob();

    // Start the Express server
    app.listen(PORT, () => {
      console.log(`Movie Rental API running on port ${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
