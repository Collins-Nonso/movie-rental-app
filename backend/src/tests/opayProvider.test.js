require("dotenv").config();

const assert = require("node:assert/strict");

const {
  generateSignature,
  buildCashierPayload,
} = require("../services/payments/opayProvider");

const {
  getPaymentProvider,
} = require("../services/payments/paymentProvider");

const {
  generatePaymentReference,
} = require("../services/payments/paymentService");

let passed = 0;

const pass = (message) => {
  passed++;
  console.log(`PASS: ${message}`);
};

try {
  const signature = generateSignature(
    "Hi There",
    Buffer.alloc(20, 0x0b)
  );

  const expectedSignature =
    "87aa7cdea5ef619d4ff0b4241a1d6cb0" +
    "2379f4e2ce4ec2787ad0b30545e17cde" +
    "daa833b7d6b8a702038b274eaea3f4e4" +
    "be9d914eeb61f1702e696c203a126854";

  assert.equal(signature, expectedSignature);

  pass("HMAC-SHA512 known test vector");

  const payload = buildCashierPayload({
    reference: generatePaymentReference(),
    amountKobo: 100000,

    user: {
      _id: "507f1f77bcf86cd799439011",
      firstName: "Test",
      lastName: "Customer",
      email: "test@example.com",
      phone: "+2348000000001",
    },
  });

  assert.equal(payload.country, "NG");

  pass("Nigeria country configuration");

  assert.equal(payload.amount.currency, "NGN");

  pass("NGN currency configuration");

  assert.equal(payload.amount.total, 100000);

  pass("Amount correctly retained in kobo");

  assert.equal(
    payload.product.name,
    "Movie Rental Wallet Funding"
  );

  pass("Cashier product configuration");

  assert.equal(payload.expireAt, 30);

  pass("Cashier expiration configuration");

  assert.equal(
    payload.userInfo.userEmail,
    "test@example.com"
  );

  pass("Customer information configuration");

  const references = new Set(
    Array.from(
      { length: 1000 },
      generatePaymentReference
    )
  );

  assert.equal(references.size, 1000);

  pass("Unique payment reference generation");

  assert.equal(
    typeof getPaymentProvider("OPay").initializeDeposit,
    "function"
  );

  pass("OPay provider registration");

  assert.throws(
    () => getPaymentProvider("Unsupported"),
    (error) => error.statusCode === 400
  );

  pass("Unsupported provider rejected");

  console.log(
    `\nALL ${passed} OPAY PROVIDER TESTS PASSED!`
  );
} catch (error) {
  console.error("TEST FAILED:", error.message);

  process.exitCode = 1;
}