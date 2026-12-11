const express = require("express");

const {
  getWallet,
  getBalance,
  getTransactions,
} = require("../controllers/walletController");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const router = express.Router();

router.use(
  authenticate,
  authorize("customer")
);

router.get("/", getWallet);

router.get("/balance", getBalance);

router.get("/transactions", getTransactions);

module.exports = router;