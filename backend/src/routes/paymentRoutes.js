const express = require("express");

const {
  deposit,
  getPaymentDetails,
} = require("../controllers/paymentController");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const validate = require("../middleware/validate");

const {
  depositSchema,
} = require("../validators/paymentValidator");

const router = express.Router();

router.use(
  authenticate,
  authorize("customer")
);

router.post(
  "/deposit",
  validate(depositSchema),
  deposit
);

router.get(
  "/:reference",
  getPaymentDetails
);

module.exports = router;