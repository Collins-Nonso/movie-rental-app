const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const movieRoutes = require("./routes/movieRoutes");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const walletRoutes = require("./routes/walletRoutes");
const rentalRoutes = require("./routes/rentalRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const withdrawalRoutes = require(
  "./routes/withdrawalRoutes"
);
const adminRoutes = require("./routes/adminRoutes");

const streamingRoutes = require("./routes/streamingRoutes");

const app = express();

app.disable("x-powered-by");

// Security middleware
app.use(helmet());

// Cross-origin requests (development configuration)
app.use(cors());

// HTTP request logging
app.use(morgan("dev"));

// Parse incoming JSON requests
app.use(express.json({ limit: "10kb" }));

// Welcome route
app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Welcome to the Movie Rental Management System API",
        version: "1.0.0"
    });
});

// API health-check route
app.get("/api/v1/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Movie Rental API is running successfully",
        environment: process.env.NODE_ENV || "development",
        timestamp: new Date().toISOString()
    });
});

// Movie API routes
app.use("/api/v1/movies", movieRoutes);

// Authentication routes
app.use("/api/v1/auth", authRoutes);

app.use("/api/v1/users", userRoutes);

app.use("/api/v1/wallet", walletRoutes);

app.use("/api/v1/rentals", rentalRoutes);

app.use("/api/v1/invoices", invoiceRoutes);

app.use("/api/v1/payments", paymentRoutes);

app.use("/api/v1/webhooks", webhookRoutes);

app.use("/api/v1/withdrawals", withdrawalRoutes);

if (process.env.NODE_ENV === "development") {
  app.get("/payment/return", (req, res) => {
    res.send(
      "Checkout completed. Verify payment status."
    );
  });

  app.get("/payment/cancel", (req, res) => {
    res.send(
      "Checkout cancelled. Check payment status."
    );
  });
}

app.use("/api/v1/admin", adminRoutes);

app.use("/api/v1/streaming", streamingRoutes);
app.use("/api/v1/images", require("./routes/imageRoutes"));
app.use("/api/v1/account/email", require("./routes/emailChangeRoutes"));

app.use("/api/v1/engagement", require("./routes/engagementRoutes"));

app.use("/api/v1/operations", require("./routes/operationsRoutes"));

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`
    });
});

// Central error handler
app.use((err, req, res, next) => {
    console.error("Application Error:", err);

    res.status(err.status || 500).json({
        success: false,
        message: err.message || "Internal Server Error"
    });
});

module.exports = app;
