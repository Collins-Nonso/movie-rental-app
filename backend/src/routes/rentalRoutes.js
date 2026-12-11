const express = require("express");

const {
  checkout,
  getRentals,
  getRentalById,
} = require("../controllers/rentalController");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const validate = require("../middleware/validate");

const {
  checkoutSchema,
} = require("../validators/rentalValidator");

const router = express.Router();

router.use(
  authenticate,
  authorize("customer")
);

router.post(
  "/checkout",
  validate(checkoutSchema),
  checkout
);

router.get("/", getRentals);

router.get("/:id", getRentalById);

module.exports = router;