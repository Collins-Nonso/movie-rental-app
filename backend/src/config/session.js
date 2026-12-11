
const refreshTokenExpiresDays = Number(
  process.env.REFRESH_TOKEN_EXPIRES_DAYS || 7
);

if (
  !Number.isInteger(refreshTokenExpiresDays) ||
  refreshTokenExpiresDays < 1 ||
  refreshTokenExpiresDays > 30
) {
  throw new Error(
    "REFRESH_TOKEN_EXPIRES_DAYS must be an integer between 1 and 30"
  );
}

module.exports = {
  refreshTokenExpiresDays,

  refreshTokenExpiresMs:
    refreshTokenExpiresDays *
    24 *
    60 *
    60 *
    1000,
};
