const express = require("express");

const {
  updateProfile,
} = require("../controllers/userController");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const validate = require("../middleware/validate");

const {
  updateProfileSchema,
} = require("../validators/userValidator");

const router = express.Router();

router.patch(
  "/me",
  authenticate,
  authorize("customer", "admin"),
  validate(updateProfileSchema),
  updateProfile
);

module.exports = router;