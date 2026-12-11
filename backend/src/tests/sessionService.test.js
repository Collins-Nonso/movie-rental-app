
require("dotenv").config();

const dns = require("node:dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const connectDB = require("../config/database");
const User = require("../models/User");
const Session = require("../models/Session");

const {
  createSession,
  rotateRefreshToken,
  revokeSession,
} = require("../services/sessionService");

const {
  hashRefreshToken,
} = require("../utils/refreshTokenUtils");

const sessionIds = [];

const runTests = async () => {
  try {
    await connectDB();

    await Session.init();

    const user = await User.findOne({
      email: "customer01@example.com",
      isActive: true,
    });

    assert.ok(user, "Test customer not found");

    console.log("PASS: Active customer found");

    // Test 1: Create a session.
    const initial = await createSession(
      user._id,
      "SessionServiceTest"
    );

    sessionIds.push(initial.sessionId);

    assert.ok(initial.sessionId);
    assert.equal(initial.refreshToken.length, 64);

    console.log("PASS: Session creation");

    // Test 2: Rotate the refresh token.
    const rotated = await rotateRefreshToken(
      initial.refreshToken
    );

    assert.equal(
      rotated.sessionId,
      initial.sessionId
    );

    assert.notEqual(
      rotated.refreshToken,
      initial.refreshToken
    );

    console.log("PASS: Refresh token rotation");

    // Test 3: Verify fixed expiration.
    assert.equal(
      rotated.expiresAt.getTime(),
      initial.expiresAt.getTime()
    );

    console.log("PASS: Fixed session expiration");

    // Test 4: Verify stored hashes.
    const savedSession = await Session.findById(
      initial.sessionId
    ).select(
      "+refreshTokenHash +usedTokenHashes"
    );

    assert.equal(
      savedSession.refreshTokenHash,
      hashRefreshToken(rotated.refreshToken)
    );

    assert.ok(
      savedSession.usedTokenHashes.includes(
        hashRefreshToken(initial.refreshToken)
      )
    );

    console.log("PASS: Token hash rotation");

    // Test 5: Attempt to reuse the old token.
    await assert.rejects(
      () =>
        rotateRefreshToken(initial.refreshToken),
      (error) => error.statusCode === 401
    );

    console.log("PASS: Old token reuse rejected");

    // Test 6: Verify session revocation.
    const revokedSession =
      await Session.findById(initial.sessionId);

    assert.ok(revokedSession.revokedAt);

    assert.equal(
      revokedSession.revokedReason,
      "token_reuse"
    );

    console.log("PASS: Reuse detection revocation");

    // Test 7: Reject the newest token
    // after its session has been revoked.
    await assert.rejects(
      () =>
        rotateRefreshToken(rotated.refreshToken),
      (error) => error.statusCode === 401
    );

    console.log("PASS: Revoked session rejected");

    // Test 8: Reject malformed token.
    await assert.rejects(
      () => rotateRefreshToken("invalid-token"),
      (error) => error.statusCode === 401
    );

    console.log("PASS: Malformed token rejected");

    // Test 9: Explicit session revocation.
    const second = await createSession(
      user._id,
      "SessionServiceTest"
    );

    sessionIds.push(second.sessionId);

    await revokeSession(
      second.sessionId,
      "logout"
    );

    await assert.rejects(
      () =>
        rotateRefreshToken(second.refreshToken),
      (error) => error.statusCode === 401
    );

    console.log("PASS: Explicit session revocation");

    // Test 10: Reject expired sessions.
    const third = await createSession(
      user._id,
      "SessionServiceTest"
    );

    sessionIds.push(third.sessionId);

    await Session.updateOne(
      { _id: third.sessionId },
      {
        $set: {
          expiresAt: new Date(
            Date.now() - 60000
          ),
        },
      }
    );

    await assert.rejects(
      () =>
        rotateRefreshToken(third.refreshToken),
      (error) => error.statusCode === 401
    );

    console.log("PASS: Expired session rejected");

    // Test 11: Concurrent refresh requests.
    const fourth = await createSession(
      user._id,
      "SessionServiceTest"
    );

    sessionIds.push(fourth.sessionId);

    const results = await Promise.allSettled([
      rotateRefreshToken(fourth.refreshToken),
      rotateRefreshToken(fourth.refreshToken),
    ]);

    const successful = results.filter(
      (result) => result.status === "fulfilled"
    );

    const rejected = results.filter(
      (result) => result.status === "rejected"
    );

    assert.equal(successful.length, 1);
    assert.equal(rejected.length, 1);

    assert.equal(
      rejected[0].reason.statusCode,
      401
    );

    const concurrentSession =
      await Session.findById(fourth.sessionId);

    assert.ok(concurrentSession.revokedAt);

    assert.equal(
      concurrentSession.revokedReason,
      "token_reuse"
    );

    console.log("PASS: Concurrent refresh protection");

    console.log(
      "\nAll 11 session service tests passed!"
    );
  } catch (error) {
    console.error(
      "Session service test failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    try {
      if (sessionIds.length > 0) {
        const result = await Session.deleteMany({
          _id: { $in: sessionIds },
        });

        console.log(
          "Test sessions removed:",
          result.deletedCount
        );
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

runTests();
