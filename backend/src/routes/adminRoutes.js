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

const router = express.Router();

router.use(
  authenticate,
  authorize("admin")
);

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

module.exports = router;