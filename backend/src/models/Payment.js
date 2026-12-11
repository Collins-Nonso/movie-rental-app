const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    wallet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
    },

    provider: {
      type: String,
      enum: ["OPay", "Paystack", "Monnify"],
      required: true,
    },

    environment: {
      type: String,
      enum: ["sandbox", "production"],
      required: true,
      immutable: true,
    },

    type: {
      type: String,
      enum: ["deposit", "withdrawal"],
      required: true,
    },

    reference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      immutable: true,
    },

    providerReference: {
      type: String,
      default: null,
    },

    amountKobo: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
      validate: Number.isSafeInteger,
    },

    currency: {
      type: String,
      enum: ["NGN"],
      default: "NGN",
      immutable: true,
    },

    status: {
      type: String,
      enum: [
        "initializing",
        "pending",
        "successful",
        "failed",
        "cancelled",
        "unknown",
        "reversed",
      ],
      default: "initializing",
    },

    providerStatus: {
      type: String,
      default: null,
    },

    checkoutUrl: {
      type: String,
      default: null,
      select: false,
    },

    transaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },

    failureReason: {
      type: String,
      default: null,
      maxlength: 250,
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    settledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index(
  {
    provider: 1,
    environment: 1,
    providerReference: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      providerReference: { $type: "string" },
    },
  }
);

paymentSchema.index({
  user: 1,
  createdAt: -1,
});

paymentSchema.index({
  status: 1,
  createdAt: 1,
});

module.exports = mongoose.model(
  "Payment",
  paymentSchema
);