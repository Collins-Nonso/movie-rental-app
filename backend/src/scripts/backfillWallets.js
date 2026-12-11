require("dotenv").config();

const dns = require("node:dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");

const connectDB = require("../config/database");
const User = require("../models/User");
const Wallet = require("../models/Wallet");

const {
  ensureCustomerWallet,
} = require("../services/walletService");

const backfillWallets = async () => {
  try {
    await connectDB();

    await Wallet.init();

    let processed = 0;

    const customers = User.find({
      role: "customer",
    })
      .select("_id")
      .cursor();

    for await (const customer of customers) {
      await ensureCustomerWallet(customer._id);

      processed++;

      console.log(
        `PASS: Wallet ensured for ${customer._id}`
      );
    }

    console.log(
      `Customers processed: ${processed}`
    );

    console.log("Wallet backfill completed!");
  } catch (error) {
    console.error(
      "Wallet backfill failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

backfillWallets();