const express = require("express");

const {
  getInvoices,
  getInvoiceById,
} = require("../controllers/invoiceController");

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

router.get("/", getInvoices);

router.get("/:id", getInvoiceById);

module.exports = router;