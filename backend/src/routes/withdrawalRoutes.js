const express = require("express");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const validate = require("../middleware/validate");

const {
  verifyBankSchema,
  withdrawalSchema,
} = require("../validators/withdrawalValidator");

const controller = require(
  "../controllers/withdrawalController"
);

const router = express.Router();

router.use(
  authenticate,
  authorize("customer")
);

router.get("/banks", controller.getBanks);

router.post(
  "/verify-account",
  validate(verifyBankSchema),
  controller.verifyBank
);

router.post(
  "/",
  validate(withdrawalSchema),
  controller.createWithdrawal
);

router.get("/", controller.getWithdrawals);

router.get(
  "/:reference",
  controller.getWithdrawal
);

router.post(
  "/:reference/verify",
  controller.verifyWithdrawal
);

module.exports = router;