
const Session = require("../models/Session");
const User = require("../models/User");

const {
  generateRefreshToken,
  hashRefreshToken,
  isValidRefreshTokenFormat,
  getSessionExpiryDate,
} = require("../utils/refreshTokenUtils");

const createServiceError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

/**
 * Create a new authentication session.
 */
const createSession = async (userId, userAgent = null) => {
  const refreshToken = generateRefreshToken();

  const refreshTokenHash =
    hashRefreshToken(refreshToken);

  const session = await Session.create({
    user: userId,
    refreshTokenHash,
    expiresAt: getSessionExpiryDate(),
    userAgent:
      typeof userAgent === "string"
        ? userAgent.slice(0, 500)
        : null,
  });

  return {
    sessionId: session._id.toString(),
    refreshToken,
    expiresAt: session.expiresAt,
  };
};

/**
 * Revoke a specific authentication session.
 */
const revokeSession = async (
  sessionId,
  reason = "security_action"
) => {
  return Session.updateOne(
    {
      _id: sessionId,
      revokedAt: null,
    },
    {
      $set: {
        revokedAt: new Date(),
        revokedReason: reason,
      },
    },
    {
      runValidators: true,
    }
  );
};

/**
 * Detect reuse of a previously consumed refresh token.
 */
const detectTokenReuse = async (tokenHash) => {
  const session = await Session.findOne({
    usedTokenHashes: tokenHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });

  if (!session) {
    return false;
  }

  await revokeSession(session._id, "token_reuse");

  return true;
};

/**
 * Validate and rotate a refresh token.
 */
const rotateRefreshToken = async (refreshToken) => {
  if (!isValidRefreshTokenFormat(refreshToken)) {
    throw createServiceError(
      401,
      "Invalid refresh token"
    );
  }

  const currentTokenHash =
    hashRefreshToken(refreshToken);

  const session = await Session.findOne({
    refreshTokenHash: currentTokenHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });

  if (!session) {
    await detectTokenReuse(currentTokenHash);

    throw createServiceError(
      401,
      "Invalid or expired refresh token"
    );
  }

  const user = await User.findById(session.user);

  if (!user) {
    await revokeSession(
      session._id,
      "security_action"
    );

    throw createServiceError(
      401,
      "User account not found"
    );
  }

  if (!user.isActive) {
    await revokeSession(
      session._id,
      "account_inactive"
    );

    throw createServiceError(
      403,
      "Account is inactive"
    );
  }

  const newRefreshToken =
    generateRefreshToken();

  const newRefreshTokenHash =
    hashRefreshToken(newRefreshToken);

  const now = new Date();

  const updatedSession =
    await Session.findOneAndUpdate(
      {
        _id: session._id,
        refreshTokenHash: currentTokenHash,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          refreshTokenHash: newRefreshTokenHash,
          lastUsedAt: now,
        },
        $push: {
          usedTokenHashes: currentTokenHash,
        },
      },
      {
        returnDocument: "after",
        runValidators: true,
      }
    );

  if (!updatedSession) {
    await detectTokenReuse(currentTokenHash);

    throw createServiceError(
      401,
      "Invalid or expired refresh token"
    );
  }

  return {
    user,
    sessionId: updatedSession._id.toString(),
    refreshToken: newRefreshToken,
    expiresAt: updatedSession.expiresAt,
  };
};

module.exports = {
  createSession,
  revokeSession,
  rotateRefreshToken,
};
