
const jwt = require("jsonwebtoken");
const jwtConfig = require("../config/jwt");

// Generate a signed access token.
const generateAccessToken = (user) => {
  return jwt.sign(
    {
      role: user.role,
    },
    jwtConfig.accessSecret,
    {
      subject: user._id.toString(),
      expiresIn: jwtConfig.accessExpiresIn,
      issuer: jwtConfig.issuer,
      audience: jwtConfig.audience,
      algorithm: jwtConfig.algorithm,
    }
  );
};

// Verify a signed access token.
const verifyAccessToken = (token) => {
  return jwt.verify(
    token,
    jwtConfig.accessSecret,
    {
      algorithms: [jwtConfig.algorithm],
      issuer: jwtConfig.issuer,
      audience: jwtConfig.audience,
    }
  );
};

module.exports = {
  generateAccessToken,
  verifyAccessToken,
};
