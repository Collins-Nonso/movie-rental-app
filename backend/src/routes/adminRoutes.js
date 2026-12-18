const express = require("express");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const validate = require("../middleware/validate");

const dashboardController = require(
  "../controllers/adminDashboardController"
);

const customerController = require(
  "../controllers/adminCustomerController"
);

const {
  customerStatusSchema,
  revokeSessionsSchema,
} = require("../validators/adminValidator");

const adminBusinessRoutes = require("./adminBusinessRoutes");

const adminReportRoutes = require("./adminReportRoutes");

const router = express.Router();

router.use(
  authenticate,
  authorize("admin")
);

router.use((req, res, next) => {
    res.setHeader(
        "Cache-Control",
        "no-store, private"
    );

    res.setHeader(
        "Pragma",
        "no-cache"
    );

    next();
});

// Dashboard
router.get(
  "/dashboard",
  dashboardController.getDashboard
);

router.get(
  "/dashboard/customer-growth",
  dashboardController.getCustomerGrowth
);

// Customer management
router.get(
  "/customers",
  customerController.getCustomers
);

router.get(
  "/customers/:id",
  customerController.getCustomer
);

router.patch(
  "/customers/:id/status",
  validate(customerStatusSchema),
  customerController.updateCustomerStatus
);

router.post(
  "/customers/:id/revoke-sessions",
  validate(revokeSessionsSchema),
  customerController.revokeCustomerSessions
);

router.use(adminBusinessRoutes);
router.use(adminReportRoutes);

module.exports = router;