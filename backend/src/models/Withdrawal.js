const mongoose = require("mongoose");

const withdrawalSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    wallet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
      immutable: true,
    },

    provider: {
      type: String,
      enum: ["OPay", "Paystack", "Monnify"],
      required: true,
      immutable: true,
    },

    environment: {
      type: String,
      enum: ["sandbox", "production"],
      required: true,
      immutable: true,
    },

    reference: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
    },

    idempotencyKey: {
      type: String,
      required: true,
      immutable: true,
    },

    amountKobo: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
      immutable: true,
    },

    currency: {
      type: String,
      enum: ["NGN"],
      default: "NGN",
      immutable: true,
    },

    beneficiary: {
      bankCode: {
        type: String,
        required: true,
        immutable: true,
      },

      accountNumber: {
        type: String,
        required: true,
        match: /^\d{10}$/,
        immutable: true,
        select: false,
      },

      accountName: {
        type: String,
        required: true,
        immutable: true,
        select: false,
      },
    },

    status: {
      type: String,
      enum: [
        "reserved",
        "processing",
        "pending",
        "successful",
        "failed",
        "unknown",
        "reversed",
      ],
      default: "reserved",
    },

    providerReference: {
      type: String,
      default: null,
    },

    providerStatus: {
      type: String,
      default: null,
    },

    debitTransaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },

    reversalTransaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },

    submittedAt: {
      type: Date,
      default: null,
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

withdrawalSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true }
);

withdrawalSchema.index(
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

withdrawalSchema.index({
  user: 1,
  createdAt: -1,
});

withdrawalSchema.index({
  status: 1,
  updatedAt: 1,
});

module.exports = mongoose.model(
  "Withdrawal",
  withdrawalSchema
);