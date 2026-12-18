const mongoose = require("mongoose");

const adminAuditLogSchema = new mongoose.Schema(
  {
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    action: {
      type: String,
      enum: [
        "CUSTOMER_SUSPENDED",
        "CUSTOMER_REACTIVATED",
        "CUSTOMER_SESSIONS_REVOKED",
        "WALLET_SUSPENDED",
        "WALLET_REACTIVATED",
        "DEPOSIT_VERIFICATION_REQUESTED",
        "WITHDRAWAL_VERIFICATION_REQUESTED",
        "REPORT_EXPORTED"
      ],
      required: true,
      immutable: true,
    },

    targetType: {
      type: String,
      enum: ["User", "Wallet", "Payment", "Withdrawal", "Report"],
      required: true,
      immutable: true,
    },

    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },

    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 250,
      immutable: true,
    },

    previousState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },

    newState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },

    metadata: {
      revokedSessions: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
  },

  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },

    versionKey: false,
  },
);

adminAuditLogSchema.index({
  admin: 1,
  createdAt: -1,
});

adminAuditLogSchema.index({
  targetType: 1,
  targetId: 1,
  createdAt: -1,
});

adminAuditLogSchema.index({
  action: 1,
  createdAt: -1,
});

module.exports = mongoose.model(
  "AdminAuditLog",
  adminAuditLogSchema
);