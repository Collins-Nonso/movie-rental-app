
const express = require("express");

const {
  register,
  login,
  getMe,
  adminCheck,
} = require("../controllers/authController");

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
} = require("../validators/authValidator");

const router = express.Router();

// Public: Register a customer.
router.post(
  "/register",
  validate(registerSchema),
  register
);

// Public: Authenticate a user.
router.post(
  "/login",
  validate(loginSchema),
  login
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

module.exports = router;
