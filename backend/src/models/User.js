
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: [true, "First name is required"],
      trim: true,
      maxlength: [50, "First name cannot exceed 50 characters"],
    },

    lastName: {
      type: String,
      required: [true, "Last name is required"],
      trim: true,
      maxlength: [50, "Last name cannot exceed 50 characters"],
    },

    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
      default: null,
    },

    avatarRevision: { type: String, default: null },
    avatarImage: { type: Buffer, select: false },
    avatarMime: { type: String, select: false },
    pendingEmailChange: {
      type: new mongoose.Schema({ email: String, tokenHash: String, sessionId: String, expiresAt: Date, requestedAt: Date }, { _id: false }),
      select: false,
    },
    emailChangeAttemptAt: { type: Date, select: false },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must contain at least 8 characters"],
      select: false,
    },

    role: {
      type: String,
      enum: ["customer", "admin"],
      default: "customer",
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    wallet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Wallet",
      default: null,
    },
  },
  {
    timestamps: true,

    toJSON: {
      transform: function (doc, ret) {
        delete ret.password;
        delete ret.__v;
        delete ret.avatarImage; delete ret.avatarMime; delete ret.pendingEmailChange; delete ret.emailChangeAttemptAt;
        return ret;
      },
    },
  }
);

// Hash the password before saving a user.
userSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }

  if (Buffer.byteLength(this.password, "utf8") > 72) {
    throw new Error("Password exceeds bcrypt's 72-byte limit");
  }

  this.password = await bcrypt.hash(this.password, 12);
});

// Compare a supplied password with the stored hash.
userSchema.methods.comparePassword = async function (
  candidatePassword
) {
  return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model("User", userSchema);

module.exports = User;
