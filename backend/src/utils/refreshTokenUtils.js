
const crypto = require("node:crypto");

const {
  refreshTokenExpiresMs,
} = require("../config/session");

/**
 * Generate a cryptographically secure refresh token.
 */
const generateRefreshToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

/**
 * Hash a refresh token before database storage.
 */
const hashRefreshToken = (token) => {
  return crypto
    .createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
};

/**
 * Validate the expected refresh token format.
 */
const isValidRefreshTokenFormat = (token) => {
  return (
    typeof token === "string" &&
    /^[a-f0-9]{64}$/.test(token)
  );
};

/**
 * Calculate the absolute session expiration date.
 */
const getSessionExpiryDate = () => {
  return new Date(
    Date.now() + refreshTokenExpiresMs
  );
};

module.exports = {
  generateRefreshToken,
  hashRefreshToken,
  isValidRefreshTokenFormat,
  getSessionExpiryDate,
};
