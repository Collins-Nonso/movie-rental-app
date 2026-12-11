
const User = require("../models/User");
const {
  generateAccessToken,
} = require("../utils/tokenUtils");

// POST /api/v1/auth/register
// Register a new customer.
const register = async (req, res, next) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phone,
      password,
    } = req.body;

    // Check whether the email is already registered.
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered",
      });
    }

    // Create a customer account.
    const user = await User.create({
      firstName,
      lastName,
      email,
      phone,
      password,
      role: "customer",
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
// Authenticate an existing user.
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Find the user and explicitly retrieve the password hash.
    const user = await User.findOne({ email })
      .select("+password");

    // Reject nonexistent accounts.
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Compare the supplied password with the stored hash.
    const isPasswordValid =
      await user.comparePassword(password);

    // Reject incorrect passwords.
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Prevent inactive accounts from logging in.
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Account is inactive",
      });
    }

    // Generate a signed JWT access token.
    const accessToken = generateAccessToken(user);

    // Prevent caching of authentication responses.
    res.set("Cache-Control", "no-store");

    // Return the token and permitted user information.
    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        accessToken,
        tokenType: "Bearer",
        user: {
          id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          isActive: user.isActive,
          wallet: user.wallet,
        },
      },
    });
  } catch (error) {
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


module.exports = {
  register,
  login,
  getMe,
  adminCheck,
};
