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

const {
    listRecords,
    getRecord,
    updateWalletStatus
} = require("../services/admin/adminBusinessService");

const {
    creditExistingObligation
} = require("../services/payments/obligationCreditService");

const { querySchemas } = require(
    "../validators/adminBusinessValidator"
);

let passed = 0;
let admin;
let customer;
let wallet;

const suffix = randomUUID();

const depositReference = `TEST-DEP-${suffix}`;
const refundReference = `TEST-REF-${suffix}`;

function pass(name) {
    passed++;
    console.log(`PASS: ${name}`);
}

async function run() {
    try {
        await connectDB();

        await Wallet.init();
        await Transaction.init();
        await AdminAuditLog.init();

        admin = await User.create({
            firstName: "Business",
            lastName: "Admin",
            email: `business-admin-${suffix}@example.com`,
            password: `Test-${randomUUID()}`,
            role: "admin",
            isActive: true
        });

        customer = await User.create({
            firstName: "Business",
            lastName: "Customer",
            email: `business-customer-${suffix}@example.com`,
            password: `Test-${randomUUID()}`,
            role: "customer",
            isActive: true
        });

        wallet = await Wallet.findOne({
            user: customer._id
        });

        if (!wallet) {
            wallet = await Wallet.create({
                user: customer._id,
                balanceKobo: 100000,
                currency: "NGN",
                status: "active"
            });
        } else {
            wallet.balanceKobo = 100000;
            await wallet.save();
        }

        customer.wallet = wallet._id;
        await customer.save();

        pass("Test fixtures created");

        const wallets = await listRecords(
            admin._id,
            "wallets",
            {
                userId: customer._id,
                page: 1,
                limit: 10
            }
        );

        assert.equal(wallets.items.length, 1);
        assert.equal(wallets.pagination.total, 1);

        pass("Wallet list and pagination");

        const details = await getRecord(
            admin._id,
            "wallets",
            wallet._id
        );

        assert.equal(details.balanceKobo, 100000);
        assert.equal(details.balanceNaira, 1000);
        assert.equal(details.user.password, undefined);

        pass("Wallet details and safe user projection");

        await assert.rejects(
            listRecords(customer._id, "wallets"),
            error => error.statusCode === 403
        );

        pass("Customer cannot access administrative resources");

        const suspended = await updateWalletStatus({
            adminId: admin._id,
            walletId: wallet._id,
            status: "suspended",
            reason: "Business management integration test"
        });

        assert.equal(suspended.status, "suspended");
        assert.equal(suspended.balanceKobo, 100000);

        pass("Wallet suspended without changing balance");

        await assert.rejects(
            updateWalletStatus({
                adminId: admin._id,
                walletId: wallet._id,
                status: "suspended",
                reason: "Duplicate suspension test"
            }),
            error => error.statusCode === 409
        );

        pass("Duplicate suspension rejected");

        await assert.rejects(
            updateWalletStatus({
                adminId: customer._id,
                walletId: wallet._id,
                status: "active",
                reason: "Unauthorized wallet action"
            }),
            error => error.statusCode === 403
        );

        pass("Unauthorized wallet change rejected");

        // Established obligations must work even when
        // both the customer and wallet are suspended.
        await User.updateOne(
            { _id: customer._id },
            { $set: { isActive: false } }
        );

        const deposit = {
            userId: customer._id,
            walletId: wallet._id,
            amountKobo: 30000,
            type: "deposit",
            provider: "OPay",
            reference: depositReference,
            description: "Simulated verified deposit"
        };

        await assert.rejects(
            creditExistingObligation(deposit),
            /active database transaction/
        );

        pass("Obligation credit outside transaction rejected");

        await mongoose.connection.transaction(
            async session => {
                await creditExistingObligation(
                    deposit,
                    session
                );
            }
        );

        let currentWallet = await Wallet.findById(
            wallet._id
        );

        assert.equal(currentWallet.balanceKobo, 130000);
        assert.equal(currentWallet.status, "suspended");

        pass("Established deposit credited to suspended wallet");

        await assert.rejects(
            mongoose.connection.transaction(
                async session => {
                    await creditExistingObligation(
                        deposit,
                        session
                    );
                }
            )
        );

        currentWallet = await Wallet.findById(wallet._id);

        assert.equal(currentWallet.balanceKobo, 130000);

        pass("Duplicate credit rolled back");

        await mongoose.connection.transaction(
            async session => {
                await creditExistingObligation({
                    userId: customer._id,
                    walletId: wallet._id,
                    amountKobo: 20000,
                    type: "refund",
                    provider: "OPay",
                    reference: refundReference,
                    description: "Simulated payout reversal"
                }, session);
            }
        );

        currentWallet = await Wallet.findById(wallet._id);

        assert.equal(currentWallet.balanceKobo, 150000);

        pass("Established reversal credited to suspended wallet");

        const transactions = await listRecords(
            admin._id,
            "transactions",
            {
                userId: customer._id,
                page: 1,
                limit: 10
            }
        );

        assert.equal(transactions.items.length, 2);

        pass("Transaction history retrieved");

        const searched = await listRecords(
            admin._id,
            "transactions",
            {
                userId: customer._id,
                search: depositReference
            }
        );

        assert.equal(searched.items.length, 1);
        assert.equal(
            searched.items[0].reference,
            depositReference
        );

        pass("Transaction reference search");

        const reactivated = await updateWalletStatus({
            adminId: admin._id,
            walletId: wallet._id,
            status: "active",
            reason: "Completed wallet suspension test"
        });

        assert.equal(reactivated.status, "active");
        assert.equal(reactivated.balanceKobo, 150000);

        pass("Wallet reactivated without changing balance");

        const auditCount = await AdminAuditLog.countDocuments({
            targetType: "Wallet",
            targetId: wallet._id,
            action: {
                $in: [
                    "WALLET_SUSPENDED",
                    "WALLET_REACTIVATED"
                ]
            }
        });

        assert.equal(auditCount, 2);

        pass("Administrative wallet audit logs recorded");

        for (const resource of [
            "payments",
            "withdrawals",
            "rentals",
            "invoices"
        ]) {
            const result = await listRecords(
                admin._id,
                resource,
                {
                    userId: customer._id,
                    page: 1,
                    limit: 10
                }
            );

            assert.ok(Array.isArray(result.items));

            pass(`${resource} query successful`);
        }

        const invalid = querySchemas.wallets.validate({
            limit: 500
        });

        assert.ok(invalid.error);

        pass("Invalid pagination rejected");

        console.log(
            `\nALL ${passed} ADMIN BUSINESS TESTS PASSED!`
        );

    } catch (error) {
        console.error("TEST FAILED:", error.message);
        process.exitCode = 1;

    } finally {
        try {
            if (wallet) {
                await AdminAuditLog.deleteMany({
                    targetType: "Wallet",
                    targetId: wallet._id
                });

                await Transaction.deleteMany({
                    user: customer._id,
                    reference: {
                        $in: [
                            depositReference,
                            refundReference
                        ]
                    }
                });
            }

            if (customer) {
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