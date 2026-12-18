require("dotenv").config();

require("node:dns").setServers([
    "8.8.8.8",
    "8.8.4.4"
]);

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const connectDB = require("../config/database");
const User = require("../models/User");
const Session = require("../models/Session");
const Wallet = require("../models/Wallet");

let customer;
let passed = 0;

function pass(message) {
    passed++;
    console.log(`PASS: ${message}`);
}

async function run() {
    try {
        await connectDB();

        const expectedDatabase = process.env.TEST_DB_NAME;

        if (
            !expectedDatabase ||
            mongoose.connection.name !== expectedDatabase
        ) {
            throw new Error(
                "Isolated test database not confirmed"
            );
        }

        await Session.init();

        const suffix = crypto.randomUUID();

        customer = await User.create({
            firstName: "Session",
            lastName: "Test",
            email: `session-test-${suffix}@example.com`,
            password: `TestPass-${suffix}!`,
            role: "customer",
            isActive: true
        });

        pass("Independent test customer created");

        const refreshToken = crypto
            .randomBytes(64)
            .toString("hex");

        const refreshTokenHash = crypto
            .createHash("sha256")
            .update(refreshToken)
            .digest("hex");

        const expiresAt = new Date(
            Date.now() + 60 * 60 * 1000
        );

        const session = await Session.create({
            user: customer._id,
            refreshTokenHash,
            expiresAt,
            userAgent: "Session integration test",
            lastUsedAt: new Date()
        });

        assert.ok(session._id);

        pass("Session created successfully");

        assert.equal(
            session.user.toString(),
            customer._id.toString()
        );

        pass("User relationship verified");

        const stored = await Session.findById(
            session._id
        ).select("+refreshTokenHash");

        assert.equal(
            stored.refreshTokenHash,
            refreshTokenHash
        );

        assert.notEqual(
            stored.refreshTokenHash,
            refreshToken
        );

        pass("Hashed token storage verified");

        assert.equal(stored.revokedAt, null);

        assert.ok(
            stored.expiresAt.getTime() > Date.now()
        );

        pass("Active session state verified");

        const safeSession = await Session.findById(
            session._id
        ).lean();

        assert.equal(
            safeSession.refreshTokenHash,
            undefined
        );

        pass("Sensitive field exclusion verified");

        await assert.rejects(
            Session.create({
                user: customer._id,
                refreshTokenHash,
                expiresAt
            }),
            error => error.code === 11000
        );

        pass("Duplicate refresh token hash rejected");

        await Session.updateOne(
            { _id: session._id },
            {
                $set: {
                    revokedAt: new Date()
                }
            }
        );

        const revoked = await Session.findById(
            session._id
        );

        assert.ok(revoked.revokedAt);

        pass("Session revocation verified");

        console.log(
            `\nALL ${passed} SESSION MODEL TESTS PASSED!`
        );

    } catch (error) {
        console.error(
            "Session model test failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {
        try {
            if (customer) {
                await Session.deleteMany({
                    user: customer._id
                });

                await Wallet.deleteMany({
                    user: customer._id
                });

                await User.deleteOne({
                    _id: customer._id
                });

                console.log(
                    "Test records cleaned up"
                );
            }
        } finally {
            await mongoose.disconnect();
        }
    }
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});