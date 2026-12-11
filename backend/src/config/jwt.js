
const accessSecret = process.env.JWT_ACCESS_SECRET;

if (
  !accessSecret ||
  !/^[a-fA-F0-9]{128}$/.test(accessSecret)
) {
  throw new Error(
    "JWT_ACCESS_SECRET must be a 128-character hexadecimal secret"
  );
}

const jwtConfig = {
  accessSecret,

  accessExpiresIn:
    process.env.JWT_ACCESS_EXPIRES_IN || "15m",

  issuer:
    process.env.JWT_ISSUER || "movie-rental-api",

  audience:
    process.env.JWT_AUDIENCE || "movie-rental-client",

  algorithm: "HS256",
};

module.exports = jwtConfig;
