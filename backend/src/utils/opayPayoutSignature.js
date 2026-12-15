const crypto = require("node:crypto");

const signPayoutBody = (body, privateKey) => {
  if (typeof body !== "string" || !body.length) {
    throw new Error("Invalid payout request body");
  }

  const key = crypto.createPrivateKey(privateKey);

  if (key.asymmetricKeyType !== "rsa") {
    throw new Error("An RSA private key is required");
  }

  if (key.asymmetricKeyDetails.modulusLength < 2048) {
    throw new Error("RSA key must be at least 2048 bits");
  }

  return crypto.sign(
    "RSA-SHA256",
    Buffer.from(body, "utf8"),
    {
      key,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    }
  ).toString("base64");
};

module.exports = {
  signPayoutBody,
};