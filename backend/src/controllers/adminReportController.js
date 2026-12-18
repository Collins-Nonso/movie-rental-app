const service = require(
    "../services/admin/adminReportService"
);

function adminId(req) {
    return req.user?._id || req.user?.id;
}

function handler(callback) {
    return async (req, res) => {
        try {
            await callback(req, res);

        } catch (error) {
            const status =
                Number.isInteger(error.statusCode) &&
                error.statusCode >= 400 &&
                error.statusCode <= 599
                    ? error.statusCode
                    : 500;

            if (status >= 500) {
                console.error(
                    "Admin report operation failed:",
                    error.name
                );
            }

            res.status(status).json({
                success: false,
                message: status >= 500
                    ? "Report operation failed"
                    : error.message
            });
        }
    };
}

function jsonReport(method) {
    return handler(async (req, res) => {
        const data = await method(
            adminId(req),
            req.query
        );

        res.status(200).json({
            success: true,
            data
        });
    });
}

const getSummary = jsonReport(service.getSummary);

const getDailyReport = jsonReport(service.getDailyReport);

const getTopMovies = jsonReport(service.getTopMovies);

const getAuditLogs = jsonReport(service.getAuditLogs);

const exportReport = handler(async (req, res) => {
    const report = await service.exportReport(
        adminId(req),
        req.params.resource,
        req.query
    );

    res.setHeader(
        "Content-Type",
        "text/csv; charset=utf-8"
    );

    res.setHeader(
        "Content-Disposition",
        `attachment; filename="${report.filename}"`
    );

    res.setHeader(
        "X-Report-Id",
        report.reportId.toString()
    );

    res.status(200).send(report.content);
});

module.exports = {
    getSummary,
    getDailyReport,
    getTopMovies,
    exportReport,
    getAuditLogs
};