require("dotenv").config();

const dns = require("node:dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");

const connectDB = require("../config/database");

const {
  expireRentals,
} = require("../services/rentalService");

const run = async () => {
  try {
    await connectDB();

    const expired = await expireRentals();

    console.log(
      `Rentals expired: ${expired}`
    );

    console.log(
      "Rental expiration completed!"
    );
  } catch (error) {
    console.error(
      "Rental expiration failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();