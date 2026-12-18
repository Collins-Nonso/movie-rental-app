require("dotenv").config();

require("node:dns").setServers([
    "8.8.8.8",
    "8.8.4.4"
]);

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");

const connectDB = require("../config/database");

const User = require("../models/User");
const Wallet = require("../models/Wallet");
const Transaction = require("../models/Transaction");
const AdminAuditLog = require("../models/AdminAuditLog");

const service = require(
    "../services/admin/adminReportService"
);

const { parseQuery } = require(
    "../validators/adminReportValidator"
);

let admin;
let customer;
let reportId;
let passed = 0;

const suffix = randomUUID();

function pass(message) {
    passed++;
    console.log(`PASS: ${message}`);
}

async function run() {
    try {
        await connectDB();

        if (
            !process.env.TEST_DB_NAME ||
            mongoose.connection.name !== process.env.TEST_DB_NAME
        ) {
            throw new Error(
                "Isolated test database not confirmed"
            );
        }

        admin = await User.create({
            firstName: "Report",
            lastName: "Admin",
            email: `report-admin-${suffix}@example.com`,
            password: `Test-${suffix}!`,
            role: "admin",
            isActive: true
        });

        customer = await User.create({
            firstName: "Report",
            lastName: "Customer",
            email: `report-user-${suffix}@example.com`,
            password: `Test-${suffix}!`,
            role: "customer",
            isActive: true
        });

        let wallet = await Wallet.findOne({
            user: customer._id
        });

        if (!wallet) {
            wallet = await Wallet.create({
                user: customer._id,
                currency: "NGN",
                balanceKobo: 0,
                status: "active"
            });
        }

        // Reporting fixtures only.
        await Transaction.create([
            {
                user: customer._id,
                wallet: wallet._id,
                type: "deposit",
                amountKobo: 500000,
                currency: "NGN",
                status: "successful",
                provider: "internal",
                reference: `REPORT-DEP-${suffix}`,
                description: "Reporting fixture"
            },
            {
                user: customer._id,
                wallet: wallet._id,
                type: "rental_payment",
                amountKobo: 150000,
                currency: "NGN",
                status: "successful",
                provider: "internal",
                reference: `REPORT-RENT-${suffix}`,
                description: "Reporting fixture"
            }
        ]);

        pass("Isolated report fixtures created");

        const options = {
            userId: customer._id.toString()
        };

        const summary = await service.getSummary(
            admin._id,
            options
        );

        assert.equal(
            summary.successfulTransactions
                .walletDeposits.amountKobo,
            500000
        );

        pass("Wallet deposit reporting verified");

        assert.equal(
            summary.successfulTransactions
                .grossRentalCharges.amountKobo,
            150000
        );

        pass("Rental revenue calculation verified");

        assert.equal(
            summary.successfulTransactions
                .grossRentalCharges.amountNaira,
            "1500.00"
        );

        pass("Naira conversion verified");

        const daily = await service.getDailyReport(
            admin._id,
            options
        );

        assert.equal(daily.items.length, 2);

        pass("Daily transaction analytics verified");

        const topMovies = await service.getTopMovies(
            admin._id,
            options
        );

        assert.ok(Array.isArray(topMovies.items));

        pass("Top movies report generated");

        const csv = await service.exportReport(
            admin._id,
            "transactions",
            options
        );

        reportId = csv.reportId;

        assert.equal(csv.count, 2);
        assert.ok(csv.filename.endsWith(".csv"));

        pass("CSV report generated");

        assert.ok(
            csv.content.includes(`REPORT-DEP-${suffix}`)
        );

        assert.ok(
            !csv.content.includes("password")
        );

        assert.ok(
            !csv.content.includes("refreshToken")
        );

        pass("CSV uses approved fields");

        assert.equal(
            service.escapeCsvCell('Hello "World"'),
            '"Hello ""World"""'
        );

        pass("CSV quote escaping verified");

        for (const dangerous of [
            "=1+1",
            "+1+1",
            "-1+1",
            "@SUM(1,2)",
            "  =1+1"
        ]) {
            assert.ok(
                service.escapeCsvCell(dangerous)
                    .startsWith('"TEXT: ')
            );
        }

        pass("CSV formula injection mitigation verified");

        const logs = await service.getAuditLogs(
            admin._id,
            {
                action: "REPORT_EXPORTED",
                adminId: admin._id.toString()
            }
        );

        assert.ok(
            logs.items.some(
                log =>
                    String(log.targetId) === String(reportId)
            )
        );

        pass("Report export recorded in audit log");

        await assert.rejects(
            service.getSummary(customer._id, options),
            error => error.statusCode === 403
        );

        pass("Unauthorized report access rejected");

        await assert.rejects(
            service.exportReport(admin._id, "users"),
            error => error.statusCode === 400
        );

        pass("Unsupported CSV resource rejected");

        assert.throws(
            () => parseQuery({
                from: "2026-12-31",
                to: "2026-01-01"
            }),
            /Date range/
        );

        pass("Reversed date range rejected");

        assert.throws(
            () => parseQuery({
                from: "2020-01-01",
                to: "2026-12-31"
            }),
            /Date range/
        );

        pass("Excessive report date range rejected");

        assert.throws(
            () => parseQuery({
                from: "2026-02-31"
            }),
            /Invalid calendar date/
        );

        pass("Invalid calendar date rejected");

        console.log(
            `\nALL ${passed} REPORT TESTS PASSED!`
        );

    } catch (error) {
        console.error("Report test failed:", error.message);
        process.exitCode = 1;

    } finally {
        try {
            if (reportId) {
                await AdminAuditLog.deleteMany({
                    targetType: "Report",
                    targetId: reportId
                });
            }

            if (customer) {
                await Transaction.deleteMany({
                    user: customer._id
                });

                await Wallet.deleteMany({
                    user: customer._id
                });

                await User.deleteOne({
                    _id: customer._id
                });
            }

            if (admin) {
                await User.deleteOne({
                    _id: admin._id
                });
            }

            console.log("Test records cleaned up");

        } finally {
            await mongoose.disconnect();
        }
    }
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});