
const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    refreshTokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
      match: /^[a-f0-9]{64}$/,
    },

    usedTokenHashes: {
      type: [
        {
          type: String,
          match: /^[a-f0-9]{64}$/,
        },
      ],
      default: [],
      select: false,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    revokedReason: {
      type: String,
      enum: [
        "logout",
        "logout_all",
        "token_reuse",
        "account_inactive",
        "security_action",
        "admin_suspension",
        "admin_revocation",
      ],
      default: null,
    },

    userAgent: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

// Automatically remove expired sessions.
sessionSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

// Support efficient session queries.
sessionSchema.index({
  user: 1,
  revokedAt: 1,
});

// Support refresh token reuse detection.
sessionSchema.index({
  usedTokenHashes: 1,
});

const Session = mongoose.model(
  "Session",
  sessionSchema
);

module.exports = Session;
