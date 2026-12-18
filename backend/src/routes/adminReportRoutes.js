const express = require("express");
const { rateLimit } = require("express-rate-limit");

const controller = require(
    "../controllers/adminReportController"
);

const router = express.Router();

const reportLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,

    keyGenerator: req => String(
        req.user?._id ||
        req.user?.id ||
        "unauthenticated"
    ),

    message: {
        success: false,
        message: "Too many report requests. Try again shortly."
    }
});

router.get(
    "/reports/summary",
    reportLimiter,
    controller.getSummary
);

router.get(
    "/reports/daily",
    reportLimiter,
    controller.getDailyReport
);

router.get(
    "/reports/top-movies",
    reportLimiter,
    controller.getTopMovies
);

router.get(
    "/reports/export/:resource",
    reportLimiter,
    controller.exportReport
);

router.get(
    "/audit-logs",
    reportLimiter,
    controller.getAuditLogs
);

module.exports = router;