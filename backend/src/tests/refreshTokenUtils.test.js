
require("dotenv").config();

const assert = require("node:assert/strict");

const {
  generateRefreshToken,
  hashRefreshToken,
  isValidRefreshTokenFormat,
  getSessionExpiryDate,
} = require("../utils/refreshTokenUtils");

const {
  refreshTokenExpiresMs,
} = require("../config/session");

const runTests = () => {
  const tokenA = generateRefreshToken();
  const tokenB = generateRefreshToken();

  // Test 1: Token length.
  assert.equal(tokenA.length, 64);
  console.log("PASS: Refresh token length");

  // Test 2: Expected token format.
  assert.equal(
    isValidRefreshTokenFormat(tokenA),
    true
  );
  console.log("PASS: Refresh token format");

  // Test 3: Randomness sanity check.
  assert.notEqual(tokenA, tokenB);
  console.log("PASS: Generated tokens differ");

  // Test 4: Hash length.
  const hashA = hashRefreshToken(tokenA);

  assert.equal(hashA.length, 64);
  console.log("PASS: SHA-256 hash length");

  // Test 5: Hash differs from original token.
  assert.notEqual(tokenA, hashA);
  console.log("PASS: Token is not stored directly");

  // Test 6: Deterministic hashing.
  assert.equal(
    hashRefreshToken(tokenA),
    hashA
  );
  console.log("PASS: Consistent token hashing");

  // Test 7: Different tokens produce different hashes.
  assert.notEqual(
    hashRefreshToken(tokenA),
    hashRefreshToken(tokenB)
  );
  console.log("PASS: Different token hashes");

  // Test 8: Reject malformed tokens.
  assert.equal(
    isValidRefreshTokenFormat("invalid-token"),
    false
  );

  assert.equal(
    isValidRefreshTokenFormat(null),
    false
  );

  assert.equal(
    isValidRefreshTokenFormat(12345),
    false
  );

  console.log("PASS: Invalid token rejection");

  // Test 9: Correct expiration calculation.
  const before = Date.now();
  const expiresAt = getSessionExpiryDate();
  const after = Date.now();

  assert.ok(
    expiresAt.getTime() >=
      before + refreshTokenExpiresMs
  );

  assert.ok(
    expiresAt.getTime() <=
      after + refreshTokenExpiresMs
  );

  console.log("PASS: Session expiration");

  console.log(
    "\nAll 9 refresh token utility tests passed!"
  );
};

try {
  runTests();
} catch (error) {
  console.error("Test failed:", error.message);
  process.exitCode = 1;
}
