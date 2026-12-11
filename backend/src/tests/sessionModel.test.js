
require("dotenv").config();

const dns = require("node:dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const connectDB = require("../config/database");
const User = require("../models/User");
const Session = require("../models/Session");

const {
  generateRefreshToken,
  hashRefreshToken,
  getSessionExpiryDate,
} = require("../utils/refreshTokenUtils");

const testSessionModel = async () => {
  let testSessionId = null;

  try {
    await connectDB();

    await Session.init();
    await Session.createIndexes();

    const user = await User.findOne({
      email: "customer01@example.com",
      isActive: true,
    });

    if (!user) {
      throw new Error(
        "Active test customer not found"
      );
    }

    console.log("PASS: Test customer found");

    const refreshToken = generateRefreshToken();

    const refreshTokenHash =
      hashRefreshToken(refreshToken);

    const session = await Session.create({
      user: user._id,
      refreshTokenHash,
      expiresAt: getSessionExpiryDate(),
      userAgent: "SessionModelTest",
    });

    testSessionId = session._id;

    console.log("PASS: Session created");

    const savedSession = await Session.findById(
      testSessionId
    ).select(
      "+refreshTokenHash +usedTokenHashes"
    );

    assert.ok(savedSession);

    assert.equal(
      savedSession.user.toString(),
      user._id.toString()
    );

    console.log("PASS: User relationship");

    assert.equal(
      savedSession.refreshTokenHash,
      refreshTokenHash
    );

    assert.notEqual(
      savedSession.refreshTokenHash,
      refreshToken
    );

    console.log("PASS: Hashed token storage");

    assert.equal(savedSession.revokedAt, null);

    assert.ok(
      savedSession.expiresAt.getTime() >
        Date.now()
    );

    console.log("PASS: Active session state");

    const publicSession =
      await Session.findById(testSessionId);

    assert.equal(
      publicSession.refreshTokenHash,
      undefined
    );

    assert.equal(
      publicSession.usedTokenHashes,
      undefined
    );

    console.log("PASS: Sensitive field exclusion");

    console.log({
      sessionId: savedSession._id.toString(),
      userId: savedSession.user.toString(),
      expiresAt: savedSession.expiresAt,
      revokedAt: savedSession.revokedAt,
    });

    console.log("\nSession model tests passed!");
  } catch (error) {
    console.error(
      "Session model test failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    try {
      if (testSessionId) {
        await Session.deleteOne({
          _id: testSessionId,
        });

        console.log("Test session cleaned up");
      }
    } catch (error) {
      console.error(
        "Test cleanup failed:",
        error.message
      );

      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
};

testSessionModel();
