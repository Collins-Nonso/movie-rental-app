
const User = require("../models/User");
const Session = require("../models/Session");
const mongoose = require("mongoose");
const {
  ensureCustomerWallet,
} = require("../services/walletService");
const {
  generateAccessToken,
} = require("../utils/tokenUtils");

const {
  createSession,
  rotateRefreshToken,
  revokeSession,
} = require("../services/sessionService");

// const jwtConfig = require("../config/jwt");
const jwt = require("jsonwebtoken");


// Return only permitted user information.
const serializeUser = (user) => ({
  id: user._id,
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  phone: user.phone,
  avatarRevision: user.avatarRevision || null,
  role: user.role,
  isActive: user.isActive,
  wallet: user.wallet,
});

// Build a consistent authentication response.
const buildTokenResponse = (user, session) => {
  const accessToken = generateAccessToken(
    user,
    session.sessionId
  );

  const decoded = jwt.decode(accessToken);

  return {
    accessToken,
    refreshToken: session.refreshToken,
    tokenType: "Bearer",
    expiresIn: decoded.exp - decoded.iat,
    sessionExpiresAt: session.expiresAt,
    user: serializeUser(user),
  };
};


// POST /api/v1/auth/register
// Register a new customer.
const register = async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, password } = req.body;

    // Check whether the email is already registered.
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered",
      });
    }

    // Create a customer account.
    const user = await mongoose.connection.transaction(async (dbSession) => {
      const [newUser] = await User.create(
        [
          {
            firstName,
            lastName,
            email,
            phone,
            password,
            role: "customer",
          },
        ],
        {
          session: dbSession,
        },
      );

      const wallet = await ensureCustomerWallet(newUser._id, dbSession);

      newUser.wallet = wallet._id;

      return newUser;
    });

    // Return only permitted user information.
    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
  avatarRevision: user.avatarRevision || null,
        role: user.role,
        isActive: user.isActive,
        wallet: user.wallet,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    // Handle duplicate email errors from MongoDB.
    if (error.code === 11000 && error.keyPattern?.email) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered",
      });
    }

    next(error);
  }
};



// POST /api/v1/auth/login
// Authenticate a user and create a session.
const login = async (req, res, next) => {
  let session;

  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email })
      .select("+password");

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const isPasswordValid =
      await user.comparePassword(password);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Account is inactive",
      });
    }

    // Create a persistent authentication session.
    session = await createSession(
      user._id,
      req.get("User-Agent") || null
    );

    // Generate the authentication response.
    const tokenData = buildTokenResponse(
      user,
      session
    );

    // Prevent caching of sensitive credentials.
    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: tokenData,
    });
  } catch (error) {
    // Revoke an orphaned session if login fails
    // after the session has been created.
    if (session?.sessionId) {
      try {
        await revokeSession(
          session.sessionId,
          "security_action"
        );
      } catch (cleanupError) {
        console.error(
          "Login session cleanup failed"
        );
      }
    }

    next(error);
  }
};



// POST /api/v1/auth/refresh
// Rotate a refresh token and issue a new token pair.
const refresh = async (req, res, next) => {
  let session;

  try {
    const { refreshToken } = req.body;

    // Validate and rotate the refresh token.
    session = await rotateRefreshToken(
      refreshToken
    );

    // Generate a new access token linked
    // to the existing session.
    const tokenData = buildTokenResponse(
      session.user,
      session
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Token refreshed successfully",
      data: tokenData,
    });
  } catch (error) {
    // If rotation succeeded but token issuance
    // failed, revoke the affected session.
    if (session?.sessionId) {
      try {
        await revokeSession(
          session.sessionId,
          "security_action"
        );
      } catch (cleanupError) {
        console.error(
          "Refresh session cleanup failed"
        );
      }
    }

    if (
      error.statusCode === 401 ||
      error.statusCode === 403
    ) {
      res.set("Cache-Control", "no-store");

      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  }
};


// GET /api/v1/auth/me
// Retrieve the currently authenticated user's profile.
const getMe = async (req, res, next) => {
  try {
    const user = req.user;

    // Prevent caching of personal account information.
    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "User profile retrieved successfully",
      data: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
  avatarRevision: user.avatarRevision || null,
        role: user.role,
        isActive: user.isActive,
        wallet: user.wallet,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};


// GET /api/v1/auth/admin-check
// Verify administrator access.
const adminCheck = (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.status(200).json({
    success: true,
    message: "Administrator access granted",
    data: {
      id: req.user._id,
      firstName: req.user.firstName,
      lastName: req.user.lastName,
      email: req.user.email,
      role: req.user.role,
    },
  });
};


// POST /api/v1/auth/logout
const logout = async (req, res, next) => {
  try {
    await Session.updateOne(
      {
        _id: req.session._id,
        user: req.user._id,
        revokedAt: null,
      },
      {
        $set: {
          revokedAt: new Date(),
          revokedReason: "logout",
        },
      },
      { runValidators: true }
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/v1/auth/logout-all
const logoutAll = async (req, res, next) => {
  try {
    const now = new Date();

    const result = await Session.updateMany(
      {
        user: req.user._id,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          revokedAt: now,
          revokedReason: "logout_all",
        },
      },
      { runValidators: true }
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Logged out from all devices",
      data: {
        revokedSessions: result.modifiedCount,
      },
    });
  } catch (error) {
    next(error);
  }
};


module.exports = {
  register,
  login,
  refresh,
  getMe,
  adminCheck,
  logout,
  logoutAll,
};
