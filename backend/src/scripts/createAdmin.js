
require("dotenv").config();

const dns = require("node:dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");
const connectDB = require("../config/database");
const User = require("../models/User");

const {
  registerSchema,
} = require("../validators/authValidator");

const createAdmin = async () => {
  try {
    // Read temporary provisioning credentials.
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
      throw new Error(
        "ADMIN_EMAIL and ADMIN_PASSWORD are required"
      );
    }

    // Reuse the existing registration validation.
    const { error, value } = registerSchema.validate(
      {
        firstName: "System",
        lastName: "Administrator",
        email,
        password,
        confirmPassword: password,
      },
      {
        abortEarly: false,
        allowUnknown: false,
      }
    );

    if (error) {
      throw new Error(
        error.details
          .map((detail) => detail.message)
          .join("; ")
      );
    }

    // Connect to MongoDB.
    await connectDB();

    // Ensure the unique email index is available.
    await User.init();

    // Do not overwrite or promote existing accounts.
    const existingUser = await User.findOne({
      email: value.email,
    });

    if (existingUser) {
      throw new Error(
        "An account with this email already exists"
      );
    }

    // Create the administrator using the User model.
    const admin = await User.create({
      firstName: value.firstName,
      lastName: value.lastName,
      email: value.email,
      password: value.password,
      role: "admin",
      isActive: true,
    });

    // Display only non-sensitive information.
    console.log("Administrator created successfully!");

    console.log({
      id: admin._id.toString(),
      firstName: admin.firstName,
      lastName: admin.lastName,
      email: admin.email,
      role: admin.role,
      isActive: admin.isActive,
    });
  } catch (error) {
    console.error(
      "Administrator creation failed:",
      error.code === 11000
        ? "Email is already registered"
        : error.message
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

createAdmin();
