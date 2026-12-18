const express = require("express");

const controller = require(
    "../controllers/adminBusinessController"
);

const router = express.Router();

// Lesson 35: Wallets

router.get(
    "/wallets",
    controller.list("wallets")
);

router.get(
    "/wallets/:id",
    controller.detail("wallets")
);

router.patch(
    "/wallets/:id/status",
    controller.updateWalletStatus
);

// Lesson 35: Transactions

router.get(
    "/transactions",
    controller.list("transactions")
);

router.get(
    "/transactions/:id",
    controller.detail("transactions")
);

// Lesson 36: Deposits

router.get(
    "/payments",
    controller.list("payments")
);

router.get(
    "/payments/:reference",
    controller.detail("payments", true)
);

router.post(
    "/payments/:reference/verify",
    controller.verify("payments")
);

// Lesson 36: Withdrawals

router.get(
    "/withdrawals",
    controller.list("withdrawals")
);

router.get(
    "/withdrawals/:reference",
    controller.detail("withdrawals", true)
);

router.post(
    "/withdrawals/:reference/verify",
    controller.verify("withdrawals")
);

// Lesson 37: Rentals

router.get(
    "/rentals",
    controller.list("rentals")
);

router.get(
    "/rentals/:id",
    controller.detail("rentals")
);

// Lesson 37: Invoices

router.get(
    "/invoices",
    controller.list("invoices")
);

router.get(
    "/invoices/:id",
    controller.detail("invoices")
);

module.exports = router;