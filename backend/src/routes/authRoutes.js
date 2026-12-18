
const express = require("express");

const {
  register,
  login,
  refresh,
  getMe,
  adminCheck,
  logout,
  logoutAll,
} = require("../controllers/authController");

const { rateLimit } = require("express-rate-limit");

const validate = require("../middleware/validate");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const {
  registerSchema,
  loginSchema,
  refreshSchema,
} = require("../validators/authValidator");

const router = express.Router();

const authAttemptLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many authentication attempts"
    }
});

// Public: Register a customer.
router.post(
  "/register",
  authAttemptLimiter,
  validate(registerSchema),
  register
);

// Public: Authenticate a user.
router.post(
  "/login",
  authAttemptLimiter,
  validate(loginSchema),
  login
);

// Refresh-token authenticated endpoint.
router.post(
  "/refresh",
  authAttemptLimiter,
  validate(refreshSchema),
  refresh
);

// Protected: Retrieve the authenticated user's profile.
router.get(
  "/me",
  authenticate,
  getMe
);

// Administrator-only development endpoint.
router.get(
  "/admin-check",
  authenticate,
  authorize("admin"),
  adminCheck
);

router.post("/logout", authenticate, logout);

router.post("/logout-all", authenticate, logoutAll);

module.exports = router;
