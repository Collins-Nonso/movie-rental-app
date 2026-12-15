require("dotenv").config();

const assert = require("node:assert/strict");
const crypto = require("node:crypto");

process.env.OPAY_PAYOUT_ENABLED = "false";

process.env.OPAY_PAYOUT_CALLBACK_URL =
  "https://example.com/api/v1/webhooks/opay/payout";

const {
  signPayoutBody,
} = require("../utils/opayPayoutSignature");

const provider = require(
  "../services/payments/opayPayoutProvider"
);

let passed = 0;

const pass = (message) => {
  passed++;
  console.log(`PASS: ${message}`);
};

const run = async () => {
  const { privateKey, publicKey } =
    crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,

      privateKeyEncoding: {
        type: "pkcs8",
        format: "pem",
      },

      publicKeyEncoding: {
        type: "spki",
        format: "pem",
      },
    });

  const body = JSON.stringify({
    country: "NG",
    reference: "TEST-PAYOUT-001",
  });

  const signature = signPayoutBody(body, privateKey);

  const verify = (content, value) =>
    crypto.verify(
      "RSA-SHA256",
      Buffer.from(content, "utf8"),
      {
        key: publicKey,
        padding: crypto.constants.RSA_PKCS1_PADDING,
      },
      Buffer.from(value, "base64")
    );

  assert.equal(verify(body, signature), true);

  pass("RSA-SHA256 signature verified");

  assert.equal(
    Buffer.from(signature, "base64").length,
    256
  );

  pass("2048-bit RSA signature length");

  assert.equal(
    verify(body + " ", signature),
    false
  );

  pass("Modified request body rejected");

  assert.equal(
    signPayoutBody(body, privateKey),
    signature
  );

  pass("Deterministic PKCS1 signature");

  assert.throws(() =>
    signPayoutBody(body, "invalid-key")
  );

  pass("Invalid private key rejected");

  assert.deepEqual(
    provider.buildBankListPayload(),
    { countryCode: "NG" }
  );

  pass("Supported bank payload");

  assert.deepEqual(
    provider.buildBankValidationPayload({
      bankCode: "000",
      accountNumber: "0000000000",
    }),
    {
      accountBankCode: "000",
      accountNo: "0000000000",
    }
  );

  pass("Bank account validation payload");

  assert.throws(() =>
    provider.buildBankValidationPayload({
      bankCode: "ABC",
      accountNumber: "123",
    })
  );

  pass("Invalid bank details rejected");

  const withdrawal = {
    provider: "OPay",
    environment: "sandbox",
    status: "processing",
    reference: "WDR-TEST-001",
    amountKobo: 100000,
    currency: "NGN",

    beneficiary: {
      bankCode: "000",
      accountNumber: "0000000000",
      accountName: "Test Beneficiary",
    },
  };

  const payout =
    provider.buildBankPayoutPayload(withdrawal);

  assert.equal(payout.payoutType, "BankTransfer");

  pass("Bank transfer payout type");

  assert.equal(payout.amount, 100000);

  pass("Internal amount retained without conversion");

  assert.equal(
    payout.merchantOrderNo,
    withdrawal.reference
  );

  pass("Merchant payout reference");

  assert.equal(
    payout.metaData.accountName,
    "Test Beneficiary"
  );

  pass("Beneficiary metadata");

  assert.deepEqual(
    provider.buildQueryPayload("WDR-TEST-001"),
    {
      country: "NG",
      reference: "WDR-TEST-001",
    }
  );

  pass("Payout query payload");

  assert.deepEqual(
    provider.buildBalancePayload(),
    {
      country: "NG",
      currency: "NGN",
      type: "CASH_ACCOUNT",
    }
  );

  pass("Merchant balance payload");

  assert.throws(() =>
    provider.buildBankPayoutPayload({
      ...withdrawal,
      status: "successful",
    })
  );

  pass("Completed payout cannot be resubmitted");

  await assert.rejects(
    () => provider.createBankPayout(withdrawal),
    (error) => error.statusCode === 503
  );

  pass("Disabled payout creation rejected");

  console.log(
    `\nALL ${passed} OPAY PAYOUT PROVIDER TESTS PASSED!`
  );
};

run().catch((error) => {
  console.error("TEST FAILED:", error.message);
  process.exitCode = 1;
});