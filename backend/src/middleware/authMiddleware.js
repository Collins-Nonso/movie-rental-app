
const User = require("../models/User");
const Session = require("../models/Session");

const {
  verifyAccessToken,
} = require("../utils/tokenUtils");

// Protect routes that require authentication.
const authenticate = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    // Reject requests without an Authorization header.
    if (!authorization) {
      res.set("WWW-Authenticate", "Bearer");

      return res.status(401).json({
        success: false,
        message: "Access token is required",
      });
    }

    // Extract the Bearer token.
    const parts = authorization.trim().split(/\s+/);

    if (
      parts.length !== 2 ||
      parts[0].toLowerCase() !== "bearer" ||
      !parts[1]
    ) {
      res.set("WWW-Authenticate", "Bearer");

      return res.status(401).json({
        success: false,
        message: "Invalid authorization header format",
      });
    }

    const token = parts[1];

    // Verify the token signature and claims.
    const decoded = verifyAccessToken(token);

    // Require an expiration claim and a valid session ID.
    if (
      !decoded ||
      typeof decoded !== "object" ||
      !Number.isFinite(decoded.exp) ||
      typeof decoded.sid !== "string" ||
      !/^[0-9a-fA-F]{24}$/.test(decoded.sid)
    ) {
      res.set("WWW-Authenticate", 'Bearer error="invalid_token"');

      return res.status(401).json({
        success: false,
        message: "Invalid access token",
      });
    }

    // Validate the user ID stored in the token.
    if (
      typeof decoded.sub !== "string" ||
      !/^[0-9a-fA-F]{24}$/.test(decoded.sub)
    ) {
      res.set("WWW-Authenticate", 'Bearer error="invalid_token"');

      return res.status(401).json({
        success: false,
        message: "Invalid access token",
      });
    }

    // Retrieve the current user from MongoDB.
    const user = await User.findById(decoded.sub);

    // Reject tokens belonging to nonexistent users.
    if (!user) {
      res.set("WWW-Authenticate", 'Bearer error="invalid_token"');

      return res.status(401).json({
        success: false,
        message: "User account not found",
      });
    }

    // Reject inactive or suspended accounts.
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Account is inactive",
      });
    }

    // Verify that the associated session is still active.
    const session = await Session.findOne({
      _id: decoded.sid,
      user: user._id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).select("_id user expiresAt");

    if (!session) {
      res.set("WWW-Authenticate", 'Bearer error="invalid_token"');

      return res.status(401).json({
        success: false,
        message: "Session is expired or revoked",
      });
    }

    req.session = session;

    // Attach the authenticated user to the request.
    req.user = user;

    // Continue to the next middleware or controller.
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      res.set(
        "WWW-Authenticate",
        'Bearer error="invalid_token"'
      );

      return res.status(401).json({
        success: false,
        message: "Access token has expired",
      });
    }

    if (
      error.name === "JsonWebTokenError" ||
      error.name === "NotBeforeError"
    ) {
      res.set(
        "WWW-Authenticate",
        'Bearer error="invalid_token"'
      );

      return res.status(401).json({
        success: false,
        message: "Invalid access token",
      });
    }

    // Forward unexpected errors.
    next(error);
  }
};

module.exports = {
  authenticate,
};
